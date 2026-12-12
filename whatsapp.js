// Canal WhatsApp proprio via Baileys 7 (QR + resolucao LID/JID)
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  jidNormalizedUser,
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode';
import fs from 'fs';
import path from 'path';
import pino from 'pino';

const logger = pino({ level: 'silent' });

export function createWhatsAppChannel({ authDir }) {
  if (!fs.existsSync(authDir)) fs.mkdirSync(authDir, { recursive: true });

  const state = {
    sock: null,
    status: 'starting',
    qrDataUrl: null,
    lastError: '',
    me: null,
    starting: null,
  };

  async function start() {
    if (state.starting) return state.starting;
    state.starting = (async () => {
      try {
        const { state: authState, saveCreds } = await useMultiFileAuthState(authDir);
        const { version } = await fetchLatestBaileysVersion();
        const sock = makeWASocket({
          version,
          auth: authState,
          logger,
          syncFullHistory: false,
          markOnlineOnConnect: false,
          generateHighQualityLinkPreview: false,
        });
        state.sock = sock;

        sock.ev.on('creds.update', saveCreds);

        sock.ev.on('connection.update', async (update) => {
          const { connection, lastDisconnect, qr } = update;
          if (qr) {
            state.status = 'qr';
            state.qrDataUrl = await qrcode.toDataURL(qr);
          }
          if (connection === 'open') {
            state.status = 'ready';
            state.qrDataUrl = null;
            state.lastError = '';
            state.me = sock.user || null;
          }
          if (connection === 'connecting') {
            if (state.status !== 'ready') state.status = 'connecting';
          }
          if (connection === 'close') {
            const code = lastDisconnect?.error?.output?.statusCode;
            const loggedOut = code === DisconnectReason.loggedOut;
            state.status = loggedOut ? 'logged_out' : 'error';
            state.lastError = loggedOut
              ? 'Sessao encerrada. Escaneie o QR de novo.'
              : String(lastDisconnect?.error?.message || 'conexao fechada');
            state.sock = null;
            state.me = null;
            if (!loggedOut) {
              setTimeout(() => {
                state.starting = null;
                start().catch(() => {});
              }, 2500);
            } else {
              state.starting = null;
            }
          }
        });
      } catch (err) {
        state.status = 'error';
        state.lastError = err.message || String(err);
        state.starting = null;
        throw err;
      }
    })();
    return state.starting;
  }

  async function ensureStarted() {
    if (!state.sock && state.status !== 'starting') {
      state.starting = null;
      await start();
    } else if (state.starting) {
      await state.starting;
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

    // 1) consulta oficial no WhatsApp (resolve LID / jid certo)
    try {
      const checked = await sock.onWhatsApp(digits);
      const hit = Array.isArray(checked) ? checked.find((c) => c?.exists && c?.jid) : null;
      if (hit?.jid) return hit.jid;
    } catch { }

    // 2) fallback classico
    return `${digits}@s.whatsapp.net`;
  }

  async function sendText(phoneDigits, text) {
    await ensureStarted();
    if (state.status !== 'ready' || !state.sock) {
      return {
        ok: false,
        status: 503,
        response: state.status === 'qr'
          ? 'WhatsApp aguardando QR. Escaneie no painel.'
          : `WhatsApp nao pronto (${state.status}): ${state.lastError || ''}`.trim(),
        provider: 'whatsapp',
      };
    }

    try {
      const jid = await resolveJid(phoneDigits);
      const meNorm = state.me?.id ? jidNormalizedUser(state.me.id) : '';
      const toNorm = jidNormalizedUser(jid);

      // aviso: enviar so para o proprio numero conectado costuma falhar / nao faz sentido no teste
      if (meNorm && toNorm && meNorm === toNorm) {
        return {
          ok: false,
          status: 400,
          response:
            'Esse numero e o WhatsApp conectado nesta API. Envie o teste para OUTRO numero (com DDI+DDD).',
          provider: 'whatsapp',
        };
      }

      const result = await state.sock.sendMessage(jid, { text: String(text) });
      return {
        ok: true,
        status: 200,
        response: JSON.stringify({ id: result?.key?.id || null, jid }),
        provider: 'whatsapp',
      };
    } catch (err) {
      const msg = err?.message || String(err);
      // segunda tentativa com jid puro se LID quebrar
      if (/LID mapping|lid/i.test(msg)) {
        try {
          const digits = String(phoneDigits || '').replace(/\D/g, '');
          const fallbackJid = `${digits}@s.whatsapp.net`;
          const result = await state.sock.sendMessage(fallbackJid, { text: String(text) });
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

  async function logout() {
    try {
      if (state.sock) await state.sock.logout();
    } catch { }
    state.sock = null;
    state.status = 'logged_out';
    state.qrDataUrl = null;
    state.me = null;
    state.starting = null;
    try {
      for (const f of fs.readdirSync(authDir)) {
        fs.rmSync(path.join(authDir, f), { force: true, recursive: true });
      }
    } catch { }
    await start();
  }

  return { start, ensureStarted, getStatus, sendText, logout };
}
