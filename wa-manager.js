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

function computeChipThermometer(ch, health, probe = null, telemetry = null) {
  const tel = telemetry || {
    sent7d: 0, failed7d: 0, sent24h: 0, failed24h: 0, sent6h: 0,
    replies7d: 0, replies24h: 0, replies6h: 0, firstEverSendAt: '',
  };
  const nowMs = Date.now();
  const ageCandidatesDays = [];
  if (probe?.oldestHistoryTimestampSec > 1262304000) {
    ageCandidatesDays.push(Math.floor((nowMs - probe.oldestHistoryTimestampSec * 1000) / 86400_000));
  }
  if (probe?.oldestGroupTimestampSec > 1262304000) {
    ageCandidatesDays.push(Math.floor((nowMs - probe.oldestGroupTimestampSec * 1000) / 86400_000));
  }
  if (tel.firstEverSendAt) {
    const ms = Date.parse(tel.firstEverSendAt);
    if (Number.isFinite(ms)) ageCandidatesDays.push(Math.floor((nowMs - ms) / 86400_000));
  }
  if (ch?.createdAt) {
    const ms = Date.parse(ch.createdAt);
    if (Number.isFinite(ms)) ageCandidatesDays.push(Math.floor((nowMs - ms) / 86400_000));
  }
  const apparentAgeDays = ageCandidatesDays.length ? Math.max(0, ...ageCandidatesDays) : 0;

  let score = 12;
  const reasons = [];
  const warnings = [];

  if (apparentAgeDays >= 180) {
    score += 26;
    reasons.push(`Atividade identificada há ${Math.round(apparentAgeDays / 30)} meses`);
  } else if (apparentAgeDays >= 60) {
    score += 18;
    reasons.push(`Atividade identificada há ${apparentAgeDays} dias`);
  } else if (apparentAgeDays >= 14) {
    score += 10;
    reasons.push(`Histórico recente (${apparentAgeDays} dias visíveis)`);
  } else {
    score += 2;
    warnings.push('Sem histórico antigo visível no aparelho (conta nova ou histórico limpo)');
  }

  if (probe) {
    if (probe.groupsCount >= 10) {
      score += 16;
      reasons.push(`${probe.groupsCount} grupos ativos`);
    } else if (probe.groupsCount >= 4) {
      score += 11;
      reasons.push(`${probe.groupsCount} grupos ativos`);
    } else if (probe.groupsCount >= 1) {
      score += 6;
      reasons.push(`${probe.groupsCount} grupo(s) ativo(s)`);
    } else {
      warnings.push('Participa de 0 grupos (padrão comum de chip recém-ativado)');
    }

    if (probe.hasAvatar) {
      score += 10;
      reasons.push('Foto de perfil ativa');
    } else {
      warnings.push('Sem foto de perfil (aumenta rejeição em contatos novos)');
    }

    if (probe.hasBio) {
      score += 5;
      reasons.push('Recado/bio preenchido');
    }

    if (probe.isBusiness) {
      score += probe.hasBusinessDetails ? 11 : 7;
      reasons.push(probe.hasBusinessDetails ? 'WhatsApp Business completo' : 'WhatsApp Business ativo');
    }

    if (probe.chatsCount >= 60) {
      score += 12;
      reasons.push(`${probe.chatsCount} conversas sincronizadas`);
    } else if (probe.chatsCount >= 15) {
      score += 7;
      reasons.push(`${probe.chatsCount} conversas sincronizadas`);
    }
  }

  const replyRate7d = tel.sent7d > 0 ? Math.round((tel.replies7d / tel.sent7d) * 100) : 0;
  if (tel.sent7d >= 10 && replyRate7d >= 12) {
    score += 18;
    reasons.push(`Taxa de resposta saudável (${replyRate7d}% em 7d)`);
  } else if (tel.sent7d >= 5 && tel.replies7d >= 1) {
    score += 9;
    reasons.push(`${tel.replies7d} resposta(s) recebida(s) em 7d (${replyRate7d}%)`);
  } else if (tel.sent24h >= 30 && tel.replies24h === 0) {
    score -= 18;
    warnings.push(`${tel.sent24h} envios em 24h com 0 respostas (envio unilateral eleva risco)`);
  }

  const attempts24h = tel.sent24h + tel.failed24h;
  const failRate24h = attempts24h >= 6 ? Math.round((tel.failed24h / attempts24h) * 100) : 0;
  if (health.consecutiveFails >= 3 || failRate24h >= 25) {
    score -= 24;
    warnings.push(`Falhas recentes elevadas (${health.consecutiveFails} seguidas · ${failRate24h}% em 24h)`);
  }

  score = Math.max(4, Math.min(98, Math.round(score)));

  const highRisk =
    health.circuitOpen ||
    health.consecutiveFails >= 3 ||
    (attempts24h >= 10 && failRate24h >= 30) ||
    (tel.sent6h >= 40 && tel.replies6h === 0 && health.consecutiveFails >= 1);

  let tier = 'frio';
  let tierLabel = 'Frio';
  let recommended = { dailyLimit: 30, minIntervalSec: 35, warmupEnabled: true, batchEvery: 12, batchRestSec: 120 };

  if (highRisk) {
    tier = 'em_risco';
    tierLabel = 'Em Risco';
    recommended = { dailyLimit: 25, minIntervalSec: 45, warmupEnabled: true, batchEvery: 10, batchRestSec: 180 };
  } else if (score >= 68) {
    tier = 'quente';
    tierLabel = 'Quente';
    recommended = { dailyLimit: 250, minIntervalSec: 14, warmupEnabled: false, batchEvery: 20, batchRestSec: 55 };
  } else if (score >= 38) {
    tier = 'morno';
    tierLabel = 'Morno';
    recommended = { dailyLimit: 110, minIntervalSec: 22, warmupEnabled: false, batchEvery: 15, batchRestSec: 80 };
  }

  return {
    analyzed: Boolean(probe),
    analyzedAt: probe?.analyzedAt || '',
    score,
    precisionBand: probe ? '75%-85%' : 'parcial (conecte e clique em Analisar)',
    tier,
    tierLabel,
    apparentAgeDays,
    replyRate7d,
    sent7d: tel.sent7d,
    replies7d: tel.replies7d,
    sent24h: tel.sent24h,
    replies24h: tel.replies24h,
    sent6h: tel.sent6h,
    replies6h: tel.replies6h,
    groupsCount: probe?.groupsCount ?? null,
    hasAvatar: probe?.hasAvatar ?? null,
    hasBio: probe?.hasBio ?? null,
    isBusiness: probe?.isBusiness ?? null,
    reasons,
    warnings,
    recommended,
  };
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

export function createWhatsAppManager({ dataDir, store, onIncomingMessage, onHumanFromMe, onHistorySync, onChannelAlert } = {}) {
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
        onHumanFromMe: onHumanFromMe
          ? (msg) => onHumanFromMe({ channel: ch, workspaceId: ch.workspaceId, ...msg })
          : undefined,
        onHistorySync: onHistorySync
          ? (payload) => onHistorySync({ channel: ch, workspaceId: ch.workspaceId, ...payload })
          : undefined,
        jidCacheGet: (phone) => (store.getCachedJid ? store.getCachedJid(ch.id, phone) : ''),
        jidCacheSet: (phone, jid) => { if (store.setCachedJid) store.setCachedJid(ch.id, phone, jid); },
        onSoftBanDetected: (ds) => {
          try {
            // Auto-pause chip for 30 min on suspected silent soft-ban (<70% DELIVERY_ACK)
            const pauseUntil = new Date(Date.now() + 30 * 60_000).toISOString();
            const reason = `Soft-ban suspeito: entrega ACK ${ds.deliveryRate}% (${ds.delivered}/${ds.eligible}) · pausa 30m (${pauseUntil})`;
            if (store.recordChannelSendOutcome) {
              for (let i = 0; i < Math.max(3, Number(ch.circuitBreakerMax || 5)); i++) {
                store.recordChannelSendOutcome(ch.id, false, reason);
              }
            }
          } catch {}
          if (onChannelAlert) {
            onChannelAlert({
              type: 'soft_ban_suspected',
              workspaceId: ch.workspaceId,
              channelId: ch.id,
              channelLabel: ch.label,
              reason: `Entrega silenciosa caiu para ${ds.deliveryRate}% (${ds.delivered}/${ds.eligible} ACKs). Chip pausado automaticamente por 30 min.`,
            });
          }
        },
        onConnectionChange: (ev) => {
          if (ev.status === 'ready') {
            try { store.recordChannelSendOutcome?.(ch.id, true, ''); } catch {}
            setTimeout(() => {
              const cur = instances.get(ch.id);
              const st = cur?.getStatus?.();
              if (cur && st?.ready && !st.chipProbe) {
                cur.inspectChipSignals?.().catch(() => {});
              }
            }, 6000).unref?.();
          }
          if (onChannelAlert && (ev.status === 'disconnected' || ev.status === 'logged_out')) {
            onChannelAlert({
              type: ev.loggedOut ? 'chip_logged_out' : 'chip_disconnected',
              workspaceId: ch.workspaceId,
              channelId: ch.id,
              channelLabel: ch.label,
              reason: ev.reason || '',
            });
          }
        },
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
    const ch = channelId && channelId !== 'default'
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

  function readSavedChipProbe(ch) {
    try {
      const { authDir } = resolveChannelPaths(ch);
      const p = path.join(authDir, 'chip-probe.json');
      if (!fs.existsSync(p)) return null;
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch {
      return null;
    }
  }

  function getChannelStatus(ch) {
    const inst = instances.get(ch.id);
    const health = evaluateChannelHealth(ch);
    const telemetry = store.getChannelTelemetry ? store.getChannelTelemetry(ch.workspaceId, ch.id) : null;
    if (!inst) {
      const paired = hasSavedCreds(ch);
      const savedProbe = readSavedChipProbe(ch);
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
        thermometer: computeChipThermometer(ch, health, savedProbe, telemetry),
      };
    }
    const instSt = inst.getStatus();
    return {
      id: ch.id,
      label: ch.label,
      isDefault: ch.isDefault,
      createdAt: ch.createdAt,
      ...instSt,
      ...health,
      thermometer: computeChipThermometer(ch, health, instSt.chipProbe || readSavedChipProbe(ch), telemetry),
    };
  }

  async function analyzeChannel(workspaceId, channelId) {
    const ch = channelId && channelId !== 'default'
      ? store.getChannelById(workspaceId, channelId)
      : store.getDefaultChannel(workspaceId);
    if (!ch) throw new Error('Canal não encontrado.');
    const inst = getOrCreateInstance(ch);
    await inst.inspectChipSignals();
    return getChannelStatus(ch);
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

    // Update chip circuit-breaker health (ignore status 400 user input errors and 503 disconnected QR errors)
    if (store.recordChannelSendOutcome && result.status !== 400 && result.status !== 503) {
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
    const msg = String(text || '').trim() || `*Dispatch OK* — chip "${target.label}" conectado e pronto para disparar (${new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })}).`;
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
    const ch = channelId && channelId !== 'default'
      ? store.getChannelById(workspaceId, channelId)
      : store.getDefaultChannel(workspaceId);
    if (!ch) throw new Error('Canal não encontrado.');
    const inst = getOrCreateInstance(ch);
    await inst.logout();
    return getChannelStatus(ch);
  }

  async function requestPairingCode(workspaceId, channelId, phone) {
    if (workspaceId !== ADMIN_WORKSPACE_ID) {
      const ws = store.getWorkspaceById(workspaceId);
      const planCheck = store.checkWorkspacePlanStatus(ws);
      if (!planCheck.active) throw new Error(planCheck.reason || 'Ative um plano para conectar o WhatsApp.');
    }
    const ch = channelId && channelId !== 'default'
      ? store.getChannelById(workspaceId, channelId)
      : store.getDefaultChannel(workspaceId);
    if (!ch) throw new Error('Canal não encontrado.');
    const inst = getOrCreateInstance(ch);
    return inst.requestPairingCode(phone);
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

  async function getContactProfilePictureUrl(workspaceId, phone, channelId = '') {
    const channels = store.listChannels(workspaceId);
    const ordered = [];
    if (channelId) {
      const exact = channels.find((c) => c.id === channelId);
      if (exact) ordered.push(exact);
    }
    for (const c of channels) {
      if (!ordered.some((x) => x.id === c.id)) ordered.push(c);
    }
    let anyReady = false;
    for (const ch of ordered) {
      const inst = instances.get(ch.id);
      if (!inst || typeof inst.getProfilePictureUrl !== 'function') continue;
      const st = inst.getStatus();
      if (!st?.ready) continue;
      anyReady = true;
      const res = await inst.getProfilePictureUrl(phone).catch(() => ({ url: '', ready: false }));
      const url = typeof res === 'string' ? res : String(res?.url || '');
      if (url) return { url, ready: true };
    }
    return { url: '', ready: anyReady };
  }

  return {
    bootPairedChannels,
    ensureChannelStarted,
    restartChannel,
    getChannelStatus,
    analyzeChannel,
    listWorkspaceChannelsStatus,
    pickChannelForSend,
    sendText,
    sendMessage,
    sendSelfTest,
    validateNumbers,
    checkSingleNumberCached,
    getContactProfilePictureUrl,
    logoutChannel,
    requestPairingCode,
    destroyChannelFiles,
    shutdownAll,
  };
}
