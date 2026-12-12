// language: Node 22+ ESM | Multi-WhatsApp channel manager per workspace (chip rotation + daily caps + circuit-breaker + media/PTT + replies)
import fs from 'fs';
import path from 'path';
import { createWhatsAppChannel } from './whatsapp.js';
import { ADMIN_CHANNEL_ID } from './db.js';

export function createWhatsAppManager({ dataDir, store, onIncomingMessage } = {}) {
  const instances = new Map(); // channelId -> wa instance
  const rotateCursor = new Map(); // workspaceId -> int index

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
        onIncomingMessage: onIncomingMessage
          ? (msg) => onIncomingMessage({ channel: ch, workspaceId: ch.workspaceId, ...msg })
          : undefined,
      });
      instances.set(ch.id, inst);
    }
    return inst;
  }

  async function bootPairedChannels() {
    const all = store.listAllChannels();
    for (const ch of all) {
      if (ch.id === ADMIN_CHANNEL_ID || hasSavedCreds(ch)) {
        const inst = getOrCreateInstance(ch);
        inst.start().catch(() => {});
      }
    }
  }

  async function ensureChannelStarted(workspaceId, channelId) {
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
    const dailyLimit = Number(ch.dailyLimit || 0);
    const nowIso = new Date().toISOString();
    const circuitOpen = Boolean(ch.pausedUntil && ch.pausedUntil > nowIso);
    const capReached = dailyLimit > 0 && sentToday >= dailyLimit;
    const healthState = circuitOpen ? 'circuit_open' : capReached ? 'daily_cap' : 'healthy';
    return {
      sentToday,
      dailyLimit,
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
            : `Chip "${found.ch.label}" atingiu o teto diário (${found.health.sentToday}/${found.health.dailyLimit}).`;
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

  async function sendMessage(workspaceId, phoneDigits, { text = '', media = null } = {}, requestedChannelId = '') {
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
        simulateRecording: media.simulateRecording !== false,
      });
    } else {
      result = await picked.inst.sendText(phoneDigits, text);
    }

    // Update chip circuit-breaker health (ignore status 400 user input errors like sending to own number)
    if (store.recordChannelSendOutcome && result.status !== 400) {
      try {
        store.recordChannelSendOutcome(picked.ch.id, Boolean(result.ok), result.ok ? '' : String(result.response || ''));
      } catch {}
    }

    return { ...result, channelId: picked.ch.id, channelLabel: picked.ch.label };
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
    getChannelStatus,
    listWorkspaceChannelsStatus,
    pickChannelForSend,
    sendText,
    sendMessage,
    validateNumbers,
    logoutChannel,
    destroyChannelFiles,
    shutdownAll,
  };
}
