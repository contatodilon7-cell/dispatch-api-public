// language: Node 22+ ESM | Universal Checkout & Tracking Webhook Parser + Business-Hours Recovery Scheduler
import { canonicalOccasionKey, normalizeKey } from './personalizer.js';

export const WEBHOOK_PLATFORMS = [
  { id: 'auto', label: 'Automático (detecta sozinho)' },
  { id: 'kiwify', label: 'Kiwify' },
  { id: 'hotmart', label: 'Hotmart' },
  { id: 'kirvano', label: 'Kirvano' },
  { id: 'shopify', label: 'Shopify' },
  { id: 'yampi', label: 'Yampi' },
  { id: 'noctra', label: 'Noctra Tracking' },
  { id: 'generic', label: 'Genérico / n8n / Make / API' },
];

function getPath(obj, dotPath) {
  if (!obj || typeof obj !== 'object') return undefined;
  const parts = dotPath.split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[p];
  }
  return cur;
}

function firstNonEmpty(obj, paths = []) {
  for (const p of paths) {
    const v = getPath(obj, p);
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

function formatMoney(val, currency = 'BRL', isCents = false) {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'string' && /[R$€£]|MXN|USD|BRL/i.test(val)) return val.trim();
  const num = Number(String(val).replace(',', '.'));
  if (!Number.isFinite(num)) return String(val).trim();
  const amount = isCents ? num / 100 : num;
  try {
    const cur = String(currency || 'BRL').toUpperCase();
    const locale = cur === 'MXN' ? 'es-MX' : cur === 'USD' ? 'en-US' : 'pt-BR';
    return new Intl.NumberFormat(locale, { style: 'currency', currency: cur }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function detectSource(body, headers = {}, querySource = '') {
  const forced = String(querySource || '').trim().toLowerCase();
  if (forced && forced !== 'auto') return forced;

  const h = {};
  for (const [k, v] of Object.entries(headers || {})) h[k.toLowerCase()] = String(v || '');

  if (h['x-shopify-topic'] || body?.abandoned_checkout_url || (body?.line_items && body?.financial_status !== undefined)) {
    return 'shopify';
  }
  if (h['x-hotmart-hottok'] || (body?.event && /^PURCHASE_/i.test(String(body.event))) || body?.data?.purchase) {
    return 'hotmart';
  }
  if (body?.webhook_event_type || (body?.order_status && body?.Customer)) {
    return 'kiwify';
  }
  if (body?.sale_id || (body?.event && /^(ABANDONED_CART|PIX_GENERATED|BANK_SLIP_GENERATED|SALE_)/i.test(String(body.event)))) {
    return 'kirvano';
  }
  if (body?.resource && (body?.event?.startsWith?.('cart.') || body?.event?.startsWith?.('order.') || body?.event?.startsWith?.('transaction.'))) {
    return 'yampi';
  }
  if (body?.source === 'noctra' || body?.projectId || body?.valor_simulado !== undefined) {
    return 'noctra';
  }
  return 'generic';
}

function isRefundOrChargeback(rawEvent = '', rawStatus = '') {
  const combined = `${rawEvent} ${rawStatus}`.toLowerCase();
  return /(refund|chargeback|reembols|estorn|disput|devolv|chargedback|reversed)/.test(combined);
}

function mapRawEventToOccasion(rawEvent = '', rawStatus = '') {
  const combined = `${rawEvent} ${rawStatus}`.toLowerCase();
  if (isRefundOrChargeback(rawEvent, rawStatus)) {
    return 'reembolso';
  }
  if (/(approved|paid|complete|aprovad|pago|concluido|order_approved|sale_approved|orders\/paid|order\.paid)/.test(combined)) {
    return 'pos_venda';
  }
  if (/(expired|refused|rejected|failed|cancel|falh|recusad|expirad|cancelad|vencid)/.test(combined)) {
    return 'expirou';
  }
  if (/(pix|billet|boleto|waiting_payment|pending|processing|bank_slip|aguardando|pendente|gerado|created)/.test(combined)) {
    return 'pendente';
  }
  if (/(abandon|cart|checkout|simul|lead|capture|out_of_shopping|reminder|inici)/.test(combined)) {
    return 'simulou';
  }
  const canonical = canonicalOccasionKey(rawEvent || rawStatus);
  return canonical || 'geral';
}

function collectFlatVars(obj, prefix = '', out = {}, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 2) return out;
  for (const [k, v] of Object.entries(obj)) {
    const nk = normalizeKey(prefix ? `${prefix}_${k}` : k);
    if (!nk) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      const s = String(v).trim();
      if (s && s.length <= 300 && !out[nk]) out[nk] = s;
    } else if (v && typeof v === 'object' && !Array.isArray(v) && depth < 2) {
      collectFlatVars(v, k, out, depth + 1);
    }
  }
  return out;
}

export function parseUniversalWebhook({ body, headers = {}, querySource = '', normalizePhoneFn, prefix = '55' }) {
  const payload = body && typeof body === 'object' ? body : {};
  const source = detectSource(payload, headers, querySource);
  const h = {};
  for (const [k, v] of Object.entries(headers || {})) h[k.toLowerCase()] = String(v || '');

  let eventType = '';
  let statusRaw = '';
  let rawPhone = '';
  let name = '';
  let email = '';
  let product = '';
  let orderRef = '';
  let amount = '';
  let checkoutUrl = '';
  let pixCode = '';
  let paymentMethod = '';
  let occasionOverride = '';

  if (source === 'kiwify') {
    eventType = firstNonEmpty(payload, ['webhook_event_type', 'event', 'order_status']);
    statusRaw = firstNonEmpty(payload, ['order_status', 'status']);
    rawPhone = firstNonEmpty(payload, ['Customer.mobile', 'Customer.phone', 'customer.mobile', 'customer.phone', 'mobile', 'phone']);
    name = firstNonEmpty(payload, ['Customer.full_name', 'Customer.name', 'customer.full_name', 'customer.name', 'name']);
    email = firstNonEmpty(payload, ['Customer.email', 'customer.email', 'email']);
    product = firstNonEmpty(payload, ['Product.product_name', 'Product.name', 'product_name']);
    orderRef = firstNonEmpty(payload, ['order_ref', 'order_id']);
    const cents = getPath(payload, 'Commissions.charge_amount') ?? getPath(payload, 'order_amount');
    amount = cents !== undefined ? formatMoney(cents, payload.Commissions?.currency || 'BRL', Number(cents) > 500) : firstNonEmpty(payload, ['amount', 'valor']);
    checkoutUrl = firstNonEmpty(payload, ['checkout_link', 'checkout_url', 'billet_url', 'pix_url']);
    pixCode = firstNonEmpty(payload, ['pix_code', 'boleto_barcode']);
    paymentMethod = firstNonEmpty(payload, ['payment_method']);
  } else if (source === 'hotmart') {
    eventType = firstNonEmpty(payload, ['event']);
    statusRaw = firstNonEmpty(payload, ['data.purchase.status', 'status']);
    rawPhone = firstNonEmpty(payload, ['data.buyer.checkout_phone', 'data.buyer.phone', 'buyer.phone', 'phone']);
    name = firstNonEmpty(payload, ['data.buyer.name', 'buyer.name', 'name']);
    email = firstNonEmpty(payload, ['data.buyer.email', 'buyer.email', 'email']);
    product = firstNonEmpty(payload, ['data.product.name', 'product.name']);
    orderRef = firstNonEmpty(payload, ['data.purchase.transaction', 'transaction']);
    const pVal = getPath(payload, 'data.purchase.price.value') ?? getPath(payload, 'data.purchase.full_price.value');
    const pCur = firstNonEmpty(payload, ['data.purchase.price.currency_value', 'data.purchase.price.currency_code']) || 'BRL';
    amount = pVal !== undefined ? formatMoney(pVal, pCur, false) : '';
    checkoutUrl = firstNonEmpty(payload, ['data.purchase.payment.billet_url', 'data.purchase.checkout_url', 'checkout_url']);
    pixCode = firstNonEmpty(payload, ['data.purchase.payment.pix_code', 'data.purchase.payment.billet_barcode']);
    paymentMethod = firstNonEmpty(payload, ['data.purchase.payment.type']);
  } else if (source === 'kirvano') {
    eventType = firstNonEmpty(payload, ['event', 'type']);
    statusRaw = firstNonEmpty(payload, ['status']);
    rawPhone = firstNonEmpty(payload, ['customer.phone_number', 'customer.phone', 'phone']);
    name = firstNonEmpty(payload, ['customer.name', 'name']);
    email = firstNonEmpty(payload, ['customer.email', 'email']);
    product = firstNonEmpty(payload, ['products.0.name', 'product.name', 'product_name']);
    orderRef = firstNonEmpty(payload, ['sale_id', 'checkout_id']);
    amount = formatMoney(firstNonEmpty(payload, ['total_price', 'amount', 'price']), 'BRL', false);
    checkoutUrl = firstNonEmpty(payload, ['checkout_url', 'payment.link']);
    pixCode = firstNonEmpty(payload, ['payment.qrcode', 'payment.digitable_line']);
    paymentMethod = firstNonEmpty(payload, ['payment_method']);
  } else if (source === 'shopify') {
    eventType = h['x-shopify-topic'] || firstNonEmpty(payload, ['event', 'topic', 'financial_status']);
    statusRaw = firstNonEmpty(payload, ['financial_status', 'status']);
    rawPhone = firstNonEmpty(payload, [
      'phone', 'customer.phone', 'billing_address.phone', 'shipping_address.phone', 'customer.default_address.phone',
    ]);
    const fn = firstNonEmpty(payload, ['customer.first_name', 'billing_address.first_name']);
    const ln = firstNonEmpty(payload, ['customer.last_name', 'billing_address.last_name']);
    name = firstNonEmpty(payload, ['customer.name', 'billing_address.name']) || `${fn} ${ln}`.trim();
    email = firstNonEmpty(payload, ['email', 'contact_email', 'customer.email']);
    product = firstNonEmpty(payload, ['line_items.0.title', 'line_items.0.name']);
    orderRef = firstNonEmpty(payload, ['name', 'order_number', 'token', 'id']);
    const cur = firstNonEmpty(payload, ['currency', 'presentment_currency']) || 'BRL';
    amount = formatMoney(firstNonEmpty(payload, ['total_price', 'subtotal_price']), cur, false);
    checkoutUrl = firstNonEmpty(payload, ['abandoned_checkout_url', 'order_status_url', 'checkout_url']);
    paymentMethod = firstNonEmpty(payload, ['payment_gateway_names.0', 'gateway']);
  } else if (source === 'yampi') {
    eventType = firstNonEmpty(payload, ['event']);
    statusRaw = firstNonEmpty(payload, ['resource.status.data.alias', 'resource.status', 'status']);
    rawPhone = firstNonEmpty(payload, [
      'resource.customer.data.phone.full_number',
      'resource.customer.data.phone',
      'resource.phone',
      'phone',
    ]);
    name = firstNonEmpty(payload, ['resource.customer.data.name', 'resource.customer.name', 'name']);
    email = firstNonEmpty(payload, ['resource.customer.data.email', 'resource.customer.email', 'email']);
    product = firstNonEmpty(payload, ['resource.items.data.0.sku.data.title', 'resource.items.data.0.name']);
    orderRef = firstNonEmpty(payload, ['resource.number', 'resource.id']);
    amount = formatMoney(firstNonEmpty(payload, ['resource.value_total', 'resource.total']), 'BRL', false);
    checkoutUrl = firstNonEmpty(payload, ['resource.simulate_url', 'resource.checkout_url', 'resource.payment_url']);
    paymentMethod = firstNonEmpty(payload, ['resource.transactions.data.0.payment.data.alias', 'payment_method']);
  } else {
    // Noctra & Generic / n8n / Make / Custom API
    eventType = firstNonEmpty(payload, ['event', 'event_type', 'tipo', 'stage', 'onde_parou']);
    statusRaw = firstNonEmpty(payload, ['status_pagamento', 'payment_status', 'status']);
    occasionOverride = firstNonEmpty(payload, ['ocasiao', 'occasion']);
    rawPhone = firstNonEmpty(payload, [
      'phone', 'telefone', 'numero', 'whatsapp', 'celular', 'mobile',
      'customer.phone', 'customer.mobile', 'customer.whatsapp',
      'cliente.telefone', 'cliente.numero', 'cliente.phone',
      'lead.phone', 'lead.telefone', 'data.phone', 'data.telefone',
    ]);
    name = firstNonEmpty(payload, [
      'name', 'nome', 'full_name', 'cliente', 'customer.name', 'customer.full_name',
      'cliente.nome', 'lead.name', 'lead.nome', 'data.name', 'data.nome',
    ]);
    email = firstNonEmpty(payload, ['email', 'customer.email', 'cliente.email', 'lead.email', 'data.email']);
    product = firstNonEmpty(payload, ['produto', 'product', 'oferta', 'offer', 'product_name', 'item', 'data.product']);
    orderRef = firstNonEmpty(payload, ['referencia', 'order_ref', 'order_id', 'pedido', 'reference', 'id']);
    const rawAmt = firstNonEmpty(payload, ['valor_pedido', 'valor_simulado', 'valor', 'amount', 'price', 'total', 'total_price']);
    const cur = firstNonEmpty(payload, ['moeda', 'currency']) || 'BRL';
    amount = rawAmt ? formatMoney(rawAmt, cur, false) : '';
    checkoutUrl = firstNonEmpty(payload, ['checkout_url', 'payment_url', 'link', 'url', 'link_pagamento']);
    pixCode = firstNonEmpty(payload, ['pix_code', 'pix', 'clabe', 'boleto', 'codigo']);
    paymentMethod = firstNonEmpty(payload, ['metodo_pagamento', 'payment_method', 'metodo']);
  }

  const phone = rawPhone ? (normalizePhoneFn ? normalizePhoneFn(rawPhone, prefix) : rawPhone.replace(/\D/g, '')) : '';
  const isRefund = isRefundOrChargeback(eventType, statusRaw) || normalizeKey(occasionOverride) === 'reembolso';
  const occasion = occasionOverride
    ? canonicalOccasionKey(occasionOverride) || normalizeKey(occasionOverride)
    : mapRawEventToOccasion(eventType, statusRaw);
  const currency = firstNonEmpty(payload, [
    'Commissions.currency', 'data.purchase.price.currency_code', 'data.purchase.price.currency_value',
    'currency', 'presentment_currency', 'moeda',
  ]).toUpperCase() || 'BRL';

  const vars = collectFlatVars(payload);
  if (name) vars.nome = name;
  if (email) vars.email = email;
  if (occasion) vars.ocasiao = occasion;
  if (product) {
    vars.produto = product;
    if (!vars.oferta) vars.oferta = product;
  }
  if (amount) {
    if (occasion === 'simulou' && !vars.valor_simulado) vars.valor_simulado = amount;
    if (!vars.valor_pedido) vars.valor_pedido = amount;
    if (!vars.valor) vars.valor = amount;
  }
  if (orderRef) vars.referencia = orderRef;
  if (checkoutUrl) {
    vars.link = checkoutUrl;
    vars.checkout = checkoutUrl;
    vars.checkout_url = checkoutUrl;
  }
  if (pixCode) vars.pix = pixCode;
  if (paymentMethod) vars.metodo_pagamento = paymentMethod;

  return {
    ok: Boolean(phone),
    source,
    eventType: eventType || statusRaw || occasion,
    occasion,
    isRefund,
    currency,
    product,
    rawPhone,
    phone,
    name,
    email,
    orderRef,
    amount,
    vars,
  };
}

// Compute scheduled send ISO timestamp respecting America/Sao_Paulo business hours window
export function computeScheduledTime({ delayMin = 15, windowStart = '08:00', windowEnd = '21:00', now = new Date() } = {}) {
  const targetMs = now.getTime() + Math.max(0, Number(delayMin) || 0) * 60_000;
  const target = new Date(targetMs);

  const parseHM = (str, fallbackMin) => {
    const m = /^(\d{2}):(\d{2})$/.exec(String(str || ''));
    if (!m) return fallbackMin;
    return Number(m[1]) * 60 + Number(m[2]);
  };
  const startMin = parseHM(windowStart, 8 * 60);
  const endMin = parseHM(windowEnd, 21 * 60);
  if (endMin <= startMin) return target.toISOString();

  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(target);
    const curH = Number(parts.find((p) => p.type === 'hour')?.value || 12);
    const curM = Number(parts.find((p) => p.type === 'minute')?.value || 0);
    const curTotal = curH * 60 + curM;

    if (curTotal >= startMin && curTotal <= endMin) {
      return target.toISOString();
    }
    let deltaMin = 0;
    if (curTotal < startMin) {
      deltaMin = startMin - curTotal;
    } else {
      deltaMin = 24 * 60 - curTotal + startMin;
    }
    return new Date(targetMs + deltaMin * 60_000).toISOString();
  } catch {
    return target.toISOString();
  }
}

export function buildSimulatedWebhookPayload(preset = 'kiwify_pix', phone = '5511999991111') {
  const cleanPhone = String(phone || '5511999991111').replace(/\D/g, '') || '5511999991111';
  switch (preset) {
    case 'shopify_cart':
      return {
        source: 'shopify',
        body: {
          token: 'chk_' + Math.floor(100000 + Math.random() * 900000),
          abandoned_checkout_url: 'https://loja-exemplo.com/checkout/retomar',
          email: 'ana.costa@exemplo.com',
          currency: 'BRL',
          total_price: '297.00',
          customer: { first_name: 'Ana', last_name: 'Costa', phone: cleanPhone, email: 'ana.costa@exemplo.com' },
          line_items: [{ title: 'Kit Essencial Premium' }],
        },
        headers: { 'x-shopify-topic': 'checkouts/create' },
      };
    case 'hotmart_expired':
      return {
        source: 'hotmart',
        body: {
          event: 'PURCHASE_EXPIRED',
          data: {
            buyer: { name: 'Carlos Mendes', email: 'carlos@exemplo.com', checkout_phone: cleanPhone },
            product: { name: 'Formação Completa Pro' },
            purchase: {
              transaction: 'HP' + Math.floor(100000 + Math.random() * 900000),
              status: 'EXPIRED',
              price: { value: 497, currency_value: 'BRL' },
              payment: { type: 'PIX' },
            },
          },
        },
        headers: {},
      };
    case 'kiwify_refund':
      return {
        source: 'kiwify',
        body: {
          webhook_event_type: 'order_refunded',
          order_status: 'refunded',
          order_ref: 'KW-REF-' + Math.floor(10000 + Math.random() * 90000),
          payment_method: 'pix',
          Customer: { full_name: 'Lucas Ferreira', email: 'lucas@exemplo.com', mobile: cleanPhone },
          Product: { product_name: 'Método Escala Express' },
          Commissions: { charge_amount: 19700, currency: 'BRL' },
        },
        headers: {},
      };
    case 'kiwify_paid':
      return {
        source: 'kiwify',
        body: {
          webhook_event_type: 'order_approved',
          order_status: 'paid',
          order_ref: 'KW-' + Math.floor(10000 + Math.random() * 90000),
          payment_method: 'pix',
          Customer: { full_name: 'Lucas Ferreira', email: 'lucas@exemplo.com', mobile: cleanPhone },
          Product: { product_name: 'Método Escala Express' },
          Commissions: { charge_amount: 19700, currency: 'BRL' },
        },
        headers: {},
      };
    case 'kiwify_pix':
    default:
      return {
        source: 'kiwify',
        body: {
          webhook_event_type: 'pix_created',
          order_status: 'waiting_payment',
          order_ref: 'KW-' + Math.floor(10000 + Math.random() * 90000),
          payment_method: 'pix',
          checkout_link: 'https://pay.kiwify.com.br/exemplo-pix',
          Customer: { full_name: 'Lucas Ferreira', email: 'lucas@exemplo.com', mobile: cleanPhone },
          Product: { product_name: 'Método Escala Express' },
          Commissions: { charge_amount: 19700, currency: 'BRL' },
        },
        headers: {},
      };
  }
}
