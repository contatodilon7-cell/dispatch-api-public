// Canal WhatsApp proprio via Baileys 7 (QR + resolucao LID/JID + Midia/PTT + Validacao + Escuta de Respostas + Handover Coolify)
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  jidNormalizedUser,
} from '@whiskeysockets/baileys';
import crypto from 'crypto';
import qrcode from 'qrcode';
import fs from 'fs';
import path from 'path';
import pino from 'pino';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';

const logger = pino({ level: 'silent' });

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

export function createWhatsAppChannel({ authDir, ownerFile: customOwnerFile, proxyUrl = '', onIncomingMessage, onConnectionChange } = {}) {
  if (!fs.existsSync(authDir)) fs.mkdirSync(authDir, { recursive: true });

  const instanceId = crypto.randomUUID();
  const ownerFile = customOwnerFile || path.join(path.dirname(authDir), 'wa-owner.json');

  const state = {
    sock: null,
    status: 'starting',
    qrDataUrl: null,
    lastError: '',
    me: null,
    starting: null,
    reconnectTimer: null,
    conflictCount: 0,
    yielded: false,
    stopped: false,
    claimedOnce: false,
  };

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
      closeSocketQuietly();
      state.status = 'handover';
      state.lastError = 'Sessao transferida para novo container';
    }
  }, 1500);
  if (typeof ownerWatcher.unref === 'function') ownerWatcher.unref();

  function scheduleReconnect(delayMs) {
    if (state.stopped || state.yielded) return;
    clearReconnectTimer();
    state.reconnectTimer = setTimeout(() => {
      state.reconnectTimer = null;
      if (state.stopped || state.yielded || !isOwner()) return;
      state.starting = null;
      start().catch(() => {});
    }, delayMs);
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
            await new Promise((r) => setTimeout(r, 3200));
            if (state.stopped || state.yielded || !isOwner()) {
              state.starting = null;
              return;
            }
          }
        }

        const { state: authState, saveCreds } = await useMultiFileAuthState(authDir);
        const { version } = await fetchLatestBaileysVersion();
        if (state.stopped || state.yielded || !isOwner()) {
          state.starting = null;
          return;
        }

        const proxyAgent = buildProxyAgent(proxyUrl);
        const sockOpts = {
          version,
          auth: authState,
          logger,
          syncFullHistory: false,
          markOnlineOnConnect: false,
          generateHighQualityLinkPreview: false,
        };
        if (proxyAgent) {
          sockOpts.agent = proxyAgent;
          sockOpts.fetchAgent = proxyAgent;
        }
        const sock = makeWASocket(sockOpts);
        state.sock = sock;

        sock.ev.on('creds.update', async () => {
          if (state.stopped || state.yielded || !isOwner()) return;
          try {
            await saveCreds();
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
              const text = extractMessageText(msg.message).trim();
              const mediaType = detectIncomingMediaType(msg.message);
              const at = msg.messageTimestamp
                ? new Date(Number(msg.messageTimestamp) * 1000).toISOString()
                : new Date().toISOString();
              onIncomingMessage({
                phone,
                jid: rjid,
                text,
                mediaType,
                pushName: String(msg.pushName || '').trim(),
                messageId: String(msg.key.id || ''),
                at,
              });
            } catch {}
          }
        });

        sock.ev.on('connection.update', async (update) => {
          if (state.sock !== sock || state.stopped || state.yielded) return;
          const { connection, lastDisconnect, qr } = update;

          if (qr) {
            state.status = 'qr';
            state.lastError = '';
            state.conflictCount = 0;
            state.qrDataUrl = await qrcode.toDataURL(qr);
          }

          if (connection === 'open') {
            const prevStatus = state.status;
            state.status = 'ready';
            state.qrDataUrl = null;
            state.lastError = '';
            state.conflictCount = 0;
            state.me = sock.user || null;
            if (onConnectionChange && prevStatus !== 'ready') {
              try { onConnectionChange({ status: 'ready', prevStatus, me: state.me }); } catch {}
            }
          }

          if (connection === 'connecting') {
            if (state.status !== 'ready') state.status = 'connecting';
          }

          if (connection === 'close') {
            if (state.stopped || state.yielded || !isOwner()) {
              state.sock = null;
              state.me = null;
              state.starting = null;
              return;
            }

            const prevStatus = state.status;
            const code = lastDisconnect?.error?.output?.statusCode;
            const rawMsg = String(lastDisconnect?.error?.message || 'conexao fechada');
            const loggedOut = code === DisconnectReason.loggedOut || code === 401;
            const isConflict =
              code === DisconnectReason.connectionReplaced ||
              code === 440 ||
              /conflict|replaced/i.test(rawMsg);

            state.sock = null;
            state.me = null;

            if (loggedOut) {
              // Limpa credenciais expiradas e gera novo QR automaticamente
              state.status = 'starting';
              state.qrDataUrl = null;
              state.conflictCount = 0;
              state.lastError = 'Sessao expirada. Gerando novo QR...';
              clearAuthFiles();
              scheduleReconnect(1500);
            } else if (isConflict) {
              state.conflictCount += 1;
              const backoffMs = Math.min(45000, 10000 + state.conflictCount * 8000);
              state.status = 'error';
              state.lastError = `Conflito de sessao (aguardando ${Math.round(backoffMs / 1000)}s para reconectar)`;
              scheduleReconnect(backoffMs);
            } else {
              state.status = 'error';
              state.lastError = rawMsg;
              scheduleReconnect(3500);
            }

            if (onConnectionChange && (prevStatus === 'ready' || loggedOut)) {
              try {
                onConnectionChange({
                  status: loggedOut ? 'logged_out' : 'disconnected',
                  prevStatus,
                  loggedOut,
                  reason: state.lastError || rawMsg,
                });
              } catch {}
            }
          }
        });
      } catch (err) {
        state.status = 'error';
        state.lastError = err.message || String(err);
        state.starting = null;
        if (!state.stopped && !state.yielded) {
          scheduleReconnect(5000);
        }
        throw err;
      }
    })();

    return state.starting;
  }

  async function ensureStarted() {
    if (state.stopped || state.yielded) return;
    if (!state.sock && !state.reconnectTimer && state.status !== 'starting') {
      state.starting = null;
      await start();
    } else if (state.starting) {
      try {
        await state.starting;
      } catch {}
    }
  }

  function getStatus() {
    return {
      status: state.status,
      ready: state.status === 'ready',
      hasQr: Boolean(state.qrDataUrl),
      qrDataUrl: state.qrDataUrl,
      me: state.me,
      lastError: state.lastError,
    };
  }

  async function resolveJid(phoneDigits) {
    const sock = state.sock;
    const digits = String(phoneDigits || '').replace(/\D/g, '');
    if (!digits) throw new Error('telefone vazio');

    try {
      const checked = await sock.onWhatsApp(digits);
      const hit = Array.isArray(checked) ? checked.find((c) => c?.exists && c?.jid) : null;
      if (hit?.jid) return hit.jid;
    } catch {}

    return `${digits}@s.whatsapp.net`;
  }

  async function checkNumbersOnWhatsApp(phoneList = []) {
    await ensureStarted();
    if (state.status !== 'ready' || !state.sock) {
      throw new Error('WhatsApp não conectado para validar números.');
    }
    const cleaned = [...new Set(phoneList.map((p) => String(p || '').replace(/\D/g, '')).filter((d) => d.length >= 8))];
    const results = [];
    const chunkSize = 25;
    for (let i = 0; i < cleaned.length; i += chunkSize) {
      const batch = cleaned.slice(i, i + chunkSize);
      try {
        const res = await state.sock.onWhatsApp(...batch);
        const byDigits = new Map();
        if (Array.isArray(res)) {
          for (const entry of res) {
            const jidDigits = String(entry?.jid || '').split(':')[0].split('@')[0].replace(/\D/g, '');
            if (jidDigits) byDigits.set(jidDigits, entry);
          }
        }
        for (const p of batch) {
          // Match exact or BR 9th-digit / MX 521 variants
          let hit = byDigits.get(p);
          if (!hit && Array.isArray(res)) {
            hit = res.find((e) => {
              const jd = String(e?.jid || '').split(':')[0].split('@')[0].replace(/\D/g, '');
              return jd && (jd.endsWith(p.slice(-8)) || p.endsWith(jd.slice(-8)));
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

  async function sendContentInternal(phoneDigits, contentObj, { extraTextAfter = '', simulatePresence = '', presenceMs = 0, allowSelf = false } = {}) {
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

      if (simulatePresence && typeof state.sock.sendPresenceUpdate === 'function') {
        try {
          await state.sock.sendPresenceUpdate(simulatePresence, jid);
          if (presenceMs > 0) await new Promise((r) => setTimeout(r, Math.min(3500, presenceMs)));
          await state.sock.sendPresenceUpdate('paused', jid).catch(() => {});
        } catch {}
      }

      const result = await state.sock.sendMessage(jid, contentObj);
      if (extraTextAfter && String(extraTextAfter).trim()) {
        await new Promise((r) => setTimeout(r, 650));
        if (typeof state.sock.sendPresenceUpdate === 'function') {
          await state.sock.sendPresenceUpdate('composing', jid).catch(() => {});
          await new Promise((r) => setTimeout(r, 550));
          await state.sock.sendPresenceUpdate('paused', jid).catch(() => {});
        }
        await state.sock.sendMessage(jid, { text: String(extraTextAfter).trim() }).catch(() => {});
      }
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
          const result = await state.sock.sendMessage(fallbackJid, contentObj);
          if (extraTextAfter && String(extraTextAfter).trim()) {
            await new Promise((r) => setTimeout(r, 650));
            await state.sock.sendMessage(fallbackJid, { text: String(extraTextAfter).trim() }).catch(() => {});
          }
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
    return sendContentInternal(phoneDigits, { text: String(text) }, opts);
  }

  async function sendMedia(phoneDigits, { kind, buffer, mimetype, filename, caption = '', ptt = true, seconds = 0, waveform = null, simulateRecording = true } = {}) {
    if (!Buffer.isBuffer(buffer) || !buffer.length) {
      return { ok: false, status: 400, response: 'Arquivo de mídia vazio ou inválido.', provider: 'whatsapp' };
    }
    const k = String(kind || '').toLowerCase();
    const cleanCaption = String(caption || '').trim();

    if (k === 'image') {
      return sendContentInternal(phoneDigits, {
        image: buffer,
        mimetype: mimetype || 'image/jpeg',
        caption: cleanCaption || undefined,
      });
    }
    if (k === 'audio') {
      const isPtt = ptt !== false;
      const audioPayload = {
        audio: buffer,
        mimetype: mimetype || 'audio/ogg; codecs=opus',
        ptt: isPtt,
      };
      if (Number(seconds) > 0) audioPayload.seconds = Math.round(Number(seconds));
      if (waveform && waveform.length === 64) {
        audioPayload.waveform = waveform instanceof Uint8Array ? waveform : new Uint8Array(waveform);
      }
      const recMs = isPtt && simulateRecording ? Math.min(2600, Math.max(1100, Math.round((Number(seconds) || 6) * 140))) : 0;
      // WhatsApp PTT voice notes do not support captions natively; if text/links are also supplied, send right after
      return sendContentInternal(
        phoneDigits,
        audioPayload,
        {
          extraTextAfter: cleanCaption,
          simulatePresence: isPtt && simulateRecording ? 'recording' : '',
          presenceMs: recMs,
        }
      );
    }
    return sendContentInternal(phoneDigits, {
      document: buffer,
      mimetype: mimetype || 'application/pdf',
      fileName: filename || 'documento.pdf',
      caption: cleanCaption || undefined,
    });
  }

  async function logout() {
    clearReconnectTimer();
    const sock = state.sock;
    state.sock = null;
    try {
      if (sock) await sock.logout();
    } catch {}
    try {
      if (sock) sock.end();
    } catch {}
    state.status = 'starting';
    state.qrDataUrl = null;
    state.me = null;
    state.lastError = '';
    state.conflictCount = 0;
    state.starting = null;
    state.yielded = false;
    claimOwnership();
    clearAuthFiles();
    await start();
  }

  function shutdown() {
    state.stopped = true;
    clearInterval(ownerWatcher);
    clearReconnectTimer();
    closeSocketQuietly();
  }

  return {
    start,
    ensureStarted,
    getStatus,
    sendText,
    sendMedia,
    checkNumbersOnWhatsApp,
    logout,
    shutdown,
  };
}
