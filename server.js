// language: Node 22+ ESM | dispatch-api v2 — Multi-workspace Dispatch + Login + SQLite + Universal Webhooks + Bases + Multi-WhatsApp + Dual AI
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  ADMIN_WORKSPACE_ID,
  createDatabase,
  verifyPassword,
} from './db.js';
import { createWhatsAppManager } from './wa-manager.js';
import {
  AI_PROVIDERS,
  DEFAULT_OCCASION_TEMPLATES,
  maskSecret,
  normalizeKey,
  parseRecipientList,
  readEnvAiConfig,
  renderTemplate,
  resolveOccasionTemplate,
  rewriteWithAI,
  runWithConcurrency,
} from './personalizer.js';
import {
  WEBHOOK_PLATFORMS,
  buildSimulatedWebhookPayload,
  computeScheduledTime,
  parseUniversalWebhook,
} from './webhooks.js';
import {
  ACTIVE_HONEYPOT_PATHS_DISPLAY,
  createSecurityEngine,
  extractClientIp,
  parseDeviceLabel,
} from './security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const CONFIG_PATH = path.join(ROOT, 'config.json');
const DATA_DIR = path.join(ROOT, 'data');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function readConfig() {
  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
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

const legacyCfg0 = readConfig();
const store = createDatabase({ dataDir: DATA_DIR, legacyConfig: legacyCfg0 });
const waManager = createWhatsAppManager({ dataDir: DATA_DIR, store });
const sec = createSecurityEngine({ store, waManager });

// ---- Phone & CSV Helpers ----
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

function findRecentSent(recentIndex, phone) {
  if (!recentIndex || !recentIndex.size) return null;
  for (const k of phoneMatchKeys(phone)) {
    const hit = recentIndex.get(k);
    if (hit) return hit;
  }
  return null;
}

function isInSet(phoneSet, phone) {
  if (!phoneSet || !phoneSet.size) return false;
  for (const k of phoneMatchKeys(phone)) {
    if (phoneSet.has(k)) return true;
  }
  return false;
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
    'nome', 'ocasiao', 'valor_simulado', 'valor_pedido', 'produto', 'onde_parou',
    'status_pagamento', 'metodo_pagamento', 'referencia', 'link', 'email', 'oferta', 'obs',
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

// ---- Workspace KV Helpers (Templates, Tracking, Dual AI) ----
function getWorkspaceTemplates(workspaceId) {
  const saved = store.kvGet(workspaceId, 'templates');
  const rawMap = saved?.value?.templates || saved?.value || {};
  const merged = { ...DEFAULT_OCCASION_TEMPLATES };
  const customKeys = [];
  if (rawMap && typeof rawMap === 'object') {
    for (const [k, v] of Object.entries(rawMap)) {
      const nk = normalizeKey(k);
      if (!nk || typeof v !== 'string') continue;
      const clean = v.trim();
      if (clean) {
        merged[nk] = clean;
        if (!(nk in DEFAULT_OCCASION_TEMPLATES)) customKeys.push(nk);
      }
    }
  }
  return {
    templates: merged,
    defaults: { ...DEFAULT_OCCASION_TEMPLATES },
    customKeys,
    savedAt: saved?.updatedAt || '',
  };
}

function saveWorkspaceTemplates(workspaceId, incoming) {
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
    throw new Error('Modelos inválidos.');
  }
  const prevSaved = store.kvGet(workspaceId, 'templates');
  const prev = prevSaved?.value?.templates || prevSaved?.value || {};
  const next = { ...prev };
  for (const [k, v] of Object.entries(incoming).slice(0, 60)) {
    const nk = normalizeKey(k);
    if (!nk) continue;
    const clean = String(v ?? '').trim().slice(0, 4000);
    if (!clean) delete next[nk];
    else next[nk] = clean;
  }
  store.kvSet(workspaceId, 'templates', { templates: next });
  return getWorkspaceTemplates(workspaceId);
}

function resolveMasterAiConfig() {
  const saved = store.platformGet('master_ai')?.value;
  if (saved && String(saved.apiKey || '').trim()) {
    const provider = AI_PROVIDERS[saved.provider] ? saved.provider : 'openai';
    const meta = AI_PROVIDERS[provider];
    return {
      configured: true,
      source: 'platform',
      provider,
      apiKey: String(saved.apiKey).trim(),
      model: String(saved.model || meta.defaultModel).trim(),
      baseUrl: String(saved.baseUrl || meta.baseUrl).trim(),
    };
  }
  const envAi = readEnvAiConfig();
  if (envAi.configured) return { ...envAi, source: 'env' };
  return {
    configured: false,
    source: 'none',
    provider: 'groq',
    apiKey: '',
    model: AI_PROVIDERS.groq.defaultModel,
    baseUrl: AI_PROVIDERS.groq.baseUrl,
  };
}

function getMasterAiPublicStatus() {
  const cfg = resolveMasterAiConfig();
  return {
    configured: cfg.configured,
    source: cfg.source,
    provider: cfg.provider,
    model: cfg.model,
    baseUrl: cfg.provider === 'custom' ? cfg.baseUrl : '',
    keyHint: cfg.configured ? maskSecret(cfg.apiKey) : '',
    providers: Object.values(AI_PROVIDERS).map((p) => ({
      id: p.id,
      label: p.label,
      defaultModel: p.defaultModel,
      models: p.models,
    })),
  };
}

function saveMasterAiConfig({ provider, apiKey, model, baseUrl }) {
  const prev = store.platformGet('master_ai')?.value || {};
  const prov = AI_PROVIDERS[provider] ? provider : (prev.provider || 'groq');
  const meta = AI_PROVIDERS[prov];
  const cleanKey = apiKey !== undefined && String(apiKey).trim()
    ? String(apiKey).trim()
    : String(prev.apiKey || '').trim();
  if (!cleanKey) throw new Error('Informe a API Key mestre da plataforma.');
  const cleanBase = prov === 'custom' ? String(baseUrl || prev.baseUrl || '').trim() : meta.baseUrl;
  if (prov === 'custom' && !cleanBase) throw new Error('Para Custom/Ollama, informe o endpoint OpenAI-compatível.');
  store.platformSet('master_ai', {
    provider: prov,
    apiKey: cleanKey,
    model: String(model || meta.defaultModel).trim() || meta.defaultModel,
    baseUrl: cleanBase,
  });
  return getMasterAiPublicStatus();
}

function resolveWorkspaceAi(workspaceId) {
  const ws = store.getWorkspaceById(workspaceId);
  const quota = store.getAiQuotaState(workspaceId);
  const own = store.kvGet(workspaceId, 'ai_config')?.value;

  // 1. Workspace's own BYOK key takes priority (unlimited, client pays)
  if (own && String(own.apiKey || '').trim()) {
    const provider = AI_PROVIDERS[own.provider] ? own.provider : 'openai';
    const meta = AI_PROVIDERS[provider];
    return {
      configured: true,
      source: 'panel',
      usesQuota: false,
      quotaExceeded: false,
      provider,
      apiKey: String(own.apiKey).trim(),
      model: String(own.model || meta.defaultModel).trim(),
      baseUrl: String(own.baseUrl || meta.baseUrl).trim(),
      quota,
    };
  }

  // 2. Platform Master AI (IA Inclusa no plano)
  if (ws && ws.aiMode === 'included') {
    const master = resolveMasterAiConfig();
    if (master.configured) {
      const exceeded = !quota.unlimited && quota.remaining <= 0;
      return {
        configured: !exceeded,
        source: 'included',
        usesQuota: true,
        quotaExceeded: exceeded,
        provider: master.provider,
        apiKey: exceeded ? '' : master.apiKey,
        model: master.model,
        baseUrl: master.baseUrl,
        quota,
      };
    }
  }

  return {
    configured: false,
    source: 'none',
    usesQuota: false,
    quotaExceeded: false,
    provider: 'groq',
    apiKey: '',
    model: AI_PROVIDERS.groq.defaultModel,
    baseUrl: AI_PROVIDERS.groq.baseUrl,
    quota,
  };
}

function getWorkspaceAiPublicStatus(workspaceId) {
  const cfg = resolveWorkspaceAi(workspaceId);
  const master = resolveMasterAiConfig();
  return {
    configured: cfg.configured,
    source: cfg.source,
    usesQuota: cfg.usesQuota,
    quotaExceeded: cfg.quotaExceeded,
    quota: cfg.quota,
    platformAiAvailable: master.configured,
    provider: cfg.provider,
    model: cfg.model,
    baseUrl: cfg.provider === 'custom' && cfg.source === 'panel' ? cfg.baseUrl : '',
    keyHint: cfg.source === 'panel' ? maskSecret(cfg.apiKey) : '',
    providers: Object.values(AI_PROVIDERS).map((p) => ({
      id: p.id,
      label: p.label,
      defaultModel: p.defaultModel,
      models: p.models,
    })),
  };
}

function saveWorkspaceAiConfig(workspaceId, { provider, apiKey, model, baseUrl }) {
  const prev = store.kvGet(workspaceId, 'ai_config')?.value || {};
  const prov = AI_PROVIDERS[provider] ? provider : (prev.provider || 'openai');
  const meta = AI_PROVIDERS[prov];
  const cleanKey = apiKey !== undefined && String(apiKey).trim()
    ? String(apiKey).trim()
    : String(prev.apiKey || '').trim();
  if (!cleanKey) throw new Error('Informe a API Key do provedor de IA.');
  const cleanBase = prov === 'custom' ? String(baseUrl || prev.baseUrl || '').trim() : meta.baseUrl;
  if (prov === 'custom' && !cleanBase) {
    throw new Error('Para provedor Custom/Ollama, informe a URL do endpoint OpenAI-compatível.');
  }
  store.kvSet(workspaceId, 'ai_config', {
    provider: prov,
    apiKey: cleanKey,
    model: String(model || meta.defaultModel).trim() || meta.defaultModel,
    baseUrl: cleanBase,
  });
  return getWorkspaceAiPublicStatus(workspaceId);
}

function cleanBaseUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.origin;
  } catch {
    return '';
  }
}

function resolveWorkspaceTracking(workspaceId) {
  const saved = store.kvGet(workspaceId, 'tracking_config')?.value;
  if (saved && cleanBaseUrl(saved.baseUrl) && String(saved.token || '').trim()) {
    return {
      configured: true,
      source: 'panel',
      baseUrl: cleanBaseUrl(saved.baseUrl),
      token: String(saved.token).trim(),
    };
  }
  // Env fallback ONLY for Admin workspace (keeps Noctra connected automatically without leaking to clients!)
  if (workspaceId === ADMIN_WORKSPACE_ID) {
    const envUrl = cleanBaseUrl(process.env.TRACKING_BASE_URL || process.env.NOCTRA_BASE_URL || '');
    const envTok = String(process.env.TRACKING_SYNC_TOKEN || process.env.DISPATCH_SYNC_TOKEN || '').trim();
    if (envUrl && envTok) {
      return { configured: true, source: 'env', baseUrl: envUrl, token: envTok };
    }
  }
  return {
    configured: false,
    source: 'none',
    baseUrl: cleanBaseUrl(saved?.baseUrl || (workspaceId === ADMIN_WORKSPACE_ID ? 'https://noctra.yubabahub.online' : '')),
    token: '',
  };
}

function getWorkspaceTrackingPublicStatus(workspaceId) {
  const cfg = resolveWorkspaceTracking(workspaceId);
  return {
    configured: cfg.configured,
    source: cfg.source,
    baseUrl: cfg.baseUrl,
    tokenHint: cfg.configured ? maskSecret(cfg.token) : '',
  };
}

// ---- Transports ----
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

async function dispatchForWorkspace(workspaceId, phone, message, cfg, channelId = '') {
  const transport = (cfg.transport || 'whatsapp').toLowerCase();
  if (transport === 'whatsapp' || transport === 'baileys') {
    return waManager.sendText(workspaceId, phone, message, channelId);
  }
  if (transport === 'webhook') {
    const body = deepReplace(structuredClone(cfg.webhook.bodyTemplate), phone, message);
    const res = await fetch(cfg.webhook.url, {
      method: 'POST',
      headers: cfg.webhook.headers || { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, response: text.slice(0, 2000), provider: 'webhook', channelId: '' };
  }
  if (transport === 'telegram') {
    const token = cfg.telegram?.botToken;
    if (!token) return { ok: false, status: 0, response: 'telegram.botToken vazio', provider: 'telegram', channelId: '' };
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: phone, text: message, parse_mode: cfg.telegram.parseMode || undefined }),
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, response: text.slice(0, 2000), provider: 'telegram', channelId: '' };
  }
  return { ok: true, status: 200, response: 'log-transport: queued locally', provider: 'log', channelId: channelId || 'log' };
}

// ---- Persistent Multi-Workspace Campaign Runner ----
const activeRunners = new Map(); // workspaceId -> { campaignId, timer, stop, currentPhone }

function campaignStatusForWorkspace(workspaceId) {
  const camp = store.getLatestCampaign(workspaceId);
  const runner = activeRunners.get(workspaceId);
  if (!camp) {
    return {
      ok: true,
      id: '',
      running: false,
      index: 0,
      total: 0,
      sent: 0,
      failed: 0,
      intervalSec: 60,
      intervalMaxSec: 60,
      aiEnabled: false,
      channelId: '',
      currentPhone: '',
      nextSendAt: '',
      lastPhone: '',
      lastOk: null,
      lastAt: '',
      lastError: '',
      startedAt: '',
      remaining: 0,
      items: [],
    };
  }
  return {
    ok: true,
    id: camp.id,
    running: camp.running && Boolean(runner && runner.campaignId === camp.id && !runner.stop),
    index: camp.index,
    total: camp.total,
    sent: camp.sent,
    failed: camp.failed,
    intervalSec: camp.intervalSec,
    intervalMaxSec: camp.intervalMaxSec,
    aiEnabled: Boolean(camp.ai?.enabled),
    channelId: camp.channelId || '',
    currentPhone: runner && runner.campaignId === camp.id ? runner.currentPhone : '',
    nextSendAt: camp.running ? camp.nextSendAt : '',
    lastPhone: camp.lastPhone,
    lastOk: camp.lastOk,
    lastAt: camp.lastAt,
    lastError: camp.lastError,
    startedAt: camp.startedAt,
    remaining: Math.max(0, camp.total - camp.index),
    items: store.getCompactCampaignItems(camp.id),
  };
}

function stopWorkspaceCampaign(workspaceId) {
  const runner = activeRunners.get(workspaceId);
  if (runner) {
    runner.stop = true;
    if (runner.timer) clearTimeout(runner.timer);
    activeRunners.delete(workspaceId);
  }
  const latest = store.getLatestCampaign(workspaceId);
  if (latest && latest.running) {
    store.updateCampaignRow(latest.id, {
      status: 'stopped',
      nextSendAt: '',
      finishedAt: new Date().toISOString(),
    });
  }
}

async function resolveItemMessageForWorkspace(workspaceId, camp, item, idx) {
  if (item.message && String(item.message).trim()) {
    return {
      baseMessage: item.baseMessage || item.message,
      message: String(item.message).trim(),
      source: item.source || 'edited',
      aiError: item.aiError || '',
    };
  }
  const picked = resolveOccasionTemplate(item, camp.message, camp.occasionTemplates);
  const rendered = renderTemplate(picked.template, item);
  let finalMessage = rendered.text;
  let source = rendered.source;
  let aiError = '';

  if (camp.ai?.enabled && finalMessage) {
    const aiCfg = resolveWorkspaceAi(workspaceId);
    if (aiCfg.configured) {
      const rw = await rewriteWithAI({
        aiConfig: aiCfg,
        baseMessage: finalMessage,
        recipient: item,
        tone: camp.ai.tone || 'natural',
        instruction: camp.ai.instruction || '',
        creativity: camp.ai.creativity || 'media',
        variationSeed: idx + 1,
      });
      if (rw.ok && rw.message) {
        finalMessage = rw.message;
        source = 'ai';
        if (aiCfg.usesQuota) store.incrementAiUsage(workspaceId, 1);
      } else {
        finalMessage = rw.fallbackMessage || finalMessage;
        source = 'fallback';
        aiError = rw.error || 'falha na IA (fallback aplicado)';
      }
    } else if (aiCfg.quotaExceeded) {
      aiError = 'Cota mensal de IA inclusa esgotada (usando texto base)';
    } else {
      aiError = 'IA sem chave (usando texto base)';
    }
  }

  return { baseMessage: rendered.text, message: finalMessage, source, aiError };
}

async function tickWorkspaceCampaign(workspaceId, campaignId) {
  const runner = activeRunners.get(workspaceId);
  if (!runner || runner.stop || runner.campaignId !== campaignId) return;

  const camp = store.getCampaignById(campaignId);
  if (!camp || !camp.running) {
    activeRunners.delete(workspaceId);
    return;
  }

  const item = store.getNextQueuedCampaignItem(campaignId);
  if (!item) {
    store.updateCampaignRow(campaignId, {
      status: 'completed',
      nextSendAt: '',
      finishedAt: new Date().toISOString(),
    });
    activeRunners.delete(workspaceId);
    return;
  }

  const cfg = readConfig();
  const nowIso = new Date().toISOString();
  runner.currentPhone = item.phone || item.raw;
  store.updateCampaignItem(item.id, { status: 'sending', at: nowIso, error: '' });
  store.updateCampaignRow(campaignId, { nextSendAt: '' });

  const resolved = await resolveItemMessageForWorkspace(workspaceId, camp, item, item.seq - 1);
  if (runner.stop) {
    store.updateCampaignItem(item.id, { status: 'queued' });
    return;
  }

  const message = resolved.message;
  const phone = item.valid ? item.phone : null;
  let sentDelta = 0;
  let failedDelta = 0;
  let lastOk = false;
  let lastError = '';
  let lastAt = new Date().toISOString();
  let finalPhone = phone || String(item.raw || '');

  // Check blacklist right before sending (in case added while queue was running)
  const blacklisted = phone ? store.isBlacklisted(workspaceId, phone, phoneMatchKeys) : false;

  if (!phone || !message || blacklisted) {
    failedDelta = 1;
    lastOk = false;
    lastError = blacklisted
      ? 'numero na blacklist (opt-out)'
      : !phone
        ? `destino invalido: ${item.raw}`
        : 'mensagem vazia apos personalizacao';
    store.updateCampaignItem(item.id, {
      status: blacklisted ? 'skipped' : 'failed',
      at: lastAt,
      baseMessage: resolved.baseMessage,
      message,
      source: resolved.source,
      error: lastError,
      aiError: resolved.aiError,
    });
    store.appendSendLog(workspaceId, {
      channelId: camp.channelId,
      at: lastAt,
      phone: finalPhone,
      name: item.name,
      occasion: item.occasion,
      message,
      source: resolved.source,
      ok: false,
      status: 0,
      response: lastError,
      mode: 'auto',
      provider: cfg.transport,
    });
  } else {
    try {
      const result = await dispatchForWorkspace(workspaceId, phone, message, cfg, camp.channelId);
      lastOk = Boolean(result.ok);
      lastAt = new Date().toISOString();
      lastError = result.ok ? '' : String(result.response || '');
      if (result.ok) sentDelta = 1;
      else failedDelta = 1;
      store.updateCampaignItem(item.id, {
        status: result.ok ? 'ok' : 'failed',
        at: lastAt,
        baseMessage: resolved.baseMessage,
        message,
        source: resolved.source,
        error: lastError,
        aiError: resolved.aiError,
      });
      store.appendSendLog(workspaceId, {
        channelId: result.channelId || camp.channelId,
        at: lastAt,
        phone,
        name: item.name,
        occasion: item.occasion,
        message,
        source: resolved.source,
        ok: lastOk,
        status: result.status,
        response: result.response,
        mode: 'auto',
        provider: result.provider,
      });
    } catch (err) {
      failedDelta = 1;
      lastOk = false;
      lastError = err.message || String(err);
      lastAt = new Date().toISOString();
      store.updateCampaignItem(item.id, {
        status: 'failed',
        at: lastAt,
        baseMessage: resolved.baseMessage,
        message,
        source: resolved.source,
        error: lastError,
        aiError: resolved.aiError,
      });
      store.appendSendLog(workspaceId, {
        channelId: camp.channelId,
        at: lastAt,
        phone,
        name: item.name,
        occasion: item.occasion,
        message,
        source: resolved.source,
        ok: false,
        status: 0,
        response: lastError,
        mode: 'auto',
        provider: cfg.transport,
      });
    }
  }

  runner.currentPhone = '';
  const nextIndex = camp.index + 1;
  const nextSent = camp.sent + sentDelta;
  const nextFailed = camp.failed + failedDelta;

  const hasMore = Boolean(store.getNextQueuedCampaignItem(campaignId));
  if (runner.stop || !hasMore) {
    store.updateCampaignRow(campaignId, {
      status: runner.stop ? 'stopped' : 'completed',
      index: nextIndex,
      sent: nextSent,
      failed: nextFailed,
      lastPhone: finalPhone,
      lastOk,
      lastAt,
      lastError,
      nextSendAt: '',
      finishedAt: new Date().toISOString(),
    });
    activeRunners.delete(workspaceId);
    return;
  }

  const floorSec = Math.max(Number(cfg.minIntervalSec || 5), camp.intervalSec);
  const ceilSec = Math.max(floorSec, camp.intervalMaxSec || floorSec);
  const chosenSec =
    ceilSec > floorSec ? floorSec + Math.floor(Math.random() * (ceilSec - floorSec + 1)) : floorSec;
  const waitMs = chosenSec * 1000;
  const nextSendAt = new Date(Date.now() + waitMs).toISOString();

  store.updateCampaignRow(campaignId, {
    index: nextIndex,
    sent: nextSent,
    failed: nextFailed,
    lastPhone: finalPhone,
    lastOk,
    lastAt,
    lastError,
    nextSendAt,
  });

  runner.timer = setTimeout(() => {
    tickWorkspaceCampaign(workspaceId, campaignId).catch(() => {
      activeRunners.delete(workspaceId);
    });
  }, waitMs);
}

function launchWorkspaceCampaignRunner(workspaceId, campaignId, initialDelayMs = 0) {
  const prev = activeRunners.get(workspaceId);
  if (prev) {
    prev.stop = true;
    if (prev.timer) clearTimeout(prev.timer);
  }
  const runner = { campaignId, timer: null, stop: false, currentPhone: '' };
  activeRunners.set(workspaceId, runner);
  if (initialDelayMs > 0) {
    runner.timer = setTimeout(() => {
      tickWorkspaceCampaign(workspaceId, campaignId).catch(() => activeRunners.delete(workspaceId));
    }, initialDelayMs);
  } else {
    tickWorkspaceCampaign(workspaceId, campaignId).catch(() => activeRunners.delete(workspaceId));
  }
}

function bootResumeCampaigns() {
  const running = store.getRunningCampaigns();
  for (const camp of running) {
    store.resetStuckSendingItems(camp.id);
    const delayMs = camp.nextSendAt
      ? Math.max(2000, new Date(camp.nextSendAt).getTime() - Date.now())
      : 3000;
    launchWorkspaceCampaignRunner(camp.workspaceId, camp.id, Math.min(delayMs, 30000));
  }
}

// ---- Universal Webhook Auto-Recovery Worker ----
let webhookWorkerBusy = false;
async function processDueWebhookEvents() {
  if (webhookWorkerBusy) return;
  webhookWorkerBusy = true;
  try {
    const nowIso = new Date().toISOString();
    const due = store.getDueScheduledWebhookEvents(nowIso, 10);
    if (!due.length) return;
    const cfg = readConfig();

    for (const ev of due) {
      const ws = store.getWorkspaceById(ev.workspaceId);
      if (!ws || ws.status !== 'active') continue;

      if (store.isBlacklisted(ws.id, ev.phone, phoneMatchKeys)) {
        store.updateWebhookEvent(ev.id, { status: 'skipped_blacklist', error: 'Número na blacklist' });
        continue;
      }

      if (ws.webhookCooldownHours > 0) {
        const recent = store.buildRecentSentIndex(ws.id, ws.webhookCooldownHours, phoneMatchKeys);
        if (findRecentSent(recent, ev.phone)) {
          store.updateWebhookEvent(ev.id, {
            status: 'skipped_cooldown',
            error: `Já recebeu envio nas últimas ${ws.webhookCooldownHours}h`,
          });
          continue;
        }
      }

      const tpls = getWorkspaceTemplates(ws.id).templates;
      const recipient = {
        phone: ev.phone,
        raw: ev.phone,
        name: ev.name,
        occasion: ev.occasion,
        obs: ev.orderRef,
        vars: ev.vars || {},
      };
      const picked = resolveOccasionTemplate(recipient, tpls.default || '', tpls);
      const rendered = renderTemplate(picked.template, recipient);
      let finalMessage = rendered.text;
      let source = rendered.source;

      if (ws.webhookAiEnabled && finalMessage) {
        const aiCfg = resolveWorkspaceAi(ws.id);
        if (aiCfg.configured) {
          const rw = await rewriteWithAI({
            aiConfig: aiCfg,
            baseMessage: finalMessage,
            recipient,
            tone: ws.webhookAiTone || 'natural',
            instruction: ws.webhookAiInstruction || '',
            creativity: 'media',
            variationSeed: Math.floor(Math.random() * 999) + 1,
          });
          if (rw.ok && rw.message) {
            finalMessage = rw.message;
            source = 'ai';
            if (aiCfg.usesQuota) store.incrementAiUsage(ws.id, 1);
          }
        }
      }

      if (!finalMessage) {
        store.updateWebhookEvent(ev.id, { status: 'failed', error: 'Modelo vazio para esta ocasião' });
        continue;
      }

      const result = await dispatchForWorkspace(ws.id, ev.phone, finalMessage, cfg, '');
      const sentAt = new Date().toISOString();
      if (result.ok) {
        store.updateWebhookEvent(ev.id, {
          status: 'sent',
          sentAt,
          sentMessage: finalMessage,
          error: '',
          attempts: ev.attempts + 1,
        });
        store.appendSendLog(ws.id, {
          channelId: result.channelId || '',
          at: sentAt,
          phone: ev.phone,
          name: ev.name,
          occasion: ev.occasion,
          message: finalMessage,
          source,
          ok: true,
          status: result.status,
          response: result.response,
          mode: 'webhook',
          provider: result.provider,
        });
      } else {
        const nextAttempts = ev.attempts + 1;
        if (nextAttempts < 3) {
          const retryIso = new Date(Date.now() + 5 * 60_000).toISOString();
          store.updateWebhookEvent(ev.id, {
            status: 'scheduled',
            scheduledFor: retryIso,
            attempts: nextAttempts,
            error: String(result.response || 'Falha temporária (tentará novamente em 5min)'),
          });
        } else {
          store.updateWebhookEvent(ev.id, {
            status: 'failed',
            attempts: nextAttempts,
            error: String(result.response || 'Falha após 3 tentativas'),
          });
          store.appendSendLog(ws.id, {
            channelId: result.channelId || '',
            at: sentAt,
            phone: ev.phone,
            name: ev.name,
            occasion: ev.occasion,
            message: finalMessage,
            source,
            ok: false,
            status: result.status,
            response: result.response,
            mode: 'webhook',
            provider: result.provider,
          });
        }
      }
    }
  } catch (err) {
    console.error('[webhook-worker]', err?.message || err);
  } finally {
    webhookWorkerBusy = false;
  }
}

const webhookInterval = setInterval(() => {
  processDueWebhookEvents().catch(() => {});
}, 15_000);
if (typeof webhookInterval.unref === 'function') webhookInterval.unref();

// ---- Cookie & Auth Middleware ----
const SESSION_COOKIE = 'dispatch_sid';

function parseCookies(req) {
  const raw = String(req.headers.cookie || '');
  const out = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
    }
  }
  return out;
}

function setSessionCookie(req, res, token) {
  const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  const attrs = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${30 * 24 * 3600}`,
  ];
  if (isHttps) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function resolveRequestAuth(req) {
  const ip = extractClientIp(req);
  const cookies = parseCookies(req);
  if (cookies[SESSION_COOKIE]) {
    const ctx = store.getSessionContext(cookies[SESSION_COOKIE], ip);
    if (ctx) {
      const cfg = sec.getConfig();
      if (cfg.lockdownMode && ctx.user.role !== 'admin') return null;
      return ctx;
    }
  }
  const gotKey = req.header('x-api-key') || req.header('x-panel-token') || req.query.key || '';
  if (gotKey) {
    const ctx = store.getApiKeyContext(gotKey);
    if (ctx) {
      const cfg = sec.getConfig();
      if (cfg.lockdownMode && ctx.user.role !== 'admin') return null;
      return ctx;
    }
    // Track invalid API key attempts for key-spray detection
    const rate = sec.checkRateLimit('bad_key_log', ip, 12, 60_000);
    if (rate.allowed) {
      sec.recordAuthFailure(req, {
        ruleId: 'KEY_FAIL',
        payloadSnippet: `Invalid API key header/query on ${req.method} ${req.path}`,
      });
    }
  }
  return null;
}

function requireAuth(req, res, next) {
  const ctx = resolveRequestAuth(req);
  if (!ctx) {
    return res.status(401).json({ ok: false, error: 'Faça login para acessar o painel.' });
  }
  req.ctx = ctx;
  return next();
}

function requireAdmin(req, res, next) {
  if (!req.ctx || req.ctx.user.role !== 'admin') {
    sec.recordEvent(req, {
      category: 'tamper',
      severity: 'high',
      ruleId: 'ADMIN_ACCESS_DENIED',
      score: 85,
      workspaceId: req.ctx?.workspace?.id || '',
      userEmail: req.ctx?.user?.email || '',
      payloadSnippet: `Acesso não autorizado a rota admin: ${req.method} ${req.originalUrl}`,
      actionTaken: 'blocked',
    });
    return res.status(403).json({ ok: false, error: 'Acesso restrito ao administrador.' });
  }
  return next();
}

function publicWorkspaceSummary(ws) {
  return {
    id: ws.id,
    name: ws.name,
    slug: ws.slug,
    status: ws.status,
    aiMode: ws.aiMode,
    aiMonthlyQuota: ws.aiMonthlyQuota,
    maxChannels: ws.maxChannels,
    phonePrefix: ws.phonePrefix,
    apiKeyHint: maskSecret(ws.apiKey),
    webhookToken: ws.webhookToken,
  };
}

// ---- Express App ----
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(sec.headersMiddleware);
app.use(sec.banGateMiddleware);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(sec.honeypotAndSensorMiddleware);

app.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send('User-agent: *\nDisallow: /\n');
});

// Static bundled artwork store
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

app.use('/assets', express.static(path.join(ROOT, 'public', 'assets'), { maxAge: '7d', etag: true, dotfiles: 'deny' }));
app.use(
  express.static(path.join(ROOT, 'public'), {
    dotfiles: 'deny',
    setHeaders(res, filePath) {
      if (/\.(html|css|js)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
    },
  })
);

function buildHealthPayload(ctx) {
  const cfg = readConfig();
  if (!ctx) {
    // Minimal surface before auth: exposes zero version/service/transport details to scanners
    return { ok: true };
  }
  const wsId = ctx.workspace.id;
  const channels = waManager.listWorkspaceChannelsStatus(wsId);
  const readyChannels = channels.filter((c) => c.ready);
  const primary = readyChannels[0] || channels[0] || { status: 'idle', ready: false, hasQr: false, me: null, lastError: '' };
  const aiStatus = getWorkspaceAiPublicStatus(wsId);
  const trkStatus = getWorkspaceTrackingPublicStatus(wsId);

  return {
    ok: true,
    service: 'dispatch-api',
    version: '2.1.0',
    authenticated: true,
    transport: cfg.transport,
    workspace: publicWorkspaceSummary(ctx.workspace),
    user: ctx.user,
    ai: {
      configured: aiStatus.configured,
      provider: aiStatus.configured ? aiStatus.provider : null,
      model: aiStatus.configured ? aiStatus.model : null,
      source: aiStatus.source,
      quota: aiStatus.quota,
      quotaExceeded: aiStatus.quotaExceeded,
    },
    tracking: {
      configured: trkStatus.configured,
      baseUrl: trkStatus.baseUrl,
      source: trkStatus.source,
    },
    whatsapp: {
      status: primary.status,
      ready: primary.ready,
      hasQr: primary.hasQr,
      me: primary.me?.id || null,
      lastError: primary.lastError || '',
      readyCount: readyChannels.length,
      totalChannels: channels.length,
    },
  };
}

app.get('/health', (req, res) => {
  res.json(buildHealthPayload(resolveRequestAuth(req)));
});
app.get('/v1/health', (req, res) => {
  res.json(buildHealthPayload(resolveRequestAuth(req)));
});

// ---- Auth Endpoints ----
app.post('/v1/auth/login', (req, res) => {
  const ip = extractClientIp(req);
  const secCfg = sec.getConfig();

  // Bot honeypot field check (invisible to human browsers, filled by automated credential stuffers)
  const botField = String(req.body?.company_code || req.body?.website_url || '').trim();
  if (botField) {
    let actionTaken = 'blocked';
    if (secCfg.honeypotAutoBan && !sec.isProtectedIp(ip)) {
      actionTaken = 'auto_banned';
      store.upsertIpBan({
        ip,
        reason: 'Bot capturado no campo isca do login (company_code)',
        ruleId: 'HONEYPOT_BOT_FIELD',
        source: 'auto',
        score: 100,
        durationHours: secCfg.honeypotBanHours,
      });
    }
    sec.recordEvent(req, {
      category: 'honeypot',
      severity: 'critical',
      ruleId: 'HONEYPOT_BOT_FIELD',
      score: 100,
      ip,
      userEmail: String(req.body?.email || '').trim().toLowerCase(),
      payloadSnippet: `Bot preencheu campo oculto: ${botField.slice(0, 120)}`,
      actionTaken,
    });
    return res.status(401).json({ ok: false, error: 'E-mail ou senha incorretos.' });
  }

  // Sliding rate limit on login attempts
  const rl = sec.checkRateLimit('login_post', ip, 15, 60_000);
  if (!rl.allowed && !sec.isProtectedIp(ip)) {
    sec.recordEvent(req, {
      category: 'probe',
      severity: 'high',
      ruleId: 'LOGIN_RATE_LIMIT',
      score: 80,
      ip,
      userEmail: String(req.body?.email || '').trim().toLowerCase(),
      actionTaken: 'blocked',
    });
    return res.status(429).json({ ok: false, error: 'Muitas tentativas em sequência. Aguarde um minuto.' });
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password) {
    return res.status(400).json({ ok: false, error: 'Informe e-mail e senha.' });
  }
  const user = store.getUserByEmail(email);
  if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
    const fail = sec.recordAuthFailure(req, {
      ruleId: 'LOGIN_FAIL',
      userEmail: email,
      payloadSnippet: `Falha de login para ${email} (${user ? 'senha incorreta ou inativo' : 'e-mail inexistente'})`,
    });
    const extra = fail.banned
      ? ' IP bloqueado temporariamente por segurança.'
      : fail.remainingAttempts > 0 && fail.remainingAttempts <= 2
        ? ` (${fail.remainingAttempts} tentativa(s) restante(s))`
        : '';
    return res.status(fail.banned ? 429 : 401).json({ ok: false, error: `E-mail ou senha incorretos.${extra}` });
  }
  const ws = store.getWorkspaceById(user.workspace_id);
  if (!ws || ws.status !== 'active') {
    sec.recordEvent(req, {
      category: 'auth_fail',
      severity: 'low',
      ruleId: 'PAUSED_ACCOUNT_LOGIN',
      score: 25,
      ip,
      workspaceId: user.workspace_id,
      userEmail: email,
      actionTaken: 'blocked',
      suppressExternalAlert: true,
    });
    return res.status(403).json({ ok: false, error: 'Esta conta está pausada. Fale com o administrador.' });
  }
  if (secCfg.lockdownMode && user.role !== 'admin') {
    sec.recordEvent(req, {
      category: 'lockdown',
      severity: 'medium',
      ruleId: 'LOCKDOWN_BLOCK',
      score: 50,
      ip,
      workspaceId: ws.id,
      userEmail: email,
      actionTaken: 'blocked',
    });
    return res.status(403).json({ ok: false, error: 'Painel em manutenção de segurança. Tente novamente em breve.' });
  }

  sec.clearAuthFailures(ip);
  const ua = String(req.headers['user-agent'] || '');
  const sess = store.createSession(user, {
    ip,
    userAgent: ua,
    deviceLabel: parseDeviceLabel(ua),
    authMethod: 'password',
  });
  setSessionCookie(req, res, sess.token);
  sec.recordEvent(req, {
    category: 'auth_ok',
    severity: 'info',
    ruleId: 'LOGIN_OK',
    score: 0,
    ip,
    workspaceId: ws.id,
    userEmail: user.email,
    payloadSnippet: `Acesso via e-mail/senha (${parseDeviceLabel(ua)})`,
    actionTaken: 'logged',
    acknowledged: true,
    suppressExternalAlert: true,
  });
  return res.json({
    ok: true,
    user: { id: user.id, email: user.email, name: user.name, role: user.role, workspaceId: ws.id },
    workspace: publicWorkspaceSummary(ws),
  });
});

app.post('/v1/auth/login-key', (req, res) => {
  const ip = extractClientIp(req);
  const secCfg = sec.getConfig();
  const apiKey = String(req.body?.apiKey || '').trim();
  const ctx = store.getApiKeyContext(apiKey);

  if (!ctx) {
    const fail = sec.recordAuthFailure(req, {
      ruleId: 'KEY_FAIL',
      payloadSnippet: `Tentativa com API Key inválida na tela de login (${apiKey ? apiKey.slice(0, 6) + '***' : 'vazia'})`,
    });
    return res.status(fail.banned ? 429 : 401).json({
      ok: false,
      error: fail.banned ? 'IP bloqueado por excesso de chaves inválidas.' : 'API Key inválida ou conta pausada.',
    });
  }

  // Respect admin policy: if web API key login is disabled, only allow Admin emergency access or reject clients
  if (!secCfg.allowWebKeyLogin && ctx.user.role !== 'admin') {
    sec.recordEvent(req, {
      category: 'auth_fail',
      severity: 'medium',
      ruleId: 'WEB_KEY_DISABLED',
      score: 40,
      ip,
      workspaceId: ctx.workspace.id,
      userEmail: ctx.user.email,
      actionTaken: 'blocked',
      suppressExternalAlert: true,
    });
    return res.status(403).json({ ok: false, error: 'Acesso web por API Key desativado. Entre com seu e-mail e senha.' });
  }

  if (secCfg.lockdownMode && ctx.user.role !== 'admin') {
    return res.status(403).json({ ok: false, error: 'Painel em manutenção de segurança. Tente novamente em breve.' });
  }

  sec.clearAuthFailures(ip);
  const ua = String(req.headers['user-agent'] || '');
  const owner = store.getUserById(ctx.user.id);
  if (owner && owner.active) {
    const sess = store.createSession(owner, {
      ip,
      userAgent: ua,
      deviceLabel: parseDeviceLabel(ua),
      authMethod: 'apikey',
    });
    setSessionCookie(req, res, sess.token);
  }
  sec.recordEvent(req, {
    category: 'auth_ok',
    severity: 'info',
    ruleId: 'LOGIN_KEY_OK',
    score: 0,
    ip,
    workspaceId: ctx.workspace.id,
    userEmail: ctx.user.email,
    payloadSnippet: `Acesso via API Key (${parseDeviceLabel(ua)})`,
    actionTaken: 'logged',
    acknowledged: true,
    suppressExternalAlert: true,
  });
  return res.json({
    ok: true,
    user: ctx.user,
    workspace: publicWorkspaceSummary(ctx.workspace),
  });
});

app.post('/v1/auth/logout', (req, res) => {
  const cookies = parseCookies(req);
  if (cookies[SESSION_COOKIE]) store.deleteSession(cookies[SESSION_COOKIE]);
  clearSessionCookie(res);
  return res.json({ ok: true });
});

app.get('/v1/auth/me', (req, res) => {
  const secCfg = sec.getConfig();
  const ctx = resolveRequestAuth(req);
  if (!ctx) {
    return res.json({
      ok: true,
      authenticated: false,
      allowWebKeyLogin: Boolean(secCfg.allowWebKeyLogin),
    });
  }
  return res.json({
    ok: true,
    authenticated: true,
    authType: ctx.authType,
    allowWebKeyLogin: Boolean(secCfg.allowWebKeyLogin),
    user: ctx.user,
    workspace: {
      ...publicWorkspaceSummary(ctx.workspace),
      apiKey: ctx.workspace.apiKey,
    },
    aiQuota: store.getAiQuotaState(ctx.workspace.id),
  });
});

// Client tamper/anomaly telemetry beacon (authenticated sessions only)
app.post('/v1/sec/beacon', requireAuth, (req, res) => {
  if (req.ctx.user.role === 'admin') return res.json({ ok: true });
  const kind = String(req.body?.kind || 'CLIENT_ANOMALY').slice(0, 40).toUpperCase();
  const detail = String(req.body?.detail || '').slice(0, 240);
  sec.recordEvent(req, {
    category: 'tamper',
    severity: 'high',
    ruleId: kind,
    score: 80,
    workspaceId: req.ctx.workspace.id,
    userEmail: req.ctx.user.email,
    payloadSnippet: detail || 'Manipulação detectada no cliente',
    actionTaken: 'logged',
  });
  return res.json({ ok: true });
});

app.post('/v1/auth/change-password', requireAuth, (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '').trim();
  if (newPassword.length < 6) {
    return res.status(400).json({ ok: false, error: 'A nova senha precisa ter ao menos 6 caracteres.' });
  }
  const user = store.getUserById(req.ctx.user.id);
  if (!user) return res.status(404).json({ ok: false, error: 'Usuário não encontrado.' });
  if (!verifyPassword(currentPassword, user.password_hash)) {
    return res.status(400).json({ ok: false, error: 'Senha atual incorreta.' });
  }
  store.updateUserPassword(user.id, newPassword);
  sec.recordEvent(req, {
    category: 'admin_action',
    severity: 'info',
    ruleId: 'PASSWORD_CHANGED',
    score: 0,
    workspaceId: req.ctx.workspace.id,
    userEmail: user.email,
    actionTaken: 'logged',
    acknowledged: true,
    suppressExternalAlert: true,
  });
  return res.json({ ok: true, message: 'Senha atualizada com sucesso.' });
});

app.post('/v1/workspace/rotate-api-key', requireAuth, (req, res) => {
  const apiKey = store.rotateWorkspaceApiKey(req.ctx.workspace.id);
  return res.json({ ok: true, apiKey });
});

// ---- Panel Theme Config (never leaked to unauthenticated visitors) ----
app.get('/v1/panel-config', (req, res) => {
  const ctx = resolveRequestAuth(req);
  if (!ctx) return res.json({ ok: true, config: null });
  const wsId = ctx.workspace.id;
  const saved = store.kvGet(wsId, 'panel_theme') || (wsId !== ADMIN_WORKSPACE_ID ? store.kvGet(ADMIN_WORKSPACE_ID, 'panel_theme') : null);
  return res.json({ ok: true, config: saved?.value || null });
});

app.post('/v1/panel-config', requireAuth, (req, res) => {
  try {
    const incoming = req.body?.config;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      return res.status(400).json({ ok: false, error: 'config invalida' });
    }
    if (JSON.stringify(incoming).length > 3_500_000) {
      return res.status(413).json({ ok: false, error: 'imagem ou config grande demais (max 3MB)' });
    }
    const savedAt = store.kvSet(req.ctx.workspace.id, 'panel_theme', incoming);
    return res.json({ ok: true, savedAt });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

// ---- Multi-WhatsApp Endpoints ----
app.get('/v1/whatsapp/channels', requireAuth, async (req, res) => {
  const wsId = req.ctx.workspace.id;
  const channels = waManager.listWorkspaceChannelsStatus(wsId);
  return res.json({ ok: true, maxChannels: req.ctx.workspace.maxChannels, channels });
});

app.post('/v1/whatsapp/channels', requireAuth, async (req, res) => {
  try {
    const ch = store.createChannel(req.ctx.workspace.id, req.body?.label);
    await waManager.ensureChannelStarted(req.ctx.workspace.id, ch.id);
    return res.json({
      ok: true,
      channel: waManager.getChannelStatus(ch),
      channels: waManager.listWorkspaceChannelsStatus(req.ctx.workspace.id),
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/whatsapp/channels/:id/connect', requireAuth, async (req, res) => {
  try {
    const started = await waManager.ensureChannelStarted(req.ctx.workspace.id, req.params.id);
    if (!started) return res.status(404).json({ ok: false, error: 'Canal não encontrado.' });
    return res.json({
      ok: true,
      channel: waManager.getChannelStatus(started.ch),
      channels: waManager.listWorkspaceChannelsStatus(req.ctx.workspace.id),
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/whatsapp/channels/:id/default', requireAuth, (req, res) => {
  try {
    store.setDefaultChannel(req.ctx.workspace.id, req.params.id);
    return res.json({ ok: true, channels: waManager.listWorkspaceChannelsStatus(req.ctx.workspace.id) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/whatsapp/channels/:id/logout', requireAuth, async (req, res) => {
  try {
    const chStatus = await waManager.logoutChannel(req.ctx.workspace.id, req.params.id);
    return res.json({
      ok: true,
      channel: chStatus,
      channels: waManager.listWorkspaceChannelsStatus(req.ctx.workspace.id),
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.delete('/v1/whatsapp/channels/:id', requireAuth, (req, res) => {
  try {
    const removed = store.deleteChannel(req.ctx.workspace.id, req.params.id);
    waManager.destroyChannelFiles(removed);
    return res.json({ ok: true, channels: waManager.listWorkspaceChannelsStatus(req.ctx.workspace.id) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

// Backward-compatible WA status / logout
app.get('/v1/whatsapp/status', requireAuth, async (req, res) => {
  const wsId = req.ctx.workspace.id;
  const requestedId = String(req.query.channelId || '').trim();
  const started = await waManager.ensureChannelStarted(wsId, requestedId || undefined);
  const channels = waManager.listWorkspaceChannelsStatus(wsId);
  const active = started ? waManager.getChannelStatus(started.ch) : (channels[0] || { status: 'idle', ready: false, hasQr: false, qrDataUrl: null, me: null, lastError: '' });
  return res.json({ ok: true, ...active, maxChannels: req.ctx.workspace.maxChannels, channels });
});

app.post('/v1/whatsapp/logout', requireAuth, async (req, res) => {
  try {
    const channelId = String(req.body?.channelId || '').trim() || undefined;
    const active = await waManager.logoutChannel(req.ctx.workspace.id, channelId);
    return res.json({ ok: true, ...active, channels: waManager.listWorkspaceChannelsStatus(req.ctx.workspace.id) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

// ---- Logs ----
app.get('/v1/logs', requireAuth, (req, res) => {
  const limit = Math.min(250, Math.max(10, Number(req.query.limit) || 80));
  return res.json({ ok: true, items: store.recentSendLogs(req.ctx.workspace.id, limit) });
});

app.delete('/v1/logs', requireAuth, (req, res) => {
  store.clearSendLogs(req.ctx.workspace.id);
  return res.json({ ok: true, cleared: true });
});

app.post('/v1/logs/clear', requireAuth, (req, res) => {
  store.clearSendLogs(req.ctx.workspace.id);
  return res.json({ ok: true, cleared: true });
});

// ---- Dual AI Config (Workspace) ----
app.get('/v1/ai/config', requireAuth, (req, res) => {
  return res.json({ ok: true, ...getWorkspaceAiPublicStatus(req.ctx.workspace.id) });
});

app.post('/v1/ai/config', requireAuth, (req, res) => {
  try {
    const status = saveWorkspaceAiConfig(req.ctx.workspace.id, {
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

app.delete('/v1/ai/config', requireAuth, (req, res) => {
  store.kvDelete(req.ctx.workspace.id, 'ai_config');
  return res.json({ ok: true, ...getWorkspaceAiPublicStatus(req.ctx.workspace.id) });
});

app.post('/v1/ai/test', requireAuth, async (req, res) => {
  try {
    let aiCfg = resolveWorkspaceAi(req.ctx.workspace.id);
    const overrideKey = String(req.body?.apiKey || '').trim();
    if (overrideKey) {
      const prov = AI_PROVIDERS[req.body?.provider] ? req.body.provider : 'openai';
      const meta = AI_PROVIDERS[prov];
      aiCfg = {
        configured: true,
        source: 'test',
        usesQuota: false,
        provider: prov,
        apiKey: overrideKey,
        model: String(req.body?.model || meta.defaultModel).trim() || meta.defaultModel,
        baseUrl: prov === 'custom' ? String(req.body?.baseUrl || '').trim() : meta.baseUrl,
      };
    }
    if (!aiCfg.configured) {
      return res.status(400).json({
        ok: false,
        error: aiCfg.quotaExceeded ? 'Cota mensal de IA inclusa esgotada.' : 'Nenhuma chave de IA configurada ainda.',
      });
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
    if (!sample.ok) return res.status(502).json({ ok: false, error: sample.error });
    if (aiCfg.usesQuota) store.incrementAiUsage(req.ctx.workspace.id, 1);
    return res.json({
      ok: true,
      source: aiCfg.source,
      provider: sample.provider,
      model: sample.model,
      latencyMs: sample.latencyMs,
      sample: sample.message,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

// ---- Templates ----
app.get('/v1/templates', requireAuth, (req, res) => {
  return res.json({ ok: true, ...getWorkspaceTemplates(req.ctx.workspace.id) });
});

app.post('/v1/templates', requireAuth, (req, res) => {
  try {
    const saved = saveWorkspaceTemplates(req.ctx.workspace.id, req.body?.templates);
    return res.json({ ok: true, ...saved });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

// ---- Tracking Bridge (Noctra / Compatible Pull) ----
app.get('/v1/tracking/config', requireAuth, (req, res) => {
  return res.json({ ok: true, ...getWorkspaceTrackingPublicStatus(req.ctx.workspace.id) });
});

app.post('/v1/tracking/config', requireAuth, (req, res) => {
  try {
    const wsId = req.ctx.workspace.id;
    const prev = store.kvGet(wsId, 'tracking_config')?.value || {};
    const url = cleanBaseUrl(req.body?.baseUrl || prev.baseUrl || '');
    if (!url) throw new Error('Informe uma URL válida do painel de tracking (https://...).');
    const tok = req.body?.token !== undefined && String(req.body.token).trim()
      ? String(req.body.token).trim()
      : String(prev.token || (wsId === ADMIN_WORKSPACE_ID ? process.env.TRACKING_SYNC_TOKEN || '' : '')).trim();
    if (!tok) throw new Error('Informe o token de sincronização (DISPATCH_SYNC_TOKEN).');
    store.kvSet(wsId, 'tracking_config', { baseUrl: url, token: tok });
    return res.json({ ok: true, ...getWorkspaceTrackingPublicStatus(wsId) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.delete('/v1/tracking/config', requireAuth, (req, res) => {
  store.kvDelete(req.ctx.workspace.id, 'tracking_config');
  return res.json({ ok: true, ...getWorkspaceTrackingPublicStatus(req.ctx.workspace.id) });
});

async function fetchTrackingEndpoint(workspaceId, queryObj) {
  const cfg = resolveWorkspaceTracking(workspaceId);
  if (!cfg.configured) {
    const err = new Error('Tracking ainda não configurado. Informe URL e token em "Configurar".');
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
      headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/json' },
    });
    const text = await res.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch {}
    if (!res.ok || !parsed?.ok) {
      const err = new Error(parsed?.error || `Tracking respondeu HTTP ${res.status}`);
      err.status = res.status >= 400 && res.status < 500 ? res.status : 502;
      throw err;
    }
    return parsed;
  } catch (err) {
    if (err?.name === 'AbortError') {
      const te = new Error('Tempo limite excedido ao consultar o painel de Tracking.');
      te.status = 504;
      throw te;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

app.get('/v1/tracking/offers', requireAuth, async (req, res) => {
  try {
    const data = await fetchTrackingEndpoint(req.ctx.workspace.id, { metaOnly: '1' });
    return res.json({ ok: true, offers: data.offers || [], generatedAt: data.generatedAt || '' });
  } catch (err) {
    return res.status(err.status || 502).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/tracking/pull', requireAuth, async (req, res) => {
  try {
    const wsId = req.ctx.workspace.id;
    const days = req.body?.days !== undefined ? Number(req.body.days) : 7;
    const environment = String(req.body?.environment || 'LIVE').toUpperCase();
    const projectId = String(req.body?.projectId || '').trim();
    const occasion = String(req.body?.occasion || 'all_unpaid').trim();
    const excludePaid = req.body?.excludePaid !== undefined ? Boolean(req.body.excludePaid) : occasion !== 'pos_venda';
    const limit = Math.min(500, Math.max(1, Number(req.body?.limit || 250)));
    const cooldownHours = Math.max(0, Number(req.body?.cooldownHours ?? 24) || 0);

    const data = await fetchTrackingEndpoint(wsId, {
      days: [0, 1, 7, 30, 90].includes(days) ? days : 7,
      environment: ['LIVE', 'TEST', 'ALL'].includes(environment) ? environment : 'LIVE',
      projectId,
      occasion,
      excludePaid: excludePaid ? 'true' : 'false',
      limit,
    });

    const recentIndex = store.buildRecentSentIndex(wsId, cooldownHours, phoneMatchKeys);
    const blSet = store.buildBlacklistSet(wsId, phoneMatchKeys);
    let recentSentCount = 0;
    let blacklistedCount = 0;

    const leads = [];
    for (const lead of data.leads || []) {
      if (isInSet(blSet, lead.phone)) {
        blacklistedCount++;
        continue;
      }
      const recent = findRecentSent(recentIndex, lead.phone);
      if (recent) recentSentCount++;
      leads.push({ ...lead, recentSentAt: recent ? recent.at : '' });
    }

    return res.json({
      ok: true,
      generatedAt: data.generatedAt,
      filters: data.filters,
      offers: data.offers || [],
      summary: { ...(data.summary || {}), recentSentCount, blacklistedCount },
      leads,
      csvText: leadsToCsv(leads),
    });
  } catch (err) {
    return res.status(err.status || 502).json({ ok: false, error: err.message || String(err) });
  }
});

// ---- Saved Contact Bases & Blacklist ----
app.get('/v1/bases', requireAuth, (req, res) => {
  return res.json({ ok: true, lists: store.listContactLists(req.ctx.workspace.id) });
});

app.post('/v1/bases', requireAuth, (req, res) => {
  try {
    const ws = req.ctx.workspace;
    const cfg = readConfig();
    const rawContacts = req.body?.csvText || req.body?.phones || req.body?.contacts || '';
    const parsed = rawContacts
      ? parseRecipientList(rawContacts, {
          normalizePhoneFn: normalizePhone,
          prefix: ws.phonePrefix || cfg.phoneCountryPrefix,
          transport: cfg.transport,
        })
      : [];
    const saved = store.upsertContactListWithContacts(ws.id, {
      id: req.body?.id,
      name: req.body?.name,
      tags: req.body?.tags || '',
      defaultOccasion: req.body?.defaultOccasion || '',
      contacts: parsed,
    });
    return res.json({ ok: true, list: saved, lists: store.listContactLists(ws.id) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.get('/v1/bases/:id/contacts', requireAuth, (req, res) => {
  const wsId = req.ctx.workspace.id;
  const excludeBlacklisted = req.query.excludeBlacklisted !== 'false';
  const occasion = String(req.query.occasion || '').trim();
  const search = String(req.query.search || '').trim();
  let items = store.getContactsByList(wsId, req.params.id, { occasion, search, limit: 1500 });
  let blacklistedCount = 0;
  if (excludeBlacklisted) {
    const bl = store.buildBlacklistSet(wsId, phoneMatchKeys);
    const filtered = [];
    for (const c of items) {
      if (isInSet(bl, c.phone)) blacklistedCount++;
      else filtered.push(c);
    }
    items = filtered;
  }
  return res.json({
    ok: true,
    total: items.length,
    blacklistedCount,
    contacts: items,
    csvText: leadsToCsv(items),
  });
});

app.delete('/v1/bases/:id', requireAuth, (req, res) => {
  store.deleteContactList(req.ctx.workspace.id, req.params.id);
  return res.json({ ok: true, lists: store.listContactLists(req.ctx.workspace.id) });
});

app.get('/v1/blacklist', requireAuth, (req, res) => {
  return res.json({ ok: true, items: store.listBlacklist(req.ctx.workspace.id) });
});

app.post('/v1/blacklist', requireAuth, (req, res) => {
  const ws = req.ctx.workspace;
  const cfg = readConfig();
  const raw = req.body?.phones || req.body?.phone || '';
  const list = Array.isArray(raw)
    ? raw
    : String(raw).split(/[\r\n,;]+/).map((s) => s.trim()).filter(Boolean);
  const normalized = list
    .map((p) => normalizePhone(p, ws.phonePrefix || cfg.phoneCountryPrefix))
    .filter(Boolean);
  if (!normalized.length) {
    return res.status(400).json({ ok: false, error: 'Informe ao menos 1 número válido.' });
  }
  const added = store.addBlacklistPhones(ws.id, normalized, req.body?.reason || 'opt_out');
  return res.json({ ok: true, added, items: store.listBlacklist(ws.id) });
});

app.delete('/v1/blacklist/:id', requireAuth, (req, res) => {
  store.removeBlacklistEntry(req.ctx.workspace.id, req.params.id);
  return res.json({ ok: true, items: store.listBlacklist(req.ctx.workspace.id) });
});

// ---- Universal Webhook Config & Receiver ----
function buildWebhookConfigPayload(req, ws) {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = req.get('host');
  const webhookUrl = `${proto}://${host}/v1/webhooks/in/${ws.webhookToken}`;
  return {
    webhookUrl,
    webhookToken: ws.webhookToken,
    webhookAutoEnabled: ws.webhookAutoEnabled,
    webhookAutoPosVenda: ws.webhookAutoPosVenda,
    webhookDelayMin: ws.webhookDelayMin,
    webhookWindowStart: ws.webhookWindowStart,
    webhookWindowEnd: ws.webhookWindowEnd,
    webhookAiEnabled: ws.webhookAiEnabled,
    webhookAiTone: ws.webhookAiTone,
    webhookAiInstruction: ws.webhookAiInstruction,
    webhookCooldownHours: ws.webhookCooldownHours,
    platforms: WEBHOOK_PLATFORMS,
  };
}

app.get('/v1/webhooks/config', requireAuth, (req, res) => {
  const ws = store.getWorkspaceById(req.ctx.workspace.id);
  return res.json({ ok: true, ...buildWebhookConfigPayload(req, ws) });
});

app.post('/v1/webhooks/config', requireAuth, (req, res) => {
  try {
    const ws = store.updateWebhookSettings(req.ctx.workspace.id, req.body || {});
    return res.json({ ok: true, ...buildWebhookConfigPayload(req, ws) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/webhooks/rotate-token', requireAuth, (req, res) => {
  store.rotateWorkspaceWebhookToken(req.ctx.workspace.id);
  const ws = store.getWorkspaceById(req.ctx.workspace.id);
  return res.json({ ok: true, ...buildWebhookConfigPayload(req, ws) });
});

function ingestWebhookPayload(ws, { body, headers, querySource }) {
  const cfg = readConfig();
  const parsed = parseUniversalWebhook({
    body,
    headers,
    querySource,
    normalizePhoneFn: normalizePhone,
    prefix: ws.phonePrefix || cfg.phoneCountryPrefix,
  });

  if (!parsed.ok) {
    return { ok: false, statusCode: 400, error: 'Payload sem telefone válido reconhecível (phone/telefone/mobile/whatsapp).' };
  }

  let canceledCount = 0;
  if (parsed.occasion === 'pos_venda') {
    canceledCount = store.cancelPendingRecoveriesForPhone(ws.id, phoneMatchKeys(parsed.phone));
  }

  let status = 'inbox';
  let scheduledFor = '';
  const blacklisted = store.isBlacklisted(ws.id, parsed.phone, phoneMatchKeys);
  if (blacklisted) {
    status = 'skipped_blacklist';
  } else if (ws.webhookAutoEnabled) {
    const allowAuto = parsed.occasion !== 'pos_venda' || ws.webhookAutoPosVenda;
    if (allowAuto) {
      status = 'scheduled';
      scheduledFor = computeScheduledTime({
        delayMin: parsed.occasion === 'pos_venda' ? 1 : ws.webhookDelayMin,
        windowStart: ws.webhookWindowStart,
        windowEnd: ws.webhookWindowEnd,
      });
    }
  }

  const saved = store.insertWebhookEvent(ws.id, {
    source: parsed.source,
    eventType: parsed.eventType,
    occasion: parsed.occasion,
    phone: parsed.phone,
    name: parsed.name,
    email: parsed.email,
    orderRef: parsed.orderRef,
    amount: parsed.amount,
    vars: parsed.vars,
    raw: body,
    status,
    scheduledFor,
  });

  return { ok: true, statusCode: 200, event: saved, canceledPreviousRecoveries: canceledCount };
}

// Public Universal Webhook Receiver (authenticated by secret webhookToken)
app.post('/v1/webhooks/in/:webhookToken', (req, res) => {
  const ws = store.getWorkspaceByWebhookToken(req.params.webhookToken);
  if (!ws || ws.status !== 'active') {
    return res.status(404).json({ ok: false, error: 'Webhook inválido ou conta pausada.' });
  }
  const result = ingestWebhookPayload(ws, {
    body: req.body,
    headers: req.headers,
    querySource: req.query.source || '',
  });
  return res.status(result.statusCode).json(result.ok ? {
    ok: true,
    id: result.event.id,
    source: result.event.source,
    occasion: result.event.occasion,
    status: result.event.status,
    scheduledFor: result.event.scheduledFor,
    canceledPreviousRecoveries: result.canceledPreviousRecoveries,
  } : { ok: false, error: result.error });
});

app.get('/v1/webhooks/events', requireAuth, (req, res) => {
  const wsId = req.ctx.workspace.id;
  const events = store.listWebhookEvents(wsId, Number(req.query.limit || 80));
  const pendingLeads = events.filter((e) => e.status === 'inbox' || e.status === 'scheduled');
  return res.json({
    ok: true,
    events,
    pendingCount: pendingLeads.length,
    pendingCsv: leadsToCsv(pendingLeads),
  });
});

app.post('/v1/webhooks/simulate', requireAuth, (req, res) => {
  const ws = store.getWorkspaceById(req.ctx.workspace.id);
  const preset = String(req.body?.preset || 'kiwify_pix');
  const simPhone = String(req.body?.phone || '5511999991111');
  const sim = buildSimulatedWebhookPayload(preset, simPhone);
  const result = ingestWebhookPayload(ws, {
    body: sim.body,
    headers: sim.headers,
    querySource: sim.source,
  });
  return res.status(result.statusCode).json(result);
});

app.post('/v1/webhooks/events/:id/cancel', requireAuth, (req, res) => {
  const ev = store.getWebhookEventById(req.ctx.workspace.id, req.params.id);
  if (!ev) return res.status(404).json({ ok: false, error: 'Evento não encontrado.' });
  store.updateWebhookEvent(ev.id, { status: 'canceled_manual', scheduledFor: '', error: 'Cancelado no painel' });
  return res.json({ ok: true });
});

app.delete('/v1/webhooks/events', requireAuth, (req, res) => {
  store.clearWebhookEvents(req.ctx.workspace.id);
  return res.json({ ok: true, cleared: true });
});

// ---- Campaign Preview / Start / Stop / Status ----
app.post('/v1/campaign/preview', requireAuth, async (req, res) => {
  const ws = req.ctx.workspace;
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
    prefix: ws.phonePrefix || cfg.phoneCountryPrefix,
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
  const aiEnabled = Boolean(aiReq.enabled);
  const aiCfg = resolveWorkspaceAi(ws.id);
  const canUseAi = aiEnabled && aiCfg.configured;

  const maxCap = canUseAi ? 40 : 250;
  const reqLimit = Number(req.body?.limit || maxCap);
  const limit = Math.min(maxCap, Math.max(1, Number.isFinite(reqLimit) ? reqLimit : maxCap));
  const slice = parsed.slice(0, limit);
  const truncated = parsed.length > slice.length;
  const recentIndex = store.buildRecentSentIndex(ws.id, cooldownHours, phoneMatchKeys);
  const blSet = store.buildBlacklistSet(ws.id, phoneMatchKeys);

  let aiUsed = 0;
  let aiFallbacks = 0;
  let recentSkippedCount = 0;
  let blacklistSkippedCount = 0;

  const items = await runWithConcurrency(slice, canUseAi ? 4 : 20, async (rec, idx) => {
    const picked = resolveOccasionTemplate(rec, message, occasionTemplates);
    const rendered = renderTemplate(picked.template, rec);
    let finalMessage = rendered.text;
    let source = rendered.source;
    let aiError = '';

    const isBlk = isInSet(blSet, rec.phone);
    if (isBlk) blacklistSkippedCount += 1;
    const recent = !isBlk ? findRecentSent(recentIndex, rec.phone) : null;
    const skippedRecent = Boolean(recent) || isBlk;
    if (recent) recentSkippedCount += 1;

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
        if (aiCfg.usesQuota) store.incrementAiUsage(ws.id, 1);
      } else {
        finalMessage = rw.fallbackMessage || finalMessage;
        source = 'fallback';
        aiError = rw.error || 'falha na IA';
        aiFallbacks += 1;
      }
    } else if (aiEnabled && !aiCfg.configured && !skippedRecent) {
      aiError = aiCfg.quotaExceeded
        ? 'Cota de IA inclusa esgotada — usando variáveis + spintax'
        : 'IA sem chave — usando variáveis + spintax';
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
      source: isBlk ? 'blacklist' : source,
      aiError,
      recentSentAt: recent ? recent.at : '',
      recentAgoMin: recent ? Math.max(1, Math.round((Date.now() - recent.ms) / 60000)) : 0,
      skippedRecent,
      blacklisted: isBlk,
    };
  });

  return res.json({
    ok: true,
    totalParsed: parsed.length,
    previewCount: items.length,
    truncated,
    cooldownHours,
    recentSkippedCount,
    blacklistSkippedCount,
    aiConfigured: aiCfg.configured,
    aiProvider: aiCfg.configured ? aiCfg.provider : null,
    aiModel: aiCfg.configured ? aiCfg.model : null,
    aiSource: aiCfg.source,
    aiQuota: store.getAiQuotaState(ws.id),
    aiUsed,
    aiFallbacks,
    items,
  });
});

app.get('/v1/campaign', requireAuth, (req, res) => {
  return res.json(campaignStatusForWorkspace(req.ctx.workspace.id));
});

app.post('/v1/campaign/stop', requireAuth, (req, res) => {
  stopWorkspaceCampaign(req.ctx.workspace.id);
  return res.json(campaignStatusForWorkspace(req.ctx.workspace.id));
});

app.post('/v1/campaign/start', requireAuth, async (req, res) => {
  const ws = req.ctx.workspace;
  const existingRunner = activeRunners.get(ws.id);
  if (existingRunner && !existingRunner.stop) {
    return res.status(409).json({ ok: false, error: 'ja existe campanha rodando nesta conta; pare antes' });
  }

  const cfg = readConfig();
  const message = String(req.body?.message || '').trim();
  const occasionTemplates =
    req.body?.occasionTemplates && typeof req.body.occasionTemplates === 'object' && !Array.isArray(req.body.occasionTemplates)
      ? req.body.occasionTemplates
      : null;
  const channelId = String(req.body?.channelId || '').trim();
  const usingRecipientsArray = Array.isArray(req.body?.recipients) && req.body.recipients.length > 0;
  const rawInput = usingRecipientsArray ? req.body.recipients : req.body?.phones;

  let parsed = parseRecipientList(rawInput, {
    normalizePhoneFn: normalizePhone,
    prefix: ws.phonePrefix || cfg.phoneCountryPrefix,
    transport: cfg.transport,
  });

  if (usingRecipientsArray) {
    const skippedSet = new Set();
    req.body.recipients.forEach((r, idx) => {
      if (r && typeof r === 'object' && (r.skippedRecent || r.blacklisted)) skippedSet.add(idx);
    });
    if (skippedSet.size) parsed = parsed.filter((_p, idx) => !skippedSet.has(idx));
  }

  // Always enforce workspace blacklist
  const blSet = store.buildBlacklistSet(ws.id, phoneMatchKeys);
  let skippedBlacklistTotal = 0;
  if (blSet.size) {
    const before = parsed.length;
    parsed = parsed.filter((p) => !isInSet(blSet, p.phone));
    skippedBlacklistTotal = before - parsed.length;
  }

  const cooldownHours = Math.max(0, Number(req.body?.cooldownHours ?? 0) || 0);
  let skippedRecentTotal = 0;
  if (!usingRecipientsArray && cooldownHours > 0) {
    const recentIndex = store.buildRecentSentIndex(ws.id, cooldownHours, phoneMatchKeys);
    if (recentIndex.size) {
      const before = parsed.length;
      parsed = parsed.filter((p) => !findRecentSent(recentIndex, p.phone));
      skippedRecentTotal = before - parsed.length;
    }
  }

  if (!parsed.length) {
    const msgErr = skippedBlacklistTotal > 0 && skippedRecentTotal === 0
      ? `todos os ${skippedBlacklistTotal} destinos estão na Blacklist (opt-out)`
      : skippedRecentTotal > 0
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
    enabled: Boolean(aiReq.enabled),
    tone: String(aiReq.tone || 'natural'),
    instruction: String(aiReq.instruction || '').slice(0, 600),
    creativity: String(aiReq.creativity || 'media'),
  };

  stopWorkspaceCampaign(ws.id);
  const camp = store.createCampaign(ws.id, {
    channelId,
    message,
    occasionTemplates: occasionTemplates || {},
    intervalSec,
    intervalMaxSec,
    ai: aiOpts,
    items: parsed,
  });

  launchWorkspaceCampaignRunner(ws.id, camp.id, 0);
  return res.json({ ...campaignStatusForWorkspace(ws.id), skippedRecentTotal, skippedBlacklistTotal });
});

// ---- Direct Single Message ----
app.post('/v1/messages', requireAuth, async (req, res) => {
  const ws = req.ctx.workspace;
  const cfg = readConfig();
  const message = String(req.body?.message || '').trim();
  const phoneRaw = String(req.body?.phone || req.body?.to || '').trim();
  const channelId = String(req.body?.channelId || '').trim();
  if (!phoneRaw || !message) {
    return res.status(400).json({ ok: false, error: 'phone e message sao obrigatorios' });
  }
  const phone = cfg.transport === 'telegram' ? phoneRaw : normalizePhone(phoneRaw, ws.phonePrefix || cfg.phoneCountryPrefix);
  if (!phone) return res.status(400).json({ ok: false, error: 'destino invalido' });

  if (!req.body?.ignoreBlacklist && store.isBlacklisted(ws.id, phone, phoneMatchKeys)) {
    return res.status(403).json({ ok: false, error: 'Este número está na Blacklist (opt-out). Remova da blacklist para enviar.' });
  }

  try {
    const result = await dispatchForWorkspace(ws.id, phone, message, cfg, channelId);
    store.appendSendLog(ws.id, {
      channelId: result.channelId || channelId,
      at: new Date().toISOString(),
      phone,
      message,
      ok: Boolean(result.ok),
      status: result.status,
      response: result.response,
      mode: 'manual',
      provider: result.provider,
    });
    if (result.ok) {
      return res.json({ ok: true, phone, provider: result.provider, channelId: result.channelId, providerStatus: result.status });
    }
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

// ---- Admin Endpoints (Client Accounts & Platform Master AI) ----
app.get('/v1/admin/workspaces', requireAuth, requireAdmin, (_req, res) => {
  const list = store.listWorkspacesForAdmin().map((ws) => {
    const chs = waManager.listWorkspaceChannelsStatus(ws.id);
    const readyCount = chs.filter((c) => c.ready).length;
    return {
      ...ws,
      apiKeyHint: maskSecret(ws.apiKey),
      apiKey: undefined,
      waReadyCount: readyCount,
      waTotalCount: chs.length,
    };
  });
  return res.json({ ok: true, workspaces: list });
});

app.post('/v1/admin/workspaces', requireAuth, requireAdmin, (req, res) => {
  try {
    const created = store.createClientWorkspace({
      workspaceName: req.body?.workspaceName || req.body?.name,
      email: req.body?.email,
      userName: req.body?.userName,
      password: req.body?.password,
      aiMode: req.body?.aiMode || 'included',
      aiMonthlyQuota: req.body?.aiMonthlyQuota ?? 2000,
      maxChannels: req.body?.maxChannels ?? 1,
      phonePrefix: req.body?.phonePrefix || '55',
    });
    return res.status(201).json({ ok: true, ...created });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.patch('/v1/admin/workspaces/:id', requireAuth, requireAdmin, (req, res) => {
  try {
    const updated = store.updateWorkspaceAdmin(req.params.id, req.body || {});
    return res.json({ ok: true, workspace: publicWorkspaceSummary(updated) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/admin/workspaces/:id/reset-password', requireAuth, requireAdmin, (req, res) => {
  const newPassword = String(req.body?.newPassword || '').trim();
  if (newPassword.length < 6) {
    return res.status(400).json({ ok: false, error: 'A nova senha precisa ter ao menos 6 caracteres.' });
  }
  const list = store.listWorkspacesForAdmin();
  const target = list.find((w) => w.id === req.params.id);
  if (!target || !target.ownerUserId) {
    return res.status(404).json({ ok: false, error: 'Usuário da conta não encontrado.' });
  }
  store.updateUserPassword(target.ownerUserId, newPassword);
  return res.json({ ok: true, email: target.ownerEmail });
});

app.delete('/v1/admin/workspaces/:id', requireAuth, requireAdmin, (req, res) => {
  try {
    stopWorkspaceCampaign(req.params.id);
    const removedChannels = store.deleteClientWorkspace(req.params.id);
    for (const ch of removedChannels) waManager.destroyChannelFiles(ch);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.get('/v1/admin/master-ai', requireAuth, requireAdmin, (_req, res) => {
  return res.json({ ok: true, ...getMasterAiPublicStatus() });
});

app.post('/v1/admin/master-ai', requireAuth, requireAdmin, (req, res) => {
  try {
    const status = saveMasterAiConfig({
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

app.delete('/v1/admin/master-ai', requireAuth, requireAdmin, (_req, res) => {
  store.platformDelete('master_ai');
  return res.json({ ok: true, ...getMasterAiPublicStatus() });
});

app.post('/v1/admin/master-ai/test', requireAuth, requireAdmin, async (req, res) => {
  try {
    let aiCfg = resolveMasterAiConfig();
    const overrideKey = String(req.body?.apiKey || '').trim();
    if (overrideKey) {
      const prov = AI_PROVIDERS[req.body?.provider] ? req.body.provider : 'groq';
      const meta = AI_PROVIDERS[prov];
      aiCfg = {
        configured: true,
        provider: prov,
        apiKey: overrideKey,
        model: String(req.body?.model || meta.defaultModel).trim() || meta.defaultModel,
        baseUrl: prov === 'custom' ? String(req.body?.baseUrl || '').trim() : meta.baseUrl,
      };
    }
    if (!aiCfg.configured) return res.status(400).json({ ok: false, error: 'Nenhuma IA Mestre configurada.' });
    const sample = await rewriteWithAI({
      aiConfig: aiCfg,
      baseMessage: 'Olá Ana, seu pedido de R$ 197,00 ficou pendente no PIX. Quer que eu reenvie o código?',
      recipient: { name: 'Ana', occasion: 'pendente' },
      tone: 'natural',
      creativity: 'media',
      variationSeed: 1,
    });
    if (!sample.ok) return res.status(502).json({ ok: false, error: sample.error });
    return res.json({ ok: true, provider: sample.provider, model: sample.model, latencyMs: sample.latencyMs, sample: sample.message });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

// ---- Admin Security, Access Control, Honeypot & Alert Endpoints ----
app.get('/v1/admin/security/overview', requireAuth, requireAdmin, (req, res) => {
  const myIp = extractClientIp(req);
  return res.json({
    ok: true,
    myIp,
    myIpWhitelisted: store.isIpWhitelisted(myIp),
    summary: store.getSecuritySummary(),
    config: sec.getConfig(),
    traps: ACTIVE_HONEYPOT_PATHS_DISPLAY,
  });
});

app.get('/v1/admin/security/events', requireAuth, requireAdmin, (req, res) => {
  const events = store.listSecurityEvents({
    category: String(req.query.category || 'all'),
    severity: String(req.query.severity || 'all'),
    ip: String(req.query.ip || ''),
    limit: Number(req.query.limit || 120),
    onlyAlerts: req.query.onlyAlerts === '1',
  });
  return res.json({ ok: true, events, summary: store.getSecuritySummary() });
});

app.post('/v1/admin/security/ack', requireAuth, requireAdmin, (req, res) => {
  const id = req.body?.id ? Number(req.body.id) : null;
  store.acknowledgeSecurityAlerts(id);
  return res.json({ ok: true, summary: store.getSecuritySummary() });
});

app.delete('/v1/admin/security/events', requireAuth, requireAdmin, (_req, res) => {
  store.clearSecurityEvents();
  return res.json({ ok: true, summary: store.getSecuritySummary() });
});

app.get('/v1/admin/security/sessions', requireAuth, requireAdmin, (req, res) => {
  const sessions = store.listActiveSessions(req.ctx.sessionHash || '');
  return res.json({ ok: true, sessions });
});

app.delete('/v1/admin/security/sessions/:prefix', requireAuth, requireAdmin, (req, res) => {
  const removed = store.revokeSessionByPrefix(req.params.prefix);
  sec.recordEvent(req, {
    category: 'admin_action',
    severity: 'info',
    ruleId: 'SESSION_REVOKED',
    score: 0,
    userEmail: req.ctx.user.email,
    payloadSnippet: `Admin derrubou sessão ${req.params.prefix} (${removed} removida)`,
    actionTaken: 'revoked',
    acknowledged: true,
    suppressExternalAlert: true,
  });
  return res.json({ ok: true, removed, sessions: store.listActiveSessions(req.ctx.sessionHash || '') });
});

app.post('/v1/admin/security/sessions/revoke-clients', requireAuth, requireAdmin, (req, res) => {
  const removed = store.revokeAllClientSessions();
  sec.recordEvent(req, {
    category: 'admin_action',
    severity: 'medium',
    ruleId: 'REVOKE_ALL_CLIENTS',
    score: 0,
    userEmail: req.ctx.user.email,
    payloadSnippet: `Admin encerrou ${removed} sessão(ões) de clientes`,
    actionTaken: 'revoked',
    acknowledged: true,
    suppressExternalAlert: true,
  });
  return res.json({ ok: true, removed, sessions: store.listActiveSessions(req.ctx.sessionHash || '') });
});

app.get('/v1/admin/security/bans', requireAuth, requireAdmin, (req, res) => {
  return res.json({
    ok: true,
    myIp: extractClientIp(req),
    bans: store.listIpBans(),
    whitelist: store.listIpWhitelist(),
  });
});

app.post('/v1/admin/security/bans', requireAuth, requireAdmin, (req, res) => {
  try {
    const ip = String(req.body?.ip || '').trim();
    const myIp = extractClientIp(req);
    if (!ip) return res.status(400).json({ ok: false, error: 'Informe o IP para banir.' });
    if (ip === myIp) return res.status(400).json({ ok: false, error: 'Você não pode banir o seu próprio IP atual.' });
    const ban = store.upsertIpBan({
      ip,
      reason: String(req.body?.reason || 'Banido manualmente pelo administrador').trim(),
      ruleId: 'MANUAL_BAN',
      source: 'manual',
      score: 100,
      durationHours: Number(req.body?.durationHours ?? 0),
    });
    sec.enrichIpAsync(ip);
    sec.recordEvent(req, {
      category: 'ban',
      severity: 'medium',
      ruleId: 'MANUAL_BAN',
      score: 100,
      ip,
      userEmail: req.ctx.user.email,
      payloadSnippet: ban.reason,
      actionTaken: 'blocked',
      acknowledged: true,
      suppressExternalAlert: true,
    });
    return res.json({ ok: true, ban, bans: store.listIpBans() });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.delete('/v1/admin/security/bans/:ip', requireAuth, requireAdmin, (req, res) => {
  store.removeIpBan(req.params.ip);
  return res.json({ ok: true, bans: store.listIpBans() });
});

app.post('/v1/admin/security/whitelist', requireAuth, requireAdmin, (req, res) => {
  try {
    const ip = String(req.body?.ip || extractClientIp(req)).trim();
    const label = String(req.body?.label || 'IP Admin confiável').trim();
    const item = store.addIpWhitelist(ip, label);
    return res.json({ ok: true, item, whitelist: store.listIpWhitelist(), bans: store.listIpBans() });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.delete('/v1/admin/security/whitelist/:ip', requireAuth, requireAdmin, (req, res) => {
  store.removeIpWhitelist(req.params.ip);
  return res.json({ ok: true, whitelist: store.listIpWhitelist() });
});

app.post('/v1/admin/security/config', requireAuth, requireAdmin, (req, res) => {
  const prev = sec.getConfig();
  const next = sec.saveConfig(req.body || {});
  if (!prev.lockdownMode && next.lockdownMode) {
    store.revokeAllClientSessions();
    sec.recordEvent(req, {
      category: 'lockdown',
      severity: 'high',
      ruleId: 'LOCKDOWN_ENABLED',
      score: 0,
      userEmail: req.ctx.user.email,
      payloadSnippet: 'Modo Lockdown ativado pelo Admin (sessões de clientes revogadas)',
      actionTaken: 'revoked',
      acknowledged: true,
      suppressExternalAlert: true,
    });
  }
  return res.json({ ok: true, config: next });
});

app.post('/v1/admin/security/test-alert', requireAuth, requireAdmin, async (req, res) => {
  const fakeEv = sec.recordEvent(req, {
    category: 'honeypot',
    severity: 'critical',
    ruleId: 'TEST_TRAP_ALERT',
    score: 100,
    ip: String(req.body?.sampleIp || '198.51.100.42'),
    path: '/.env (teste de ratoeira)',
    payloadSnippet: 'Disparo de teste do painel de segurança Dispatch · J & Yuba',
    actionTaken: 'logged',
    acknowledged: false,
    suppressExternalAlert: true,
  });
  const delivery = await sec.sendExternalAlert(fakeEv, { force: true });
  return res.json({ ok: true, event: fakeEv, delivery, summary: store.getSecuritySummary() });
});

// Clean catch-all 404 (prevents Express default HTML route reflection & stack leakage)
app.use((req, res) => {
  if (req.path.startsWith('/v1/')) {
    return res.status(404).json({ ok: false, error: 'Endpoint não encontrado.' });
  }
  return res.status(404).type('text/plain').send('Not Found');
});

// Global error handler (never expose internal stack traces to external clients)
app.use((err, _req, res, _next) => {
  console.error('[server-error]', err?.message || err);
  if (res.headersSent) return;
  return res.status(500).json({ ok: false, error: 'Erro interno do servidor.' });
});

// ---- Start Server ----
const port = Number(process.env.PORT || legacyCfg0.port || 8080);

const server = app.listen(port, async () => {
  console.log('');
  console.log('Dispatch API v2.1 (Security Shield + Honeypot + Access Control + Multi-Workspace) no ar');
  console.log(`  Painel:  http://localhost:${port}/`);
  console.log(`  Health:  http://localhost:${port}/health`);
  console.log(`  DB:      ${store.dbPath}`);
  console.log(`  Transporte: ${legacyCfg0.transport}`);
  if (store.bootInfo?.bootstrapCredentials) {
    console.log(`  Admin inicial criado: ${store.bootInfo.bootstrapCredentials.email}`);
  }
  console.log('');

  if (String(legacyCfg0.transport).toLowerCase() === 'whatsapp' || String(legacyCfg0.transport).toLowerCase() === 'baileys') {
    await waManager.bootPairedChannels().catch((err) => {
      console.error('Falha ao iniciar canais WhatsApp:', err?.message || err);
    });
  }
  bootResumeCampaigns();
});

function gracefulShutdown() {
  clearInterval(webhookInterval);
  sec.shutdown();
  for (const runner of activeRunners.values()) {
    runner.stop = true;
    if (runner.timer) clearTimeout(runner.timer);
  }
  activeRunners.clear();
  waManager.shutdownAll();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);
