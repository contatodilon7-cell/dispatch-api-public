// Canal WhatsApp proprio via Baileys 7 (QR + resolucao LID/JID + Midia/PTT + Validacao + Escuta de Respostas + Handover Coolify + Blindagem Anti-Queda v3.4.1)
import makeWASocket, {
  Browsers,
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  jidNormalizedUser,
  downloadMediaMessage,
} from '@whiskeysockets/baileys';
import crypto from 'crypto';
import qrcode from 'qrcode';
import fs from 'fs';
import path from 'path';
import pino from 'pino';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';
import { mutateMediaForUniqueHash } from './voice-engine.js';

const logger = pino({ level: 'silent' });

// Cache global de versao WA Web (6h) com timeout curto para nunca travar reconexoes
const WA_VERSION_TTL_MS = 6 * 3600_000;
let cachedWaVersion = { version: null, fetchedAt: 0 };

async function resolveWaVersionCached() {
  const now = Date.now();
  if (cachedWaVersion.version && now - cachedWaVersion.fetchedAt < WA_VERSION_TTL_MS) {
    return cachedWaVersion.version;
  }
  try {
    const res = await Promise.race([
      fetchLatestBaileysVersion(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('wa_version_timeout')), 6000)),
    ]);
    if (res?.version && Array.isArray(res.version)) {
      cachedWaVersion = { version: res.version, fetchedAt: now };
      return res.version;
    }
  } catch (err) {
    console.warn('[wa-version] usando fallback:', err?.message || err);
  }
  return cachedWaVersion.version || undefined;
}

function buildProxyAgent(proxyUrl) {
  const clean = String(proxyUrl || '').trim();
  if (!clean) return undefined;
  try {
    if (/^socks/i.test(clean)) return new SocksProxyAgent(clean);
    if (/^https?:/i.test(clean)) return new HttpsProxyAgent(clean);
  } catch (err) {
    console.error('[wa-proxy] proxyUrl inválido:', err?.message || err);
  }
  return undefined;
}

function unwrapMessage(messageObj) {
  let cur = messageObj;
  for (let i = 0; i < 4 && cur && typeof cur === 'object'; i++) {
    if (cur.ephemeralMessage?.message) cur = cur.ephemeralMessage.message;
    else if (cur.viewOnceMessage?.message) cur = cur.viewOnceMessage.message;
    else if (cur.viewOnceMessageV2?.message) cur = cur.viewOnceMessageV2.message;
    else if (cur.documentWithCaptionMessage?.message) cur = cur.documentWithCaptionMessage.message;
    else break;
  }
  return cur && typeof cur === 'object' ? cur : {};
}

function detectIncomingMediaType(messageObj) {
  const m = unwrapMessage(messageObj);
  if (m.imageMessage) return 'image';
  if (m.stickerMessage) return 'sticker';
  if (m.documentMessage) return 'document';
  if (m.audioMessage) return 'audio';
  if (m.videoMessage) return 'video';
  return '';
}

function extractMessageText(messageObj) {
  const m = unwrapMessage(messageObj);
  if (typeof m.conversation === 'string') return m.conversation;
  if (m.extendedTextMessage?.text) return String(m.extendedTextMessage.text);
  if (m.imageMessage?.caption) return String(m.imageMessage.caption);
  if (m.videoMessage?.caption) return String(m.videoMessage.caption);
  if (m.documentMessage?.caption) return String(m.documentMessage.caption);
  if (m.buttonsResponseMessage?.selectedDisplayText) return String(m.buttonsResponseMessage.selectedDisplayText);
  if (m.listResponseMessage?.title) return String(m.listResponseMessage.title);
  return '';
}

function extractSenderDigits(msg) {
  const key = msg?.key || {};
  const candidates = [key.remoteJidAlt, key.participantAlt, key.remoteJid, key.participant];
  for (const c of candidates) {
    const s = String(c || '');
    if (!s || s.endsWith('@g.us') || s === 'status@broadcast') continue;
    if (s.endsWith('@s.whatsapp.net') || s.endsWith('@c.us')) {
      const digits = s.split(':')[0].split('@')[0].replace(/\D/g, '');
      if (digits.length >= 8) return digits;
    }
  }
  const raw = String(key.remoteJid || '').split(':')[0].split('@')[0].replace(/\D/g, '');
  return raw.length >= 8 ? raw : '';
}

export function createWhatsAppChannel({ authDir, ownerFile: customOwnerFile, proxyUrl = '', channelTag = '', onIncomingMessage, onConnectionChange } = {}) {
  if (!fs.existsSync(authDir)) fs.mkdirSync(authDir, { recursive: true });

  const instanceId = crypto.randomUUID();
  const tag = String(channelTag || path.basename(authDir) || 'wa').slice(0, 32);
  const ownerFile = customOwnerFile || path.join(path.dirname(authDir), 'wa-owner.json');
  const historyMetaFile = path.join(authDir, 'chip-history-meta.json');
  const probeCacheFile = path.join(authDir, 'chip-probe.json');

  function readJsonSafe(filePath) {
    try {
      if (!fs.existsSync(filePath)) return null;
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
      return null;
    }
  }

  function writeJsonSafe(filePath, obj) {
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(obj), 'utf8');
    } catch {}
  }

  const state = {
    sock: null,
    status: 'idle',
    qrDataUrl: null,
    lastError: '',
    me: null,
    starting: null,
    reconnectTimer: null,
    disconnectAlertTimer: null,
    retryCount: 0,
    badSessionCount: 0,
    conflictCount: 0,
    lastDisconnectCode: null,
    lastConnectedAt: 0,
    authState: null,
    isOnlinePresence: false,
    yielded: false,
    stopped: false,
    claimedOnce: false,
  };

  // Fila serializada para creds.update: evita gravacoes concorrentes que corrompem creds.json
  let credsSaveChain = Promise.resolve();
  let credsSavePending = false;
  function enqueueSaveCreds(saveCredsFn) {
    credsSavePending = true;
    credsSaveChain = credsSaveChain.then(async () => {
      if (!credsSavePending) return;
      credsSavePending = false;
      if (state.stopped || state.yielded || !isOwner()) return;
      try {
        await saveCredsFn();
      } catch (err) {
        console.error(`[wa:${tag}] saveCreds falhou:`, err?.message || err);
      }
    });
    return credsSaveChain;
  }

  function clearDisconnectAlertTimer() {
    if (state.disconnectAlertTimer) {
      clearTimeout(state.disconnectAlertTimer);
      state.disconnectAlertTimer = null;
    }
  }

  function readOwner() {
    try {
      if (!fs.existsSync(ownerFile)) return null;
      return JSON.parse(fs.readFileSync(ownerFile, 'utf8'));
    } catch {
      return null;
    }
  }

  function isOwner() {
    const cur = readOwner();
    return !cur || !cur.ownerId || cur.ownerId === instanceId;
  }

  function claimOwnership() {
    const prev = readOwner();
    const hadOtherOwner = Boolean(prev && prev.ownerId && prev.ownerId !== instanceId);
    try {
      fs.writeFileSync(
        ownerFile,
        JSON.stringify({ ownerId: instanceId, pid: process.pid, at: Date.now() }),
        'utf8'
      );
    } catch {}
    return hadOtherOwner;
  }

  function clearAuthFiles() {
    try {
      if (!fs.existsSync(authDir)) return;
      for (const f of fs.readdirSync(authDir)) {
        fs.rmSync(path.join(authDir, f), { force: true, recursive: true });
      }
    } catch {}
  }

  function clearReconnectTimer() {
    if (state.reconnectTimer) {
      clearTimeout(state.reconnectTimer);
      state.reconnectTimer = null;
    }
  }

  function closeSocketQuietly() {
    const sock = state.sock;
    state.sock = null;
    state.me = null;
    if (sock) {
      try {
        sock.ev.removeAllListeners();
      } catch {}
      try {
        sock.end(new Error('handover'));
      } catch {}
    }
  }

  // Durante rolling update do Coolify, quando o novo container assumir wa-owner.json,
  // o container antigo encerra o socket na hora (sem logout) para evitar 440 conflict.
  const ownerWatcher = setInterval(() => {
    if (state.stopped || state.yielded || !state.claimedOnce) return;
    if (!isOwner()) {
      state.yielded = true;
      clearReconnectTimer();
      clearDisconnectAlertTimer();
      closeSocketQuietly();
      state.status = 'handover';
      state.lastError = 'Sessao transferida para novo container';
      console.log(`[wa:${tag}] handover para novo container`);
    }
  }, 1000);
  if (typeof ownerWatcher.unref === 'function') ownerWatcher.unref();

  function scheduleReconnect(delayMs) {
    if (state.stopped || state.yielded) return;
    clearReconnectTimer();
    const wait = Math.max(400, Math.round(Number(delayMs) || 2500));
    state.reconnectTimer = setTimeout(() => {
      state.reconnectTimer = null;
      if (state.stopped || state.yielded || !isOwner()) return;
      state.starting = null;
      start().catch(() => {});
    }, wait);
  }

  async function start() {
    if (state.stopped || state.yielded) return;
    if (state.starting) return state.starting;
    clearReconnectTimer();

    state.starting = (async () => {
      try {
        if (!state.claimedOnce) {
          const hadOther = claimOwnership();
          state.claimedOnce = true;
          if (hadOther) {
            state.status = 'starting';
            state.lastError = '';
            // aguarda o container antigo detectar wa-owner.json e fechar o socket antes de conectar
            await new Promise((r) => setTimeout(r, 2600));
            if (state.stopped || state.yielded || !isOwner()) {
              state.starting = null;
              return;
            }
          }
        }

        // Garante que nenhum socket anterior ficou pendurado antes de abrir um novo
        if (state.sock) closeSocketQuietly();

        const { state: authState, saveCreds } = await useMultiFileAuthState(authDir);
        state.authState = authState;
        const version = await resolveWaVersionCached();
        if (state.stopped || state.yielded || !isOwner()) {
          state.starting = null;
          return;
        }

        const proxyAgent = buildProxyAgent(proxyUrl);
        const sockOpts = {
          auth: authState,
          browser: Browsers.ubuntu('Chrome'),
          logger,
          keepAliveIntervalMs: 25_000,
          connectTimeoutMs: 60_000,
          defaultQueryTimeoutMs: 60_000,
          retryRequestDelayMs: 500,
          syncFullHistory: false,
          shouldSyncHistoryMessage: () => false,
          markOnlineOnConnect: false,
          generateHighQualityLinkPreview: false,
        };
        if (version) sockOpts.version = version;
        if (proxyAgent) {
          sockOpts.agent = proxyAgent;
          sockOpts.fetchAgent = proxyAgent;
        }
        const sock = makeWASocket(sockOpts);
        state.sock = sock;
        state.starting = null;

        sock.ev.on('creds.update', () => {
          if (state.sock !== sock || state.stopped || state.yielded || !isOwner()) return;
          enqueueSaveCreds(saveCreds);
        });

        // Captura leve de metadados do historico (contagem de chats e data mais antiga, zero texto salvo)
        sock.ev.on('messaging-history.set', ({ chats = [], contacts = [], messages = [] } = {}) => {
          try {
            if (state.sock !== sock || state.stopped || state.yielded) return;
            const prev = readJsonSafe(historyMetaFile) || { chatsCount: 0, contactsCount: 0, oldestTimestampSec: 0 };
            let privChats = 0;
            let oldestSec = Number(prev.oldestTimestampSec || 0);
            const minValidSec = 1262304000; // 2010-01-01
            for (const c of chats) {
              const id = String(c?.id || '');
              if (id && !id.endsWith('@g.us') && id !== 'status@broadcast') privChats += 1;
              const ts = Number(c?.conversationTimestamp?.low || c?.conversationTimestamp || 0);
              if (ts > minValidSec && (!oldestSec || ts < oldestSec)) oldestSec = ts;
            }
            for (const m of messages) {
              const ts = Number(m?.messageTimestamp?.low || m?.messageTimestamp || 0);
              if (ts > minValidSec && (!oldestSec || ts < oldestSec)) oldestSec = ts;
            }
            writeJsonSafe(historyMetaFile, {
              chatsCount: Math.max(Number(prev.chatsCount || 0), privChats),
              contactsCount: Math.max(Number(prev.contactsCount || 0), Array.isArray(contacts) ? contacts.length : 0),
              oldestTimestampSec: oldestSec,
              updatedAt: new Date().toISOString(),
            });
          } catch {}
        });

        // Escuta de respostas recebidas (Auto-Stop de cadencia + Auto Opt-Out)
        sock.ev.on('messages.upsert', async (upsert) => {
          if (state.sock !== sock || state.stopped || state.yielded) return;
          if (!onIncomingMessage) return;
          if (upsert?.type && upsert.type !== 'notify') return;
          const msgs = Array.isArray(upsert?.messages) ? upsert.messages : [];
          for (const msg of msgs) {
            try {
              if (!msg || !msg.key || msg.key.fromMe) continue;
              const rjid = String(msg.key.remoteJid || '');
              if (!rjid || rjid.endsWith('@g.us') || rjid === 'status@broadcast') continue;
              const phone = extractSenderDigits(msg);
              if (!phone) continue;
              if (rjid) {
                phoneToJidMap.set(phone, rjid);
                if (msg.key.remoteJidAlt && String(msg.key.remoteJidAlt).includes('@')) {
                  phoneToJidMap.set(`${phone}:alt`, String(msg.key.remoteJidAlt));
                }
                if (phoneToJidMap.size > 1000) {
                  const fk = phoneToJidMap.keys().next().value;
                  if (fk) phoneToJidMap.delete(fk);
                }
              }
              const text = extractMessageText(msg.message).trim();
              const mediaType = detectIncomingMediaType(msg.message);
              const unwrapped = unwrapMessage(msg.message);
              const audMsg = mediaType === 'audio' ? unwrapped.audioMessage : null;
              const imgMsg = mediaType === 'image' ? unwrapped.imageMessage : null;
              const stkMsg = mediaType === 'sticker' ? unwrapped.stickerMessage : null;
              const audioSeconds = Number(audMsg?.seconds || 0);
              const audioFileLength = Number(audMsg?.fileLength?.low ?? audMsg?.fileLength ?? 0);
              const audioMimetype = String(audMsg?.mimetype || 'audio/ogg').split(';')[0].trim();
              const imgNode = imgMsg || stkMsg;
              const imgFileLength = Number(imgNode?.fileLength?.low ?? imgNode?.fileLength ?? 0);
              const mediaMimetype = String(imgNode?.mimetype || (stkMsg ? 'image/webp' : 'image/jpeg')).split(';')[0].trim();
              const rawThumb = imgMsg?.jpegThumbnail;
              const thumbBuffer = Buffer.isBuffer(rawThumb)
                ? rawThumb
                : rawThumb instanceof Uint8Array
                  ? Buffer.from(rawThumb)
                  : null;
              const makeDownloader = (timeoutMs) => async () => {
                const dlOpts = proxyAgent ? { options: { agent: proxyAgent } } : {};
                try {
                  const buf = await Promise.race([
                    downloadMediaMessage(msg, 'buffer', dlOpts, {
                      logger,
                      reuploadRequest: sock.updateMediaMessage,
                    }),
                    new Promise((_, rej) => setTimeout(() => rej(new Error('wa_media_download_timeout')), timeoutMs)),
                  ]);
                  if (Buffer.isBuffer(buf) && buf.length >= 120) return buf;
                } catch {}
                return thumbBuffer && thumbBuffer.length >= 120 ? thumbBuffer : null;
              };
              const downloadAudio = audMsg && audioSeconds <= 150 && (!audioFileLength || audioFileLength <= 4 * 1024 * 1024)
                ? makeDownloader(15000)
                : null;
              const downloadMedia = imgNode && (!imgFileLength || imgFileLength <= 5 * 1024 * 1024)
                ? makeDownloader(15000)
                : (thumbBuffer && thumbBuffer.length >= 120 ? async () => thumbBuffer : null);
              const tsRaw = Number(msg.messageTimestamp?.low ?? msg.messageTimestamp ?? 0);
              const at = Number.isFinite(tsRaw) && tsRaw > 1000000000
                ? new Date(tsRaw * 1000).toISOString()
                : new Date().toISOString();
              Promise.resolve(
                onIncomingMessage({
                  phone,
                  jid: rjid,
                  text,
                  mediaType,
                  mediaMimetype,
                  downloadMedia,
                  audioSeconds,
                  audioMimetype,
                  downloadAudio,
                  pushName: String(msg.pushName || '').trim(),
                  messageId: String(msg.key.id || ''),
                  at,
                })
              ).catch(() => {});
            } catch {}
          }
        });

        sock.ev.on('connection.update', async (update) => {
          if (state.sock !== sock || state.stopped || state.yielded) return;
          const { connection, lastDisconnect, qr } = update;

          if (qr) {
            clearDisconnectAlertTimer();
            state.status = 'qr';
            state.lastError = '';
            state.conflictCount = 0;
            state.retryCount = 0;
            state.badSessionCount = 0;
            state.qrDataUrl = await qrcode.toDataURL(qr);
          }

          if (connection === 'open') {
            clearDisconnectAlertTimer();
            const prevStatus = state.status;
            state.status = 'ready';
            state.qrDataUrl = null;
            state.lastError = '';
            state.conflictCount = 0;
            state.retryCount = 0;
            state.badSessionCount = 0;
            state.lastDisconnectCode = null;
            state.lastConnectedAt = Date.now();
            state.starting = null;
            state.me = sock.user || null;
            if (state.authState?.creds?.me && !state.authState.creds.me.name) {
              state.authState.creds.me.name = sock.user?.name || sock.user?.verifiedName || 'Atendimento';
            }
            console.log(`[wa:${tag}] conectado (${state.me?.id || 'ok'})`);
            if (onConnectionChange && prevStatus !== 'ready') {
              try { onConnectionChange({ status: 'ready', prevStatus, me: state.me }); } catch {}
            }
          }

          if (connection === 'connecting') {
            if (state.status !== 'ready' && state.status !== 'reconnecting') {
              state.status = 'connecting';
            }
          }

          if (connection === 'close') {
            try { sock.ev.removeAllListeners(); } catch {}
            state.sock = null;
            state.me = null;
            state.starting = null;

            if (state.stopped || state.yielded || !isOwner()) {
              return;
            }

            const prevStatus = state.status;
            const code = lastDisconnect?.error?.output?.statusCode ?? lastDisconnect?.error?.statusCode ?? null;
            const rawMsg = String(lastDisconnect?.error?.message || 'conexao fechada');
            state.lastDisconnectCode = code;

            const loggedOut =
              code === DisconnectReason.loggedOut ||
              code === DisconnectReason.forbidden ||
              code === DisconnectReason.multideviceMismatch ||
              code === 401 ||
              code === 403 ||
              code === 411;
            const isRestartRequired = code === DisconnectReason.restartRequired || code === 515;
            const isConflict =
              code === DisconnectReason.connectionReplaced ||
              code === 440 ||
              /conflict|replaced/i.test(rawMsg);
            const isBadSession = code === DisconnectReason.badSession || code === 500;

            console.log(`[wa:${tag}] desconectado code=${code ?? 'none'} prev=${prevStatus} msg=${rawMsg}`);

            if (loggedOut) {
              clearDisconnectAlertTimer();
              state.status = 'starting';
              state.qrDataUrl = null;
              state.conflictCount = 0;
              state.retryCount = 0;
              state.badSessionCount = 0;
              state.lastError = 'Sessão desconectada no celular. Gerando novo QR...';
              clearAuthFiles();
              scheduleReconnect(1500);
              if (onConnectionChange) {
                try {
                  onConnectionChange({
                    status: 'logged_out',
                    prevStatus,
                    loggedOut: true,
                    code,
                    reason: state.lastError,
                  });
                } catch {}
              }
              return;
            }

            if (isRestartRequired) {
              // Codigo 515 e normal apos escanear QR ou troca de servidor do WhatsApp: reconecta limpo sem alarme
              state.status = 'reconnecting';
              state.lastError = '';
              state.conflictCount = 0;
              scheduleReconnect(800);
              return;
            }

            if (isConflict) {
              state.conflictCount += 1;
              const jitter = Math.floor(Math.random() * 2000);
              const backoffMs = Math.min(60_000, 12_000 + state.conflictCount * 10_000) + jitter;
              state.status = state.conflictCount >= 2 ? 'error' : 'reconnecting';
              state.lastError = `Conflito de sessão (reconectando em ${Math.round(backoffMs / 1000)}s)`;
              scheduleReconnect(backoffMs);
            } else if (isBadSession) {
              state.badSessionCount += 1;
              if (state.badSessionCount >= 3) {
                clearDisconnectAlertTimer();
                state.status = 'starting';
                state.qrDataUrl = null;
                state.badSessionCount = 0;
                state.retryCount = 0;
                state.lastError = 'Sessão corrompida (500). Gerando novo QR...';
                clearAuthFiles();
                scheduleReconnect(2000);
                if (onConnectionChange) {
                  try {
                    onConnectionChange({
                      status: 'logged_out',
                      prevStatus,
                      loggedOut: true,
                      code,
                      reason: state.lastError,
                    });
                  } catch {}
                }
                return;
              }
              state.status = 'reconnecting';
              state.lastError = `Reiniciando sessão (${state.badSessionCount}/3)...`;
              scheduleReconnect(3000 * state.badSessionCount);
            } else {
              // Queda transitoria (408 timeout, 428 stream close, 503, rede): backoff exponencial com jitter
              state.retryCount += 1;
              const jitter = Math.floor(Math.random() * 1200);
              const backoffMs = Math.min(45_000, Math.round(2000 * Math.pow(1.7, Math.min(state.retryCount - 1, 6)))) + jitter;
              state.status = state.retryCount <= 2 ? 'reconnecting' : 'error';
              state.lastError =
                state.retryCount <= 2
                  ? `Reconectando automaticamente (${Math.round(backoffMs / 1000)}s)...`
                  : `${rawMsg} (tentativa ${state.retryCount}, próxima em ${Math.round(backoffMs / 1000)}s)`;
              scheduleReconnect(backoffMs);
            }

            // Debounce de 15s no alerta de queda: evita alarme falso se o WhatsApp voltar sozinho em segundos
            if (onConnectionChange && prevStatus === 'ready' && !state.disconnectAlertTimer) {
              state.disconnectAlertTimer = setTimeout(() => {
                state.disconnectAlertTimer = null;
                if (state.stopped || state.yielded || state.status === 'ready') return;
                try {
                  onConnectionChange({
                    status: 'disconnected',
                    prevStatus,
                    loggedOut: false,
                    code,
                    reason: state.lastError || rawMsg,
                  });
                } catch {}
              }, 15_000);
              if (typeof state.disconnectAlertTimer.unref === 'function') state.disconnectAlertTimer.unref();
            }
          }
        });
      } catch (err) {
        state.retryCount += 1;
        const backoffMs = Math.min(45_000, 3000 * Math.min(state.retryCount, 10));
        state.status = state.retryCount <= 2 ? 'reconnecting' : 'error';
        state.lastError = err.message || String(err);
        state.starting = null;
        console.error(`[wa:${tag}] erro ao iniciar:`, state.lastError);
        if (!state.stopped && !state.yielded) {
          scheduleReconnect(backoffMs);
        }
      }
    })();

    return state.starting;
  }

  async function ensureStarted() {
    if (state.stopped || state.yielded) return;
    if (state.sock || state.reconnectTimer || state.starting) return;
    await start();
  }

  function getStatus() {
    return {
      status: state.status,
      ready: state.status === 'ready',
      reconnecting: state.status === 'reconnecting',
      hasQr: Boolean(state.qrDataUrl),
      qrDataUrl: state.qrDataUrl,
      me: state.me,
      lastError: state.lastError,
      retryCount: state.retryCount,
      lastDisconnectCode: state.lastDisconnectCode,
      chipProbe: readJsonSafe(probeCacheFile),
    };
  }

  async function inspectChipSignals() {
    await ensureStarted();
    if (state.status !== 'ready' || !state.sock) {
      throw new Error('Conecte o chip pelo QR Code primeiro para analisar.');
    }
    const sock = state.sock;
    const rawMeId = String(state.me?.id || sock.user?.id || '');
    const meJid = rawMeId ? jidNormalizedUser(rawMeId) : '';
    const withTimeout = (promise, ms, fallback = null) =>
      Promise.race([
        promise.catch(() => fallback),
        new Promise((resolve) => setTimeout(() => resolve(fallback), ms)),
      ]);

    const [groupsMap, avatarUrl, statusRes, bizProfile] = await Promise.all([
      withTimeout(sock.groupFetchAllParticipating(), 8000, null),
      meJid ? withTimeout(sock.profilePictureUrl(meJid, 'preview'), 4500, '') : Promise.resolve(''),
      meJid ? withTimeout(sock.fetchStatus(meJid), 4500, null) : Promise.resolve(null),
      meJid && typeof sock.getBusinessProfile === 'function'
        ? withTimeout(sock.getBusinessProfile(meJid), 4500, null)
        : Promise.resolve(null),
    ]);

    let groupsCount = 0;
    let oldestGroupTimestampSec = 0;
    const minValidSec = 1262304000;
    if (groupsMap && typeof groupsMap === 'object') {
      const list = Object.values(groupsMap);
      groupsCount = list.length;
      for (const g of list) {
        const cr = Number(g?.creation || g?.subjectTime || 0);
        if (cr > minValidSec && (!oldestGroupTimestampSec || cr < oldestGroupTimestampSec)) {
          oldestGroupTimestampSec = cr;
        }
      }
    }

    const bioObj = Array.isArray(statusRes) ? statusRes[0] : statusRes;
    const bioText = String(bioObj?.status?.status ?? bioObj?.status ?? '').trim();
    const histMeta = readJsonSafe(historyMetaFile) || {};
    const probe = {
      analyzedAt: new Date().toISOString(),
      meJid,
      pushName: String(state.me?.name || sock.user?.name || '').trim(),
      hasAvatar: Boolean(avatarUrl),
      hasBio: Boolean(bioText),
      isBusiness: Boolean(bizProfile && (bizProfile.wid || bizProfile.description || bizProfile.category || bizProfile.address)),
      hasBusinessDetails: Boolean(bizProfile && (bizProfile.description || bizProfile.category || bizProfile.website?.length)),
      groupsCount,
      oldestGroupTimestampSec,
      chatsCount: Number(histMeta.chatsCount || 0),
      contactsCount: Number(histMeta.contactsCount || 0),
      oldestHistoryTimestampSec: Number(histMeta.oldestTimestampSec || 0),
      platform: String(state.authState?.creds?.platform || '').trim(),
    };
    writeJsonSafe(probeCacheFile, probe);
    return probe;
  }

  async function resolveJid(phoneDigits) {
    const sock = state.sock;
    const digits = String(phoneDigits || '').replace(/\D/g, '');
    if (!digits) throw new Error('telefone vazio');

    const remembered = phoneToJidMap.get(digits) || phoneToJidMap.get(`${digits}:alt`);
    if (remembered && remembered.endsWith('@lid')) {
      return remembered;
    }

    try {
      const lookup = [digits];
      if (digits.startsWith('55') && digits.length === 13 && digits[4] === '9') {
        lookup.push(`${digits.slice(0, 4)}${digits.slice(5)}`);
      } else if (digits.startsWith('55') && digits.length === 12) {
        lookup.push(`${digits.slice(0, 4)}9${digits.slice(4)}`);
      }
      const checked = await sock.onWhatsApp(...lookup);
      const hit = Array.isArray(checked) ? checked.find((c) => c?.exists && c?.jid) : null;
      if (hit?.jid) return hit.jid;
    } catch {}

    if (remembered && remembered.includes('@')) return remembered;
    return `${digits}@s.whatsapp.net`;
  }

  async function checkNumbersOnWhatsApp(phoneList = []) {
    await ensureStarted();
    if (state.status !== 'ready' || !state.sock) {
      throw new Error('WhatsApp não conectado para validar números.');
    }
    const cleaned = [...new Set(phoneList.map((p) => String(p || '').replace(/\D/g, '')).filter((d) => d.length >= 8))];
    const results = [];
    const chunkSize = 20;
    const buildVariants = (d) => {
      const out = [d];
      if (d.startsWith('55') && d.length === 13 && d[4] === '9') {
        out.push(`${d.slice(0, 4)}${d.slice(5)}`);
      } else if (d.startsWith('55') && d.length === 12) {
        out.push(`${d.slice(0, 4)}9${d.slice(4)}`);
      }
      return out;
    };
    const sameBrRegion = (a, b) => {
      if (a === b) return true;
      if (a.startsWith('55') && b.startsWith('55') && a.length >= 12 && b.length >= 12) {
        return a.slice(0, 4) === b.slice(0, 4) && a.slice(-8) === b.slice(-8);
      }
      return false;
    };
    for (let i = 0; i < cleaned.length; i += chunkSize) {
      if (i > 0) {
        await new Promise((r) => setTimeout(r, 400 + Math.floor(Math.random() * 350)));
      }
      const batch = cleaned.slice(i, i + chunkSize);
      const querySet = [...new Set(batch.flatMap(buildVariants))];
      try {
        const res = await state.sock.onWhatsApp(...querySet);
        const byDigits = new Map();
        if (Array.isArray(res)) {
          for (const entry of res) {
            const jidDigits = String(entry?.jid || '').split(':')[0].split('@')[0].replace(/\D/g, '');
            if (jidDigits && entry?.exists) byDigits.set(jidDigits, entry);
          }
        }
        for (const p of batch) {
          const variants = buildVariants(p);
          let hit = null;
          for (const v of variants) {
            if (byDigits.has(v)) { hit = byDigits.get(v); break; }
          }
          if (!hit && Array.isArray(res)) {
            hit = res.find((e) => {
              if (!e?.exists) return false;
              const jd = String(e?.jid || '').split(':')[0].split('@')[0].replace(/\D/g, '');
              return jd && sameBrRegion(jd, p);
            });
          }
          results.push({
            phone: p,
            exists: Boolean(hit?.exists),
            jid: hit?.jid || '',
          });
        }
      } catch (err) {
        for (const p of batch) {
          results.push({ phone: p, exists: false, jid: '', error: err?.message || 'erro na consulta' });
        }
      }
    }
    return results;
  }

  let idleOfflineTimer = null;
  function scheduleIdleOffline() {
    if (idleOfflineTimer) clearTimeout(idleOfflineTimer);
    idleOfflineTimer = setTimeout(() => {
      idleOfflineTimer = null;
      state.isOnlinePresence = false;
      if (state.sock && state.status === 'ready' && !state.stopped && !state.yielded) {
        try { state.sock.sendPresenceUpdate('unavailable').catch(() => {}); } catch {}
      }
    }, 25_000);
    if (typeof idleOfflineTimer.unref === 'function') idleOfflineTimer.unref();
  }

  function computeHumanTypingMs(text, minMs = 2100, maxMs = 5600) {
    const len = String(text || '').trim().length;
    const jitter = Math.floor(Math.random() * 650) - 200;
    const raw = 1500 + len * 36 + jitter;
    return Math.max(minMs, Math.min(maxMs, raw));
  }

  function computeHumanRecordingMs(seconds = 7) {
    const sec = Math.max(3, Number(seconds) || 7);
    const jitter = Math.floor(Math.random() * 800) - 250;
    const raw = 1600 + Math.round(sec * 340) + jitter;
    return Math.max(2800, Math.min(6800, raw));
  }

  async function resolvePresenceTargets(sock, jid) {
    const targets = [jid];
    try {
      const hasMyLid = Boolean(state.authState?.creds?.me?.lid || sock?.user?.lid);
      if (hasMyLid && jid && !jid.endsWith('@lid') && sock?.signalRepository?.lidMapping?.getLIDForPN) {
        const lidJid = await Promise.race([
          sock.signalRepository.lidMapping.getLIDForPN(jidNormalizedUser(jid)),
          new Promise((r) => setTimeout(() => r(null), 500)),
        ]).catch(() => null);
        if (lidJid && typeof lidJid === 'string' && !targets.includes(lidJid)) {
          targets.push(lidJid);
        }
      }
    } catch {}
    return targets;
  }

  async function runHumanPresence(sock, jid, mode, durationMs) {
    if (!sock || !mode || durationMs <= 0 || typeof sock.sendPresenceUpdate !== 'function') return;
    const totalMs = Math.min(8000, Math.max(800, Math.round(durationMs)));
    try {
      if (state.authState?.creds?.me && !state.authState.creds.me.name) {
        state.authState.creds.me.name = sock.user?.name || sock.user?.verifiedName || 'Atendimento';
      }
      const targets = await resolvePresenceTargets(sock, jid);
      if (typeof sock.presenceSubscribe === 'function') {
        for (const t of targets) {
          await sock.presenceSubscribe(t).catch(() => {});
        }
      }
      if (!state.isOnlinePresence) {
        await sock.sendPresenceUpdate('available').catch(() => {});
        state.isOnlinePresence = true;
        await new Promise((r) => setTimeout(r, 140));
      }
      scheduleIdleOffline();
      let elapsed = 0;
      const pulseEvery = 3000;
      while (elapsed < totalMs) {
        if (state.sock !== sock || state.stopped || state.yielded) break;
        for (const t of targets) {
          await sock.sendPresenceUpdate(mode, t).catch(() => {});
        }
        const step = Math.min(pulseEvery, totalMs - elapsed);
        await new Promise((r) => setTimeout(r, step));
        elapsed += step;
      }
      for (const t of targets) {
        await sock.sendPresenceUpdate('paused', t).catch(() => {});
      }
    } catch {}
  }

  function splitTextBubblesInternal(rawText, splitBubbles = false) {
    const raw = String(rawText || '').trim();
    if (!raw) return [];
    const hasExplicitDivider = /(?:^|\n)\s*---+\s*(?:\n|$)/.test(raw);
    if (hasExplicitDivider) {
      const parts = raw.split(/(?:^|\n)\s*---+\s*(?:\n|$)/).map((p) => p.trim()).filter(Boolean);
      return parts.length <= 3 ? parts : [...parts.slice(0, 2), parts.slice(2).join('\n\n')];
    }
    if (!splitBubbles) return [raw];
    const blocks = raw.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    if (blocks.length <= 1) return [raw];
    if (blocks.length <= 3) return blocks;
    return [blocks[0], blocks.slice(1, -1).join('\n\n'), blocks[blocks.length - 1]];
  }

  async function sendContentInternal(phoneDigits, contentObj, { extraTextAfter = '', simulatePresence = '', presenceMs = 0, allowSelf = false, bubbles = null } = {}) {
    await ensureStarted();
    if (state.status !== 'ready' || !state.sock) {
      return {
        ok: false,
        status: 503,
        response:
          state.status === 'qr'
            ? 'WhatsApp aguardando QR. Escaneie no painel.'
            : `WhatsApp nao pronto (${state.status}): ${state.lastError || ''}`.trim(),
        provider: 'whatsapp',
      };
    }

    try {
      const meNorm = state.me?.id ? jidNormalizedUser(state.me.id) : '';
      const jid = allowSelf && !phoneDigits && meNorm ? meNorm : await resolveJid(phoneDigits);
      const toNorm = jidNormalizedUser(jid);

      if (!allowSelf && meNorm && toNorm && meNorm === toNorm) {
        return {
          ok: false,
          status: 400,
          response:
            'Esse numero e o WhatsApp conectado nesta API. Envie o teste para OUTRO numero (com DDI+DDD).',
          provider: 'whatsapp',
        };
      }

      // Multi-bubble human X1 conversation mode (text messages)
      if (Array.isArray(bubbles) && bubbles.length > 1) {
        let lastResult = null;
        for (let bIdx = 0; bIdx < bubbles.length; bIdx++) {
          const chunk = String(bubbles[bIdx] || '').trim();
          if (!chunk) continue;
          if (bIdx > 0) {
            const readPause = 650 + Math.floor(Math.random() * 450);
            await new Promise((r) => setTimeout(r, readPause));
          }
          if (simulatePresence) {
            const chunkMs = computeHumanTypingMs(chunk, bIdx === 0 ? 1800 : 1600, 4400);
            await runHumanPresence(state.sock, jid, 'composing', chunkMs);
          }
          lastResult = await state.sock.sendMessage(jid, { text: chunk });
        }
        scheduleIdleOffline();
        return {
          ok: true,
          status: 200,
          response: JSON.stringify({ id: lastResult?.key?.id || null, jid, bubbles: bubbles.length }),
          provider: 'whatsapp',
        };
      }

      if (simulatePresence) {
        await runHumanPresence(state.sock, jid, simulatePresence, presenceMs || 2400);
      }

      const result = await state.sock.sendMessage(jid, contentObj);
      if (extraTextAfter && String(extraTextAfter).trim()) {
        const extraClean = String(extraTextAfter).trim();
        await new Promise((r) => setTimeout(r, 850 + Math.floor(Math.random() * 350)));
        if (Boolean(simulatePresence)) {
          await runHumanPresence(state.sock, jid, 'composing', computeHumanTypingMs(extraClean, 1400, 2800));
        }
        await state.sock.sendMessage(jid, { text: extraClean }).catch(() => {});
      }
      scheduleIdleOffline();
      return {
        ok: true,
        status: 200,
        response: JSON.stringify({ id: result?.key?.id || null, jid }),
        provider: 'whatsapp',
      };
    } catch (err) {
      const msg = err?.message || String(err);
      if (/LID mapping|lid/i.test(msg)) {
        try {
          const digits = String(phoneDigits || '').replace(/\D/g, '');
          const fallbackJid = `${digits}@s.whatsapp.net`;
          if (simulatePresence) {
            await runHumanPresence(state.sock, fallbackJid, simulatePresence, Math.min(3200, presenceMs || 2000));
          }
          const result = await state.sock.sendMessage(fallbackJid, contentObj);
          if (extraTextAfter && String(extraTextAfter).trim()) {
            await new Promise((r) => setTimeout(r, 750));
            await state.sock.sendMessage(fallbackJid, { text: String(extraTextAfter).trim() }).catch(() => {});
          }
          scheduleIdleOffline();
          return {
            ok: true,
            status: 200,
            response: JSON.stringify({ id: result?.key?.id || null, jid: fallbackJid, via: 'fallback' }),
            provider: 'whatsapp',
          };
        } catch (err2) {
          return {
            ok: false,
            status: 502,
            response: `${msg} | fallback: ${err2.message || err2}`,
            provider: 'whatsapp',
          };
        }
      }
      return {
        ok: false,
        status: 502,
        response: msg,
        provider: 'whatsapp',
      };
    }
  }

  async function sendText(phoneDigits, text, opts = {}) {
    const clean = String(text || '');
    const useTyping = opts.simulateTyping !== false && opts.simulatePresence !== false;
    const bubbles = splitTextBubblesInternal(clean, Boolean(opts.splitBubbles));
    return sendContentInternal(
      phoneDigits,
      { text: bubbles[0] || clean },
      {
        ...opts,
        bubbles: bubbles.length > 1 ? bubbles : null,
        simulatePresence: useTyping ? (opts.simulatePresence || 'composing') : '',
        presenceMs: opts.presenceMs || (useTyping ? computeHumanTypingMs(clean) : 0),
      }
    );
  }

  async function sendMedia(phoneDigits, {
    kind,
    buffer,
    mimetype,
    filename,
    caption = '',
    ptt = true,
    seconds = 0,
    waveform = null,
    simulateRecording = true,
    simulateTyping = true,
    allowSelf = false,
    antiHash = true,
    comboVoiceMedia = null,
  } = {}) {
    if (!Buffer.isBuffer(buffer) || !buffer.length) {
      return { ok: false, status: 400, response: 'Arquivo de mídia vazio ou inválido.', provider: 'whatsapp' };
    }
    const k = String(kind || '').toLowerCase();
    const cleanCaption = String(caption || '').trim();
    const outBuffer = antiHash !== false ? mutateMediaForUniqueHash(buffer, { kind: k, mimetype }) : buffer;

    let firstRes = null;
    if (k === 'image') {
      firstRes = await sendContentInternal(phoneDigits, {
        image: outBuffer,
        mimetype: mimetype || 'image/jpeg',
        caption: cleanCaption || undefined,
      }, {
        simulatePresence: simulateTyping && cleanCaption ? 'composing' : '',
        presenceMs: simulateTyping && cleanCaption ? computeHumanTypingMs(cleanCaption, 1400, 3200) : 0,
        allowSelf,
      });
    } else if (k === 'video') {
      firstRes = await sendContentInternal(phoneDigits, {
        video: outBuffer,
        mimetype: mimetype || 'video/mp4',
        caption: cleanCaption || undefined,
      }, {
        simulatePresence: simulateTyping && cleanCaption ? 'composing' : '',
        presenceMs: simulateTyping && cleanCaption ? computeHumanTypingMs(cleanCaption, 1500, 3400) : 0,
        allowSelf,
      });
    } else if (k === 'audio') {
      const isPtt = ptt !== false;
      const audioPayload = {
        audio: outBuffer,
        mimetype: mimetype || 'audio/ogg; codecs=opus',
        ptt: isPtt,
      };
      if (Number(seconds) > 0) audioPayload.seconds = Math.round(Number(seconds));
      if (waveform && waveform.length === 64) {
        audioPayload.waveform = waveform instanceof Uint8Array ? waveform : new Uint8Array(waveform);
      }
      const recMs = isPtt && simulateRecording ? computeHumanRecordingMs(seconds) : 0;
      // WhatsApp PTT voice notes do not support captions natively; if text/links are also supplied, send right after with typing indicator
      return sendContentInternal(
        phoneDigits,
        audioPayload,
        {
          extraTextAfter: cleanCaption,
          simulatePresence: isPtt && simulateRecording ? 'recording' : '',
          presenceMs: recMs,
          allowSelf,
        }
      );
    } else {
      firstRes = await sendContentInternal(phoneDigits, {
        document: outBuffer,
        mimetype: mimetype || 'application/pdf',
        fileName: filename || 'documento.pdf',
        caption: cleanCaption || undefined,
      }, {
        simulatePresence: simulateTyping && cleanCaption ? 'composing' : '',
        presenceMs: simulateTyping && cleanCaption ? computeHumanTypingMs(cleanCaption, 1400, 3000) : 0,
        allowSelf,
      });
    }

    // Combo Funnel: Visual/Document first -> human pause -> 'gravando áudio...' -> PTT Voice Note (+ optional link below)
    if (firstRes?.ok && comboVoiceMedia && Buffer.isBuffer(comboVoiceMedia.buffer) && comboVoiceMedia.buffer.length) {
      await new Promise((r) => setTimeout(r, 950 + Math.floor(Math.random() * 450)));
      const voiceBuf = antiHash !== false
        ? mutateMediaForUniqueHash(comboVoiceMedia.buffer, { kind: 'audio', mimetype: comboVoiceMedia.mimetype })
        : comboVoiceMedia.buffer;
      const voicePayload = {
        audio: voiceBuf,
        mimetype: comboVoiceMedia.mimetype || 'audio/ogg; codecs=opus',
        ptt: true,
      };
      if (Number(comboVoiceMedia.seconds) > 0) voicePayload.seconds = Math.round(Number(comboVoiceMedia.seconds));
      if (comboVoiceMedia.waveform && comboVoiceMedia.waveform.length === 64) {
        voicePayload.waveform = comboVoiceMedia.waveform instanceof Uint8Array
          ? comboVoiceMedia.waveform
          : new Uint8Array(comboVoiceMedia.waveform);
      }
      const recMs = simulateRecording ? computeHumanRecordingMs(comboVoiceMedia.seconds || 6) : 0;
      const voiceRes = await sendContentInternal(phoneDigits, voicePayload, {
        extraTextAfter: comboVoiceMedia.extraTextAfter || '',
        simulatePresence: simulateRecording ? 'recording' : '',
        presenceMs: recMs,
        allowSelf,
      });
      if (voiceRes?.ok) return voiceRes;
    }
    return firstRes;
  }

  async function logout() {
    clearReconnectTimer();
    clearDisconnectAlertTimer();
    const sock = state.sock;
    state.sock = null;
    try {
      if (sock) await sock.logout();
    } catch {}
    try {
      if (sock) {
        sock.ev.removeAllListeners();
        sock.end();
      }
    } catch {}
    state.status = 'starting';
    state.qrDataUrl = null;
    state.me = null;
    state.lastError = '';
    state.conflictCount = 0;
    state.retryCount = 0;
    state.badSessionCount = 0;
    state.lastDisconnectCode = null;
    state.starting = null;
    state.yielded = false;
    claimOwnership();
    clearAuthFiles();
    await start();
  }

  function shutdown() {
    state.stopped = true;
    if (idleOfflineTimer) {
      clearTimeout(idleOfflineTimer);
      idleOfflineTimer = null;
    }
    clearInterval(ownerWatcher);
    clearReconnectTimer();
    clearDisconnectAlertTimer();
    closeSocketQuietly();
  }

  const avatarUrlCache = new Map(); // digits -> { url, exp }
  const phoneToJidMap = new Map(); // digits -> remoteJid

  async function getProfilePictureUrl(phoneOrJid) {
    const raw = String(phoneOrJid || '').trim();
    const digits = raw.split('@')[0].replace(/\D/g, '');
    if (!digits || digits.length < 8) return { url: '', ready: false };
    const cached = avatarUrlCache.get(digits);
    if (cached && cached.exp > Date.now()) return { url: cached.url, ready: true };
    const sock = state.sock;
    if (!sock || state.status !== 'ready') return { url: '', ready: false };

    const candidates = [];
    if (raw.includes('@')) candidates.push(raw);
    if (phoneToJidMap.has(digits)) candidates.push(phoneToJidMap.get(digits));
    if (phoneToJidMap.has(`${digits}:alt`)) candidates.push(phoneToJidMap.get(`${digits}:alt`));

    // Resolve canonical JID via onWhatsApp for standard phone numbers (handles BR 8/9 digit automatically)
    if (digits.length >= 10 && digits.length <= 13) {
      try {
        const lookupDigits = [digits];
        if (digits.startsWith('55') && digits.length === 13 && digits[4] === '9') {
          lookupDigits.push(`${digits.slice(0, 4)}${digits.slice(5)}`);
        } else if (digits.startsWith('55') && digits.length === 12) {
          lookupDigits.push(`${digits.slice(0, 4)}9${digits.slice(4)}`);
        }
        const checked = await Promise.race([
          sock.onWhatsApp(...lookupDigits),
          new Promise((res) => setTimeout(() => res([]), 3200)),
        ]);
        if (Array.isArray(checked)) {
          for (const item of checked) {
            if (item?.exists && item?.jid) candidates.push(String(item.jid));
            if (item?.lid) candidates.push(String(item.lid));
          }
        }
      } catch {}
    }

    candidates.push(`${digits}@s.whatsapp.net`);
    if (digits.startsWith('55') && digits.length === 13 && digits[4] === '9') {
      candidates.push(`${digits.slice(0, 4)}${digits.slice(5)}@s.whatsapp.net`);
    } else if (digits.startsWith('55') && digits.length === 12) {
      candidates.push(`${digits.slice(0, 4)}9${digits.slice(4)}@s.whatsapp.net`);
    }
    if (digits.length >= 13) {
      candidates.push(`${digits}@lid`);
    }

    let found = '';
    for (const jid of [...new Set(candidates.filter(Boolean))]) {
      for (const sizeMode of ['preview', 'image']) {
        try {
          const url = await Promise.race([
            sock.profilePictureUrl(jid, sizeMode),
            new Promise((res) => setTimeout(() => res(''), 3200)),
          ]);
          if (url && typeof url === 'string' && /^https?:\/\//i.test(url)) {
            found = url;
            break;
          }
        } catch {}
      }
      if (found) break;
    }

    if (avatarUrlCache.size > 600) {
      const firstKey = avatarUrlCache.keys().next().value;
      if (firstKey) avatarUrlCache.delete(firstKey);
    }
    avatarUrlCache.set(digits, {
      url: found,
      exp: Date.now() + (found ? 6 * 3600_000 : 3 * 60_000),
    });
    return { url: found, ready: true };
  }

  return {
    start,
    ensureStarted,
    getStatus,
    sendText,
    sendMedia,
    checkNumbersOnWhatsApp,
    inspectChipSignals,
    getProfilePictureUrl,
    logout,
    shutdown,
  };
}
