// language: Node 22+ ESM | dispatch-api v3.1 — Split 50/50 Financial Ledger, Noctra Auto-Reconciler, Tracked Links (/r/), Payment Claim Trap, Media/PTT, Cadences, 2FA, Interactive Decoys & SaaS Admin
import express from 'express';
import crypto from 'crypto';
import dns from 'dns/promises';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import qrcode from 'qrcode';
import { fileURLToPath } from 'url';
import {
  ADMIN_WORKSPACE_ID,
  createDatabase,
  sha256Hex,
  verifyPassword,
} from './db.js';
import { createWhatsAppManager } from './wa-manager.js';
import {
  AI_PROVIDERS,
  COPY_STYLES,
  DEFAULT_OCCASION_TEMPLATES,
  FREE_BUILTIN_AI_CONFIG,
  NICHE_PRESETS,
  buildSmartHeuristicCopy,
  detectProviderFromApiKey,
  fetchAndExtractPageBrief,
  generateCampaignCopyWithAI,
  isAiConfigRunnable,
  isLegacyFactoryTemplate,
  maskSecret,
  normalizeKey,
  parseRecipientList,
  readEnvAiConfig,
  renderTemplate,
  resolveOccasionTemplate,
  rewriteWithAI,
  generateChatbotReplyWithAI,
  runWithConcurrency,
} from './personalizer.js';
import {
  createFullVaultBackup,
  listVaultBackups,
  stageAndRestoreVault,
} from './backup-vault.js';
import { createChatbotEngine } from './chatbot-engine.js';
import {
  WEBHOOK_PLATFORMS,
  buildSimulatedWebhookPayload,
  buildUtmifyOrderPayload,
  computeScheduledTime,
  parseMoneyToCents,
  parseUniversalWebhook,
} from './webhooks.js';
import {
  ACTIVE_HONEYPOT_PATHS_DISPLAY,
  DECOY_TELEMETRY_SCRIPT,
  createSecurityEngine,
  extractClientIp,
  extractUaFamily,
  formatForensicCsv,
  normalizeIp,
  parseDeviceLabel,
} from './security.js';
import {
  buildOtpAuthUri,
  generateBackupCodes,
  generateTotpSecret,
  verifyTotpCode,
  verifyTotpCodeWithStep,
} from './totp.js';
import {
  normalizeCloudBackupConfig,
  publicCloudBackupConfig,
  s3PutObject,
  uploadBackupFileToCloud,
} from './cloud-backup.js';
import {
  DEFAULT_BILLING_CONFIG,
  buildBillingCatalog,
  createMercadoPagoPixPayment,
  createOpsAlertEngine,
  createStripeCheckoutSession,
  findCatalogItem,
  getMercadoPagoPayment,
  verifyStripeWebhookSignature,
} from './ops-billing.js';
import {
  detectPaymentClaim,
  formatCurrency,
  formatSplitLedgerCsv,
  renderPublicStatementHtml,
  wrapMessageUrls,
} from './split-engine.js';
import {
  DEFAULT_VOICE_ENGINE_CONFIG,
  MIC_PROFILES,
  PRESET_VOICES,
  VOICE_LANGUAGES,
  VOICE_STYLES,
  buildCinemaGpuNotebookJson,
  buildColabNotebookJson,
  buildSpokenAndTextTemplates,
  consumeTempVoiceRef,
  convertSpeechToVoiceProfile,
  decryptVoiceBuffer,
  extractVoiceSpySample,
  hasFfmpeg,
  hasYtDlp,
  humanizeAudioToWhatsAppPtt,
  prepareVoiceReferenceWav,
  prepareMultiVoiceReferenceWav,
  synthesizeVoiceMessage,
  transcribeSpeechBuffer,
  warmLocalWhisperModel,
} from './voice-engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const APP_VERSION = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '4.5.0'; } catch { return '4.5.0'; }
})();
const CONFIG_PATH = path.join(ROOT, 'config.json');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');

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

// ---- Incoming WhatsApp Reply Listener (Auto-Opt-Out + Cadence Auto-Stop) ----
function normalizePlainText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function matchesOptOutKeyword(text, keywordsCsv) {
  const norm = normalizePlainText(text);
  if (!norm || norm.length > 140) return false;
  const kws = String(keywordsCsv || 'sair,parar,pare,stop,cancelar,remover,descadastrar,nao quero')
    .split(/[,;\r\n]+/)
    .map((k) => normalizePlainText(k))
    .filter((k) => k.length >= 2);
  for (const kw of kws) {
    if (norm === kw) return true;
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|\\b)${escaped}(\\b|$)`, 'i').test(norm)) return true;
  }
  return false;
}

const CHAT_MEDIA_DIR = path.join(DATA_DIR, 'chat-media');
const WA_AVATARS_DIR = path.join(DATA_DIR, 'wa-avatars');
const avatarMissCache = new Map(); // digits -> expiryMs

function ensureDirSafe(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
  } catch {}
}

function saveIncomingChatMedia(workspaceId, buffer, ext = '.jpg') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 100 || buffer.length > 6 * 1024 * 1024) return '';
  try {
    const wsDir = path.join(CHAT_MEDIA_DIR, String(workspaceId || 'default').replace(/[^a-zA-Z0-9_-]/g, ''));
    ensureDirSafe(wsDir);
    const cleanExt = /^\.[a-z0-9]{2,5}$/i.test(ext) ? ext.toLowerCase() : '.bin';
    const filename = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${cleanExt}`;
    fs.writeFileSync(path.join(wsDir, filename), buffer);
    // Keep at most 320 recent inbound chat media files per workspace
    try {
      const files = fs.readdirSync(wsDir).sort();
      if (files.length > 320) {
        for (const old of files.slice(0, files.length - 300)) {
          try { fs.unlinkSync(path.join(wsDir, old)); } catch {}
        }
      }
    } catch {}
    return filename;
  } catch {
    return '';
  }
}

async function handleIncomingWhatsAppReply({
  workspaceId,
  channel,
  phone,
  jid = '',
  pushName = '',
  text = '',
  mediaType = '',
  mediaMimetype = '',
  downloadMedia = null,
  audioSeconds = 0,
  audioMimetype = '',
  downloadAudio = null,
  at,
}) {
  try {
    const jidLower = String(jid || '').trim().toLowerCase();
    if (jidLower.endsWith('@newsletter') || jidLower.endsWith('@broadcast') || jidLower.endsWith('@g.us')) {
      return { actionTaken: 'ignored', canceled: 0, paymentClaim: false };
    }
    const ws = store.getWorkspaceById(workspaceId);
    if (!ws) return { actionTaken: 'ignored', canceled: 0, paymentClaim: false };
    const cleanPhone = normalizePhone(phone, ws.phonePrefix || '55') || String(phone || '').replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length > 15) return { actionTaken: 'ignored', canceled: 0, paymentClaim: false };
    const keys = phoneMatchKeys(cleanPhone);

    const splitCfg = store.getSplitConfig(ws.id);
    const attrHours = Math.max(72, Number(splitCfg.attributionHours || 72));
    const recentSend = store.findRecentSendForAttribution(ws.id, keys, splitCfg.attributionHours || 72);
    const recentSend72h = recentSend || store.findRecentSendForAttribution(ws.id, keys, attrHours);
    const botCfg = chatbot ? chatbot.getConfig(ws.id) : null;

    // Auto-transcribe incoming WhatsApp voice notes (100% free via Local Whisper ONNX or Workspace AI key)
    let effectiveText = String(text || '').trim();
    let isTranscribedAudio = false;
    let savedMediaFile = '';

    // Download incoming images & stickers so they render natively inside the iPhone WhatsApp Live Chat
    if ((mediaType === 'image' || mediaType === 'sticker') && typeof downloadMedia === 'function') {
      try {
        const imgBuf = await downloadMedia();
        if (imgBuf && imgBuf.length >= 120) {
          const mLow = String(mediaMimetype || '').toLowerCase();
          const imgExt = mLow.includes('png')
            ? '.png'
            : mLow.includes('webp')
              ? '.webp'
              : mLow.includes('gif')
                ? '.gif'
                : '.jpg';
          savedMediaFile = saveIncomingChatMedia(ws.id, imgBuf, imgExt);
        }
      } catch (imgErr) {
        console.warn('[wa-inbound-image]', imgErr?.message || imgErr);
      }
    }

    if (mediaType === 'audio' && typeof downloadAudio === 'function') {
      const shouldTranscribe = !effectiveText && (Boolean(recentSend72h) || Boolean(botCfg?.enabled && botCfg.scope === 'all_private'));
      const notBlacklisted = !store.isBlacklisted(ws.id, cleanPhone, phoneMatchKeys);
      if (notBlacklisted) {
        try {
          const audioBuf = await downloadAudio();
          if (audioBuf && audioBuf.length >= 250 && audioBuf.length <= 8 * 1024 * 1024) {
            const mime = String(audioMimetype || 'audio/ogg').toLowerCase();
            const inExt = mime.includes('mpeg') || mime.includes('mp3')
              ? '.mp3'
              : mime.includes('mp4') || mime.includes('m4a')
                ? '.m4a'
                : mime.includes('wav')
                  ? '.wav'
                  : mime.includes('webm')
                    ? '.webm'
                    : '.ogg';
            savedMediaFile = saveIncomingChatMedia(ws.id, audioBuf, inExt);
            if (shouldTranscribe) {
              const aiCfg = resolveWorkspaceAi(ws.id);
              const vEngine = getWorkspaceVoiceEngineConfig(ws.id);
              const briefLang = String(botCfg?.pageBrief?.language || '').toLowerCase();
              const langHint = briefLang === 'es' ? 'es-MX' : briefLang === 'en' ? 'en-US' : 'auto';
              const stt = await transcribeSpeechBuffer(audioBuf, {
                inputExt: inExt,
                mimetype: mime,
                langHint,
                phone: cleanPhone,
                dataDir: DATA_DIR,
                aiConfig: aiCfg?.apiKey ? aiCfg : null,
                hfToken: vEngine?.hfToken || '',
              });
              if (stt?.text) {
                effectiveText = stt.text;
                isTranscribedAudio = true;
              }
            }
          }
        } catch (sttErr) {
          console.warn('[wa-audio-stt]', sttErr?.message || sttErr);
        }
      }
    }

    const displayReplyText = isTranscribedAudio
      ? `[Áudio${audioSeconds ? ` ${audioSeconds}s` : ''}] ${effectiveText}`
      : (effectiveText || (mediaType ? `[${mediaType}]` : ''));

    // Check Financial Honeypot (payment claim or receipt image/PDF from a recovered lead)
    const claimCheck = splitCfg.enabled
      ? detectPaymentClaim({ text: effectiveText, mediaType, hasRecentSend: Boolean(recentSend) })
      : { isClaim: false, reason: '' };
    let claimRecord = null;
    if (claimCheck.isClaim) {
      const existingPaid = store.findConfirmedLedgerForPhone(ws.id, keys, splitCfg.attributionHours || 72);
      claimRecord = store.createPaymentClaim(ws.id, {
        phone: cleanPhone,
        pushName,
        replyText: displayReplyText || (mediaType ? `[${mediaType} enviado no WhatsApp]` : ''),
        mediaType: mediaType || 'text',
        sendLogId: recentSend?.id || 0,
        claimedAt: at || new Date().toISOString(),
        status: existingPaid ? 'matched' : 'pending',
        matchedLedgerId: existingPaid?.id || '',
        resolutionNote: existingPaid ? 'Já constava pago no livro-razão' : claimCheck.reason,
      });
    }

    if (ws.autoOptoutEnabled && effectiveText && matchesOptOutKeyword(effectiveText, ws.autoOptoutKeywords)) {
      store.addBlacklistPhones(ws.id, [cleanPhone], `Auto opt-out via WhatsApp: "${String(effectiveText).slice(0, 60)}"`);
      const canceledWh = store.cancelPendingRecoveriesForPhone(ws.id, keys, {
        status: 'canceled_optout',
        error: `Auto opt-out ("${String(effectiveText).slice(0, 40)}")`,
      });
      const canceledCamp = store.cancelQueuedCampaignItemsForPhone(ws.id, keys, 'Auto opt-out via WhatsApp');
      store.insertIncomingReply(ws.id, {
        channelId: channel?.id || '',
        phone: cleanPhone,
        pushName,
        text: displayReplyText,
        mediaType,
        mediaFile: savedMediaFile,
        paymentClaim: Boolean(claimCheck.isClaim),
        actionTaken: 'auto_optout',
        createdAt: at,
      });
      return { actionTaken: 'auto_optout', canceled: canceledWh + canceledCamp, paymentClaim: Boolean(claimCheck.isClaim), claim: claimRecord };
    }

    let canceledWh = 0;
    if (ws.webhookStopOnReply) {
      canceledWh = store.cancelPendingRecoveriesForPhone(ws.id, keys, {
        status: 'canceled_reply',
        error: 'Lead respondeu no WhatsApp (Auto-Stop)',
      });
    }
    const actionTaken = claimCheck.isClaim
      ? (claimRecord?.status === 'matched' ? 'payment_confirmed' : 'payment_claim')
      : (canceledWh > 0 ? 'stopped_cadence' : 'replied');
    const botSched = chatbot
      ? chatbot.scheduleAutoReply({
          workspaceId: ws.id,
          channelId: channel?.id || '',
          cleanPhone,
          pushName,
          text: effectiveText,
          mediaType,
          isTranscribedAudio,
        })
      : { scheduled: false };
    const finalAction = botSched.scheduled && actionTaken === 'replied' ? 'chatbot_scheduled' : actionTaken;
    store.insertIncomingReply(ws.id, {
      channelId: channel?.id || '',
      phone: cleanPhone,
      pushName,
      text: displayReplyText,
      mediaType,
      mediaFile: savedMediaFile,
      paymentClaim: Boolean(claimCheck.isClaim),
      actionTaken: finalAction,
      createdAt: at,
    });
    return {
      actionTaken: finalAction,
      canceled: canceledWh,
      paymentClaim: Boolean(claimCheck.isClaim),
      claim: claimRecord,
      chatbotScheduled: Boolean(botSched.scheduled),
      audioTranscribed: isTranscribedAudio,
      transcript: isTranscribedAudio ? effectiveText : '',
    };
  } catch (err) {
    console.error('[reply-listener]', err?.message || err);
    return { actionTaken: 'error', canceled: 0, paymentClaim: false };
  }
}

let opsAlerts = null;

let chatbot = null;
const waManager = createWhatsAppManager({
  dataDir: DATA_DIR,
  store,
  onIncomingMessage: handleIncomingWhatsAppReply,
  onHumanFromMe: async ({ workspaceId, channel, phone, text = '', mediaType = '', mediaMimetype = '', downloadMedia = null, audioSeconds = 0, audioMimetype = '', downloadAudio = null, at }) => {
    try {
      if (chatbot && typeof chatbot.pauseContact === 'function' && phone) {
        chatbot.pauseContact(workspaceId, phone, 45);
      }
      if (!phone) return;
      let savedMediaFile = '';
      if ((mediaType === 'image' || mediaType === 'sticker') && typeof downloadMedia === 'function') {
        try {
          const buf = await downloadMedia();
          if (buf && buf.length >= 120) {
            const mLow = String(mediaMimetype || '').toLowerCase();
            const ext = mLow.includes('png') ? '.png' : mLow.includes('webp') ? '.webp' : mLow.includes('gif') ? '.gif' : '.jpg';
            savedMediaFile = saveIncomingChatMedia(workspaceId, buf, ext);
          }
        } catch {}
      } else if (mediaType === 'audio' && typeof downloadAudio === 'function') {
        try {
          const buf = await downloadAudio();
          if (buf && buf.length >= 250 && buf.length <= 8 * 1024 * 1024) {
            const mLow = String(audioMimetype || 'audio/ogg').toLowerCase();
            const ext = mLow.includes('mpeg') || mLow.includes('mp3') ? '.mp3' : mLow.includes('mp4') || mLow.includes('m4a') ? '.m4a' : mLow.includes('wav') ? '.wav' : '.ogg';
            savedMediaFile = saveIncomingChatMedia(workspaceId, buf, ext);
          }
        } catch {}
      }
      const cleanText = String(text || '').trim();
      const displayMsg = mediaType === 'audio'
        ? `[Áudio${audioSeconds ? ` ${audioSeconds}s` : ''}]${cleanText ? ` ${cleanText}` : ''}`
        : (cleanText || (mediaType ? `[${mediaType}]` : ''));
      if (displayMsg) {
        store.appendSendLog(workspaceId, {
          channelId: channel?.id || '',
          at: at || new Date().toISOString(),
          phone,
          name: '',
          occasion: 'humano_celular',
          message: displayMsg.slice(0, 1200),
          source: 'phone_human',
          ok: true,
          status: 200,
          response: 'human_from_me_autopause_45m',
          mode: 'chatbot_manual',
          provider: 'whatsapp',
          mediaKind: mediaType || '',
          mediaFile: savedMediaFile,
        });
      }
    } catch {}
  },
  onHistorySync: ({ workspaceId, channel, items = [] }) => {
    try {
      const ws = store.getWorkspaceById(workspaceId);
      if (!ws || !Array.isArray(items) || !items.length) return;
      const existingIn = store.listIncomingReplies(ws.id, 300) || [];
      const existingOut = store.recentSendLogs(ws.id, 300) || [];
      const seen = new Set();
      for (const r of existingIn) {
        seen.add(`in:${String(r.phone || '').slice(-8)}:${String(r.createdAt || '').slice(0, 16)}:${String(r.text || '').slice(0, 40)}`);
      }
      for (const s of existingOut) {
        seen.add(`out:${String(s.phone || '').slice(-8)}:${String(s.at || '').slice(0, 16)}:${String(s.message || '').slice(0, 40)}`);
      }
      for (const it of items) {
        const cleanPhone = normalizePhone(it.phone, ws.phonePrefix || '55') || String(it.phone || '').replace(/\D/g, '');
        if (!cleanPhone) continue;
        const msgText = String(it.text || '').trim() || (it.mediaType ? `[${it.mediaType}]` : '');
        if (!msgText) continue;
        const at = it.at || new Date().toISOString();
        const sig = `${it.fromMe ? 'out' : 'in'}:${cleanPhone.slice(-8)}:${at.slice(0, 16)}:${msgText.slice(0, 40)}`;
        if (seen.has(sig)) continue;
        seen.add(sig);
        if (it.fromMe) {
          store.appendSendLog(ws.id, {
            channelId: channel?.id || '',
            at,
            phone: cleanPhone,
            name: it.pushName || '',
            occasion: 'wa_history_sync',
            message: msgText.slice(0, 1200),
            source: 'wa_sync',
            ok: true,
            status: 200,
            response: 'wa_history_sync',
            mode: 'chatbot_manual',
            provider: 'whatsapp',
            mediaKind: it.mediaType || '',
          });
        } else {
          store.insertIncomingReply(ws.id, {
            channelId: channel?.id || '',
            phone: cleanPhone,
            pushName: it.pushName || '',
            text: msgText.slice(0, 1200),
            mediaType: it.mediaType || '',
            mediaFile: '',
            paymentClaim: false,
            actionTaken: 'wa_sync',
            createdAt: at,
          });
        }
      }
    } catch {}
  },
  onChannelAlert: (ev) => {
    if (!opsAlerts) return;
    const cfg = opsAlerts.getConfig();
    const ws = store.getWorkspaceById(ev.workspaceId);
    const wsLabel = ws ? ws.name : ev.workspaceId;
    if (ev.type === 'soft_ban_suspected') {
      opsAlerts.sendAlert({
        title: 'ALERTA ANTI-BAN · Soft-Ban Silencioso Detectado',
        body: `Conta: ${wsLabel}\nChip: ${ev.channelLabel}\n${ev.reason || 'Taxa de entrega ACK abaixo de 70%'}`,
        throttleKey: `chip_softban:${ev.channelId}`,
        cooldownMs: 30 * 60_000,
        force: true,
      }).catch(() => {});
    } else if ((ev.type === 'chip_disconnected' || ev.type === 'chip_logged_out') && cfg.onChipDisconnect) {
      opsAlerts.sendAlert({
        title: ev.type === 'chip_logged_out' ? 'Chip desconectado (QR expirado)' : 'Chip WhatsApp caiu',
        body: `Conta: ${wsLabel}\nChip: ${ev.channelLabel}\nMotivo: ${ev.reason || 'conexão fechada'}`,
        throttleKey: `chip_drop:${ev.channelId}`,
        cooldownMs: 10 * 60_000,
      }).catch(() => {});
    } else if (ev.type === 'circuit_breaker' && cfg.onCircuitBreaker) {
      opsAlerts.sendAlert({
        title: 'Chip pausado por proteção (circuit-breaker)',
        body: `Conta: ${wsLabel}\nChip: ${ev.channelLabel}\nFalhas seguidas: ${ev.consecutiveFails}\nMotivo: ${ev.reason || 'falhas consecutivas'}`,
        throttleKey: `chip_cb:${ev.channelId}`,
        cooldownMs: 15 * 60_000,
      }).catch(() => {});
    }
  },
});
const sec = createSecurityEngine({ store, waManager });
opsAlerts = createOpsAlertEngine({ store, sec, waManager, adminWorkspaceId: ADMIN_WORKSPACE_ID });
chatbot = createChatbotEngine({
  store,
  resolveWorkspaceAi: (wsId) => resolveWorkspaceAi(wsId),
  generateChatbotReplyWithAI,
  dispatchForWorkspace: (...args) => dispatchForWorkspace(...args),
  readConfig: () => readConfig(),
  checkWorkspaceCanDispatch: (wsId) => {
    const q = store.getSendQuotaState(wsId);
    return { allowed: !q.exceeded, quota: q };
  },
  maybeWrapRecoveryLinks: (...args) => maybeWrapRecoveryLinks(...args),
  saveChatMedia: saveIncomingChatMedia,
  phoneMatchKeys,
});

// ---- Public Base URL Cache & Tracked Link Auto-Wrapper ----
let cachedPublicBaseUrl = String(process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
if (!cachedPublicBaseUrl) {
  cachedPublicBaseUrl = String(store.platformGet('public_base_url')?.value?.url || '').trim().replace(/\/+$/, '');
}

function capturePublicBaseUrl(req) {
  if (process.env.PUBLIC_BASE_URL) return;
  const host = req?.get?.('host');
  if (!host) return;
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const origin = `${proto}://${host}`.replace(/\/+$/, '');
  if (origin && origin !== cachedPublicBaseUrl) {
    cachedPublicBaseUrl = origin;
    try { store.platformSet('public_base_url', { url: origin }); } catch {}
  }
}

function resolvePublicBaseUrl(req = null) {
  if (process.env.PUBLIC_BASE_URL) return String(process.env.PUBLIC_BASE_URL).trim().replace(/\/+$/, '');
  if (req?.get?.('host')) {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    return `${proto}://${req.get('host')}`.replace(/\/+$/, '');
  }
  return cachedPublicBaseUrl;
}

function maybeWrapRecoveryLinks(workspaceId, { text = '', phone = '', name = '', orderRef = '', offerName = '', req = null } = {}) {
  const splitCfg = store.getSplitConfig(workspaceId);
  if (!splitCfg.enabled || !splitCfg.autoTrackLinks || !text) return { text, linksCreated: [] };
  const baseUrl = resolvePublicBaseUrl(req);
  if (!baseUrl) return { text, linksCreated: [] };
  return wrapMessageUrls({ text, workspaceId, phone, name, orderRef, offerName, baseUrl, store });
}

function buildAttributionProof({ sendLog, click, source = '', paidAt = '' }) {
  const parts = [];
  const paidMs = paidAt ? Date.parse(paidAt) : Date.now();
  if (sendLog) {
    const deltaMin = sendLog.at && Number.isFinite(paidMs) ? Math.max(0, Math.round((paidMs - Date.parse(sendLog.at)) / 60_000)) : null;
    const deltaTxt = deltaMin !== null ? (deltaMin < 60 ? ` (${deltaMin}min antes)` : ` (${(deltaMin / 60).toFixed(1)}h antes)`) : '';
    parts.push(`Disparo WA #${sendLog.id}${deltaTxt}`);
  }
  if (click) {
    parts.push(`Clique /r/${click.code} (${click.clicks}x)`);
  }
  if (!parts.length) return `Venda sem disparo prévio na janela (${source || 'origem'})`;
  return `${parts.join(' + ')} → Pago via ${source || 'gateway'}`;
}

function recordPaidConversionIntoLedger(workspaceId, {
  dedupKey,
  source = 'webhook',
  offerName = '',
  phone = '',
  customerName = '',
  orderRef = '',
  currency = '',
  grossAmount = 0,
  rawAmount = '',
  paidAt = '',
  status = 'confirmed',
  forceAttributed = null,
}) {
  const cfg = store.getSplitConfig(workspaceId);
  const cleanPhone = String(phone || '').replace(/\D/g, '');
  const keys = phoneMatchKeys(cleanPhone);
  const paidIso = paidAt || new Date().toISOString();
  const prevSend = store.findRecentSendForAttribution(workspaceId, keys, cfg.attributionHours || 72, paidIso);
  const prevClick = store.findRecentClickForAttribution(workspaceId, keys, cfg.attributionHours || 72, paidIso);
  const attributed = forceAttributed !== null ? Boolean(forceAttributed) : Boolean(prevSend || prevClick);
  const proofNote = buildAttributionProof({ sendLog: prevSend, click: prevClick, source, paidAt: paidIso });

  const res = store.upsertLedgerEntry(workspaceId, {
    dedupKey,
    source,
    offerName,
    phone: cleanPhone,
    customerName,
    orderRef,
    currency: currency || cfg.currency || 'BRL',
    grossAmount: Number(grossAmount || 0),
    status,
    attributed,
    attributedSendLogId: prevSend?.id || 0,
    attributedSendAt: prevSend?.at || '',
    attributedClickId: prevClick?.code || '',
    attributedClickAt: prevClick?.lastClickedAt || '',
    paidAt: paidIso,
    proofNote,
    rawAmount,
  });

  if (status === 'confirmed' && res?.entry?.id) {
    store.matchPendingClaimsForPhone(workspaceId, keys, res.entry.id);
  }
  return { ...res, prevSend, prevClick, attributed };
}

function audit(req, action, target = '', detail = '') {
  try {
    store.appendAuditLog({
      workspaceId: req?.ctx?.workspace?.id || '',
      actorEmail: req?.ctx?.user?.email || '',
      actorRole: req?.ctx?.user?.role || '',
      action,
      target,
      detail,
      ip: req ? extractClientIp(req) : '',
    });
  } catch {}
}

// ---- Multi-Step Cadence Helpers ----
const DEFAULT_CADENCE_STEPS = [
  {
    enabled: true,
    delayMin: 15,
    label: 'Etapa 1 · Lembrete imediato',
    message: '',
    mediaId: '',
  },
  {
    enabled: true,
    delayMin: 360,
    label: 'Etapa 2 · Quebra de objeção (6h)',
    message: '{Oi|Olá|Fala} {{primeiro_nome}}, {{saudacao}}! Vi que {{produto|seu pedido}} ({{valor_pedido|valor_simulado|}}) ainda ficou em aberto aqui. Travou em alguma parte ou quer que eu te mande um novo código agora?',
    mediaId: '',
  },
  {
    enabled: true,
    delayMin: 1440,
    label: 'Etapa 3 · Última chamada (24h)',
    message: '{{primeiro_nome|Oi}}, último aviso sobre {{produto|seu atendimento}}. Se ainda quiser concluir, me responde aqui que eu te ajudo agora.',
    mediaId: '',
  },
];

function getWorkspaceCadence(workspaceId) {
  const saved = store.kvGet(workspaceId, 'webhook_cadence')?.value;
  if (!saved || !Array.isArray(saved.steps) || !saved.steps.length) {
    return {
      enabled: false,
      steps: DEFAULT_CADENCE_STEPS.map((s) => ({ ...s })),
    };
  }
  const steps = saved.steps.slice(0, 3).map((s, idx) => ({
    enabled: Boolean(s.enabled),
    delayMin: Math.min(10080, Math.max(1, Math.round(Number(s.delayMin) || DEFAULT_CADENCE_STEPS[idx]?.delayMin || 60))),
    label: String(s.label || DEFAULT_CADENCE_STEPS[idx]?.label || `Etapa ${idx + 1}`).slice(0, 60),
    message: String(s.message || '').slice(0, 2000),
    mediaId: String(s.mediaId || '').slice(0, 48),
  }));
  while (steps.length < 3) {
    steps.push({ ...DEFAULT_CADENCE_STEPS[steps.length], enabled: false });
  }
  return { enabled: Boolean(saved.enabled), steps };
}

function saveWorkspaceCadence(workspaceId, incoming) {
  if (!incoming || typeof incoming !== 'object') return getWorkspaceCadence(workspaceId);
  const rawSteps = Array.isArray(incoming.steps) ? incoming.steps.slice(0, 3) : DEFAULT_CADENCE_STEPS;
  const steps = rawSteps.map((s, idx) => ({
    enabled: idx === 0 ? true : Boolean(s.enabled),
    delayMin: Math.min(10080, Math.max(1, Math.round(Number(s.delayMin) || DEFAULT_CADENCE_STEPS[idx]?.delayMin || 60))),
    label: String(s.label || DEFAULT_CADENCE_STEPS[idx]?.label || `Etapa ${idx + 1}`).slice(0, 60),
    message: String(s.message || '').slice(0, 2000),
    mediaId: String(s.mediaId || '').slice(0, 48),
  }));
  while (steps.length < 3) {
    steps.push({ ...DEFAULT_CADENCE_STEPS[steps.length], enabled: false });
  }
  const payload = { enabled: Boolean(incoming.enabled), steps };
  store.kvSet(workspaceId, 'webhook_cadence', payload);
  return payload;
}

// ---- Phone & CSV Helpers ----
function normalizePhone(phone, prefix = '55') {
  const s = String(phone || '').replace(/[\uFEFF\u200B-\u200F\u202A-\u202E\u2060]/g, '').trim();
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
  // Brazil 9th-digit normalization (55 + 2-digit DDD + 9 + 8 digits <-> 55 + 2-digit DDD + 8 digits)
  if (digits.startsWith('55') && digits.length === 13 && digits[4] === '9') {
    keys.push(digits.slice(0, 4) + digits.slice(5));
  } else if (digits.startsWith('55') && digits.length === 12 && /^[6-9]/.test(digits[4])) {
    keys.push(digits.slice(0, 4) + '9' + digits.slice(4));
  }
  // Mexico mobile prefix normalization (521 <-> 52)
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
      if (clean && !isLegacyFactoryTemplate(clean)) {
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
  if (saved) {
    const provider = AI_PROVIDERS[saved.provider] ? saved.provider : 'free_auto';
    const meta = AI_PROVIDERS[provider];
    const key = String(saved.apiKey || '').trim();
    if (meta.noKeyRequired || key) {
      return {
        configured: true,
        source: meta.noKeyRequired ? 'free_builtin' : 'platform',
        provider,
        apiKey: meta.noKeyRequired ? '' : key,
        model: String(saved.model || meta.defaultModel).trim() || meta.defaultModel,
        baseUrl: String(saved.baseUrl || meta.baseUrl).trim(),
      };
    }
  }
  const envAi = readEnvAiConfig();
  if (envAi.configured) return { ...envAi, source: 'env' };
  return { ...FREE_BUILTIN_AI_CONFIG };
}

function getMasterAiPublicStatus() {
  const cfg = resolveMasterAiConfig();
  return {
    configured: cfg.configured,
    source: cfg.source,
    provider: cfg.provider,
    model: cfg.model,
    baseUrl: cfg.provider === 'custom' ? cfg.baseUrl : '',
    keyHint: cfg.configured && cfg.apiKey ? maskSecret(cfg.apiKey) : '',
    providers: Object.values(AI_PROVIDERS).map((p) => ({
      id: p.id,
      label: p.label,
      defaultModel: p.defaultModel,
      noKeyRequired: Boolean(p.noKeyRequired),
      freeTier: Boolean(p.freeTier),
      models: p.models,
    })),
  };
}

function saveMasterAiConfig({ provider, apiKey, model, baseUrl }) {
  const prev = store.platformGet('master_ai')?.value || {};
  let prov = AI_PROVIDERS[provider] ? provider : (prev.provider || 'free_auto');
  const incomingKey = apiKey !== undefined ? String(apiKey).trim() : '';
  const cleanKey = incomingKey || (prov === prev.provider ? String(prev.apiKey || '').trim() : '');

  // Auto-correct provider if key prefix unmistakably belongs to another provider
  if (incomingKey && prov !== 'custom') {
    const detected = detectProviderFromApiKey(incomingKey);
    if (detected && detected !== prov) {
      prov = detected;
      model = AI_PROVIDERS[detected].defaultModel;
    }
  }

  const meta = AI_PROVIDERS[prov];
  if (!meta.noKeyRequired && !cleanKey) {
    throw new Error('Informe a API Key mestre da plataforma (ou escolha "IA Grátis Dispatch" que não precisa de chave).');
  }
  const cleanBase = prov === 'custom' ? String(baseUrl || prev.baseUrl || '').trim() : meta.baseUrl;
  if (prov === 'custom' && !cleanBase) throw new Error('Para Custom/Ollama, informe o endpoint OpenAI-compatível.');
  store.platformSet('master_ai', {
    provider: prov,
    apiKey: meta.noKeyRequired ? '' : cleanKey,
    model: String(model || meta.defaultModel).trim() || meta.defaultModel,
    baseUrl: cleanBase,
  });
  return getMasterAiPublicStatus();
}

function resolveWorkspaceAi(workspaceId) {
  const ws = store.getWorkspaceById(workspaceId);
  const quota = store.getAiQuotaState(workspaceId);
  const own = store.kvGet(workspaceId, 'ai_config')?.value;

  // 1. Workspace's own BYOK key (or explicit free_auto selection) takes priority
  if (own) {
    const provider = AI_PROVIDERS[own.provider] ? own.provider : 'groq';
    const meta = AI_PROVIDERS[provider];
    const key = String(own.apiKey || '').trim();
    if (meta.noKeyRequired || key) {
      return {
        configured: true,
        source: meta.noKeyRequired ? 'free_builtin' : 'panel',
        usesQuota: false,
        quotaExceeded: false,
        provider,
        apiKey: meta.noKeyRequired ? '' : key,
        model: String(own.model || meta.defaultModel).trim() || meta.defaultModel,
        baseUrl: String(own.baseUrl || meta.baseUrl).trim(),
        quota,
      };
    }
  }

  // 2. Platform Master AI (IA Inclusa no plano — já vem com IA Grátis Embutida de fábrica)
  if (!ws || ws.aiMode !== 'disabled') {
    const master = resolveMasterAiConfig();
    if (master.configured) {
      if (master.provider === 'free_auto') {
        return {
          ...FREE_BUILTIN_AI_CONFIG,
          model: master.model || FREE_BUILTIN_AI_CONFIG.model,
          quota,
        };
      }
      if (!ws || ws.aiMode === 'included') {
        const exceeded = !quota.unlimited && quota.remaining <= 0;
        if (exceeded) {
          // Quota of paid master key exceeded -> gracefully fall back to built-in free AI
          return {
            ...FREE_BUILTIN_AI_CONFIG,
            quota,
          };
        }
        return {
          configured: true,
          source: 'included',
          usesQuota: true,
          quotaExceeded: false,
          provider: master.provider,
          apiKey: master.apiKey,
          model: master.model,
          baseUrl: master.baseUrl,
          quota,
        };
      }
    }
    return {
      ...FREE_BUILTIN_AI_CONFIG,
      quota,
    };
  }

  return {
    configured: false,
    source: 'none',
    usesQuota: false,
    quotaExceeded: false,
    provider: 'free_auto',
    apiKey: '',
    model: AI_PROVIDERS.free_auto.defaultModel,
    baseUrl: AI_PROVIDERS.free_auto.baseUrl,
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
    keyHint: cfg.source === 'panel' && cfg.apiKey ? maskSecret(cfg.apiKey) : '',
    providers: Object.values(AI_PROVIDERS).map((p) => ({
      id: p.id,
      label: p.label,
      defaultModel: p.defaultModel,
      noKeyRequired: Boolean(p.noKeyRequired),
      freeTier: Boolean(p.freeTier),
      models: p.models,
    })),
  };
}

function assertSafeExternalUrl(rawUrl, label = 'URL', { allowPrivate = false } = {}) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  let u;
  try {
    u = new URL(s);
  } catch {
    throw new Error(`${label} inválida.`);
  }
  if (!['http:', 'https:'].includes(u.protocol)) {
    throw new Error(`${label} deve usar http:// ou https://.`);
  }
  if (allowPrivate) return u.toString();
  const host = String(u.hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host
    || host === 'localhost'
    || host === '0.0.0.0'
    || host === '::1'
    || host === '::'
    || host.endsWith('.local')
    || host.endsWith('.internal')
    || host.endsWith('.localhost')
    || /^127\./.test(host)
    || /^10\./.test(host)
    || /^192\.168\./.test(host)
    || /^169\.254\./.test(host)
    || /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    || /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(host)
    || /^(fc[0-9a-f]{2}:|fd[0-9a-f]{2}:|fe80:)/i.test(host)
  ) {
    throw new Error(`${label} não pode apontar para endereço interno ou local.`);
  }
  return u.toString();
}

function saveWorkspaceAiConfig(workspaceId, { provider, apiKey, model, baseUrl }) {
  const prev = store.kvGet(workspaceId, 'ai_config')?.value || {};
  let prov = AI_PROVIDERS[provider] ? provider : (prev.provider || 'free_auto');
  const incomingKey = apiKey !== undefined ? String(apiKey).trim() : '';
  const cleanKey = incomingKey || (prov === prev.provider ? String(prev.apiKey || '').trim() : '');

  if (incomingKey && prov !== 'custom') {
    const detected = detectProviderFromApiKey(incomingKey);
    if (detected && detected !== prov) {
      prov = detected;
      model = AI_PROVIDERS[detected].defaultModel;
    }
  }

  const meta = AI_PROVIDERS[prov];
  if (!meta.noKeyRequired && prov !== 'custom' && !cleanKey) {
    throw new Error('Informe a API Key do provedor (ou escolha "IA Grátis Dispatch" que funciona sem chave).');
  }
  const rawBase = prov === 'custom' ? String(baseUrl || prev.baseUrl || '').trim() : meta.baseUrl;
  const isAdminWs = workspaceId === ADMIN_WORKSPACE_ID;
  const cleanBase = prov === 'custom' && rawBase ? assertSafeExternalUrl(rawBase, 'Endpoint URL da IA', { allowPrivate: isAdminWs }) : rawBase;
  if (prov === 'custom' && !cleanBase) {
    throw new Error('Para provedor Custom/Ollama, informe a URL do endpoint OpenAI-compatível.');
  }
  store.kvSet(workspaceId, 'ai_config', {
    provider: prov,
    apiKey: meta.noKeyRequired ? '' : cleanKey,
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

// ---- Voice Engine Config & Dynamic Audio Dispatch Helpers ----
function getWorkspaceVoiceEngineConfig(workspaceId) {
  const saved = store.kvGet(workspaceId, 'voice_engine_config')?.value || {};
  const isAdminWs = workspaceId === ADMIN_WORKSPACE_ID;
  const adminSaved = isAdminWs ? saved : (store.kvGet(ADMIN_WORKSPACE_ID, 'voice_engine_config')?.value || {});
  const managedFishKey = String(adminSaved.fishAudioKey || process.env.FISH_AUDIO_API_KEY || '').trim();
  const managedCustomUrl = String(adminSaved.customUrl || process.env.VOICE_CUSTOM_URL || '').trim();
  const managedCustomKey = String(adminSaved.customApiKey || process.env.VOICE_CUSTOM_KEY || '').trim();
  const managedElevenKey = String(adminSaved.elevenLabsKey || process.env.ELEVENLABS_API_KEY || '').trim();
  const managedHfToken = String(adminSaved.hfToken || process.env.HF_TOKEN || '').trim();
  return {
    ...DEFAULT_VOICE_ENGINE_CONFIG,
    ...saved,
    hfToken: String(saved.hfToken || managedHfToken || '').trim(),
    customUrl: String(saved.customUrl || managedCustomUrl || '').trim(),
    customApiKey: String(saved.customApiKey || managedCustomKey || '').trim(),
    elevenLabsKey: String(saved.elevenLabsKey || managedElevenKey || '').trim(),
    fishAudioKey: String(saved.fishAudioKey || managedFishKey || '').trim(),
    // Opt-in only: old installs had fallbackToNeural:true which silently swapped clones for stock Edge voices
    fallbackToNeural: saved.fallbackToNeural === true,
    hideInternalErrors: !isAdminWs,
  };
}

const _workerHealthProbeCache = new Map();
async function probeCinemaWorkerHealth(customUrl) {
  const raw = String(customUrl || '').trim();
  if (!raw) return null;
  let healthUrl = '';
  try {
    const u = new URL(raw);
    healthUrl = `${u.origin}/health`;
  } catch {
    return null;
  }
  const now = Date.now();
  const cached = _workerHealthProbeCache.get(healthUrl);
  if (cached && now - cached.ts < 20_000) return cached.data;
  try {
    const r = await fetch(healthUrl, { signal: AbortSignal.timeout(2500) });
    if (!r.ok) {
      _workerHealthProbeCache.set(healthUrl, { ts: now, data: null });
      return null;
    }
    const j = await r.json().catch(() => null);
    const data = j && j.ok ? { gpu: String(j.gpu || j.device || 'GPU'), model: String(j.model || '') } : null;
    _workerHealthProbeCache.set(healthUrl, { ts: now, data });
    return data;
  } catch {
    _workerHealthProbeCache.set(healthUrl, { ts: now, data: null });
    return null;
  }
}

async function getWorkspaceVoiceEnginePublicStatus(workspaceId, { isAdminOwner = false } = {}) {
  const cfg = getWorkspaceVoiceEngineConfig(workspaceId);
  const ffmpegOk = await hasFfmpeg();
  const ytDlpOk = await hasYtDlp();
  const workerMeta = store.kvGet(ADMIN_WORKSPACE_ID, 'voice_worker_heartbeat')?.value || null;
  const workerLastSeenMs = workerMeta?.seenAt ? Date.parse(workerMeta.seenAt) : 0;
  let workerOnline = Boolean(workerLastSeenMs && Date.now() - workerLastSeenMs < 5 * 60_000 && cfg.customUrl);
  let liveGpu = String(workerMeta?.gpu || '');
  let liveModel = String(workerMeta?.model || '');
  if (!workerOnline && cfg.customUrl) {
    const probed = await probeCinemaWorkerHealth(cfg.customUrl);
    if (probed) {
      workerOnline = true;
      liveGpu = probed.gpu || liveGpu || 'GPU';
      liveModel = probed.model || liveModel || cfg.customModel || 'qwen3-tts-1.7b-cinema-v4';
    }
  }
  if (!isAdminOwner) {
    return {
      engineMode: 'auto_opensource',
      hfTokenHint: '',
      hasHfToken: false,
      customUrl: '',
      customModel: '',
      hasCustomKey: false,
      hasElevenLabsKey: false,
      elevenLabsKeyHint: '',
      hasFishAudioKey: false,
      fishAudioKeyHint: '',
      defaultMicProfile: cfg.defaultMicProfile || 'celular_limpo',
      defaultStyle: cfg.defaultStyle || 'natural',
      defaultLang: cfg.defaultLang || 'auto',
      defaultDeliveryMode: cfg.defaultDeliveryMode || 'audio_plus_links',
      fallbackToNeural: cfg.fallbackToNeural === true,
      ffmpegAvailable: ffmpegOk,
      ytDlpAvailable: ytDlpOk,
      workerOnline,
    };
  }
  return {
    engineMode: cfg.engineMode || 'auto_opensource',
    hfTokenHint: cfg.hfToken ? maskSecret(cfg.hfToken) : '',
    hasHfToken: Boolean(cfg.hfToken),
    customUrl: cfg.customUrl || '',
    customModel: cfg.customModel || 'qwen3-tts-1.7b-cinema-v4',
    hasCustomKey: Boolean(cfg.customApiKey),
    hasElevenLabsKey: Boolean(cfg.elevenLabsKey),
    elevenLabsKeyHint: cfg.elevenLabsKey ? maskSecret(cfg.elevenLabsKey) : '',
    hasFishAudioKey: Boolean(cfg.fishAudioKey),
    fishAudioKeyHint: cfg.fishAudioKey ? maskSecret(cfg.fishAudioKey) : '',
    defaultMicProfile: cfg.defaultMicProfile || 'celular_limpo',
    defaultStyle: cfg.defaultStyle || 'natural',
    defaultLang: cfg.defaultLang || 'auto',
    defaultDeliveryMode: cfg.defaultDeliveryMode || 'audio_plus_links',
    fallbackToNeural: cfg.fallbackToNeural === true,
    ffmpegAvailable: ffmpegOk,
    ytDlpAvailable: ytDlpOk,
    workerOnline,
    workerGpu: workerOnline ? (liveGpu || 'GPU') : '',
    workerModel: workerOnline ? (liveModel || cfg.customModel || 'qwen3-tts-1.7b-cinema-v4') : '',
    workerLastSeenAt: workerMeta?.seenAt || '',
  };
}

function normalizeVoiceId(raw, fallback = 'edge:pt-BR-AntonioNeural') {
  const s = String(raw || '').trim().slice(0, 80);
  if (!s) return fallback;
  if (s.startsWith('vc_')) return `clone:${s}`;
  return s;
}

function normalizeVoiceDispatchOptions(raw, engineCfg = DEFAULT_VOICE_ENGINE_CONFIG) {
  if (!raw || typeof raw !== 'object' || !raw.enabled) {
    return { enabled: false };
  }
  return {
    enabled: true,
    voiceId: normalizeVoiceId(raw.voiceId, 'edge:pt-BR-AntonioNeural'),
    targetLang: String(raw.targetLang || engineCfg.defaultLang || 'auto').trim().slice(0, 20) || 'auto',
    style: VOICE_STYLES[raw.style] ? raw.style : (engineCfg.defaultStyle || 'natural'),
    micProfile: MIC_PROFILES[raw.micProfile] ? raw.micProfile : (engineCfg.defaultMicProfile || 'celular_limpo'),
    autoTranslate: Boolean(raw.autoTranslate),
    speed: Math.max(0.80, Math.min(1.25, Number(raw.speed || 1.0) || 1.0)),
    pitchSemitones: Math.max(-4, Math.min(4, Number(raw.pitchSemitones ?? raw.pitch ?? 0) || 0)),
    exaggeration: raw.exaggeration !== undefined && raw.exaggeration !== '' && raw.exaggeration !== null
      ? Math.max(0.15, Math.min(1.2, Number(raw.exaggeration)))
      : null,
    deliveryMode: ['audio_only', 'audio_plus_links', 'audio_plus_text'].includes(String(raw.deliveryMode))
      ? String(raw.deliveryMode)
      : (engineCfg.defaultDeliveryMode || 'audio_plus_links'),
  };
}

function isPrivateIpAddress(ip) {
  const s = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!s) return true;
  if (s === '::1' || s === '::' || s.startsWith('::ffff:127.') || s.startsWith('::ffff:10.') || s.startsWith('::ffff:192.168.') || s.startsWith('::ffff:169.254.')) return true;
  if (/^::ffff:172\.(1[6-9]|2\d|3[0-1])\./.test(s)) return true;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(s)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(s)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(s)) return true;
  if (/^(fc[0-9a-f]{2}:|fd[0-9a-f]{2}:|fe80:)/i.test(s)) return true;
  return false;
}

async function assertSafeExternalUrlWithDns(rawUrl, label = 'URL') {
  const clean = assertSafeExternalUrl(rawUrl, label);
  if (!clean) return '';
  try {
    const u = new URL(clean);
    const host = String(u.hostname || '').replace(/^\[|\]$/g, '');
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) {
      if (isPrivateIpAddress(host)) throw new Error(`${label} bloqueada (IP privado).`);
      return clean;
    }
    const resolved = await dns.lookup(host, { all: true }).catch(() => []);
    for (const r of resolved) {
      if (isPrivateIpAddress(r.address)) {
        throw new Error(`${label} bloqueada (resolve para IP interno/privado).`);
      }
    }
  } catch (err) {
    if (String(err?.message || '').includes('bloqueada')) throw err;
  }
  return clean;
}

function getWorkspaceFieldMap(workspaceId) {
  const saved = store.kvGet(workspaceId, 'webhook_field_map')?.value;
  if (!saved || typeof saved !== 'object') {
    return { phonePath: '', namePath: '', emailPath: '', eventPath: '', amountPath: '', amountInCents: false, productPath: '', linkPath: '', pixPath: '' };
  }
  return {
    phonePath: String(saved.phonePath || '').trim().slice(0, 120),
    namePath: String(saved.namePath || '').trim().slice(0, 120),
    emailPath: String(saved.emailPath || '').trim().slice(0, 120),
    eventPath: String(saved.eventPath || '').trim().slice(0, 120),
    amountPath: String(saved.amountPath || '').trim().slice(0, 120),
    amountInCents: Boolean(saved.amountInCents),
    productPath: String(saved.productPath || '').trim().slice(0, 120),
    linkPath: String(saved.linkPath || '').trim().slice(0, 120),
    pixPath: String(saved.pixPath || '').trim().slice(0, 120),
  };
}

function saveWorkspaceFieldMap(workspaceId, incoming) {
  const clean = {
    phonePath: String(incoming?.phonePath || '').trim().slice(0, 120),
    namePath: String(incoming?.namePath || '').trim().slice(0, 120),
    emailPath: String(incoming?.emailPath || '').trim().slice(0, 120),
    eventPath: String(incoming?.eventPath || '').trim().slice(0, 120),
    amountPath: String(incoming?.amountPath || '').trim().slice(0, 120),
    amountInCents: Boolean(incoming?.amountInCents),
    productPath: String(incoming?.productPath || '').trim().slice(0, 120),
    linkPath: String(incoming?.linkPath || '').trim().slice(0, 120),
    pixPath: String(incoming?.pixPath || '').trim().slice(0, 120),
  };
  store.kvSet(workspaceId, 'webhook_field_map', clean);
  return clean;
}

function getWorkspaceTrackingOutbound(workspaceId) {
  const saved = store.kvGet(workspaceId, 'tracking_outbound')?.value || {};
  return {
    utmifyEnabled: Boolean(saved.utmifyEnabled),
    utmifyToken: String(saved.utmifyToken || '').trim(),
    utmifyPlatform: String(saved.utmifyPlatform || 'Dispatch').trim().slice(0, 60) || 'Dispatch',
    postbackEnabled: Boolean(saved.postbackEnabled),
    postbackUrl: String(saved.postbackUrl || '').trim(),
    postbackSecret: String(saved.postbackSecret || '').trim(),
    sendOnPaid: saved.sendOnPaid !== false,
    sendOnPending: Boolean(saved.sendOnPending),
    sendOnRefund: saved.sendOnRefund !== false,
    sendOnRecoverySent: saved.sendOnRecoverySent !== false,
  };
}

function getWorkspaceTrackingOutboundPublic(workspaceId) {
  const cfg = getWorkspaceTrackingOutbound(workspaceId);
  const stats = store.kvGet(workspaceId, 'tracking_outbound_stats')?.value || {};
  return {
    utmifyEnabled: cfg.utmifyEnabled,
    utmifyTokenSet: Boolean(cfg.utmifyToken),
    utmifyTokenMasked: cfg.utmifyToken ? maskSecret(cfg.utmifyToken) : '',
    utmifyPlatform: cfg.utmifyPlatform,
    postbackEnabled: cfg.postbackEnabled,
    postbackUrl: cfg.postbackUrl,
    postbackSecretSet: Boolean(cfg.postbackSecret),
    sendOnPaid: cfg.sendOnPaid,
    sendOnPending: cfg.sendOnPending,
    sendOnRefund: cfg.sendOnRefund,
    sendOnRecoverySent: cfg.sendOnRecoverySent,
    stats: {
      sentCount: Number(stats.sentCount || 0),
      lastAt: stats.lastAt || '',
      lastTarget: stats.lastTarget || '',
      lastOk: stats.lastOk ?? null,
      lastStatus: stats.lastStatus || 0,
      lastError: stats.lastError || '',
    },
  };
}

function saveWorkspaceTrackingOutbound(workspaceId, incoming) {
  const prev = getWorkspaceTrackingOutbound(workspaceId);
  const postbackUrlRaw = incoming?.postbackUrl !== undefined ? String(incoming.postbackUrl || '').trim() : prev.postbackUrl;
  const cleanPostbackUrl = postbackUrlRaw ? assertSafeExternalUrl(postbackUrlRaw, 'URL de Postback/Tracking') : '';
  const next = {
    utmifyEnabled: incoming?.utmifyEnabled !== undefined ? Boolean(incoming.utmifyEnabled) : prev.utmifyEnabled,
    utmifyToken: incoming?.clearUtmifyToken
      ? ''
      : (incoming?.utmifyToken && String(incoming.utmifyToken).trim() ? String(incoming.utmifyToken).trim() : prev.utmifyToken),
    utmifyPlatform: incoming?.utmifyPlatform !== undefined
      ? (String(incoming.utmifyPlatform || '').trim().slice(0, 60) || 'Dispatch')
      : prev.utmifyPlatform,
    postbackEnabled: incoming?.postbackEnabled !== undefined ? Boolean(incoming.postbackEnabled) : prev.postbackEnabled,
    postbackUrl: cleanPostbackUrl,
    postbackSecret: incoming?.clearPostbackSecret
      ? ''
      : (incoming?.postbackSecret && String(incoming.postbackSecret).trim() ? String(incoming.postbackSecret).trim() : prev.postbackSecret),
    sendOnPaid: incoming?.sendOnPaid !== undefined ? Boolean(incoming.sendOnPaid) : prev.sendOnPaid,
    sendOnPending: incoming?.sendOnPending !== undefined ? Boolean(incoming.sendOnPending) : prev.sendOnPending,
    sendOnRefund: incoming?.sendOnRefund !== undefined ? Boolean(incoming.sendOnRefund) : prev.sendOnRefund,
    sendOnRecoverySent: incoming?.sendOnRecoverySent !== undefined ? Boolean(incoming.sendOnRecoverySent) : prev.sendOnRecoverySent,
  };
  store.kvSet(workspaceId, 'tracking_outbound', next);
  return getWorkspaceTrackingOutboundPublic(workspaceId);
}

async function fireWorkspaceTrackingOutbound(workspaceId, eventData = {}, { forceTest = false } = {}) {
  const cfg = getWorkspaceTrackingOutbound(workspaceId);
  const results = [];
  const kind = String(eventData.kind || '').toLowerCase(); // paid | pending | refund | recovery_sent | test

  const recordStat = (target, ok, status, error = '') => {
    try {
      const prev = store.kvGet(workspaceId, 'tracking_outbound_stats')?.value || {};
      store.kvSet(workspaceId, 'tracking_outbound_stats', {
        sentCount: Number(prev.sentCount || 0) + (ok ? 1 : 0),
        lastAt: new Date().toISOString(),
        lastTarget: target,
        lastOk: Boolean(ok),
        lastStatus: Number(status || 0),
        lastError: String(error || '').slice(0, 260),
      });
    } catch {}
  };

  // 1. UTMify S2S Order API
  const shouldUtmify = cfg.utmifyEnabled && cfg.utmifyToken && (
    forceTest
    || (kind === 'paid' && cfg.sendOnPaid)
    || (kind === 'pending' && cfg.sendOnPending)
    || (kind === 'refund' && cfg.sendOnRefund)
  );
  if (shouldUtmify) {
    const utmStatus = kind === 'refund' ? 'refunded' : kind === 'pending' ? 'waiting_payment' : 'paid';
    const orderPayload = buildUtmifyOrderPayload({
      orderId: eventData.orderRef || `dsp_${Date.now()}`,
      platform: cfg.utmifyPlatform || 'Dispatch',
      paymentMethod: eventData.paymentMethod || 'pix',
      status: utmStatus,
      customer: {
        name: eventData.name || 'Cliente',
        email: eventData.email || '',
        phone: eventData.phone || '',
        document: eventData.document || '',
      },
      productName: eventData.product || 'Oferta WhatsApp',
      amount: eventData.amountCents !== undefined ? eventData.amountCents : parseMoneyToCents(eventData.amount || 0),
      currency: eventData.currency || 'BRL',
      tracking: eventData.tracking || {},
      isTest: forceTest,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch('https://api.utmify.com.br/api-credentials/orders', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-api-token': cfg.utmifyToken,
        },
        body: JSON.stringify(orderPayload),
      });
      const txt = await res.text().catch(() => '');
      recordStat('utmify', res.ok, res.status, res.ok ? '' : txt.slice(0, 200));
      results.push({ target: 'utmify', ok: res.ok, status: res.status, response: txt.slice(0, 300) });
    } catch (err) {
      const msg = err?.name === 'AbortError' ? 'Timeout 10s' : (err?.message || String(err));
      recordStat('utmify', false, 0, msg);
      results.push({ target: 'utmify', ok: false, status: 0, error: msg });
    } finally {
      clearTimeout(timer);
    }
  }

  // 2. Generic S2S Postback Webhook (n8n, Make, RedTrack, CRM, custom tracking)
  const shouldPostback = cfg.postbackEnabled && cfg.postbackUrl && (
    forceTest
    || (kind === 'paid' && cfg.sendOnPaid)
    || (kind === 'pending' && cfg.sendOnPending)
    || (kind === 'refund' && cfg.sendOnRefund)
    || (kind === 'recovery_sent' && cfg.sendOnRecoverySent)
  );
  if (shouldPostback) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const safeUrl = await assertSafeExternalUrlWithDns(cfg.postbackUrl, 'URL de Postback');
      const headers = { 'Content-Type': 'application/json', 'User-Agent': 'Dispatch-Tracking-Postback/1.0' };
      if (cfg.postbackSecret) {
        headers['X-Dispatch-Secret'] = cfg.postbackSecret;
        headers.Authorization = `Bearer ${cfg.postbackSecret}`;
      }
      const bodyObj = {
        event: forceTest ? 'dispatch.test' : `dispatch.${kind || 'event'}`,
        isTest: Boolean(forceTest),
        timestamp: new Date().toISOString(),
        source: eventData.source || 'dispatch',
        occasion: eventData.occasion || kind,
        phone: eventData.phone || '',
        name: eventData.name || '',
        email: eventData.email || '',
        product: eventData.product || '',
        orderRef: eventData.orderRef || '',
        amount: eventData.amount || '',
        amountCents: eventData.amountCents !== undefined ? eventData.amountCents : parseMoneyToCents(eventData.amount || 0),
        currency: eventData.currency || 'BRL',
        attributedRevenue: Number(eventData.attributedRevenue || 0),
        tracking: eventData.tracking || {},
      };
      const res = await fetch(safeUrl, {
        method: 'POST',
        signal: controller.signal,
        headers,
        body: JSON.stringify(bodyObj),
      });
      const txt = await res.text().catch(() => '');
      recordStat('postback', res.ok, res.status, res.ok ? '' : txt.slice(0, 200));
      results.push({ target: 'postback', ok: res.ok, status: res.status, response: txt.slice(0, 300) });
    } catch (err) {
      const msg = err?.name === 'AbortError' ? 'Timeout 10s' : (err?.message || String(err));
      recordStat('postback', false, 0, msg);
      results.push({ target: 'postback', ok: false, status: 0, error: msg });
    } finally {
      clearTimeout(timer);
    }
  }

  return results;
}

function getWorkspaceWebhookVoice(workspaceId) {
  const saved = store.kvGet(workspaceId, 'webhook_voice')?.value;
  const eng = getWorkspaceVoiceEngineConfig(workspaceId);
  if (!saved || typeof saved !== 'object') {
    return {
      enabled: false,
      voiceId: 'edge:pt-BR-AntonioNeural',
      targetLang: eng.defaultLang || 'auto',
      style: eng.defaultStyle || 'natural',
      micProfile: eng.defaultMicProfile || 'whatsapp_real',
      autoTranslate: false,
      deliveryMode: eng.defaultDeliveryMode || 'audio_plus_links',
      speed: 1.0,
      pitchSemitones: 0,
    };
  }
  return {
    enabled: Boolean(saved.enabled),
    voiceId: String(saved.voiceId || 'edge:pt-BR-AntonioNeural'),
    targetLang: String(saved.targetLang || 'auto'),
    style: VOICE_STYLES[saved.style] ? saved.style : 'natural',
    micProfile: MIC_PROFILES[saved.micProfile] ? saved.micProfile : 'whatsapp_real',
    autoTranslate: Boolean(saved.autoTranslate),
    deliveryMode: ['audio_only', 'audio_plus_links', 'audio_plus_text'].includes(String(saved.deliveryMode))
      ? String(saved.deliveryMode)
      : 'audio_plus_links',
    speed: Math.max(0.80, Math.min(1.25, Number(saved.speed || 1.0) || 1.0)),
    pitchSemitones: Math.max(-4, Math.min(4, Number(saved.pitchSemitones ?? 0) || 0)),
  };
}

function saveWorkspaceWebhookVoice(workspaceId, incoming) {
  if (!incoming || typeof incoming !== 'object') return getWorkspaceWebhookVoice(workspaceId);
  const eng = getWorkspaceVoiceEngineConfig(workspaceId);
  const clean = {
    enabled: Boolean(incoming.enabled),
    voiceId: String(incoming.voiceId || 'edge:pt-BR-AntonioNeural').trim().slice(0, 80) || 'edge:pt-BR-AntonioNeural',
    targetLang: String(incoming.targetLang || eng.defaultLang || 'auto').trim().slice(0, 20) || 'auto',
    style: VOICE_STYLES[incoming.style] ? incoming.style : 'natural',
    micProfile: MIC_PROFILES[incoming.micProfile] ? incoming.micProfile : 'whatsapp_real',
    autoTranslate: Boolean(incoming.autoTranslate),
    deliveryMode: ['audio_only', 'audio_plus_links', 'audio_plus_text'].includes(String(incoming.deliveryMode))
      ? String(incoming.deliveryMode)
      : 'audio_plus_links',
    speed: Math.max(0.80, Math.min(1.25, Number(incoming.speed || 1.0) || 1.0)),
    pitchSemitones: Math.max(-4, Math.min(4, Number(incoming.pitchSemitones ?? 0) || 0)),
  };
  store.kvSet(workspaceId, 'webhook_voice', clean);
  return clean;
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

function sendQuotaBlockMessage(sendQuota) {
  if (sendQuota?.lockMessage) return String(sendQuota.lockMessage);
  if (!Number(sendQuota?.limit || 0)) {
    return 'Sem plano e sem créditos. Escolha um plano ou um pacote para disparar.';
  }
  const ciclo = sendQuota?.cycle === 'daily' ? 'diário' : (sendQuota?.cycle === 'weekly' ? 'semanal' : 'mensal');
  return `Limite ${ciclo} de disparos atingido (${sendQuota?.used || 0}/${sendQuota?.limit || 0}) e sem crédito extra.`;
}

const LEGACY_ART_MAP = {
  '01': '05', '02': '06', '03': '07', '04': '08',
  '05': '09', '06': '10', '07': '01', '08': '02',
  '09': '03', '10': '04', '11': '11', '12': '12',
  '13': '13', '14': '14', '15': '15', '16': '16',
  '17': '17', '18': '18',
};

function normalizeDispatchArtUrl(raw) {
  return String(raw || '').replace(/\/assets\/dispatch-art-([pqrs])?(\d{2})\.webp(?:\?[^#]*)?$/, (_, pfx, n) => {
    const num = pfx === 's' ? n : (LEGACY_ART_MAP[n] || n);
    return `/assets/dispatch-art-s${num}.webp`;
  });
}

const CLIENT_ARTS = [
  '/assets/dispatch-art-duo.webp',
  '/assets/dispatch-art-par.webp',
  '/assets/dispatch-art-oficial.webp',
  ...Array.from({ length: 18 }, (_, i) => `/assets/dispatch-art-s${String(i + 1).padStart(2, '0')}.webp`),
];

const OFFICIAL_ART = {
  bgSrc: '/assets/dispatch-art-oficial.webp',
  fit: 'contain',
  zoom: 100,
  posX: 50,
  posY: 50,
  bright: 100,
  scrim: 14,
  layout: 'split',
  consoleWidth: 0,
  consoleAutoHover: false,
  stageOverlay: 'checker',
};

function lockClientPanelTheme(cfg) {
  const base = cfg && typeof cfg === 'object' && !Array.isArray(cfg) ? cfg : {};
  const savedBg = normalizeDispatchArtUrl(base.bgSrc);
  const bg = CLIENT_ARTS.includes(savedBg) ? savedBg : OFFICIAL_ART.bgSrc;
  const layout = base.layout === 'full' || base.layout === 'wide' || base.layout === 'split' ? base.layout : 'split';
  let consoleWidth = Number(base.consoleWidth);
  if (!Number.isFinite(consoleWidth)) consoleWidth = 0;
  consoleWidth = Math.max(0, Math.min(1120, Math.round(consoleWidth)));
  const clampNum = (n, min, max, fallback) => {
    const v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    return Math.max(min, Math.min(max, Math.round(v)));
  };
  const ALLOWED_LOGO_PRESETS = ['anon-br', 'anon-j', 'hood-anon'];
  const ALLOWED_LOGO_FRAMES = ['tatico', 'losango', 'circulo', 'livre'];
  const logoPreset = ALLOWED_LOGO_PRESETS.includes(base.logoPreset) ? base.logoPreset : 'anon-br';
  const logoFrame = ALLOWED_LOGO_FRAMES.includes(base.logoFrame) ? base.logoFrame : 'tatico';
  const logoSize = clampNum(base.logoSize, 28, 46, 36);
  const stageOverlay = base.stageOverlay === 'checker' ? 'checker' : 'limpo';
  const ALLOWED_FONTS = ['tatico', 'cyber', 'imperial', 'brutal'];
  const ALLOWED_SYMBOLS = ['anon-br', 'bandeira', 'tatico', 'limpo'];
  const ALLOWED_MOTTO_STYLES = ['flag-tricolor', 'flag-faixa', 'flag-gradiente', 'tema', 'mono'];
  const ALLOWED_FLAG_BARS = ['brasil', 'accent', 'off'];
  const fontPack = ALLOWED_FONTS.includes(base.fontPack) ? base.fontPack : 'tatico';
  const symbolPack = ALLOWED_SYMBOLS.includes(base.symbolPack) ? base.symbolPack : 'limpo';
  const mottoStyle = ALLOWED_MOTTO_STYLES.includes(base.mottoStyle) ? base.mottoStyle : 'flag-tricolor';
  const flagBar = ALLOWED_FLAG_BARS.includes(base.flagBar) ? base.flagBar : 'brasil';
  return {
    ...base,
    ...OFFICIAL_ART,
    bgSrc: bg,
    title: 'DISPATCH',
    tag: '',
    motto: base.motto !== undefined ? String(base.motto).trim().slice(0, 40) : 'ORDEM E PROGRESSO',
    logoPreset,
    customLogo: '',
    logoFrame,
    logoSize,
    symbolPack,
    fontPack,
    mottoStyle,
    flagBar,
    layout,
    consoleWidth,
    consoleAutoHover: base.consoleAutoHover === true,
    zoom: clampNum(base.zoom, 70, 150, 100),
    posX: clampNum(base.posX, 0, 100, 50),
    posY: clampNum(base.posY, 0, 100, 50),
    bright: clampNum(base.bright, 30, 125, 100),
    scrim: clampNum(base.scrim, 0, 85, 14),
    stageOverlay,
    stealthMode: base.stealthMode === true,
  };
}

async function dispatchForWorkspace(workspaceId, phone, messageOrPayload, cfg, channelId = '') {
  const sendQuota = store.getSendQuotaState(workspaceId);
  if (sendQuota.exceeded) {
    return {
      ok: false,
      status: 429,
      response: sendQuotaBlockMessage(sendQuota),
      provider: cfg.transport || 'whatsapp',
      channelId: '',
      mediaKind: '',
    };
  }

  const text = typeof messageOrPayload === 'string'
    ? messageOrPayload
    : String(messageOrPayload?.text ?? messageOrPayload?.message ?? '');
  const mediaId = typeof messageOrPayload === 'object' ? String(messageOrPayload?.mediaId || '').trim() : '';
  const inlineMedia = typeof messageOrPayload === 'object' && messageOrPayload?.inlineMedia && Buffer.isBuffer(messageOrPayload.inlineMedia.buffer)
    ? messageOrPayload.inlineMedia
    : null;
  const voiceReq = typeof messageOrPayload === 'object' && messageOrPayload?.voice?.enabled
    ? normalizeVoiceDispatchOptions(messageOrPayload.voice, getWorkspaceVoiceEngineConfig(workspaceId))
    : null;

  let media = inlineMedia;
  let comboVoiceMedia = null;
  let outboundText = text;
  let voiceMeta = null;

  if (!media && mediaId) {
    media = store.getMediaAsset(workspaceId, mediaId, { includeBuffer: true });
    if (!media) {
      return {
        ok: false,
        status: 400,
        response: 'Arquivo de mídia anexado não foi encontrado nesta conta.',
        provider: cfg.transport || 'whatsapp',
        channelId: '',
        mediaKind: '',
      };
    }
  }

  const isComboVisualWithVoice = Boolean(media && media.kind !== 'audio' && voiceReq && voiceReq.enabled && text.trim());
  const isPureGeneratedVoice = Boolean(!media && voiceReq && voiceReq.enabled && text.trim());

  if (isPureGeneratedVoice || isComboVisualWithVoice) {
    try {
      const engineConfig = getWorkspaceVoiceEngineConfig(workspaceId);
      const resolvedVoiceId = normalizeVoiceId(voiceReq.voiceId, 'edge:pt-BR-AntonioNeural');
      const voiceProfile = resolvedVoiceId.startsWith('clone:')
        ? store.getVoiceProfile(workspaceId, resolvedVoiceId, { includeBuffer: true })
        : null;
      if (voiceProfile && workspaceId !== ADMIN_WORKSPACE_ID) {
        const wsObj = store.getWorkspaceById(workspaceId);
        const wsTier = resolvePlanTierLevel({ workspace: wsObj, user: { role: 'client' } });
        if (wsTier < 2) {
          throw new Error('Clonagem de Voz Neural disponível a partir do plano Semanal.');
        }
        const vq = store.getVoiceCloneQuotaState(workspaceId);
        if (vq.exceeded) {
          throw new Error(`Cota mensal de clonagem de voz atingida (${vq.used}/${vq.limit}). Faça upgrade ou aguarde a renovação.`);
        }
      }
      const synth = await synthesizeVoiceMessage({
        text,
        voiceId: resolvedVoiceId,
        voiceProfile,
        targetLang: voiceReq.targetLang,
        style: voiceReq.style,
        micProfile: voiceReq.micProfile,
        autoTranslate: voiceReq.autoTranslate,
        speed: voiceReq.speed,
        pitchSemitones: voiceReq.pitchSemitones,
        exaggeration: voiceReq.exaggeration,
        deliveryMode: voiceReq.deliveryMode,
        engineConfig,
        aiConfig: resolveWorkspaceAi(workspaceId),
        dataDir: DATA_DIR,
        publicBaseUrl: cachedPublicBaseUrl,
      });
      if (synth.cloned && !synth.isFallback && !synth.cached) {
        try { store.incrementVoiceCloneUsage(workspaceId, 1); } catch {}
      }
      voiceMeta = {
        voiceId: synth.voiceId,
        voiceName: synth.voiceName,
        cloned: synth.cloned,
        isFallback: Boolean(synth.isFallback),
        fallbackNote: synth.fallbackNote || '',
        engine: synth.engine,
        engineLabel: synth.engineLabel,
        lang: synth.lang,
        style: synth.style,
        seconds: synth.seconds,
        translated: synth.translated,
        cached: synth.cached,
        spokenScript: synth.spokenScript,
        comboWith: isComboVisualWithVoice ? media.kind : '',
      };
      if (isComboVisualWithVoice) {
        // Combo Funnel: send Image / Video / PDF first (with link or full caption) -> human pause -> 'gravando áudio...' -> PTT Voice Note
        comboVoiceMedia = {
          buffer: synth.buffer,
          mimetype: synth.mimetype,
          seconds: synth.seconds,
          waveform: synth.waveform,
          extraTextAfter: '',
        };
        if (voiceReq.deliveryMode === 'audio_only') {
          outboundText = '';
        } else if (voiceReq.deliveryMode === 'audio_plus_text') {
          outboundText = text;
        } else {
          // audio_plus_links: keep clickable URL cleanly as caption of the photo/video so lead gets [Visual+Link] -> [PTT Voice]
          outboundText = synth.companionText || '';
        }
      } else {
        media = {
          kind: 'audio',
          buffer: synth.buffer,
          mimetype: synth.mimetype,
          filename: `voice-${Date.now()}.${synth.ext}`,
          ptt: true,
          seconds: synth.seconds,
          waveform: synth.waveform,
          simulateRecording: true,
        };
        outboundText = synth.companionText || '';
      }
    } catch (err) {
      return {
        ok: false,
        status: 502,
        response: `Falha ao gerar áudio na voz selecionada: ${err?.message || err}`,
        provider: cfg.transport || 'whatsapp',
        channelId: '',
        mediaKind: isComboVisualWithVoice ? `${media.kind}+audio` : 'audio',
      };
    }
  }

  const effectiveMediaKind = comboVoiceMedia && media ? `${media.kind}+audio` : (media?.kind || '');
  const transport = (cfg.transport || 'whatsapp').toLowerCase();
  const humanPresence = typeof messageOrPayload === 'object' ? messageOrPayload?.humanPresence !== false : true;
  const splitBubbles = typeof messageOrPayload === 'object' ? Boolean(messageOrPayload?.splitBubbles) : false;
  const allowSelf = typeof messageOrPayload === 'object' ? Boolean(messageOrPayload?.allowSelf) : false;
  if (transport === 'whatsapp' || transport === 'baileys') {
    const res = await waManager.sendMessage(
      workspaceId,
      phone,
      { text: outboundText, media, comboVoiceMedia, humanPresence, splitBubbles, allowSelf },
      channelId
    );
    return { ...res, mediaKind: effectiveMediaKind, voiceMeta, sentMediaBuffer: media?.buffer || null, sentMediaFilename: media?.filename || '' };
  }
  if (transport === 'webhook') {
    const body = deepReplace(structuredClone(cfg.webhook.bodyTemplate), phone, outboundText || text);
    const res = await fetch(cfg.webhook.url, {
      method: 'POST',
      headers: cfg.webhook.headers || { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const rText = await res.text();
    return { ok: res.ok, status: res.status, response: rText.slice(0, 2000), provider: 'webhook', channelId: '', mediaKind: effectiveMediaKind, voiceMeta };
  }
  if (transport === 'telegram') {
    const token = cfg.telegram?.botToken;
    if (!token) return { ok: false, status: 0, response: 'telegram.botToken vazio', provider: 'telegram', channelId: '', mediaKind: '' };
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: phone, text: outboundText || text, parse_mode: cfg.telegram.parseMode || undefined }),
      signal: AbortSignal.timeout(15_000),
    });
    const rText = await res.text();
    return { ok: res.ok, status: res.status, response: rText.slice(0, 2000), provider: 'telegram', channelId: '', mediaKind: effectiveMediaKind, voiceMeta };
  }
  return {
    ok: true,
    status: 200,
    response: comboVoiceMedia && voiceMeta
      ? `log-transport: combo ${media.kind} + audio PTT (${voiceMeta.voiceName} · ${voiceMeta.seconds}s)`
      : voiceMeta
        ? `log-transport: audio PTT (${voiceMeta.voiceName} · ${voiceMeta.lang} · ${voiceMeta.seconds}s · ${voiceMeta.engine})`
        : media
          ? `log-transport: queued locally (${media.kind}: ${media.filename})`
          : 'log-transport: queued locally',
    provider: 'log',
    channelId: channelId || 'log',
    mediaKind: effectiveMediaKind,
    voiceMeta,
  };
}

// ---- Persistent Multi-Workspace Campaign Runner ----
const activeRunners = new Map(); // workspaceId -> { campaignId, timer, stop, currentPhone }

function normalizeCampaignRotation(rawRot, channelId = '') {
  const r = rawRot && typeof rawRot === 'object' && !Array.isArray(rawRot) ? rawRot : {};
  let mode = String(r.mode || '').trim().toLowerCase();
  if (!['single', 'alternate_1', 'batch'].includes(mode)) {
    mode = channelId === 'rotate' ? 'alternate_1' : 'single';
  }
  const batchSize = Math.max(2, Math.min(100, Math.round(Number(r.batchSize) || 10)));
  const jitter = r.jitter !== false;
  const channelIds = Array.isArray(r.channelIds)
    ? Array.from(new Set(r.channelIds.map((x) => String(x || '').trim()).filter(Boolean)))
    : [];
  return { mode, batchSize, jitter, channelIds };
}

function computeRotationBlockTarget(rot) {
  if (!rot || rot.mode !== 'batch') return 1;
  const base = Math.max(2, Math.min(100, Math.round(Number(rot.batchSize) || 10)));
  if (!rot.jitter) return base;
  const delta = Math.floor(Math.random() * 5) - 2; // -2 .. +2
  return Math.max(1, base + delta);
}

function selectCampaignChannelForTick(workspaceId, camp, runner, excludeIds = null, targetPhone = '') {
  const rot = normalizeCampaignRotation(camp.ai?.rotation, camp.channelId);
  if (rot.mode === 'single') {
    const chId = camp.channelId && camp.channelId !== 'rotate' ? camp.channelId : '';
    return { channelId: chId, rot, picked: null, nextCh: null, poolCount: 1, pool: [], poolExhausted: false };
  }
  const allStatuses = waManager.listWorkspaceChannelsStatus(workspaceId);
  let scoped = allStatuses;
  if (rot.channelIds.length > 0) {
    const allowedSet = new Set(rot.channelIds);
    // Strict pool: NEVER leak sends into unchecked channels
    scoped = allStatuses.filter((c) => allowedSet.has(c.id));
  }
  if (excludeIds && excludeIds.size > 0) {
    scoped = scoped.filter((c) => !excludeIds.has(c.id));
  }
  const healthy = scoped.filter((c) => c.canSend);
  const readyHealthy = healthy.filter((c) => c.ready);
  const pool = readyHealthy.length ? readyHealthy : healthy;
  if (!pool.length) {
    return { channelId: '', rot, picked: null, nextCh: null, poolCount: 0, pool: [], poolExhausted: true };
  }
  // Lead-Chip Affinity: if lead previously replied on a healthy chip in our selected pool, stick to that chip
  if (targetPhone && typeof store.getLastReplyChannelForPhone === 'function') {
    const affChId = store.getLastReplyChannelForPhone(workspaceId, phoneMatchKeys(targetPhone));
    if (affChId) {
      const affCh = pool.find((c) => c.id === affChId);
      if (affCh) {
        return { channelId: affCh.id, rot, picked: affCh, nextCh: null, poolCount: pool.length, pool, poolExhausted: false, affinityMatched: true };
      }
    }
  }
  if (!runner.rotState) {
    const persisted = store.kvGet(workspaceId, 'campaign_rot_state')?.value;
    if (persisted && persisted.campaignId === camp.id) {
      runner.rotState = {
        poolIndex: Number(persisted.poolIndex || 0),
        currentChannelId: String(persisted.currentChannelId || ''),
        sentInBlock: Number(persisted.sentInBlock || 0),
        blockTarget: Math.max(1, Number(persisted.blockTarget || computeRotationBlockTarget(rot))),
        lastLive: persisted.lastLive || null,
      };
    } else {
      runner.rotState = {
        poolIndex: 0,
        currentChannelId: '',
        sentInBlock: 0,
        blockTarget: computeRotationBlockTarget(rot),
        lastLive: null,
      };
    }
  }
  const st = runner.rotState;
  let curIdx = pool.findIndex((c) => c.id === st.currentChannelId);
  if (curIdx === -1 || st.sentInBlock >= st.blockTarget) {
    const nextIdx = curIdx >= 0 ? (curIdx + 1) % pool.length : (st.poolIndex % pool.length);
    st.poolIndex = nextIdx;
    st.currentChannelId = pool[nextIdx].id;
    st.sentInBlock = 0;
    st.blockTarget = computeRotationBlockTarget(rot);
    curIdx = nextIdx;
  }
  const picked = pool[curIdx];
  const nextCh = pool.length > 1 ? pool[(curIdx + 1) % pool.length] : null;
  st.lastLive = {
    mode: rot.mode,
    batchSize: rot.batchSize,
    jitter: rot.jitter,
    activeChannelId: picked.id,
    activeLabel: picked.label,
    sentInBlock: st.sentInBlock,
    blockTarget: st.blockTarget,
    nextLabel: nextCh ? nextCh.label : '',
    poolCount: pool.length,
  };
  return { channelId: picked.id, rot, picked, nextCh, poolCount: pool.length, pool, poolExhausted: false };
}

function campaignStatusForWorkspace(workspaceId) {
  const camp = store.getLatestCampaign(workspaceId);
  const runner = activeRunners.get(workspaceId);
  if (!camp) {
    return {
      ok: true,
      id: '',
      status: 'idle',
      running: false,
      paused: false,
      scheduled: false,
      scheduledStartAt: '',
      mediaId: '',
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
    status: camp.status,
    running: camp.running && Boolean(runner && runner.campaignId === camp.id && !runner.stop),
    paused: camp.status === 'paused',
    scheduled: camp.status === 'scheduled',
    scheduledStartAt: camp.scheduledStartAt || '',
    mediaId: camp.mediaId || '',
    index: camp.index,
    total: camp.total,
    sent: camp.sent,
    failed: camp.failed,
    intervalSec: camp.intervalSec,
    intervalMaxSec: camp.intervalMaxSec,
    aiEnabled: Boolean(camp.ai?.enabled),
    voiceEnabled: Boolean(camp.voice?.enabled),
    voice: camp.voice || { enabled: false },
    channelId: camp.channelId || '',
    rotation: normalizeCampaignRotation(camp.ai?.rotation, camp.channelId),
    rotationLive: runner && runner.campaignId === camp.id && runner.rotState?.lastLive ? runner.rotState.lastLive : null,
    currentPhone: runner && runner.campaignId === camp.id ? runner.currentPhone : '',
    nextSendAt: camp.running || camp.status === 'scheduled' ? camp.nextSendAt : '',
    lastPhone: camp.lastPhone,
    lastOk: camp.lastOk,
    lastAt: camp.lastAt,
    lastError: camp.lastError,
    startedAt: camp.startedAt,
    remaining: Math.max(0, camp.total - camp.index),
    items: store.getCompactCampaignItems(camp.id),
  };
}

function pauseWorkspaceCampaign(workspaceId) {
  const runner = activeRunners.get(workspaceId);
  if (runner) {
    runner.stop = true;
    if (runner.timer) clearTimeout(runner.timer);
    activeRunners.delete(workspaceId);
  }
  const latest = store.getLatestCampaign(workspaceId);
  if (latest && (latest.status === 'running' || latest.status === 'scheduled')) {
    store.resetStuckSendingItems(latest.id);
    store.updateCampaignRow(latest.id, {
      status: 'paused',
      nextSendAt: '',
    });
  }
}

function resumeWorkspaceCampaign(workspaceId) {
  const latest = store.getLatestCampaign(workspaceId);
  if (!latest || (latest.status !== 'paused' && latest.status !== 'scheduled')) {
    throw new Error('Não há campanha pausada ou agendada para retomar.');
  }
  const nextItem = store.getNextQueuedCampaignItem(latest.id);
  if (!nextItem) {
    store.updateCampaignRow(latest.id, { status: 'completed', nextSendAt: '', finishedAt: new Date().toISOString() });
    throw new Error('Todos os contatos desta campanha já foram processados.');
  }
  store.resetStuckSendingItems(latest.id);
  store.updateCampaignRow(latest.id, { status: 'running', nextSendAt: '' });
  launchWorkspaceCampaignRunner(workspaceId, latest.id, 0);
}

function stopWorkspaceCampaign(workspaceId) {
  const runner = activeRunners.get(workspaceId);
  if (runner) {
    runner.stop = true;
    if (runner.timer) clearTimeout(runner.timer);
    activeRunners.delete(workspaceId);
  }
  const latest = store.getLatestCampaign(workspaceId);
  if (latest && (latest.running || latest.status === 'paused' || latest.status === 'scheduled')) {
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

  // Quiet Hours guard (anti-ban): auto-sleep outside configured BRT business window and auto-resume at opening
  if (camp.ai?.respectQuietHours) {
    const qStart = /^\d{2}:\d{2}$/.test(String(camp.ai?.quietStart || '')) ? camp.ai.quietStart : '08:00';
    const qEnd = /^\d{2}:\d{2}$/.test(String(camp.ai?.quietEnd || '')) ? camp.ai.quietEnd : '21:00';
    const nowDt = new Date();
    const nextAllowedIso = computeScheduledTime({ delayMin: 0, windowStart: qStart, windowEnd: qEnd, now: nowDt, morningJitterMaxMin: 18 });
    if (Date.parse(nextAllowedIso) - nowDt.getTime() > 90_000) {
      store.updateCampaignRow(campaignId, {
        status: 'scheduled',
        scheduledStartAt: nextAllowedIso,
        nextSendAt: nextAllowedIso,
        lastError: `Quiet Hours ativo (${qStart}–${qEnd} BRT) — retomada automática agendada.`,
      });
      if (activeRunners.get(workspaceId) === runner) activeRunners.delete(workspaceId);
      return;
    }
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
  const wrappedCamp = phone && message
    ? maybeWrapRecoveryLinks(workspaceId, {
        text: message,
        phone,
        name: item.name,
        orderRef: item.obs || item.vars?.referencia || item.vars?.pedido || '',
        offerName: item.vars?.oferta || item.vars?.produto || '',
      })
    : { text: message, linksCreated: [] };
  const outboundMessage = wrappedCamp.text;
  let sentDelta = 0;
  let failedDelta = 0;
  let lastOk = false;
  let lastError = '';
  let lastAt = new Date().toISOString();
  let finalPhone = phone || String(item.raw || '');

  // Check blacklist right before sending (in case added while queue was running)
  const blacklisted = phone ? store.isBlacklisted(workspaceId, phone, phoneMatchKeys) : false;

  let skippedInvalidNumber = false;
  if (!phone || (!message && !camp.mediaId) || blacklisted) {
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
    const transportLow = String(cfg.transport || 'whatsapp').toLowerCase();
    const rotPick = (transportLow === 'whatsapp' || transportLow === 'baileys')
      ? selectCampaignChannelForTick(workspaceId, camp, runner, null, phone)
      : { channelId: camp.channelId, rot: normalizeCampaignRotation(camp.ai?.rotation, camp.channelId), picked: null, nextCh: null, poolCount: 1 };
    const tickChannelId = rotPick.channelId || camp.channelId;
    runner.lastChannelId = tickChannelId;

    let numberExistsOnWa = true;
    if (camp.preCheckWa !== false && (transportLow === 'whatsapp' || transportLow === 'baileys')) {
      try {
        const chk = await waManager.checkSingleNumberCached(workspaceId, phone, tickChannelId);
        if (chk.checked && !chk.exists) numberExistsOnWa = false;
      } catch {}
    }

    if (!numberExistsOnWa) {
      skippedInvalidNumber = true;
      lastOk = false;
      lastAt = new Date().toISOString();
      lastError = 'Número não existe no WhatsApp (pulado sem gastar cota)';
      store.updateCampaignItem(item.id, {
        status: 'skipped',
        at: lastAt,
        baseMessage: resolved.baseMessage,
        message,
        source: resolved.source,
        error: lastError,
        aiError: resolved.aiError,
      });
      store.appendSendLog(workspaceId, {
        channelId: tickChannelId,
        at: lastAt,
        phone,
        name: item.name,
        occasion: item.occasion,
        message,
        source: resolved.source,
        ok: false,
        status: 404,
        response: lastError,
        mode: 'auto_skip',
        provider: cfg.transport,
      });
    } else {
    try {
      let activePick = rotPick;
      let result = null;
      const triedChannels = new Set();
      if (activePick.poolExhausted && activePick.rot.mode !== 'single') {
        result = {
          ok: false,
          status: 503,
          response: 'Todos os chips selecionados no rodízio atingiram o teto diário ou estão desconectados.',
          provider: cfg.transport,
        };
      } else {
        const maxFailoverAttempts = activePick.rot.mode === 'single' ? 1 : Math.max(1, Math.min(5, activePick.poolCount || 1));
        for (let attempt = 0; attempt < maxFailoverAttempts; attempt++) {
          const chForAttempt = attempt === 0 ? tickChannelId : activePick.channelId;
          if (chForAttempt) triedChannels.add(chForAttempt);
          result = await dispatchForWorkspace(
            workspaceId,
            phone,
            {
              text: outboundMessage,
              mediaId: camp.mediaId,
              voice: camp.voice?.enabled ? camp.voice : null,
              humanPresence: camp.ai?.humanPresence !== false,
              splitBubbles: Boolean(camp.ai?.splitBubbles),
            },
            cfg,
            chForAttempt
          );
          if (result.ok || (result.status !== 429 && result.status !== 503) || activePick.rot.mode === 'single') {
            break;
          }
          // Intra-tick failover to next healthy chip in the selected pool
          const nextPick = selectCampaignChannelForTick(workspaceId, camp, runner, triedChannels);
          if (!nextPick || nextPick.poolExhausted || !nextPick.channelId) break;
          activePick = nextPick;
        }
      }
      if (!result.ok && (result.status === 429 || result.status === 503 || (result.status === 502 && camp.voice?.enabled))) {
        // Protecao anti-queima de lista: teto diario, circuit-breaker, chip offline ou motor de voz offline pausa a fila mantendo o contato na fila
        const pauseReason = `Pausa automática de segurança: ${String(result.response || 'canal indisponível ou limite atingido')}`;
        store.updateCampaignItem(item.id, { status: 'queued', error: pauseReason });
        store.updateCampaignRow(campaignId, {
          status: 'paused',
          lastPhone: finalPhone,
          lastOk: false,
          lastAt: new Date().toISOString(),
          lastError: pauseReason,
          nextSendAt: '',
        });
        if (activeRunners.get(workspaceId) === runner) activeRunners.delete(workspaceId);
        if (opsAlerts) {
          const wsObj = store.getWorkspaceById(workspaceId);
          opsAlerts.sendAlert({
            title: 'Fila pausada automaticamente (proteção de lista/chip)',
            body: `Conta: ${wsObj ? wsObj.name : workspaceId}\nMotivo: ${pauseReason}`,
            throttleKey: `camp_guard:${workspaceId}`,
            cooldownMs: 15 * 60_000,
          }).catch(() => {});
        }
        return;
      }
      lastOk = Boolean(result.ok);
      lastAt = new Date().toISOString();
      lastError = result.ok ? '' : String(result.response || '');
      if (result.ok) {
        sentDelta = 1;
        if (activePick.rot.mode !== 'single' && runner.rotState && (!activePick.affinityMatched || activePick.channelId === runner.rotState.currentChannelId)) {
          runner.rotState.sentInBlock += 1;
          if (runner.rotState.lastLive) {
            runner.rotState.lastLive.sentInBlock = runner.rotState.sentInBlock;
          }
          try {
            store.kvSet(workspaceId, 'campaign_rot_state', {
              campaignId,
              poolIndex: runner.rotState.poolIndex,
              currentChannelId: runner.rotState.currentChannelId,
              sentInBlock: runner.rotState.sentInBlock,
              blockTarget: runner.rotState.blockTarget,
              lastLive: runner.rotState.lastLive,
            });
          } catch {}
        }
      } else {
        failedDelta = 1;
      }
      const loggedMsg = result.voiceMeta
        ? `[PTT ${result.voiceMeta.voiceName} · ${result.voiceMeta.lang} · ${result.voiceMeta.seconds}s] ${result.voiceMeta.spokenScript || outboundMessage}`
        : (outboundMessage || `[${result.mediaKind || 'mídia'}]`);
      store.updateCampaignItem(item.id, {
        status: result.ok ? 'ok' : 'failed',
        at: lastAt,
        baseMessage: resolved.baseMessage,
        message: loggedMsg,
        source: result.voiceMeta ? 'voice' : resolved.source,
        error: lastError,
        aiError: resolved.aiError,
      });
      store.appendSendLog(workspaceId, {
        channelId: result.channelId || camp.channelId,
        at: lastAt,
        phone,
        name: item.name,
        occasion: item.occasion,
        message: loggedMsg,
        source: result.voiceMeta ? 'voice' : resolved.source,
        ok: lastOk,
        status: result.status,
        response: result.response,
        mode: 'auto',
        provider: result.provider,
        mediaKind: result.mediaKind || '',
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
  }

  runner.currentPhone = '';
  const nextIndex = camp.index + 1;
  const nextSent = camp.sent + sentDelta;
  const nextFailed = camp.failed + failedDelta;

  // Re-check DB status (pauseWorkspaceCampaign sets status = 'paused' cleanly)
  const freshCamp = store.getCampaignById(campaignId);
  const hasMore = Boolean(store.getNextQueuedCampaignItem(campaignId));
  if (runner.stop || !freshCamp || freshCamp.status !== 'running' || !hasMore) {
    const finalStatus = freshCamp?.status === 'paused' ? 'paused' : (runner.stop ? 'stopped' : 'completed');
    store.updateCampaignRow(campaignId, {
      status: finalStatus,
      index: nextIndex,
      sent: nextSent,
      failed: nextFailed,
      lastPhone: finalPhone,
      lastOk,
      lastAt,
      lastError,
      nextSendAt: '',
      finishedAt: finalStatus === 'paused' ? '' : new Date().toISOString(),
    });
    if (activeRunners.get(workspaceId) === runner) activeRunners.delete(workspaceId);
    return;
  }

  // Termometro & freio inteligente de cadencia (respeita temperatura do chip para evitar restricao)
  const useMicroPause = camp.ai?.microPause !== false;
  let thermometerFloor = 0;
  let batchEvery = 15;
  let batchBaseSec = 35;
  let batchSpanSec = 41;
  if (useMicroPause) {
    try {
      const chStatuses = waManager.listWorkspaceChannelsStatus(workspaceId);
      const thermTargetId = (runner.lastChannelId && runner.lastChannelId !== 'rotate')
        ? runner.lastChannelId
        : (camp.channelId && camp.channelId !== 'rotate' ? camp.channelId : '');
      const activeChSt = (thermTargetId
        ? chStatuses.find((c) => c.id === thermTargetId)
        : chStatuses.find((c) => c.ready && c.canSend)) || chStatuses[0];
      const th = activeChSt?.thermometer;
      if (th) {
        if (th.tier === 'em_risco') {
          if (th.sent6h >= 45 && th.replies6h === 0 && (activeChSt.consecutiveFails || 0) >= 2) {
            const brakeMsg = 'Pausa preventiva: 45+ envios recentes sem respostas e com oscilação de entrega. Aguarde antes de retomar.';
            store.updateCampaignRow(campaignId, {
              status: 'paused',
              index: nextIndex,
              sent: nextSent,
              failed: nextFailed,
              lastPhone: finalPhone,
              lastOk,
              lastAt,
              lastError: brakeMsg,
              nextSendAt: '',
            });
            if (activeRunners.get(workspaceId) === runner) activeRunners.delete(workspaceId);
            return;
          }
          thermometerFloor = 32;
          batchEvery = 10;
          batchBaseSec = 95;
          batchSpanSec = 55;
        } else if (th.tier === 'frio' && th.analyzed) {
          thermometerFloor = 22;
          batchEvery = 12;
          batchBaseSec = 70;
          batchSpanSec = 45;
        }
      }
    } catch {}
  }

  const floorSec = Math.max(Number(cfg.minIntervalSec || 5), camp.intervalSec, thermometerFloor);
  const ceilSec = Math.max(floorSec, camp.intervalMaxSec || floorSec);
  // Gaussian-like bell curve jitter (3-sample Irwin-Hall) for organic human pacing
  const bell = (Math.random() + Math.random() + Math.random()) / 3;
  const chosenSec =
    ceilSec > floorSec ? Math.round(floorSec + bell * (ceilSec - floorSec)) : floorSec;
  const breatherSec = (!skippedInvalidNumber && sentDelta > 0 && useMicroPause && nextSent > 0 && nextSent % batchEvery === 0)
    ? (batchBaseSec + Math.round(((Math.random() + Math.random()) / 2) * batchSpanSec))
    : 0;
  const waitMs = skippedInvalidNumber ? 2500 : (chosenSec + breatherSec) * 1000;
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
      if (activeRunners.get(workspaceId) === runner) activeRunners.delete(workspaceId);
    });
  }, waitMs);
}

function launchWorkspaceCampaignRunner(workspaceId, campaignId, initialDelayMs = 0) {
  const prev = activeRunners.get(workspaceId);
  if (prev) {
    prev.stop = true;
    if (prev.timer) clearTimeout(prev.timer);
  }
  const runner = { campaignId, timer: null, stop: false, currentPhone: '', lastChannelId: '', rotState: null };
  activeRunners.set(workspaceId, runner);
  if (initialDelayMs > 0) {
    runner.timer = setTimeout(() => {
      tickWorkspaceCampaign(workspaceId, campaignId).catch(() => {
        if (activeRunners.get(workspaceId) === runner) activeRunners.delete(workspaceId);
      });
    }, initialDelayMs);
  } else {
    tickWorkspaceCampaign(workspaceId, campaignId).catch(() => {
      if (activeRunners.get(workspaceId) === runner) activeRunners.delete(workspaceId);
    });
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

// ---- Universal Webhook Auto-Recovery & Scheduled Campaigns Worker ----
let webhookWorkerBusy = false;
async function processDueWebhookEvents() {
  if (webhookWorkerBusy) return;
  webhookWorkerBusy = true;
  try {
    const nowIso = new Date().toISOString();

    // 1. Launch any scheduled campaigns whose scheduled_start_at has arrived
    const dueCamps = store.getDueScheduledCampaigns(nowIso);
    for (const c of dueCamps) {
      if (activeRunners.has(c.workspaceId)) continue;
      const campWs = store.getWorkspaceById(c.workspaceId);
      if (!campWs) {
        store.updateCampaignRow(c.id, { status: 'paused', nextSendAt: '', lastError: 'Conta removida.' });
        continue;
      }
      if (campWs.id !== ADMIN_WORKSPACE_ID) {
        const campPlan = store.checkWorkspacePlanStatus(campWs);
        if (!campPlan.active) {
          store.updateCampaignRow(c.id, {
            status: 'paused',
            nextSendAt: '',
            lastError: campPlan.reason || 'Plano inativo/vencido — campanha agendada pausada automaticamente.',
          });
          continue;
        }
      }
      store.updateCampaignRow(c.id, { status: 'running', nextSendAt: '' });
      launchWorkspaceCampaignRunner(c.workspaceId, c.id, 0);
    }

    // 2. Process due scheduled webhook events (supports multi-step cadences + media, zero global starvation)
    const due = store.getDueScheduledWebhookEvents(nowIso, 30);
    if (!due.length) return;
    const cfg = readConfig();

    for (const ev of due) {
      const ws = store.getWorkspaceById(ev.workspaceId);
      if (!ws) {
        store.updateWebhookEvent(ev.id, { status: 'skipped_inactive', error: 'Conta removida' });
        continue;
      }
      const planCheck = store.checkWorkspacePlanStatus(ws);
      if (!planCheck.active) {
        store.updateWebhookEvent(ev.id, { status: 'skipped_inactive', error: planCheck.reason || 'Plano inativo/vencido' });
        continue;
      }
      const wsTier = ws.id === ADMIN_WORKSPACE_ID ? 5 : resolvePlanTierLevel({ workspace: ws, user: { role: 'client' } });
      if (wsTier < 2) {
        store.updateWebhookEvent(ev.id, { status: 'skipped_plan', error: 'Webhooks requerem plano Semanal ou superior' });
        continue;
      }
      const quotaCheck = store.getSendQuotaState(ws.id);
      if (quotaCheck.exceeded) {
        store.updateWebhookEvent(ev.id, { status: 'skipped_quota', error: quotaCheck.lockMessage || 'Sem cota de envios disponível' });
        continue;
      }
      if (ev.occasion === 'reembolso') {
        store.updateWebhookEvent(ev.id, { status: 'refunded', error: 'Estorno/reembolso não dispara cobrança' });
        continue;
      }

      if (store.isBlacklisted(ws.id, ev.phone, phoneMatchKeys)) {
        store.updateWebhookEvent(ev.id, { status: 'skipped_blacklist', error: 'Número na blacklist' });
        continue;
      }

      // Apply cooldown only on step 1 (so step 2 & step 3 of the same cadence can fire)
      if (ws.webhookCooldownHours > 0 && Number(ev.stepIndex || 1) <= 1) {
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
      const baseTpl = ev.stepMessage && String(ev.stepMessage).trim()
        ? String(ev.stepMessage).trim()
        : resolveOccasionTemplate(recipient, tpls.default || '', tpls).template;
      const rendered = renderTemplate(baseTpl, recipient);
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

      if (!finalMessage && !ev.mediaId) {
        store.updateWebhookEvent(ev.id, { status: 'failed', error: 'Modelo vazio para esta ocasião' });
        continue;
      }

      const wrappedWh = finalMessage
        ? maybeWrapRecoveryLinks(ws.id, {
            text: finalMessage,
            phone: ev.phone,
            name: ev.name,
            orderRef: ev.orderRef,
            offerName: ev.vars?.oferta || ev.vars?.produto || '',
          })
        : { text: finalMessage, linksCreated: [] };
      const outboundWhMsg = wrappedWh.text;

      const whVoice = ev.voice?.enabled ? ev.voice : getWorkspaceWebhookVoice(ws.id);
      const result = await dispatchForWorkspace(
        ws.id,
        ev.phone,
        { text: outboundWhMsg, mediaId: ev.mediaId || '', voice: !ev.mediaId && whVoice?.enabled ? whVoice : null },
        cfg,
        ''
      );
      const sentAt = new Date().toISOString();
      const whLoggedMsg = result.voiceMeta
        ? `[PTT ${result.voiceMeta.voiceName} · ${result.voiceMeta.lang} · ${result.voiceMeta.seconds}s] ${result.voiceMeta.spokenScript || outboundWhMsg}`
        : (outboundWhMsg || `[${result.mediaKind || 'mídia'}]`);
      if (result.ok) {
        try { store.incrementSendUsage(ws.id, 1); } catch {}
        store.updateWebhookEvent(ev.id, {
          status: 'sent',
          sentAt,
          sentMessage: whLoggedMsg,
          error: '',
          attempts: ev.attempts + 1,
        });
        store.appendSendLog(ws.id, {
          channelId: result.channelId || '',
          at: sentAt,
          phone: ev.phone,
          name: ev.name,
          occasion: ev.occasion,
          message: whLoggedMsg,
          source: result.voiceMeta ? 'voice' : source,
          ok: true,
          status: result.status,
          response: result.response,
          mode: ev.stepTotal > 1 ? `cadencia_${ev.stepIndex}/${ev.stepTotal}` : 'webhook',
          provider: result.provider,
          mediaKind: result.mediaKind || '',
        });
        void fireWorkspaceTrackingOutbound(ws.id, {
          kind: 'recovery_sent',
          source: ev.source,
          occasion: ev.occasion,
          phone: ev.phone,
          name: ev.name,
          email: ev.email,
          product: ev.vars?.produto || ev.vars?.oferta || '',
          orderRef: ev.orderRef,
          amount: ev.amount,
          tracking: ev.vars || {},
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
            message: finalMessage || `[${result.mediaKind || 'mídia'}]`,
            source,
            ok: false,
            status: result.status,
            response: result.response,
            mode: ev.stepTotal > 1 ? `cadencia_${ev.stepIndex}/${ev.stepTotal}` : 'webhook',
            provider: result.provider,
            mediaKind: result.mediaKind || '',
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

function isSameOriginCookieMutation(req) {
  const method = String(req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  const secSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secSite === 'cross-site') return false;
  const origin = String(req.headers.origin || '').trim();
  if (origin) {
    let originHost = '';
    try { originHost = new URL(origin).host.toLowerCase(); } catch { return false; }
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    if (expectedHost && originHost !== expectedHost) return false;
  }
  return true;
}

function setSessionCookie(req, res, token) {
  const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  const maxAgeSec = 30 * 24 * 3600;
  const expiresUtc = new Date(Date.now() + maxAgeSec * 1000).toUTCString();
  const attrs = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Priority=High',
    `Max-Age=${maxAgeSec}`,
    `Expires=${expiresUtc}`,
  ];
  if (isHttps) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req, res) {
  const isHttps = req && (req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https'));
  const attrs = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (isHttps) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function resolveRequestAuth(req) {
  const ip = extractClientIp(req);
  const cookies = parseCookies(req);
  if (cookies[SESSION_COOKIE]) {
    if (!isSameOriginCookieMutation(req)) {
      sec.recordEvent(req, {
        category: 'tamper',
        severity: 'high',
        ruleId: 'CSRF_ORIGIN_BLOCKED',
        score: 90,
        ip,
        payloadSnippet: `Bloqueio CSRF em ${req.method} ${req.path} (origin=${req.headers.origin || 'n/a'} site=${req.headers['sec-fetch-site'] || 'n/a'})`,
        actionTaken: 'blocked',
      });
      return null;
    }
    const ctx = store.getSessionContext(cookies[SESSION_COOKIE], ip);
    if (ctx) {
      const hijack = sec.checkSessionHijack(req, ctx);
      if (hijack.hijacked) return null;
      const cfg = sec.getConfig();
      if (cfg.lockdownMode && ctx.user.role !== 'admin') return null;
      if (ctx.user.role === 'admin') {
        const gate = sec.checkAdminAccessGate(req, ctx.user.email);
        if (!gate.allowed) return null;
      }
      return ctx;
    }
  }
  const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const queryKey = process.env.ALLOW_QUERY_API_KEY === '1' ? req.query.key : '';
  const gotKey = req.header('x-api-key') || req.header('x-panel-token') || queryKey || (bearer.startsWith('dsp_') ? bearer : '') || '';
  if (gotKey) {
    // Canary Token detection (planted trap keys trigger instant critical alarm + auto-ban)
    if (sec.checkCanaryKey(req, gotKey)) {
      return null;
    }
    const ctx = store.getApiKeyContext(gotKey);
    if (ctx) {
      const cfg = sec.getConfig();
      if (cfg.lockdownMode && ctx.user.role !== 'admin') return null;
      if (ctx.user.role === 'admin') {
        const gate = sec.checkAdminAccessGate(req, ctx.user.email);
        if (!gate.allowed) return null;
      } else {
        // Decision 5A: API HTTP + n8n via x-api-key requires Pro plan (tier >= 4)
        const tier = resolvePlanTierLevel(ctx);
        if (tier < 4) {
          ctx.apiPlanBlocked = true;
        }
      }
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
  if (ctx?.apiPlanBlocked) {
    return res.status(403).json({
      ok: false,
      upgradeRequired: true,
      minPlan: 'Pro',
      error: 'A API HTTP + integração n8n estão disponíveis exclusivamente no plano Pro. Faça upgrade na aba Planos.',
    });
  }
  if (!ctx) {
    return res.status(401).json({ ok: false, error: 'Faça login para acessar o painel.' });
  }
  if (ctx.apiPlanBlocked) {
    return res.status(403).json({
      ok: false,
      upgradeRequired: true,
      minPlan: 'Pro',
      error: 'A API HTTP + integração n8n estão disponíveis exclusivamente no plano Pro. Faça upgrade na aba Planos.',
    });
  }
  capturePublicBaseUrl(req);
  req.ctx = ctx;
  if (ctx.accessLocked && ctx.user?.role !== 'admin') {
    const p = String(req.path || req.originalUrl || '');
    const allowedWhenLocked = /^\/v1\/(auth|billing|health|status|theme|panel-config|workspace\/theme)(\/|$)/.test(p);
    if (!allowedWhenLocked) {
      return res.status(402).json({
        ok: false,
        paymentRequired: true,
        lockReason: ctx.lockReason || 'pending_payment',
        error: ctx.lockMessage || 'Escolha um plano ou um pacote de créditos para liberar o painel.',
      });
    }
  }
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
  const quota = store.getSendQuotaState(ws.id);
  const dispatchLocked = ws.id !== ADMIN_WORKSPACE_ID && Boolean(quota.exceeded);
  return {
    id: ws.id,
    name: ws.name,
    slug: ws.slug,
    status: ws.status,
    accessLocked: dispatchLocked,
    lockReason: dispatchLocked ? (quota.lockReason || 'no_balance') : '',
    lockMessage: dispatchLocked ? (quota.lockMessage || '') : '',
    ownerPhone: ws.ownerPhone || '',
    signupPlanHint: ws.signupPlanHint || '',
    aiMode: ws.aiMode,
    aiMonthlyQuota: ws.aiMonthlyQuota,
    monthlySendLimit: ws.monthlySendLimit || 0,
    planExpiresAt: ws.planExpiresAt || '',
    planName: ws.planName || 'Teste',
    planCycle: ['daily', 'weekly', 'monthly'].includes(ws.planCycle) ? ws.planCycle : 'daily',
    creditBalance: Math.max(0, Number(ws.creditBalance || 0)),
    autoPauseExpired: Boolean(ws.autoPauseExpired),
    maxChannels: ws.maxChannels,
    phonePrefix: ws.phonePrefix,
    apiKeyHint: maskSecret(ws.apiKey),
    webhookToken: ws.webhookToken,
    ownerUsername: store.workspaceOwnerLabel(ws.id),
  };
}

// ---- Express App ----
const app = express();
app.disable('x-powered-by');
app.set('etag', false);
app.set('trust proxy', 1);
app.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') {
    const rawHost = String(req.headers.host || '').split(',')[0].trim();
    if (/^www\.[a-z0-9.-]+(?::\d{1,5})?$/i.test(rawHost) && !rawHost.includes('..')) {
      const proto = (req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https')) ? 'https' : 'http';
      const targetHost = rawHost.replace(/^www\./i, '');
      const safePath = String(req.originalUrl || '/').startsWith('/') && !String(req.originalUrl || '/').startsWith('//')
        ? req.originalUrl
        : '/';
      return res.redirect(301, `${proto}://${targetHost}${safePath}`);
    }
  }
  return next();
});
app.use(['/v1', '/health'], (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Vary', 'Cookie, Authorization');
  next();
});
app.use(sec.headersMiddleware);
app.use(sec.banGateMiddleware);
const jsonSmallParser = express.json({
  limit: '512kb',
  verify: (req, _res, buf) => {
    if (buf && buf.length) req.rawBody = buf.toString('utf8');
  },
});
const jsonLargeUploadParser = express.json({
  limit: '34mb',
  verify: (req, _res, buf) => {
    if (buf && buf.length && buf.length <= 2 * 1024 * 1024) req.rawBody = buf.toString('utf8');
  },
});
app.use((req, res, next) => {
  const p = String(req.path || '');
  if (/^\/v1\/(media|messages|campaign|panel-config|admin\/backups|whatsapp|bases|voices|chatbot)(\/|$)/i.test(p)) {
    return jsonLargeUploadParser(req, res, next);
  }
  return jsonSmallParser(req, res, next);
});
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(sec.honeypotAndSensorMiddleware);

app.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send('User-agent: *\nDisallow: /\n');
});

// ---- Public Tracked Recovery Redirect (/r/:code) ----
app.get('/r/:code', (req, res) => {
  const ip = extractClientIp(req);
  if (!sec.checkRateLimit('public_redirect', ip, 80, 60_000).allowed) {
    return res.status(429).type('text/plain').send('Muitas requisições.');
  }
  const code = String(req.params.code || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  if (!code) return res.status(404).type('text/plain').send('Not Found');
  const ua = String(req.headers['user-agent'] || '');
  const isPreviewBot = /(WhatsApp\/|facebookexternalhit|Facebot|Slackbot|TelegramBot|Twitterbot|LinkedInBot|Discordbot|Googlebot|bingbot|Applebot)/i.test(ua);
  const link = store.recordTrackedLinkClick(code, {
    ip,
    userAgent: ua,
    skipCount: isPreviewBot,
  });
  if (!link || !/^https?:\/\//i.test(link.targetUrl)) {
    return res.status(404).type('text/plain').send('Link indisponível.');
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  return res.redirect(302, link.targetUrl);
});

// ---- Public Read-Only Audit Statement (/extrato/:shareToken) ----
app.get('/extrato/:shareToken', (req, res) => {
  const ip = extractClientIp(req);
  if (!sec.checkRateLimit('public_extrato', ip, 30, 60_000).allowed) {
    return res.status(429).type('text/plain').send('Muitas requisições.');
  }
  const cfg = store.getSplitConfigByShareToken(req.params.shareToken);
  if (!cfg) {
    return res.status(404).type('text/plain').send('Extrato indisponível ou link revogado.');
  }
  const ws = store.getWorkspaceById(cfg.workspaceId);
  if (!ws) return res.status(404).type('text/plain').send('Extrato indisponível.');
  const days = [0, 1, 7, 15, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const summary = store.getSplitSummary(ws.id, { days, phoneMatchKeysFn: phoneMatchKeys });
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).type('text/html; charset=utf-8').send(
    renderPublicStatementHtml({ workspaceName: ws.name, summary })
  );
});

// Interactive Decoy Panel telemetry script & beacon endpoint (strict CSP safe, no inline script)
app.get('/sys-core/init.js', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/javascript; charset=utf-8').send(DECOY_TELEMETRY_SCRIPT);
});

app.post('/v1/decoy/telemetry', (req, res) => {
  const ip = extractClientIp(req);
  const rate = sec.checkRateLimit('decoy_telemetry', ip, 8, 60_000);
  if (!rate.allowed) return res.status(204).end();
  const cfg = sec.getConfig();
  const stage = String(req.body?.stage || 'visit').slice(0, 24);
  const fp = req.body?.fp && typeof req.body.fp === 'object' ? req.body.fp : {};
  const enteredUser = String(req.body?.enteredUser || '').trim().slice(0, 120);
  const enteredSecret = String(req.body?.enteredSecret || '').slice(0, 120);

  const isSubmit = stage === 'submit';
  const ruleId = isSubmit ? 'DECOY_CREDENTIAL_TRAP' : 'DECOY_FINGERPRINT_CAPTURED';
  let actionTaken = 'decoy_logged';

  if (isSubmit && cfg.honeypotAutoBan && !sec.isProtectedIp(ip)) {
    actionTaken = 'auto_banned';
    const cached = store.getIpIntelCache(ip);
    const geoSummary = cached ? [cached.country, cached.city, cached.isp].filter(Boolean).join(' · ') : '';
    store.upsertIpBan({
      ip,
      reason: `Intruso capturado no falso painel Admin (${enteredUser || 'sem usuário'})`,
      ruleId,
      source: 'auto',
      score: 100,
      durationHours: cfg.honeypotBanHours,
      geoSummary,
    });
  }

  const fpParts = [
    fp.canvasHash ? `canvas=${fp.canvasHash}` : null,
    fp.gpuRenderer ? `gpu=${String(fp.gpuRenderer).slice(0, 70)}` : null,
    fp.screen ? `tela=${fp.screen}` : null,
    fp.tz ? `tz=${fp.tz}` : null,
    fp.cores ? `cpu=${fp.cores}` : null,
    fp.webdriver ? 'WEBDRIVER=true' : null,
  ].filter(Boolean).join(' | ');

  const snippet = isSubmit
    ? `Digitou user="${enteredUser}" secret="${enteredSecret ? enteredSecret.slice(0, 40) : ''}" · ${fpParts}`
    : `Fingerprint coletado em ${fp.path || '/admin-panel'}: ${fpParts}`;

  sec.recordEvent(req, {
    category: 'honeypot',
    severity: isSubmit ? 'critical' : 'high',
    ruleId,
    score: isSubmit ? 100 : 92,
    ip,
    path: String(fp.path || '/admin-panel').slice(0, 200),
    userEmail: enteredUser,
    payloadSnippet: snippet,
    headersExtra: { machineFingerprint: fp },
    actionTaken,
  });

  return res.json({ ok: true, status: 'pending' });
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

const PUBLIC_DIR = path.join(ROOT, 'public');
const STATIC_COMPRESSED_CACHE = new Map();
const STATIC_TEXT_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

// Zero-dependency Brotli/Gzip pre-compressed RAM cache for static frontend assets (-80% wire size)
app.get(['/', '/index.html', '/styles.css', '/hybrid.css', '/app.js', '/workspace.js', '/voice-studio.js', '/boot-art.js'], (req, res, next) => {
  try {
    const cleanRel = req.path === '/' ? 'index.html' : req.path.replace(/^\/+/, '');
    const ext = path.extname(cleanRel).toLowerCase();
    const mime = STATIC_TEXT_MIME[ext];
    if (!mime) return next();
    const absPath = path.join(PUBLIC_DIR, cleanRel);
    if (!fs.existsSync(absPath)) return next();
    const stat = fs.statSync(absPath);
    const ae = String(req.headers['accept-encoding'] || '');
    const enc = /\bbr\b/i.test(ae) ? 'br' : (/\bgzip\b/i.test(ae) ? 'gzip' : 'identity');
    const cacheKey = `${cleanRel}:${stat.mtimeMs}:${enc}`;
    let entry = STATIC_COMPRESSED_CACHE.get(cacheKey);
    if (!entry) {
      const raw = fs.readFileSync(absPath);
      const buf = enc === 'br'
        ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
        : enc === 'gzip'
          ? zlib.gzipSync(raw, { level: 6 })
          : raw;
      const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}-${enc}"`;
      entry = { buf, etag };
      if (STATIC_COMPRESSED_CACHE.size > 40) STATIC_COMPRESSED_CACHE.clear();
      STATIC_COMPRESSED_CACHE.set(cacheKey, entry);
    }
    res.setHeader('Content-Type', mime);
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('ETag', entry.etag);
    if (ext === '.html') {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    } else if (req.query && req.query.v) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=300');
    }
    if (enc !== 'identity') res.setHeader('Content-Encoding', enc);
    if (req.headers['if-none-match'] === entry.etag) {
      return res.status(304).end();
    }
    res.setHeader('Content-Length', String(entry.buf.length));
    return res.status(200).send(entry.buf);
  } catch {
    return next();
  }
});

app.use('/assets', express.static(path.join(ROOT, 'public', 'assets'), { maxAge: '7d', etag: true, dotfiles: 'deny' }));
app.use(
  express.static(PUBLIC_DIR, {
    dotfiles: 'deny',
    setHeaders(res, filePath) {
      if (/\.html$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      } else if (/\.(css|js)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=300');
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

  const isAdminOwner = ctx.user?.role === 'admin' && !ctx.impersonating?.active;
  return {
    ok: true,
    service: 'dispatch-api',
    version: APP_VERSION,
    authenticated: true,
    transport: cfg.transport,
    workspace: publicWorkspaceSummary(ctx.workspace),
    impersonating: ctx.impersonating || null,
    sendQuota: store.getSendQuotaState(wsId),
    user: ctx.user,
    ai: {
      configured: aiStatus.configured,
      provider: isAdminOwner && aiStatus.configured ? aiStatus.provider : null,
      model: isAdminOwner && aiStatus.configured ? aiStatus.model : null,
      source: isAdminOwner ? aiStatus.source : (aiStatus.configured ? 'managed' : 'none'),
      quota: aiStatus.quota,
      quotaExceeded: aiStatus.quotaExceeded,
    },
    tracking: isAdminOwner
      ? {
          configured: trkStatus.configured,
          baseUrl: trkStatus.baseUrl,
          source: trkStatus.source,
        }
      : {
          configured: false,
          baseUrl: '',
          source: 'none',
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
    return res.status(400).json({ ok: false, error: 'Informe usuário e senha.' });
  }
  const user = store.getUserByLogin(email);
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
    return res.status(fail.banned ? 429 : 401).json({ ok: false, error: `Usuário ou senha incorretos.${extra}` });
  }
  const ws = store.getWorkspaceById(user.workspace_id);
  const planCheck = store.checkWorkspacePlanStatus(ws);
  if (!ws || !planCheck.canLogin) {
    sec.recordEvent(req, {
      category: 'auth_fail',
      severity: 'low',
      ruleId: planCheck.expired ? 'PLAN_EXPIRED_LOGIN' : 'PAUSED_ACCOUNT_LOGIN',
      score: 25,
      ip,
      workspaceId: user.workspace_id,
      userEmail: email,
      actionTaken: 'blocked',
      suppressExternalAlert: true,
    });
    const signupState = ws?.status === 'pending_review' ? 'processing' : ws?.status === 'refused' ? 'refused' : '';
    return res.status(403).json({
      ok: false,
      signupState,
      error: planCheck.reason || 'Esta conta está pausada. Fale com o administrador.',
    });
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
  if (user.role === 'admin') {
    const gate = sec.checkAdminAccessGate(req, email);
    if (!gate.allowed) {
      return res.status(403).json({ ok: false, error: gate.error });
    }
  }

  // 2FA TOTP verification if enabled on account
  if (user.totp_enabled && user.totp_secret) {
    const totpCode = String(req.body?.totpCode || '').trim();
    if (!totpCode) {
      return res.status(200).json({
        ok: false,
        requires2fa: true,
        error: 'Digite o código de 6 dígitos do autenticador (ou código de recuperação).',
      });
    }
    const lastStep = Number(store.kvGet(ws.id, `totp_last_step:${user.id}`)?.value?.step ?? -1);
    const totpRes = verifyTotpCodeWithStep(user.totp_secret, totpCode, { lastUsedStep: lastStep });
    const validTotp = totpRes.valid || store.consumeUserBackupCode(user.id, totpCode);
    if (!validTotp) {
      const fail = sec.recordAuthFailure(req, {
        ruleId: 'TOTP_FAIL',
        userEmail: email,
        payloadSnippet: `Código 2FA inválido para ${email}`,
      });
      return res.status(fail.banned ? 429 : 401).json({
        ok: false,
        requires2fa: true,
        error: fail.banned ? 'IP bloqueado por tentativas inválidas de 2FA.' : 'Código do autenticador inválido, expirado ou já utilizado.',
      });
    }
    if (totpRes.valid) {
      store.kvSet(ws.id, `totp_last_step:${user.id}`, { step: totpRes.step });
    }
  }

  sec.clearAuthFailures(ip);
  const ua = String(req.headers['user-agent'] || '');
  const geo = store.getIpIntelCache(ip);
  const sess = store.createSession(user, {
    ip,
    userAgent: ua,
    deviceLabel: parseDeviceLabel(ua),
    uaFamily: extractUaFamily(ua),
    country: String(req.headers['cf-ipcountry'] || geo?.countryCode || geo?.country || ''),
    asn: String(geo?.asn || ''),
    authMethod: user.totp_enabled ? 'password+2fa' : 'password',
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
    payloadSnippet: `Acesso via e-mail/senha${user.totp_enabled ? ' + 2FA' : ''} (${parseDeviceLabel(ua)})`,
    actionTaken: 'logged',
    acknowledged: true,
    suppressExternalAlert: true,
  });
  return res.json({
    ok: true,
    user: { id: user.id, email: user.email, username: String(user.username || '').trim(), name: user.name, role: user.role, totpEnabled: Boolean(user.totp_enabled), workspaceId: ws.id },
    workspace: publicWorkspaceSummary(ws),
  });
});

app.post('/v1/auth/login-key', (req, res) => {
  const ip = extractClientIp(req);
  const secCfg = sec.getConfig();
  const apiKey = String(req.body?.apiKey || '').trim();

  // Check Canary Token trap BEFORE regular lookup
  if (apiKey && sec.checkCanaryKey(req, apiKey)) {
    return res.status(401).json({ ok: false, error: 'API Key inválida ou conta pausada.' });
  }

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
  if (ctx.user.role === 'admin') {
    const gate = sec.checkAdminAccessGate(req, ctx.user.email);
    if (!gate.allowed) return res.status(403).json({ ok: false, error: gate.error });
  }

  const owner = store.getUserById(ctx.user.id);
  if (owner && owner.role !== 'admin' && Number(owner.login_claimed)) {
    sec.recordEvent(req, {
      category: 'auth_fail',
      severity: 'low',
      ruleId: 'KEY_LOGIN_CLAIMED_BLOCKED',
      score: 15,
      ip,
      workspaceId: ctx.workspace.id,
      userEmail: owner.email,
      payloadSnippet: 'Tentativa de login web com API Key após cadastro de e-mail e senha',
      actionTaken: 'blocked',
      suppressExternalAlert: true,
    });
    return res.status(403).json({
      ok: false,
      error: 'Esta conta já cadastrou e-mail e senha. Entre com usuário e senha (a API Key continua válida apenas para webhooks e integrações).',
    });
  }
  if (owner && owner.totp_enabled && owner.totp_secret) {
    const totpCode = String(req.body?.totpCode || '').trim();
    if (!totpCode) {
      return res.status(200).json({
        ok: false,
        requires2fa: true,
        error: 'Digite o código de 6 dígitos do autenticador para concluir o acesso.',
      });
    }
    const lastStep = Number(store.kvGet(ctx.workspace.id, `totp_last_step:${owner.id}`)?.value?.step ?? -1);
    const totpRes = verifyTotpCodeWithStep(owner.totp_secret, totpCode, { lastUsedStep: lastStep });
    const validTotp = totpRes.valid || store.consumeUserBackupCode(owner.id, totpCode);
    if (!validTotp) {
      const fail = sec.recordAuthFailure(req, { ruleId: 'TOTP_FAIL', userEmail: owner.email, payloadSnippet: 'Código 2FA inválido no login por API Key' });
      return res.status(fail.banned ? 429 : 401).json({
        ok: false,
        requires2fa: true,
        error: fail.banned ? 'IP bloqueado por tentativas inválidas de 2FA.' : 'Código do autenticador inválido, expirado ou já utilizado.',
      });
    }
    if (totpRes.valid) {
      store.kvSet(ctx.workspace.id, `totp_last_step:${owner.id}`, { step: totpRes.step });
    }
  }

  sec.clearAuthFailures(ip);
  const ua = String(req.headers['user-agent'] || '');
  const geo = store.getIpIntelCache(ip);
  if (owner && owner.active) {
    const sess = store.createSession(owner, {
      ip,
      userAgent: ua,
      deviceLabel: parseDeviceLabel(ua),
      uaFamily: extractUaFamily(ua),
      country: String(req.headers['cf-ipcountry'] || geo?.countryCode || geo?.country || ''),
      asn: String(geo?.asn || ''),
      authMethod: owner.totp_enabled ? 'apikey+2fa' : 'apikey',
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
  clearSessionCookie(req, res);
  return res.json({ ok: true });
});

app.post('/v1/auth/register', (req, res) => {
  const ip = extractClientIp(req);
  const secCfg = sec.getConfig();
  const billCfg = getBillingConfig();
  if (billCfg.publicSignupEnabled === false) {
    return res.status(403).json({ ok: false, error: 'Cadastro público desativado no momento. Fale com o suporte.' });
  }
  if (secCfg.lockdownMode) {
    return res.status(403).json({ ok: false, error: 'Painel em manutenção de segurança. Tente novamente em breve.' });
  }

  const botField = String(req.body?.company_code || req.body?.website_url || '').trim();
  if (botField) {
    if (secCfg.honeypotAutoBan && !sec.isProtectedIp(ip)) {
      store.upsertIpBan({
        ip,
        reason: 'Bot capturado no campo isca do cadastro (company_code)',
        ruleId: 'HONEYPOT_SIGNUP_FIELD',
        source: 'auto',
        score: 100,
        durationHours: secCfg.honeypotBanHours,
      });
    }
    return res.status(400).json({ ok: false, error: 'Não foi possível concluir o cadastro.' });
  }

  const rl = sec.checkRateLimit('register_post', ip, 4, 3600_000);
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'Muitos cadastros deste IP. Aguarde alguns minutos.' });
  }

  try {
    const created = store.registerPublicAccount({
      username: req.body?.username || req.body?.name,
      email: req.body?.email,
      password: req.body?.password,
      phone: req.body?.phone,
      planHint: req.body?.planHint,
    });
    capturePublicBaseUrl(req);

    try {
      store.appendAuditLog({
        workspaceId: created.workspace.id,
        actorEmail: created.user.email,
        actorRole: 'client',
        action: 'PUBLIC_SIGNUP',
        target: created.workspace.name,
        detail: `Solicitação em análise · WA ${created.workspace.ownerPhone || '—'}`,
        ip,
      });
    } catch {}

    opsAlerts.sendAlert({
      title: 'Nova solicitação de cadastro',
      body: `Usuário: ${created.workspace.name}\nE-mail: ${created.user.email}\nWhatsApp: ${created.workspace.ownerPhone || '—'}`,
      throttleKey: `signup:${created.workspace.id}`,
      force: true,
    }).catch(() => {});

    if (created.workspace.status === 'pending_payment') {
      const ua = String(req.headers['user-agent'] || '').slice(0, 300);
      const sess = store.createSession(created.user, {
        ip,
        userAgent: ua,
        deviceLabel: parseDeviceLabel(ua),
        uaFamily: extractUaFamily(ua),
        authMethod: 'password',
      });
      setSessionCookie(req, res, sess.token);
      return res.status(201).json({
        ok: true,
        authenticated: true,
        accessLocked: true,
        pendingReview: false,
        signupState: 'ready_for_pix',
        workspace: publicWorkspaceSummary(created.workspace),
        message: 'Conta criada! Escolha seu plano e pague no Pix para liberar na hora.',
      });
    }

    return res.status(201).json({
      ok: true,
      pendingReview: true,
      signupState: 'processing',
      workspace: publicWorkspaceSummary(created.workspace),
      message: 'Cadastro em processamento',
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Falha ao criar conta.' });
  }
});

app.get('/v1/auth/me', (req, res) => {
  const secCfg = sec.getConfig();
  const billCfg = getBillingConfig();
  const ctx = resolveRequestAuth(req);
  if (ctx?.apiPlanBlocked) {
    return res.status(403).json({
      ok: false,
      upgradeRequired: true,
      minPlan: 'Pro',
      error: 'A API HTTP + integração n8n estão disponíveis exclusivamente no plano Pro. Faça upgrade na aba Planos.',
    });
  }
  if (!ctx) {
    return res.json({
      ok: true,
      authenticated: false,
      allowWebKeyLogin: Boolean(secCfg.allowWebKeyLogin),
      publicSignupEnabled: billCfg.publicSignupEnabled !== false,
    });
  }
  if (ctx.authType === 'session') {
    const cookies = parseCookies(req);
    if (cookies[SESSION_COOKIE]) {
      setSessionCookie(req, res, cookies[SESSION_COOKIE]);
    }
  }
  const wsSummary = publicWorkspaceSummary(ctx.workspace);
  const locked = Boolean(ctx.accessLocked && ctx.user?.role !== 'admin');
  return res.json({
    ok: true,
    authenticated: true,
    authType: ctx.authType,
    allowWebKeyLogin: Boolean(secCfg.allowWebKeyLogin),
    publicSignupEnabled: billCfg.publicSignupEnabled !== false,
    accessLocked: locked,
    lockReason: locked ? (ctx.lockReason || wsSummary.lockReason || 'pending_payment') : '',
    lockMessage: locked ? (ctx.lockMessage || wsSummary.lockMessage || '') : '',
    impersonating: ctx.impersonating || null,
    user: ctx.user,
    workspace: {
      ...wsSummary,
      apiKey: locked ? '' : ctx.workspace.apiKey,
    },
    aiQuota: store.getAiQuotaState(ctx.workspace.id),
    sendQuota: store.getSendQuotaState(ctx.workspace.id),
  });
});

// ---- 2FA (TOTP Authenticator) Endpoints ----
app.get('/v1/auth/2fa/status', requireAuth, (req, res) => {
  const u = store.getUserById(req.ctx.user.id);
  if (!u) return res.status(404).json({ ok: false, error: 'Usuário não encontrado.' });
  let backupRemaining = 0;
  try { backupRemaining = JSON.parse(u.totp_backup_codes_json || '[]').length; } catch {}
  return res.json({ ok: true, enabled: Boolean(u.totp_enabled), backupRemaining });
});

app.post('/v1/auth/2fa/setup', requireAuth, async (req, res) => {
  try {
    const u = store.getUserById(req.ctx.user.id);
    if (!u) return res.status(404).json({ ok: false, error: 'Usuário não encontrado.' });
    const secret = generateTotpSecret(20);
    // Keep active 2FA secret intact until the new setup is confirmed via /2fa/verify
    store.kvSet(req.ctx.workspace.id, `totp_pending:${u.id}`, { secret, createdAt: Date.now() });
    if (!u.totp_enabled) {
      store.setUserTotpSecret(u.id, secret);
    }
    const otpauthUrl = buildOtpAuthUri({ secret, accountName: u.email, issuer: 'Dispatch' });
    const qrDataUrl = await qrcode.toDataURL(otpauthUrl);
    return res.json({ ok: true, secret, otpauthUrl, qrDataUrl });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/auth/2fa/verify', requireAuth, (req, res) => {
  const code = String(req.body?.code || '').trim();
  const u = store.getUserById(req.ctx.user.id);
  const pending = store.kvGet(req.ctx.workspace.id, `totp_pending:${u?.id || ''}`)?.value;
  const candidateSecret = pending?.secret || u?.totp_secret || '';
  if (!u || !candidateSecret) {
    return res.status(400).json({ ok: false, error: 'Inicie a configuração do 2FA primeiro.' });
  }
  const chk = verifyTotpCodeWithStep(candidateSecret, code);
  if (!chk.valid) {
    return res.status(400).json({ ok: false, error: 'Código inválido. Confira o relógio do celular e tente novamente.' });
  }
  if (pending?.secret) {
    store.setUserTotpSecret(u.id, pending.secret);
    store.kvSet(req.ctx.workspace.id, `totp_pending:${u.id}`, null);
  }
  store.kvSet(req.ctx.workspace.id, `totp_last_step:${u.id}`, { step: chk.step });
  const backupCodes = generateBackupCodes(6);
  const hashes = backupCodes.map((c) => sha256Hex(c));
  store.enableUserTotp(u.id, hashes);
  audit(req, '2FA_ENABLED', u.email, 'Autenticação 2FA TOTP ativada na conta');
  return res.json({ ok: true, enabled: true, backupCodes });
});

app.post('/v1/auth/2fa/disable', requireAuth, (req, res) => {
  const password = String(req.body?.password || '');
  const code = String(req.body?.code || '').trim();
  const u = store.getUserById(req.ctx.user.id);
  if (!u) return res.status(404).json({ ok: false, error: 'Usuário não encontrado.' });
  if (!verifyPassword(password, u.password_hash)) {
    return res.status(400).json({ ok: false, error: 'Senha atual incorreta.' });
  }
  if (u.totp_enabled && u.totp_secret) {
    if (!code) {
      return res.status(400).json({ ok: false, error: 'Informe o código 2FA do autenticador (ou um código de reserva) para desativar.' });
    }
    const lastStep = Number(store.kvGet(req.ctx.workspace.id, `totp_last_step:${u.id}`)?.value?.step ?? -1);
    const totpRes = verifyTotpCodeWithStep(u.totp_secret, code, { lastUsedStep: lastStep });
    const ok = totpRes.valid || store.consumeUserBackupCode(u.id, code);
    if (!ok) return res.status(400).json({ ok: false, error: 'Código 2FA inválido ou já utilizado.' });
    if (totpRes.valid) store.kvSet(req.ctx.workspace.id, `totp_last_step:${u.id}`, { step: totpRes.step });
  }
  store.disableUserTotp(u.id);
  store.kvSet(req.ctx.workspace.id, `totp_pending:${u.id}`, null);
  audit(req, '2FA_DISABLED', u.email, 'Autenticação 2FA desativada');
  return res.json({ ok: true, enabled: false });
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

app.post('/v1/auth/update-email', requireAuth, (req, res) => {
  try {
    const newEmail = String(req.body?.email || '').trim().toLowerCase();
    const updated = store.updateUserEmail(req.ctx.user.id, newEmail);
    audit(req, 'EMAIL_UPDATED', updated, 'E-mail de login atualizado pelo usuário');
    return res.json({ ok: true, email: updated });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Erro ao atualizar e-mail.' });
  }
});

// Password Recovery (self-service 6-digit code via own connected WhatsApp / admin alert + reset token)
app.post('/v1/auth/forgot-password', async (req, res) => {
  try {
    const ip = extractClientIp(req);
    const rl = sec.checkRateLimit('forgot_pw', ip, 5, 15 * 60_000);
    if (!rl.allowed) {
      return res.status(429).json({ ok: false, error: 'Muitas tentativas. Aguarde alguns minutos.' });
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return res.status(400).json({ ok: false, error: 'Informe um e-mail válido.' });
    }
    const genericMsg = 'Se este e-mail estiver cadastrado, enviamos o código de 6 dígitos (no WhatsApp conectado da conta e para o administrador).';
    const user = store.getUserByEmail(email);
    if (!user || !user.active) {
      return res.json({ ok: true, message: genericMsg });
    }
    const reset = store.createPasswordReset(user.id, user.workspace_id, user.email, 30);
    const baseUrl = resolvePublicBaseUrl(req);
    const resetUrl = baseUrl ? `${baseUrl}/?resetToken=${encodeURIComponent(reset.token)}` : '';
    let deliveredVia = 'admin';

    try {
      const waRes = await waManager.sendSelfTest(user.workspace_id, {
        text: `*DISPATCH* · Código de recuperação: *${reset.code}*\nVálido por 30 minutos.${resetUrl ? `\nLink direto: ${resetUrl}` : ''}`,
      });
      if (waRes.ok) deliveredVia = 'whatsapp';
    } catch {}

    opsAlerts.sendAlert({
      title: 'Pedido de recuperação de senha',
      body: `E-mail: ${user.email}\nCódigo (30 min): ${reset.code}${resetUrl ? `\nLink: ${resetUrl}` : ''}\nEnviado no WA do cliente: ${deliveredVia === 'whatsapp' ? 'Sim' : 'Não (chip offline)'}`,
      throttleKey: `pwreset:${user.id}`,
      cooldownMs: 60_000,
    }).catch(() => {});

    return res.json({
      ok: true,
      message: genericMsg,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || 'Erro ao iniciar recuperação de senha.' });
  }
});

app.post('/v1/auth/reset-password', (req, res) => {
  const ip = extractClientIp(req);
  const rl = sec.checkRateLimit('reset_pw', ip, 10, 15 * 60_000);
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'Muitas tentativas. Aguarde alguns minutos.' });
  }
  try {
    const result = store.consumePasswordReset({
      email: req.body?.email,
      code: req.body?.code,
      token: req.body?.token,
      newPassword: req.body?.newPassword,
    });
    return res.json({ ok: true, email: result.email, message: 'Senha alterada com sucesso. Já pode entrar.' });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Falha ao redefinir senha.' });
  }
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
  if (typeof store.revokeOtherUserSessions === 'function') {
    store.revokeOtherUserSessions(user.id, req.ctx.sessionHash || '');
  }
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

app.post('/v1/auth/claim-login', requireAuth, (req, res) => {
  if (req.ctx.impersonating?.active) {
    return res.status(403).json({ ok: false, error: 'Saia do modo suporte antes de gravar o acesso do cliente.' });
  }
  if (req.ctx.user.role !== 'client' || req.ctx.user.id === 'api') {
    return res.status(403).json({ ok: false, error: 'Esta conta já tem acesso próprio.' });
  }
  const email = String(req.body?.email || '').trim();
  const password = String(req.body?.password || '');
  try {
    const user = store.claimUserLogin(req.ctx.user.id, email, password);
    sec.recordEvent(req, {
      category: 'auth_ok',
      severity: 'info',
      ruleId: 'LOGIN_CLAIMED',
      score: 0,
      workspaceId: req.ctx.workspace.id,
      userEmail: user.email,
      payloadSnippet: 'Cliente gravou e-mail e senha depois da chave',
      actionTaken: 'logged',
      acknowledged: true,
      suppressExternalAlert: true,
    });
    return res.json({ ok: true, user });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Não foi possível gravar o acesso.' });
  }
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
  const ownsArt = ctx.user.role === 'admin' && !ctx.impersonating?.active;
  const saved = store.kvGet(wsId, 'panel_theme');
  const rawCfg = saved?.value || null;
  const config = rawCfg && typeof rawCfg === 'object' && !Array.isArray(rawCfg)
    ? { ...rawCfg, bgSrc: normalizeDispatchArtUrl(rawCfg.bgSrc) }
    : rawCfg;
  return res.json({ ok: true, config: ownsArt ? config : lockClientPanelTheme(config), artLocked: !ownsArt });
});

app.post('/v1/panel-config', requireAuth, (req, res) => {
  try {
    const incoming = req.body?.config;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      return res.status(400).json({ ok: false, error: 'config invalida' });
    }
    const ownsArt = req.ctx.user.role === 'admin' && !req.ctx.impersonating?.active;
    const stored = ownsArt ? { ...incoming, bgSrc: normalizeDispatchArtUrl(incoming.bgSrc) } : lockClientPanelTheme(incoming);
    if (JSON.stringify(stored).length > 3_500_000) {
      return res.status(413).json({ ok: false, error: 'imagem ou config grande demais (max 3MB)' });
    }
    const savedAt = store.kvSet(req.ctx.workspace.id, 'panel_theme', stored);
    return res.json({ ok: true, savedAt, artLocked: !ownsArt });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

// ---- Multi-WhatsApp Endpoints ----
app.get('/v1/whatsapp/channels', requireAuth, async (req, res) => {
  try {
    const wsId = req.ctx.workspace.id;
    const channels = waManager.listWorkspaceChannelsStatus(wsId);
    return res.json({ ok: true, maxChannels: req.ctx.workspace.maxChannels, channels });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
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

app.post('/v1/whatsapp/channels/:id/pairing-code', requireAuth, async (req, res) => {
  try {
    const ws = req.ctx.workspace;
    const cfg = readConfig();
    const rawPhone = String(req.body?.phone || '').trim();
    const phone = normalizePhone(rawPhone, ws.phonePrefix || cfg.phoneCountryPrefix);
    if (!phone || phone.length < 10) {
      return res.status(400).json({ ok: false, error: 'Informe o número do WhatsApp com DDI + DDD (ex: 5511999999999).' });
    }
    const result = await waManager.requestPairingCode(ws.id, req.params.id, phone);
    audit(req, 'CHANNEL_PAIRING_CODE', req.params.id, `Código de pareamento 8 dígitos gerado para ${phone}`);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Falha ao gerar código de pareamento.' });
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
    audit(req, 'CHANNEL_DELETED', removed.label, `Canal ${removed.id} removido`);
    return res.json({ ok: true, channels: waManager.listWorkspaceChannelsStatus(req.ctx.workspace.id) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

// Channel daily cap + circuit-breaker + proxy + warmup ramp settings & health reset
app.patch('/v1/whatsapp/channels/:id/settings', requireAuth, async (req, res) => {
  try {
    const prev = store.getChannelById(req.ctx.workspace.id, req.params.id);
    if (!prev) return res.status(404).json({ ok: false, error: 'Canal não encontrado.' });
    const incomingProxy = req.body?.proxyUrl !== undefined ? String(req.body.proxyUrl || '').trim() : undefined;
    if (incomingProxy && incomingProxy !== (prev.proxyUrl || '') && resolvePlanTierLevel(req.ctx) < 4) {
      return res.status(403).json({
        ok: false,
        upgradeRequired: true,
        minPlan: 'Pro',
        error: 'Proxy dedicado por chip está disponível exclusivamente no plano Pro. Faça upgrade na aba Planos.',
      });
    }
    const ch = store.updateChannelSettings(req.ctx.workspace.id, req.params.id, {
      label: req.body?.label,
      dailyLimit: req.body?.dailyLimit,
      circuitBreakerMax: req.body?.circuitBreakerMax,
      proxyUrl: req.body?.proxyUrl,
      warmupEnabled: req.body?.warmupEnabled,
      warmupReset: Boolean(req.body?.warmupReset),
      resetHealth: Boolean(req.body?.resetHealth),
    });
    const proxyChanged = (prev.proxyUrl || '') !== (ch.proxyUrl || '');
    if (proxyChanged) {
      await waManager.restartChannel(req.ctx.workspace.id, ch.id);
    }
    audit(req, 'CHANNEL_SETTINGS', ch.label, `Teto=${ch.dailyLimit}/dia, breaker=${ch.circuitBreakerMax}, warmup=${ch.warmupEnabled}, proxy=${Boolean(ch.proxyUrl)}, reset=${Boolean(req.body?.resetHealth)}`);
    return res.json({
      ok: true,
      proxyRestarted: proxyChanged,
      channel: waManager.getChannelStatus(ch),
      channels: waManager.listWorkspaceChannelsStatus(req.ctx.workspace.id),
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

// Live Chip Thermometer Probe (groups, profile, Business, history age + 7d telemetry)
app.post('/v1/whatsapp/channels/:id/analyze', requireAuth, async (req, res) => {
  try {
    const wsId = req.ctx.workspace.id;
    let status = await waManager.analyzeChannel(wsId, req.params.id);
    let applied = false;
    if (req.body?.applyRecommended && status?.thermometer?.recommended) {
      const rec = status.thermometer.recommended;
      const updated = store.updateChannelSettings(wsId, req.params.id, {
        dailyLimit: rec.dailyLimit,
        warmupEnabled: rec.warmupEnabled,
      });
      status = waManager.getChannelStatus(updated);
      applied = true;
      audit(req, 'CHANNEL_THERMOMETER_APPLIED', updated.label, `Tier=${status.thermometer?.tierLabel}, score=${status.thermometer?.score}, teto=${rec.dailyLimit}`);
    } else {
      audit(req, 'CHANNEL_ANALYZED', status.label, `Tier=${status.thermometer?.tierLabel}, score=${status.thermometer?.score}`);
    }
    return res.json({
      ok: true,
      applied,
      channel: status,
      channels: waManager.listWorkspaceChannelsStatus(wsId),
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

// ---- Chatbot Auto-Reply (Niche + Scraped Page URL) ----
app.get('/v1/chatbot/config', requireAuth, (req, res) => {
  const wsId = req.ctx.workspace.id;
  return res.json({
    ok: true,
    config: chatbot.getConfig(wsId),
    stats: chatbot.countStats24h(wsId),
  });
});

function resolvePlanTierLevel(ctx) {
  if (!ctx) return 0;
  const isAdminOwner = ctx.user?.role === 'admin' && !ctx.impersonating?.active;
  if (isAdminOwner) return 5;
  const ws = ctx.workspace || {};
  if (ws.id === ADMIN_WORKSPACE_ID) return 5;
  const raw = String(ws.planName || '').trim().toLowerCase();
  const limit = Number(ws.monthlySendLimit || 0);
  if (ws.status === 'pending_payment' || ws.status === 'pending_review' || ws.status === 'paused') return 0;
  if (limit === 0 && ws.status === 'active' && !raw.includes('aguard') && !raw.includes('analise') && !raw.includes('análise')) return 5;
  if (raw.includes('pro') || Number(ws.maxChannels || 0) >= 999 || limit >= 2500) return 4;
  if (raw.includes('mensal') || limit >= 800) return 3;
  if (raw.includes('seman') || limit >= 250) return 2;
  if (raw.includes('teste') || raw.includes('test')) return 1;
  // Safe conservative default: unknown/custom low-tier plan NEVER escalates to Pro VIP
  return 1;
}

app.post('/v1/chatbot/config', requireAuth, async (req, res) => {
  try {
    const wsId = req.ctx.workspace.id;
    const incomingCfg = req.body?.config || req.body || {};
    if (resolvePlanTierLevel(req.ctx) < 2 && incomingCfg.enabled) {
      return res.status(403).json({
        ok: false,
        upgradeRequired: true,
        minPlan: 'Semanal',
        error: 'O Chatbot 24h está disponível a partir do plano Semanal. Faça upgrade na aba Planos.',
      });
    }
    const refreshUrl = Boolean(req.body?.refreshUrl);
    const { config, urlWarning } = await chatbot.saveConfig(wsId, incomingCfg, { refreshUrl });
    audit(req, 'CHATBOT_UPDATED', config.enabled ? 'ativo' : 'pausado', `nicho=${config.niche}, url=${config.pageUrl || 'sem-url'}`);
    return res.json({
      ok: true,
      config,
      urlWarning,
      stats: chatbot.countStats24h(wsId),
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/chatbot/test', requireAuth, async (req, res) => {
  try {
    const wsId = req.ctx.workspace.id;
    const sampleMessage = String(req.body?.sampleMessage || '').trim();
    if (!sampleMessage) {
      return res.status(400).json({ ok: false, error: 'Digite uma pergunta de exemplo do cliente para simular.' });
    }
    const leadName = String(req.body?.leadName || 'Carlos').trim().slice(0, 40);
    const draftCfg = req.body?.config && typeof req.body.config === 'object' ? req.body.config : null;
    const out = await chatbot.synthesizeReply(wsId, {
      leadName,
      leadMessage: sampleMessage,
      timeline: [],
      overrideConfig: draftCfg,
    });
    if (!out.ok) {
      return res.status(422).json({ ok: false, error: out.error || 'Não foi possível simular a resposta.' });
    }
    return res.json({
      ok: true,
      reply: out.reply,
      provider: out.provider,
      model: out.model,
      latencyMs: out.latencyMs,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/chatbot/test-audio', requireAuth, async (req, res) => {
  try {
    const ws = req.ctx.workspace;
    const rawB64 = String(req.body?.dataBase64 || '').trim();
    if (!rawB64) {
      return res.status(400).json({ ok: false, error: 'Envie um arquivo de áudio (.ogg, .mp3, .wav, .m4a) para testar.' });
    }
    let mimetype = String(req.body?.mimetype || 'audio/ogg').split(';')[0].trim().toLowerCase();
    const decoded = decodeBase64DataPayload(rawB64, mimetype);
    const audioBuf = decoded.buffer;
    mimetype = String(req.body?.mimetype || decoded.mimetype || 'audio/ogg').split(';')[0].trim().toLowerCase();
    const origName = String(req.body?.filename || '');
    const extMatch = /\.[a-z0-9]{2,5}$/i.exec(origName);
    const inExt = extMatch
      ? extMatch[0].toLowerCase()
      : mimetype.includes('ogg') ? '.ogg' : mimetype.includes('wav') ? '.wav' : mimetype.includes('mpeg') ? '.mp3' : mimetype.includes('mp4') ? '.m4a' : '.webm';

    const aiCfg = resolveWorkspaceAi(ws.id);
    const vEngine = getWorkspaceVoiceEngineConfig(ws.id);
    const stt = await transcribeSpeechBuffer(audioBuf, {
      inputExt: inExt,
      mimetype,
      langHint: String(req.body?.langHint || 'pt-BR'),
      dataDir: DATA_DIR,
      aiConfig: aiCfg?.apiKey ? aiCfg : null,
      hfToken: vEngine?.hfToken || '',
    });

    const leadName = String(req.body?.leadName || 'Carlos').trim().slice(0, 40);
    const draftCfg = req.body?.config && typeof req.body.config === 'object' ? req.body.config : null;
    const out = await chatbot.synthesizeReply(ws.id, {
      leadName,
      leadMessage: `[Cliente enviou áudio de voz]: ${stt.text}`,
      timeline: [],
      overrideConfig: draftCfg,
    });
    if (!out.ok) {
      return res.status(422).json({ ok: false, transcript: stt.text, error: out.error || 'Não foi possível gerar a resposta.' });
    }
    return res.json({
      ok: true,
      transcript: stt.text,
      sttEngine: stt.engineLabel || stt.engine,
      sttLatencyMs: stt.latencyMs,
      reply: out.reply,
      provider: out.provider,
      model: out.model,
      latencyMs: out.latencyMs,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

app.get('/v1/chatbot/conversations', requireAuth, (req, res) => {
  const wsId = req.ctx.workspace.id;
  const limit = Math.min(80, Math.max(5, Number(req.query.limit) || 40));
  const data = chatbot.listConversations(wsId, { limit });
  return res.json({
    ok: true,
    enabled: chatbot.getConfig(wsId).enabled,
    threads: data.threads,
    stats: data.stats,
  });
});

app.post('/v1/chatbot/conversations/:phone/pause', requireAuth, (req, res) => {
  const ws = req.ctx.workspace;
  const cfg = readConfig();
  const rawPhone = String(req.params.phone || '').trim();
  const cleanPhone = normalizePhone(rawPhone, ws.phonePrefix || cfg.phoneCountryPrefix) || rawPhone.replace(/\D/g, '');
  if (!cleanPhone) {
    return res.status(400).json({ ok: false, error: 'Número de contato inválido.' });
  }
  const shouldPause = req.body?.paused !== false;
  const hours = Math.max(1, Math.min(720, Number(req.body?.hours) || 24));
  const out = shouldPause
    ? chatbot.pauseContact(ws.id, cleanPhone, hours)
    : chatbot.resumeContact(ws.id, cleanPhone);
  audit(req, shouldPause ? 'CHATBOT_CONTACT_PAUSED' : 'CHATBOT_CONTACT_RESUMED', cleanPhone, shouldPause ? `Pausado por ${hours}h` : 'Reativado no chat ao vivo');
  return res.json({ ok: true, phone: cleanPhone, ...out });
});

app.post('/v1/chatbot/conversations/:phone/suggest', requireAuth, async (req, res) => {
  try {
    const ws = req.ctx.workspace;
    const cfg = readConfig();
    const rawPhone = String(req.params.phone || '').trim();
    const cleanPhone = normalizePhone(rawPhone, ws.phonePrefix || cfg.phoneCountryPrefix) || rawPhone.replace(/\D/g, '');
    if (!cleanPhone) {
      return res.status(400).json({ ok: false, error: 'Número inválido.' });
    }
    const ctx = chatbot.buildRecentTranscript(ws.id, cleanPhone);
    const lastLead = [...ctx.timeline].reverse().find((x) => x.role === 'lead');
    const leadMessage = String(req.body?.promptHint || lastLead?.text || 'Cliente aguardando retorno sobre a oferta').trim();
    const out = await chatbot.synthesizeReply(ws.id, {
      leadName: String(req.body?.name || '').trim(),
      leadMessage,
      timeline: ctx.timeline,
    });
    if (!out.ok || !out.reply) {
      return res.status(502).json({ ok: false, error: out.error || 'IA não conseguiu sugerir resposta agora.' });
    }
    return res.json({ ok: true, reply: out.reply, provider: out.provider, model: out.model });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/chatbot/conversations/:phone/reply', requireAuth, async (req, res) => {
  try {
    const ws = req.ctx.workspace;
    const cfg = readConfig();
    const rawPhone = String(req.params.phone || '').trim();
    const cleanPhone = normalizePhone(rawPhone, ws.phonePrefix || cfg.phoneCountryPrefix) || rawPhone.replace(/\D/g, '');
    const replyType = String(req.body?.replyType || 'text').trim().toLowerCase();
    let text = String(req.body?.text || '').trim();
    const channelId = String(req.body?.channelId || '').trim();
    const autoPause = req.body?.autoPause !== false;
    const peerName = String(req.body?.name || '').trim().slice(0, 60);

    if (!cleanPhone) {
      return res.status(400).json({ ok: false, error: 'Contato inválido.' });
    }
    const quota = store.getSendQuotaState(ws.id);
    if (quota.exceeded) {
      return res.status(402).json({ ok: false, error: quota.reason || 'Sem saldo disponível para enviar.' });
    }

    let result = null;
    let loggedText = text;
    let loggedMediaKind = '';
    let savedMediaFile = '';

    if (replyType === 'voice_clone') {
      const voiceId = normalizeVoiceId(req.body?.voiceId, '');
      const engineConfig = getWorkspaceVoiceEngineConfig(ws.id);
      const voiceProfileMeta = voiceId.startsWith('clone:')
        ? store.getVoiceProfile(ws.id, voiceId, { includeBuffer: false })
        : null;
      if (voiceId.startsWith('clone:') && !voiceProfileMeta) {
        return res.status(404).json({ ok: false, error: 'A voz clonada selecionada não foi encontrada nesta conta.' });
      }
      const rawAudioB64 = String(req.body?.audioBase64 || '').trim();
      let sentDirectVc = false;
      if (!text && rawAudioB64 && voiceId.startsWith('clone:') && engineConfig?.customUrl) {
        const isAdminOwner = req.ctx.user?.role === 'admin' && !req.ctx.impersonating?.active;
        if (resolvePlanTierLevel(req.ctx) < 2) {
          return res.status(403).json({
            ok: false,
            upgradeRequired: true,
            minPlan: 'Semanal',
            error: 'A clonagem de voz está disponível a partir do plano Semanal.',
          });
        }
        if (!isAdminOwner) {
          const vq = store.getVoiceCloneQuotaState(ws.id);
          if (vq.exceeded) {
            return res.status(429).json({
              ok: false,
              quotaExceeded: true,
              voiceQuota: vq,
              error: `Cota mensal de clonagem de voz atingida (${vq.used}/${vq.limit}).`,
            });
          }
        }
        const voiceProfileFull = store.getVoiceProfile(ws.id, voiceId, { includeBuffer: true });
        if (voiceProfileFull?.buffer) {
          const mime = String(req.body?.audioMimetype || 'audio/webm').split(';')[0].trim();
          const decoded = decodeBase64DataPayload(rawAudioB64, mime);
          const inExt = mime.includes('ogg') ? '.ogg' : mime.includes('mp4') || mime.includes('m4a') ? '.m4a' : mime.includes('mpeg') || mime.includes('mp3') ? '.mp3' : mime.includes('wav') ? '.wav' : '.webm';
          try {
            const vc = await convertSpeechToVoiceProfile({
              sourceBuffer: decoded.buffer,
              inputExt: inExt,
              voiceProfile: voiceProfileFull,
              micProfile: req.body?.micProfile || voiceProfileMeta?.micProfile || engineConfig?.defaultMicProfile || 'estudio',
              engineConfig,
              dataDir: DATA_DIR,
            });
            try { store.incrementVoiceCloneUsage(ws.id, 1); } catch {}
            result = await dispatchForWorkspace(
              ws.id,
              cleanPhone,
              {
                text: '',
                inlineMedia: {
                  kind: 'audio',
                  buffer: vc.buffer,
                  mimetype: vc.mimetype,
                  filename: `vc-${Date.now()}.${vc.ext || 'ogg'}`,
                  ptt: true,
                  seconds: vc.seconds || 0,
                  waveform: vc.waveform || null,
                },
                humanPresence: true,
                splitBubbles: false,
              },
              cfg,
              channelId
            );
            result.voiceMeta = {
              voiceName: vc.voiceName,
              engineLabel: isAdminOwner ? vc.engineLabel : 'Voz Clonada (Voz-para-Voz)',
              seconds: vc.seconds || 0,
              cloned: true,
              isFallback: false,
              directVc: true,
              latencyMs: vc.latencyMs || 0,
            };
            loggedMediaKind = 'audio';
            const sec = Number(vc.seconds || 0);
            let spokenPreview = '';
            try {
              const aiCfg = resolveWorkspaceAi(ws.id);
              const stt = await transcribeSpeechBuffer(decoded.buffer, {
                inputExt: inExt,
                mimetype: mime,
                langHint: 'pt-BR',
                dataDir: DATA_DIR,
                aiConfig: aiCfg?.apiKey ? aiCfg : null,
                hfToken: engineConfig?.hfToken || '',
              });
              spokenPreview = String(stt?.text || '').trim();
            } catch {}
            loggedText = spokenPreview
              ? `[Áudio Voz-para-Voz ${sec ? `${Math.round(sec)}s · ` : ''}${vc.voiceName}] ${spokenPreview}`
              : `[Áudio Voz-para-Voz ${sec ? `${Math.round(sec)}s · ` : ''}${vc.voiceName}]`;
            if (result?.ok) {
              savedMediaFile = saveIncomingChatMedia(ws.id, vc.buffer, '.ogg');
            }
            sentDirectVc = true;
          } catch (vcErr) {
            console.warn('[Chat Live Seed-VC /vc fallback -> STT+TTS]', vcErr?.message || vcErr);
          }
        }
      }
      if (!sentDirectVc) {
      if (!text && rawAudioB64) {
        const mime = String(req.body?.audioMimetype || 'audio/webm').split(';')[0].trim();
        const decoded = decodeBase64DataPayload(rawAudioB64, mime);
        const inExt = mime.includes('ogg') ? '.ogg' : mime.includes('mp4') || mime.includes('m4a') ? '.m4a' : mime.includes('mpeg') || mime.includes('mp3') ? '.mp3' : mime.includes('wav') ? '.wav' : '.webm';
        const aiCfg = resolveWorkspaceAi(ws.id);
        const stt = await transcribeSpeechBuffer(decoded.buffer, {
          inputExt: inExt,
          mimetype: mime,
          langHint: 'pt-BR',
          dataDir: DATA_DIR,
          aiConfig: aiCfg?.apiKey ? aiCfg : null,
          hfToken: engineConfig?.hfToken || '',
        });
        text = String(stt?.text || '').trim();
      }
      if (!text) {
        return res.status(400).json({ ok: false, error: 'Não foi possível capturar fala ou texto para gerar o áudio clonado.' });
      }
      result = await dispatchForWorkspace(
        ws.id,
        cleanPhone,
        {
          text,
          voice: {
            enabled: true,
            voiceId: voiceId || undefined,
            targetLang: voiceProfileMeta?.baseLang || engineConfig?.defaultLang || 'auto',
            style: voiceProfileMeta?.defaultStyle || engineConfig?.defaultStyle || 'natural',
            micProfile: voiceProfileMeta?.micProfile || engineConfig?.defaultMicProfile || 'celular_limpo',
            deliveryMode: 'audio_only',
          },
          humanPresence: true,
          splitBubbles: false,
        },
        cfg,
        channelId
      );
      loggedMediaKind = 'audio';
      const sec = Number(result?.voiceMeta?.seconds || 0);
      loggedText = `[Áudio${sec ? ` ${Math.round(sec)}s` : ''}] ${text}`;
      if (result?.ok && Buffer.isBuffer(result.sentMediaBuffer)) {
        savedMediaFile = saveIncomingChatMedia(ws.id, result.sentMediaBuffer, '.ogg');
      }
      }
    } else if (replyType === 'voice_direct') {
      const rawAudioB64 = String(req.body?.audioBase64 || '').trim();
      if (!rawAudioB64) {
        return res.status(400).json({ ok: false, error: 'Grave um áudio primeiro.' });
      }
      const mime = String(req.body?.audioMimetype || 'audio/webm').split(';')[0].trim();
      const decoded = decodeBase64DataPayload(rawAudioB64, mime);
      const inExt = mime.includes('ogg') ? '.ogg' : mime.includes('mp4') || mime.includes('m4a') ? '.m4a' : mime.includes('mpeg') || mime.includes('mp3') ? '.mp3' : mime.includes('wav') ? '.wav' : '.webm';
      const engineConfig = getWorkspaceVoiceEngineConfig(ws.id);
      const pttCond = await humanizeAudioToWhatsAppPtt(decoded.buffer, {
        inputExt: inExt,
        micProfile: String(engineConfig?.defaultMicProfile || 'whatsapp_real'),
      });
      // Best-effort quick transcription so the operator sees what they said in chat history
      let spoken = '';
      try {
        const aiCfg = resolveWorkspaceAi(ws.id);
        const stt = await transcribeSpeechBuffer(decoded.buffer, {
          inputExt: inExt,
          mimetype: mime,
          langHint: 'pt-BR',
          dataDir: DATA_DIR,
          aiConfig: aiCfg?.apiKey ? aiCfg : null,
          hfToken: engineConfig?.hfToken || '',
        });
        spoken = String(stt?.text || '').trim();
      } catch {}
      result = await dispatchForWorkspace(
        ws.id,
        cleanPhone,
        {
          text: '',
          inlineMedia: {
            kind: 'audio',
            buffer: pttCond.buffer,
            mimetype: pttCond.mimetype || 'audio/ogg; codecs=opus',
            filename: `ptt-direto-${Date.now()}.${pttCond.ext || 'ogg'}`,
            ptt: true,
            seconds: pttCond.seconds || 0,
            waveform: pttCond.waveform || null,
            simulateRecording: true,
          },
          humanPresence: true,
          splitBubbles: false,
        },
        cfg,
        channelId
      );
      loggedMediaKind = 'audio';
      const sec = Math.round(Number(pttCond.seconds || 0));
      loggedText = `[Áudio${sec ? ` ${sec}s` : ''}]${spoken ? ` ${spoken}` : ''}`;
      if (result?.ok && Buffer.isBuffer(pttCond.buffer)) {
        savedMediaFile = saveIncomingChatMedia(ws.id, pttCond.buffer, `.${pttCond.ext || 'ogg'}`);
      }
    } else if (replyType === 'media') {
      const rawMediaB64 = String(req.body?.mediaBase64 || '').trim();
      const rawMime = String(req.body?.mimetype || 'image/jpeg').split(';')[0].trim().toLowerCase();
      const filename = String(req.body?.filename || 'arquivo.jpg').replace(/[^\w.\-() ]+/g, '_').slice(0, 90);
      if (!rawMediaB64) {
        return res.status(400).json({ ok: false, error: 'Selecione um arquivo para enviar.' });
      }
      const decoded = decodeBase64DataPayload(rawMediaB64, rawMime);
      if (!decoded.buffer || decoded.buffer.length < 50 || decoded.buffer.length > 8 * 1024 * 1024) {
        return res.status(400).json({ ok: false, error: 'Arquivo inválido ou maior que 8 MB.' });
      }
      const kind = rawMime.startsWith('image/')
        ? 'image'
        : rawMime.startsWith('video/')
          ? 'video'
          : rawMime.startsWith('audio/')
            ? 'audio'
            : 'document';
      result = await dispatchForWorkspace(
        ws.id,
        cleanPhone,
        {
          text,
          inlineMedia: {
            kind,
            buffer: decoded.buffer,
            mimetype: rawMime || decoded.mimetype || 'application/octet-stream',
            filename,
            ptt: false,
          },
          humanPresence: true,
          splitBubbles: false,
        },
        cfg,
        channelId
      );
      loggedMediaKind = kind;
      loggedText = text || (kind === 'document' && filename ? `📄 ${filename}` : `[${kind}]`);
      if (result?.ok && (kind === 'image' || kind === 'audio')) {
        const ext = kind === 'image'
          ? (rawMime.includes('png') ? '.png' : rawMime.includes('webp') ? '.webp' : rawMime.includes('gif') ? '.gif' : '.jpg')
          : (rawMime.includes('mpeg') || rawMime.includes('mp3') ? '.mp3' : rawMime.includes('mp4') || rawMime.includes('m4a') ? '.m4a' : rawMime.includes('wav') ? '.wav' : rawMime.includes('webm') ? '.webm' : '.ogg');
        savedMediaFile = saveIncomingChatMedia(ws.id, decoded.buffer, ext);
      }
    } else {
      if (!text) {
        return res.status(400).json({ ok: false, error: 'Informe o texto da resposta.' });
      }
      result = await dispatchForWorkspace(
        ws.id,
        cleanPhone,
        { text, humanPresence: true, splitBubbles: false },
        cfg,
        channelId
      );
    }

    store.appendSendLog(ws.id, {
      channelId: result.channelId || channelId || '',
      at: new Date().toISOString(),
      phone: cleanPhone,
      name: peerName,
      occasion: 'chatbot_manual',
      message: loggedText,
      source: 'chatbot_manual',
      ok: Boolean(result.ok),
      status: result.status || 200,
      response: result.ok ? `Resposta manual (${replyType}) no chat ao vivo` : String(result.response || ''),
      mode: 'chatbot_manual',
      provider: result.provider || cfg.transport,
      mediaKind: loggedMediaKind || result.mediaKind || '',
      mediaFile: savedMediaFile,
    });
    if (!result.ok) {
      return res.status(result.status || 400).json({ ok: false, error: result.response || 'Falha ao enviar resposta.' });
    }
    let pauseState = { paused: chatbot.isContactPaused(ws.id, cleanPhone), pausedUntil: '' };
    if (autoPause) {
      pauseState = chatbot.pauseContact(ws.id, cleanPhone, 24);
    }
    audit(req, 'CHATBOT_MANUAL_REPLY', cleanPhone, `${replyType}: ${loggedText.slice(0, 70)}`);
    return res.json({
      ok: true,
      phone: cleanPhone,
      replyType,
      paused: pauseState.paused,
      pausedUntil: pauseState.pausedUntil,
      transcript: loggedText,
      voiceMeta: result.voiceMeta || null,
      result: { ok: result.ok, channelId: result.channelId, mediaKind: loggedMediaKind || result.mediaKind || '' },
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

app.get('/v1/chatbot/avatar/:phone', requireAuth, async (req, res) => {
  try {
    const wsId = req.ctx.workspace.id;
    const digits = String(req.params.phone || '').replace(/\D/g, '');
    const channelId = String(req.query.ch || '').trim();
    if (!digits || digits.length < 8 || digits.length > 18) {
      return res.status(204).end();
    }

    ensureDirSafe(WA_AVATARS_DIR);
    const cacheFile = path.join(WA_AVATARS_DIR, `${digits}.jpg`);
    if (fs.existsSync(cacheFile)) {
      try {
        const st = fs.statSync(cacheFile);
        if (st.size > 100 && Date.now() - st.mtimeMs < 12 * 3600_000) {
          res.setHeader('Content-Type', 'image/jpeg');
          res.setHeader('Cache-Control', 'private, max-age=3600');
          return res.send(fs.readFileSync(cacheFile));
        }
      } catch {}
    }

    const missExp = avatarMissCache.get(digits) || 0;
    if (missExp > Date.now()) {
      return res.status(204).end();
    }

    const picRes = await waManager.getContactProfilePictureUrl(wsId, digits, channelId).catch(() => ({ url: '', ready: false }));
    const picUrl = typeof picRes === 'string' ? picRes : String(picRes?.url || '');
    const channelWasReady = typeof picRes === 'object' ? Boolean(picRes?.ready) : true;
    if (!picUrl) {
      if (channelWasReady) {
        avatarMissCache.set(digits, Date.now() + 3 * 60_000);
      }
      return res.status(204).end();
    }

    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 6500);
    try {
      const resp = await fetch(picUrl, {
        signal: ac.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
      });
      if (!resp.ok) {
        avatarMissCache.set(digits, Date.now() + 3 * 60_000);
        return res.status(204).end();
      }
      const ct = String(resp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
      if (!ct.startsWith('image/')) {
        return res.status(204).end();
      }
      const arr = await resp.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.length < 100 || buf.length > 1.5 * 1024 * 1024) {
        return res.status(204).end();
      }
      try { fs.writeFileSync(cacheFile, buf); } catch {}
      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      return res.send(buf);
    } finally {
      clearTimeout(t);
    }
  } catch {
    return res.status(204).end();
  }
});

app.get('/v1/chatbot/media/:file', requireAuth, (req, res) => {
  try {
    const wsId = String(req.ctx.workspace.id || 'default').replace(/[^a-zA-Z0-9_-]/g, '');
    const rawFile = String(req.params.file || '').trim();
    if (!/^[a-zA-Z0-9._-]{4,120}$/.test(rawFile) || rawFile.includes('..')) {
      return res.status(400).json({ ok: false, error: 'Arquivo inválido.' });
    }
    const fullPath = path.join(CHAT_MEDIA_DIR, wsId, rawFile);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ ok: false, error: 'Mídia não encontrada.' });
    }
    const ext = path.extname(rawFile).toLowerCase();
    const mimeMap = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.ogg': 'audio/ogg',
      '.mp3': 'audio/mpeg',
      '.m4a': 'audio/mp4',
      '.wav': 'audio/wav',
      '.webm': 'audio/webm',
    };
    res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    return res.sendFile(fullPath);
  } catch {
    return res.status(404).end();
  }
});

// Send 1 instant test message to the chip's own WhatsApp number (or custom phone)
app.post('/v1/whatsapp/test-self', requireAuth, async (req, res) => {
  try {
    const ws = req.ctx.workspace;
    const isAdminOwner = req.ctx.user?.role === 'admin' && !req.ctx.impersonating?.active;
    if (!isAdminOwner && !sec.checkRateLimit('test_self', ws.id, 8, 60 * 60_000).allowed) {
      return res.status(429).json({ ok: false, error: 'Limite de testes atingido (máx. 8/hora). Aguarde um pouco.' });
    }
    const cfg = readConfig();
    const rawPhone = String(req.body?.phone || '').trim();
    const phone = rawPhone ? normalizePhone(rawPhone, ws.phonePrefix || cfg.phoneCountryPrefix) : '';
    const channelId = String(req.body?.channelId || '').trim();
    const text = String(req.body?.text || '').trim();
    const chList = waManager.listWorkspaceChannelsStatus(ws.id);
    const ownDigitsSet = new Set(
      chList.map((c) => (c?.me?.id ? String(c.me.id).split(':')[0].split('@')[0].replace(/\D/g, '') : '')).filter(Boolean)
    );
    const isOwnTarget = !phone || ownDigitsSet.has(phone);
    if (!isOwnTarget) {
      if (store.isBlacklisted(ws.id, phone, phoneMatchKeys)) {
        return res.status(403).json({ ok: false, error: 'Este número está na Blacklist (opt-out).' });
      }
      const quota = store.getSendQuotaState(ws.id);
      if (quota.exceeded) {
        return res.status(402).json({ ok: false, paymentRequired: true, error: quota.lockMessage || 'Sem cota de envios disponível.' });
      }
    }
    const result = await waManager.sendSelfTest(ws.id, { channelId, phone, text });
    if (!result.ok) {
      return res.status(result.status || 400).json({ ok: false, error: result.response || 'Falha no envio de teste.' });
    }
    if (!isOwnTarget) {
      try { store.incrementSendUsage(ws.id, 1); } catch {}
    }
    audit(req, 'WHATSAPP_SELF_TEST', result.channelLabel || 'chip', `Teste enviado para ${result.phone}`);
    return res.json({
      ok: true,
      phone: result.phone,
      channelId: result.channelId,
      channelLabel: result.channelLabel,
      message: `Mensagem de teste enviada para ${result.phone}. Confira seu WhatsApp.`,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'Erro ao enviar teste.' });
  }
});

// Batch WhatsApp Number Validator
app.post('/v1/whatsapp/validate', requireAuth, async (req, res) => {
  try {
    const ws = req.ctx.workspace;
    const cfg = readConfig();
    const rawInput = req.body?.phones || req.body?.recipients || '';
    const parsed = parseRecipientList(rawInput, {
      normalizePhoneFn: normalizePhone,
      prefix: ws.phonePrefix || cfg.phoneCountryPrefix,
      transport: cfg.transport,
    });
    if (!parsed.length) return res.status(400).json({ ok: false, error: 'Informe ao menos 1 número para validar.' });
    const slice = parsed.slice(0, 200);
    const phoneList = slice.map((p) => p.phone).filter(Boolean);
    const transport = (cfg.transport || 'whatsapp').toLowerCase();

    let checked = [];
    if (transport === 'whatsapp' || transport === 'baileys') {
      checked = await waManager.validateNumbers(ws.id, phoneList, String(req.body?.channelId || '').trim());
    } else {
      // Non-WA transport (e.g. local test log transport)
      checked = phoneList.map((p) => ({ phone: p, exists: p.length >= 10, jid: `${p}@s.whatsapp.net` }));
    }

    const existsSet = new Set(checked.filter((c) => c.exists).map((c) => c.phone));
    const validItems = slice.filter((p) => existsSet.has(p.phone));
    const invalidItems = slice.filter((p) => !existsSet.has(p.phone));

    return res.json({
      ok: true,
      total: slice.length,
      validCount: validItems.length,
      invalidCount: invalidItems.length,
      results: checked,
      validCsv: leadsToCsv(validItems),
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

// Incoming Replies Feed & Reply Simulator (tests Auto-Opt-Out + Cadence Auto-Stop)
app.get('/v1/replies', requireAuth, (req, res) => {
  const limit = Math.min(120, Math.max(10, Number(req.query.limit) || 40));
  return res.json({ ok: true, items: store.listIncomingReplies(req.ctx.workspace.id, limit) });
});

app.post('/v1/whatsapp/simulate-reply', requireAuth, requireAdmin, async (req, res) => {
  try {
    const ws = req.ctx.workspace;
    const cfg = readConfig();
    const rawPhone = String(req.body?.phone || '').trim();
    const text = String(req.body?.text || '').trim();
    const mediaType = ['image', 'document', 'audio', 'video'].includes(String(req.body?.mediaType || '').toLowerCase())
      ? String(req.body.mediaType).toLowerCase()
      : '';
    if (!rawPhone || (!text && !mediaType)) {
      return res.status(400).json({ ok: false, error: 'Informe telefone e texto ou mídia da resposta simulada.' });
    }
    const phone = normalizePhone(rawPhone, ws.phonePrefix || cfg.phoneCountryPrefix);
    const outcome = await handleIncomingWhatsAppReply({
      workspaceId: ws.id,
      channel: store.getDefaultChannel(ws.id),
      phone,
      pushName: String(req.body?.name || 'Simulado'),
      text,
      mediaType,
      at: new Date().toISOString(),
    });
    return res.json({ ok: true, phone, ...outcome });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
});

// ---- Media Assets (PTT Audio / Image / PDF) ----
app.get('/v1/media', requireAuth, (req, res) => {
  return res.json({ ok: true, items: store.listMediaAssets(req.ctx.workspace.id, 30) });
});

function decodeBase64DataPayload(rawB64, fallbackMime = 'application/octet-stream') {
  const str = String(rawB64 || '').trim();
  const match = /^data:([^,]*);base64,(.*)$/is.exec(str);
  const headerMime = match ? String(match[1] || '').split(';')[0].trim() : '';
  const b64Clean = (match ? match[2] : str).replace(/\s+/g, '');
  const cleanFallback = String(fallbackMime || 'application/octet-stream').split(';')[0].trim();
  return {
    mimetype: headerMime || cleanFallback || 'application/octet-stream',
    buffer: Buffer.from(b64Clean, 'base64'),
  };
}

app.post('/v1/media/upload', requireAuth, async (req, res) => {
  try {
    const rawB64 = String(req.body?.dataBase64 || '').trim();
    if (!rawB64) return res.status(400).json({ ok: false, error: 'Conteúdo do arquivo vazio.' });
    const decoded = decodeBase64DataPayload(rawB64, req.body?.mimetype || 'application/octet-stream');
    let mimetype = String(req.body?.mimetype || decoded.mimetype || 'application/octet-stream').trim();
    let buffer = decoded.buffer;
    if (buffer.length < 128) {
      return res.status(400).json({ ok: false, error: 'Arquivo muito curto ou corrompido.' });
    }
    if (buffer.length > 20 * 1024 * 1024) {
      return res.status(413).json({ ok: false, error: 'Arquivo acima do limite de 20 MB.' });
    }
    let kind = String(req.body?.kind || '').toLowerCase();
    if (!['image', 'video', 'audio', 'document'].includes(kind)) {
      if (mimetype.startsWith('image/')) kind = 'image';
      else if (mimetype.startsWith('video/')) kind = 'video';
      else if (mimetype.startsWith('audio/')) kind = 'audio';
      else kind = 'document';
    }

    let filename = String(req.body?.filename || `${kind}.${kind === 'audio' ? 'ogg' : kind === 'image' ? 'jpg' : kind === 'video' ? 'mp4' : 'pdf'}`);
    let seconds = Number(req.body?.seconds || 0);
    let waveformBase64 = '';
    let humanized = false;
    const isPtt = kind === 'audio' ? req.body?.ptt !== false : false;

    // Automatically convert raw browser mic (.webm/.wav/.mp3/.m4a) into native WhatsApp OGG/Opus VoIP + 64-bar waveform before AES-256 encryption
    if (kind === 'audio' && isPtt && req.body?.humanizeMic !== false) {
      const origExtMatch = /\.[a-z0-9]{2,5}$/i.exec(filename);
      const inExt = origExtMatch
        ? origExtMatch[0].toLowerCase()
        : mimetype.includes('webm') ? '.webm' : mimetype.includes('wav') ? '.wav' : mimetype.includes('mpeg') ? '.mp3' : '.ogg';
      try {
        const engineCfg = getWorkspaceVoiceEngineConfig(req.ctx.workspace.id);
        const pttCond = await humanizeAudioToWhatsAppPtt(buffer, {
          inputExt: inExt,
          micProfile: String(req.body?.micProfile || engineCfg.defaultMicProfile || 'whatsapp_real'),
        });
        if (pttCond?.buffer?.length > 128) {
          buffer = pttCond.buffer;
          mimetype = pttCond.mimetype || 'audio/ogg; codecs=opus';
          seconds = pttCond.seconds || seconds;
          humanized = Boolean(pttCond.humanized);
          if (pttCond.waveform && pttCond.waveform.length === 64) {
            waveformBase64 = Buffer.from(pttCond.waveform).toString('base64');
          }
          filename = filename.replace(/\.[a-z0-9]{2,5}$/i, '') + `.${pttCond.ext || 'ogg'}`;
        }
      } catch {}
    }

    const media = store.saveMediaAsset(req.ctx.workspace.id, {
      kind,
      filename,
      mimetype,
      buffer,
      ptt: isPtt,
      seconds,
      waveformBase64,
      humanized,
      voiceLabel: String(req.body?.voiceLabel || (kind === 'audio' ? 'Voz Blindada AES-256' : '')).slice(0, 80),
    });
    const pub = { ...media };
    delete pub.absPath;
    audit(req, 'MEDIA_UPLOAD', pub.filename, `${pub.kind} · AES-256 (${Math.round(pub.sizeBytes / 1024)} KB)`);
    return res.status(201).json({ ok: true, media: pub });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.get('/v1/media/:id/file', requireAuth, (req, res) => {
  const asset = store.getMediaAsset(req.ctx.workspace.id, req.params.id, { includeBuffer: true });
  if (!asset) return res.status(404).json({ ok: false, error: 'Mídia não encontrada.' });
  res.setHeader('Content-Type', asset.mimetype || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${asset.filename.replace(/"/g, '')}"`);
  return res.send(asset.buffer);
});

app.delete('/v1/media/:id', requireAuth, (req, res) => {
  const removed = store.deleteMediaAsset(req.ctx.workspace.id, req.params.id);
  return res.json({ ok: true, removed, items: store.listMediaAssets(req.ctx.workspace.id, 30) });
});

// ---- Open-Source Voice Cloning & WhatsApp PTT Humanizer Studio Endpoints ----
app.get('/v1/voices', requireAuth, async (req, res) => {
  try {
    const wsId = req.ctx.workspace.id;
    const isAdminOwner = req.ctx.user.role === 'admin' && !req.ctx.impersonating?.active;
    const profiles = store.listVoiceProfiles(wsId);
    const engine = await getWorkspaceVoiceEnginePublicStatus(wsId, { isAdminOwner });
    const voiceQuota = store.getVoiceCloneQuotaState(wsId);
    return res.json({
      ok: true,
      profiles,
      presets: PRESET_VOICES,
      languages: VOICE_LANGUAGES,
      styles: Object.values(VOICE_STYLES),
      micProfiles: Object.values(MIC_PROFILES),
      engine,
      voiceQuota,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
});

function extractIncomingVoiceSamples(body) {
  const rawList = Array.isArray(body?.samples) && body.samples.length
    ? body.samples.slice(0, 5)
    : (String(body?.dataBase64 || '').trim()
      ? [{ dataBase64: body.dataBase64, filename: body.filename, mimetype: body.mimetype }]
      : []);
  if (!rawList.length) {
    throw new Error('Envie ou grave de 1 a 5 áudios de referência da voz (5s a 30s).');
  }
  const parsed = [];
  let totalBytes = 0;
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i] || {};
    const rawB64 = String(item.dataBase64 || '').trim();
    if (!rawB64) continue;
    const decoded = decodeBase64DataPayload(rawB64, item.mimetype || 'audio/ogg');
    const mimetype = String(item.mimetype || decoded.mimetype || 'audio/ogg').split(';')[0].trim();
    const rawBuffer = decoded.buffer;
    if (rawBuffer.length < 512) {
      throw new Error(`Áudio #${i + 1} muito curto ou corrompido.`);
    }
    if (rawBuffer.length > 18 * 1024 * 1024) {
      throw new Error(`Áudio #${i + 1} acima do limite de 18 MB.`);
    }
    totalBytes += rawBuffer.length;
    if (totalBytes > 26 * 1024 * 1024) {
      throw new Error('Soma dos áudios acima de 26 MB. Envie até 5 clipes curtos (5s a 15s cada).');
    }
    const origName = String(item.filename || `sample_${i + 1}.ogg`);
    const extMatch = /\.[a-z0-9]{2,5}$/i.exec(origName);
    const ext = extMatch
      ? extMatch[0].toLowerCase()
      : mimetype.includes('wav')
        ? '.wav'
        : mimetype.includes('mpeg') || mimetype.includes('mp3')
          ? '.mp3'
          : mimetype.includes('mp4') || mimetype.includes('m4a')
            ? '.m4a'
            : mimetype.includes('webm')
              ? '.webm'
              : '.ogg';
    parsed.push({ buffer: rawBuffer, ext, filename: origName, mimetype });
  }
  if (!parsed.length) {
    throw new Error('Nenhum áudio válido encontrado. Envie arquivos .ogg, .mp3, .m4a ou .wav.');
  }
  return parsed;
}

app.post('/v1/voices/clone', requireAuth, async (req, res) => {
  try {
    if (resolvePlanTierLevel(req.ctx) < 2) {
      return res.status(403).json({
        ok: false,
        upgradeRequired: true,
        minPlan: 'Semanal',
        error: 'A Clonagem de Voz Neural está disponível a partir do plano Semanal. Faça upgrade na aba Planos.',
      });
    }
    const wsId = req.ctx.workspace.id;
    const parsedSamples = extractIncomingVoiceSamples(req.body);
    const conditioned = await prepareMultiVoiceReferenceWav(parsedSamples);
    const clipCount = Number(conditioned.sampleCount || parsedSamples.length || 1);
    const rawNotes = String(req.body?.notes || '').trim();
    const notesWithClips = clipCount > 1
      ? (rawNotes ? `${rawNotes} · ${clipCount} áudios mesclados` : `${clipCount} áudios mesclados`)
      : rawNotes;
    const profile = store.createVoiceProfile(wsId, {
      name: req.body?.name || 'Minha Voz',
      gender: req.body?.gender || 'male',
      baseLang: req.body?.baseLang || 'pt-BR',
      defaultStyle: req.body?.defaultStyle || 'natural',
      micProfile: req.body?.micProfile || 'whatsapp_real',
      notes: notesWithClips.slice(0, 220),
      wavBuffer: conditioned.wavBuffer,
      mimetype: conditioned.mimetype,
      durationSec: conditioned.durationSec,
      quality: conditioned.quality,
      externalVoiceId: req.body?.externalVoiceId || '',
    });

    audit(req, 'VOICE_CLONED', profile.name, `AES-256-GCM · ${clipCount} áudio(s) · ${profile.gender} · ${profile.baseLang} · ${profile.durationSec}s (${profile.quality})`);
    return res.status(201).json({
      ok: true,
      profile,
      sampleCount: clipCount,
      conditioned: conditioned.conditioned,
      profiles: store.listVoiceProfiles(wsId),
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err?.message || String(err) });
  }
});

app.post('/v1/voices/:id/append', requireAuth, async (req, res) => {
  try {
    if (resolvePlanTierLevel(req.ctx) < 2) {
      return res.status(403).json({
        ok: false,
        upgradeRequired: true,
        minPlan: 'Semanal',
        error: 'A Clonagem de Voz Neural está disponível a partir do plano Semanal.',
      });
    }
    const wsId = req.ctx.workspace.id;
    const existing = store.getVoiceProfile(wsId, req.params.id, { includeBuffer: true, allowShared: false });
    if (!existing || !existing.buffer) {
      return res.status(404).json({ ok: false, error: 'Voz não encontrada na sua conta (vozes do catálogo não podem ser editadas).' });
    }
    const existingWav = decryptVoiceBuffer(existing.buffer, DATA_DIR);
    const addedSamples = extractIncomingVoiceSamples(req.body).slice(0, 4);
    const combined = [
      { buffer: existingWav, ext: '.wav', filename: 'existing.wav', mimetype: 'audio/wav' },
      ...addedSamples,
    ];
    const conditioned = await prepareMultiVoiceReferenceWav(combined);
    const profile = store.replaceVoiceProfileSample(wsId, existing.id, {
      wavBuffer: conditioned.wavBuffer,
      mimetype: conditioned.mimetype,
      durationSec: conditioned.durationSec,
      quality: conditioned.quality,
    });
    audit(req, 'VOICE_SAMPLE_APPENDED', profile.name, `+${addedSamples.length} áudio(s) · ${profile.durationSec}s (${profile.quality})`);
    return res.json({
      ok: true,
      profile,
      addedCount: addedSamples.length,
      profiles: store.listVoiceProfiles(wsId),
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err?.message || String(err) });
  }
});

app.patch('/v1/voices/:id', requireAuth, (req, res) => {
  try {
    const profile = store.updateVoiceProfile(req.ctx.workspace.id, req.params.id, req.body || {});
    return res.json({ ok: true, profile, profiles: store.listVoiceProfiles(req.ctx.workspace.id) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err?.message || String(err) });
  }
});

app.delete('/v1/voices/:id', requireAuth, (req, res) => {
  const removed = store.deleteVoiceProfile(req.ctx.workspace.id, req.params.id);
  audit(req, 'VOICE_DELETED', req.params.id, removed ? 'Perfil de voz removido' : 'Não encontrado');
  return res.json({ ok: true, removed, profiles: store.listVoiceProfiles(req.ctx.workspace.id) });
});

app.get('/v1/voices/:id/sample', requireAuth, (req, res) => {
  const prof = store.getVoiceProfile(req.ctx.workspace.id, req.params.id, { includeBuffer: true });
  if (!prof) return res.status(404).json({ ok: false, error: 'Perfil de voz não encontrado.' });
  try {
    const plain = decryptVoiceBuffer(prof.buffer, DATA_DIR);
    res.setHeader('Content-Type', prof.mimetype || 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(plain);
  } catch {
    return res.status(500).json({ ok: false, error: 'Falha ao descriptografar amostra de voz.' });
  }
});

// Ephemeral short-lived reference WAV token route for XTTS-v2 cross-lingual cloning
app.get('/v1/voices/temp-ref/:token', (req, res) => {
  const buf = consumeTempVoiceRef(req.params.token);
  if (!buf) return res.status(404).type('text/plain').send('Not Found');
  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Cache-Control', 'no-store');
  return res.send(buf);
});

app.get('/v1/voices/colab-notebook', requireAuth, requireAdmin, (req, res) => {
  res.setHeader('Content-Type', 'application/x-ipynb+json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="Dispatch-Cinema-Voice-Colab-T4-Gratis.ipynb"');
  res.setHeader('Cache-Control', 'no-store');
  return res.send(buildColabNotebookJson(resolvePublicBaseUrl(req) || 'https://dispatchbrazil.sbs'));
});

app.get('/v1/voices/kaggle-notebook', requireAuth, requireAdmin, (req, res) => {
  res.setHeader('Content-Type', 'application/x-ipynb+json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="Dispatch-Cinema-Voice-Kaggle-2xT4-Gratis.ipynb"');
  res.setHeader('Cache-Control', 'no-store');
  return res.send(buildCinemaGpuNotebookJson({ platform: 'kaggle', panelUrl: resolvePublicBaseUrl(req) || 'https://dispatchbrazil.sbs' }));
});

// Auto-registration heartbeat for our own Cinema GPU/Local Voice Worker (Kaggle 2xT4, Colab, or Local PC via Cloudflare Tunnel)
app.post('/v1/voices/worker-register', requireAuth, requireAdmin, (req, res) => {
  try {
    const rawUrl = String(req.body?.url || '').trim().slice(0, 400);
    if (!rawUrl) return res.status(400).json({ ok: false, error: 'URL do worker obrigatória.' });
    const safeUrl = assertSafeExternalUrl(rawUrl, 'URL do Cinema Voice Worker', { allowLocalForAdmin: true });
    const prev = store.kvGet(ADMIN_WORKSPACE_ID, 'voice_engine_config')?.value || {};
    const next = {
      ...DEFAULT_VOICE_ENGINE_CONFIG,
      ...prev,
      engineMode: prev.engineMode === 'edge_neural' ? 'edge_neural' : 'auto_opensource',
      customUrl: safeUrl,
      customModel: String(req.body?.model || prev.customModel || 'chatterbox-cinema').trim().slice(0, 80),
      customApiKey: req.body?.apiKey !== undefined ? String(req.body.apiKey || '').trim().slice(0, 200) : (prev.customApiKey || ''),
    };
    store.kvSet(ADMIN_WORKSPACE_ID, 'voice_engine_config', next);
    const hb = {
      url: safeUrl,
      model: next.customModel,
      gpu: String(req.body?.gpu || 'gpu').slice(0, 60),
      seenAt: new Date().toISOString(),
    };
    store.kvSet(ADMIN_WORKSPACE_ID, 'voice_worker_heartbeat', hb);
    return res.json({ ok: true, registered: true, worker: hb });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err?.message || String(err) });
  }
});

// ---- Voice Spy: extract & studio-clean a voice reference from YouTube/Reels/TikTok/X/MP4/Audio ----
app.post('/v1/voices/spy-extract', requireAuth, async (req, res) => {
  try {
    if (resolvePlanTierLevel(req.ctx) < 2) {
      return res.status(403).json({
        ok: false,
        upgradeRequired: true,
        minPlan: 'Semanal',
        error: 'O Voice Spy (extração e clonagem de voz) está disponível a partir do plano Semanal.',
      });
    }
    const wsId = req.ctx.workspace.id;
    const isAdminOwner = req.ctx.user?.role === 'admin' && !req.ctx.impersonating?.active;
    const rawUrl = String(req.body?.url || '').trim().slice(0, 800);
    const rawB64 = String(req.body?.dataBase64 || '').trim();
    if (!rawUrl && !rawB64) {
      return res.status(400).json({ ok: false, error: 'Cole o link de um vídeo/áudio (YouTube, Reels, TikTok, X) ou envie um arquivo .mp4/.mp3/.ogg.' });
    }
    let safeUrl = '';
    if (rawUrl) {
      safeUrl = assertSafeExternalUrl(rawUrl, 'URL do Voice Spy', { allowLocalForAdmin: isAdminOwner });
    }
    let uploadBuf = null;
    if (!safeUrl && rawB64) {
      const decoded = decodeBase64DataPayload(rawB64, req.body?.mimetype || 'video/mp4');
      uploadBuf = decoded.buffer;
      if (uploadBuf.length > 35 * 1024 * 1024) {
        return res.status(413).json({ ok: false, error: 'Arquivo acima do limite de 35 MB.' });
      }
    }
    const adminVoiceCfg = getWorkspaceVoiceEngineConfig(ADMIN_WORKSPACE_ID);
    const spy = await extractVoiceSpySample({
      url: safeUrl,
      buffer: uploadBuf,
      filename: String(req.body?.filename || 'video.mp4').slice(0, 120),
      startSec: req.body?.startSec,
      endSec: req.body?.endSec,
      denoise: req.body?.denoise !== false,
      maxDurationSec: Number(req.body?.maxDurationSec || 16),
      customWorkerUrl: adminVoiceCfg.customUrl || '',
      customWorkerKey: adminVoiceCfg.customApiKey || '',
    });

    let profile = null;
    if (req.body?.saveAsProfile) {
      profile = store.createVoiceProfile(wsId, {
        name: String(req.body?.name || spy.sourceTitle || 'Voz Extraída').slice(0, 60),
        gender: req.body?.gender || 'male',
        baseLang: req.body?.baseLang || 'pt-BR',
        defaultStyle: req.body?.defaultStyle || 'natural',
        micProfile: req.body?.micProfile || 'whatsapp_real',
        notes: String(req.body?.notes || `Extraída via Voice Spy (${spy.sourcePlatform})`).slice(0, 180),
        wavBuffer: spy.wavBuffer,
        mimetype: 'audio/wav',
        durationSec: spy.durationSec,
        quality: spy.quality,
      });
      audit(req, 'VOICE_SPY_CLONED', profile.name, `${spy.sourcePlatform} · ${spy.durationSec}s · ${spy.vocalEngine}`);
    }

    return res.json({
      ok: true,
      wavBase64: spy.wavBuffer.toString('base64'),
      mimetype: 'audio/wav',
      durationSec: spy.durationSec,
      totalSourceSec: spy.totalSourceSec,
      startSecUsed: spy.startSecUsed,
      quality: spy.quality,
      vocalCleaned: spy.vocalCleaned,
      vocalEngine: isAdminOwner ? spy.vocalEngine : 'studio_clean',
      sourceTitle: spy.sourceTitle,
      sourcePlatform: spy.sourcePlatform,
      waveform: spy.waveform ? Array.from(spy.waveform) : [],
      profile,
      profiles: profile ? store.listVoiceProfiles(wsId) : undefined,
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err?.message || String(err) });
  }
});

// 1-Click Clone Voice directly from any audio bubble in Chat ao Vivo
app.post('/v1/voices/clone-from-chat', requireAuth, async (req, res) => {
  try {
    if (resolvePlanTierLevel(req.ctx) < 2) {
      return res.status(403).json({
        ok: false,
        upgradeRequired: true,
        minPlan: 'Semanal',
        error: 'A clonagem de voz está disponível a partir do plano Semanal.',
      });
    }
    const wsId = req.ctx.workspace.id;
    const cleanWs = String(wsId || 'default').replace(/[^a-zA-Z0-9_-]/g, '');
    const rawFile = path.basename(String(req.body?.mediaFile || '').trim());
    if (!/^[a-zA-Z0-9._-]{4,120}$/.test(rawFile) || rawFile.includes('..')) {
      return res.status(400).json({ ok: false, error: 'Áudio do chat inválido.' });
    }
    const fullPath = path.join(CHAT_MEDIA_DIR, cleanWs, rawFile);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ ok: false, error: 'Áudio não encontrado no histórico local.' });
    }
    const rawBuf = fs.readFileSync(fullPath);
    const adminVoiceCfg = getWorkspaceVoiceEngineConfig(ADMIN_WORKSPACE_ID);
    const spy = await extractVoiceSpySample({
      buffer: rawBuf,
      filename: rawFile,
      denoise: true,
      maxDurationSec: 18,
      customWorkerUrl: adminVoiceCfg.customUrl || '',
      customWorkerKey: adminVoiceCfg.customApiKey || '',
    });
    const profile = store.createVoiceProfile(wsId, {
      name: String(req.body?.name || 'Voz do WhatsApp').slice(0, 60),
      gender: req.body?.gender || 'male',
      baseLang: req.body?.baseLang || 'pt-BR',
      defaultStyle: 'natural',
      micProfile: 'whatsapp_real',
      notes: 'Extraída direto do Chat ao Vivo',
      wavBuffer: spy.wavBuffer,
      mimetype: 'audio/wav',
      durationSec: spy.durationSec,
      quality: spy.quality,
    });
    audit(req, 'VOICE_CLONED_CHAT', profile.name, `${rawFile} · ${spy.durationSec}s`);
    return res.status(201).json({
      ok: true,
      profile,
      profiles: store.listVoiceProfiles(wsId),
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err?.message || String(err) });
  }
});

app.post('/v1/voices/config', requireAuth, async (req, res) => {
  try {
    const wsId = req.ctx.workspace.id;
    const isAdminOwner = req.ctx.user.role === 'admin' && !req.ctx.impersonating?.active;
    const prev = store.kvGet(wsId, 'voice_engine_config')?.value || {};
    const body = req.body || {};
    const allowedModes = ['auto_opensource', 'xtts_free', 'chatterbox_hf', 'edge_neural', 'self_hosted', 'fish_audio', 'elevenlabs'];
    let nextCustomUrl = prev.customUrl || '';
    if (isAdminOwner && body.customUrl !== undefined) {
      const rawUrl = String(body.customUrl).trim().slice(0, 400);
      nextCustomUrl = rawUrl ? assertSafeExternalUrl(rawUrl, 'Endpoint URL de voz') : '';
    }
    const next = {
      ...DEFAULT_VOICE_ENGINE_CONFIG,
      ...prev,
      engineMode: isAdminOwner && allowedModes.includes(String(body.engineMode)) ? String(body.engineMode) : (prev.engineMode || 'auto_opensource'),
      hfToken: isAdminOwner && body.hfToken !== undefined
        ? (String(body.hfToken).trim() || (body.clearHfToken ? '' : prev.hfToken || ''))
        : (prev.hfToken || ''),
      customUrl: nextCustomUrl,
      customModel: isAdminOwner && body.customModel !== undefined ? String(body.customModel).trim().slice(0, 80) : (prev.customModel || 'chatterbox'),
      customApiKey: isAdminOwner && body.customApiKey !== undefined
        ? (String(body.customApiKey).trim() || (body.clearCustomKey ? '' : prev.customApiKey || ''))
        : (prev.customApiKey || ''),
      elevenLabsKey: isAdminOwner && body.elevenLabsKey !== undefined
        ? (String(body.elevenLabsKey).trim() || (body.clearElevenKey ? '' : prev.elevenLabsKey || ''))
        : (prev.elevenLabsKey || ''),
      fishAudioKey: isAdminOwner && body.fishAudioKey !== undefined
        ? (String(body.fishAudioKey).trim() || (body.clearFishKey ? '' : prev.fishAudioKey || ''))
        : (prev.fishAudioKey || ''),
      defaultMicProfile: MIC_PROFILES[body.defaultMicProfile] ? body.defaultMicProfile : (prev.defaultMicProfile || 'whatsapp_real'),
      defaultStyle: VOICE_STYLES[body.defaultStyle] ? body.defaultStyle : (prev.defaultStyle || 'natural'),
      defaultLang: VOICE_LANGUAGES.some((l) => l.id === body.defaultLang) ? body.defaultLang : (prev.defaultLang || 'auto'),
      defaultDeliveryMode: ['audio_only', 'audio_plus_links', 'audio_plus_text'].includes(String(body.defaultDeliveryMode))
        ? String(body.defaultDeliveryMode)
        : (prev.defaultDeliveryMode || 'audio_plus_links'),
      fallbackToNeural: body.fallbackToNeural !== undefined ? Boolean(body.fallbackToNeural) : (prev.fallbackToNeural === true),
    };
    if (isAdminOwner && body.clearHfToken) next.hfToken = '';
    if (isAdminOwner && body.clearCustomKey) next.customApiKey = '';
    if (isAdminOwner && body.clearElevenKey) next.elevenLabsKey = '';
    if (isAdminOwner && body.clearFishKey) next.fishAudioKey = '';

    store.kvSet(wsId, 'voice_engine_config', next);
    audit(req, 'VOICE_ENGINE_CONFIG', isAdminOwner ? next.engineMode : 'voice_prefs', `mic=${next.defaultMicProfile}, lang=${next.defaultLang}`);
    return res.json({ ok: true, engine: await getWorkspaceVoiceEnginePublicStatus(wsId, { isAdminOwner }) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err?.message || String(err) });
  }
});

app.post('/v1/voices/synthesize', requireAuth, async (req, res) => {
  try {
    const ws = req.ctx.workspace;
    const cfg = readConfig();
    const engineConfig = getWorkspaceVoiceEngineConfig(ws.id);
    const rawText = String(req.body?.text || '').trim();
    if (!rawText) return res.status(400).json({ ok: false, error: 'Escreva o roteiro do áudio primeiro.' });

    const voiceId = String(req.body?.voiceId || 'edge:pt-BR-AntonioNeural').trim();
    const voiceProfile = voiceId.startsWith('clone:')
      ? store.getVoiceProfile(ws.id, voiceId, { includeBuffer: true })
      : null;
    if (voiceId.startsWith('clone:') && !voiceProfile) {
      return res.status(404).json({ ok: false, error: 'Voz clonada não encontrada nesta conta.' });
    }

    // Support variable substitution on test samples if sample vars provided (e.g. name/occasion/valor)
    const sampleVars = req.body?.vars && typeof req.body.vars === 'object' ? req.body.vars : {};
    const sampleRec = {
      name: String(req.body?.sampleName || sampleVars.nome || '').trim(),
      occasion: String(req.body?.sampleOccasion || sampleVars.ocasiao || '').trim(),
      obs: String(sampleVars.obs || '').trim(),
      vars: sampleVars,
    };
    const renderedText = (sampleRec.name || sampleRec.occasion || Object.keys(sampleVars).length || /\{[^}]+\}/.test(rawText))
      ? renderTemplate(rawText, sampleRec).text
      : rawText;

    const isAdminOwner = req.ctx.user?.role === 'admin' && !req.ctx.impersonating?.active;
    if (voiceProfile && resolvePlanTierLevel(req.ctx) < 2) {
      return res.status(403).json({
        ok: false,
        upgradeRequired: true,
        minPlan: 'Semanal',
        error: 'A síntese com Voz Clonada está disponível a partir do plano Semanal. Faça upgrade na aba Planos.',
      });
    }
    if (voiceProfile && !isAdminOwner) {
      const vq = store.getVoiceCloneQuotaState(ws.id);
      if (vq.exceeded) {
        return res.status(429).json({
          ok: false,
          quotaExceeded: true,
          voiceQuota: vq,
          error: `Cota mensal de clonagem de voz atingida (${vq.used}/${vq.limit}). Faça upgrade ou aguarde a renovação do ciclo.`,
        });
      }
    }
    const synth = await synthesizeVoiceMessage({
      text: renderedText,
      voiceId,
      voiceProfile,
      targetLang: req.body?.targetLang || engineConfig.defaultLang || 'auto',
      style: req.body?.style || voiceProfile?.defaultStyle || engineConfig.defaultStyle || 'natural',
      micProfile: req.body?.micProfile || voiceProfile?.micProfile || engineConfig.defaultMicProfile || 'whatsapp_real',
      autoTranslate: Boolean(req.body?.autoTranslate),
      speed: Number(req.body?.speed || 1.0),
      pitchSemitones: Number(req.body?.pitchSemitones ?? req.body?.pitch ?? 0),
      exaggeration: req.body?.exaggeration !== undefined && req.body?.exaggeration !== '' ? Number(req.body.exaggeration) : null,
      deliveryMode: req.body?.deliveryMode || engineConfig.defaultDeliveryMode || 'audio_plus_links',
      engineConfig,
      aiConfig: resolveWorkspaceAi(ws.id),
      dataDir: DATA_DIR,
      publicBaseUrl: resolvePublicBaseUrl(req),
      allowNeuralFallback: req.body?.allowNeuralFallback !== undefined
        ? Boolean(req.body.allowNeuralFallback)
        : Boolean(engineConfig.fallbackToNeural),
      skipCache: Boolean(req.body?.skipCache),
    });
    if (synth.cloned && !synth.isFallback && !synth.cached) {
      try { store.incrementVoiceCloneUsage(ws.id, 1); } catch {}
    }

    let savedMedia = null;
    if (req.body?.saveToMedia) {
      const safeLabel = String(req.body?.mediaLabel || `${synth.voiceName}-${synth.lang}`).replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 40);
      savedMedia = store.saveMediaAsset(ws.id, {
        kind: 'audio',
        filename: `${safeLabel}.${synth.ext}`,
        mimetype: synth.mimetype,
        buffer: synth.buffer,
        ptt: true,
        seconds: synth.seconds,
        waveformBase64: synth.waveform ? Buffer.from(synth.waveform).toString('base64') : '',
        humanized: Boolean(synth.humanized),
        voiceLabel: synth.voiceName,
      });
      delete savedMedia.absPath;
    }

    let delivery = null;
    let sendPhoneRaw = String(req.body?.sendToPhone || '').trim();
    const reqChannelId = String(req.body?.channelId || '').trim();
    if (sendPhoneRaw === 'self') {
      const chList = waManager.listWorkspaceChannelsStatus(ws.id);
      const targetCh = (reqChannelId && reqChannelId !== 'rotate' ? chList.find((c) => c.id === reqChannelId && c.ready) : null)
        || chList.find((c) => c.ready);
      const selfDigits = targetCh?.me?.id ? String(targetCh.me.id).split(':')[0].split('@')[0].replace(/\D/g, '') : '';
      if (!selfDigits) {
        return res.status(400).json({ ok: false, error: 'Conecte um chip WhatsApp na aba Canal ou digite o número de destino para testar.' });
      }
      sendPhoneRaw = selfDigits;
    }
    if (sendPhoneRaw) {
      const phone = cfg.transport === 'telegram'
        ? sendPhoneRaw
        : normalizePhone(sendPhoneRaw, ws.phonePrefix || cfg.phoneCountryPrefix);
      if (!phone) return res.status(400).json({ ok: false, error: 'Número de destino inválido para envio.' });
      const chListAll = waManager.listWorkspaceChannelsStatus(ws.id);
      const ownChipDigits = new Set(
        chListAll.map((c) => (c?.me?.id ? String(c.me.id).split(':')[0].split('@')[0].replace(/\D/g, '') : '')).filter(Boolean)
      );
      const isSelfTarget = req.body?.sendToPhone === 'self' || ownChipDigits.has(phone);
      const allowSelfStudio = isSelfTarget;
      if (!isSelfTarget) {
        if (store.isBlacklisted(ws.id, phone, phoneMatchKeys)) {
          return res.status(403).json({ ok: false, error: 'Este número está na Blacklist (opt-out).' });
        }
        const quota = store.getSendQuotaState(ws.id);
        if (quota.exceeded) {
          return res.status(402).json({ ok: false, paymentRequired: true, error: quota.lockMessage || 'Sem cota de envios disponível.' });
        }
      }
      const wrappedComp = synth.companionText && req.body?.sendToPhone !== 'self'
        ? maybeWrapRecoveryLinks(ws.id, { text: synth.companionText, phone, name: sampleRec.name, req })
        : { text: synth.companionText || '' };
      const sendRes = (cfg.transport || 'whatsapp').toLowerCase() === 'whatsapp' || (cfg.transport || '').toLowerCase() === 'baileys'
        ? await waManager.sendMessage(
            ws.id,
            phone,
            {
              text: wrappedComp.text,
              allowSelf: allowSelfStudio,
              media: {
                kind: 'audio',
                buffer: synth.buffer,
                mimetype: synth.mimetype,
                filename: `ptt.${synth.ext}`,
                ptt: true,
                seconds: synth.seconds,
                waveform: synth.waveform,
                simulateRecording: true,
              },
            },
            reqChannelId
          )
        : { ok: true, status: 200, response: `log-transport: PTT ${synth.voiceName} (${synth.seconds}s)`, provider: cfg.transport || 'log', channelId: '' };

      store.appendSendLog(ws.id, {
        channelId: sendRes.channelId || '',
        at: new Date().toISOString(),
        phone,
        name: sampleRec.name,
        occasion: sampleRec.occasion,
        message: `[PTT ${synth.voiceName} · ${synth.lang} · ${synth.seconds}s] ${synth.spokenScript}`,
        source: 'voice',
        ok: Boolean(sendRes.ok),
        status: sendRes.status,
        response: sendRes.response,
        mode: 'voice_studio',
        provider: sendRes.provider,
        mediaKind: 'audio',
      });
      if (sendRes.ok && !isSelfTarget) {
        try { store.incrementSendUsage(ws.id, 1); } catch {}
      }
      delivery = { ok: Boolean(sendRes.ok), phone, status: sendRes.status, error: sendRes.ok ? '' : sendRes.response };
    }

    const safeEngineLabel = isAdminOwner
      ? synth.engineLabel
      : (synth.cloned ? (synth.isFallback ? 'Voz Neural (fallback)' : 'Voz Clonada Neural') : 'Voz Pronta Neural');
    const safeEngine = isAdminOwner ? synth.engine : (synth.cloned ? 'neural_clone' : 'neural_preset');

    return res.json({
      ok: true,
      audioBase64: synth.buffer.toString('base64'),
      mimetype: synth.mimetype,
      ext: synth.ext,
      seconds: synth.seconds,
      sizeBytes: synth.sizeBytes,
      waveform: synth.waveform ? Array.from(synth.waveform) : [],
      voiceId: synth.voiceId,
      voiceName: synth.voiceName,
      cloned: synth.cloned,
      isFallback: Boolean(synth.isFallback),
      engine: safeEngine,
      engineLabel: safeEngineLabel,
      fallbackNote: isAdminOwner ? (synth.fallbackNote || '') : '',
      lang: synth.lang,
      langLabel: synth.langLabel,
      style: synth.style,
      micProfile: synth.micProfile,
      translated: synth.translated,
      translator: synth.translator,
      spokenScript: synth.spokenScript,
      companionText: synth.companionText,
      extractedUrls: synth.extractedUrls || [],
      humanized: synth.humanized,
      cached: synth.cached,
      splitCached: Boolean(synth.splitCached),
      voiceQuota: store.getVoiceCloneQuotaState(ws.id),
      latencyMs: synth.latencyMs,
      media: savedMedia,
      delivery,
    });
  } catch (err) {
    return res.status(502).json({ ok: false, error: err?.message || String(err) });
  }
});

// ---- Smart Live Voice Recorder: Speak Once -> Choose Output in Encrypted Generated Voice, Text X1, Audio+Text, or Blindada Direct Voice ----
app.post('/v1/voices/live-record', requireAuth, async (req, res) => {
  try {
    const ws = req.ctx.workspace;
    const engineConfig = getWorkspaceVoiceEngineConfig(ws.id);
    const aiCfg = resolveWorkspaceAi(ws.id);
    const rawB64 = String(req.body?.dataBase64 || '').trim();
    const overrideText = String(req.body?.overrideTranscript || '').trim();
    const browserHint = String(req.body?.browserTranscriptHint || '').trim();
    const isCampaign = req.body?.isCampaign !== false;
    const addFirstName = req.body?.addFirstName !== undefined ? Boolean(req.body.addFirstName) : isCampaign;
    const destUrl = String(req.body?.destUrl || '').trim();

    let rawBuffer = null;
    let mimetype = String(req.body?.mimetype || 'audio/webm').split(';')[0].trim();
    let inExt = '.webm';
    if (rawB64) {
      const decoded = decodeBase64DataPayload(rawB64, mimetype);
      rawBuffer = decoded.buffer;
      mimetype = String(req.body?.mimetype || decoded.mimetype || 'audio/webm').split(';')[0].trim();
      const origName = String(req.body?.filename || '');
      const extMatch = /\.[a-z0-9]{2,5}$/i.exec(origName);
      inExt = extMatch
        ? extMatch[0].toLowerCase()
        : mimetype.includes('ogg') ? '.ogg' : mimetype.includes('wav') ? '.wav' : mimetype.includes('mpeg') ? '.mp3' : mimetype.includes('mp4') ? '.m4a' : '.webm';
    }

    let sttResult = null;
    if (overrideText || req.body?.skipStt) {
      sttResult = {
        text: overrideText || browserHint || '',
        engine: overrideText ? 'edited' : 'direct_vc',
        engineLabel: overrideText ? 'Roteiro editado' : 'Voz-para-Voz Direto',
        latencyMs: 0,
      };
    } else {
      sttResult = await transcribeSpeechBuffer(rawBuffer || Buffer.alloc(0), {
        inputExt: inExt,
        mimetype,
        langHint: String(req.body?.langHint || 'pt-BR'),
        dataDir: DATA_DIR,
        browserTranscriptHint: browserHint,
        aiConfig: aiCfg?.apiKey ? aiCfg : null,
        hfToken: engineConfig.hfToken || '',
      });
    }

    const templates = buildSpokenAndTextTemplates(sttResult.text, {
      addFirstName,
      destUrl,
      isCampaign,
    });

    // Optional: save raw mic recording conditioned into native WhatsApp OGG/Opus + AES-256 encrypted vault
    let directBlindadaMedia = null;
    if (req.body?.saveDirectBlindada && rawBuffer && rawBuffer.length > 250) {
      const pttCond = await humanizeAudioToWhatsAppPtt(rawBuffer, {
        inputExt: inExt,
        micProfile: String(req.body?.micProfile || engineConfig.defaultMicProfile || 'whatsapp_real'),
      });
      directBlindadaMedia = store.saveMediaAsset(ws.id, {
        kind: 'audio',
        filename: `voz-direta-${Date.now().toString().slice(-5)}.${pttCond.ext || 'ogg'}`,
        mimetype: pttCond.mimetype || 'audio/ogg; codecs=opus',
        buffer: pttCond.buffer,
        ptt: true,
        seconds: pttCond.seconds || 0,
        waveformBase64: pttCond.waveform ? Buffer.from(pttCond.waveform).toString('base64') : '',
        humanized: Boolean(pttCond.humanized),
        voiceLabel: 'Minha Voz Direta Blindada (AES-256)',
      });
      delete directBlindadaMedia.absPath;
    }

    // Optional: immediately synthesize sample/encrypted PTT in the user's chosen Cloned / Generated Voice
    let generatedVoice = null;
    if (req.body?.synthesizePreview) {
      const preferredClones = store.listVoiceProfiles(ws.id);
      const voiceId = String(req.body?.voiceId || preferredClones[0]?.voiceId || 'edge:pt-BR-AntonioNeural').trim();
      const voiceProfile = voiceId.startsWith('clone:')
        ? store.getVoiceProfile(ws.id, voiceId, { includeBuffer: true })
        : null;
      if (voiceId.startsWith('clone:') && !voiceProfile) {
        return res.status(404).json({ ok: false, error: 'Voz clonada selecionada não foi encontrada no cofre.' });
      }
      const isAdminOwner = req.ctx.user?.role === 'admin' && !req.ctx.impersonating?.active;
      if (voiceProfile && resolvePlanTierLevel(req.ctx) < 2) {
        return res.status(403).json({
          ok: false,
          upgradeRequired: true,
          minPlan: 'Semanal',
          error: 'A síntese com Voz Clonada está disponível a partir do plano Semanal.',
        });
      }
      if (voiceProfile && !isAdminOwner) {
        const vq = store.getVoiceCloneQuotaState(ws.id);
        if (vq.exceeded) {
          return res.status(429).json({
            ok: false,
            quotaExceeded: true,
            voiceQuota: vq,
            error: `Cota mensal de clonagem de voz atingida (${vq.used}/${vq.limit}).`,
          });
        }
      }

      const sampleRec = {
        name: String(req.body?.sampleName || 'Cliente').trim(),
        occasion: String(req.body?.sampleOccasion || 'simulou').trim(),
        obs: '',
        vars: {
          nome: String(req.body?.sampleName || 'Cliente').trim(),
          valor_simulado: 'R$ 297,00',
          link: destUrl && !destUrl.includes('{{') ? destUrl : 'https://dispatchbrazil.sbs',
        },
      };
      const sampleScript = renderTemplate(templates.spokenTemplate || sttResult.text, sampleRec).text;
      let synth = null;
      const canUseDirectVc = Boolean(
        req.body?.directVoiceConvert !== false &&
        rawBuffer && rawBuffer.length > 250 &&
        voiceProfile &&
        engineConfig?.customUrl &&
        !String(templates.spokenTemplate || '').includes('{{')
      );
      if (canUseDirectVc) {
        try {
          const vc = await convertSpeechToVoiceProfile({
            sourceBuffer: rawBuffer,
            inputExt: inExt,
            voiceProfile,
            micProfile: req.body?.micProfile || voiceProfile?.micProfile || engineConfig.defaultMicProfile || 'estudio',
            engineConfig,
            dataDir: DATA_DIR,
          });
          synth = {
            ...vc,
            voiceId,
            lang: voiceProfile?.baseLang || 'pt-BR',
            spokenScript: sampleScript,
            companionText: '',
            directVc: true,
          };
        } catch (vcErr) {
          console.warn('[Live Record Seed-VC /vc fallback -> TTS]', vcErr?.message || vcErr);
        }
      }
      if (!synth) {
        synth = await synthesizeVoiceMessage({
          text: sampleScript,
          voiceId,
          voiceProfile,
          targetLang: req.body?.targetLang || engineConfig.defaultLang || 'auto',
          style: req.body?.style || voiceProfile?.defaultStyle || engineConfig.defaultStyle || 'natural',
          micProfile: req.body?.micProfile || voiceProfile?.micProfile || engineConfig.defaultMicProfile || 'whatsapp_real',
          autoTranslate: Boolean(req.body?.autoTranslate),
          deliveryMode: req.body?.deliveryMode || engineConfig.defaultDeliveryMode || 'audio_plus_links',
          engineConfig,
          aiConfig: aiCfg,
          dataDir: DATA_DIR,
          publicBaseUrl: resolvePublicBaseUrl(req),
          allowNeuralFallback: req.body?.allowNeuralFallback !== undefined
            ? Boolean(req.body.allowNeuralFallback)
            : Boolean(engineConfig.fallbackToNeural),
        });
      }
      if (synth.cloned && !synth.isFallback && !synth.cached) {
        try { store.incrementVoiceCloneUsage(ws.id, 1); } catch {}
      }

      let savedGeneratedMedia = null;
      if (req.body?.saveGeneratedToMedia) {
        const safeV = String(synth.voiceName || 'voz-gerada').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 32);
        savedGeneratedMedia = store.saveMediaAsset(ws.id, {
          kind: 'audio',
          filename: `${safeV}-${Date.now().toString().slice(-5)}.${synth.ext}`,
          mimetype: synth.mimetype,
          buffer: synth.buffer,
          ptt: true,
          seconds: synth.seconds,
          waveformBase64: synth.waveform ? Buffer.from(synth.waveform).toString('base64') : '',
          humanized: Boolean(synth.humanized),
          voiceLabel: `${synth.voiceName} (AES-256)`,
        });
        delete savedGeneratedMedia.absPath;
      }

      generatedVoice = {
        audioBase64: synth.buffer.toString('base64'),
        mimetype: synth.mimetype,
        ext: synth.ext,
        seconds: synth.seconds,
        waveform: synth.waveform ? Array.from(synth.waveform) : [],
        voiceId: synth.voiceId,
        voiceName: synth.voiceName,
        cloned: synth.cloned,
        directVc: Boolean(synth.directVc),
        encryptedVault: true,
        engine: isAdminOwner ? synth.engine : (synth.cloned ? 'neural_clone' : 'neural_preset'),
        engineLabel: isAdminOwner ? synth.engineLabel : (synth.cloned ? (synth.directVc ? 'Voz Clonada (Voz-para-Voz Direto)' : (synth.isFallback ? 'Voz Neural (fallback)' : 'Voz Clonada Neural')) : 'Voz Pronta Neural'),
        lang: synth.lang,
        spokenScript: synth.spokenScript,
        companionText: synth.companionText,
        media: savedGeneratedMedia,
      };
    }

    audit(req, 'LIVE_VOICE_RECORD', sttResult.engine, `${templates.rawTranscript.slice(0, 70)}${generatedVoice ? ` -> ${generatedVoice.voiceName}` : ''}`);
    return res.json({
      ok: true,
      transcript: templates.rawTranscript,
      spokenTemplate: templates.spokenTemplate,
      textTemplate: templates.textTemplate,
      sttEngine: sttResult.engine,
      sttEngineLabel: sttResult.engineLabel,
      sttLatencyMs: sttResult.latencyMs,
      directBlindadaMedia,
      generatedVoice,
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err?.message || String(err) });
  }
});

// Backward-compatible WA status / logout
app.get('/v1/whatsapp/status', requireAuth, async (req, res) => {
  try {
    const wsId = req.ctx.workspace.id;
    const requestedId = String(req.query.channelId || '').trim();
    const started = await waManager.ensureChannelStarted(wsId, requestedId || undefined);
    const channels = waManager.listWorkspaceChannelsStatus(wsId);
    const active = started ? waManager.getChannelStatus(started.ch) : (channels[0] || { status: 'idle', ready: false, hasQr: false, qrDataUrl: null, me: null, lastError: '' });
    return res.json({ ok: true, ...active, maxChannels: req.ctx.workspace.maxChannels, channels });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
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
  const items = store
    .recentSendLogs(req.ctx.workspace.id, Math.min(500, limit * 2))
    .filter((x) => x.source !== 'wa_sync' && x.source !== 'phone_human')
    .slice(0, limit);
  return res.json({ ok: true, items });
});

app.delete('/v1/logs', requireAuth, (req, res) => {
  if (req.ctx.user.role !== 'admin' && store.getSplitConfig(req.ctx.workspace.id).enabled) {
    return res.status(403).json({ ok: false, error: 'Histórico protegido pela auditoria financeira 50/50. Apenas o Admin pode limpar logs.' });
  }
  store.clearSendLogs(req.ctx.workspace.id);
  return res.json({ ok: true, cleared: true });
});

app.post('/v1/logs/clear', requireAuth, (req, res) => {
  if (req.ctx.user.role !== 'admin' && store.getSplitConfig(req.ctx.workspace.id).enabled) {
    return res.status(403).json({ ok: false, error: 'Histórico protegido pela auditoria financeira 50/50. Apenas o Admin pode limpar logs.' });
  }
  store.clearSendLogs(req.ctx.workspace.id);
  return res.json({ ok: true, cleared: true });
});

// ---- Dual AI Config (Workspace) ----
app.get('/v1/ai/config', requireAuth, (req, res) => {
  const isAdminOwner = req.ctx.user.role === 'admin' && !req.ctx.impersonating?.active;
  const status = getWorkspaceAiPublicStatus(req.ctx.workspace.id);
  if (!isAdminOwner) {
    return res.json({
      ok: true,
      configured: status.configured,
      source: status.source === 'panel' ? 'platform' : status.source,
      usesQuota: status.usesQuota,
      quotaExceeded: status.quotaExceeded,
      quota: status.quota,
      platformAiAvailable: status.platformAiAvailable,
    });
  }
  return res.json({ ok: true, ...status });
});

app.post('/v1/ai/config', requireAuth, requireAdmin, (req, res) => {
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

app.delete('/v1/ai/config', requireAuth, requireAdmin, (req, res) => {
  store.kvDelete(req.ctx.workspace.id, 'ai_config');
  return res.json({ ok: true, ...getWorkspaceAiPublicStatus(req.ctx.workspace.id) });
});

app.post('/v1/ai/test', requireAuth, requireAdmin, async (req, res) => {
  try {
    let aiCfg = resolveWorkspaceAi(req.ctx.workspace.id);
    const reqProv = AI_PROVIDERS[req.body?.provider] ? req.body.provider : null;
    const overrideKey = String(req.body?.apiKey || '').trim();
    if (reqProv === 'free_auto') {
      aiCfg = {
        ...FREE_BUILTIN_AI_CONFIG,
        model: String(req.body?.model || FREE_BUILTIN_AI_CONFIG.model).trim() || FREE_BUILTIN_AI_CONFIG.model,
      };
    } else if (overrideKey) {
      let prov = reqProv || 'groq';
      let reqModel = String(req.body?.model || '').trim();
      if (prov !== 'custom') {
        const detected = detectProviderFromApiKey(overrideKey);
        if (detected && detected !== prov) {
          prov = detected;
          reqModel = AI_PROVIDERS[detected].defaultModel;
        }
      }
      const meta = AI_PROVIDERS[prov];
      aiCfg = {
        configured: true,
        source: 'test',
        usesQuota: false,
        provider: prov,
        apiKey: overrideKey,
        model: reqModel || meta.defaultModel,
        baseUrl: prov === 'custom' ? String(req.body?.baseUrl || '').trim() : meta.baseUrl,
      };
    }
    if (!isAiConfigRunnable(aiCfg)) {
      return res.status(400).json({
        ok: false,
        error: aiCfg.quotaExceeded ? 'Cota mensal de IA inclusa esgotada.' : 'Nenhuma IA configurada ainda.',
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
      timeoutMs: 22000,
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

app.post('/v1/ai/generate-copy', requireAuth, async (req, res) => {
  try {
    const rawUrl = String(req.body?.url || '').trim();
    const destinationUrl = String(req.body?.destinationUrl || '').trim();
    const includeLink = Boolean(req.body?.includeLink);
    const userBrief = String(req.body?.context || '').trim();
    const currentCopy = String(req.body?.currentCopy || '').trim();
    const niche = NICHE_PRESETS[req.body?.niche] ? req.body.niche : 'auto';
    const occasion = String(req.body?.occasion || 'default').trim().toLowerCase() || 'default';
    const mode = req.body?.mode === 'all' ? 'all' : 'single';
    const style = COPY_STYLES[req.body?.style] ? req.body.style : 'direto_conversao';
    const language = ['auto', 'pt-BR', 'es', 'en'].includes(req.body?.language) ? req.body.language : 'auto';
    const availableVars = Array.isArray(req.body?.availableVars) ? req.body.availableVars : [];
    const sampleLead = req.body?.sampleLead && typeof req.body.sampleLead === 'object' ? req.body.sampleLead : null;
    const cachedPageBrief = req.body?.cachedPageBrief && typeof req.body.cachedPageBrief === 'object' ? req.body.cachedPageBrief : null;

    if (!rawUrl && !destinationUrl && !userBrief && !currentCopy) {
      return res.status(400).json({
        ok: false,
        error: 'Cole a URL da página/oferta ou descreva o produto no campo de contexto para a IA gerar a copy.',
      });
    }

    const wsForAi = store.getWorkspaceById(req.ctx.workspace.id) || req.ctx.workspace;
    if (wsForAi?.aiMode === 'disabled' && req.ctx.user?.role !== 'admin') {
      return res.status(403).json({ ok: false, error: 'A IA está desativada para esta conta.' });
    }
    const aiCfg = resolveWorkspaceAi(req.ctx.workspace.id);
    if (aiCfg?.quotaExceeded && req.ctx.user?.role !== 'admin') {
      return res.status(429).json({ ok: false, error: 'Cota mensal de gerações IA atingida. Faça upgrade na aba Planos.' });
    }

    let pageBrief = null;
    let urlWarning = '';
    const scrapeTargetUrl = rawUrl || destinationUrl;
    if (scrapeTargetUrl) {
      const normalizedReq = /^https?:\/\//i.test(scrapeTargetUrl) ? scrapeTargetUrl : `https://${scrapeTargetUrl}`;
      if (cachedPageBrief && cachedPageBrief.ok && cachedPageBrief.url === normalizedReq) {
        pageBrief = cachedPageBrief;
      } else {
        const fetched = await fetchAndExtractPageBrief(scrapeTargetUrl);
        if (!fetched.ok) {
          if (!userBrief && !currentCopy) {
            return res.status(422).json({
              ok: false,
              error: `${fetched.error} Cole o texto/resumo da página no campo de contexto abaixo que a IA gera na hora.`,
            });
          }
          urlWarning = fetched.error;
        } else {
          pageBrief = fetched;
        }
      }
    }

    let gen = null;
    let localNotice = '';
    let effectiveSource = aiCfg.source || 'free_builtin';
    const activeCfg = isAiConfigRunnable(aiCfg) ? aiCfg : FREE_BUILTIN_AI_CONFIG;

    gen = await generateCampaignCopyWithAI({
      aiConfig: activeCfg,
      pageBrief,
      userBrief,
      niche,
      occasion,
      mode,
      style,
      language,
      availableVars,
      sampleLead,
      currentCopy,
      includeLink,
      destinationUrl,
    });

    // Resilient cascade: if a user/master paid key failed (401/429/etc), auto-fallback to Free Built-in AI Pool
    if (!gen.ok && activeCfg.provider !== 'free_auto') {
      const primaryErr = gen.error || 'falha na chave configurada';
      const freeAttempt = await generateCampaignCopyWithAI({
        aiConfig: FREE_BUILTIN_AI_CONFIG,
        pageBrief,
        userBrief,
        niche,
        occasion,
        mode,
        style,
        language,
        availableVars,
        sampleLead,
        currentCopy,
        includeLink,
        destinationUrl,
      });
      if (freeAttempt.ok) {
        gen = freeAttempt;
        effectiveSource = 'free_builtin';
        localNotice = `Chave configurada falhou (${primaryErr}) — gerado automaticamente pelo motor grátis embutido (${freeAttempt.model}).`;
      }
    } else if (gen.ok && activeCfg.usesQuota) {
      store.incrementAiUsage(req.ctx.workspace.id, mode === 'all' ? 3 : 1);
    }

    // Last-resort local reader fallback if all remote LLM endpoints are unreachable
    if (!gen || !gen.ok) {
      const remoteErr = gen?.error || 'sem resposta externa';
      gen = buildSmartHeuristicCopy({
        pageBrief,
        userBrief,
        occasion,
        mode,
        style,
        language,
        availableVars,
        sampleLead,
        includeLink,
        destinationUrl,
      });
      effectiveSource = 'local_reader';
      localNotice = `Motor LLM temporariamente ocupado (${remoteErr}) — copy estruturada pelo leitor local; clique em gerar novamente em alguns segundos.`;
    }

    return res.json({
      ok: true,
      mode: gen.mode,
      occasion: gen.occasion,
      niche: gen.niche || niche,
      copy: gen.copy,
      templates: gen.templates || null,
      effectiveLink: gen.effectiveLink || '',
      summary: gen.summary || '',
      language: gen.language,
      style: gen.style,
      provider: gen.provider,
      model: gen.model,
      latencyMs: gen.latencyMs,
      source: gen.localEngine ? 'local_reader' : effectiveSource,
      localEngine: Boolean(gen.localEngine),
      localNotice: localNotice || undefined,
      urlWarning: urlWarning || undefined,
      pageBrief: pageBrief
        ? {
            ok: true,
            url: pageBrief.url,
            title: pageBrief.title,
            siteName: pageBrief.siteName,
            description: pageBrief.description,
            headings: pageBrief.headings,
            bullets: pageBrief.bullets,
            ctas: pageBrief.ctas,
            prices: pageBrief.prices,
            jsonLd: pageBrief.jsonLd,
            text: pageBrief.text,
            language: pageBrief.language,
            source: pageBrief.source,
            charCount: pageBrief.charCount,
            fetchMs: pageBrief.fetchMs,
          }
        : null,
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
app.get('/v1/tracking/config', requireAuth, requireAdmin, (req, res) => {
  return res.json({ ok: true, ...getWorkspaceTrackingPublicStatus(req.ctx.workspace.id) });
});

app.post('/v1/tracking/config', requireAuth, requireAdmin, (req, res) => {
  try {
    const wsId = req.ctx.workspace.id;
    const prev = store.kvGet(wsId, 'tracking_config')?.value || {};
    const url = cleanBaseUrl(req.body?.baseUrl || prev.baseUrl || '');
    if (!url) throw new Error('Informe uma URL válida do painel de tracking (https://...).');
    assertSafeExternalUrl(url, 'URL do tracking');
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

app.delete('/v1/tracking/config', requireAuth, requireAdmin, (req, res) => {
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

app.get('/v1/tracking/offers', requireAuth, requireAdmin, async (req, res) => {
  try {
    const data = await fetchTrackingEndpoint(req.ctx.workspace.id, { metaOnly: '1' });
    return res.json({ ok: true, offers: data.offers || [], generatedAt: data.generatedAt || '' });
  } catch (err) {
    return res.status(err.status || 502).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/tracking/pull', requireAuth, requireAdmin, async (req, res) => {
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

// ---- Universal Webhook Config & Receiver (with Multi-Step Cadence + Revenue Attribution) ----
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
    webhookStopOnReply: ws.webhookStopOnReply,
    autoOptoutEnabled: ws.autoOptoutEnabled,
    autoOptoutKeywords: ws.autoOptoutKeywords,
    cadence: getWorkspaceCadence(ws.id),
    voice: getWorkspaceWebhookVoice(ws.id),
    fieldMap: getWorkspaceFieldMap(ws.id),
    trackingOutbound: getWorkspaceTrackingOutboundPublic(ws.id),
    platforms: WEBHOOK_PLATFORMS,
  };
}

app.get('/v1/webhooks/config', requireAuth, (req, res) => {
  const ws = store.getWorkspaceById(req.ctx.workspace.id);
  return res.json({ ok: true, ...buildWebhookConfigPayload(req, ws) });
});

app.post('/v1/webhooks/config', requireAuth, (req, res) => {
  try {
    const body = req.body || {};
    const tier = resolvePlanTierLevel(req.ctx);
    const hasOnlyOptOut = Object.keys(body).length > 0
      && Object.keys(body).every((k) => k === 'autoOptoutEnabled' || k === 'autoOptoutKeywords');
    if (tier < 2 && !hasOnlyOptOut) {
      return res.status(403).json({
        ok: false,
        upgradeRequired: true,
        minPlan: 'Semanal',
        error: 'Os Webhooks de checkout estão disponíveis a partir do plano Semanal. Faça upgrade na aba Planos.',
      });
    }
    const ws = store.updateWebhookSettings(req.ctx.workspace.id, body);
    if (tier >= 2 && body?.cadence && typeof body.cadence === 'object') {
      saveWorkspaceCadence(req.ctx.workspace.id, body.cadence);
    }
    if (tier >= 2 && body?.voice && typeof body.voice === 'object') {
      saveWorkspaceWebhookVoice(req.ctx.workspace.id, body.voice);
    }
    if (tier >= 2 && body?.fieldMap && typeof body.fieldMap === 'object') {
      saveWorkspaceFieldMap(req.ctx.workspace.id, body.fieldMap);
    }
    if (tier >= 2 && body?.trackingOutbound && typeof body.trackingOutbound === 'object') {
      saveWorkspaceTrackingOutbound(req.ctx.workspace.id, body.trackingOutbound);
    }
    audit(req, 'WEBHOOK_CONFIG_SAVED', ws.name, `auto=${ws.webhookAutoEnabled}, stopOnReply=${ws.webhookStopOnReply}, optOut=${ws.autoOptoutEnabled}`);
    return res.json({ ok: true, ...buildWebhookConfigPayload(req, ws) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/webhooks/rotate-token', requireAuth, (req, res) => {
  store.rotateWorkspaceWebhookToken(req.ctx.workspace.id);
  const ws = store.getWorkspaceById(req.ctx.workspace.id);
  audit(req, 'WEBHOOK_TOKEN_ROTATED', ws.name, 'URL secreta de webhook girada');
  return res.json({ ok: true, ...buildWebhookConfigPayload(req, ws) });
});

function ingestWebhookPayload(ws, { body, headers, querySource }) {
  const cfg = readConfig();
  const fieldMap = getWorkspaceFieldMap(ws.id);
  const parsed = parseUniversalWebhook({
    body,
    headers,
    querySource,
    normalizePhoneFn: normalizePhone,
    prefix: ws.phonePrefix || cfg.phoneCountryPrefix,
    fieldMap,
  });

  if (!parsed.ok) {
    return { ok: false, statusCode: 400, error: 'Payload sem telefone válido reconhecível (phone/telefone/mobile/whatsapp).' };
  }

  let canceledCount = 0;
  let attributedRevenue = 0;
  let attributedSendLogId = 0;
  let ledgerEntry = null;
  let refundedEntry = null;
  if (parsed.isRefund) {
    const keys = phoneMatchKeys(parsed.phone);
    canceledCount = store.cancelPendingRecoveriesForPhone(ws.id, keys, {
      status: 'canceled_refund',
      error: 'Estorno/reembolso recebido — recuperação cancelada',
    });
    refundedEntry = store.markLedgerRefunded(ws.id, {
      orderRef: parsed.orderRef,
      phoneKeys: keys,
      note: `Estorno/Reembolso via ${parsed.source} (${parsed.eventType || 'refund'})`,
    });
    const savedRefund = store.insertWebhookEvent(ws.id, {
      source: parsed.source,
      eventType: parsed.eventType,
      occasion: 'reembolso',
      phone: parsed.phone,
      name: parsed.name,
      email: parsed.email,
      orderRef: parsed.orderRef,
      amount: parsed.amount,
      vars: parsed.vars,
      raw: body,
      status: 'refunded',
      scheduledFor: '',
    });
    void fireWorkspaceTrackingOutbound(ws.id, {
      kind: 'refund',
      source: parsed.source,
      occasion: 'reembolso',
      phone: parsed.phone,
      name: parsed.name,
      email: parsed.email,
      product: parsed.product,
      orderRef: parsed.orderRef,
      amount: parsed.amount,
      currency: parsed.currency,
      paymentMethod: parsed.paymentMethod,
      tracking: parsed.tracking,
    });
    return {
      ok: true,
      statusCode: 200,
      event: savedRefund,
      refunded: true,
      canceledPreviousRecoveries: canceledCount,
      refundedEntry,
    };
  } else if (parsed.occasion === 'pos_venda') {
    const keys = phoneMatchKeys(parsed.phone);
    canceledCount = store.cancelPendingRecoveriesForPhone(ws.id, keys, {
      status: 'canceled_paid',
      error: 'Pagamento aprovado antes do disparo',
    });
    const grossVal = store.parseCurrencyNumber(parsed.amount);
    if (grossVal > 0) {
      const dedupKey = parsed.orderRef
        ? `order:${parsed.orderRef}`
        : `wh:${parsed.source}:${parsed.phone}:${grossVal.toFixed(2)}:${new Date().toISOString().slice(0, 13)}`;
      const ledRes = recordPaidConversionIntoLedger(ws.id, {
        dedupKey,
        source: parsed.source,
        offerName: parsed.product || parsed.vars?.oferta || '',
        phone: parsed.phone,
        customerName: parsed.name,
        orderRef: parsed.orderRef,
        currency: parsed.currency,
        grossAmount: grossVal,
        rawAmount: parsed.amount,
        paidAt: new Date().toISOString(),
        status: 'confirmed',
      });
      ledgerEntry = ledRes.entry;
      if (ledRes.attributed) {
        attributedSendLogId = Number(ledRes.prevSend?.id || 0);
        attributedRevenue = grossVal;
      }
    }
    void fireWorkspaceTrackingOutbound(ws.id, {
      kind: 'paid',
      source: parsed.source,
      occasion: 'pos_venda',
      phone: parsed.phone,
      name: parsed.name,
      email: parsed.email,
      product: parsed.product,
      orderRef: parsed.orderRef,
      amount: parsed.amount,
      currency: parsed.currency,
      paymentMethod: parsed.paymentMethod,
      attributedRevenue,
      tracking: parsed.tracking,
    });
  } else if (parsed.occasion === 'pendente') {
    void fireWorkspaceTrackingOutbound(ws.id, {
      kind: 'pending',
      source: parsed.source,
      occasion: parsed.occasion,
      phone: parsed.phone,
      name: parsed.name,
      email: parsed.email,
      product: parsed.product,
      orderRef: parsed.orderRef,
      amount: parsed.amount,
      currency: parsed.currency,
      paymentMethod: parsed.paymentMethod,
      tracking: parsed.tracking,
    });
  }

  const wsTier = ws.id === ADMIN_WORKSPACE_ID ? 5 : resolvePlanTierLevel({ workspace: ws, user: { role: 'client' } });
  const canAutoWebhook = wsTier >= 2 && ws.webhookAutoEnabled;
  const blacklisted = store.isBlacklisted(ws.id, parsed.phone, phoneMatchKeys);
  const cadence = getWorkspaceCadence(ws.id);
  const activeCadenceSteps = cadence.enabled ? cadence.steps.filter((s) => s.enabled) : [];

  // Deduplicate gateway retries on unpaid events (same order_ref/phone+occasion within 6h)
  if (parsed.occasion !== 'pos_venda' && typeof store.hasRecentScheduledWebhookEvent === 'function') {
    const dup = store.hasRecentScheduledWebhookEvent(ws.id, {
      source: parsed.source,
      orderRef: parsed.orderRef,
      phone: parsed.phone,
      occasion: parsed.occasion,
      hours: 6,
    });
    if (dup) {
      return {
        ok: true,
        statusCode: 200,
        deduplicated: true,
        event: dup,
        canceledPreviousRecoveries: canceledCount,
      };
    }
  }

  // Multi-step cadence scheduling for unpaid events when auto-recovery + cadence are enabled (relative chaining)
  if (!blacklisted && canAutoWebhook && parsed.occasion !== 'pos_venda' && activeCadenceSteps.length > 1) {
    const cadenceGroupId = 'cad_' + crypto.randomBytes(5).toString('hex');
    const createdEvents = [];
    let prevTime = new Date();
    let prevDelayMin = 0;
    for (let idx = 0; idx < activeCadenceSteps.length; idx++) {
      const step = activeCadenceSteps[idx];
      const stepDelay = Math.max(1, Number(step.delayMin || 15));
      const deltaMin = idx === 0 ? stepDelay : Math.max(15, stepDelay - prevDelayMin);
      const scheduledFor = computeScheduledTime({
        delayMin: deltaMin,
        windowStart: ws.webhookWindowStart,
        windowEnd: ws.webhookWindowEnd,
        now: prevTime,
      });
      prevTime = new Date(scheduledFor);
      prevDelayMin = stepDelay;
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
        raw: idx === 0 ? body : {},
        status: 'scheduled',
        scheduledFor,
        cadenceGroupId,
        stepIndex: idx + 1,
        stepTotal: activeCadenceSteps.length,
        stepMessage: step.message || '',
        mediaId: step.mediaId || '',
      });
      createdEvents.push(saved);
    }
    return {
      ok: true,
      statusCode: 200,
      event: createdEvents[0],
      cadenceStepsScheduled: createdEvents.length,
      canceledPreviousRecoveries: canceledCount,
    };
  }

  let status = 'inbox';
  let scheduledFor = '';
  let mediaId = '';
  if (blacklisted) {
    status = 'skipped_blacklist';
  } else if (canAutoWebhook) {
    const allowAuto = parsed.occasion !== 'pos_venda' || ws.webhookAutoPosVenda;
    if (allowAuto) {
      status = 'scheduled';
      scheduledFor = computeScheduledTime({
        delayMin: parsed.occasion === 'pos_venda' ? 1 : ws.webhookDelayMin,
        windowStart: ws.webhookWindowStart,
        windowEnd: ws.webhookWindowEnd,
      });
      if (parsed.occasion !== 'pos_venda' && activeCadenceSteps[0]?.mediaId) {
        mediaId = activeCadenceSteps[0].mediaId;
      }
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
    mediaId,
    attributedRevenue,
    attributedSendLogId,
  });

  return {
    ok: true,
    statusCode: 200,
    event: saved,
    canceledPreviousRecoveries: canceledCount,
    attributedRevenue,
    ledgerEntry,
    refundedEntry,
  };
}

// Public Universal Webhook Receiver (POST JSON / form-urlencoded AND GET postback query params)
function handlePublicWebhookIn(req, res) {
  const ws = store.getWorkspaceByWebhookToken(req.params.webhookToken);
  if (!ws || ws.status !== 'active') {
    return res.status(404).json({ ok: false, error: 'Webhook inválido ou conta pausada.' });
  }
  const hasBody = req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0;
  const payload = hasBody ? req.body : (req.query || {});
  const result = ingestWebhookPayload(ws, {
    body: payload,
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
    deduplicated: Boolean(result.deduplicated),
    refunded: Boolean(result.refunded),
    canceledPreviousRecoveries: result.canceledPreviousRecoveries,
  } : { ok: false, error: result.error });
}
app.post('/v1/webhooks/in/:webhookToken', handlePublicWebhookIn);
app.get('/v1/webhooks/in/:webhookToken', handlePublicWebhookIn);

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
  const tier = resolvePlanTierLevel(req.ctx);
  if (tier < 2) {
    return res.status(403).json({ ok: false, upgradeRequired: true, error: 'Simulador de Webhook disponível a partir do Plano Semanal.' });
  }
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

// Dry-run or live test of ANY gateway/tracking JSON payload (so clients can verify any platform in 1 second)
app.post('/v1/webhooks/test-payload', requireAuth, (req, res) => {
  try {
    const ws = store.getWorkspaceById(req.ctx.workspace.id);
    const cfg = readConfig();
    let sample = req.body?.payload;
    if (typeof sample === 'string') {
      sample = JSON.parse(sample);
    }
    if (!sample || typeof sample !== 'object') {
      return res.status(400).json({ ok: false, error: 'Cole um JSON válido de exemplo do seu gateway ou tracking.' });
    }
    const overrideMap = req.body?.fieldMap && typeof req.body.fieldMap === 'object'
      ? req.body.fieldMap
      : getWorkspaceFieldMap(ws.id);
    const parsed = parseUniversalWebhook({
      body: sample,
      headers: {},
      querySource: req.body?.source || '',
      normalizePhoneFn: normalizePhone,
      prefix: ws.phonePrefix || cfg.phoneCountryPrefix,
      fieldMap: overrideMap,
    });
    return res.json({
      ok: true,
      recognized: parsed.ok,
      parsed: {
        source: parsed.source,
        eventType: parsed.eventType,
        occasion: parsed.occasion,
        phone: parsed.phone,
        name: parsed.name,
        email: parsed.email,
        product: parsed.product,
        amount: parsed.amount,
        currency: parsed.currency,
        orderRef: parsed.orderRef,
        checkoutUrl: parsed.checkoutUrl,
        pixCode: parsed.pixCode ? `${parsed.pixCode.slice(0, 36)}...` : '',
        paymentMethod: parsed.paymentMethod,
        tracking: parsed.tracking,
      },
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: `JSON inválido: ${err.message || String(err)}` });
  }
});

// Test UTMify S2S / Custom Tracking Postback delivery
app.post('/v1/webhooks/tracking-outbound/test', requireAuth, async (req, res) => {
  try {
    const tier = resolvePlanTierLevel(req.ctx);
    if (tier < 2) {
      return res.status(403).json({ ok: false, error: 'Tracking de saída disponível a partir do Plano Semanal.' });
    }
    const wsId = req.ctx.workspace.id;
    const cfg = getWorkspaceTrackingOutbound(wsId);
    if ((!cfg.utmifyEnabled || !cfg.utmifyToken) && (!cfg.postbackEnabled || !cfg.postbackUrl)) {
      return res.status(400).json({ ok: false, error: 'Ative e salve primeiro o Token da UTMify ou a URL de Postback.' });
    }
    const results = await fireWorkspaceTrackingOutbound(wsId, {
      kind: 'test',
      source: 'dispatch_test',
      occasion: 'pos_venda',
      phone: '5511999991111',
      name: 'Teste Dispatch',
      email: 'teste@dispatchbrazil.sbs',
      product: 'Teste Integração',
      orderRef: `TEST-${Date.now()}`,
      amount: 'R$ 197,00',
      currency: 'BRL',
      paymentMethod: 'pix',
      tracking: { utm_source: 'dispatch', utm_campaign: 'teste_conexao', src: 'dispatch' },
    }, { forceTest: true });
    return res.json({
      ok: results.some((r) => r.ok),
      results,
      trackingOutbound: getWorkspaceTrackingOutboundPublic(wsId),
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

// Universal Client Lead Pull from ANY CSV URL, Google Sheets CSV, or JSON API/Tracking endpoint
function normalizePullUrl(rawUrl) {
  let u = String(rawUrl || '').trim();
  // Auto-convert Google Sheets share/edit/pubhtml links into direct CSV export
  const gsMatch = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i.exec(u);
  if (gsMatch && !/output=csv|format=csv/i.test(u)) {
    const gidMatch = /[?#&]gid=(\d+)/i.exec(u);
    const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
    u = `https://docs.google.com/spreadsheets/d/${gsMatch[1]}/export?format=csv${gidParam}`;
  }
  return u;
}

app.post('/v1/leads/pull-url', requireAuth, async (req, res) => {
  try {
    const ws = req.ctx.workspace;
    const cfg = readConfig();
    const rawUrl = normalizePullUrl(req.body?.url || '');
    if (!rawUrl) {
      return res.status(400).json({ ok: false, error: 'Informe a URL da planilha (Google Sheets/CSV) ou API JSON.' });
    }
    const safeUrl = await assertSafeExternalUrlWithDns(rawUrl, 'URL da lista');
    const bearer = String(req.body?.bearerToken || '').trim();
    const headerName = String(req.body?.headerName || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    const headerValue = String(req.body?.headerValue || '').trim();

    const headers = { Accept: 'application/json, text/csv, text/plain, */*', 'User-Agent': 'Dispatch-ListPull/1.0' };
    if (bearer) headers.Authorization = bearer.startsWith('Bearer ') ? bearer : `Bearer ${bearer}`;
    if (headerName && headerValue && !/^host|cookie|content-length$/i.test(headerName)) {
      headers[headerName] = headerValue;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let text = '';
    let contentType = '';
    try {
      const resp = await fetch(safeUrl, { method: 'GET', signal: controller.signal, headers, redirect: 'follow' });
      if (resp.url && resp.url !== safeUrl) {
        await assertSafeExternalUrlWithDns(resp.url, 'Redirecionamento da URL');
      }
      if (!resp.ok) {
        return res.status(502).json({ ok: false, error: `A URL respondeu HTTP ${resp.status}. Verifique se a planilha está pública ou se o token está correto.` });
      }
      contentType = String(resp.headers.get('content-type') || '').toLowerCase();
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length > 2 * 1024 * 1024) {
        return res.status(413).json({ ok: false, error: 'Arquivo/resposta maior que 2 MB. Filtre a lista antes de puxar.' });
      }
      text = buf.toString('utf8').replace(/^\uFEFF/, '').trim();
    } finally {
      clearTimeout(timer);
    }

    if (!text) {
      return res.status(400).json({ ok: false, error: 'A URL retornou conteúdo vazio.' });
    }
    if (/^<!doctype html|^<html/i.test(text)) {
      return res.status(400).json({ ok: false, error: 'A URL retornou uma página HTML (ex.: tela de login). No Google Sheets, use "Arquivo → Compartilhar → Publicar na Web → CSV" ou deixe "Qualquer pessoa com o link pode ver".' });
    }

    const blSet = store.buildBlacklistSet(ws.id, phoneMatchKeys);
    const prefix = ws.phonePrefix || cfg.phoneCountryPrefix;
    const fieldMap = getWorkspaceFieldMap(ws.id);
    let extractedLeads = [];
    let detectedFormat = 'csv';

    if (contentType.includes('json') || text.startsWith('{') || text.startsWith('[')) {
      detectedFormat = 'json';
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        return res.status(400).json({ ok: false, error: 'A resposta parecia JSON mas não é um JSON válido.' });
      }
      const arr = Array.isArray(json)
        ? json
        : (json.leads || json.data || json.items || json.orders || json.records || json.results || json.rows || (typeof json === 'object' ? [json] : []));
      if (!Array.isArray(arr) || !arr.length) {
        return res.status(400).json({ ok: false, error: 'Nenhum lead encontrado no JSON retornado.' });
      }
      for (const item of arr.slice(0, 2000)) {
        if (!item || typeof item !== 'object') continue;
        const parsed = parseUniversalWebhook({
          body: item,
          normalizePhoneFn: normalizePhone,
          prefix,
          fieldMap,
        });
        if (!parsed.ok || !parsed.phone) continue;
        if (isInSet(blSet, parsed.phone)) continue;
        extractedLeads.push({
          phone: parsed.phone,
          name: parsed.name || '',
          occasion: parsed.occasion || 'geral',
          vars: parsed.vars || {},
        });
      }
    } else {
      const parsedCsv = parseRecipientList(text, {
        normalizePhoneFn: normalizePhone,
        prefix,
        transport: 'whatsapp',
      });
      for (const item of parsedCsv.slice(0, 2000)) {
        if (!item.phone || isInSet(blSet, item.phone)) continue;
        extractedLeads.push({
          phone: item.phone,
          name: item.name || '',
          occasion: item.occasion || 'geral',
          vars: item.vars || {},
        });
      }
    }

    if (!extractedLeads.length) {
      return res.status(400).json({ ok: false, error: 'Nenhum telefone válido encontrado nessa URL (ou todos estão na blacklist).' });
    }

    return res.json({
      ok: true,
      format: detectedFormat,
      count: extractedLeads.length,
      csvText: leadsToCsv(extractedLeads),
      preview: extractedLeads.slice(0, 5).map((l) => ({ phone: l.phone, name: l.name, occasion: l.occasion })),
    });
  } catch (err) {
    const msg = err?.name === 'AbortError' ? 'Tempo limite (15s) ao consultar a URL.' : (err?.message || String(err));
    return res.status(400).json({ ok: false, error: msg });
  }
});

app.post('/v1/webhooks/events/:id/cancel', requireAuth, (req, res) => {
  const ev = store.getWebhookEventById(req.ctx.workspace.id, req.params.id);
  if (!ev) return res.status(404).json({ ok: false, error: 'Evento não encontrado.' });
  store.updateWebhookEvent(ev.id, { status: 'canceled_manual', scheduledFor: '', error: 'Cancelado no painel' });
  return res.json({ ok: true });
});

app.delete('/v1/webhooks/events', requireAuth, (req, res) => {
  if (req.ctx.user.role !== 'admin' && store.getSplitConfig(req.ctx.workspace.id).enabled) {
    return res.status(403).json({ ok: false, error: 'Eventos de checkout protegidos pela auditoria financeira 50/50. Apenas o Admin pode limpar.' });
  }
  store.clearWebhookEvents(req.ctx.workspace.id);
  return res.json({ ok: true, cleared: true });
});

// ---- Campaign Preview / Start / Stop / Status ----
app.post('/v1/campaign/preview', requireAuth, async (req, res) => {
  try {
  const ws = req.ctx.workspace;
  const cfg = readConfig();
  const message = String(req.body?.message || '').trim();
  const mediaId = String(req.body?.mediaId || '').trim();
  const hasMedia = Boolean(mediaId && store.getMediaAsset(ws.id, mediaId));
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
  if (!message && !hasMedia && !hasAnyOccasionTpl && parsed.some((p) => !p.message && !p.customCopy && !p.vars?.copy && !p.vars?.mensagem && !p.vars?.roteiro)) {
    return res.status(400).json({ ok: false, error: 'escreva o texto base da fila ou anexe uma mídia/áudio primeiro' });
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
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
});

app.get('/v1/campaign', requireAuth, (req, res) => {
  return res.json(campaignStatusForWorkspace(req.ctx.workspace.id));
});

app.post('/v1/campaign/pause', requireAuth, (req, res) => {
  pauseWorkspaceCampaign(req.ctx.workspace.id);
  audit(req, 'CAMPAIGN_PAUSED', req.ctx.workspace.name, 'Fila pausada pelo operador');
  return res.json(campaignStatusForWorkspace(req.ctx.workspace.id));
});

app.post('/v1/campaign/resume', requireAuth, (req, res) => {
  try {
    resumeWorkspaceCampaign(req.ctx.workspace.id);
    audit(req, 'CAMPAIGN_RESUMED', req.ctx.workspace.name, 'Fila retomada do ponto exato');
    return res.json(campaignStatusForWorkspace(req.ctx.workspace.id));
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/campaign/stop', requireAuth, (req, res) => {
  stopWorkspaceCampaign(req.ctx.workspace.id);
  audit(req, 'CAMPAIGN_STOPPED', req.ctx.workspace.name, 'Fila encerrada');
  return res.json(campaignStatusForWorkspace(req.ctx.workspace.id));
});

app.post('/v1/campaign/start', requireAuth, async (req, res) => {
  try {
  const ws = req.ctx.workspace;
  const existingRunner = activeRunners.get(ws.id);
  if (existingRunner && !existingRunner.stop) {
    return res.status(409).json({ ok: false, error: 'ja existe campanha rodando nesta conta; pare ou pause antes' });
  }
  const sendQuota = store.getSendQuotaState(ws.id);
  if (sendQuota.exceeded) {
    return res.status(429).json({ ok: false, error: sendQuotaBlockMessage(sendQuota) });
  }

  const cfg = readConfig();
  const message = String(req.body?.message || '').trim();
  const mediaId = String(req.body?.mediaId || '').trim();
  const scheduledStartAtRaw = String(req.body?.scheduledStartAt || '').trim();
  let scheduledStartAt = '';
  if (scheduledStartAtRaw) {
    const ts = Date.parse(scheduledStartAtRaw);
    if (Number.isFinite(ts) && ts > Date.now() + 15_000) {
      scheduledStartAt = new Date(ts).toISOString();
    }
  }
  if (mediaId && !store.getMediaAsset(ws.id, mediaId)) {
    return res.status(400).json({ ok: false, error: 'Arquivo de mídia anexado não encontrado.' });
  }
  const occasionTemplates =
    req.body?.occasionTemplates && typeof req.body.occasionTemplates === 'object' && !Array.isArray(req.body.occasionTemplates)
      ? req.body.occasionTemplates
      : null;
  const channelId = String(req.body?.channelId || '').trim();
  const usingRecipientsArray = Array.isArray(req.body?.recipients) && req.body.recipients.length > 0;
  // Filter skippedRecent / blacklisted BEFORE parseRecipientList so deduplication/invalid-line removal never shifts indices!
  const rawInput = usingRecipientsArray
    ? req.body.recipients.filter((r) => !(r && typeof r === 'object' && (r.skippedRecent || r.blacklisted)))
    : req.body?.phones;

  let parsed = parseRecipientList(rawInput, {
    normalizePhoneFn: normalizePhone,
    prefix: ws.phonePrefix || cfg.phoneCountryPrefix,
    transport: cfg.transport,
  });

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
  const hasAllCustomMessages = parsed.every((p) =>
    (typeof p.message === 'string' && p.message.trim()) ||
    (typeof p.customCopy === 'string' && p.customCopy.trim()) ||
    Boolean(p.vars?.copy || p.vars?.mensagem || p.vars?.roteiro)
  );
  if (!message && !mediaId && !hasAnyOccasionTpl && !hasAllCustomMessages) {
    return res.status(400).json({ ok: false, error: 'Informe uma mensagem ou anexe uma mídia.' });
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
  const rotation = normalizeCampaignRotation(req.body?.rotation, channelId);
  const effectiveChannelId = rotation.mode === 'single' ? (channelId === 'rotate' ? '' : channelId) : 'rotate';
  const aiOpts = {
    enabled: Boolean(aiReq.enabled),
    tone: String(aiReq.tone || 'natural'),
    instruction: String(aiReq.instruction || '').slice(0, 600),
    creativity: String(aiReq.creativity || 'media'),
    humanPresence: aiReq.humanPresence !== false,
    splitBubbles: Boolean(aiReq.splitBubbles),
    microPause: aiReq.microPause !== false,
    respectQuietHours: Boolean(aiReq.respectQuietHours),
    quietStart: /^\d{2}:\d{2}$/.test(String(aiReq.quietStart || '')) ? String(aiReq.quietStart) : '08:00',
    quietEnd: /^\d{2}:\d{2}$/.test(String(aiReq.quietEnd || '')) ? String(aiReq.quietEnd) : '21:00',
    rotation,
  };
  const voiceOpts = normalizeVoiceDispatchOptions(req.body?.voice, getWorkspaceVoiceEngineConfig(ws.id));
  if (voiceOpts.enabled && voiceOpts.voiceId.startsWith('clone:') && !store.getVoiceProfile(ws.id, voiceOpts.voiceId)) {
    return res.status(400).json({ ok: false, error: 'A voz clonada selecionada para a fila não foi encontrada.' });
  }

  stopWorkspaceCampaign(ws.id);
  const camp = store.createCampaign(ws.id, {
    channelId: effectiveChannelId,
    message,
    mediaId,
    scheduledStartAt,
    occasionTemplates: occasionTemplates || {},
    intervalSec,
    intervalMaxSec,
    ai: aiOpts,
    voice: voiceOpts,
    preCheckWa: req.body?.preCheckWa !== false,
    items: parsed,
  });

  if (camp.status === 'running') {
    launchWorkspaceCampaignRunner(ws.id, camp.id, 0);
  }
  audit(req, scheduledStartAt ? 'CAMPAIGN_SCHEDULED' : 'CAMPAIGN_STARTED', camp.id, `${parsed.length} contato(s)${voiceOpts.enabled ? ' · Áudio PTT (' + voiceOpts.targetLang + ')' : mediaId ? ' + mídia' : ''}${scheduledStartAt ? ' · agendada p/ ' + scheduledStartAt : ''}`);
  return res.json({ ...campaignStatusForWorkspace(ws.id), skippedRecentTotal, skippedBlacklistTotal });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
});

// ---- Direct Single Message & Live 1-Click Test (Text + Spintax/Vars + Presence + Optional Media/PTT/PDF) ----
app.post('/v1/messages', requireAuth, async (req, res) => {
  const ws = req.ctx.workspace;
  const cfg = readConfig();
  const rawMessage = String(req.body?.message || '').trim();
  const mediaId = String(req.body?.mediaId || '').trim();
  const voiceOpts = normalizeVoiceDispatchOptions(req.body?.voice, getWorkspaceVoiceEngineConfig(ws.id));
  const allowSelf = Boolean(req.body?.allowSelf);
  let phoneRaw = String(req.body?.phone || req.body?.to || '').trim();
  const channelId = String(req.body?.channelId || '').trim();

  if ((!phoneRaw || phoneRaw === 'self') && allowSelf) {
    const chList = waManager.listWorkspaceChannelsStatus(ws.id);
    const targetCh = (channelId && channelId !== 'rotate' ? chList.find((c) => c.id === channelId && c.ready) : null)
      || chList.find((c) => c.ready);
    const selfDigits = targetCh?.me?.id ? String(targetCh.me.id).split(':')[0].split('@')[0].replace(/\D/g, '') : '';
    if (selfDigits) phoneRaw = selfDigits;
  }

  if (!phoneRaw || (!rawMessage && !mediaId)) {
    return res.status(400).json({ ok: false, error: allowSelf ? 'Conecte um chip WhatsApp na aba Canal ou digite um número para receber o teste.' : 'Informe o destino e uma mensagem ou mídia anexada.' });
  }
  if (voiceOpts.enabled && voiceOpts.voiceId.startsWith('clone:') && !store.getVoiceProfile(ws.id, voiceOpts.voiceId)) {
    return res.status(400).json({ ok: false, error: 'A voz clonada selecionada não foi encontrada.' });
  }
  const phone = cfg.transport === 'telegram' ? phoneRaw : normalizePhone(phoneRaw, ws.phonePrefix || cfg.phoneCountryPrefix);
  if (!phone) return res.status(400).json({ ok: false, error: 'destino invalido' });
  if (cfg.transport !== 'telegram' && String(phone).replace(/\D/g, '').length > 15) {
    return res.status(400).json({ ok: false, error: 'destino invalido (JID de canal/newsletter nao permitido)' });
  }

  if (!allowSelf && !req.body?.ignoreBlacklist && store.isBlacklisted(ws.id, phone, phoneMatchKeys)) {
    return res.status(403).json({ ok: false, error: 'Este número está na Blacklist (opt-out). Remova da blacklist para enviar.' });
  }

  const renderedDirect = rawMessage
    ? renderTemplate(rawMessage, {
        phone,
        name: String(req.body?.name || '').trim(),
        occasion: String(req.body?.occasion || '').trim(),
        obs: String(req.body?.obs || '').trim(),
        vars: req.body?.vars && typeof req.body.vars === 'object' ? req.body.vars : {},
      })
    : { text: '', source: 'base' };
  const message = renderedDirect.text;

  try {
    const wrappedDirect = message && req.body?.trackLinks !== false && !allowSelf
      ? maybeWrapRecoveryLinks(ws.id, { text: message, phone, req })
      : { text: message, linksCreated: [] };
    const outboundDirect = wrappedDirect.text;
    const result = await dispatchForWorkspace(
      ws.id,
      phone,
      {
        text: outboundDirect,
        mediaId,
        voice: voiceOpts.enabled ? voiceOpts : null,
        humanPresence: req.body?.humanPresence !== false,
        splitBubbles: Boolean(req.body?.splitBubbles),
        allowSelf,
      },
      cfg,
      channelId === 'rotate' ? '' : channelId
    );
    const directLoggedMsg = result.voiceMeta
      ? `[PTT ${result.voiceMeta.voiceName} · ${result.voiceMeta.lang} · ${result.voiceMeta.seconds}s] ${result.voiceMeta.spokenScript || outboundDirect}`
      : (outboundDirect || `[${result.mediaKind || 'mídia'}]`);
    store.appendSendLog(ws.id, {
      channelId: result.channelId || channelId,
      at: new Date().toISOString(),
      phone,
      message: directLoggedMsg,
      source: result.voiceMeta ? 'voice' : 'base',
      ok: Boolean(result.ok),
      status: result.status,
      response: result.response,
      mode: 'manual',
      provider: result.provider,
      mediaKind: result.mediaKind || '',
    });
    if (result.ok) {
      return res.json({
        ok: true,
        phone,
        provider: result.provider,
        channelId: result.channelId,
        mediaKind: result.mediaKind || '',
        voice: result.voiceMeta || null,
        trackedLinks: wrappedDirect.linksCreated.map((l) => l.code),
        providerStatus: result.status,
      });
    }
    return res.status(result.status === 429 ? 429 : 502).json({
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

// ---- Split 50/50 Active Reconciler (Noctra) + Financial Sentinel (Divergence & Silence Trap) ----
async function reconcileWorkspaceWithNoctra(workspaceId, { days = 30, projectId = '', environment = 'LIVE', silent = false } = {}) {
  const ws = store.getWorkspaceById(workspaceId);
  if (!ws) return { ok: false, skipped: true, error: 'Conta não encontrada.' };
  const trk = resolveWorkspaceTracking(workspaceId);
  if (!trk.configured) {
    return { ok: false, skipped: true, error: 'Tracking / Noctra não configurado nesta conta.' };
  }
  const splitCfg = store.getSplitConfig(workspaceId);
  const effectiveProjectId = projectId || splitCfg.noctraProjectId || '';
  const validDays = [0, 1, 7, 30, 90].includes(Number(days)) ? Number(days) : 30;

  try {
    const data = await fetchTrackingEndpoint(workspaceId, {
      days: validDays,
      environment: ['LIVE', 'TEST', 'ALL'].includes(String(environment || 'LIVE').toUpperCase()) ? String(environment).toUpperCase() : 'LIVE',
      projectId: effectiveProjectId,
      occasion: 'pos_venda',
      excludePaid: 'false',
      limit: 500,
    });
    const leads = Array.isArray(data.leads) ? data.leads : [];
    let syncedNew = 0;
    let updatedCount = 0;
    let attributedCount = 0;
    let organicCount = 0;
    let skippedNoAmount = 0;

    for (const lead of leads) {
      const phone = normalizePhone(lead.phone, ws.phonePrefix || '55');
      if (!phone) continue;
      const vars = lead.vars && typeof lead.vars === 'object' ? lead.vars : {};
      const orderRef = String(vars.pedido || vars.referencia || '').trim();
      const rawPaid = String(vars.valor_pedido || '').trim();
      const gross = store.parseCurrencyNumber(rawPaid);
      const currency = String(vars.moeda || splitCfg.currency || 'BRL').toUpperCase();
      const offerName = String(vars.oferta || '').trim();
      const paidAt = lead.activityAt || new Date().toISOString();
      const statusRaw = String(vars.status_pagamento || 'PAID').toUpperCase();

      if (statusRaw === 'REFUNDED' || statusRaw === 'CHARGEBACK') {
        store.markLedgerRefunded(workspaceId, {
          orderRef,
          phoneKeys: phoneMatchKeys(phone),
          note: `Estorno confirmado via Noctra (${statusRaw})`,
        });
        continue;
      }
      if (gross <= 0) {
        skippedNoAmount++;
        continue;
      }

      const dedupKey = orderRef
        ? `order:${orderRef}`
        : `noctra:${phone}:${gross.toFixed(2)}:${String(paidAt).slice(0, 16)}`;

      const rec = recordPaidConversionIntoLedger(workspaceId, {
        dedupKey,
        source: 'noctra',
        offerName,
        phone,
        customerName: String(lead.name || vars.nome || '').trim(),
        orderRef,
        currency,
        grossAmount: gross,
        rawAmount: rawPaid,
        paidAt,
        status: 'confirmed',
      });

      store.cancelPendingRecoveriesForPhone(workspaceId, phoneMatchKeys(phone), {
        status: 'canceled_paid',
        error: 'Pagamento confirmado via reconciliação Noctra',
      });

      if (rec.inserted) syncedNew++;
      else updatedCount++;
      if (rec.attributed) attributedCount++;
      else organicCount++;
    }

    const msg = `Noctra OK: ${leads.length} pago(s) lido(s) · ${syncedNew} novo(s) · ${attributedCount} atribuído(s) · ${organicCount} orgânico(s)`;
    store.updateSplitSyncStatus(workspaceId, msg);
    return {
      ok: true,
      totalRead: leads.length,
      syncedNew,
      updatedCount,
      attributedCount,
      organicCount,
      skippedNoAmount,
      offers: data.offers || [],
      message: msg,
    };
  } catch (err) {
    const errMsg = err?.message || String(err);
    store.updateSplitSyncStatus(workspaceId, `Erro Noctra: ${errMsg}`);
    if ((err?.status === 401 || err?.status === 403) && !silent) {
      sec.recordEvent(null, {
        category: 'tamper',
        severity: 'high',
        ruleId: 'NOCTRA_SYNC_AUTH_FAILED',
        score: 88,
        ip: '127.0.0.1',
        workspaceId,
        payloadSnippet: `Falha de autenticação na reconciliação Noctra (${ws.name}): ${errMsg}`,
        actionTaken: 'alerted',
      });
      sec.sendCustomAlert({
        title: 'ALERTA FINANCEIRO · TOKEN NOCTRA REVOGADO',
        body: `• Conta: *${ws.name}*\n• Erro: ${errMsg}\n• Ação: verifique se o token de sincronização foi alterado/cortado pelo parceiro.`,
        throttleKey: `noctra_auth:${workspaceId}`,
        cooldownMs: 30 * 60_000,
      }).catch(() => {});
    }
    return { ok: false, error: errMsg, status: err?.status || 502 };
  }
}

async function evaluatePaymentClaimDivergences({ workspaceId = '', forceImmediate = false } = {}) {
  const candidates = forceImmediate && workspaceId
    ? store.listPaymentClaims(workspaceId, 60).filter((c) => c.status === 'pending')
    : store.listDuePendingClaims(Date.now()).filter((c) => !workspaceId || c.workspaceId === workspaceId);

  if (!candidates.length) return { checked: 0, matched: 0, divergences: 0 };

  // Reconcile Noctra first for affected workspaces so we never false-alarm a paid sale
  const affectedWsIds = [...new Set(candidates.map((c) => c.workspaceId))];
  for (const wsId of affectedWsIds) {
    const cfg = store.getSplitConfig(wsId);
    if (cfg.autoReconcileNoctra) {
      await reconcileWorkspaceWithNoctra(wsId, { days: 7, silent: true }).catch(() => {});
    }
  }

  let matched = 0;
  let divergences = 0;
  const nowIso = new Date().toISOString();

  for (const clm of candidates) {
    const cfg = store.getSplitConfig(clm.workspaceId);
    const keys = phoneMatchKeys(clm.phone);
    const paid = store.findConfirmedLedgerForPhone(clm.workspaceId, keys, cfg.attributionHours || 72);
    if (paid) {
      store.updatePaymentClaim(clm.workspaceId, clm.id, {
        status: 'matched',
        matchedLedgerId: paid.id,
        resolutionNote: `Confirmado automaticamente (${paid.source} · ${formatCurrency(paid.grossAmount, paid.currency)})`,
      });
      matched++;
      continue;
    }

    const updated = store.updatePaymentClaim(clm.workspaceId, clm.id, {
      status: 'divergence',
      alertedAt: nowIso,
      resolutionNote: `ALERTA: lead enviou "${(clm.replyText || clm.mediaType || 'comprovante').slice(0, 80)}" e gateway/Noctra NÃO confirmou pagamento após ${cfg.alertDivergenceMin}min.`,
    });
    divergences++;

    const ws = store.getWorkspaceById(clm.workspaceId);
    sec.recordEvent(null, {
      category: 'tamper',
      severity: 'high',
      ruleId: 'FINANCE_PAYMENT_DIVERGENCE',
      score: 92,
      ip: '127.0.0.1',
      workspaceId: clm.workspaceId,
      payloadSnippet: `Lead +${clm.phone} (${clm.pushName || 'sem nome'}) mandou "${(clm.replyText || clm.mediaType).slice(0, 120)}" na conta ${ws?.name || clm.workspaceId}, mas gateway/Noctra não reportou pagamento.`,
      actionTaken: 'divergence_flagged',
    });
    sec.sendCustomAlert({
      title: 'RATOEIRA FINANCEIRA · DIVERGÊNCIA DE PAGAMENTO',
      body: [
        `• Conta: *${ws?.name || clm.workspaceId}* (${cfg.partnerName})`,
        `• Lead: *${clm.pushName || 'Cliente'}* (\`+${clm.phone}\`)`,
        `• Prova no WA: "${(clm.replyText || '[' + (clm.mediaType || 'comprovante') + ']').slice(0, 140)}"`,
        `• Situação: Gateway/Noctra *NÃO reportou pagamento* na janela de conferência.`,
        `• Abra a aba *Acerto → Ratoeira & Cliques* para conferir.`,
      ].join('\n'),
      throttleKey: `div:${clm.workspaceId}:${clm.phone}`,
      cooldownMs: 60 * 60_000,
    }).catch(() => {});
  }

  return { checked: candidates.length, matched, divergences };
}

let financeSentinelBusy = false;
let financeTickCount = 0;
async function runFinancialSentinelTick() {
  if (financeSentinelBusy) return;
  financeSentinelBusy = true;
  financeTickCount++;
  try {
    // 1. Every minute: evaluate pending WhatsApp payment claims past grace window
    await evaluatePaymentClaimDivergences();

    // 2. Every 5 minutes: auto-reconcile Noctra for active workspaces
    if (financeTickCount % 5 === 0) {
      const wsIds = store.listActiveWorkspacesForAutoReconcile();
      for (const wsId of wsIds) {
        if (resolveWorkspaceTracking(wsId).configured) {
          await reconcileWorkspaceWithNoctra(wsId, { days: 7, silent: true }).catch(() => {});
        }
      }
    }

    // 3. Every 10 minutes: Silence Sentinel (clicks/sends with 0 paid conversions)
    if (financeTickCount % 10 === 0) {
      const wsIds = store.listActiveWorkspacesForAutoReconcile();
      for (const wsId of wsIds) {
        const sum = store.getSplitSummary(wsId, { days: 7, phoneMatchKeysFn: phoneMatchKeys });
        if (sum.silenceSentinel?.active) {
          const ws = store.getWorkspaceById(wsId);
          sec.sendCustomAlert({
            title: 'SENTINELA DE SILÊNCIO · POSSÍVEL WEBHOOK DESLIGADO',
            body: [
              `• Conta: *${ws?.name || wsId}* (${sum.config.partnerName})`,
              `• ${sum.silenceSentinel.message}`,
              `• Verifique se o webhook de venda aprovada da gateway continua ativo.`,
            ].join('\n'),
            throttleKey: `silence:${wsId}`,
            cooldownMs: 6 * 3600_000,
          }).catch(() => {});
        }
      }
    }
  } catch (err) {
    console.error('[finance-sentinel]', err?.message || err);
  } finally {
    financeSentinelBusy = false;
  }
}

const financeInterval = setInterval(() => {
  runFinancialSentinelTick().catch(() => {});
}, 60_000);
if (typeof financeInterval.unref === 'function') financeInterval.unref();

// ---- Split 50/50 & Audit Reconciliation API Endpoints ----
app.get('/v1/split/summary', requireAuth, requireAdmin, (req, res) => {
  const wsId = req.ctx.workspace.id;
  const days = [0, 1, 7, 15, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const summary = store.getSplitSummary(wsId, { days, phoneMatchKeysFn: phoneMatchKeys });
  const baseUrl = resolvePublicBaseUrl(req);
  const shareUrl = baseUrl && summary.config.shareToken ? `${baseUrl}/extrato/${summary.config.shareToken}` : '';
  const tracking = getWorkspaceTrackingPublicStatus(wsId);
  return res.json({
    ok: true,
    ...summary,
    shareUrl,
    baseUrl,
    trackingConfigured: tracking.configured,
    isAdmin: req.ctx.user.role === 'admin',
  });
});

app.post('/v1/split/config', requireAuth, requireAdmin, (req, res) => {
  if (req.ctx.user.role !== 'admin') {
    return res.status(403).json({ ok: false, error: 'Apenas o Admin pode alterar regras de comissão, taxas ou travas de auditoria.' });
  }
  try {
    const updated = store.updateSplitConfig(req.ctx.workspace.id, req.body || {});
    audit(req, 'SPLIT_CONFIG_SAVED', req.ctx.workspace.name, `Split ${updated.operatorPct}/${updated.partnerPct} · Taxa ${updated.gatewayFeePct}% + ${updated.gatewayFeeFixed} · Janela ${updated.attributionHours}h`);
    const baseUrl = resolvePublicBaseUrl(req);
    return res.json({
      ok: true,
      config: updated,
      shareUrl: baseUrl ? `${baseUrl}/extrato/${updated.shareToken}` : '',
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/split/share/rotate', requireAuth, requireAdmin, (req, res) => {
  if (req.ctx.user.role !== 'admin') {
    return res.status(403).json({ ok: false, error: 'Apenas o Admin pode girar o link de extrato.' });
  }
  const updated = store.rotateSplitShareToken(req.ctx.workspace.id);
  const baseUrl = resolvePublicBaseUrl(req);
  audit(req, 'SPLIT_SHARE_ROTATED', req.ctx.workspace.name, 'Link público somente-leitura do extrato regenerado');
  return res.json({
    ok: true,
    config: updated,
    shareUrl: baseUrl ? `${baseUrl}/extrato/${updated.shareToken}` : '',
  });
});

app.post('/v1/split/reconcile/noctra', requireAuth, requireAdmin, async (req, res) => {
  try {
    const wsId = req.ctx.workspace.id;
    const days = [0, 1, 7, 30, 90].includes(Number(req.body?.days)) ? Number(req.body.days) : 30;
    const projectId = String(req.body?.projectId || '').trim();
    const environment = String(req.body?.environment || 'LIVE').toUpperCase();
    const result = await reconcileWorkspaceWithNoctra(wsId, { days, projectId, environment });
    if (!result.ok) {
      return res.status(result.skipped ? 400 : (result.status || 502)).json({ ok: false, error: result.error });
    }
    const divRes = await evaluatePaymentClaimDivergences({ workspaceId: wsId, forceImmediate: false });
    audit(req, 'SPLIT_NOCTRA_SYNC', req.ctx.workspace.name, result.message);
    return res.json({ ok: true, ...result, claimCheck: divRes });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
});

app.post('/v1/split/links', requireAuth, requireAdmin, (req, res) => {
  try {
    const ws = req.ctx.workspace;
    const targetUrl = String(req.body?.targetUrl || '').trim();
    const rawPhone = String(req.body?.phone || '').trim();
    const phone = rawPhone ? (normalizePhone(rawPhone, ws.phonePrefix || '55') || rawPhone.replace(/\D/g, '')) : '';
    const link = store.createTrackedLink(ws.id, {
      phone,
      leadName: String(req.body?.leadName || '').trim(),
      orderRef: String(req.body?.orderRef || '').trim(),
      offerName: String(req.body?.offerName || '').trim(),
      targetUrl,
    });
    const baseUrl = resolvePublicBaseUrl(req);
    const shortUrl = `${baseUrl}/r/${link.code}`;
    audit(req, 'TRACKED_LINK_CREATED', link.code, `${phone || 'geral'} → ${targetUrl.slice(0, 80)}`);
    return res.status(201).json({ ok: true, link, shortUrl });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/split/manual', requireAuth, requireAdmin, (req, res) => {
  if (req.ctx.user.role !== 'admin') {
    return res.status(403).json({ ok: false, error: 'Apenas o Admin pode lançar ou ajustar registros financeiros.' });
  }
  try {
    const ws = req.ctx.workspace;
    const cfg = store.getSplitConfig(ws.id);
    const rawPhone = String(req.body?.phone || '').trim();
    const phone = rawPhone ? (normalizePhone(rawPhone, ws.phonePrefix || '55') || rawPhone.replace(/\D/g, '')) : '';
    const grossAmount = store.parseCurrencyNumber(req.body?.amount ?? req.body?.grossAmount ?? 0);
    if (!phone || grossAmount <= 0) {
      return res.status(400).json({ ok: false, error: 'Informe telefone e valor pago maior que zero.' });
    }
    const orderRef = String(req.body?.orderRef || '').trim();
    const offerName = String(req.body?.offerName || '').trim();
    const customerName = String(req.body?.customerName || '').trim();
    const currency = String(req.body?.currency || cfg.currency || 'BRL').toUpperCase();
    const note = String(req.body?.proofNote || 'Lançado/confirmado manualmente pelo Admin').trim();
    const dedupKey = orderRef
      ? `manual:${orderRef}`
      : `manual:${phone}:${Date.now()}`;

    const resLed = recordPaidConversionIntoLedger(ws.id, {
      dedupKey,
      source: 'manual',
      offerName,
      phone,
      customerName,
      orderRef,
      currency,
      grossAmount,
      rawAmount: formatCurrency(grossAmount, currency),
      paidAt: new Date().toISOString(),
      status: 'confirmed',
      forceAttributed: req.body?.attributed !== false,
    });
    if (note && resLed.entry?.id) {
      store.updateLedgerEntryStatus(ws.id, resLed.entry.id, { status: 'confirmed', proofNote: note });
    }
    audit(req, 'SPLIT_MANUAL_ENTRY', `+${phone}`, `${formatCurrency(grossAmount, currency)} (${offerName || 'sem oferta'})`);
    return res.status(201).json({ ok: true, entry: resLed.entry });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.patch('/v1/split/ledger/:id', requireAuth, requireAdmin, (req, res) => {
  if (req.ctx.user.role !== 'admin') {
    return res.status(403).json({ ok: false, error: 'Apenas o Admin pode alterar o status de vendas no livro-razão.' });
  }
  try {
    const updated = store.updateLedgerEntryStatus(req.ctx.workspace.id, req.params.id, {
      status: req.body?.status,
      proofNote: req.body?.proofNote,
    });
    audit(req, 'SPLIT_LEDGER_UPDATED', updated.id, `status=${updated.status}`);
    return res.json({ ok: true, entry: updated });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/v1/split/claims/check-now', requireAuth, requireAdmin, async (req, res) => {
  try {
    const result = await evaluatePaymentClaimDivergences({
      workspaceId: req.ctx.workspace.id,
      forceImmediate: Boolean(req.body?.forceImmediate),
    });
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
});

app.post('/v1/split/claims/:id/resolve', requireAuth, requireAdmin, (req, res) => {
  if (req.ctx.user.role !== 'admin') {
    return res.status(403).json({ ok: false, error: 'Apenas o Admin pode resolver alertas de divergência.' });
  }
  const wsId = req.ctx.workspace.id;
  const action = String(req.body?.action || 'dismiss').toLowerCase();
  const claims = store.listPaymentClaims(wsId, 150);
  const claim = claims.find((c) => c.id === req.params.id);
  if (!claim) return res.status(404).json({ ok: false, error: 'Alerta de comprovante não encontrado.' });

  if (action === 'confirm_sale') {
    const grossAmount = store.parseCurrencyNumber(req.body?.amount ?? 0);
    if (grossAmount <= 0) {
      return res.status(400).json({ ok: false, error: 'Informe o valor pago do comprovante para lançar no caixa.' });
    }
    const cfg = store.getSplitConfig(wsId);
    const currency = String(req.body?.currency || cfg.currency || 'BRL').toUpperCase();
    const resLed = recordPaidConversionIntoLedger(wsId, {
      dedupKey: `claim:${claim.id}`,
      source: 'comprovante_wa',
      offerName: String(req.body?.offerName || '').trim(),
      phone: claim.phone,
      customerName: claim.pushName || 'Cliente',
      orderRef: String(req.body?.orderRef || claim.id).trim(),
      currency,
      grossAmount,
      rawAmount: formatCurrency(grossAmount, currency),
      paidAt: claim.claimedAt || new Date().toISOString(),
      status: 'confirmed',
      forceAttributed: true,
    });
    const updatedClaim = store.updatePaymentClaim(wsId, claim.id, {
      status: 'matched',
      matchedLedgerId: resLed.entry?.id || '',
      resolutionNote: `Confirmado pelo Admin via comprovante WA (${formatCurrency(grossAmount, currency)})`,
    });
    audit(req, 'SPLIT_CLAIM_CONFIRMED', `+${claim.phone}`, `Lançado no caixa: ${formatCurrency(grossAmount, currency)}`);
    return res.json({ ok: true, claim: updatedClaim, entry: resLed.entry });
  }

  const updated = store.updatePaymentClaim(wsId, claim.id, {
    status: 'dismissed',
    resolutionNote: String(req.body?.note || 'Dispensado pelo Admin (falso positivo)').slice(0, 220),
  });
  audit(req, 'SPLIT_CLAIM_DISMISSED', `+${claim.phone}`, updated.resolutionNote);
  return res.json({ ok: true, claim: updated });
});

app.post('/v1/split/settlements', requireAuth, requireAdmin, (req, res) => {
  if (req.ctx.user.role !== 'admin') {
    return res.status(403).json({ ok: false, error: 'Apenas o Admin pode fechar e liquidar repasses.' });
  }
  try {
    const stl = store.createSplitSettlement(req.ctx.workspace.id, {
      label: req.body?.label || '',
      receiptNote: req.body?.receiptNote || '',
      createdBy: req.ctx.user.email || 'admin',
    });
    audit(req, 'SPLIT_SETTLEMENT_CREATED', stl.label, `${stl.entriesCount} venda(s) · Líquido ${formatCurrency(stl.netTotal, stl.currency)} · Operação ${formatCurrency(stl.operatorTotal, stl.currency)}`);
    return res.status(201).json({ ok: true, settlement: stl });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.get('/v1/split/export', requireAuth, requireAdmin, (req, res) => {
  const wsId = req.ctx.workspace.id;
  const days = [0, 1, 7, 15, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const summary = store.getSplitSummary(wsId, { days, phoneMatchKeysFn: phoneMatchKeys });
  const stamp = new Date().toISOString().slice(0, 10);
  audit(req, 'SPLIT_EXPORT_CSV', req.ctx.workspace.name, `days=${days}, rows=${summary.paidItems.length}`);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="acerto-dispatch-${stamp}.csv"`);
  return res.send('\uFEFF' + formatSplitLedgerCsv(summary));
});

// ---- Workspace Overview / ROI Analytics & Audit Log ----
app.get('/v1/overview', requireAuth, (req, res) => {
  const wsId = req.ctx.workspace.id;
  const days = Math.min(30, Math.max(1, Number(req.query.days) || 7));
  const data = store.getWorkspaceOverview(wsId, days);
  const channels = waManager.listWorkspaceChannelsStatus(wsId);
  return res.json({ ok: true, ...data, channels });
});

app.get('/v1/audit', requireAuth, (req, res) => {
  const isAdminOwner = req.ctx.user.role === 'admin' && !req.ctx.impersonating?.active;
  const wsFilter = isAdminOwner ? String(req.query.workspaceId || '').trim() : req.ctx.workspace.id;
  const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 80));
  const rawItems = store.listAuditLogs({ workspaceId: wsFilter, limit });
  if (isAdminOwner) {
    return res.json({ ok: true, items: rawItems });
  }
  const hiddenActionRx = /^(ADMIN_|IMPERSONATE_|BILLING_CONFIG_|SECURITY_|DB_BACKUP_|CLOUD_BACKUP_)/i;
  const items = rawItems
    .filter((it) => String(it.actorRole || '').toLowerCase() !== 'admin' && !hiddenActionRx.test(String(it.action || '')))
    .map((it) => ({
      id: it.id,
      action: it.action,
      target: it.target,
      detail: it.detail,
      actorEmail: it.actorEmail,
      at: it.at,
    }));
  return res.json({ ok: true, items });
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
      aiMode: req.body?.aiMode,
      aiMonthlyQuota: req.body?.aiMonthlyQuota,
      monthlySendLimit: req.body?.monthlySendLimit,
      planExpiresAt: req.body?.planExpiresAt,
      planName: req.body?.planName,
      planCycle: req.body?.planCycle,
      planPreset: req.body?.planPreset,
      creditBalance: req.body?.creditBalance,
      maxChannels: req.body?.maxChannels,
      phonePrefix: req.body?.phonePrefix || '55',
    });
    const ciclo = created.workspace.planCycle === 'daily' ? 'dia' : (created.workspace.planCycle === 'weekly' ? 'semana' : 'mês');
    audit(req, 'CLIENT_CREATED', created.workspace.name, `${created.user.email} · ${created.workspace.planName} · ${created.workspace.monthlySendLimit || '∞'}/${ciclo} · crédito ${created.workspace.creditBalance || 0}`);
    return res.status(201).json({ ok: true, ...created });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.patch('/v1/admin/workspaces/:id', requireAuth, requireAdmin, (req, res) => {
  try {
    const updated = store.updateWorkspaceAdmin(req.params.id, req.body || {});
    const ciclo = updated.planCycle === 'daily' ? 'dia' : (updated.planCycle === 'weekly' ? 'semana' : 'mês');
    audit(req, 'CLIENT_UPDATED', updated.name, `status=${updated.status}, ${updated.planName}, chips=${updated.maxChannels >= 999 ? '∞' : updated.maxChannels}, lim=${updated.monthlySendLimit || '∞'}/${ciclo}, crédito=${updated.creditBalance || 0}, venc=${updated.planExpiresAt || '—'}`);
    return res.json({ ok: true, workspace: publicWorkspaceSummary(updated) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

// Admin Impersonation ("Entrar como Cliente" sem precisar de senha)
app.post('/v1/admin/impersonate/exit', requireAuth, requireAdmin, (req, res) => {
  if (req.ctx.sessionHash) {
    store.setSessionImpersonation(req.ctx.sessionHash, '');
  }
  if (req.ctx.workspace) req.ctx.workspace = { ...req.ctx.workspace, id: ADMIN_WORKSPACE_ID };
  audit(req, 'IMPERSONATE_EXIT', 'ws_admin', 'Admin voltou ao workspace principal');
  return res.json({ ok: true });
});

app.post('/v1/admin/impersonate/:id', requireAuth, requireAdmin, (req, res) => {
  if (!req.ctx.sessionHash) {
    return res.status(400).json({ ok: false, error: 'Entre pelo navegador (sessão) para usar o modo "Ver como Cliente".' });
  }
  const target = store.getWorkspaceById(req.params.id);
  if (!target) return res.status(404).json({ ok: false, error: 'Conta não encontrada.' });
  store.setSessionImpersonation(req.ctx.sessionHash, target.id === ADMIN_WORKSPACE_ID ? '' : target.id);
  audit(req, 'IMPERSONATE_START', target.name, `Admin entrou no workspace ${target.id}`);
  return res.json({ ok: true, workspace: publicWorkspaceSummary(target) });
});

// Consistent Hot SQLite Backup (1-click download + rolling 6h automatic snapshots + optional S3/R2/B2 off-site sync)
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const BACKUP_INTERVAL_HOURS = 6;
const BACKUP_KEEP_COUNT = 14;
const SAFE_BACKUP_RE = /^dispatch-(?:full-)?\d{8}-\d{6}-[a-z0-9-]+\.(?:tar\.gz|db\.gz)$/;

function getCloudBackupConfig() {
  const saved = store.platformGet('cloud_backup_config')?.value || {};
  return normalizeCloudBackupConfig(saved);
}

function getCloudLastSync() {
  return store.platformGet('cloud_backup_last_sync')?.value || null;
}

async function syncSnapshotOffsite(filename) {
  const cfg = getCloudBackupConfig();
  if (!cfg.enabled || !cfg.configured) return { skipped: true };
  const fullPath = path.join(BACKUPS_DIR, filename);
  if (!fs.existsSync(fullPath)) return { skipped: true };
  try {
    const uploaded = await uploadBackupFileToCloud(cfg, fullPath, filename);
    const rec = { ok: true, filename, key: uploaded.key, sizeBytes: uploaded.sizeBytes, at: uploaded.uploadedAt, error: '' };
    store.platformSet('cloud_backup_last_sync', rec);
    console.log(`[backup-cloud] enviado para nuvem: ${uploaded.key}`);
    return rec;
  } catch (err) {
    const errMsg = err?.message || String(err);
    const rec = { ok: false, filename, key: '', sizeBytes: 0, at: new Date().toISOString(), error: errMsg };
    store.platformSet('cloud_backup_last_sync', rec);
    console.error('[backup-cloud] erro:', errMsg);
    if (opsAlerts && opsAlerts.getConfig().onBackupError) {
      opsAlerts.sendAlert({
        title: 'Falha no backup em nuvem',
        body: `Arquivo: ${filename}\nErro: ${errMsg}`,
        throttleKey: 'backup_cloud_err',
        cooldownMs: 60 * 60_000,
      }).catch(() => {});
    }
    return rec;
  }
}

async function runAutoBackupIfDue(force = false, label = 'auto') {
  try {
    const info = listVaultBackups(BACKUPS_DIR, store.dbPath);
    if (!force && info.backups.length > 0) {
      const latestMs = new Date(info.backups[0].createdAt).getTime();
      if (Number.isFinite(latestMs) && (Date.now() - latestMs) < (BACKUP_INTERVAL_HOURS * 60 * 60 * 1000 - 5 * 60 * 1000)) {
        return null;
      }
    }
    const created = createFullVaultBackup({ dataDir: DATA_DIR, backupDir: BACKUPS_DIR, store, label, keep: BACKUP_KEEP_COUNT });
    console.log(`[backup] ${label} cofre completo salvo: ${created.filename} (${Math.round(created.sizeBytes / 1024)} KB · ${created.includedSessions} sessoes QR)`);
    syncSnapshotOffsite(created.filename).catch(() => {});
    return created;
  } catch (err) {
    console.error('[backup] erro ao gerar snapshot:', err?.message || err);
    return null;
  }
}

// Expiring plan monitor (alerts admin when client plan expires in <= N days, once/day per workspace)
async function checkExpiringPlansAndAlert() {
  try {
    const cfg = opsAlerts.getConfig();
    if (!cfg.onPlanExpiring) return;
    const daysAhead = Number(cfg.expiringDaysBefore || 2);
    const expiring = store.listExpiringWorkspaces(daysAhead);
    if (!expiring.length) return;
    const today = new Date().toISOString().slice(0, 10);
    const alerted = store.platformGet('expiring_alerted_log')?.value || {};
    const lines = [];
    for (const w of expiring) {
      const key = `${w.id}:${today}`;
      if (alerted[key]) continue;
      alerted[key] = true;
      lines.push(`• ${w.name} (${w.planName}) — vence em ${w.planExpiresAt} (${w.daysLeft === 0 ? 'HOJE' : `faltam ${w.daysLeft}d`})`);
    }
    if (lines.length) {
      await opsAlerts.sendAlert({
        title: `Planos vencendo (${lines.length})`,
        body: lines.join('\n'),
        force: true,
      });
      const kept = Object.fromEntries(Object.entries(alerted).filter(([k]) => k.endsWith(`:${today}`)));
      store.platformSet('expiring_alerted_log', kept);
    }
  } catch (err) {
    console.error('[expiring-monitor]', err?.message || err);
  }
}

const bootBackupTimer = setTimeout(() => {
  runAutoBackupIfDue(false, 'auto').catch(() => {});
  checkExpiringPlansAndAlert().catch(() => {});
}, 30_000);
if (typeof bootBackupTimer.unref === 'function') bootBackupTimer.unref();
const backupInterval = setInterval(() => {
  runAutoBackupIfDue(false, 'auto').catch(() => {});
  checkExpiringPlansAndAlert().catch(() => {});
}, BACKUP_INTERVAL_HOURS * 60 * 60 * 1000);
if (typeof backupInterval.unref === 'function') backupInterval.unref();

app.get('/v1/admin/backups', requireAuth, requireAdmin, (_req, res) => {
  const info = listVaultBackups(BACKUPS_DIR, store.dbPath);
  return res.json({
    ok: true,
    intervalHours: BACKUP_INTERVAL_HOURS,
    keepCount: BACKUP_KEEP_COUNT,
    dbSizeBytes: info.dbSizeBytes,
    backups: info.backups,
    cloud: publicCloudBackupConfig(getCloudBackupConfig()),
    cloudLastSync: getCloudLastSync(),
  });
});

app.post('/v1/admin/backups/run', requireAuth, requireAdmin, async (req, res) => {
  try {
    const created = createFullVaultBackup({ dataDir: DATA_DIR, backupDir: BACKUPS_DIR, store, label: 'manual', keep: BACKUP_KEEP_COUNT });
    audit(req, 'DB_BACKUP_CREATED', created.filename, `Cofre completo (${Math.round(created.sizeBytes / 1024)} KB · ${created.includedSessions} sessões QR · ${created.includedVoices} arquivos de voz)`);
    const cloudSync = await syncSnapshotOffsite(created.filename);
    const info = listVaultBackups(BACKUPS_DIR, store.dbPath);
    return res.json({
      ok: true,
      created,
      cloudSync,
      intervalHours: BACKUP_INTERVAL_HOURS,
      keepCount: BACKUP_KEEP_COUNT,
      dbSizeBytes: info.dbSizeBytes,
      backups: info.backups,
      cloud: publicCloudBackupConfig(getCloudBackupConfig()),
      cloudLastSync: getCloudLastSync(),
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'Falha ao criar snapshot.' });
  }
});

app.post('/v1/admin/backups/restore', requireAuth, requireAdmin, express.raw({ type: ['application/gzip', 'application/x-gzip', 'application/octet-stream'], limit: '80mb' }), async (req, res) => {
  try {
    let archiveBuffer = null;
    let sourceName = '';

    if (Buffer.isBuffer(req.body) && req.body.length > 0) {
      archiveBuffer = req.body;
      sourceName = String(req.query.filename || req.headers['x-backup-filename'] || 'upload.tar.gz').trim();
    } else if (req.body && typeof req.body === 'object') {
      const snapName = String(req.body.filename || '').trim();
      if (snapName && SAFE_BACKUP_RE.test(snapName)) {
        const snapPath = path.join(BACKUPS_DIR, snapName);
        if (!fs.existsSync(snapPath)) return res.status(404).json({ ok: false, error: 'Snapshot não encontrado no disco.' });
        archiveBuffer = fs.readFileSync(snapPath);
        sourceName = snapName;
      } else if (req.body.base64) {
        archiveBuffer = Buffer.from(String(req.body.base64), 'base64');
        sourceName = String(req.body.uploadName || 'upload.tar.gz').trim();
      }
    }

    if (!archiveBuffer || !archiveBuffer.length) {
      return res.status(400).json({ ok: false, error: 'Envie um arquivo de backup (.tar.gz / .db.gz) ou selecione um snapshot.' });
    }

    // Safety pre-restore snapshot before replacing live data
    try {
      createFullVaultBackup({ dataDir: DATA_DIR, backupDir: BACKUPS_DIR, store, label: 'prerestore', keep: BACKUP_KEEP_COUNT + 2 });
    } catch {}
    audit(req, 'VAULT_RESTORE_STARTED', sourceName, `Tamanho=${Math.round(archiveBuffer.length / 1024)} KB`);

    const restored = stageAndRestoreVault({
      archiveBuffer,
      filename: sourceName,
      dataDir: DATA_DIR,
      dbPath: store.dbPath,
      shutdownBeforeWrite: () => {
        for (const runner of activeRunners.values()) {
          runner.stop = true;
          if (runner.timer) clearTimeout(runner.timer);
        }
        activeRunners.clear();
        try { waManager.shutdownAll(); } catch {}
        try { store.checkpointAndClose(); } catch {}
      },
    });

    res.json({
      ok: true,
      restored,
      message: `Cofre restaurado (${restored.restoredFiles} arquivo(s), ${restored.restoredSessions} sessão(ões) QR). Reiniciando servidor em 1s...`,
    });

    setTimeout(() => {
      process.exit(0);
    }, 900).unref();
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Falha ao restaurar backup.' });
  }
});

app.post('/v1/admin/backups/cloud-config', requireAuth, requireAdmin, (req, res) => {
  const cur = getCloudBackupConfig();
  const b = req.body || {};
  const next = normalizeCloudBackupConfig({
    enabled: b.enabled !== undefined ? Boolean(b.enabled) : cur.enabled,
    endpoint: b.endpoint !== undefined ? b.endpoint : cur.endpoint,
    bucket: b.bucket !== undefined ? b.bucket : cur.bucket,
    region: b.region !== undefined ? b.region : cur.region,
    prefix: b.prefix !== undefined ? b.prefix : cur.prefix,
    accessKeyId: b.accessKeyId && b.accessKeyId !== '__KEEP__' ? b.accessKeyId : cur.accessKeyId,
    secretAccessKey: b.secretAccessKey && b.secretAccessKey !== '__KEEP__' ? b.secretAccessKey : cur.secretAccessKey,
  });
  store.platformSet('cloud_backup_config', next);
  audit(req, 'CLOUD_BACKUP_CONFIG', next.bucket || 's3', `enabled=${next.enabled}, configured=${next.configured}`);
  return res.json({ ok: true, cloud: publicCloudBackupConfig(next), cloudLastSync: getCloudLastSync() });
});

app.post('/v1/admin/backups/cloud-test', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const cfg = getCloudBackupConfig();
    if (!cfg.configured) return res.status(400).json({ ok: false, error: 'Preencha Endpoint, Bucket, Access Key e Secret Key primeiro.' });
    const probe = Buffer.from(`Dispatch Cloud Backup OK - ${new Date().toISOString()}\n`, 'utf8');
    const out = await s3PutObject(cfg, `${cfg.prefix}/healthcheck.txt`, probe, 'text/plain');
    return res.json({ ok: true, result: out, message: `Conexão OK! Arquivo de teste enviado (${out.key}).` });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Falha ao conectar no bucket.' });
  }
});

// ---- Admin: Operational Alerts (Telegram / Webhook / WhatsApp) ----
app.get('/v1/admin/ops-alerts', requireAuth, requireAdmin, (_req, res) => {
  return res.json({ ok: true, config: opsAlerts.getPublicConfig() });
});

app.post('/v1/admin/ops-alerts', requireAuth, requireAdmin, (req, res) => {
  opsAlerts.saveConfig(req.body || {});
  audit(req, 'OPS_ALERTS_UPDATED', 'ops_alerts', 'Configuração de alertas operacionais salva');
  return res.json({ ok: true, config: opsAlerts.getPublicConfig() });
});

app.post('/v1/admin/ops-alerts/test', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const delivery = await opsAlerts.sendAlert({
      title: 'Teste de Alerta Operacional',
      body: `Alerta funcionando!\nServidor ativo em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`,
      force: true,
    });
    return res.json({ ok: true, delivery });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
});

// ---- Admin & Public: Automatic Billing (Pix + Stripe Renewal & Credits) ----
function getBillingConfig() {
  const saved = store.platformGet('billing_config')?.value || {};
  const merged = { ...DEFAULT_BILLING_CONFIG, ...(saved && typeof saved === 'object' ? saved : {}) };
  if (!merged.webhookSecret) {
    merged.webhookSecret = 'bilsec_' + crypto.randomBytes(18).toString('hex');
    try { store.platformSet('billing_config', merged); } catch {}
  }
  return merged;
}

function getPublicBillingConfig(req) {
  const c = getBillingConfig();
  const base = resolvePublicBaseUrl(req) || '';
  const mpTok = String(c.mpAccessToken || process.env.MP_ACCESS_TOKEN || '').trim();
  return {
    enabled: Boolean(c.enabled),
    publicSignupEnabled: c.publicSignupEnabled !== false,
    signupRecoveryEnabled: c.signupRecoveryEnabled !== false,
    signupRecoveryDelayMin: Math.max(3, Math.min(240, Number(c.signupRecoveryDelayMin ?? 15) || 15)),
    webhookSecret: c.webhookSecret,
    hasMpAccessToken: Boolean(mpTok),
    mpAccessTokenMasked: mpTok ? `${mpTok.slice(0, 10)}••••${mpTok.slice(-4)}` : '',
    supportWhatsapp: String(c.supportWhatsapp || '').trim(),
    hasStripeSecretKey: Boolean(c.stripeSecretKey || process.env.STRIPE_SECRET_KEY),
    stripeSecretKeyMasked: c.stripeSecretKey ? `${c.stripeSecretKey.slice(0, 7)}••••${c.stripeSecretKey.slice(-4)}` : '',
    hasStripeWebhookSecret: Boolean(c.stripeWebhookSecret),
    stripeWebhookSecretMasked: c.stripeWebhookSecret ? `${c.stripeWebhookSecret.slice(0, 8)}••••${c.stripeWebhookSecret.slice(-4)}` : '',
    testPriceCents: Number(c.testPriceCents || 9700),
    weeklyPriceCents: Number(c.weeklyPriceCents || 29700),
    monthlyPriceCents: Number(c.monthlyPriceCents || 69700),
    proPriceCents: Number(c.proPriceCents || 149700),
    creditPack1Amount: Number(c.creditPack1Amount || c.creditPackAmount || 500),
    creditPack1Bonus: Number(c.creditPack1Bonus ?? 0),
    creditPack1PriceCents: Number(c.creditPack1PriceCents || c.creditPackPriceCents || 19700),
    creditPack2Amount: Number(c.creditPack2Amount || 1000),
    creditPack2Bonus: Number(c.creditPack2Bonus ?? 300),
    creditPack2PriceCents: Number(c.creditPack2PriceCents || 39700),
    creditPack3Amount: Number(c.creditPack3Amount || 2500),
    creditPack3Bonus: Number(c.creditPack3Bonus ?? 800),
    creditPack3PriceCents: Number(c.creditPack3PriceCents || 79700),
    creditPackAmount: Number(c.creditPack1Amount || c.creditPackAmount || 500),
    creditPackPriceCents: Number(c.creditPack1PriceCents || c.creditPackPriceCents || 19700),
    currency: c.currency || 'brl',
    catalog: buildBillingCatalog(c),
    mpWebhookUrl: `${base}/v1/billing/webhook/mercadopago`,
    pixWebhookUrl: `${base}/v1/billing/webhook/pix`,
    stripeWebhookUrl: `${base}/v1/billing/webhook/stripe`,
  };
}

async function reconcileMercadoPagoPayment(mpPayment, fallbackOrder = null) {
  const paymentId = String(mpPayment?.paymentId || '').trim();
  if (!paymentId) return { applied: false, status: 'unknown' };
  const status = String(mpPayment.status || 'pending').toLowerCase();
  const order = fallbackOrder || store.getBillingOrderByPaymentId(paymentId);

  if (status !== 'approved') {
    if (order && order.status !== status) {
      store.markBillingOrderStatus(paymentId, status);
    }
    return { applied: false, status, order };
  }

  let wsId = order?.workspaceId || '';
  let planName = order?.planName || '';
  let planCycle = order?.planCycle || '';
  let daysAdded = Number(order?.daysAdded || 0);
  let creditsAdded = Number(order?.creditsAdded || 0);
  let monthlySendLimit = Number(order?.sendLimit || 0);
  let maxChannels = Number(order?.maxChannels || 0);
  let aiMonthlyQuota = Number(order?.aiQuota || 0);
  const amountCents = Number(mpPayment.amountCents || order?.amountCents || 0);

  if (!wsId && mpPayment.externalReference) {
    const parts = String(mpPayment.externalReference).split('|');
    if (parts.length >= 2) {
      wsId = parts[0];
      const item = findCatalogItem(getBillingConfig(), parts[1]);
      if (item) {
        if (item.kind === 'credits') {
          creditsAdded = item.credits;
        } else {
          planName = item.name;
          planCycle = item.cycle;
          daysAdded = item.days;
          monthlySendLimit = item.sendLimit;
          maxChannels = item.maxChannels;
          aiMonthlyQuota = item.aiQuota;
        }
      }
    }
  }
  if (!wsId) {
    return { applied: false, status: 'approved', error: 'Conta não vinculada ao pagamento.' };
  }

  const applied = store.applyWorkspaceRenewal({
    workspaceId: wsId,
    provider: 'mercadopago',
    externalEventId: `mp_${paymentId}`,
    eventType: 'mercadopago.pix.approved',
    amountCents,
    planName,
    planCycle,
    daysAdded,
    creditsAdded,
    monthlySendLimit,
    maxChannels,
    aiMonthlyQuota,
    rawJson: mpPayment.raw || mpPayment,
  });

  if (order) {
    store.markBillingOrderStatus(paymentId, 'approved', mpPayment.dateApproved || new Date().toISOString());
  }

  const opsCfg = opsAlerts.getConfig();
  if (!applied.duplicate && opsCfg.onPaymentReceived) {
    opsAlerts.sendAlert({
      title: 'Pix Mercado Pago Aprovado',
      body: `Conta: ${applied.workspace?.name || wsId}\nValor: R$ ${(amountCents / 100).toFixed(2)}\n${daysAdded ? `Plano ${planName} (+${daysAdded} dias)` : ''}${creditsAdded ? `+${creditsAdded} créditos de disparo` : ''}\nVencimento: ${applied.workspace?.planExpiresAt || '—'} · Saldo créditos: ${applied.workspace?.creditBalance || 0}`,
      throttleKey: `pay:mp_${paymentId}`,
      force: true,
    }).catch(() => {});
  }

  return {
    applied: true,
    duplicate: Boolean(applied.duplicate),
    status: 'approved',
    workspace: applied.workspace,
    order: store.getBillingOrderByPaymentId(paymentId) || order,
  };
}

app.get('/v1/billing/catalog', requireAuth, (req, res) => {
  const cfg = getBillingConfig();
  const ws = store.getWorkspaceById(req.ctx.workspace.id) || req.ctx.workspace;
  const mpTok = String(cfg.mpAccessToken || process.env.MP_ACCESS_TOKEN || '').trim();
  const stripeTok = String(cfg.stripeSecretKey || process.env.STRIPE_SECRET_KEY || '').trim();
  return res.json({
    ok: true,
    mpEnabled: Boolean(mpTok),
    stripeEnabled: Boolean(stripeTok),
    supportWhatsapp: String(cfg.supportWhatsapp || '').trim(),
    catalog: buildBillingCatalog(cfg),
    workspace: publicWorkspaceSummary(ws),
    sendQuota: store.getSendQuotaState(ws.id),
    aiQuota: store.getAiQuotaState(ws.id),
    recentOrders: store.listWorkspaceBillingOrders(ws.id, 10),
  });
});

app.post('/v1/billing/pix/create', requireAuth, async (req, res) => {
  try {
    const cfg = getBillingConfig();
    const itemKey = String(req.body?.itemKey || '').trim().toLowerCase();
    const item = findCatalogItem(cfg, itemKey);
    if (!item) return res.status(400).json({ ok: false, error: 'Plano ou pacote de créditos inválido.' });

    let targetWs = req.ctx.workspace;
    let payerEmail = req.ctx.user?.email || '';
    let payerName = targetWs.name || req.ctx.user?.name || 'Cliente';
    if (req.ctx.user?.role === 'admin' && req.body?.workspaceId) {
      const ws = store.getWorkspaceById(String(req.body.workspaceId).trim());
      if (!ws) return res.status(404).json({ ok: false, error: 'Conta não encontrada.' });
      targetWs = ws;
      const list = store.listWorkspacesForAdmin();
      payerEmail = list.find((x) => x.id === ws.id)?.ownerEmail || payerEmail;
      payerName = ws.name;
    }

    const isAdminOwner = req.ctx.user?.role === 'admin' && !req.ctx.impersonating?.active;
    if (item.kind === 'credits' && !isAdminOwner) {
      const planCheck = store.checkWorkspacePlanStatus(targetWs);
      if (!planCheck.active) {
        return res.status(400).json({
          ok: false,
          error: 'Ative primeiro um plano (Teste, Semanal, Mensal ou Pro) para liberar pacotes de créditos.',
        });
      }
    }
    if (item.kind === 'plan' && !isAdminOwner && !req.body?.confirmDowngrade) {
      const planCheck = store.checkWorkspacePlanStatus(targetWs);
      const curTier = resolvePlanTierLevel({ workspace: targetWs, user: { role: 'client' } });
      if (planCheck.active && curTier > Number(item.tierLevel || 0)) {
        return res.status(409).json({
          ok: false,
          downgradeGuard: true,
          error: `Seu plano atual (${targetWs.planName}) é superior ao plano ${item.name}. Para evitar perda de recursos e chips, escolha renovar seu plano atual ou subir de nível.`,
        });
      }
    }

    const base = resolvePublicBaseUrl(req) || '';
    const notificationUrl = base && /^https:\/\//i.test(base)
      ? `${base}/v1/billing/webhook/mercadopago?secret=${encodeURIComponent(cfg.webhookSecret || '')}`
      : '';
    const description = item.kind === 'credits'
      ? `DispatchBrazil · ${item.name} (${targetWs.name})`
      : `DispatchBrazil · Plano ${item.name} ${item.days}d (${targetWs.name})`;

    const mpToken = String(cfg.mpAccessToken || process.env.MP_ACCESS_TOKEN || '').trim();
    if (!mpToken) {
      return res.status(isAdminOwner ? 400 : 503).json({
        ok: false,
        code: 'PIX_UNAVAILABLE',
        error: isAdminOwner
          ? 'Access Token do Mercado Pago não configurado (cole em Contas → Cobrança Automática).'
          : 'Pagamento Pix automático temporariamente indisponível. Fale com o suporte para ativar seu plano agora.',
      });
    }

    const mp = await createMercadoPagoPixPayment({
      accessToken: mpToken,
      amountCents: item.priceCents,
      description,
      payerEmail,
      payerName,
      externalReference: `${targetWs.id}|${item.key}`,
      notificationUrl,
      expirationMinutes: 30,
    });

    const order = store.createBillingOrder({
      workspaceId: targetWs.id,
      provider: 'mercadopago',
      mpPaymentId: mp.paymentId,
      itemKey: item.key,
      itemKind: item.kind,
      planName: item.kind === 'plan' ? item.name : (targetWs.planName || ''),
      planCycle: item.kind === 'plan' ? item.cycle : '',
      daysAdded: item.kind === 'plan' ? item.days : 0,
      creditsAdded: item.kind === 'credits' ? item.credits : 0,
      sendLimit: item.kind === 'plan' ? item.sendLimit : 0,
      maxChannels: item.kind === 'plan' ? item.maxChannels : 0,
      aiQuota: item.kind === 'plan' ? item.aiQuota : 0,
      amountCents: item.priceCents,
      status: mp.status,
      qrCode: mp.qrCode,
      qrCodeBase64: mp.qrCodeBase64,
      ticketUrl: mp.ticketUrl,
      expiresAt: mp.expiresAt,
    });

    audit(req, 'MP_PIX_CREATED', targetWs.name, `Pix ${item.name} · R$ ${(item.priceCents / 100).toFixed(2)} · MP #${mp.paymentId}`);
    return res.json({
      ok: true,
      orderId: order.id,
      paymentId: mp.paymentId,
      status: mp.status,
      qrCode: mp.qrCode,
      qrCodeBase64: mp.qrCodeBase64,
      ticketUrl: mp.ticketUrl,
      expiresAt: mp.expiresAt,
      amountCents: item.priceCents,
      item,
    });
  } catch (err) {
    const isAdminCaller = req.ctx.user?.role === 'admin' && !req.ctx.impersonating?.active;
    const rawMsg = String(err?.message || '');
    const safeMsg = !isAdminCaller && /contas|token|mercado pago|cobrança automática/i.test(rawMsg)
      ? 'Não foi possível gerar o Pix agora. Tente novamente em instantes ou chame o suporte.'
      : (rawMsg || 'Falha ao gerar QR Code Pix.');
    return res.status(400).json({ ok: false, error: safeMsg });
  }
});

app.get('/v1/billing/pix/:paymentId/status', requireAuth, async (req, res) => {
  try {
    const paymentId = String(req.params.paymentId || '').trim();
    const order = store.getBillingOrderByPaymentId(paymentId);
    if (!order) return res.status(404).json({ ok: false, error: 'Pedido Pix não encontrado.' });
    if (req.ctx.user?.role !== 'admin' && order.workspaceId !== req.ctx.workspace.id) {
      return res.status(403).json({ ok: false, error: 'Acesso negado.' });
    }
    if (order.status === 'approved') {
      const ws = store.getWorkspaceById(order.workspaceId);
      return res.json({
        ok: true,
        paymentId,
        status: 'approved',
        paid: true,
        workspace: ws ? publicWorkspaceSummary(ws) : null,
        sendQuota: store.getSendQuotaState(order.workspaceId),
        aiQuota: store.getAiQuotaState(order.workspaceId),
      });
    }
    const cfg = getBillingConfig();
    const mp = await getMercadoPagoPayment({ accessToken: cfg.mpAccessToken, paymentId });
    const rec = await reconcileMercadoPagoPayment(mp, order);
    const ws = store.getWorkspaceById(order.workspaceId);
    return res.json({
      ok: true,
      paymentId,
      status: rec.status,
      paid: rec.status === 'approved',
      workspace: ws ? publicWorkspaceSummary(ws) : null,
      sendQuota: store.getSendQuotaState(order.workspaceId),
      aiQuota: store.getAiQuotaState(order.workspaceId),
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Falha ao consultar status Pix.' });
  }
});

app.get('/v1/billing/webhook/mercadopago', (req, res) => {
  return res.json({ ok: true, service: 'dispatch-mercadopago-webhook' });
});

app.post('/v1/billing/webhook/mercadopago', async (req, res) => {
  try {
    const ip = extractClientIp(req);
    if (!sec.checkRateLimit('mp_webhook', ip, 40, 60_000).allowed) {
      return res.status(429).json({ ok: false, error: 'rate_limited' });
    }
    const cfg = getBillingConfig();
    if (!cfg.enabled) return res.status(200).json({ ok: true, ignored: true });
    if (cfg.webhookSecret) {
      const qSec = String(req.query?.secret || req.headers['x-webhook-secret'] || '').trim();
      const a = Buffer.from(String(cfg.webhookSecret), 'utf8');
      const b = Buffer.from(qSec, 'utf8');
      if (!qSec || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(401).json({ ok: false, error: 'invalid_webhook_secret' });
      }
    }
    const mpTok = String(cfg.mpAccessToken || process.env.MP_ACCESS_TOKEN || '').trim();
    if (!mpTok) return res.status(200).json({ ok: true, ignored: true, reason: 'no_mp_token' });

    const b = req.body || {};
    const topic = String(b.type || b.topic || req.query?.topic || req.query?.type || '').toLowerCase();
    const paymentId = String(
      b.data?.id ||
      (topic === 'payment' ? (b.id || req.query?.id || req.query?.['data.id']) : '') ||
      req.query?.['data.id'] ||
      ''
    ).trim();

    if (!paymentId || !/^[0-9]{4,32}$/.test(paymentId)) {
      return res.status(200).json({ ok: true, ignored: true, reason: 'invalid_payment_id' });
    }
    if (topic && !topic.includes('payment')) {
      return res.status(200).json({ ok: true, ignored: true, reason: `topic_${topic}` });
    }

    // Always verify live status directly with Mercado Pago API (prevents spoofed webhooks)
    const mp = await getMercadoPagoPayment({ accessToken: mpTok, paymentId });
    const rec = await reconcileMercadoPagoPayment(mp);
    return res.status(200).json({ ok: true, paymentId, status: rec.status, applied: Boolean(rec.applied) });
  } catch (err) {
    return res.status(200).json({ ok: false, error: err.message || 'mp_webhook_error' });
  }
});

app.get('/v1/admin/billing', requireAuth, requireAdmin, (req, res) => {
  return res.json({
    ok: true,
    config: getPublicBillingConfig(req),
    events: store.listBillingEvents(30),
  });
});

app.post('/v1/admin/billing/config', requireAuth, requireAdmin, (req, res) => {
  const cur = getBillingConfig();
  const b = req.body || {};
  const p1Amt = b.creditPack1Amount !== undefined
    ? Math.max(50, Math.round(Number(b.creditPack1Amount) || 500))
    : (b.creditPackAmount !== undefined ? Math.max(50, Math.round(Number(b.creditPackAmount) || 500)) : (cur.creditPack1Amount || cur.creditPackAmount || 500));
  const p1Price = b.creditPack1PriceCents !== undefined
    ? Math.max(100, Math.round(Number(b.creditPack1PriceCents) || 19700))
    : (b.creditPackPriceCents !== undefined ? Math.max(100, Math.round(Number(b.creditPackPriceCents) || 19700)) : (cur.creditPack1PriceCents || cur.creditPackPriceCents || 19700));

  const next = {
    ...cur,
    enabled: b.enabled !== undefined ? Boolean(b.enabled) : cur.enabled,
    publicSignupEnabled: b.publicSignupEnabled !== undefined ? Boolean(b.publicSignupEnabled) : (cur.publicSignupEnabled !== false),
    signupRecoveryEnabled: b.signupRecoveryEnabled !== undefined ? Boolean(b.signupRecoveryEnabled) : (cur.signupRecoveryEnabled !== false),
    signupRecoveryDelayMin: b.signupRecoveryDelayMin !== undefined
      ? Math.max(3, Math.min(240, Math.round(Number(b.signupRecoveryDelayMin) || 15)))
      : (Number(cur.signupRecoveryDelayMin ?? 15) || 15),
    webhookSecret: b.rotateSecret
      ? 'bilsec_' + crypto.randomBytes(18).toString('hex')
      : (b.webhookSecret !== undefined && b.webhookSecret !== '__KEEP__' ? String(b.webhookSecret).trim().slice(0, 120) || cur.webhookSecret : cur.webhookSecret),
    mpAccessToken: b.mpAccessToken !== undefined && b.mpAccessToken !== '__KEEP__'
      ? String(b.mpAccessToken || '').trim().slice(0, 240)
      : (cur.mpAccessToken || ''),
    supportWhatsapp: b.supportWhatsapp !== undefined
      ? String(b.supportWhatsapp || '').replace(/\D/g, '').slice(0, 20)
      : (cur.supportWhatsapp || ''),
    stripeSecretKey: b.stripeSecretKey !== undefined && b.stripeSecretKey !== '__KEEP__'
      ? String(b.stripeSecretKey || '').trim().slice(0, 200)
      : cur.stripeSecretKey,
    stripeWebhookSecret: b.stripeWebhookSecret !== undefined && b.stripeWebhookSecret !== '__KEEP__'
      ? String(b.stripeWebhookSecret || '').trim().slice(0, 200)
      : cur.stripeWebhookSecret,
    testPriceCents: b.testPriceCents !== undefined ? Math.max(100, Math.round(Number(b.testPriceCents) || 9700)) : (cur.testPriceCents || 9700),
    weeklyPriceCents: b.weeklyPriceCents !== undefined ? Math.max(100, Math.round(Number(b.weeklyPriceCents) || 29700)) : (cur.weeklyPriceCents || 29700),
    monthlyPriceCents: b.monthlyPriceCents !== undefined ? Math.max(100, Math.round(Number(b.monthlyPriceCents) || 69700)) : (cur.monthlyPriceCents || 69700),
    proPriceCents: b.proPriceCents !== undefined ? Math.max(100, Math.round(Number(b.proPriceCents) || 149700)) : (cur.proPriceCents || 149700),
    creditPack1Amount: p1Amt,
    creditPack1Bonus: b.creditPack1Bonus !== undefined ? Math.max(0, Math.round(Number(b.creditPack1Bonus) || 0)) : Number(cur.creditPack1Bonus ?? 0),
    creditPack1PriceCents: p1Price,
    creditPack2Amount: b.creditPack2Amount !== undefined ? Math.max(50, Math.round(Number(b.creditPack2Amount) || 1000)) : (cur.creditPack2Amount || 1000),
    creditPack2Bonus: b.creditPack2Bonus !== undefined ? Math.max(0, Math.round(Number(b.creditPack2Bonus) || 0)) : Number(cur.creditPack2Bonus ?? 300),
    creditPack2PriceCents: b.creditPack2PriceCents !== undefined ? Math.max(100, Math.round(Number(b.creditPack2PriceCents) || 39700)) : (cur.creditPack2PriceCents || 39700),
    creditPack3Amount: b.creditPack3Amount !== undefined ? Math.max(50, Math.round(Number(b.creditPack3Amount) || 2500)) : (cur.creditPack3Amount || 2500),
    creditPack3Bonus: b.creditPack3Bonus !== undefined ? Math.max(0, Math.round(Number(b.creditPack3Bonus) || 0)) : Number(cur.creditPack3Bonus ?? 800),
    creditPack3PriceCents: b.creditPack3PriceCents !== undefined ? Math.max(100, Math.round(Number(b.creditPack3PriceCents) || 79700)) : (cur.creditPack3PriceCents || 79700),
    creditPackAmount: p1Amt,
    creditPackPriceCents: p1Price,
    currency: String(b.currency || cur.currency || 'brl').toLowerCase().slice(0, 6),
  };
  store.platformSet('billing_config', next);
  audit(req, 'BILLING_CONFIG_UPDATED', 'billing', `enabled=${next.enabled}, mp=${Boolean(next.mpAccessToken)}, stripe=${Boolean(next.stripeSecretKey)}`);
  return res.json({ ok: true, config: getPublicBillingConfig(req), events: store.listBillingEvents(30) });
});

app.post('/v1/admin/billing/checkout-link', requireAuth, requireAdmin, async (req, res) => {
  try {
    const cfg = getBillingConfig();
    const workspaceId = String(req.body?.workspaceId || '').trim();
    const kind = String(req.body?.kind || 'monthly').toLowerCase();
    const ws = store.getWorkspaceById(workspaceId);
    if (!ws) return res.status(404).json({ ok: false, error: 'Conta não encontrada.' });
    const list = store.listWorkspacesForAdmin();
    const ownerEmail = list.find((x) => x.id === ws.id)?.ownerEmail || '';
    const base = resolvePublicBaseUrl(req) || 'https://localhost';
    const aliasMap = { weekly: 'semanal', monthly: 'mensal', credits: 'credits_1' };
    const catItem = findCatalogItem(cfg, aliasMap[kind] || kind);
    const amountCents = catItem ? catItem.priceCents : cfg.monthlyPriceCents;
    const days = catItem ? (catItem.kind === 'plan' ? catItem.days : 0) : 30;
    const credits = catItem ? (catItem.kind === 'credits' ? catItem.credits : 0) : 0;
    const planName = catItem ? (catItem.kind === 'plan' ? catItem.name : (ws.planName || 'Mensal')) : 'Mensal';
    const session = await createStripeCheckoutSession({
      secretKey: cfg.stripeSecretKey,
      workspaceId: ws.id,
      workspaceName: ws.name,
      customerEmail: ownerEmail,
      kind,
      amountCents,
      currency: cfg.currency,
      days,
      credits,
      planName,
      successUrl: `${base}/?paid=1`,
      cancelUrl: `${base}/?paid=0`,
    });
    audit(req, 'BILLING_CHECKOUT_LINK', ws.name, `Stripe checkout ${kind} (${amountCents / 100})`);
    return res.json({ ok: true, url: session.url, sessionId: session.id, amountCents: session.amountCents });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Falha ao gerar link de pagamento.' });
  }
});

// Public Webhook: Pix / Brazilian Gateways (Mercado Pago, Asaas, Kiwify, Kirvano, Cakto, OpenPix, PushinPay, custom)
app.post('/v1/billing/webhook/pix', async (req, res) => {
  const ip = extractClientIp(req);
  if (!sec.checkRateLimit('pix_webhook', ip, 25, 60_000).allowed) {
    return res.status(429).json({ ok: false, error: 'Muitas requisições.' });
  }
  const cfg = getBillingConfig();
  if (!cfg.enabled) return res.status(503).json({ ok: false, error: 'Cobrança automática desativada.' });
  const provided = String(
    req.headers['x-billing-secret'] ||
    req.headers['x-webhook-secret'] ||
    req.query?.secret ||
    req.body?.secret ||
    ''
  ).trim();
  const expectedBuf = Buffer.from(String(cfg.webhookSecret || ''), 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  const secretValid = expectedBuf.length > 0 && expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf);
  if (!secretValid) {
    return res.status(401).json({ ok: false, error: 'Secret de cobrança inválido.' });
  }
  try {
    const b = req.body || {};
    const statusRaw = String(b.status || b.order_status || b.payment?.status || b.data?.status || 'paid').toLowerCase();
    const isPaid = ['paid', 'approved', 'confirmed', 'completed', 'succeeded', 'received', 'settled'].some((s) => statusRaw.includes(s));
    if (!isPaid) {
      return res.json({ ok: true, ignored: true, reason: `Status ${statusRaw} não é pagamento confirmado.` });
    }
    const wsIdRaw = String(b.workspaceId || b.workspace_id || b.metadata?.workspaceId || b.external_reference || '').trim();
    const emailRaw = String(b.email || b.customer?.email || b.Customer?.email || b.payer?.email || b.data?.customer?.email || '').trim().toLowerCase();
    const ws = (wsIdRaw && store.getWorkspaceById(wsIdRaw)) || (emailRaw && store.findWorkspaceByOwnerEmail(emailRaw));
    if (!ws) {
      return res.status(404).json({ ok: false, error: 'Conta de cliente não encontrada (envie workspaceId ou email).' });
    }
    const planRaw = String(b.plan || b.planName || b.metadata?.planName || '').toLowerCase();
    const matchedPlan = findCatalogItem(cfg, planRaw.includes('pro') ? 'pro' : planRaw.includes('mensal') ? 'mensal' : (planRaw.includes('seman') || planRaw.includes('week')) ? 'semanal' : (planRaw.includes('test')) ? 'teste' : '');
    let daysAdded = Number(b.days ?? b.daysAdded ?? b.metadata?.days ?? 0) || 0;
    let creditsAdded = Number(b.credits ?? b.creditsAdded ?? b.metadata?.credits ?? 0) || 0;
    let planName = b.planName || matchedPlan?.name || ws.planName || 'Mensal';
    if (!daysAdded && !creditsAdded) {
      if (matchedPlan && matchedPlan.kind === 'plan') { daysAdded = matchedPlan.days; planName = matchedPlan.name; }
      else if (planRaw.includes('cred')) { creditsAdded = cfg.creditPackAmount; }
      else { daysAdded = 30; planName = 'Mensal'; }
    }
    const presetForLimits = matchedPlan && matchedPlan.kind === 'plan'
      ? matchedPlan
      : (daysAdded > 0 ? findCatalogItem(cfg, daysAdded <= 4 ? 'teste' : daysAdded <= 10 ? 'semanal' : planName.toLowerCase().includes('pro') ? 'pro' : 'mensal') : null);
    const amountRaw = Number(b.amountCents ?? b.amount_cents ?? 0) || Math.round((Number(b.amount ?? b.value ?? 0) || 0) * 100);
    const extId = String(b.eventId || b.txid || b.id || b.order_id || b.payment?.id || `pix_${Date.now()}_${ws.id}`);
    const applied = store.applyWorkspaceRenewal({
      workspaceId: ws.id,
      provider: String(b.provider || 'pix'),
      externalEventId: extId,
      eventType: String(b.event || 'pix.paid'),
      amountCents: amountRaw,
      planName,
      planCycle: presetForLimits?.cycle || '',
      daysAdded,
      creditsAdded,
      monthlySendLimit: Number(b.monthlySendLimit || presetForLimits?.sendLimit || 0),
      maxChannels: Number(b.maxChannels || presetForLimits?.maxChannels || 0),
      aiMonthlyQuota: Number(b.aiMonthlyQuota || presetForLimits?.aiQuota || 0),
      rawJson: b,
    });
    if (!applied.duplicate && opsAlerts.getConfig().onPaymentReceived) {
      opsAlerts.sendAlert({
        title: 'Pagamento Pix confirmado (renovado)',
        body: `Conta: ${ws.name}\n+${daysAdded}d · +${creditsAdded} créditos\nNovo vencimento: ${applied.workspace?.planExpiresAt || '—'}`,
        force: true,
      }).catch(() => {});
    }
    return res.json({ ok: true, duplicate: applied.duplicate, workspace: publicWorkspaceSummary(applied.workspace) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Falha ao processar webhook Pix.' });
  }
});

// Public Webhook: Stripe (verified with Stripe-Signature HMAC-SHA256)
app.post('/v1/billing/webhook/stripe', async (req, res) => {
  const cfg = getBillingConfig();
  if (!cfg.enabled) return res.status(503).json({ ok: false, error: 'Cobrança automática desativada.' });
  const rawBody = req.rawBody || JSON.stringify(req.body || {});
  const sig = verifyStripeWebhookSignature(rawBody, req.headers['stripe-signature'], cfg.stripeWebhookSecret);
  if (!sig.ok) return res.status(401).json({ ok: false, error: sig.error });

  const ev = req.body || {};
  const evType = String(ev.type || '');
  if (evType !== 'checkout.session.completed' && evType !== 'invoice.paid') {
    return res.json({ ok: true, ignored: true, type: evType });
  }
  try {
    const obj = ev.data?.object || {};
    const meta = obj.metadata || {};
    const wsIdRaw = String(meta.workspaceId || obj.client_reference_id || '').trim();
    const emailRaw = String(obj.customer_details?.email || obj.customer_email || '').trim().toLowerCase();
    const ws = (wsIdRaw && store.getWorkspaceById(wsIdRaw)) || (emailRaw && store.findWorkspaceByOwnerEmail(emailRaw));
    if (!ws) return res.status(404).json({ ok: false, error: 'Workspace não encontrado para evento Stripe.' });

    const daysAdded = Number(meta.days || (meta.kind === 'weekly' ? 7 : meta.kind === 'credits' ? 0 : 30)) || 0;
    const creditsAdded = Number(meta.credits || (meta.kind === 'credits' ? cfg.creditPackAmount : 0)) || 0;
    const planName = String(meta.planName || ws.planName || 'Mensal');
    const amountCents = Number(obj.amount_total || obj.amount_paid || 0) || 0;
    const stripeAlias = { weekly: 'semanal', monthly: 'mensal', test: 'teste' };
    const stripePlan = daysAdded > 0
      ? (findCatalogItem(cfg, stripeAlias[String(meta.kind || '').toLowerCase()] || String(meta.kind || planName).toLowerCase()) || findCatalogItem(cfg, 'mensal'))
      : null;

    const applied = store.applyWorkspaceRenewal({
      workspaceId: ws.id,
      provider: 'stripe',
      externalEventId: String(ev.id || obj.id),
      eventType: evType,
      amountCents,
      planName,
      planCycle: stripePlan?.cycle || '',
      daysAdded,
      creditsAdded,
      monthlySendLimit: Number(stripePlan?.sendLimit || 0),
      maxChannels: Number(stripePlan?.maxChannels || 0),
      aiMonthlyQuota: Number(stripePlan?.aiQuota || 0),
      rawJson: ev,
    });
    if (!applied.duplicate && opsAlerts.getConfig().onPaymentReceived) {
      opsAlerts.sendAlert({
        title: 'Pagamento Stripe confirmado (renovado)',
        body: `Conta: ${ws.name}\nValor: R$ ${(amountCents / 100).toFixed(2)}\n+${daysAdded}d · +${creditsAdded} créditos\nNovo vencimento: ${applied.workspace?.planExpiresAt || '—'}`,
        force: true,
      }).catch(() => {});
    }
    return res.json({ ok: true, duplicate: applied.duplicate });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Erro no webhook Stripe.' });
  }
});

app.get('/v1/admin/backups/:filename/download', requireAuth, requireAdmin, (req, res) => {
  const filename = String(req.params.filename || '').trim();
  if (!SAFE_BACKUP_RE.test(filename)) {
    return res.status(400).json({ ok: false, error: 'Nome de backup inválido.' });
  }
  const fullPath = path.join(BACKUPS_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ ok: false, error: 'Snapshot não encontrado.' });
  }
  audit(req, 'DB_BACKUP_DOWNLOADED', filename, 'Download de snapshot compactado (.db.gz)');
  res.setHeader('Content-Type', 'application/gzip');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  const stream = fs.createReadStream(fullPath);
  stream.on('error', () => { if (!res.headersSent) res.status(500).end(); });
  return stream.pipe(res);
});

app.get('/v1/admin/backup/db', requireAuth, requireAdmin, (req, res) => {
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
  const tmpFile = path.join(DATA_DIR, `tmp-backup-${Date.now()}.db`);
  try {
    store.createConsistentBackup(tmpFile);
    audit(req, 'DB_BACKUP_DOWNLOADED', `dispatch-backup-${stamp}.db`, 'Backup consistente SQLite (VACUUM INTO)');
    res.setHeader('Content-Type', 'application/x-sqlite3');
    res.setHeader('Content-Disposition', `attachment; filename="dispatch-backup-${stamp}.db"`);
    res.setHeader('Cache-Control', 'no-store');
    const stream = fs.createReadStream(tmpFile);
    const cleanup = () => { try { fs.rmSync(tmpFile, { force: true }); } catch {} };
    stream.on('end', cleanup);
    stream.on('error', () => { cleanup(); if (!res.headersSent) res.status(500).end(); });
    res.on('close', cleanup);
    stream.pipe(res);
  } catch (err) {
    try { fs.rmSync(tmpFile, { force: true }); } catch {}
    return res.status(500).json({ ok: false, error: err.message || 'Falha ao gerar backup SQLite.' });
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

app.post('/v1/admin/workspaces/:id/reset-link', requireAuth, requireAdmin, (req, res) => {
  const list = store.listWorkspacesForAdmin();
  const target = list.find((w) => w.id === req.params.id);
  if (!target || !target.ownerUserId) {
    return res.status(404).json({ ok: false, error: 'Usuário da conta não encontrado.' });
  }
  const reset = store.createPasswordReset(target.ownerUserId, target.id, target.ownerEmail, 30);
  const baseUrl = resolvePublicBaseUrl(req) || '';
  const url = baseUrl ? `${baseUrl}/?resetToken=${encodeURIComponent(reset.token)}` : `/?resetToken=${encodeURIComponent(reset.token)}`;
  audit(req, 'PASSWORD_RESET_LINK', target.name, `Link de reset temporário gerado para ${target.ownerEmail}`);
  return res.json({ ok: true, email: target.ownerEmail, code: reset.code, token: reset.token, url, expiresAt: reset.expiresAt });
});

app.post('/v1/admin/workspaces/:id/reopen-key-login', requireAuth, requireAdmin, (req, res) => {
  const list = store.listWorkspacesForAdmin();
  const target = list.find((w) => w.id === req.params.id);
  if (!target || !target.ownerUserId) {
    return res.status(404).json({ ok: false, error: 'Usuário da conta não encontrado.' });
  }
  try {
    store.reopenUserLoginClaim(target.ownerUserId);
    audit(req, 'KEY_LOGIN_REOPENED', target.name, `Reaberto 1º acesso por chave para ${target.ownerEmail}`);
    return res.json({ ok: true, email: target.ownerEmail });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Falha ao liberar chave.' });
  }
});

app.delete('/v1/admin/workspaces/:id', requireAuth, requireAdmin, (req, res) => {
  try {
    const wsId = String(req.params.id || '').trim();
    stopWorkspaceCampaign(wsId);
    const removedChannels = store.deleteClientWorkspace(wsId);
    for (const ch of removedChannels) waManager.destroyChannelFiles(ch);
    const cleanWs = wsId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (cleanWs && cleanWs !== ADMIN_WORKSPACE_ID) {
      for (const dir of [
        path.join(CHAT_MEDIA_DIR, cleanWs),
        path.join(DATA_DIR, 'voices', cleanWs),
        path.join(DATA_DIR, 'media', cleanWs),
      ]) {
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
      }
    }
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
    const reqProv = AI_PROVIDERS[req.body?.provider] ? req.body.provider : null;
    const overrideKey = String(req.body?.apiKey || '').trim();
    const reqModelInput = String(req.body?.model || '').trim();
    const reqBaseUrl = String(req.body?.baseUrl || '').trim();
    if (reqProv === 'free_auto') {
      aiCfg = {
        ...FREE_BUILTIN_AI_CONFIG,
        model: reqModelInput || FREE_BUILTIN_AI_CONFIG.model,
      };
    } else if (overrideKey || reqProv) {
      let prov = reqProv || aiCfg.provider || 'groq';
      let reqModel = reqModelInput || (prov === aiCfg.provider ? aiCfg.model : '');
      if (overrideKey && prov !== 'custom') {
        const detected = detectProviderFromApiKey(overrideKey);
        if (detected && detected !== prov) {
          prov = detected;
          reqModel = AI_PROVIDERS[detected].defaultModel;
        }
      }
      const meta = AI_PROVIDERS[prov];
      aiCfg = {
        configured: true,
        provider: prov,
        apiKey: overrideKey || (prov === aiCfg.provider ? aiCfg.apiKey : ''),
        model: reqModel || meta.defaultModel,
        baseUrl: prov === 'custom' ? (reqBaseUrl || aiCfg.baseUrl || '') : meta.baseUrl,
        allowFreeFallback: false,
      };
    } else {
      aiCfg = { ...aiCfg, allowFreeFallback: false };
    }
    if (!isAiConfigRunnable(aiCfg)) return res.status(400).json({ ok: false, error: 'Nenhuma IA Mestre configurada.' });
    const sample = await rewriteWithAI({
      aiConfig: aiCfg,
      baseMessage: 'Olá Ana, seu pedido de R$ 197,00 ficou pendente no PIX. Quer que eu reenvie o código?',
      recipient: { name: 'Ana', occasion: 'pendente' },
      tone: 'natural',
      creativity: 'media',
      variationSeed: 1,
      timeoutMs: 22000,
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
    const ip = normalizeIp(String(req.body?.ip || '').trim());
    const myIp = normalizeIp(extractClientIp(req));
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
  store.removeIpBan(normalizeIp(req.params.ip));
  return res.json({ ok: true, bans: store.listIpBans() });
});

app.post('/v1/admin/security/whitelist', requireAuth, requireAdmin, (req, res) => {
  try {
    const ip = normalizeIp(String(req.body?.ip || extractClientIp(req)).trim());
    const label = String(req.body?.label || 'IP Admin confiável').trim();
    const item = store.addIpWhitelist(ip, label);
    return res.json({ ok: true, item, whitelist: store.listIpWhitelist(), bans: store.listIpBans() });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.delete('/v1/admin/security/whitelist/:ip', requireAuth, requireAdmin, (req, res) => {
  const targetIp = normalizeIp(req.params.ip);
  const myIp = normalizeIp(extractClientIp(req));
  const secCfg = sec.getConfig();
  if (secCfg.adminWhitelistOnly && targetIp === myIp) {
    return res.status(400).json({ ok: false, error: 'Não é possível remover seu próprio IP enquanto a trava exclusiva por Whitelist estiver ativa.' });
  }
  store.removeIpWhitelist(targetIp);
  return res.json({ ok: true, whitelist: store.listIpWhitelist() });
});

app.post('/v1/admin/security/config', requireAuth, requireAdmin, (req, res) => {
  const prev = sec.getConfig();
  const ip = extractClientIp(req);
  // Anti-lockout guard: refuse enabling adminWhitelistOnly unless current IP is local or already whitelisted
  if (req.body?.adminWhitelistOnly && !prev.adminWhitelistOnly && !sec.isProtectedIp(ip)) {
    return res.status(400).json({
      ok: false,
      error: `Proteja seu IP atual (${ip}) na Whitelist antes de ativar a trava exclusiva por Whitelist.`,
    });
  }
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
  audit(req, 'SECURITY_CONFIG_UPDATED', 'security_config', `lockdown=${next.lockdownMode}, antiHijack=${next.antiHijackEnabled}, countries=${next.adminAllowedCountries || 'ALL'}`);
  return res.json({ ok: true, config: next });
});

// Admin Canary Tokens (Honeypot API Keys)
app.get('/v1/admin/security/canaries', requireAuth, requireAdmin, (_req, res) => {
  return res.json({ ok: true, canaries: store.listCanaryTokens() });
});

app.post('/v1/admin/security/canaries', requireAuth, requireAdmin, (req, res) => {
  const label = String(req.body?.label || 'Chave isca personalizada').trim();
  const created = store.createCanaryToken(label);
  audit(req, 'CANARY_CREATED', created.label, 'Nova chave isca gerada');
  return res.status(201).json({ ok: true, canary: created, canaries: store.listCanaryTokens() });
});

app.delete('/v1/admin/security/canaries/:id', requireAuth, requireAdmin, (req, res) => {
  store.deleteCanaryToken(req.params.id);
  return res.json({ ok: true, canaries: store.listCanaryTokens() });
});

// Admin Forensic IP Dossier Export (JSON / CSV)
app.get('/v1/admin/security/export', requireAuth, requireAdmin, (req, res) => {
  const ip = String(req.query.ip || '').trim();
  const fmt = String(req.query.format || 'json').toLowerCase();
  const dossier = store.getForensicDossier(ip);
  const safeName = (ip || 'ameacas').replace(/[^a-zA-Z0-9._-]/g, '_');
  audit(req, 'FORENSIC_EXPORT', safeName, `Formato=${fmt}, eventos=${dossier.totalEvents}`);
  if (fmt === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="dossie-${safeName}.csv"`);
    return res.send('\uFEFF' + formatForensicCsv(dossier));
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="dossie-${safeName}.json"`);
  return res.send(JSON.stringify(dossier, null, 2));
});

app.post('/v1/admin/security/test-alert', requireAuth, requireAdmin, async (req, res) => {
  try {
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
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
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

const PKG_VERSION = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '4.6.0'; } catch { return '4.6.0'; }
})();

const server = app.listen(port, async () => {
  console.log('');
  console.log(`Dispatch API v${PKG_VERSION} (Estacao WhatsApp + Voz Clonada Neural + Webhooks + Chatbot IA) no ar`);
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
  setTimeout(() => { warmLocalWhisperModel(DATA_DIR); }, 12_000).unref();
});

// Automated pending-signup WhatsApp recovery (15 min after signup without Pix) + 7-day cleanup
let lastPendingCleanupAt = 0;
const signupRecoveryInterval = setInterval(async () => {
  try {
    const now = Date.now();
    if (now - lastPendingCleanupAt > 3600_000) {
      lastPendingCleanupAt = now;
      store.cleanupAbandonedPendingWorkspaces(7);
    }
    const cfg = getBillingConfig();
    if (cfg.signupRecoveryEnabled === false) return;
    const pending = store.listPendingSignupRecovery(cfg.signupRecoveryDelayMin || 15);
    if (!pending.length) return;
    const adminChs = waManager.listWorkspaceChannelsStatus(ADMIN_WORKSPACE_ID);
    const readyAdmin = adminChs.some((c) => c.ready);
    if (!readyAdmin) return;
    const rawBaseUrl = store.platformGet('public_base_url')?.value;
    const baseUrl = (typeof rawBaseUrl === 'string' ? rawBaseUrl : (rawBaseUrl && typeof rawBaseUrl === 'object' ? rawBaseUrl.url : '')) || 'https://dispatchbrazil.sbs';
    for (const ws of pending) {
      const firstName = String(ws.ownerName || ws.name || '').trim().split(/\s+/)[0] || 'tudo bem';
      const text = `Oi ${firstName}, seu acesso no DispatchBrazil já está criado.\n\nEscolha um plano ou um pacote de créditos para liberar o disparo:\n${baseUrl}`;
      try {
        const sent = await waManager.sendText(ADMIN_WORKSPACE_ID, ws.ownerPhone, text, '');
        if (sent && sent.ok !== false) {
          store.markWorkspaceRecoveryNotified(ws.id);
        }
      } catch {}
    }
  } catch {}
}, 3 * 60_000);
signupRecoveryInterval.unref();

let isShuttingDown = false;
function gracefulShutdown(signal = 'SIGTERM') {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[shutdown] sinal ${signal} recebido — encerrando filas, WhatsApp e SQLite WAL...`);
  clearTimeout(bootBackupTimer);
  clearInterval(backupInterval);
  clearInterval(webhookInterval);
  clearInterval(financeInterval);
  clearInterval(signupRecoveryInterval);
  try { sec.shutdown(); } catch {}
  for (const runner of activeRunners.values()) {
    runner.stop = true;
    if (runner.timer) clearTimeout(runner.timer);
  }
  activeRunners.clear();
  try { waManager.shutdownAll(); } catch {}
  let finalized = false;
  const finish = () => {
    if (finalized) return;
    finalized = true;
    store.checkpointAndClose();
    process.exit(0);
  };
  server.close(finish);
  setTimeout(finish, 4500).unref();
}
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
