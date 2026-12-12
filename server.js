// language: Node 18+ ESM | dispatch-api — API propria de disparo + WhatsApp QR
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createWhatsAppChannel } from './whatsapp.js';
import {
  AI_PROVIDERS,
  canonicalOccasionKey,
  createAiConfigStore,
  createTemplateStore,
  createTrackingConfigStore,
  parseRecipientList,
  renderTemplate,
  resolveOccasionTemplate,
  rewriteWithAI,
  runWithConcurrency,
} from './personalizer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const CONFIG_PATH = path.join(ROOT, 'config.json');
const DATA_DIR = path.join(ROOT, 'data');
const LOG_FILE = path.join(DATA_DIR, 'sends.jsonl');
const THEME_FILE = path.join(DATA_DIR, 'panel-theme.json');
const AI_CONFIG_FILE = path.join(DATA_DIR, 'ai-config.json');
const TEMPLATES_FILE = path.join(DATA_DIR, 'occasion-templates.json');
const TRACKING_CONFIG_FILE = path.join(DATA_DIR, 'tracking-config.json');
const WA_AUTH_DIR = path.join(DATA_DIR, 'wa-auth');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const wa = createWhatsAppChannel({ authDir: WA_AUTH_DIR });
const aiStore = createAiConfigStore(AI_CONFIG_FILE);
const templateStore = createTemplateStore(TEMPLATES_FILE);
const trackingStore = createTrackingConfigStore(TRACKING_CONFIG_FILE);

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
  const s = String(phone || '').trim();
  const hasPlus = s.startsWith('+');
  const digits = s.replace(/\D/g, '');
  if (!digits) return null;
  if (hasPlus || digits.length >= 12) return digits;
  if (digits.length <= 11 && prefix) return prefix + digits;
  return digits;
}

function phoneMatchKeys(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return [];
  const keys = [digits];
  if (digits.startsWith('521') && digits.length === 13) keys.push('52' + digits.slice(3));
  else if (digits.startsWith('52') && digits.length === 12) keys.push('521' + digits.slice(2));
  return keys;
}

function buildRecentSentIndex(hours = 24) {
  const map = new Map();
  const h = Number(hours);
  if (!Number.isFinite(h) || h <= 0 || !fs.existsSync(LOG_FILE)) return map;
  const cutoffMs = Date.now() - h * 3600_000;
  try {
    const lines = fs.readFileSync(LOG_FILE, 'utf8').split(/\n+/).filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      let entry = null;
      try { entry = JSON.parse(lines[i]); } catch { continue; }
      if (!entry || !entry.ok || !entry.at) continue;
      const ms = new Date(entry.at).getTime();
      if (!Number.isFinite(ms)) continue;
      if (ms < cutoffMs) break;
      const keys = phoneMatchKeys(entry.phone);
      for (const k of keys) {
        if (!map.has(k)) {
          map.set(k, { at: entry.at, ms, occasion: entry.occasion || '' });
        }
      }
    }
  } catch {}
  return map;
}

function findRecentSent(recentIndex, phone) {
  if (!recentIndex || !recentIndex.size) return null;
  for (const k of phoneMatchKeys(phone)) {
    const hit = recentIndex.get(k);
    if (hit) return hit;
  }
  return null;
}

function csvEscapeCell(val) {
  const s = String(val ?? '').replace(/\r?\n/g, ' ').trim();
  if (!s) return '';
  if (/[;"\t,]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function leadsToCsv(leads) {
  if (!Array.isArray(leads) || !leads.length) return '';
  const preferredOrder = [
    'nome', 'ocasiao', 'valor_simulado', 'valor_pedido', 'onde_parou',
    'status_pagamento', 'metodo_pagamento', 'referencia', 'email', 'oferta', 'obs',
  ];
  const presentCols = new Set();
  for (const lead of leads) {
    if (lead.name) presentCols.add('nome');
    if (lead.occasion) presentCols.add('ocasiao');
    if (lead.email) presentCols.add('email');
    if (lead.obs) presentCols.add('obs');
    if (lead.vars && typeof lead.vars === 'object') {
      for (const [k, v] of Object.entries(lead.vars)) {
        if (v && k !== 'numero' && k !== 'telefone' && k !== 'phone') presentCols.add(k);
      }
    }
  }
  const cols = [
    ...preferredOrder.filter((c) => presentCols.has(c)),
    ...[...presentCols].filter((c) => !preferredOrder.includes(c)),
  ];
  const header = ['numero', ...cols].join(';');
  const rows = leads.map((lead) => {
    const vars = lead.vars || {};
    const cells = [
      lead.phone || '',
      ...cols.map((c) => {
        if (c === 'nome') return lead.name || vars.nome || '';
        if (c === 'ocasiao') return lead.occasion || vars.ocasiao || '';
        if (c === 'email') return lead.email || vars.email || '';
        if (c === 'obs') return lead.obs || vars.obs || '';
        return vars[c] || '';
      }),
    ];
    return cells.map(csvEscapeCell).join(';');
  });
  return [header, ...rows].join('\n');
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
  intervalMaxSec: 60,
  message: '',
  occasionTemplates: null,
  ai: { enabled: false, tone: 'natural', instruction: '', creativity: 'media' },
  currentPhone: '',
  nextSendAt: '',
  lastPhone: '',
  lastOk: null,
  lastAt: '',
  lastError: '',
  startedAt: '',
  timer: null,
};

function sanitizeCampaignItem(i) {
  return {
    seq: i.seq,
    raw: i.raw,
    phone: i.phone,
    name: i.name || '',
    occasion: i.occasion || '',
    source: i.source || 'base',
    message: i.message ? String(i.message).slice(0, 240) : '',
    status: i.status,
    at: i.at || '',
    error: i.error || '',
    aiError: i.aiError || '',
  };
}

function compactCampaignItems() {
  const all = campaign.items || [];
  if (all.length <= 120) return all.map(sanitizeCampaignItem);
  const done = all.filter((i) => i.status === 'ok' || i.status === 'failed').slice(-50);
  const active = all.filter((i) => i.status === 'sending');
  const queued = all.filter((i) => i.status === 'queued').slice(0, 30);
  return [...done, ...active, ...queued].map(sanitizeCampaignItem);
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
    intervalMaxSec: campaign.intervalMaxSec,
    aiEnabled: !!campaign.ai?.enabled,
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

async function resolveItemMessage(item, idx) {
  if (item.message && String(item.message).trim()) {
    return {
      baseMessage: item.baseMessage || item.message,
      message: String(item.message).trim(),
      source: item.source || 'edited',
      aiError: item.aiError || '',
    };
  }
  const picked = resolveOccasionTemplate(item, campaign.message, campaign.occasionTemplates);
  const rendered = renderTemplate(picked.template, item);
  let finalMessage = rendered.text;
  let source = rendered.source;
  let aiError = '';

  if (campaign.ai?.enabled && finalMessage) {
    const aiCfg = aiStore.resolve();
    if (aiCfg.configured) {
      const rw = await rewriteWithAI({
        aiConfig: aiCfg,
        baseMessage: finalMessage,
        recipient: item,
        tone: campaign.ai.tone || 'natural',
        instruction: campaign.ai.instruction || '',
        creativity: campaign.ai.creativity || 'media',
        variationSeed: idx + 1,
      });
      if (rw.ok && rw.message) {
        finalMessage = rw.message;
        source = 'ai';
      } else {
        finalMessage = rw.fallbackMessage || finalMessage;
        source = 'fallback';
        aiError = rw.error || 'falha na IA (fallback aplicado)';
      }
    } else {
      aiError = 'IA sem chave (usando texto base)';
    }
  }

  return {
    baseMessage: rendered.text,
    message: finalMessage,
    source,
    aiError,
  };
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
  const item = campaign.items[idx] || {
    seq: idx + 1,
    raw: campaign.phones[idx],
    phone:
      cfg.transport === 'telegram'
        ? String(campaign.phones[idx] || '').trim()
        : normalizePhone(campaign.phones[idx], cfg.phoneCountryPrefix),
    valid: false,
    name: '',
    occasion: '',
    obs: '',
    vars: {},
  };

  const phone = item.valid ? item.phone : null;
  campaign.currentPhone = item.phone || String(item.raw || '');
  campaign.nextSendAt = '';
  item.status = 'sending';
  item.at = new Date().toISOString();
  item.error = '';

  const resolved = await resolveItemMessage(item, idx);
  if (campaign.stop) {
    campaign.running = false;
    campaign.currentPhone = '';
    campaign.nextSendAt = '';
    campaign.timer = null;
    return;
  }

  const message = resolved.message;
  item.baseMessage = resolved.baseMessage;
  item.message = message;
  item.source = resolved.source;
  item.aiError = resolved.aiError;

  if (!phone || !message) {
    const errMsg = !phone ? `destino invalido: ${item.raw}` : 'mensagem vazia apos personalizacao';
    campaign.failed += 1;
    campaign.lastOk = false;
    campaign.lastError = errMsg;
    campaign.lastPhone = String(item.raw || '');
    campaign.lastAt = new Date().toISOString();
    item.status = 'failed';
    item.at = campaign.lastAt;
    item.error = !phone ? 'destino invalido' : 'mensagem vazia';
    appendLog({
      at: campaign.lastAt,
      phone: item.raw,
      name: item.name || '',
      occasion: item.occasion || '',
      message,
      source: item.source,
      ok: false,
      status: 0,
      response: item.error,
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
      item.status = result.ok ? 'ok' : 'failed';
      item.at = campaign.lastAt;
      item.error = campaign.lastError;
      appendLog({
        at: campaign.lastAt,
        phone,
        name: item.name || '',
        occasion: item.occasion || '',
        message,
        source: item.source,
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
      item.status = 'failed';
      item.at = campaign.lastAt;
      item.error = campaign.lastError;
      appendLog({
        at: campaign.lastAt,
        phone,
        name: item.name || '',
        occasion: item.occasion || '',
        message,
        source: item.source,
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

  const floorSec = Math.max(Number(cfg.minIntervalSec || 5), campaign.intervalSec);
  const ceilSec = Math.max(floorSec, campaign.intervalMaxSec || floorSec);
  const chosenSec =
    ceilSec > floorSec ? floorSec + Math.floor(Math.random() * (ceilSec - floorSec + 1)) : floorSec;
  const waitMs = chosenSec * 1000;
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
  const aiStatus = aiStore.getPublicStatus();
  const trackingStatus = trackingStore.getPublicStatus();
  return {
    ok: true,
    service: 'dispatch-api',
    version: '1.4.0',
    transport: cfg.transport,
    ai: {
      configured: aiStatus.configured,
      provider: aiStatus.configured ? aiStatus.provider : null,
      model: aiStatus.configured ? aiStatus.model : null,
      source: aiStatus.source,
    },
    tracking: {
      configured: trackingStatus.configured,
      baseUrl: trackingStatus.baseUrl,
      source: trackingStatus.source,
    },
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

app.get('/v1/ai/config', auth, (_req, res) => {
  res.json({ ok: true, ...aiStore.getPublicStatus() });
});

app.post('/v1/ai/config', auth, (req, res) => {
  try {
    const status = aiStore.save({
      provider: req.body?.provider,
      apiKey: req.body?.apiKey,
      model: req.body?.model,
      baseUrl: req.body?.baseUrl,
    });
    return res.json({ ok: true, ...status });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.delete('/v1/ai/config', auth, (_req, res) => {
  try {
    const status = aiStore.clear();
    return res.json({ ok: true, ...status });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/ai/test', auth, async (req, res) => {
  try {
    let aiCfg = aiStore.resolve();
    const overrideKey = String(req.body?.apiKey || '').trim();
    if (overrideKey) {
      const prov = AI_PROVIDERS[req.body?.provider] ? req.body.provider : 'openai';
      const meta = AI_PROVIDERS[prov];
      aiCfg = {
        configured: true,
        source: 'test',
        provider: prov,
        apiKey: overrideKey,
        model: String(req.body?.model || meta.defaultModel).trim() || meta.defaultModel,
        baseUrl: prov === 'custom' ? String(req.body?.baseUrl || '').trim() : meta.baseUrl,
      };
    }
    if (!aiCfg.configured) {
      return res.status(400).json({ ok: false, error: 'Nenhuma chave de IA configurada ainda.' });
    }
    const sample = await rewriteWithAI({
      aiConfig: aiCfg,
      baseMessage: 'Olá João, tudo bem? Passando pra confirmar seu atendimento de renovação amanhã às 14h.',
      recipient: { name: 'João', occasion: 'renovação', obs: 'cliente VIP' },
      tone: String(req.body?.tone || 'natural'),
      instruction: String(req.body?.instruction || ''),
      creativity: String(req.body?.creativity || 'media'),
      variationSeed: 1,
    });
    if (!sample.ok) {
      return res.status(502).json({ ok: false, error: sample.error });
    }
    return res.json({
      ok: true,
      provider: sample.provider,
      model: sample.model,
      latencyMs: sample.latencyMs,
      sample: sample.message,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

app.get('/v1/templates', auth, (_req, res) => {
  res.json({ ok: true, ...templateStore.get() });
});

app.post('/v1/templates', auth, (req, res) => {
  try {
    const incoming = req.body?.templates;
    const saved = templateStore.save(incoming);
    return res.json({ ok: true, ...saved });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.get('/v1/tracking/config', auth, (_req, res) => {
  res.json({ ok: true, ...trackingStore.getPublicStatus() });
});

app.post('/v1/tracking/config', auth, (req, res) => {
  try {
    const status = trackingStore.save({
      baseUrl: req.body?.baseUrl,
      token: req.body?.token,
    });
    return res.json({ ok: true, ...status });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.delete('/v1/tracking/config', auth, (_req, res) => {
  try {
    const status = trackingStore.clear();
    return res.json({ ok: true, ...status });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

async function fetchTrackingEndpoint(queryObj) {
  const cfg = trackingStore.resolve();
  if (!cfg.configured) {
    const err = new Error('Tracking ainda não configurado. Informe URL e token em "Configurar Tracking".');
    err.status = 400;
    throw err;
  }
  const url = new URL('/api/dispatch/leads', cfg.baseUrl);
  for (const [k, v] of Object.entries(queryObj || {})) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      url.searchParams.set(k, String(v));
    }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: 'application/json',
      },
    });
    const text = await res.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch {}
    if (!res.ok || !parsed?.ok) {
      const msg = parsed?.error || `Tracking respondeu HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status >= 400 && res.status < 500 ? res.status : 502;
      throw err;
    }
    return parsed;
  } catch (err) {
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error('Tempo limite excedido ao consultar o painel de Tracking.');
      timeoutErr.status = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

app.get('/v1/tracking/offers', auth, async (_req, res) => {
  try {
    const data = await fetchTrackingEndpoint({ metaOnly: '1' });
    return res.json({ ok: true, offers: data.offers || [], generatedAt: data.generatedAt || '' });
  } catch (err) {
    return res.status(err.status || 502).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/tracking/pull', auth, async (req, res) => {
  try {
    const days = req.body?.days !== undefined ? Number(req.body.days) : 7;
    const environment = String(req.body?.environment || 'LIVE').toUpperCase();
    const projectId = String(req.body?.projectId || '').trim();
    const occasion = String(req.body?.occasion || 'all_unpaid').trim();
    const excludePaid = req.body?.excludePaid !== undefined ? Boolean(req.body.excludePaid) : occasion !== 'pos_venda';
    const limit = Math.min(500, Math.max(1, Number(req.body?.limit || 250)));
    const cooldownHours = Math.max(0, Number(req.body?.cooldownHours ?? 24) || 0);

    const data = await fetchTrackingEndpoint({
      days: [0, 1, 7, 30, 90].includes(days) ? days : 7,
      environment: ['LIVE', 'TEST', 'ALL'].includes(environment) ? environment : 'LIVE',
      projectId,
      occasion,
      excludePaid: excludePaid ? 'true' : 'false',
      limit,
    });

    const recentIndex = buildRecentSentIndex(cooldownHours);
    let recentSentCount = 0;
    const leads = (data.leads || []).map((lead) => {
      const recent = findRecentSent(recentIndex, lead.phone);
      if (recent) recentSentCount += 1;
      return {
        ...lead,
        recentSentAt: recent ? recent.at : '',
      };
    });

    return res.json({
      ok: true,
      generatedAt: data.generatedAt,
      filters: data.filters,
      offers: data.offers || [],
      summary: {
        ...(data.summary || {}),
        recentSentCount,
      },
      leads,
      csvText: leadsToCsv(leads),
    });
  } catch (err) {
    return res.status(err.status || 502).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/campaign/preview', auth, async (req, res) => {
  const cfg = readConfig();
  const message = String(req.body?.message || '').trim();
  const occasionTemplates =
    req.body?.occasionTemplates && typeof req.body.occasionTemplates === 'object' && !Array.isArray(req.body.occasionTemplates)
      ? req.body.occasionTemplates
      : null;
  const cooldownHours = Math.max(0, Number(req.body?.cooldownHours ?? 24) || 0);
  const rawInput = Array.isArray(req.body?.recipients) && req.body.recipients.length
    ? req.body.recipients
    : req.body?.phones;

  const parsed = parseRecipientList(rawInput, {
    normalizePhoneFn: normalizePhone,
    prefix: cfg.phoneCountryPrefix,
    transport: cfg.transport,
  });

  if (!parsed.length) {
    return res.status(400).json({ ok: false, error: 'informe ao menos 1 destino para gerar prévia' });
  }

  const hasAnyOccasionTpl =
    occasionTemplates && Object.values(occasionTemplates).some((v) => String(v || '').trim().length > 0);
  if (!message && !hasAnyOccasionTpl && parsed.some((p) => !p.message)) {
    return res.status(400).json({ ok: false, error: 'escreva o texto base da fila primeiro' });
  }

  const aiReq = req.body?.ai && typeof req.body.ai === 'object' ? req.body.ai : {};
  const aiEnabled = !!aiReq.enabled;
  const aiCfg = aiStore.resolve();
  const canUseAi = aiEnabled && aiCfg.configured;

  const maxCap = canUseAi ? 40 : 250;
  const reqLimit = Number(req.body?.limit || maxCap);
  const limit = Math.min(maxCap, Math.max(1, Number.isFinite(reqLimit) ? reqLimit : maxCap));
  const slice = parsed.slice(0, limit);
  const truncated = parsed.length > slice.length;
  const recentIndex = buildRecentSentIndex(cooldownHours);

  let aiUsed = 0;
  let aiFallbacks = 0;
  let recentSkippedCount = 0;

  const items = await runWithConcurrency(slice, canUseAi ? 4 : 20, async (rec, idx) => {
    const picked = resolveOccasionTemplate(rec, message, occasionTemplates);
    const rendered = renderTemplate(picked.template, rec);
    let finalMessage = rendered.text;
    let source = rendered.source;
    let aiError = '';

    const recent = findRecentSent(recentIndex, rec.phone);
    const skippedRecent = Boolean(recent);
    if (skippedRecent) recentSkippedCount += 1;

    if (canUseAi && finalMessage && !skippedRecent) {
      const rw = await rewriteWithAI({
        aiConfig: aiCfg,
        baseMessage: finalMessage,
        recipient: rec,
        tone: String(aiReq.tone || 'natural'),
        instruction: String(aiReq.instruction || ''),
        creativity: String(aiReq.creativity || 'media'),
        variationSeed: idx + 1 + Math.floor(Math.random() * 97),
      });
      if (rw.ok && rw.message) {
        finalMessage = rw.message;
        source = 'ai';
        aiUsed += 1;
      } else {
        finalMessage = rw.fallbackMessage || finalMessage;
        source = 'fallback';
        aiError = rw.error || 'falha na IA';
        aiFallbacks += 1;
      }
    } else if (aiEnabled && !aiCfg.configured && !skippedRecent) {
      aiError = 'IA sem chave — usando variáveis + spintax';
    }

    return {
      seq: idx + 1,
      raw: rec.raw,
      phone: rec.phone,
      valid: rec.valid,
      name: rec.name,
      occasion: rec.occasion,
      matchedOccasion: picked.matchedOccasion,
      usedOccasionTemplate: picked.usedOccasionTemplate,
      obs: rec.obs,
      vars: rec.vars,
      baseMessage: rendered.text,
      message: finalMessage,
      source,
      aiError,
      recentSentAt: recent ? recent.at : '',
      recentAgoMin: recent ? Math.max(1, Math.round((Date.now() - recent.ms) / 60000)) : 0,
      skippedRecent,
    };
  });

  return res.json({
    ok: true,
    totalParsed: parsed.length,
    previewCount: items.length,
    truncated,
    cooldownHours,
    recentSkippedCount,
    aiConfigured: aiCfg.configured,
    aiProvider: aiCfg.configured ? aiCfg.provider : null,
    aiModel: aiCfg.configured ? aiCfg.model : null,
    aiUsed,
    aiFallbacks,
    items,
  });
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

  const cfg = readConfig();
  const message = String(req.body?.message || '').trim();
  const occasionTemplates =
    req.body?.occasionTemplates && typeof req.body.occasionTemplates === 'object' && !Array.isArray(req.body.occasionTemplates)
      ? req.body.occasionTemplates
      : null;
  const usingRecipientsArray = Array.isArray(req.body?.recipients) && req.body.recipients.length > 0;
  const rawInput = usingRecipientsArray ? req.body.recipients : req.body?.phones;

  let parsed = parseRecipientList(rawInput, {
    normalizePhoneFn: normalizePhone,
    prefix: cfg.phoneCountryPrefix,
    transport: cfg.transport,
  });

  // Preserve explicit per-item skip flag from reviewed preview
  if (usingRecipientsArray) {
    const skippedSet = new Set();
    req.body.recipients.forEach((r, idx) => {
      if (r && typeof r === 'object' && r.skippedRecent) skippedSet.add(idx);
    });
    if (skippedSet.size) {
      parsed = parsed.filter((_p, idx) => !skippedSet.has(idx));
    }
  }

  const cooldownHours = Math.max(0, Number(req.body?.cooldownHours ?? 0) || 0);
  let skippedRecentTotal = 0;
  if (!usingRecipientsArray && cooldownHours > 0) {
    const recentIndex = buildRecentSentIndex(cooldownHours);
    if (recentIndex.size) {
      const before = parsed.length;
      parsed = parsed.filter((p) => !findRecentSent(recentIndex, p.phone));
      skippedRecentTotal = before - parsed.length;
    }
  }

  if (!parsed.length) {
    const msgErr = skippedRecentTotal > 0
      ? `todos os ${skippedRecentTotal} destinos já receberam envio nas últimas ${cooldownHours}h`
      : 'informe ao menos 1 destino';
    return res.status(400).json({ ok: false, error: msgErr });
  }

  const hasAnyOccasionTpl =
    occasionTemplates && Object.values(occasionTemplates).some((v) => String(v || '').trim().length > 0);
  const hasAllCustomMessages = parsed.every((p) => typeof p.message === 'string' && p.message.trim());
  if (!message && !hasAnyOccasionTpl && !hasAllCustomMessages) {
    return res.status(400).json({ ok: false, error: 'message e obrigatorio' });
  }

  let interval = Number(req.body?.interval ?? 60);
  if (!Number.isFinite(interval) || interval < 1) interval = 60;
  const unit = String(req.body?.unit || 'seconds').toLowerCase();
  let intervalSec = unit.startsWith('min') ? interval * 60 : interval;

  const minSec = Number(cfg.minIntervalSec || 5);
  if (intervalSec < minSec) intervalSec = minSec;

  let intervalMaxSec = intervalSec;
  if (req.body?.intervalMax !== undefined && req.body?.intervalMax !== '' && req.body?.intervalMax !== null) {
    const rawMax = Number(req.body.intervalMax);
    if (Number.isFinite(rawMax) && rawMax > 0) {
      const converted = unit.startsWith('min') ? rawMax * 60 : rawMax;
      if (converted > intervalSec) intervalMaxSec = Math.round(converted);
    }
  }

  const aiReq = req.body?.ai && typeof req.body.ai === 'object' ? req.body.ai : {};
  const aiOpts = {
    enabled: !!aiReq.enabled,
    tone: String(aiReq.tone || 'natural'),
    instruction: String(aiReq.instruction || '').slice(0, 600),
    creativity: String(aiReq.creativity || 'media'),
  };

  stopCampaign();
  campaign.stop = false;
  campaign.running = true;
  campaign.phones = parsed.map((p) => p.raw);
  campaign.items = parsed.map((p, i) => ({
    seq: i + 1,
    raw: p.raw,
    phone: p.phone,
    valid: p.valid,
    name: p.name || '',
    occasion: p.occasion || '',
    obs: p.obs || '',
    vars: p.vars || {},
    baseMessage: p.baseMessage || '',
    message: typeof p.message === 'string' && p.message.trim() ? p.message.trim() : '',
    source: p.source || (typeof p.message === 'string' && p.message.trim() ? 'edited' : 'base'),
    status: 'queued',
    at: '',
    error: '',
    aiError: '',
  }));
  campaign.total = parsed.length;
  campaign.index = 0;
  campaign.sent = 0;
  campaign.failed = 0;
  campaign.message = message;
  campaign.occasionTemplates = occasionTemplates;
  campaign.intervalSec = intervalSec;
  campaign.intervalMaxSec = intervalMaxSec;
  campaign.ai = aiOpts;
  campaign.startedAt = new Date().toISOString();
  campaign.currentPhone = '';
  campaign.nextSendAt = '';
  campaign.lastPhone = '';
  campaign.lastOk = null;
  campaign.lastAt = '';
  campaign.lastError = '';

  res.json({ ...campaignStatus(), skippedRecentTotal });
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
