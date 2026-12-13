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
  mpAccessToken: '',
  supportWhatsapp: '',
  stripeSecretKey: '',
  stripeWebhookSecret: '',
  testPriceCents: 3700,
  weeklyPriceCents: 9700,
  monthlyPriceCents: 29700,
  proPriceCents: 59700,
  creditPack1Amount: 1000,
  creditPack1PriceCents: 7900,
  creditPack2Amount: 3000,
  creditPack2PriceCents: 18900,
  creditPack3Amount: 5000,
  creditPack3PriceCents: 27900,
  creditPackAmount: 1000,
  creditPackPriceCents: 7900,
  currency: 'brl',
};

export function buildBillingCatalog(cfg = {}) {
  const c = { ...DEFAULT_BILLING_CONFIG, ...(cfg || {}) };
  const p1Amt = Math.max(50, Math.round(Number(c.creditPack1Amount || c.creditPackAmount || 1000)));
  const p1Price = Math.max(100, Math.round(Number(c.creditPack1PriceCents || c.creditPackPriceCents || 7900)));
  const p2Amt = Math.max(50, Math.round(Number(c.creditPack2Amount || 3000)));
  const p2Price = Math.max(100, Math.round(Number(c.creditPack2PriceCents || 18900)));
  const p3Amt = Math.max(50, Math.round(Number(c.creditPack3Amount || 5000)));
  const p3Price = Math.max(100, Math.round(Number(c.creditPack3PriceCents || 27900)));

  const plans = [
    {
      key: 'teste',
      kind: 'plan',
      name: 'Teste',
      badge: 'Entrada',
      featured: false,
      cycle: 'weekly',
      days: 7,
      sendLimit: 200,
      maxChannels: 1,
      aiQuota: 50,
      priceCents: Math.max(100, Math.round(Number(c.testPriceCents || 3700))),
      desc: 'Validação rápida com 1 chip e modo chip novo.',
    },
    {
      key: 'semanal',
      kind: 'plan',
      name: 'Semanal',
      badge: 'Caixa rápido',
      featured: false,
      cycle: 'weekly',
      days: 7,
      sendLimit: 1200,
      maxChannels: 1,
      aiQuota: 400,
      priceCents: Math.max(100, Math.round(Number(c.weeklyPriceCents || 9700))),
      desc: '7 dias de operação com validação de WhatsApp e tracking.',
    },
    {
      key: 'mensal',
      kind: 'plan',
      name: 'Mensal',
      badge: 'Mais escolhido',
      featured: true,
      cycle: 'monthly',
      days: 30,
      sendLimit: 5000,
      maxChannels: 2,
      aiQuota: 2000,
      priceCents: Math.max(100, Math.round(Number(c.monthlyPriceCents || 29700))),
      desc: '30 dias, 2 chips simultâneos e melhor custo por disparo.',
    },
    {
      key: 'pro',
      kind: 'plan',
      name: 'Pro',
      badge: 'Escala',
      featured: false,
      cycle: 'monthly',
      days: 30,
      sendLimit: 15000,
      maxChannels: 5,
      aiQuota: 5000,
      priceCents: Math.max(100, Math.round(Number(c.proPriceCents || 59700))),
      desc: 'Alta escala com até 5 chips, IA inclusa e proxy por chip.',
    },
  ];

  const creditPacks = [
    {
      key: 'credits_1',
      kind: 'credits',
      name: `+${p1Amt.toLocaleString('pt-BR')} disparos`,
      badge: 'Recarga rápida',
      featured: false,
      credits: p1Amt,
      priceCents: p1Price,
      desc: 'Não expira. Entra no saldo assim que o Pix confirmar.',
    },
    {
      key: 'credits_2',
      kind: 'credits',
      name: `+${p2Amt.toLocaleString('pt-BR')} disparos`,
      badge: 'Melhor margem',
      featured: true,
      credits: p2Amt,
      priceCents: p2Price,
      desc: 'Ideal para acelerar campanhas sem esperar virar o ciclo.',
    },
    {
      key: 'credits_3',
      kind: 'credits',
      name: `+${p3Amt.toLocaleString('pt-BR')} disparos`,
      badge: 'Maior volume',
      featured: false,
      credits: p3Amt,
      priceCents: p3Price,
      desc: 'Menor custo por milhar em créditos avulsos.',
    },
  ];

  return { plans, creditPacks };
}

export function findCatalogItem(cfg, itemKey) {
  const key = String(itemKey || '').trim().toLowerCase();
  const { plans, creditPacks } = buildBillingCatalog(cfg);
  return plans.find((p) => p.key === key) || creditPacks.find((p) => p.key === key) || null;
}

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

export async function createMercadoPagoPixPayment({
  accessToken,
  amountCents,
  description,
  payerEmail,
  payerName,
  externalReference,
  notificationUrl,
  idempotencyKey,
  expirationMinutes = 30,
}) {
  const token = String(accessToken || process.env.MP_ACCESS_TOKEN || '').trim();
  if (!token) {
    throw new Error('Access Token do Mercado Pago não configurado (cole em Contas → Cobrança Automática).');
  }
  const cents = Math.max(100, Math.round(Number(amountCents) || 0));
  const amount = Number((cents / 100).toFixed(2));
  const expDate = new Date(Date.now() + Math.max(5, Math.min(1440, Number(expirationMinutes) || 30)) * 60_000);
  const email = (payerEmail && String(payerEmail).includes('@')) ? String(payerEmail).trim() : 'cliente@dispatchbrazil.sbs';
  const firstName = String(payerName || 'Cliente').trim().split(/\s+/)[0].slice(0, 40) || 'Cliente';
  const body = {
    transaction_amount: amount,
    description: String(description || 'DispatchBrazil · Pix').slice(0, 180),
    payment_method_id: 'pix',
    date_of_expiration: expDate.toISOString(),
    external_reference: String(externalReference || '').slice(0, 240),
    payer: {
      email,
      first_name: firstName,
    },
  };
  if (notificationUrl && /^https:\/\//i.test(notificationUrl)) {
    body.notification_url = notificationUrl;
  }

  const idem = String(idempotencyKey || `mp_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`);
  const res = await fetch('https://api.mercadopago.com/v1/payments', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': idem,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.id) {
    const detail = data?.message || data?.cause?.[0]?.description || `Erro Mercado Pago HTTP ${res.status}`;
    throw new Error(detail);
  }
  const tx = data?.point_of_interaction?.transaction_data || {};
  return {
    paymentId: String(data.id),
    status: String(data.status || 'pending'),
    qrCode: String(tx.qr_code || ''),
    qrCodeBase64: String(tx.qr_code_base64 || ''),
    ticketUrl: String(tx.ticket_url || ''),
    expiresAt: String(data.date_of_expiration || expDate.toISOString()),
    amountCents: cents,
  };
}

export async function getMercadoPagoPayment({ accessToken, paymentId }) {
  const token = String(accessToken || process.env.MP_ACCESS_TOKEN || '').trim();
  if (!token) throw new Error('Access Token do Mercado Pago não configurado.');
  const id = String(paymentId || '').replace(/[^\w-]/g, '');
  if (!id) throw new Error('ID de pagamento inválido.');
  const res = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(id)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(12_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.id) {
    throw new Error(data?.message || `Erro ao consultar pagamento Mercado Pago HTTP ${res.status}`);
  }
  return {
    paymentId: String(data.id),
    status: String(data.status || 'pending'),
    statusDetail: String(data.status_detail || ''),
    amountCents: Math.round(Number(data.transaction_amount || 0) * 100),
    externalReference: String(data.external_reference || ''),
    payerEmail: String(data.payer?.email || ''),
    dateApproved: String(data.date_approved || ''),
    raw: data,
  };
}
