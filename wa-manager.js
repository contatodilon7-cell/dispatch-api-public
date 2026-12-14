// language: Node 22+ ESM | Multi-WhatsApp channel manager per workspace (chip rotation + proxy + warmup ramp + daily caps + circuit-breaker + media/PTT + replies)
import fs from 'fs';
import path from 'path';
import { createWhatsAppChannel } from './whatsapp.js';
import { ADMIN_CHANNEL_ID, ADMIN_WORKSPACE_ID } from './db.js';

const WARMUP_SCHEDULE = [20, 35, 60, 90, 130, 180, 250];

function maskProxyUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    const auth = u.username ? '***@' : '';
    return `${u.protocol}//${auth}${u.host}`;
  } catch {
    return s.replace(/\/\/[^@]+@/, '//***@');
  }
}

function computeWarmupState(ch) {
  if (!ch || !ch.warmupEnabled) {
    return { warmupEnabled: false, warmupDay: 0, warmupDailyCap: 0, warmupStartedAt: '' };
  }
  const started = ch.warmupStartedAt && /^\d{4}-\d{2}-\d{2}$/.test(ch.warmupStartedAt)
    ? ch.warmupStartedAt
    : new Date().toISOString().slice(0, 10);
  const startMs = Date.parse(`${started}T00:00:00Z`);
  const diffDays = Number.isFinite(startMs) ? Math.max(0, Math.floor((Date.now() - startMs) / 86400_000)) : 0;
  const day = diffDays + 1;
  const cap = WARMUP_SCHEDULE[Math.min(diffDays, WARMUP_SCHEDULE.length - 1)];
  return { warmupEnabled: true, warmupDay: day, warmupDailyCap: cap, warmupStartedAt: started };
}

export function createWhatsAppManager({ dataDir, store, onIncomingMessage, onChannelAlert } = {}) {
  const instances = new Map(); // channelId -> wa instance
  const rotateCursor = new Map(); // workspaceId -> int index
  const waExistsCache = new Map(); // `${wsId}:${phone}` -> { exists, ts }

  function resolveChannelPaths(ch) {
    const authDir = path.join(dataDir, ch.authRelDir);
    const ownerFile =
      ch.id === ADMIN_CHANNEL_ID
        ? path.join(dataDir, 'wa-owner.json')
        : path.join(dataDir, 'wa-channels', `${ch.id}.owner.json`);
    return { authDir, ownerFile };
  }

  function hasSavedCreds(ch) {
    const { authDir } = resolveChannelPaths(ch);
    return fs.existsSync(path.join(authDir, 'creds.json'));
  }

  function getOrCreateInstance(ch) {
    if (!ch) return null;
    let inst = instances.get(ch.id);
    if (!inst) {
      const { authDir, ownerFile } = resolveChannelPaths(ch);
      fs.mkdirSync(path.dirname(ownerFile), { recursive: true });
      inst = createWhatsAppChannel({
        authDir,
        ownerFile,
        proxyUrl: ch.proxyUrl || '',
        channelTag: `${ch.workspaceId === 'ws_admin' ? 'admin' : ch.workspaceId.slice(-4)}:${ch.label || ch.id}`,
        onIncomingMessage: onIncomingMessage
          ? (msg) => onIncomingMessage({ channel: ch, workspaceId: ch.workspaceId, ...msg })
          : undefined,
        onConnectionChange: onChannelAlert
          ? (ev) => {
              if (ev.status === 'disconnected' || ev.status === 'logged_out') {
                onChannelAlert({
                  type: ev.loggedOut ? 'chip_logged_out' : 'chip_disconnected',
                  workspaceId: ch.workspaceId,
                  channelId: ch.id,
                  channelLabel: ch.label,
                  reason: ev.reason || '',
                });
              }
            }
          : undefined,
      });
      instances.set(ch.id, inst);
    }
    return inst;
  }

  async function restartChannel(workspaceId, channelId) {
    const ch = store.getChannelById(workspaceId, channelId);
    if (!ch) return null;
    const prev = instances.get(ch.id);
    if (prev) {
      try { prev.shutdown(); } catch {}
      instances.delete(ch.id);
    }
    const inst = getOrCreateInstance(ch);
    await inst.start().catch(() => {});
    return getChannelStatus(ch);
  }

  async function bootPairedChannels() {
    const all = store.listAllChannels();
    let idx = 0;
    for (const ch of all) {
      if (ch.id !== ADMIN_CHANNEL_ID) {
        const ws = store.getWorkspaceById(ch.workspaceId);
        const planCheck = store.checkWorkspacePlanStatus(ws);
        if (!planCheck.active) continue;
      }
      if (ch.id === ADMIN_CHANNEL_ID || hasSavedCreds(ch)) {
        const inst = getOrCreateInstance(ch);
        if (idx > 0) await new Promise((r) => setTimeout(r, 400));
        inst.start().catch(() => {});
        idx += 1;
      }
    }
  }

  async function ensureChannelStarted(workspaceId, channelId) {
    if (workspaceId !== ADMIN_WORKSPACE_ID) {
      const ws = store.getWorkspaceById(workspaceId);
      const planCheck = store.checkWorkspacePlanStatus(ws);
      if (!planCheck.active) return null;
    }
    const ch = channelId
      ? store.getChannelById(workspaceId, channelId)
      : store.getDefaultChannel(workspaceId);
    if (!ch) return null;
    const inst = getOrCreateInstance(ch);
    await inst.ensureStarted();
    return { ch, inst };
  }

  function evaluateChannelHealth(ch) {
    const sentToday = store.countChannelSentToday ? store.countChannelSentToday(ch.id) : 0;
    const manualLimit = Number(ch.dailyLimit || 0);
    const warmup = computeWarmupState(ch);
    const effectiveDailyLimit = warmup.warmupEnabled
      ? (manualLimit > 0 ? Math.min(manualLimit, warmup.warmupDailyCap) : warmup.warmupDailyCap)
      : manualLimit;
    const nowIso = new Date().toISOString();
    const circuitOpen = Boolean(ch.pausedUntil && ch.pausedUntil > nowIso);
    const capReached = effectiveDailyLimit > 0 && sentToday >= effectiveDailyLimit;
    const healthState = circuitOpen ? 'circuit_open' : capReached ? 'daily_cap' : 'healthy';
    return {
      sentToday,
      dailyLimit: manualLimit,
      effectiveDailyLimit,
      ...warmup,
      proxyActive: Boolean(ch.proxyUrl),
      proxyMasked: maskProxyUrl(ch.proxyUrl),
      consecutiveFails: Number(ch.consecutiveFails || 0),
      circuitBreakerMax: Number(ch.circuitBreakerMax || 5),
      pausedUntil: circuitOpen ? ch.pausedUntil : '',
      circuitOpen,
      capReached,
      canSend: !circuitOpen && !capReached,
      healthState,
    };
  }

  function getChannelStatus(ch) {
    const inst = instances.get(ch.id);
    const health = evaluateChannelHealth(ch);
    if (!inst) {
      const paired = hasSavedCreds(ch);
      return {
        id: ch.id,
        label: ch.label,
        isDefault: ch.isDefault,
        createdAt: ch.createdAt,
        status: paired ? 'starting' : 'idle',
        ready: false,
        hasQr: false,
        qrDataUrl: null,
        me: null,
        lastError: ch.lastErrorReason || '',
        ...health,
      };
    }
    return {
      id: ch.id,
      label: ch.label,
      isDefault: ch.isDefault,
      createdAt: ch.createdAt,
      ...inst.getStatus(),
      ...health,
    };
  }

  function listWorkspaceChannelsStatus(workspaceId) {
    return store.listChannels(workspaceId).map((ch) => getChannelStatus(ch));
  }

  function pickChannelForSend(workspaceId, requestedChannelId = '') {
    const chs = store.listChannels(workspaceId);
    if (!chs.length) return { error: 'Nenhum canal WhatsApp configurado nesta conta.', status: 503 };

    const enriched = chs.map((c) => ({
      ch: c,
      health: evaluateChannelHealth(c),
      ready: Boolean(instances.get(c.id)?.getStatus()?.ready),
    }));

    if (requestedChannelId && requestedChannelId !== 'rotate') {
      const found = enriched.find((x) => x.ch.id === requestedChannelId);
      if (found) {
        if (!found.health.canSend) {
          const reason = found.health.circuitOpen
            ? `Chip "${found.ch.label}" em pausa de proteção (circuit-breaker após falhas seguidas) até ${found.health.pausedUntil}.`
            : found.health.warmupEnabled
              ? `Chip "${found.ch.label}" atingiu o limite da rampa de aquecimento (Dia ${found.health.warmupDay}: ${found.health.sentToday}/${found.health.effectiveDailyLimit}).`
              : `Chip "${found.ch.label}" atingiu o teto diário (${found.health.sentToday}/${found.health.effectiveDailyLimit}).`;
          return { error: reason, status: 429, channelId: found.ch.id };
        }
        return { ch: found.ch, inst: getOrCreateInstance(found.ch) };
      }
    }

    const healthyAll = enriched.filter((x) => x.health.canSend);
    if (!healthyAll.length) {
      const anyCircuit = enriched.some((x) => x.health.circuitOpen);
      return {
        error: anyCircuit
          ? 'Todos os chips estão em pausa de proteção (circuit-breaker) ou no teto diário. Reative na aba Canal.'
          : 'Teto diário de envios atingido em todos os chips desta conta.',
        status: 429,
      };
    }

    if (requestedChannelId === 'rotate') {
      const readyPool = healthyAll.filter((x) => x.ready);
      const pool = readyPool.length ? readyPool : healthyAll;
      const cur = rotateCursor.get(workspaceId) || 0;
      const picked = pool[cur % pool.length];
      rotateCursor.set(workspaceId, (cur + 1) % pool.length);
      return { ch: picked.ch, inst: getOrCreateInstance(picked.ch) };
    }

    // Default: prefer default channel if healthy & ready, else any healthy ready channel, else first healthy
    const def = healthyAll.find((x) => x.ch.isDefault);
    if (def && def.ready) return { ch: def.ch, inst: getOrCreateInstance(def.ch) };
    const anyReady = healthyAll.find((x) => x.ready);
    if (anyReady) return { ch: anyReady.ch, inst: getOrCreateInstance(anyReady.ch) };
    const fallback = def || healthyAll[0];
    return { ch: fallback.ch, inst: getOrCreateInstance(fallback.ch) };
  }

  async function sendMessage(workspaceId, phoneDigits, { text = '', media = null, comboVoiceMedia = null, humanPresence = true, splitBubbles = false, allowSelf = false } = {}, requestedChannelId = '') {
    const picked = pickChannelForSend(workspaceId, requestedChannelId);
    if (!picked || picked.error) {
      return {
        ok: false,
        status: picked?.status || 503,
        response: picked?.error || 'Nenhum canal WhatsApp disponível.',
        provider: 'whatsapp',
        channelId: picked?.channelId || '',
      };
    }

    let result;
    if (media && Buffer.isBuffer(media.buffer) && media.buffer.length) {
      result = await picked.inst.sendMedia(phoneDigits, {
        kind: media.kind,
        buffer: media.buffer,
        mimetype: media.mimetype,
        filename: media.filename,
        caption: text,
        ptt: media.ptt !== false,
        seconds: media.seconds || 0,
        waveform: media.waveform || null,
        comboVoiceMedia,
        simulateRecording: humanPresence !== false && media.simulateRecording !== false,
        simulateTyping: humanPresence !== false,
        allowSelf,
      });
    } else {
      result = await picked.inst.sendText(phoneDigits, text, {
        simulateTyping: humanPresence !== false,
        splitBubbles: Boolean(splitBubbles),
        allowSelf,
      });
    }

    // Update chip circuit-breaker health (ignore status 400 user input errors like sending to own number)
    if (store.recordChannelSendOutcome && result.status !== 400) {
      try {
        const outcome = store.recordChannelSendOutcome(picked.ch.id, Boolean(result.ok), result.ok ? '' : String(result.response || ''));
        if (outcome?.tripped && onChannelAlert) {
          onChannelAlert({
            type: 'circuit_breaker',
            workspaceId,
            channelId: picked.ch.id,
            channelLabel: picked.ch.label,
            consecutiveFails: outcome.consecutiveFails,
            pausedUntil: outcome.pausedUntil,
            reason: outcome.errorMsg || '',
          });
        }
      } catch {}
    }

    return { ...result, channelId: picked.ch.id, channelLabel: picked.ch.label };
  }

  async function sendSelfTest(workspaceId, { channelId = '', phone = '', text = '' } = {}) {
    const chs = store.listChannels(workspaceId);
    let target = channelId ? chs.find((c) => c.id === channelId) : null;
    if (!target) target = chs.find((c) => instances.get(c.id)?.getStatus()?.ready) || chs[0];
    if (!target) return { ok: false, status: 503, response: 'Nenhum chip WhatsApp cadastrado nesta conta.' };
    const inst = getOrCreateInstance(target);
    const st = inst.getStatus();
    if (!st.ready) {
      return { ok: false, status: 503, response: 'Chip ainda não está conectado. Escaneie o QR Code na aba Canal primeiro.' };
    }
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    const ownDigits = st.me?.id ? String(st.me.id).split(':')[0].split('@')[0].replace(/\D/g, '') : '';
    const dest = cleanPhone || ownDigits;
    if (!dest) return { ok: false, status: 400, response: 'Não foi possível identificar o número do chip conectado.' };
    const msg = String(text || '').trim() || `✅ Teste Dispatch OK — chip "${target.label}" conectado e pronto para disparar (${new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })}).`;
    const result = await inst.sendText(dest, msg, { allowSelf: true });
    return { ...result, channelId: target.id, channelLabel: target.label, phone: dest };
  }

  async function checkSingleNumberCached(workspaceId, phoneDigits, requestedChannelId = '') {
    const digits = String(phoneDigits || '').replace(/\D/g, '');
    if (!digits) return { checked: false, exists: true };
    const key = `${workspaceId}:${digits}`;
    const cached = waExistsCache.get(key);
    if (cached && Date.now() - cached.ts < 24 * 3600_000) {
      return { checked: true, exists: cached.exists, cached: true };
    }
    try {
      const res = await validateNumbers(workspaceId, [digits], requestedChannelId);
      const hit = Array.isArray(res) && res[0] ? res[0] : null;
      if (!hit || hit.error) return { checked: false, exists: true };
      waExistsCache.set(key, { exists: Boolean(hit.exists), ts: Date.now() });
      if (waExistsCache.size > 15000) {
        const firstKey = waExistsCache.keys().next().value;
        if (firstKey) waExistsCache.delete(firstKey);
      }
      return { checked: true, exists: Boolean(hit.exists), cached: false };
    } catch {
      return { checked: false, exists: true };
    }
  }

  async function sendText(workspaceId, phoneDigits, text, requestedChannelId = '') {
    return sendMessage(workspaceId, phoneDigits, { text }, requestedChannelId);
  }

  async function validateNumbers(workspaceId, phoneList = [], requestedChannelId = '') {
    const chs = store.listChannels(workspaceId);
    let target = requestedChannelId ? chs.find((c) => c.id === requestedChannelId) : null;
    if (!target) {
      target = chs.find((c) => instances.get(c.id)?.getStatus()?.ready) || chs[0];
    }
    if (!target) throw new Error('Nenhum canal WhatsApp cadastrado nesta conta.');
    const inst = getOrCreateInstance(target);
    return inst.checkNumbersOnWhatsApp(phoneList);
  }

  async function logoutChannel(workspaceId, channelId) {
    const ch = channelId
      ? store.getChannelById(workspaceId, channelId)
      : store.getDefaultChannel(workspaceId);
    if (!ch) throw new Error('Canal não encontrado.');
    const inst = getOrCreateInstance(ch);
    await inst.logout();
    return getChannelStatus(ch);
  }

  function destroyChannelFiles(ch) {
    const inst = instances.get(ch.id);
    if (inst) {
      try { inst.shutdown(); } catch {}
      instances.delete(ch.id);
    }
    if (ch.id === ADMIN_CHANNEL_ID) return;
    const { authDir, ownerFile } = resolveChannelPaths(ch);
    try { fs.rmSync(authDir, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(ownerFile, { force: true }); } catch {}
  }

  function shutdownAll() {
    for (const inst of instances.values()) {
      try { inst.shutdown(); } catch {}
    }
    instances.clear();
  }

  return {
    bootPairedChannels,
    ensureChannelStarted,
    restartChannel,
    getChannelStatus,
    listWorkspaceChannelsStatus,
    pickChannelForSend,
    sendText,
    sendMessage,
    sendSelfTest,
    validateNumbers,
    checkSingleNumberCached,
    logoutChannel,
    destroyChannelFiles,
    shutdownAll,
  };
}
