// language: Node 22+ ESM | Intelligent WhatsApp Auto-Reply Chatbot grounded in Niche + Scraped Page URL + Multi-Turn Lead Context
import {
  NICHE_PRESETS,
  FREE_BUILTIN_AI_CONFIG,
  isAiConfigRunnable,
  fetchAndExtractPageBrief,
} from './personalizer.js';

const DEFAULT_CHATBOT_CONFIG = Object.freeze({
  enabled: false,
  niche: 'auto',
  pageUrl: '',
  destinationUrl: '',
  agentName: '',
  instructions: '',
  scope: 'recent_leads', // 'recent_leads' (72h attribution) | 'all_private'
  replyMode: 'text_bubbles', // 'text_single' | 'text_bubbles' | 'voice_ptt'
  voiceId: '',
  maxRepliesPerContact24h: 4,
  delayMinSec: 10,
  delayMaxSec: 18,
  queueSerial: true,
  chatIntervalMinSec: 120,
  chatIntervalMaxSec: 180,
  handoverKeywords: 'atendente,humano,gerente,suporte humano,procon',
  pageBrief: null,
  updatedAt: '',
});

export function normalizeChatbotConfig(raw = {}, prev = null) {
  const base = { ...DEFAULT_CHATBOT_CONFIG, ...(prev || {}), ...(raw || {}) };
  const niche = NICHE_PRESETS[base.niche] ? base.niche : 'auto';
  const scope = base.scope === 'all_private' ? 'all_private' : 'recent_leads';
  const replyMode = ['text_single', 'text_bubbles', 'voice_ptt'].includes(base.replyMode)
    ? base.replyMode
    : 'text_bubbles';
  const maxRepliesPerContact24h = Math.max(1, Math.min(15, Math.round(Number(base.maxRepliesPerContact24h) || 4)));
  const delayMinSec = Math.max(3, Math.min(60, Math.round(Number(base.delayMinSec) || 10)));
  const delayMaxSec = Math.max(delayMinSec, Math.min(120, Math.round(Number(base.delayMaxSec) || 18)));
  const queueSerial = base.queueSerial !== false;
  const chatIntervalMinSec = Math.max(15, Math.min(900, Math.round(Number(base.chatIntervalMinSec ?? 120) || 120)));
  const chatIntervalMaxSec = Math.max(chatIntervalMinSec, Math.min(1200, Math.round(Number(base.chatIntervalMaxSec ?? 180) || 180)));
  return {
    enabled: Boolean(base.enabled),
    niche,
    pageUrl: String(base.pageUrl || '').trim().slice(0, 500),
    destinationUrl: String(base.destinationUrl || '').trim().slice(0, 500),
    agentName: String(base.agentName || '').trim().slice(0, 48),
    instructions: String(base.instructions || '').trim().slice(0, 2400),
    scope,
    replyMode,
    voiceId: (() => {
      const v = String(base.voiceId || '').trim().slice(0, 80);
      return v.startsWith('vc_') ? `clone:${v}` : v;
    })(),
    maxRepliesPerContact24h,
    delayMinSec,
    delayMaxSec,
    queueSerial,
    chatIntervalMinSec,
    chatIntervalMaxSec,
    handoverKeywords: String(base.handoverKeywords ?? DEFAULT_CHATBOT_CONFIG.handoverKeywords).trim().slice(0, 260),
    pageBrief: base.pageBrief && typeof base.pageBrief === 'object' ? base.pageBrief : null,
    updatedAt: base.updatedAt || new Date().toISOString(),
  };
}

function matchesKeywordList(text, csv) {
  const low = String(text || '').toLowerCase().trim();
  if (!low || !csv) return false;
  const parts = String(csv)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 3);
  return parts.some((kw) => low.includes(kw));
}

export function createChatbotEngine({
  store,
  resolveWorkspaceAi,
  generateChatbotReplyWithAI,
  dispatchForWorkspace,
  readConfig,
  checkWorkspaceCanDispatch,
  maybeWrapRecoveryLinks,
  saveChatMedia,
  phoneMatchKeys,
}) {
  // Coalesce rapid multi-bubble incoming messages from the same lead (e.g. "Oi" + "Quanto custa?" within 10-18s)
  const pendingBuffers = new Map(); // `${wsId}:${phone}` -> { timer, texts: [], pushName, channelId }
  // Serialized 1-by-1 human anti-ban queue per workspace (resolves one lead completely, then waits 2-3 min w/ organic jitter)
  const wsQueues = new Map(); // wsId -> { queue: [], running: false, activePhone: '', activeKey: '', nextAllowedAt: 0, timer: null, handledStreak: 0 }

  function canonicalGroupKey(rawPhone) {
    const d = String(rawPhone || '').replace(/\D/g, '');
    if (!d) return '';
    // Keep country + DDD + last 8 digits for BR (prevents cross-DDD collisions like 11 vs 21)
    if (d.startsWith('55') && d.length >= 12) {
      return `${d.slice(0, 4)}${d.slice(-8)}`;
    }
    return d;
  }

  function getWsQueue(workspaceId) {
    let st = wsQueues.get(workspaceId);
    if (!st) {
      st = { queue: [], running: false, activePhone: '', activeKey: '', nextAllowedAt: 0, timer: null, handledStreak: 0 };
      wsQueues.set(workspaceId, st);
    }
    return st;
  }

  function computeHumanChatCooldownMs(cfg, streak = 0) {
    const minSec = Math.max(15, Number(cfg?.chatIntervalMinSec) || 120);
    const maxSec = Math.max(minSec, Number(cfg?.chatIntervalMaxSec) || 180);
    // Triangular distribution + organic jitter so gaps never look robotic/metronomic
    const tri = (Math.random() + Math.random()) / 2;
    let baseSec = minSec + tri * (maxSec - minSec);
    const jitter = 0.9 + Math.random() * 0.22; // -10% .. +12%
    baseSec = Math.max(minSec * 0.85, Math.min(maxSec * 1.15, baseSec * jitter));
    // Every 5th consecutive lead, add a natural brief human breather (+20s..45s)
    if (streak > 0 && streak % 5 === 0) {
      baseSec += 20 + Math.random() * 25;
    }
    return Math.round(baseSec * 1000);
  }

  function dropQueuedContact(workspaceId, cleanPhone) {
    const gk = canonicalGroupKey(cleanPhone);
    if (!gk) return;
    // Cancel any active debounce buffer for this contact
    for (const [bKey, bVal] of pendingBuffers.entries()) {
      if (bKey.startsWith(`${workspaceId}:`)) {
        const p = bKey.slice(workspaceId.length + 1);
        if (canonicalGroupKey(p) === gk) {
          clearTimeout(bVal.timer);
          pendingBuffers.delete(bKey);
        }
      }
    }
    const st = wsQueues.get(workspaceId);
    if (st && st.queue.length) {
      st.queue = st.queue.filter((item) => item.groupKey !== gk);
    }
  }

  function getQueueState(workspaceId) {
    const st = wsQueues.get(workspaceId);
    const cfg = getConfig(workspaceId);
    const avgSec = Math.round(((cfg.chatIntervalMinSec || 120) + (cfg.chatIntervalMaxSec || 180)) / 2);
    const debouncingKeys = [];
    for (const bKey of pendingBuffers.keys()) {
      if (bKey.startsWith(`${workspaceId}:`)) {
        const p = bKey.slice(workspaceId.length + 1);
        const gk = canonicalGroupKey(p);
        if (gk && !debouncingKeys.includes(gk)) debouncingKeys.push(gk);
      }
    }
    if (!st) {
      return {
        serial: cfg.queueSerial !== false,
        intervalMinSec: cfg.chatIntervalMinSec,
        intervalMaxSec: cfg.chatIntervalMaxSec,
        running: false,
        activePhone: '',
        activeKey: '',
        queuedCount: debouncingKeys.length,
        nextInSec: 0,
        queueKeys: debouncingKeys,
        avgSec,
      };
    }
    const now = Date.now();
    const nextInSec = st.running
      ? 0
      : (st.queue.length > 0 && st.nextAllowedAt > now ? Math.max(1, Math.ceil((st.nextAllowedAt - now) / 1000)) : 0);
    const queueKeys = st.queue.map((x) => x.groupKey);
    for (const dk of debouncingKeys) {
      if (dk !== st.activeKey && !queueKeys.includes(dk)) queueKeys.push(dk);
    }
    return {
      serial: cfg.queueSerial !== false,
      intervalMinSec: cfg.chatIntervalMinSec,
      intervalMaxSec: cfg.chatIntervalMaxSec,
      running: Boolean(st.running),
      activePhone: st.activePhone || '',
      activeKey: st.activeKey || '',
      queuedCount: queueKeys.length + (st.running ? 1 : 0),
      waitingCount: queueKeys.length,
      nextInSec,
      queueKeys,
      avgSec,
    };
  }

  function readPausedMap(workspaceId) {
    const saved = store.kvGet(workspaceId, 'chatbot_paused_contacts')?.value;
    const now = Date.now();
    const out = {};
    if (saved && typeof saved === 'object') {
      for (const [phone, untilMs] of Object.entries(saved)) {
        const ms = Number(untilMs || 0);
        if (phone && Number.isFinite(ms) && ms > now) out[phone] = ms;
      }
    }
    return out;
  }

  function writePausedMap(workspaceId, mapObj) {
    store.kvSet(workspaceId, 'chatbot_paused_contacts', mapObj);
  }

  function getPauseExpiry(workspaceId, cleanPhone) {
    const digits = String(cleanPhone || '').replace(/\D/g, '');
    if (!digits) return 0;
    const keys = phoneMatchKeys(digits);
    const tail8 = digits.slice(-8);
    const map = readPausedMap(workspaceId);
    let maxUntil = 0;
    for (const [p, until] of Object.entries(map)) {
      if (p === digits || keys.includes(p) || (tail8.length === 8 && p.endsWith(tail8))) {
        if (until > maxUntil) maxUntil = until;
      }
    }
    return maxUntil > Date.now() ? maxUntil : 0;
  }

  function isContactPaused(workspaceId, cleanPhone) {
    return getPauseExpiry(workspaceId, cleanPhone) > Date.now();
  }

  function pauseContact(workspaceId, cleanPhone, hours = 24) {
    const digits = String(cleanPhone || '').replace(/\D/g, '');
    if (!digits) return { paused: false, pausedUntil: '' };
    dropQueuedContact(workspaceId, digits);
    const clampedHours = Math.max(1, Math.min(720, Number(hours) || 24));
    const untilMs = Date.now() + clampedHours * 3600_000;
    const map = readPausedMap(workspaceId);
    map[digits] = untilMs;
    writePausedMap(workspaceId, map);

    // Cancel any buffered pending auto-reply for this contact immediately
    const keys = phoneMatchKeys(digits);
    const tail8 = digits.slice(-8);
    for (const [bufKey, entry] of pendingBuffers.entries()) {
      if (!bufKey.startsWith(`${workspaceId}:`)) continue;
      const p = bufKey.slice(workspaceId.length + 1);
      if (p === digits || keys.includes(p) || (tail8.length === 8 && p.endsWith(tail8))) {
        if (entry?.timer) clearTimeout(entry.timer);
        pendingBuffers.delete(bufKey);
      }
    }
    return { paused: true, pausedUntil: new Date(untilMs).toISOString() };
  }

  function resumeContact(workspaceId, cleanPhone) {
    const digits = String(cleanPhone || '').replace(/\D/g, '');
    if (!digits) return { paused: false, pausedUntil: '' };
    const keys = phoneMatchKeys(digits);
    const tail8 = digits.slice(-8);
    const map = readPausedMap(workspaceId);
    for (const p of Object.keys(map)) {
      if (p === digits || keys.includes(p) || (tail8.length === 8 && p.endsWith(tail8))) {
        delete map[p];
      }
    }
    writePausedMap(workspaceId, map);
    return { paused: false, pausedUntil: '' };
  }

  function getConfig(workspaceId) {
    const saved = store.kvGet(workspaceId, 'chatbot_config')?.value;
    return normalizeChatbotConfig(saved || {});
  }

  async function saveConfig(workspaceId, patch = {}, { refreshUrl = false } = {}) {
    const prev = getConfig(workspaceId);
    const merged = normalizeChatbotConfig(patch, prev);
    let urlWarning = '';

    const urlChanged = merged.pageUrl && merged.pageUrl !== prev.pageUrl;
    if (!merged.pageUrl) {
      merged.pageBrief = null;
    } else if (refreshUrl || urlChanged || !merged.pageBrief?.ok) {
      const fetched = await fetchAndExtractPageBrief(merged.pageUrl, 13000);
      if (fetched.ok) {
        merged.pageBrief = {
          ok: true,
          url: fetched.url,
          title: String(fetched.title || '').slice(0, 180),
          siteName: String(fetched.siteName || '').slice(0, 100),
          description: String(fetched.description || '').slice(0, 500),
          prices: Array.isArray(fetched.prices) ? fetched.prices.slice(0, 8) : [],
          headings: Array.isArray(fetched.headings) ? fetched.headings.slice(0, 12) : [],
          bullets: Array.isArray(fetched.bullets) ? fetched.bullets.slice(0, 12) : [],
          ctas: Array.isArray(fetched.ctas) ? fetched.ctas.slice(0, 6) : [],
          text: String(fetched.text || '').slice(0, 3200),
          fetchedAt: new Date().toISOString(),
        };
      } else {
        urlWarning = fetched.error || 'Não foi possível ler a URL agora.';
      }
    }

    merged.updatedAt = new Date().toISOString();
    store.kvSet(workspaceId, 'chatbot_config', merged);
    return { config: merged, urlWarning };
  }

  function buildRecentTranscript(workspaceId, cleanPhone) {
    const keys = phoneMatchKeys(cleanPhone);
    const tail8 = cleanPhone.slice(-8);

    if (typeof store.listContactTranscriptData === 'function') {
      const sqlData = store.listContactTranscriptData(workspaceId, keys, tail8);
      const recentIn = (sqlData.recentIn || [])
        .slice(0, 6)
        .map((r) => ({ role: 'lead', at: r.createdAt, text: r.text }));
      const recentOut = (sqlData.recentOut || [])
        .slice(0, 6)
        .map((s) => ({
          role: 'agent',
          at: s.at,
          mode: s.mode || '',
          text: String(s.message || '').replace(/^\[(?:PTT|Áudio) [^\]]+\]\s*/i, ''),
        }));
      const timeline = [...recentIn, ...recentOut]
        .filter((x) => x.text)
        .sort((a, b) => (a.at < b.at ? -1 : 1))
        .slice(-7);
      return {
        timeline,
        botReplies24h: Number(sqlData.botReplies24h || 0),
        hasRecentDispatch72h: Boolean(sqlData.hasRecentDispatch72h),
      };
    }

    const recentIn = store.listIncomingReplies(workspaceId, 120)
      .filter((r) => {
        const d = String(r.phone || '').replace(/\D/g, '');
        return keys.includes(d) || (tail8.length === 8 && d.endsWith(tail8));
      })
      .slice(0, 5)
      .map((r) => ({ role: 'lead', at: r.createdAt, text: r.text }));

    const allOutForContact = store.recentSendLogs(workspaceId, 300)
      .filter((s) => {
        if (!s.ok) return false;
        const d = String(s.phone || '').replace(/\D/g, '');
        return keys.includes(d) || (tail8.length === 8 && d.endsWith(tail8));
      });

    const recentOut = allOutForContact
      .slice(0, 5)
      .map((s) => ({
        role: 'agent',
        at: s.at,
        mode: s.mode || '',
        text: String(s.message || '').replace(/^\[(?:PTT|Áudio) [^\]]+\]\s*/i, ''),
      }));

    const botReplies24h = allOutForContact.filter((o) => {
      if (o.mode !== 'chatbot') return false;
      const ms = Date.parse(o.at || '');
      return Number.isFinite(ms) && Date.now() - ms < 24 * 3600_000;
    }).length;

    const hasRecentDispatch72h = allOutForContact.some((o) => {
      if (o.source === 'wa_sync' || o.source === 'phone_human') return false;
      const ms = Date.parse(o.at || '');
      return Number.isFinite(ms) && Date.now() - ms < 72 * 3600_000;
    });

    const timeline = [...recentIn, ...recentOut]
      .filter((x) => x.text)
      .sort((a, b) => (a.at < b.at ? -1 : 1))
      .slice(-7);

    return { timeline, botReplies24h, hasRecentDispatch72h };
  }

  async function synthesizeReply(workspaceId, { leadName = '', leadMessage = '', timeline = [], overrideConfig = null }) {
    const cfg = overrideConfig ? normalizeChatbotConfig(overrideConfig, getConfig(workspaceId)) : getConfig(workspaceId);
    let pageBrief = cfg.pageBrief;
    if (cfg.pageUrl && (!pageBrief || !pageBrief.ok)) {
      const fetched = await fetchAndExtractPageBrief(cfg.pageUrl, 11000).catch(() => null);
      if (fetched?.ok) pageBrief = fetched;
    }
    const aiCfgRaw = resolveWorkspaceAi(workspaceId);
    const activeAi = isAiConfigRunnable(aiCfgRaw) ? aiCfgRaw : FREE_BUILTIN_AI_CONFIG;
    const effectiveUrl = cfg.destinationUrl || cfg.pageUrl || '';

    return generateChatbotReplyWithAI({
      aiConfig: activeAi,
      niche: cfg.niche,
      agentName: cfg.agentName,
      pageBrief,
      instructions: cfg.instructions,
      destinationUrl: effectiveUrl,
      leadName,
      leadMessage,
      timeline,
      forVoice: cfg.replyMode === 'voice_ptt',
    });
  }

  async function processSingleChatJob(workspaceId, job) {
    const freshCfg = getConfig(workspaceId);
    if (!freshCfg.enabled) return { sent: false, reason: 'disabled' };
    if (isContactPaused(workspaceId, job.cleanPhone)) return { sent: false, reason: 'paused' };
    const freshQuota = checkWorkspaceCanDispatch(workspaceId);
    if (!freshQuota.allowed) return { sent: false, reason: 'no_quota' };
    if (store.isBlacklisted(workspaceId, job.cleanPhone, phoneMatchKeys)) return { sent: false, reason: 'blacklisted' };

    const combinedLeadMsg = job.texts.join('\n').slice(0, 900);
    const ctx = buildRecentTranscript(workspaceId, job.cleanPhone);
    if (ctx.botReplies24h >= freshCfg.maxRepliesPerContact24h) return { sent: false, reason: 'max_replies' };

    const gen = await synthesizeReply(workspaceId, {
      leadName: job.pushName,
      leadMessage: combinedLeadMsg,
      timeline: ctx.timeline,
      overrideConfig: freshCfg,
    });
    if (!gen.ok || !gen.reply) return { sent: false, reason: 'ai_empty' };

    const wrapped = maybeWrapRecoveryLinks(workspaceId, {
      text: gen.reply,
      phone: job.cleanPhone,
      name: job.pushName,
      offerName: freshCfg.pageBrief?.title || '',
    });

    const sysCfg = readConfig();
    const useVoice = freshCfg.replyMode === 'voice_ptt';
    const effectiveVoiceId = useVoice
      ? (freshCfg.voiceId || store.listVoiceProfiles?.(workspaceId)?.[0]?.voiceId || 'edge:pt-BR-AntonioNeural')
      : '';
    const voiceProfileMeta = useVoice && effectiveVoiceId.startsWith('clone:')
      ? store.getVoiceProfile?.(workspaceId, effectiveVoiceId, { includeBuffer: false })
      : null;
    const result = await dispatchForWorkspace(
      workspaceId,
      job.cleanPhone,
      {
        text: wrapped.text,
            voice: useVoice
              ? {
                  enabled: true,
                  voiceId: effectiveVoiceId,
                  targetLang: 'auto',
                  style: voiceProfileMeta?.defaultStyle || undefined,
                  micProfile: voiceProfileMeta?.micProfile || undefined,
                  deliveryMode: 'audio_plus_links',
                }
              : null,
        humanPresence: true,
        splitBubbles: freshCfg.replyMode === 'text_bubbles',
      },
      sysCfg,
      job.channelId || ''
    );

    let savedMediaFile = '';
    if (result?.ok && useVoice && Buffer.isBuffer(result.sentMediaBuffer) && typeof saveChatMedia === 'function') {
      savedMediaFile = saveChatMedia(workspaceId, result.sentMediaBuffer, '.ogg') || '';
    }
    const sec = Number(result?.voiceMeta?.seconds || 0);
    const loggedMessage = useVoice && result?.ok
      ? `[Áudio${sec ? ` ${Math.round(sec)}s` : ''}] ${wrapped.text}`
      : wrapped.text;

    store.appendSendLog(workspaceId, {
      channelId: result.channelId || job.channelId || '',
      at: new Date().toISOString(),
      phone: job.cleanPhone,
      name: job.pushName || '',
      occasion: 'chatbot',
      message: loggedMessage,
      source: 'chatbot',
      ok: Boolean(result.ok),
      status: result.status || 200,
      response: result.ok ? 'Auto-resposta Chatbot IA' : String(result.response || ''),
      mode: 'chatbot',
      provider: result.provider || sysCfg.transport,
      mediaKind: result.mediaKind || (useVoice ? 'audio' : ''),
      mediaFile: savedMediaFile,
    });
    return { sent: Boolean(result.ok), reason: result.ok ? 'ok' : 'dispatch_failed' };
  }

  function scheduleQueueDrain(workspaceId, delayMs) {
    const st = getWsQueue(workspaceId);
    if (st.timer) {
      clearTimeout(st.timer);
      st.timer = null;
    }
    const ms = Math.max(250, Math.round(delayMs));
    st.timer = setTimeout(() => {
      st.timer = null;
      drainWorkspaceQueue(workspaceId);
    }, ms);
    if (typeof st.timer.unref === 'function') st.timer.unref();
  }

  async function drainWorkspaceQueue(workspaceId) {
    const st = getWsQueue(workspaceId);
    if (st.running) return;
    const cfg = getConfig(workspaceId);
    if (!cfg.enabled) {
      st.queue = [];
      if (st.timer) {
        clearTimeout(st.timer);
        st.timer = null;
      }
      return;
    }
    if (!st.queue.length) return;

    const now = Date.now();
    if (cfg.queueSerial !== false && st.nextAllowedAt > now) {
      scheduleQueueDrain(workspaceId, st.nextAllowedAt - now);
      return;
    }

    const job = st.queue.shift();
    if (!job) return;
    st.running = true;
    st.activePhone = job.cleanPhone;
    st.activeKey = job.groupKey;
    let dispatched = false;
    try {
      const out = await processSingleChatJob(workspaceId, job);
      dispatched = Boolean(out?.sent);
    } catch (err) {
      console.error('[chatbot-reply]', err?.message || err);
    } finally {
      st.running = false;
      st.activePhone = '';
      st.activeKey = '';
      if (dispatched) {
        st.handledStreak += 1;
        const freshCfg = getConfig(workspaceId);
        const cooldownMs = freshCfg.queueSerial !== false
          ? computeHumanChatCooldownMs(freshCfg, st.handledStreak)
          : 4000;
        st.nextAllowedAt = Date.now() + cooldownMs;
      }
      if (st.queue.length > 0) {
        const waitMs = Math.max(300, st.nextAllowedAt - Date.now());
        scheduleQueueDrain(workspaceId, waitMs);
      }
    }
  }

  function enqueueChatJob(workspaceId, job) {
    const st = getWsQueue(workspaceId);
    const existing = st.queue.find((q) => q.groupKey === job.groupKey);
    if (existing) {
      existing.texts.push(...job.texts);
      if (job.pushName) existing.pushName = job.pushName;
      if (job.channelId) existing.channelId = job.channelId;
    } else {
      st.queue.push(job);
    }
    drainWorkspaceQueue(workspaceId);
  }

  function scheduleAutoReply({
    workspaceId,
    channelId,
    cleanPhone,
    pushName = '',
    text = '',
    mediaType = '',
    isTranscribedAudio = false,
  }) {
    const cfg = getConfig(workspaceId);
    if (!cfg.enabled) return { scheduled: false, reason: 'disabled' };

    const trimmed = String(text || '').trim();
    // Require either readable text or audio voice note
    if (!trimmed && mediaType !== 'audio') return { scheduled: false, reason: 'empty_non_text' };

    // Unified canonical key (8-digit tail) prevents duplicate buffers on BR 8/9-digit variants
    const gk = canonicalGroupKey(cleanPhone);
    const key = `${workspaceId}:${gk || cleanPhone}`;
    if (matchesKeywordList(trimmed, cfg.handoverKeywords)) {
      pauseContact(workspaceId, cleanPhone, 24);
      return { scheduled: false, reason: 'handover_requested' };
    }
    if (isContactPaused(workspaceId, cleanPhone)) {
      return { scheduled: false, reason: 'handover_paused' };
    }

    const { botReplies24h, hasRecentDispatch72h } = buildRecentTranscript(workspaceId, cleanPhone);
    if (cfg.scope === 'recent_leads' && !hasRecentDispatch72h) {
      return { scheduled: false, reason: 'outside_scope' };
    }
    if (botReplies24h >= cfg.maxRepliesPerContact24h) {
      return { scheduled: false, reason: 'max_replies_reached' };
    }

    const quotaCheck = checkWorkspaceCanDispatch(workspaceId);
    if (!quotaCheck.allowed) {
      return { scheduled: false, reason: 'no_quota' };
    }

    const incomingPiece = trimmed
      ? (isTranscribedAudio ? `[Cliente enviou áudio de voz]: ${trimmed}` : trimmed)
      : '[Cliente enviou um áudio sem fala audível — avise em 1 frase curta e natural que o áudio saiu baixinho ou cortou e peça para mandar de novo ou escrever rapidinho]';

    // If this contact is already waiting in the serialized queue, merge the new bubble directly into their queued slot
    const st = getWsQueue(workspaceId);
    const alreadyQueued = st.queue.find((q) => q.groupKey === gk);
    if (alreadyQueued) {
      alreadyQueued.texts.push(incomingPiece);
      if (pushName) alreadyQueued.pushName = pushName;
      if (channelId) alreadyQueued.channelId = channelId;
      return { scheduled: true, queued: true, position: st.queue.indexOf(alreadyQueued) + 1 };
    }

    const existing = pendingBuffers.get(key);
    if (existing) {
      existing.texts.push(incomingPiece);
      if (pushName) existing.pushName = pushName;
      if (channelId) existing.channelId = channelId;
      clearTimeout(existing.timer);
    } else {
      pendingBuffers.set(key, {
        texts: [incomingPiece],
        pushName,
        channelId,
        timer: null,
      });
    }

    const entry = pendingBuffers.get(key);
    const delaySec = cfg.delayMinSec + Math.floor(Math.random() * (cfg.delayMaxSec - cfg.delayMinSec + 1));
    entry.timer = setTimeout(() => {
      pendingBuffers.delete(key);
      enqueueChatJob(workspaceId, {
        cleanPhone,
        groupKey: gk,
        texts: entry.texts,
        pushName: entry.pushName,
        channelId: entry.channelId,
        enqueuedAt: Date.now(),
      });
    }, delaySec * 1000);
    if (typeof entry.timer.unref === 'function') entry.timer.unref();

    return { scheduled: true, delaySec };
  }

  function countStats24h(workspaceId) {
    const logs = store.recentSendLogs(workspaceId, 250);
    const cutoff = Date.now() - 24 * 3600_000;
    let sent24h = 0;
    for (const l of logs) {
      if (l.mode === 'chatbot' && l.ok && Date.parse(l.at || '') >= cutoff) sent24h += 1;
    }
    return { sent24h, queue: getQueueState(workspaceId) };
  }

  function listConversations(workspaceId, { limit = 40 } = {}) {
    const maxThreads = Math.max(5, Math.min(80, Number(limit) || 40));
    const incoming = store.listIncomingReplies(workspaceId, 120);
    const outgoing = store.recentSendLogs(workspaceId, 300).filter((s) => s.ok);
    const pausedMap = readPausedMap(workspaceId);
    const cutoff24h = Date.now() - 24 * 3600_000;

    // Group by canonical 8-digit tail (or full digits if shorter) to unify BR 9th-digit / DDI variants
    const groupKeyOf = (rawPhone) => {
      const d = String(rawPhone || '').replace(/\D/g, '');
      if (!d) return '';
      return d.length >= 10 ? d.slice(-8) : d;
    };

    const threadMap = new Map();
    const ensureThread = (rawPhone, name = '', channelId = '') => {
      const digits = String(rawPhone || '').replace(/\D/g, '');
      const gk = groupKeyOf(digits);
      if (!gk) return null;
      let t = threadMap.get(gk);
      if (!t) {
        t = {
          key: gk,
          phone: digits,
          name: String(name || '').trim(),
          channelId: String(channelId || '').trim(),
          hasConversation: false,
          botReplies24h: 0,
          messages: [],
        };
        threadMap.set(gk, t);
      } else {
        if (digits.length > t.phone.length) t.phone = digits;
        if (!t.name && name) t.name = String(name).trim();
        if (!t.channelId && channelId) t.channelId = String(channelId).trim();
      }
      return t;
    };

    for (const r of incoming) {
      const t = ensureThread(r.phone, r.pushName, r.channelId);
      if (!t) continue;
      t.hasConversation = true;
      t.messages.push({
        id: `in:${r.id}`,
        dir: 'in',
        at: r.createdAt || '',
        text: String(r.text || '').trim() || (r.mediaType ? `[${r.mediaType}]` : ''),
        mediaType: r.mediaType || '',
        mediaUrl: r.mediaFile ? `/v1/chatbot/media/${encodeURIComponent(r.mediaFile)}` : '',
        actionTaken: r.actionTaken || '',
      });
    }

    for (const s of outgoing) {
      const gk = groupKeyOf(s.phone);
      const isChatMsg = s.mode === 'chatbot' || s.mode === 'chatbot_manual';
      if (!isChatMsg && !threadMap.has(gk)) continue;
      const t = ensureThread(s.phone, s.name, s.channelId);
      if (!t) continue;
      if (isChatMsg) t.hasConversation = true;
      if (s.mode === 'chatbot' && Date.parse(s.at || '') >= cutoff24h) {
        t.botReplies24h += 1;
      }
      const dir = s.mode === 'chatbot' ? 'bot' : s.mode === 'chatbot_manual' ? 'manual' : 'campaign';
      const mk = String(s.mediaKind || '').toLowerCase();
      const normalizedMediaType = mk.includes('sticker')
        ? 'sticker'
        : mk.includes('image')
          ? 'image'
          : mk.includes('audio')
            ? 'audio'
            : mk.includes('video')
              ? 'video'
              : mk.includes('document')
                ? 'document'
                : '';
      t.messages.push({
        id: `out:${s.id}`,
        dir,
        at: s.at || '',
        text: String(s.message || '').trim(),
        mode: s.mode || '',
        mediaType: normalizedMediaType,
        mediaUrl: s.mediaFile ? `/v1/chatbot/media/${encodeURIComponent(s.mediaFile)}` : '',
      });
    }

    // Active buffered + serialized queue positions
    const qState = getQueueState(workspaceId);
    const pendingKeys = new Set(qState.queueKeys);
    if (qState.activeKey) pendingKeys.add(qState.activeKey);

    const threads = [];
    for (const t of threadMap.values()) {
      if (!t.hasConversation || !t.messages.length) continue;
      t.messages.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
      if (t.messages.length > 45) t.messages = t.messages.slice(-45);
      const last = t.messages[t.messages.length - 1];
      const pauseUntilMs = getPauseExpiry(workspaceId, t.phone);
      const rawLastText = String(last.text || '').trim();
      const friendlyPreview = last.mediaType === 'image' && (!rawLastText || rawLastText === '[image]')
        ? '📷 Foto'
        : last.mediaType === 'sticker' && (!rawLastText || rawLastText === '[sticker]')
          ? '💟 Figurinha'
          : last.mediaType === 'audio' && (!rawLastText || rawLastText === '[audio]')
            ? '🎤 Mensagem de voz'
            : last.mediaType === 'video' && (!rawLastText || rawLastText === '[video]')
              ? '🎥 Vídeo'
              : last.mediaType === 'document' && (!rawLastText || rawLastText === '[document]')
                ? '📄 Documento'
                : (rawLastText || '💬 Mensagem').slice(0, 120);
      const isAnsweringNow = qState.running && qState.activeKey === t.key;
      const qIdx = qState.queueKeys.indexOf(t.key);
      const queuePos = isAnsweringNow ? 0 : (qIdx >= 0 ? qIdx + 1 : -1);
      const etaSec = queuePos === 0
        ? 0
        : (queuePos > 0 ? Math.max(10, qState.nextInSec + (queuePos - 1) * qState.avgSec) : -1);
      threads.push({
        phone: t.phone,
        name: t.name || 'Lead',
        channelId: t.channelId,
        avatarUrl: `/v1/chatbot/avatar/${encodeURIComponent(t.phone)}${t.channelId ? `?ch=${encodeURIComponent(t.channelId)}` : ''}`,
        paused: pauseUntilMs > Date.now(),
        pausedUntil: pauseUntilMs > Date.now() ? new Date(pauseUntilMs).toISOString() : '',
        pending: pendingKeys.has(t.key),
        queuePos,
        etaSec,
        botReplies24h: t.botReplies24h,
        totalMessages: t.messages.length,
        lastAt: last.at,
        lastPreview: friendlyPreview,
        lastDirection: last.dir,
        messages: t.messages,
      });
    }

    threads.sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0));
    const sliced = threads.slice(0, maxThreads);
    const stats24 = countStats24h(workspaceId);
    return {
      threads: sliced,
      stats: {
        totalThreads: threads.length,
        activePending: pendingKeys.size,
        pausedCount: Object.keys(pausedMap).length,
        sent24h: stats24.sent24h,
        queue: qState,
      },
    };
  }

  return {
    getConfig,
    saveConfig,
    buildRecentTranscript,
    synthesizeReply,
    scheduleAutoReply,
    countStats24h,
    getQueueState,
    listConversations,
    pauseContact,
    resumeContact,
    isContactPaused,
  };
}
