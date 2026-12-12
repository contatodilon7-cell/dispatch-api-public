// language: Node 18+ ESM | dispatch-api — API propria de disparo + WhatsApp QR
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createWhatsAppChannel } from './whatsapp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const CONFIG_PATH = path.join(ROOT, 'config.json');
const DATA_DIR = path.join(ROOT, 'data');
const LOG_FILE = path.join(DATA_DIR, 'sends.jsonl');
const THEME_FILE = path.join(DATA_DIR, 'panel-theme.json');
const WA_AUTH_DIR = path.join(DATA_DIR, 'wa-auth');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const wa = createWhatsAppChannel({ authDir: WA_AUTH_DIR });

function readConfig() {
  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  // overrides de producao (Coolify / Docker)
  if (process.env.PORT) cfg.port = Number(process.env.PORT) || cfg.port;
  if (process.env.DISPATCH_API_KEY) cfg.apiKeys = [String(process.env.DISPATCH_API_KEY).trim()];
  if (process.env.MIN_INTERVAL_SEC) {
    const n = Number(process.env.MIN_INTERVAL_SEC);
    if (Number.isFinite(n) && n >= 5) cfg.minIntervalSec = n;
  }
  if (process.env.TRANSPORT) cfg.transport = String(process.env.TRANSPORT).trim();
  if (process.env.PHONE_PREFIX) cfg.phoneCountryPrefix = String(process.env.PHONE_PREFIX).trim();
  return cfg;
}

function appendLog(entry) {
  fs.appendFileSync(LOG_FILE, JSON.stringify(entry) + '\n', 'utf8');
}

function clearLogs() {
  fs.writeFileSync(LOG_FILE, '', 'utf8');
}

function recentLogs(limit = 50) {
  if (!fs.existsSync(LOG_FILE)) return [];
  const lines = fs.readFileSync(LOG_FILE, 'utf8').split(/\n+/).filter(Boolean);
  return lines
    .slice(-limit)
    .reverse()
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function normalizePhone(phone, prefix = '55') {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length <= 11 && prefix) return prefix + digits;
  return digits;
}

function deepReplace(value, phone, message) {
  if (typeof value === 'string') {
    return value.split('{{phone}}').join(phone).split('{{message}}').join(message);
  }
  if (Array.isArray(value)) return value.map((v) => deepReplace(v, phone, message));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = deepReplace(v, phone, message);
    return out;
  }
  return value;
}

function applyTemplate(template, phone, message) {
  return deepReplace(structuredClone(template), phone, message);
}

async function sendLog(phone, message) {
  return { ok: true, status: 200, response: 'log-transport: queued locally', provider: 'log' };
}

async function sendWebhook(phone, message, cfg) {
  const body = applyTemplate(cfg.webhook.bodyTemplate, phone, message);
  const res = await fetch(cfg.webhook.url, {
    method: 'POST',
    headers: cfg.webhook.headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return {
    ok: res.ok,
    status: res.status,
    response: text.slice(0, 2000),
    provider: 'webhook',
  };
}

async function sendTelegram(phoneOrChatId, message, cfg) {
  const token = cfg.telegram?.botToken;
  if (!token) {
    return { ok: false, status: 0, response: 'telegram.botToken vazio no config.json', provider: 'telegram' };
  }
  const chatId = phoneOrChatId; // no Telegram o destino e chat_id (ou @user)
  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: message,
      parse_mode: cfg.telegram.parseMode || undefined,
    }),
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, response: text.slice(0, 2000), provider: 'telegram' };
}

async function sendWhatsApp(phone, message) {
  return wa.sendText(phone, message);
}

async function dispatch(phone, message, cfg) {
  const transport = (cfg.transport || 'log').toLowerCase();
  if (transport === 'whatsapp' || transport === 'baileys') return sendWhatsApp(phone, message);
  if (transport === 'webhook') return sendWebhook(phone, message, cfg);
  if (transport === 'telegram') return sendTelegram(phone, message, cfg);
  return sendLog(phone, message);
}

const campaign = {
  running: false,
  stop: false,
  phones: [],
  items: [],
  index: 0,
  total: 0,
  sent: 0,
  failed: 0,
  intervalSec: 60,
  message: '',
  currentPhone: '',
  nextSendAt: '',
  lastPhone: '',
  lastOk: null,
  lastAt: '',
  lastError: '',
  startedAt: '',
  timer: null,
};

function compactCampaignItems() {
  const all = campaign.items || [];
  if (all.length <= 120) return all;
  const done = all.filter((i) => i.status === 'ok' || i.status === 'failed').slice(-50);
  const active = all.filter((i) => i.status === 'sending');
  const queued = all.filter((i) => i.status === 'queued').slice(0, 30);
  return [...done, ...active, ...queued];
}

function campaignStatus() {
  return {
    ok: true,
    running: campaign.running,
    index: campaign.index,
    total: campaign.total,
    sent: campaign.sent,
    failed: campaign.failed,
    intervalSec: campaign.intervalSec,
    currentPhone: campaign.currentPhone,
    nextSendAt: campaign.nextSendAt,
    lastPhone: campaign.lastPhone,
    lastOk: campaign.lastOk,
    lastAt: campaign.lastAt,
    lastError: campaign.lastError,
    startedAt: campaign.startedAt,
    remaining: Math.max(0, campaign.total - campaign.index),
    items: compactCampaignItems(),
  };
}

function stopCampaign() {
  campaign.stop = true;
  if (campaign.timer) {
    clearTimeout(campaign.timer);
    campaign.timer = null;
  }
  campaign.running = false;
  campaign.currentPhone = '';
  campaign.nextSendAt = '';
}

async function tickCampaign() {
  if (campaign.stop || campaign.index >= campaign.total) {
    campaign.running = false;
    campaign.currentPhone = '';
    campaign.nextSendAt = '';
    campaign.timer = null;
    return;
  }

  const cfg = readConfig();
  const idx = campaign.index;
  const raw = campaign.phones[idx];
  const phone =
    cfg.transport === 'telegram' ? String(raw).trim() : normalizePhone(raw, cfg.phoneCountryPrefix);
  const message = campaign.message;

  campaign.currentPhone = phone || String(raw);
  campaign.nextSendAt = '';
  if (campaign.items[idx]) {
    campaign.items[idx].phone = campaign.currentPhone;
    campaign.items[idx].status = 'sending';
    campaign.items[idx].at = new Date().toISOString();
    campaign.items[idx].error = '';
  }

  if (!phone) {
    campaign.failed += 1;
    campaign.lastOk = false;
    campaign.lastError = `destino invalido: ${raw}`;
    campaign.lastPhone = String(raw);
    campaign.lastAt = new Date().toISOString();
    if (campaign.items[idx]) {
      campaign.items[idx].status = 'failed';
      campaign.items[idx].at = campaign.lastAt;
      campaign.items[idx].error = 'destino invalido';
    }
    appendLog({
      at: campaign.lastAt,
      phone: raw,
      message,
      ok: false,
      status: 0,
      response: 'destino invalido',
      mode: 'auto',
      provider: cfg.transport,
    });
  } else {
    try {
      const result = await dispatch(phone, message, cfg);
      campaign.lastPhone = phone;
      campaign.lastOk = !!result.ok;
      campaign.lastAt = new Date().toISOString();
      campaign.lastError = result.ok ? '' : String(result.response || '');
      if (result.ok) campaign.sent += 1;
      else campaign.failed += 1;
      if (campaign.items[idx]) {
        campaign.items[idx].status = result.ok ? 'ok' : 'failed';
        campaign.items[idx].at = campaign.lastAt;
        campaign.items[idx].error = campaign.lastError;
      }
      appendLog({
        at: campaign.lastAt,
        phone,
        message,
        ok: !!result.ok,
        status: result.status,
        response: result.response,
        mode: 'auto',
        provider: result.provider,
      });
    } catch (err) {
      campaign.failed += 1;
      campaign.lastOk = false;
      campaign.lastError = err.message || String(err);
      campaign.lastPhone = phone;
      campaign.lastAt = new Date().toISOString();
      if (campaign.items[idx]) {
        campaign.items[idx].status = 'failed';
        campaign.items[idx].at = campaign.lastAt;
        campaign.items[idx].error = campaign.lastError;
      }
      appendLog({
        at: campaign.lastAt,
        phone,
        message,
        ok: false,
        status: 0,
        response: campaign.lastError,
        mode: 'auto',
        provider: cfg.transport,
      });
    }
  }

  campaign.currentPhone = '';
  campaign.index += 1;

  if (campaign.stop || campaign.index >= campaign.total) {
    campaign.running = false;
    campaign.nextSendAt = '';
    campaign.timer = null;
    return;
  }

  const waitMs = Math.max((cfg.minIntervalSec || 5) * 1000, campaign.intervalSec * 1000);
  campaign.nextSendAt = new Date(Date.now() + waitMs).toISOString();
  campaign.timer = setTimeout(() => {
    tickCampaign().catch(() => {
      campaign.running = false;
      campaign.currentPhone = '';
      campaign.nextSendAt = '';
    });
  }, waitMs);
}

function auth(req, res, next) {
  const cfg = readConfig();
  const keys = cfg.apiKeys || [];
  const got = req.header('x-api-key') || req.header('x-panel-token') || req.query.key || '';
  if (got && keys.includes(got)) return next();
  return res.status(401).json({ ok: false, error: 'api key invalida — cole a chave no painel' });
}

const app = express();
app.use(express.json({ limit: '4mb' }));

// Static bundled artwork store (works seamlessly across UTF-8 git pushes + Docker)
const ASSET_BUFFERS = new Map();
try {
  const storePath = path.join(ROOT, 'public', 'assets-store.json');
  if (fs.existsSync(storePath)) {
    const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    for (const [name, entry] of Object.entries(parsed)) {
      if (entry && entry.data && entry.mime) {
        ASSET_BUFFERS.set(name, { mime: entry.mime, buf: Buffer.from(entry.data, 'base64') });
      }
    }
  }
} catch {}

app.get('/assets/:name', (req, res, next) => {
  const item = ASSET_BUFFERS.get(req.params.name);
  if (!item) return next();
  res.setHeader('Content-Type', item.mime);
  res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  return res.send(item.buf);
});

app.use(
  '/assets',
  express.static(path.join(ROOT, 'public', 'assets'), {
    maxAge: '7d',
    etag: true,
  })
);
app.use(
  express.static(path.join(ROOT, 'public'), {
    setHeaders(res, filePath) {
      if (/\.(html|css|js)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
    },
  })
);

function healthPayload() {
  const cfg = readConfig();
  const waStatus = wa.getStatus();
  return {
    ok: true,
    service: 'dispatch-api',
    version: '1.2.0',
    transport: cfg.transport,
    whatsapp: {
      status: waStatus.status,
      ready: waStatus.ready,
      hasQr: waStatus.hasQr,
      me: waStatus.me?.id || null,
      lastError: waStatus.lastError || '',
    },
  };
}

app.get('/health', (_req, res) => {
  res.json(healthPayload());
});

app.get('/v1/health', (_req, res) => {
  res.json(healthPayload());
});

app.get('/v1/panel-config', (_req, res) => {
  try {
    if (!fs.existsSync(THEME_FILE)) return res.json({ ok: true, config: null });
    const raw = fs.readFileSync(THEME_FILE, 'utf8');
    return res.json({ ok: true, config: JSON.parse(raw) });
  } catch {
    return res.json({ ok: true, config: null });
  }
});

app.post('/v1/panel-config', auth, (req, res) => {
  try {
    const incoming = req.body?.config;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      return res.status(400).json({ ok: false, error: 'config invalida' });
    }
    const serialized = JSON.stringify(incoming);
    if (serialized.length > 3_500_000) {
      return res.status(413).json({ ok: false, error: 'imagem ou config grande demais (max 3MB)' });
    }
    fs.writeFileSync(THEME_FILE, serialized, 'utf8');
    return res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

app.get('/v1/whatsapp/status', auth, async (_req, res) => {
  await wa.ensureStarted();
  res.json({ ok: true, ...wa.getStatus() });
});

app.post('/v1/whatsapp/logout', auth, async (_req, res) => {
  await wa.logout();
  res.json({ ok: true, ...wa.getStatus() });
});

app.get('/v1/logs', auth, (req, res) => {
  const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 80));
  res.json({ ok: true, items: recentLogs(limit) });
});

app.delete('/v1/logs', auth, (_req, res) => {
  try {
    clearLogs();
    return res.json({ ok: true, cleared: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/logs/clear', auth, (_req, res) => {
  try {
    clearLogs();
    return res.json({ ok: true, cleared: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

app.get('/v1/campaign', auth, (_req, res) => {
  res.json(campaignStatus());
});

app.post('/v1/campaign/stop', auth, (_req, res) => {
  stopCampaign();
  res.json(campaignStatus());
});

app.post('/v1/campaign/start', auth, async (req, res) => {
  if (campaign.running) {
    return res.status(409).json({ ok: false, error: 'ja existe campanha rodando; pare antes' });
  }

  const message = String(req.body?.message || '').trim();
  if (!message) return res.status(400).json({ ok: false, error: 'message e obrigatorio' });

  let phones = [];
  if (Array.isArray(req.body?.phones)) phones = req.body.phones.map(String);
  else if (req.body?.phones) phones = String(req.body.phones).split(/[\r\n,;]+/);
  phones = phones.map((p) => p.trim()).filter(Boolean);
  if (!phones.length) return res.status(400).json({ ok: false, error: 'informe ao menos 1 destino' });

  let interval = Number(req.body?.interval ?? 60);
  if (!Number.isFinite(interval) || interval < 1) interval = 60;
  const unit = String(req.body?.unit || 'seconds').toLowerCase();
  let intervalSec = unit.startsWith('min') ? interval * 60 : interval;

  const cfg = readConfig();
  const minSec = Number(cfg.minIntervalSec || 5);
  if (intervalSec < minSec) intervalSec = minSec;

  stopCampaign();
  campaign.stop = false;
  campaign.running = true;
  campaign.phones = phones;
  campaign.items = phones.map((raw, i) => ({
    seq: i + 1,
    raw,
    phone: cfg.transport === 'telegram' ? String(raw).trim() : (normalizePhone(raw, cfg.phoneCountryPrefix) || String(raw)),
    status: 'queued',
    at: '',
    error: '',
  }));
  campaign.total = phones.length;
  campaign.index = 0;
  campaign.sent = 0;
  campaign.failed = 0;
  campaign.message = message;
  campaign.intervalSec = intervalSec;
  campaign.startedAt = new Date().toISOString();
  campaign.currentPhone = '';
  campaign.nextSendAt = '';
  campaign.lastPhone = '';
  campaign.lastOk = null;
  campaign.lastAt = '';
  campaign.lastError = '';

  res.json(campaignStatus());
  tickCampaign().catch(() => {
    campaign.running = false;
  });
});

app.post('/v1/messages', auth, async (req, res) => {
  const cfg = readConfig();
  const message = String(req.body?.message || '').trim();
  const phoneRaw = String(req.body?.phone || req.body?.to || '').trim();
  if (!phoneRaw || !message) {
    return res.status(400).json({ ok: false, error: 'phone e message sao obrigatorios' });
  }

  const phone =
    cfg.transport === 'telegram' ? phoneRaw : normalizePhone(phoneRaw, cfg.phoneCountryPrefix);
  if (!phone) return res.status(400).json({ ok: false, error: 'destino invalido' });

  try {
    const result = await dispatch(phone, message, cfg);
    const entry = {
      at: new Date().toISOString(),
      phone,
      message,
      ok: !!result.ok,
      status: result.status,
      response: result.response,
      mode: 'manual',
      provider: result.provider,
    };
    appendLog(entry);
    if (result.ok) return res.json({ ok: true, phone, provider: result.provider, providerStatus: result.status });
    return res.status(502).json({
      ok: false,
      phone,
      provider: result.provider,
      providerStatus: result.status,
      error: result.response,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

const cfg0 = readConfig();
const port = Number(process.env.PORT || cfg0.port || 8080);

const server = app.listen(port, async () => {
  console.log('');
  console.log('Dispatch API (API propria) no ar');
  console.log(`  Painel:  http://localhost:${port}/`);
  console.log(`  Health:  http://localhost:${port}/health`);
  console.log(`  WhatsApp status: GET /v1/whatsapp/status`);
  console.log(`  Enviar:  POST /v1/messages`);
  console.log(`  Campanha: POST /v1/campaign/start`);
  console.log(`  Transporte atual: ${cfg0.transport}`);
  console.log('');
  if (String(cfg0.transport).toLowerCase() === 'whatsapp' || String(cfg0.transport).toLowerCase() === 'baileys') {
    try {
      await wa.start();
      console.log('Canal WhatsApp iniciando (escaneie o QR no painel se pedir).');
    } catch (err) {
      console.error('Falha ao iniciar WhatsApp:', err.message || err);
    }
  }
});

function gracefulShutdown() {
  stopCampaign();
  wa.shutdown();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);
