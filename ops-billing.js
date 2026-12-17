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
  publicSignupEnabled: true,
  signupRecoveryEnabled: true,
  signupRecoveryDelayMin: 15,
  webhookSecret: '',
  mpAccessToken: '',
  supportWhatsapp: '',
  stripeSecretKey: '',
  stripeWebhookSecret: '',
  testPriceCents: 6700,
  weeklyPriceCents: 14700,
  monthlyPriceCents: 49700,
  proPriceCents: 99700,
  creditPack1Amount: 1000,
  creditPack1Bonus: 0,
  creditPack1PriceCents: 14700,
  creditPack2Amount: 2500,
  creditPack2Bonus: 500,
  creditPack2PriceCents: 29700,
  creditPack3Amount: 6000,
  creditPack3Bonus: 1500,
  creditPack3PriceCents: 59700,
  creditPackAmount: 1000,
  creditPackPriceCents: 14700,
  currency: 'brl',
};

export function buildBillingCatalog(cfg = {}) {
  const c = { ...DEFAULT_BILLING_CONFIG, ...(cfg || {}) };
  const testPrice = Math.max(100, Math.round(Number(c.testPriceCents || 6700)));
  const weeklyPrice = Math.max(100, Math.round(Number(c.weeklyPriceCents || 14700)));
  const monthlyPrice = Math.max(100, Math.round(Number(c.monthlyPriceCents || 49700)));
  const proPrice = Math.max(100, Math.round(Number(c.proPriceCents || 99700)));

  const p1Amt = Math.max(50, Math.round(Number(c.creditPack1Amount || c.creditPackAmount || 1000)));
  const p1Bonus = Math.max(0, Math.round(Number(c.creditPack1Bonus ?? 0) || 0));
  const p1Total = p1Amt + p1Bonus;
  const p1Price = Math.max(100, Math.round(Number(c.creditPack1PriceCents || c.creditPackPriceCents || 14700)));

  const p2Amt = Math.max(50, Math.round(Number(c.creditPack2Amount || 2500)));
  const p2Bonus = Math.max(0, Math.round(Number(c.creditPack2Bonus ?? 500) || 0));
  const p2Total = p2Amt + p2Bonus;
  const p2Price = Math.max(100, Math.round(Number(c.creditPack2PriceCents || 29700)));

  const p3Amt = Math.max(50, Math.round(Number(c.creditPack3Amount || 6000)));
  const p3Bonus = Math.max(0, Math.round(Number(c.creditPack3Bonus ?? 1500) || 0));
  const p3Total = p3Amt + p3Bonus;
  const p3Price = Math.max(100, Math.round(Number(c.creditPack3PriceCents || 59700)));

  const baseUnitCents = p1Total > 0 ? (p1Price / p1Total) : 39.4;
  const p2Anchor = Math.round(p2Total * baseUnitCents);
  const p2SavingsPct = p2Anchor > p2Price ? Math.round((1 - (p2Price / p2Anchor)) * 100) : 0;
  const p3Anchor = Math.round(p3Total * baseUnitCents);
  const p3SavingsPct = p3Anchor > p3Price ? Math.round((1 - (p3Price / p3Anchor)) * 100) : 0;

  const monthlyAnchor = weeklyPrice * 4;
  const monthlySavings = Math.max(0, monthlyAnchor - monthlyPrice);
  const proAnchor = monthlyPrice * 3;
  const proSavings = Math.max(0, proAnchor - proPrice);

  const plans = [
    {
      key: 'teste',
      kind: 'plan',
      tierLevel: 1,
      tierLabel: 'Nível 1',
      name: 'Teste',
      badge: 'Sem risco',
      featured: false,
      cycle: 'daily',
      days: 3,
      sendLimit: 150,
      cycleTotalSends: 450,
      maxChannels: 1,
      aiQuota: 30,
      priceCents: testPrice,
      anchorPriceCents: 0,
      savingsCents: 0,
      dailyCents: Math.round(testPrice / 3),
      ctaLabel: 'Começar no Teste',
      desc: 'Valide seu 1º disparo real por 3 dias com cota renovada todo dia e modo anti-ban.',
      features: [
        { text: '<strong>150</strong> disparos/dia (até <strong>450</strong> em 3 dias · 3×)', included: true },
        { text: 'Até <strong>1</strong> chip WhatsApp', included: true },
        { text: 'Disparo direto, Fila e <strong>Modo Chip Novo</strong>', included: true },
        { text: 'Validação automática de WhatsApp', included: true },
        { text: 'Sem Chatbot automático 24h', included: false },
        { text: 'Sem Clonagem de Voz Neural e Webhooks', included: false },
      ],
    },
    {
      key: 'semanal',
      kind: 'plan',
      tierLevel: 2,
      tierLabel: 'Nível 2',
      name: 'Semanal',
      badge: 'Campanha rápida',
      featured: false,
      cycle: 'daily',
      days: 7,
      sendLimit: 500,
      cycleTotalSends: 3500,
      maxChannels: 3,
      aiQuota: 100,
      priceCents: weeklyPrice,
      anchorPriceCents: 0,
      savingsCents: 0,
      dailyCents: Math.round(weeklyPrice / 7),
      ctaLabel: 'Ativar Semanal',
      desc: '7 dias com 500 disparos/dia (até 3.500 na semana), 3 chips em rodízio, Voz Neural, Webhooks e Chatbot 24h.',
      features: [
        { text: '<strong>500</strong> disparos/dia (até <strong>3.500</strong> em 7 dias · 7×)', included: true },
        { text: 'Até <strong>3</strong> chips WhatsApp com <strong>rodízio automático</strong>', included: true },
        { text: '<strong>Chatbot 24h + Chat ao vivo</strong> no painel', included: true },
        { text: '<strong>Clonagem de Voz Neural</strong> (áudios com voz real)', included: true },
        { text: '<strong>Webhooks universais</strong> (25+ gateways + UTMify)', included: true },
        { text: '<strong>IA Copywriter Grátis</strong> (leitor de oferta + spintax)', included: true },
      ],
    },
    {
      key: 'mensal',
      kind: 'plan',
      tierLevel: 3,
      tierLabel: 'Nível 3',
      name: 'Mensal',
      badge: 'Mais escolhido',
      featured: true,
      cycle: 'daily',
      days: 30,
      sendLimit: 2500,
      cycleTotalSends: 75000,
      maxChannels: 5,
      aiQuota: 350,
      priceCents: monthlyPrice,
      anchorPriceCents: monthlySavings >= 500 ? monthlyAnchor : 0,
      savingsCents: monthlySavings >= 500 ? monthlySavings : 0,
      dailyCents: Math.round(monthlyPrice / 30),
      ctaLabel: 'Ativar Mensal agora',
      desc: '30 dias com 2.500 disparos/dia (até 75.000/mês), 5 chips simultâneos, Voz Neural e Webhooks universais.',
      features: [
        { text: '<strong>2.500</strong> disparos/dia (até <strong>75.000</strong> no mês · 30×)', included: true },
        { text: 'Até <strong>5</strong> chips simultâneos com <strong>rodízio inteligente</strong>', included: true },
        { text: '<strong>Chatbot 24h + Chat ao vivo</strong> completos', included: true },
        { text: '<strong>Clonagem de Voz Neural</strong> (áudios com voz real)', included: true },
        { text: '<strong>Webhooks universais</strong> (25+ gateways + UTMify)', included: true },
        { text: 'Recuperação automática de Pix, boleto e carrinho', included: true },
      ],
    },
    {
      key: 'pro',
      kind: 'plan',
      tierLevel: 4,
      tierLabel: 'Nível 4 · VIP',
      name: 'Pro',
      badge: 'Operação pesada',
      featured: false,
      cycle: 'daily',
      days: 30,
      sendLimit: 10000,
      cycleTotalSends: 300000,
      maxChannels: 999,
      unlimitedChannels: true,
      aiQuota: 1000,
      priceCents: proPrice,
      anchorPriceCents: proSavings >= 500 ? proAnchor : 0,
      savingsCents: proSavings >= 500 ? proSavings : 0,
      dailyCents: Math.round(proPrice / 30),
      ctaLabel: 'Subir para Pro',
      desc: 'Escala máxima: 10.000 disparos/dia (até 300.000/mês), chips ilimitados, proxy individual por chip e API/n8n.',
      features: [
        { text: '<strong>10.000</strong> disparos/dia (até <strong>300.000</strong> no mês · 30×)', included: true },
        { text: '<strong>Chips ilimitados</strong> WhatsApp em rodízio paralelo', included: true },
        { text: '<strong>Tudo do Mensal</strong> (Chatbot 24h + Voz Neural + Webhooks)', included: true },
        { text: '<strong>Proxy dedicado por chip</strong> (isolamento anti-bloqueio)', included: true },
        { text: '<strong>API HTTP + n8n</strong> liberados para automação externa', included: true },
        { text: '<strong>IA Copywriter turbinada</strong> (1.000 gerações/mês)', included: true },
      ],
    },
  ];

  const creditPacks = [
    {
      key: 'credits_1',
      kind: 'credits',
      tierName: 'Start',
      name: `Start · ${p1Total.toLocaleString('pt-BR')} disparos`,
      badge: 'Entrada',
      featured: false,
      baseCredits: p1Amt,
      bonusCredits: p1Bonus,
      credits: p1Total,
      priceCents: p1Price,
      anchorPriceCents: 0,
      savingsPct: 0,
      centsPerLead: Number((p1Price / Math.max(1, p1Total)).toFixed(1)),
      ctaLabel: `Garantir ${p1Total.toLocaleString('pt-BR')} disparos`,
      desc: 'Recarga pontual para manter sua fila rodando sem pausa.',
    },
    {
      key: 'credits_2',
      kind: 'credits',
      tierName: 'Turbo',
      name: `Turbo · ${p2Total.toLocaleString('pt-BR')} disparos`,
      badge: p2SavingsPct >= 5 ? `Mais escolhido · ${p2SavingsPct}% OFF` : 'Mais escolhido',
      featured: true,
      baseCredits: p2Amt,
      bonusCredits: p2Bonus,
      credits: p2Total,
      priceCents: p2Price,
      anchorPriceCents: p2SavingsPct >= 5 ? p2Anchor : 0,
      savingsPct: p2SavingsPct >= 5 ? p2SavingsPct : 0,
      centsPerLead: Number((p2Price / Math.max(1, p2Total)).toFixed(1)),
      ctaLabel: `Garantir ${p2Total.toLocaleString('pt-BR')} disparos agora`,
      desc: p2Bonus > 0
        ? `Leve +${p2Bonus.toLocaleString('pt-BR')} disparos de bônus grátis. O preferido para escalar retorno.`
        : 'Melhor equilíbrio de volume e custo por lead para escalar campanhas.',
    },
    {
      key: 'credits_3',
      kind: 'credits',
      tierName: 'Escala',
      name: `Escala · ${p3Total.toLocaleString('pt-BR')} disparos`,
      badge: p3SavingsPct >= 5 ? `Máximo ROI · ${p3SavingsPct}% OFF` : 'Máximo ROI',
      featured: false,
      baseCredits: p3Amt,
      bonusCredits: p3Bonus,
      credits: p3Total,
      priceCents: p3Price,
      anchorPriceCents: p3SavingsPct >= 5 ? p3Anchor : 0,
      savingsPct: p3SavingsPct >= 5 ? p3SavingsPct : 0,
      centsPerLead: Number((p3Price / Math.max(1, p3Total)).toFixed(1)),
      ctaLabel: `Garantir ${p3Total.toLocaleString('pt-BR')} disparos`,
      desc: p3Bonus > 0
        ? `Inclui +${p3Bonus.toLocaleString('pt-BR')} disparos bônus e o menor custo por contato da plataforma.`
        : 'Menor custo por lead em créditos avulsos para operações pesadas.',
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

    const cleanText = `*DISPATCH · ${String(title || 'Alerta')}*\n${String(body || '').trim()}`.trim();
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
  let t = '';
  const v1List = [];
  for (const kv of header.split(',')) {
    const idx = kv.indexOf('=');
    if (idx <= 0) continue;
    const k = kv.slice(0, idx).trim();
    const v = kv.slice(idx + 1).trim();
    if (k === 't' && !t) t = v;
    else if (k === 'v1' && v) v1List.push(v);
  }
  if (!t || !v1List.length) return { ok: false, error: 'Assinatura Stripe inválida.' };
  const ageSec = Math.abs(Math.floor(Date.now() / 1000) - Number(t));
  if (!Number.isFinite(ageSec) || ageSec > 600) {
    return { ok: false, error: 'Timestamp Stripe fora da janela permitida.' };
  }
  const signedPayload = `${t}.${rawBody}`;
  const expected = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  try {
    const a = Buffer.from(expected, 'hex');
    const matched = v1List.some((v1) => {
      try {
        const b = Buffer.from(v1, 'hex');
        return a.length === b.length && crypto.timingSafeEqual(a, b);
      } catch {
        return false;
      }
    });
    if (!matched) {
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
