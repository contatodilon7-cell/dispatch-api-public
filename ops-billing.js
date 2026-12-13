// language: Node 22+ ESM | Operational Alerts (Telegram + Webhook + WhatsApp) & Automatic Billing (Pix + Stripe)
import crypto from 'crypto';

export const DEFAULT_OPS_ALERTS_CONFIG = {
  telegramBotToken: '',
  telegramChatId: '',
  webhookUrl: '',
  whatsappPhone: '',
  onChipDisconnect: true,
  onCircuitBreaker: true,
  onPlanExpiring: true,
  expiringDaysBefore: 2,
  onPaymentReceived: true,
  onBackupError: true,
};

export const DEFAULT_BILLING_CONFIG = {
  enabled: true,
  webhookSecret: '',
  stripeSecretKey: '',
  stripeWebhookSecret: '',
  weeklyPriceCents: 9700,
  monthlyPriceCents: 29700,
  creditPackAmount: 1000,
  creditPackPriceCents: 7900,
  currency: 'brl',
};

export function createOpsAlertEngine({ store, sec, waManager, adminWorkspaceId }) {
  const throttle = new Map();

  function getConfig() {
    const saved = store.platformGet('ops_alerts_config')?.value;
    const secCfg = sec ? sec.getConfig() : {};
    return {
      ...DEFAULT_OPS_ALERTS_CONFIG,
      whatsappPhone: secCfg.alertWhatsappPhone || '',
      webhookUrl: secCfg.alertWebhookUrl || '',
      ...(saved && typeof saved === 'object' ? saved : {}),
    };
  }

  function saveConfig(patch = {}) {
    const cur = getConfig();
    const next = {
      telegramBotToken: patch.telegramBotToken !== undefined
        ? (patch.telegramBotToken === '__KEEP__' ? cur.telegramBotToken : String(patch.telegramBotToken || '').trim().slice(0, 180))
        : cur.telegramBotToken,
      telegramChatId: patch.telegramChatId !== undefined ? String(patch.telegramChatId || '').trim().slice(0, 64) : cur.telegramChatId,
      webhookUrl: patch.webhookUrl !== undefined ? String(patch.webhookUrl || '').trim().slice(0, 400) : cur.webhookUrl,
      whatsappPhone: patch.whatsappPhone !== undefined ? String(patch.whatsappPhone || '').replace(/\D/g, '').slice(0, 20) : cur.whatsappPhone,
      onChipDisconnect: patch.onChipDisconnect !== undefined ? Boolean(patch.onChipDisconnect) : cur.onChipDisconnect,
      onCircuitBreaker: patch.onCircuitBreaker !== undefined ? Boolean(patch.onCircuitBreaker) : cur.onCircuitBreaker,
      onPlanExpiring: patch.onPlanExpiring !== undefined ? Boolean(patch.onPlanExpiring) : cur.onPlanExpiring,
      expiringDaysBefore: patch.expiringDaysBefore !== undefined
        ? Math.max(1, Math.min(15, Math.round(Number(patch.expiringDaysBefore) || 2)))
        : cur.expiringDaysBefore,
      onPaymentReceived: patch.onPaymentReceived !== undefined ? Boolean(patch.onPaymentReceived) : cur.onPaymentReceived,
      onBackupError: patch.onBackupError !== undefined ? Boolean(patch.onBackupError) : cur.onBackupError,
    };
    store.platformSet('ops_alerts_config', next);
    return next;
  }

  function getPublicConfig() {
    const c = getConfig();
    return {
      ...c,
      telegramBotToken: c.telegramBotToken ? `${c.telegramBotToken.slice(0, 8)}••••${c.telegramBotToken.slice(-4)}` : '',
      hasTelegramToken: Boolean(c.telegramBotToken),
    };
  }

  async function sendAlert({ title, body, throttleKey = '', cooldownMs = 5 * 60_000, force = false } = {}) {
    const cfg = getConfig();
    const now = Date.now();
    if (!force && throttleKey) {
      const prev = throttle.get(throttleKey) || 0;
      if (now - prev < cooldownMs) return { sent: false, reason: 'throttled' };
      throttle.set(throttleKey, now);
    }

    const cleanText = `⚡ *DISPATCH · ${String(title || 'Alerta')}*\n${String(body || '').trim()}`.trim();
    const results = { telegram: null, webhook: null, whatsapp: null };
    let anyChannel = false;

    if (cfg.telegramBotToken && cfg.telegramChatId) {
      anyChannel = true;
      try {
        const res = await fetch(`https://api.telegram.org/bot${cfg.telegramBotToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: cfg.telegramChatId,
            text: cleanText.replace(/\*/g, ''),
            disable_web_page_preview: true,
          }),
          signal: AbortSignal.timeout(6000),
        });
        const j = await res.json().catch(() => ({}));
        results.telegram = { ok: Boolean(res.ok && j.ok), status: res.status, error: j.description || '' };
      } catch (err) {
        results.telegram = { ok: false, error: err?.message || String(err) };
      }
    }

    if (cfg.webhookUrl && /^https?:\/\//i.test(cfg.webhookUrl)) {
      anyChannel = true;
      try {
        const isDiscord = /discord(app)?\.com\/api\/webhooks\//i.test(cfg.webhookUrl);
        const payload = isDiscord
          ? { content: cleanText.replace(/\*/g, '**') }
          : { service: 'dispatch-ops', title, body, summary: cleanText, at: new Date().toISOString() };
        const res = await fetch(cfg.webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(6000),
        });
        results.webhook = { ok: res.ok, status: res.status };
      } catch (err) {
        results.webhook = { ok: false, error: err?.message || String(err) };
      }
    }

    if (cfg.whatsappPhone && waManager) {
      anyChannel = true;
      try {
        results.whatsapp = await waManager.sendText(adminWorkspaceId, cfg.whatsappPhone, cleanText, '');
      } catch (err) {
        results.whatsapp = { ok: false, error: err?.message || String(err) };
      }
    }

    return { sent: anyChannel, results };
  }

  return { getConfig, getPublicConfig, saveConfig, sendAlert };
}

export function verifyStripeWebhookSignature(rawBody, sigHeader, secret) {
  if (!secret) return { ok: false, error: 'Stripe Webhook Secret não configurado.' };
  const header = String(sigHeader || '').trim();
  if (!header) return { ok: false, error: 'Cabeçalho Stripe-Signature ausente.' };
  const parts = Object.fromEntries(
    header.split(',').map((kv) => {
      const idx = kv.indexOf('=');
      return idx > 0 ? [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()] : ['', ''];
    })
  );
  const t = parts.t;
  const v1 = parts.v1;
  if (!t || !v1) return { ok: false, error: 'Assinatura Stripe inválida.' };
  const ageSec = Math.abs(Math.floor(Date.now() / 1000) - Number(t));
  if (!Number.isFinite(ageSec) || ageSec > 600) {
    return { ok: false, error: 'Timestamp Stripe fora da janela permitida.' };
  }
  const signedPayload = `${t}.${rawBody}`;
  const expected = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  try {
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(v1, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, error: 'Assinatura Stripe não confere.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Falha ao validar assinatura Stripe.' };
  }
}

export async function createStripeCheckoutSession({
  secretKey,
  workspaceId,
  workspaceName,
  customerEmail,
  kind = 'monthly',
  amountCents,
  currency = 'brl',
  days = 30,
  credits = 0,
  planName = 'Mensal',
  successUrl,
  cancelUrl,
}) {
  const key = String(secretKey || process.env.STRIPE_SECRET_KEY || '').trim();
  if (!key) throw new Error('Stripe Secret Key não configurada (informe na aba Contas → Cobrança Automática).');
  const cents = Math.max(100, Math.round(Number(amountCents) || 0));
  const form = new URLSearchParams();
  form.set('mode', 'payment');
  form.set('success_url', successUrl);
  form.set('cancel_url', cancelUrl);
  form.set('client_reference_id', workspaceId);
  if (customerEmail && customerEmail.includes('@')) form.set('customer_email', customerEmail);
  form.set('line_items[0][quantity]', '1');
  form.set('line_items[0][price_data][currency]', String(currency || 'brl').toLowerCase());
  form.set('line_items[0][price_data][unit_amount]', String(cents));
  form.set(
    'line_items[0][price_data][product_data][name]',
    kind === 'credits'
      ? `Dispatch · +${credits} créditos (${workspaceName})`
      : `Dispatch · Renovação ${planName} +${days} dias (${workspaceName})`
  );
  form.set('metadata[workspaceId]', workspaceId);
  form.set('metadata[kind]', kind);
  form.set('metadata[planName]', planName);
  form.set('metadata[days]', String(days));
  form.set('metadata[credits]', String(credits));

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) {
    throw new Error(data?.error?.message || `Erro Stripe HTTP ${res.status}`);
  }
  return { id: data.id, url: data.url, amountCents: cents };
}
