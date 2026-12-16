// language: Node 22+ ESM | Universal Checkout, Gateway & Tracking (UTMify/Any) Webhook Parser + Business-Hours Recovery Scheduler
import { canonicalOccasionKey, normalizeKey } from './personalizer.js';

export const WEBHOOK_PLATFORMS = [
  { id: 'auto', label: 'Automático (qualquer gateway / tracking)' },
  { id: 'kiwify', label: 'Kiwify' },
  { id: 'hotmart', label: 'Hotmart' },
  { id: 'kirvano', label: 'Kirvano' },
  { id: 'cakto', label: 'Cakto' },
  { id: 'eduzz', label: 'Eduzz' },
  { id: 'braip', label: 'Braip' },
  { id: 'cartpanda', label: 'Cartpanda' },
  { id: 'perfectpay', label: 'PerfectPay' },
  { id: 'vega', label: 'Vega Checkout' },
  { id: 'appmax', label: 'Appmax' },
  { id: 'ticto', label: 'Ticto' },
  { id: 'greenn', label: 'Greenn' },
  { id: 'pepper', label: 'Pepper' },
  { id: 'monetizze', label: 'Monetizze' },
  { id: 'payt', label: 'Payt' },
  { id: 'lastlink', label: 'Lastlink' },
  { id: 'shopify', label: 'Shopify' },
  { id: 'yampi', label: 'Yampi' },
  { id: 'woocommerce', label: 'WooCommerce' },
  { id: 'nuvemshop', label: 'Nuvemshop' },
  { id: 'mercadopago', label: 'Mercado Pago' },
  { id: 'asaas', label: 'Asaas' },
  { id: 'pagarme', label: 'Pagar.me' },
  { id: 'stripe', label: 'Stripe' },
  { id: 'podpay', label: 'Pix Gateways (PodPay / PushinPay / SyncPay)' },
  { id: 'utmify', label: 'UTMify' },
  { id: 'noctra', label: 'Noctra Tracking' },
  { id: 'generic', label: 'Genérico / n8n / Make / Zapier / API' },
];

const TRACKING_KEYS = [
  'utm_source', 'utm_campaign', 'utm_medium', 'utm_content', 'utm_term',
  'src', 'sck', 'fbclid', 'gclid', 'ttclid', 'fbc', 'fbp',
];

function getPath(obj, dotPath) {
  if (!obj || typeof obj !== 'object' || !dotPath) return undefined;
  const parts = String(dotPath).split('.').filter(Boolean);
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
    if (v !== undefined && v !== null && typeof v !== 'object' && String(v).trim() !== '') {
      return String(v).trim();
    }
  }
  return '';
}

function combinePhoneParts(obj, basePath = '') {
  const target = basePath ? getPath(obj, basePath) : obj;
  if (!target || typeof target !== 'object') return '';
  const ddi = String(target.country_code ?? target.ddi ?? target.countryCode ?? '').replace(/\D/g, '');
  const ddd = String(target.area_code ?? target.ddd ?? target.areaCode ?? '').replace(/\D/g, '');
  const num = String(target.number ?? target.phone ?? target.phone_number ?? target.local_number ?? '').replace(/\D/g, '');
  if (!num) return '';
  const joined = `${ddi}${ddd}${num}`;
  return joined.length >= 8 ? joined : '';
}

export function formatMoney(val, currency = 'BRL', isCents = false) {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'string' && /[R$€£]|MXN|USD|BRL/i.test(val)) return val.trim();
  let raw = String(val).trim().replace(/\s+/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(raw)) {
    raw = raw.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(raw)) {
    raw = raw.replace(/,/g, '');
  } else {
    raw = raw.replace(',', '.');
  }
  const num = Number(raw);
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

export function parseMoneyToCents(val) {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, Math.round(val * 100));
  let s = String(val).trim().replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) {
    s = s.replace(/,/g, '');
  } else {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

function detectSource(body, headers = {}, querySource = '') {
  const forced = String(querySource || '').trim().toLowerCase();
  if (forced && forced !== 'auto') return forced;

  const h = {};
  for (const [k, v] of Object.entries(headers || {})) h[k.toLowerCase()] = String(v || '');

  // Header-based detection first (most reliable)
  if (h['x-shopify-topic'] || body?.abandoned_checkout_url || (body?.line_items && body?.financial_status !== undefined)) {
    return 'shopify';
  }
  if (h['x-wc-webhook-topic'] || h['x-wc-webhook-source'] || (body?.billing?.phone !== undefined && body?.order_key)) {
    return 'woocommerce';
  }
  if (h['x-hotmart-hottok'] || (body?.event && /^PURCHASE_/i.test(String(body.event))) || body?.data?.purchase) {
    return 'hotmart';
  }
  if (h['x-tiendanube-hmac-sha256'] || h['x-linkedstore-hmac-sha256'] || (body?.store_id && body?.event && /^order\//i.test(String(body.event)))) {
    return 'nuvemshop';
  }
  if (h['x-utmify-signature'] || (body?.orderId && body?.trackingParameters && (body?.commission || body?.paymentMethod))) {
    return 'utmify';
  }

  // Body-signature detection
  if (body?.webhook_event_type || (body?.order_status && body?.Customer)) {
    return 'kiwify';
  }
  if (body?.sale_id || (body?.event && /^(ABANDONED_CART|PIX_GENERATED|BANK_SLIP_GENERATED|SALE_)/i.test(String(body.event)))) {
    return 'kirvano';
  }
  if (
    (body?.event && /^(pix_gerado|checkout_abandonment|purchase_approved|purchase_refused|refund|chargeback|boleto_gerado|subscription_)/i.test(String(body.event)))
    || (body?.data?.offer && body?.data?.customer && body?.secret !== undefined)
  ) {
    return 'cakto';
  }
  if (body?.edz_fat_cod || body?.trans_cod || (body?.event && /^myeduzz\./i.test(String(body.event)))) {
    return 'eduzz';
  }
  if (body?.trans_key && (body?.client_cel !== undefined || body?.plan_name !== undefined)) {
    return 'braip';
  }
  if (body?.sale_status_enum !== undefined || body?.sale_status_detail !== undefined || body?.payment_type_enum !== undefined) {
    return 'perfectpay';
  }
  if (body?.tipoEvento !== undefined || (body?.chave_unica && body?.venda && body?.comprador)) {
    return 'monetizze';
  }
  if (body?.order?.hash && body?.item?.product_name !== undefined) {
    return 'ticto';
  }
  if (body?.event && /^(OrderPaid|OrderPixCreated|OrderBilletCreated|OrderAbandoned|OrderRefunded|OrderAuthorized|OrderPendingIntegration|UpsellOrder)/i.test(String(body.event))) {
    return 'appmax';
  }
  if (body?.transaction_token || (body?.checkout_tax !== undefined && body?.customer && body?.plans)) {
    return 'vega';
  }
  if (body?.order && (body?.event && /^(order\.|abandoned_cart)/i.test(String(body.event))) && (body?.order?.line_items || body?.order?.shop_id)) {
    return 'cartpanda';
  }
  if (body?.sale && body?.client && (body?.type === 'sale' || body?.type === 'lead' || body?.type === 'contract')) {
    return 'greenn';
  }
  if (body?.transaction?.code && body?.customer && (body?.offer || body?.product)) {
    return 'pepper';
  }
  if (body?.Data?.Buyer && body?.Event) {
    return 'lastlink';
  }
  if (body?.event && /^(PAYMENT_|CHECKOUT_|SUBSCRIPTION_)/i.test(String(body.event)) && (body?.payment || body?.checkout)) {
    return 'asaas';
  }
  if (body?.type && /^(order|charge)\.(paid|created|payment_failed|canceled|refunded|chargedback)/i.test(String(body.type)) && body?.data?.charges) {
    return 'pagarme';
  }
  if (body?.point_of_interaction || (body?.payer && body?.transaction_amount !== undefined) || (body?.topic === 'payment' && body?.action)) {
    return 'mercadopago';
  }
  if (body?.object === 'event' && typeof body?.type === 'string' && /^(checkout\.session|payment_intent|charge|invoice)\./.test(body.type)) {
    return 'stripe';
  }
  if (body?.resource && (body?.event?.startsWith?.('cart.') || body?.event?.startsWith?.('order.') || body?.event?.startsWith?.('transaction.'))) {
    return 'yampi';
  }
  if (body?.transaction_id && body?.commission !== undefined && body?.customer) {
    return 'payt';
  }
  if (body?.data?.pix?.qrcode || body?.data?.pix?.emv || body?.pix?.qrcode || body?.pix?.emv) {
    return 'podpay';
  }
  if (body?.source === 'noctra' || body?.projectId || body?.valor_simulado !== undefined) {
    return 'noctra';
  }
  return 'generic';
}

function isRefundOrChargeback(rawEvent = '', rawStatus = '') {
  const combined = `${rawEvent} ${rawStatus}`.toLowerCase();
  return /(refund|chargeback|reembols|estorn|disput|devolv|chargedback|reversed|mediat)/.test(combined);
}

function mapRawEventToOccasion(rawEvent = '', rawStatus = '') {
  const combined = `${rawEvent} ${rawStatus}`.toLowerCase();
  if (isRefundOrChargeback(rawEvent, rawStatus)) {
    return 'reembolso';
  }
  // Numeric status enums (PerfectPay: 2=approved, 1=pending, 6/7/9=canceled/refunded; Monetizze: 2=finalizada)
  const trimmedStatus = String(rawStatus || '').trim();
  if (trimmedStatus === '2' && /perfectpay|monetizze|approved|finaliz/.test(combined)) return 'pos_venda';
  if (/(approved|paid|complete|aprovad|pago|concluido|confirmad|received|settled|captured|authorized|finalizad|order_approved|sale_approved|orders\/paid|order\.paid|payment_received|payment_confirmed)/.test(combined)) {
    return 'pos_venda';
  }
  if (/(expired|refused|rejected|failed|cancel|falh|recusad|expirad|cancelad|vencid|overdue|denied|declined|voided|unpaid_expired)/.test(combined)) {
    return 'expirou';
  }
  if (/(pix|billet|boleto|waiting_payment|waiting|pending|processing|bank_slip|aguardando|pendente|gerado|created|em_aberto|open|in_process)/.test(combined)) {
    return 'pendente';
  }
  if (/(abandon|cart|checkout|simul|lead|capture|out_of_shopping|reminder|inici|form|submit|contact|signup|cadastro)/.test(combined)) {
    return 'simulou';
  }
  const canonical = canonicalOccasionKey(rawEvent || rawStatus);
  return canonical || 'geral';
}

function collectFlatVars(obj, prefix = '', out = {}, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 3) return out;
  for (const [k, v] of Object.entries(obj)) {
    const nk = normalizeKey(prefix ? `${prefix}_${k}` : k);
    if (!nk) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      const s = String(v).trim();
      if (s && s.length <= 300 && !out[nk]) out[nk] = s;
    } else if (v && typeof v === 'object' && !Array.isArray(v) && depth < 3) {
      collectFlatVars(v, k, out, depth + 1);
    }
  }
  return out;
}

function extractTrackingParams(payload, flatVars = {}) {
  const trk = {};
  const containers = [
    payload?.trackingParameters,
    payload?.tracking_parameters,
    payload?.tracking,
    payload?.utms,
    payload?.utm,
    payload?.metadata,
    payload?.data?.trackingParameters,
    payload?.data?.tracking,
    payload?.data?.metadata,
    payload?.order?.tracking,
    payload?.query,
    payload,
  ].filter((c) => c && typeof c === 'object');

  for (const key of TRACKING_KEYS) {
    const camel = key.replace(/_([a-z])/g, (_, ch) => ch.toUpperCase());
    for (const c of containers) {
      const val = c[key] ?? c[camel];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        trk[key] = String(val).trim();
        break;
      }
    }
    if (!trk[key] && flatVars[key]) trk[key] = flatVars[key];
  }
  return trk;
}

function looksLikeValidPhoneString(val) {
  const s = String(val || '').trim();
  if (!s || s.length > 32) return false;
  if (/[a-zA-Z@]{2,}/.test(s)) return false;
  const digits = s.replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15;
}

// Smart Deep JSON Auto-Extractor — guarantees ANY gateway, tracking, CRM, or form works even without a named parser
function smartDeepExtract(payload) {
  const found = {
    phone: '',
    name: '',
    firstName: '',
    lastName: '',
    email: '',
    product: '',
    orderRef: '',
    amountRaw: '',
    amountIsCents: false,
    currency: '',
    checkoutUrl: '',
    pixCode: '',
    paymentMethod: '',
    eventType: '',
    statusRaw: '',
    tracking: {},
  };
  const seen = new Set();

  function walk(node, pathParts = [], depth = 0) {
    if (!node || typeof node !== 'object' || depth > 5 || seen.has(node)) return;
    seen.add(node);

    if (Array.isArray(node)) {
      // Handle [{name/key/label, value}] form/CRM answer arrays (Typeform, Elementor, Leadlovers, RD Station)
      for (let i = 0; i < Math.min(node.length, 20); i++) {
        const item = node[i];
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const dynKey = item.name || item.key || item.field || item.label || item.id;
          const dynVal = item.value ?? item.answer ?? item.text ?? item.phone_number ?? item.email;
          if (typeof dynKey === 'string' && (typeof dynVal === 'string' || typeof dynVal === 'number')) {
            inspectLeaf(dynKey, dynVal, [...pathParts, dynKey]);
          }
          if (i === 0) walk(item, [...pathParts, '0'], depth + 1);
        }
      }
      return;
    }

    // Check if this object itself is a structured phone object { country_code/ddi, area_code/ddd, number }
    if (!found.phone) {
      const pathStr = pathParts.join('.').toLowerCase();
      if (/(phone|tel|cel|whats|mobile|fone)/.test(pathStr) || ('ddd' in node && 'number' in node) || ('area_code' in node && 'number' in node)) {
        const joined = combinePhoneParts(node);
        if (joined) found.phone = joined;
      }
    }

    for (const [k, v] of Object.entries(node)) {
      const nextPath = [...pathParts, k];
      if (v === null || v === undefined || v === '') continue;
      if (typeof v === 'object') {
        walk(v, nextPath, depth + 1);
      } else {
        inspectLeaf(k, v, nextPath);
      }
    }
  }

  function inspectLeaf(key, val, pathParts) {
    const k = String(key || '').toLowerCase();
    const fullPath = pathParts.join('.').toLowerCase();
    const str = String(val).trim();
    if (!str) return;

    // 1. EMV Pix copy-paste payload anywhere in JSON (always starts with 000201 and length >= 40)
    if (!found.pixCode && /^000201[0-9a-zA-Z]/.test(str) && str.length >= 40) {
      found.pixCode = str;
      return;
    }

    // 2. Phone
    if (!found.phone && /(phone|telefone|celular|whatsapp|wpp|zap|mobile|fone|numero_tel|contact_phone|cus_cel|client_cel|buyer_phone|cellphone)/.test(k)) {
      if (looksLikeValidPhoneString(str)) found.phone = str;
    } else if (!found.phone && /^(numero|number|tel|cel)$/.test(k) && /(customer|buyer|client|lead|payer|billing|comprador|contato|phone)/.test(fullPath)) {
      if (looksLikeValidPhoneString(str)) found.phone = str;
    }

    // 3. Email
    if (!found.email && /mail/.test(k) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) {
      found.email = str;
    }

    // 4. Customer Name (avoid product/store/shop/merchant/plan/offer names)
    const isProductOrStoreCtx = /(product|produto|offer|oferta|item|plan|plano|store|loja|shop|merchant|seller|vendor|affiliate|afiliado|producer|produtor|company|empresa|webhook|gateway)/.test(fullPath);
    if (!isProductOrStoreCtx) {
      if (!found.name && /(full_?name|nome_?completo|buyer_?name|customer_?name|client_?name|lead_?name|comprador_?nome|cus_name)/.test(k) && str.length <= 120) {
        found.name = str;
      } else if (!found.name && /^(name|nome)$/.test(k) && /(customer|buyer|client|lead|payer|billing|comprador|cliente|contato|person|user)/.test(fullPath) && str.length <= 120) {
        found.name = str;
      } else if (!found.name && /^(name|nome)$/.test(k) && pathParts.length === 1 && str.length <= 120) {
        found.name = str;
      }
      if (!found.firstName && /^(first_?name|firstname|primeiro_?nome)$/.test(k)) found.firstName = str;
      if (!found.lastName && /^(last_?name|lastname|sobrenome)$/.test(k)) found.lastName = str;
    }

    // 5. Product / Offer name
    if (!found.product && /(product_?name|offer_?name|plan_?name|item_?name|pro_?name)/.test(k) && str.length <= 180) {
      found.product = str;
    } else if (!found.product && /^(name|nome|title|titulo|description|descricao)$/.test(k) && /(product|produto|offer|oferta|item|plan|plano|bundle)/.test(fullPath) && str.length <= 180) {
      found.product = str;
    }

    // 6. Amount & Cents detection
    if (!found.amountRaw && /(price_?in_?cents|amount_?cents|total_?cents|charge_?amount|paid_?amount|amount_?total|amount_?received|totalpriceincents)/.test(k)) {
      if (!Number.isNaN(Number(str))) {
        found.amountRaw = str;
        found.amountIsCents = true;
      }
    } else if (!found.amountRaw && /^(amount|valor|valor_pedido|valor_simulado|total|total_price|sale_amount|price|value|trans_value|transaction_amount|order_amount|subtotal)$/.test(k) && !/(tax|fee|discount|shipping|frete|commission|comissao)/.test(fullPath)) {
      if (/^[\d.,\sR$€£]+$/.test(str) && /\d/.test(str)) {
        found.amountRaw = str;
        found.amountIsCents = false;
      }
    }

    // 7. Currency
    if (!found.currency && /^(currency|currency_code|currency_value|moeda)$/.test(k) && /^[A-Za-z]{3}$/.test(str)) {
      found.currency = str.toUpperCase();
    }

    // 8. Checkout / Payment / Billet URL
    if (!found.checkoutUrl && /^https?:\/\//i.test(str) && /(checkout|payment|billet|boleto|invoice|pix_url|ticket_url|cart|recover|resume|abandoned|pay_?link|link_pagamento|^link$|^url$)/.test(k)) {
      if (!/(avatar|logo|image|img|photo|icon|webhook|callback)/.test(fullPath)) {
        found.checkoutUrl = str;
      }
    }

    // 9. Pix / Boleto code by key name
    if (!found.pixCode && /(pix_?code|pix_?qr|qr_?code|emv|digitable_?line|boleto_?barcode|billet_?barcode|bar_?code|linha_digitavel)/.test(k) && str.length >= 20 && !/^https?:\/\//i.test(str)) {
      found.pixCode = str;
    }

    // 10. Payment method
    if (!found.paymentMethod && /(payment_?method|payment_?type|billing_?type|forma_?pagamento|metodo_?pagamento|^method$)/.test(k) && str.length <= 40) {
      found.paymentMethod = str;
    }

    // 11. Order Ref
    if (!found.orderRef && /(order_?ref|order_?id|orderid|sale_?id|transaction_?id|trans_?cod|trans_?key|checkout_?id|order_?number|referencia)/.test(k) && str.length <= 80) {
      found.orderRef = str;
    }

    // 12. Event / Status
    if (!found.eventType && /^(event|event_type|webhook_event_type|topic|action|tipo_?evento|tipoevento)$/.test(k) && str.length <= 80) {
      found.eventType = str;
    }
    if (!found.statusRaw && /^(order_status|payment_status|sale_status_detail|trans_status|financial_status|status_pagamento|status)$/.test(k) && str.length <= 60) {
      found.statusRaw = str;
    }

    // 13. Tracking / UTM parameters anywhere in nested payload
    const normalizedK = normalizeKey(k);
    if (TRACKING_KEYS.includes(normalizedK) && !found.tracking[normalizedK] && str.length <= 200) {
      found.tracking[normalizedK] = str;
    }
  }

  walk(payload, [], 0);
  if (!found.name && (found.firstName || found.lastName)) {
    found.name = `${found.firstName} ${found.lastName}`.trim();
  }
  return found;
}

export function parseUniversalWebhook({ body, headers = {}, querySource = '', normalizePhoneFn, prefix = '55', fieldMap = null }) {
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
  let detectedCurrency = '';

  // Custom per-workspace dot-path mapping (highest priority when user configured explicit paths)
  if (fieldMap && typeof fieldMap === 'object') {
    if (fieldMap.phonePath) rawPhone = firstNonEmpty(payload, [fieldMap.phonePath]);
    if (fieldMap.namePath) name = firstNonEmpty(payload, [fieldMap.namePath]);
    if (fieldMap.emailPath) email = firstNonEmpty(payload, [fieldMap.emailPath]);
    if (fieldMap.eventPath) eventType = firstNonEmpty(payload, [fieldMap.eventPath]);
    if (fieldMap.productPath) product = firstNonEmpty(payload, [fieldMap.productPath]);
    if (fieldMap.linkPath) checkoutUrl = firstNonEmpty(payload, [fieldMap.linkPath]);
    if (fieldMap.pixPath) pixCode = firstNonEmpty(payload, [fieldMap.pixPath]);
    if (fieldMap.amountPath) {
      const mVal = getPath(payload, fieldMap.amountPath);
      if (mVal !== undefined && mVal !== null && mVal !== '') {
        amount = formatMoney(mVal, 'BRL', Boolean(fieldMap.amountInCents));
      }
    }
  }

  if (source === 'kiwify') {
    eventType = eventType || firstNonEmpty(payload, ['webhook_event_type', 'event', 'order_status']);
    statusRaw = firstNonEmpty(payload, ['order_status', 'status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['Customer.mobile', 'Customer.phone', 'customer.mobile', 'customer.phone', 'mobile', 'phone']);
    name = name || firstNonEmpty(payload, ['Customer.full_name', 'Customer.name', 'customer.full_name', 'customer.name', 'name']);
    email = email || firstNonEmpty(payload, ['Customer.email', 'customer.email', 'email']);
    product = product || firstNonEmpty(payload, ['Product.product_name', 'Product.name', 'product_name']);
    orderRef = firstNonEmpty(payload, ['order_ref', 'order_id']);
    const chargeCents = getPath(payload, 'Commissions.charge_amount');
    const orderAmt = getPath(payload, 'order_amount');
    if (!amount) {
      if (chargeCents !== undefined && chargeCents !== null && chargeCents !== '') {
        amount = formatMoney(chargeCents, payload.Commissions?.currency || 'BRL', true);
      } else if (orderAmt !== undefined && orderAmt !== null && orderAmt !== '') {
        const numOrd = Number(String(orderAmt).replace(',', '.'));
        const hasDecimals = /[.,]\d{1,2}$/.test(String(orderAmt).trim());
        amount = formatMoney(orderAmt, payload.Commissions?.currency || 'BRL', !hasDecimals && Number.isInteger(numOrd) && numOrd >= 1000);
      } else {
        amount = firstNonEmpty(payload, ['amount', 'valor']);
      }
    }
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['checkout_link', 'checkout_url', 'billet_url', 'pix_url']);
    pixCode = pixCode || firstNonEmpty(payload, ['pix_code', 'boleto_barcode']);
    paymentMethod = firstNonEmpty(payload, ['payment_method']);
  } else if (source === 'hotmart') {
    eventType = eventType || firstNonEmpty(payload, ['event']);
    statusRaw = firstNonEmpty(payload, ['data.purchase.status', 'status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['data.buyer.checkout_phone', 'data.buyer.phone', 'buyer.phone', 'phone']);
    name = name || firstNonEmpty(payload, ['data.buyer.name', 'buyer.name', 'name']);
    email = email || firstNonEmpty(payload, ['data.buyer.email', 'buyer.email', 'email']);
    product = product || firstNonEmpty(payload, ['data.product.name', 'product.name']);
    orderRef = firstNonEmpty(payload, ['data.purchase.transaction', 'transaction']);
    const pVal = getPath(payload, 'data.purchase.price.value') ?? getPath(payload, 'data.purchase.full_price.value');
    const pCur = firstNonEmpty(payload, ['data.purchase.price.currency_value', 'data.purchase.price.currency_code']) || 'BRL';
    detectedCurrency = pCur;
    if (!amount && pVal !== undefined) amount = formatMoney(pVal, pCur, false);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['data.purchase.payment.billet_url', 'data.purchase.checkout_url', 'checkout_url']);
    pixCode = pixCode || firstNonEmpty(payload, ['data.purchase.payment.pix_code', 'data.purchase.payment.billet_barcode']);
    paymentMethod = firstNonEmpty(payload, ['data.purchase.payment.type']);
  } else if (source === 'kirvano') {
    eventType = eventType || firstNonEmpty(payload, ['event', 'type']);
    statusRaw = firstNonEmpty(payload, ['status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['customer.phone_number', 'customer.phone', 'phone']);
    name = name || firstNonEmpty(payload, ['customer.name', 'name']);
    email = email || firstNonEmpty(payload, ['customer.email', 'email']);
    product = product || firstNonEmpty(payload, ['products.0.name', 'product.name', 'product_name']);
    orderRef = firstNonEmpty(payload, ['sale_id', 'checkout_id']);
    if (!amount) amount = formatMoney(firstNonEmpty(payload, ['total_price', 'amount', 'price']), 'BRL', false);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['checkout_url', 'payment.link']);
    pixCode = pixCode || firstNonEmpty(payload, ['payment.qrcode', 'payment.digitable_line']);
    paymentMethod = firstNonEmpty(payload, ['payment_method']);
  } else if (source === 'cakto') {
    eventType = eventType || firstNonEmpty(payload, ['event', 'data.status', 'status']);
    statusRaw = firstNonEmpty(payload, ['data.status', 'status', 'event']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['data.customer.phone', 'data.customer.mobile', 'customer.phone', 'data.phone', 'phone']);
    name = name || firstNonEmpty(payload, ['data.customer.name', 'customer.name', 'data.name', 'name']);
    email = email || firstNonEmpty(payload, ['data.customer.email', 'customer.email', 'data.email', 'email']);
    product = product || firstNonEmpty(payload, ['data.product.name', 'data.offer.name', 'product.name', 'offer.name']);
    orderRef = firstNonEmpty(payload, ['data.refId', 'data.id', 'id', 'order_id']);
    const rawCaktoAmt = getPath(payload, 'data.amount') ?? getPath(payload, 'data.baseAmount') ?? getPath(payload, 'amount') ?? getPath(payload, 'data.valor') ?? getPath(payload, 'valor');
    if (!amount && rawCaktoAmt !== undefined && rawCaktoAmt !== null && rawCaktoAmt !== '') {
      amount = formatMoney(rawCaktoAmt, firstNonEmpty(payload, ['data.currency', 'currency']) || 'BRL', false);
    }
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['data.checkoutUrl', 'data.checkout_url', 'data.pix.url', 'data.boleto.boletoUrl', 'checkout_url']);
    pixCode = pixCode || firstNonEmpty(payload, ['data.pix.qrCode', 'data.pix.qrcode', 'data.pix_code', 'data.boleto.barcode']);
    paymentMethod = firstNonEmpty(payload, ['data.paymentMethod', 'data.payment_method', 'payment_method']);
  } else if (source === 'utmify') {
    eventType = eventType || firstNonEmpty(payload, ['event', 'status']);
    statusRaw = firstNonEmpty(payload, ['status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['customer.phone', 'customer.mobile', 'phone']);
    name = name || firstNonEmpty(payload, ['customer.name', 'name']);
    email = email || firstNonEmpty(payload, ['customer.email', 'email']);
    product = product || firstNonEmpty(payload, ['products.0.name', 'products.0.planName', 'product.name']);
    orderRef = firstNonEmpty(payload, ['orderId', 'id']);
    const cents = getPath(payload, 'commission.totalPriceInCents') ?? getPath(payload, 'products.0.priceInCents');
    const utmCur = firstNonEmpty(payload, ['commission.currency', 'currency']) || 'BRL';
    detectedCurrency = utmCur;
    if (!amount && cents !== undefined && cents !== null && cents !== '') {
      amount = formatMoney(cents, utmCur, true);
    }
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['checkoutUrl', 'checkout_url', 'url']);
    pixCode = pixCode || firstNonEmpty(payload, ['pixCode', 'pix_code']);
    paymentMethod = firstNonEmpty(payload, ['paymentMethod', 'payment_method']);
  } else if (source === 'cartpanda') {
    const ord = payload?.order || payload?.data || payload;
    eventType = eventType || firstNonEmpty(payload, ['event', 'topic']) || firstNonEmpty(ord, ['financial_status', 'status']);
    statusRaw = firstNonEmpty(ord, ['financial_status', 'status']);
    rawPhone = rawPhone || firstNonEmpty(ord, ['phone', 'customer.phone', 'billing_address.phone', 'shipping_address.phone']);
    const fn = firstNonEmpty(ord, ['customer.first_name', 'billing_address.first_name']);
    const ln = firstNonEmpty(ord, ['customer.last_name', 'billing_address.last_name']);
    name = name || firstNonEmpty(ord, ['customer.name', 'customer.full_name']) || `${fn} ${ln}`.trim();
    email = email || firstNonEmpty(ord, ['email', 'customer.email']);
    product = product || firstNonEmpty(ord, ['line_items.0.title', 'line_items.0.name', 'product.name']);
    orderRef = firstNonEmpty(ord, ['order_number', 'number', 'id', 'token']);
    const cur = firstNonEmpty(ord, ['currency']) || 'BRL';
    detectedCurrency = cur;
    if (!amount) amount = formatMoney(firstNonEmpty(ord, ['total_price', 'subtotal_price', 'amount']), cur, false);
    checkoutUrl = checkoutUrl || firstNonEmpty(ord, ['abandoned_checkout_url', 'checkout_url', 'payment_url', 'order_status_url']);
    pixCode = pixCode || firstNonEmpty(ord, ['pix_code', 'payment.pix_code', 'payment.qrcode']);
    paymentMethod = firstNonEmpty(ord, ['payment_type', 'payment_method', 'gateway']);
  } else if (source === 'perfectpay') {
    eventType = eventType || firstNonEmpty(payload, ['sale_status_detail', 'sale_status_enum', 'event']);
    statusRaw = firstNonEmpty(payload, ['sale_status_detail', 'sale_status_enum']);
    const area = firstNonEmpty(payload, ['customer.phone_area_code']);
    const pnum = firstNonEmpty(payload, ['customer.phone_number', 'customer.phone']);
    rawPhone = rawPhone || (area && pnum ? `${area}${pnum}` : pnum);
    name = name || firstNonEmpty(payload, ['customer.full_name', 'customer.name']);
    email = email || firstNonEmpty(payload, ['customer.email']);
    product = product || firstNonEmpty(payload, ['product.name', 'plan.name']);
    orderRef = firstNonEmpty(payload, ['code', 'sale_id', 'id']);
    if (!amount) amount = formatMoney(firstNonEmpty(payload, ['sale_amount', 'amount']), 'BRL', false);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['billet_url', 'checkout_url', 'payment_url']);
    pixCode = pixCode || firstNonEmpty(payload, ['pix_code', 'billet_number']);
    paymentMethod = firstNonEmpty(payload, ['payment_method', 'payment_type_enum']);
  } else if (source === 'vega') {
    eventType = eventType || firstNonEmpty(payload, ['status', 'event']);
    statusRaw = firstNonEmpty(payload, ['status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['customer.phone', 'customer.mobile', 'phone']);
    name = name || firstNonEmpty(payload, ['customer.name', 'name']);
    email = email || firstNonEmpty(payload, ['customer.email', 'email']);
    product = product || firstNonEmpty(payload, ['plans.0.name', 'products.0.name', 'product.name']);
    orderRef = firstNonEmpty(payload, ['transaction_token', 'order_id', 'id']);
    const vegaVal = getPath(payload, 'total_price') ?? getPath(payload, 'amount');
    if (!amount && vegaVal !== undefined && vegaVal !== '') {
      const isCents = Number.isInteger(Number(vegaVal)) && !/[.,]/.test(String(vegaVal)) && Number(vegaVal) >= 1000;
      amount = formatMoney(vegaVal, 'BRL', isCents);
    }
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['checkout_url', 'billet_url', 'payment_url']);
    pixCode = pixCode || firstNonEmpty(payload, ['pix_code', 'pix.qrcode', 'billet_barcode']);
    paymentMethod = firstNonEmpty(payload, ['method', 'payment_method']);
  } else if (source === 'appmax') {
    const d = payload?.data || payload;
    eventType = eventType || firstNonEmpty(payload, ['event']) || firstNonEmpty(d, ['status']);
    statusRaw = firstNonEmpty(d, ['status']);
    rawPhone = rawPhone || firstNonEmpty(d, ['customer.telephone', 'customer.phone', 'telephone', 'phone']);
    const fn = firstNonEmpty(d, ['customer.firstname', 'customer.first_name']);
    const ln = firstNonEmpty(d, ['customer.lastname', 'customer.last_name']);
    name = name || firstNonEmpty(d, ['customer.fullname', 'customer.name']) || `${fn} ${ln}`.trim();
    email = email || firstNonEmpty(d, ['customer.email', 'email']);
    product = product || firstNonEmpty(d, ['bundles.0.products.0.name', 'products.0.name', 'product.name']);
    orderRef = firstNonEmpty(d, ['id', 'order_id']);
    if (!amount) amount = formatMoney(firstNonEmpty(d, ['total', 'full_payment_amount', 'amount']), 'BRL', false);
    checkoutUrl = checkoutUrl || firstNonEmpty(d, ['billet_url', 'checkout_url', 'upsell_url']);
    pixCode = pixCode || firstNonEmpty(d, ['pix_emv', 'pix_qrcode', 'digitable_line']);
    paymentMethod = firstNonEmpty(d, ['payment_type', 'payment_method']);
  } else if (source === 'ticto') {
    eventType = eventType || firstNonEmpty(payload, ['status', 'event']);
    statusRaw = firstNonEmpty(payload, ['status']);
    rawPhone = rawPhone || combinePhoneParts(payload, 'customer.phone') || firstNonEmpty(payload, ['customer.phone', 'phone']);
    name = name || firstNonEmpty(payload, ['customer.name', 'name']);
    email = email || firstNonEmpty(payload, ['customer.email', 'email']);
    product = product || firstNonEmpty(payload, ['item.product_name', 'item.offer_name', 'product.name']);
    orderRef = firstNonEmpty(payload, ['order.hash', 'order.id', 'hash']);
    const tVal = getPath(payload, 'order.paid_amount') ?? getPath(payload, 'item.amount');
    if (!amount && tVal !== undefined && tVal !== '') amount = formatMoney(tVal, 'BRL', true);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['url', 'checkout_url', 'payment.boleto_url']);
    pixCode = pixCode || firstNonEmpty(payload, ['payment.pix_qr_code', 'pix_qr_code', 'payment.boleto_barcode']);
    paymentMethod = firstNonEmpty(payload, ['payment_method']);
  } else if (source === 'greenn') {
    eventType = eventType || firstNonEmpty(payload, ['event', 'sale.status', 'status']);
    statusRaw = firstNonEmpty(payload, ['sale.status', 'status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['client.cellphone', 'client.phone', 'lead.cellphone', 'lead.phone', 'phone']);
    name = name || firstNonEmpty(payload, ['client.name', 'lead.name', 'name']);
    email = email || firstNonEmpty(payload, ['client.email', 'lead.email', 'email']);
    product = product || firstNonEmpty(payload, ['product.name', 'offer.name']);
    orderRef = firstNonEmpty(payload, ['sale.id', 'contract.id', 'id']);
    if (!amount) amount = formatMoney(firstNonEmpty(payload, ['sale.amount', 'sale.total', 'amount']), 'BRL', false);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['sale.boleto_url', 'sale.checkout_url', 'checkout_url']);
    pixCode = pixCode || firstNonEmpty(payload, ['sale.pix_code', 'sale.qrcode', 'pix_code']);
    paymentMethod = firstNonEmpty(payload, ['sale.method', 'payment_method']);
  } else if (source === 'pepper') {
    eventType = eventType || firstNonEmpty(payload, ['event', 'transaction.status', 'status']);
    statusRaw = firstNonEmpty(payload, ['transaction.status', 'status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['customer.phone', 'customer.cellphone', 'phone']);
    name = name || firstNonEmpty(payload, ['customer.name', 'name']);
    email = email || firstNonEmpty(payload, ['customer.email', 'email']);
    product = product || firstNonEmpty(payload, ['offer.title', 'product.title', 'product.name']);
    orderRef = firstNonEmpty(payload, ['transaction.code', 'transaction.id', 'id']);
    if (!amount) amount = formatMoney(firstNonEmpty(payload, ['transaction.amount', 'amount']), 'BRL', false);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['transaction.checkout_url', 'transaction.url', 'checkout_url']);
    pixCode = pixCode || firstNonEmpty(payload, ['transaction.pix_code', 'transaction.billet_barcode', 'pix_code']);
    paymentMethod = firstNonEmpty(payload, ['transaction.method', 'payment_method']);
  } else if (source === 'monetizze') {
    eventType = eventType || firstNonEmpty(payload, ['tipoEvento.descricao', 'tipoEvento', 'venda.status']);
    statusRaw = firstNonEmpty(payload, ['venda.status', 'status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['comprador.telefone', 'comprador.celular', 'telefone', 'phone']);
    name = name || firstNonEmpty(payload, ['comprador.nome', 'nome']);
    email = email || firstNonEmpty(payload, ['comprador.email', 'email']);
    product = product || firstNonEmpty(payload, ['produto.nome', 'plano.nome']);
    orderRef = firstNonEmpty(payload, ['venda.codigo', 'codigo']);
    if (!amount) amount = formatMoney(firstNonEmpty(payload, ['venda.valor', 'valor']), 'BRL', false);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['venda.linkBoleto', 'venda.url_recuperacao', 'checkout_url']);
    pixCode = pixCode || firstNonEmpty(payload, ['venda.pix_codigo', 'venda.linha_digitavel']);
    paymentMethod = firstNonEmpty(payload, ['venda.formaPagamento', 'formaPagamento']);
  } else if (source === 'payt') {
    eventType = eventType || firstNonEmpty(payload, ['status', 'event']);
    statusRaw = firstNonEmpty(payload, ['status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['customer.phone', 'customer.mobile', 'phone']);
    name = name || firstNonEmpty(payload, ['customer.name', 'name']);
    email = email || firstNonEmpty(payload, ['customer.email', 'email']);
    product = product || firstNonEmpty(payload, ['product.name', 'offer.name']);
    orderRef = firstNonEmpty(payload, ['transaction_id', 'order_id', 'id']);
    const paytVal = getPath(payload, 'transaction.total_price') ?? getPath(payload, 'price') ?? getPath(payload, 'amount');
    if (!amount && paytVal !== undefined && paytVal !== '') {
      amount = formatMoney(paytVal, 'BRL', Number.isInteger(Number(paytVal)) && Number(paytVal) >= 1000 && !/[.,]/.test(String(paytVal)));
    }
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['link', 'checkout_url', 'billet_url']);
    pixCode = pixCode || firstNonEmpty(payload, ['pix_code', 'pix.code']);
    paymentMethod = firstNonEmpty(payload, ['payment_method', 'transaction.payment_method']);
  } else if (source === 'lastlink') {
    const d = payload?.Data || payload?.data || payload;
    eventType = eventType || firstNonEmpty(payload, ['Event', 'event']);
    statusRaw = firstNonEmpty(d, ['Purchase.Status', 'Status', 'status']);
    rawPhone = rawPhone || firstNonEmpty(d, ['Buyer.PhoneNumber', 'Buyer.Phone', 'buyer.phone']);
    name = name || firstNonEmpty(d, ['Buyer.Name', 'buyer.name']);
    email = email || firstNonEmpty(d, ['Buyer.Email', 'buyer.email']);
    product = product || firstNonEmpty(d, ['Offer.Name', 'Product.Name', 'Products.0.Name']);
    orderRef = firstNonEmpty(d, ['Purchase.Id', 'Id', 'id']);
    if (!amount) amount = formatMoney(firstNonEmpty(d, ['Purchase.Price.Value', 'Purchase.Price', 'Price']), 'BRL', false);
    checkoutUrl = checkoutUrl || firstNonEmpty(d, ['Purchase.Payment.BoletoUrl', 'Offer.Url', 'CheckoutUrl']);
    pixCode = pixCode || firstNonEmpty(d, ['Purchase.Payment.PixCode', 'Purchase.PixCode']);
    paymentMethod = firstNonEmpty(d, ['Purchase.PaymentMethod', 'PaymentMethod']);
  } else if (source === 'eduzz') {
    eventType = eventType || firstNonEmpty(payload, ['event', 'trans_status']);
    statusRaw = firstNonEmpty(payload, ['trans_status', 'data.status', 'status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['cus_cel', 'cus_tel', 'data.buyer.phone', 'data.buyer.cellphone', 'phone']);
    name = name || firstNonEmpty(payload, ['cus_name', 'data.buyer.name', 'name']);
    email = email || firstNonEmpty(payload, ['cus_email', 'data.buyer.email', 'email']);
    product = product || firstNonEmpty(payload, ['product_name', 'pro_name', 'data.items.0.name']);
    orderRef = firstNonEmpty(payload, ['trans_cod', 'edz_fat_cod', 'data.id']);
    const edzVal = getPath(payload, 'trans_value') ?? getPath(payload, 'data.price.value');
    if (!amount && edzVal !== undefined) amount = formatMoney(edzVal, 'BRL', false);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['billet_url', 'checkout_url', 'data.checkoutUrl']);
    pixCode = pixCode || firstNonEmpty(payload, ['pix_code', 'billet_barcode']);
    paymentMethod = firstNonEmpty(payload, ['trans_paymentmethod', 'data.paymentMethod']);
  } else if (source === 'braip') {
    eventType = eventType || firstNonEmpty(payload, ['type', 'trans_status']);
    statusRaw = firstNonEmpty(payload, ['trans_status', 'status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['client_cel', 'client_phone', 'phone']);
    name = name || firstNonEmpty(payload, ['client_name', 'name']);
    email = email || firstNonEmpty(payload, ['client_email', 'email']);
    product = product || firstNonEmpty(payload, ['product_name', 'plan_name']);
    orderRef = firstNonEmpty(payload, ['trans_key', 'order_id']);
    const braipVal = getPath(payload, 'trans_value');
    if (!amount && braipVal !== undefined) amount = formatMoney(braipVal, 'BRL', Number(braipVal) >= 1000 && Number.isInteger(Number(braipVal)));
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['trans_payment_url', 'trans_boleto_url', 'checkout_url']);
    pixCode = pixCode || firstNonEmpty(payload, ['trans_pix_code', 'trans_payment_line']);
    paymentMethod = firstNonEmpty(payload, ['trans_payment', 'payment_method']);
  } else if (source === 'asaas') {
    const pay = payload?.payment || payload?.checkout || payload;
    const cust = payload?.customer || pay?.customer || {};
    eventType = eventType || firstNonEmpty(payload, ['event']);
    statusRaw = firstNonEmpty(pay, ['status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['customer.mobilePhone', 'customer.phone', 'payment.mobilePhone', 'phone']) || firstNonEmpty(cust, ['mobilePhone', 'phone']);
    name = name || firstNonEmpty(payload, ['customer.name', 'name']) || firstNonEmpty(cust, ['name']);
    email = email || firstNonEmpty(payload, ['customer.email', 'email']) || firstNonEmpty(cust, ['email']);
    product = product || firstNonEmpty(pay, ['description', 'externalReference']);
    orderRef = firstNonEmpty(pay, ['id', 'externalReference']);
    if (!amount) amount = formatMoney(firstNonEmpty(pay, ['value', 'netValue']), 'BRL', false);
    checkoutUrl = checkoutUrl || firstNonEmpty(pay, ['invoiceUrl', 'bankSlipUrl', 'transactionReceiptUrl']);
    pixCode = pixCode || firstNonEmpty(pay, ['pixQrCode', 'pixCopiaECola', 'nossoNumero']);
    paymentMethod = firstNonEmpty(pay, ['billingType', 'paymentMethod']);
  } else if (source === 'pagarme') {
    const d = payload?.data || payload;
    eventType = eventType || firstNonEmpty(payload, ['type', 'event']);
    statusRaw = firstNonEmpty(d, ['status', 'charges.0.status']);
    rawPhone = rawPhone
      || combinePhoneParts(d, 'customer.phones.mobile_phone')
      || combinePhoneParts(d, 'customer.phones.home_phone')
      || firstNonEmpty(d, ['customer.phone', 'phone']);
    name = name || firstNonEmpty(d, ['customer.name', 'name']);
    email = email || firstNonEmpty(d, ['customer.email', 'email']);
    product = product || firstNonEmpty(d, ['items.0.description', 'items.0.name', 'description']);
    orderRef = firstNonEmpty(d, ['id', 'code']);
    const pmCents = getPath(d, 'amount') ?? getPath(d, 'charges.0.amount');
    if (!amount && pmCents !== undefined && pmCents !== '') amount = formatMoney(pmCents, firstNonEmpty(d, ['currency']) || 'BRL', true);
    checkoutUrl = checkoutUrl || firstNonEmpty(d, ['charges.0.last_transaction.url', 'charges.0.last_transaction.pdf', 'checkouts.0.payment_url']);
    pixCode = pixCode || firstNonEmpty(d, ['charges.0.last_transaction.qr_code', 'charges.0.last_transaction.line']);
    paymentMethod = firstNonEmpty(d, ['charges.0.payment_method', 'payment_method']);
  } else if (source === 'mercadopago') {
    eventType = eventType || firstNonEmpty(payload, ['action', 'type', 'topic', 'status']);
    statusRaw = firstNonEmpty(payload, ['status', 'status_detail']);
    rawPhone = rawPhone || combinePhoneParts(payload, 'payer.phone') || firstNonEmpty(payload, ['payer.phone', 'metadata.phone', 'metadata.telefone', 'phone']);
    const fn = firstNonEmpty(payload, ['payer.first_name']);
    const ln = firstNonEmpty(payload, ['payer.last_name']);
    name = name || firstNonEmpty(payload, ['metadata.name', 'metadata.nome', 'payer.name']) || `${fn} ${ln}`.trim();
    email = email || firstNonEmpty(payload, ['payer.email', 'email']);
    product = product || firstNonEmpty(payload, ['description', 'additional_info.items.0.title', 'metadata.product']);
    orderRef = firstNonEmpty(payload, ['external_reference', 'id', 'data.id']);
    const mpCur = firstNonEmpty(payload, ['currency_id', 'currency']) || 'BRL';
    detectedCurrency = mpCur;
    if (!amount) amount = formatMoney(firstNonEmpty(payload, ['transaction_amount', 'amount']), mpCur, false);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['point_of_interaction.transaction_data.ticket_url', 'transaction_details.external_resource_url']);
    pixCode = pixCode || firstNonEmpty(payload, ['point_of_interaction.transaction_data.qr_code']);
    paymentMethod = firstNonEmpty(payload, ['payment_method_id', 'payment_type_id']);
  } else if (source === 'woocommerce') {
    eventType = eventType || h['x-wc-webhook-topic'] || firstNonEmpty(payload, ['status', 'event']);
    statusRaw = firstNonEmpty(payload, ['status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['billing.phone', 'shipping.phone', 'phone']);
    const fn = firstNonEmpty(payload, ['billing.first_name', 'shipping.first_name']);
    const ln = firstNonEmpty(payload, ['billing.last_name', 'shipping.last_name']);
    name = name || `${fn} ${ln}`.trim() || firstNonEmpty(payload, ['customer.name']);
    email = email || firstNonEmpty(payload, ['billing.email', 'email']);
    product = product || firstNonEmpty(payload, ['line_items.0.name']);
    orderRef = firstNonEmpty(payload, ['number', 'order_key', 'id']);
    const cur = firstNonEmpty(payload, ['currency']) || 'BRL';
    detectedCurrency = cur;
    if (!amount) amount = formatMoney(firstNonEmpty(payload, ['total']), cur, false);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['payment_url', 'checkout_url']);
    paymentMethod = firstNonEmpty(payload, ['payment_method_title', 'payment_method']);
  } else if (source === 'nuvemshop') {
    eventType = eventType || firstNonEmpty(payload, ['event', 'payment_status', 'status']);
    statusRaw = firstNonEmpty(payload, ['payment_status', 'status']);
    rawPhone = rawPhone || firstNonEmpty(payload, ['contact_phone', 'customer.phone', 'billing_phone', 'shipping_address.phone', 'phone']);
    name = name || firstNonEmpty(payload, ['contact_name', 'customer.name', 'billing_name']);
    email = email || firstNonEmpty(payload, ['contact_email', 'customer.email']);
    product = product || firstNonEmpty(payload, ['products.0.name']);
    orderRef = firstNonEmpty(payload, ['number', 'id']);
    const cur = firstNonEmpty(payload, ['currency']) || 'BRL';
    detectedCurrency = cur;
    if (!amount) amount = formatMoney(firstNonEmpty(payload, ['total', 'subtotal']), cur, false);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['abandoned_checkout_url', 'checkout_url', 'landing_url']);
    paymentMethod = firstNonEmpty(payload, ['gateway_name', 'gateway']);
  } else if (source === 'stripe') {
    const obj = payload?.data?.object || payload;
    eventType = eventType || firstNonEmpty(payload, ['type', 'event']);
    statusRaw = firstNonEmpty(obj, ['payment_status', 'status']);
    rawPhone = rawPhone || firstNonEmpty(obj, ['customer_details.phone', 'metadata.phone', 'metadata.telefone', 'phone']);
    name = name || firstNonEmpty(obj, ['customer_details.name', 'metadata.name', 'metadata.nome', 'name']);
    email = email || firstNonEmpty(obj, ['customer_details.email', 'customer_email', 'receipt_email']);
    product = product || firstNonEmpty(obj, ['metadata.product', 'metadata.planName', 'description']);
    orderRef = firstNonEmpty(obj, ['id', 'payment_intent']);
    const stripeCents = obj?.amount_total ?? obj?.amount_received ?? obj?.amount;
    const stripeCur = String(obj?.currency || 'BRL').toUpperCase();
    detectedCurrency = stripeCur;
    if (!amount && stripeCents !== undefined) amount = formatMoney(stripeCents, stripeCur, true);
    checkoutUrl = checkoutUrl || firstNonEmpty(obj, ['url', 'hosted_invoice_url', 'receipt_url']);
    paymentMethod = firstNonEmpty(obj, ['payment_method_types.0', 'payment_method']);
  } else if (source === 'shopify') {
    eventType = eventType || h['x-shopify-topic'] || firstNonEmpty(payload, ['event', 'topic', 'financial_status']);
    statusRaw = firstNonEmpty(payload, ['financial_status', 'status']);
    rawPhone = rawPhone || firstNonEmpty(payload, [
      'phone', 'customer.phone', 'billing_address.phone', 'shipping_address.phone', 'customer.default_address.phone',
    ]);
    const fn = firstNonEmpty(payload, ['customer.first_name', 'billing_address.first_name']);
    const ln = firstNonEmpty(payload, ['customer.last_name', 'billing_address.last_name']);
    name = name || firstNonEmpty(payload, ['customer.name', 'billing_address.name']) || `${fn} ${ln}`.trim();
    email = email || firstNonEmpty(payload, ['email', 'contact_email', 'customer.email']);
    product = product || firstNonEmpty(payload, ['line_items.0.title', 'line_items.0.name']);
    orderRef = firstNonEmpty(payload, ['name', 'order_number', 'token', 'id']);
    const cur = firstNonEmpty(payload, ['currency', 'presentment_currency']) || 'BRL';
    detectedCurrency = cur;
    if (!amount) amount = formatMoney(firstNonEmpty(payload, ['total_price', 'subtotal_price']), cur, false);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['abandoned_checkout_url', 'order_status_url', 'checkout_url']);
    paymentMethod = firstNonEmpty(payload, ['payment_gateway_names.0', 'gateway']);
  } else if (source === 'yampi') {
    eventType = eventType || firstNonEmpty(payload, ['event']);
    statusRaw = firstNonEmpty(payload, ['resource.status.data.alias', 'resource.status', 'status']);
    rawPhone = rawPhone || firstNonEmpty(payload, [
      'resource.customer.data.phone.full_number',
      'resource.customer.data.phone',
      'resource.phone',
      'phone',
    ]);
    name = name || firstNonEmpty(payload, ['resource.customer.data.name', 'resource.customer.name', 'name']);
    email = email || firstNonEmpty(payload, ['resource.customer.data.email', 'resource.customer.email', 'email']);
    product = product || firstNonEmpty(payload, ['resource.items.data.0.sku.data.title', 'resource.items.data.0.name']);
    orderRef = firstNonEmpty(payload, ['resource.number', 'resource.id']);
    if (!amount) amount = formatMoney(firstNonEmpty(payload, ['resource.value_total', 'resource.total']), 'BRL', false);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['resource.simulate_url', 'resource.checkout_url', 'resource.payment_url']);
    paymentMethod = firstNonEmpty(payload, ['resource.transactions.data.0.payment.data.alias', 'payment_method']);
  } else if (source === 'podpay') {
    const d = payload?.data || payload;
    eventType = eventType || firstNonEmpty(payload, ['event', 'type']) || firstNonEmpty(d, ['status']);
    statusRaw = firstNonEmpty(d, ['status']);
    rawPhone = rawPhone || firstNonEmpty(d, ['customer.phone', 'customer.mobile', 'payer.phone', 'phone']);
    name = name || firstNonEmpty(d, ['customer.name', 'payer.name', 'name']);
    email = email || firstNonEmpty(d, ['customer.email', 'payer.email', 'email']);
    product = product || firstNonEmpty(d, ['items.0.title', 'items.0.name', 'product.name', 'description']);
    orderRef = firstNonEmpty(d, ['id', 'externalRef', 'reference']);
    const rawAmt = getPath(d, 'amount') ?? getPath(d, 'paidAmount');
    if (!amount && rawAmt !== undefined && rawAmt !== '') {
      const isCents = Number.isInteger(Number(rawAmt)) && !/[.,]/.test(String(rawAmt)) && Number(rawAmt) >= 100;
      amount = formatMoney(rawAmt, 'BRL', isCents);
    }
    checkoutUrl = checkoutUrl || firstNonEmpty(d, ['secureUrl', 'checkoutUrl', 'checkout_url', 'pix.url']);
    pixCode = pixCode || firstNonEmpty(d, ['pix.qrcode', 'pix.emv', 'pix.qrCode', 'pix_code']);
    paymentMethod = firstNonEmpty(d, ['paymentMethod', 'payment_method']) || 'pix';
  } else {
    // Noctra & Generic / n8n / Make / Zapier / Custom API / Any Tracking
    eventType = eventType || firstNonEmpty(payload, ['event', 'event_type', 'tipo', 'stage', 'onde_parou']);
    statusRaw = firstNonEmpty(payload, ['status_pagamento', 'payment_status', 'status']);
    occasionOverride = firstNonEmpty(payload, ['ocasiao', 'occasion']);
    rawPhone = rawPhone || firstNonEmpty(payload, [
      'phone', 'telefone', 'numero', 'whatsapp', 'celular', 'mobile', 'fone', 'wpp',
      'customer.phone', 'customer.mobile', 'customer.whatsapp', 'customer.cellphone',
      'cliente.telefone', 'cliente.numero', 'cliente.phone', 'cliente.celular',
      'buyer.phone', 'buyer.mobile',
      'lead.phone', 'lead.telefone', 'lead.whatsapp',
      'data.phone', 'data.telefone', 'data.customer.phone', 'data.lead.phone',
    ]);
    name = name || firstNonEmpty(payload, [
      'name', 'nome', 'full_name', 'cliente', 'customer.name', 'customer.full_name',
      'cliente.nome', 'buyer.name', 'lead.name', 'lead.nome', 'data.name', 'data.nome', 'data.customer.name',
    ]);
    email = email || firstNonEmpty(payload, ['email', 'customer.email', 'cliente.email', 'buyer.email', 'lead.email', 'data.email', 'data.customer.email']);
    product = product || firstNonEmpty(payload, ['produto', 'product', 'oferta', 'offer', 'product_name', 'item', 'data.product', 'data.product.name']);
    orderRef = firstNonEmpty(payload, ['referencia', 'order_ref', 'order_id', 'orderId', 'pedido', 'reference', 'id', 'data.id']);
    const rawAmt = firstNonEmpty(payload, ['valor_pedido', 'valor_simulado', 'valor', 'amount', 'price', 'total', 'total_price', 'data.amount', 'data.valor']);
    const cur = firstNonEmpty(payload, ['moeda', 'currency', 'data.currency']) || 'BRL';
    detectedCurrency = cur;
    if (!amount && rawAmt) amount = formatMoney(rawAmt, cur, false);
    checkoutUrl = checkoutUrl || firstNonEmpty(payload, ['checkout_url', 'checkoutUrl', 'payment_url', 'link', 'url', 'link_pagamento', 'data.checkout_url', 'data.url']);
    pixCode = pixCode || firstNonEmpty(payload, ['pix_code', 'pixCode', 'pix', 'clabe', 'boleto', 'codigo', 'data.pix_code']);
    paymentMethod = firstNonEmpty(payload, ['metodo_pagamento', 'payment_method', 'paymentMethod', 'metodo']);
  }

  // Universal Smart Deep Fallback: fills ANY missing field regardless of gateway or schema nesting
  const deep = smartDeepExtract(payload);
  if (!rawPhone && deep.phone) rawPhone = deep.phone;
  if (!name && deep.name) name = deep.name;
  if (!email && deep.email) email = deep.email;
  if (!product && deep.product) product = deep.product;
  if (!orderRef && deep.orderRef) orderRef = deep.orderRef;
  if (!checkoutUrl && deep.checkoutUrl) checkoutUrl = deep.checkoutUrl;
  if (!pixCode && deep.pixCode) pixCode = deep.pixCode;
  if (!paymentMethod && deep.paymentMethod) paymentMethod = deep.paymentMethod;
  if (!eventType && deep.eventType) eventType = deep.eventType;
  if (!statusRaw && deep.statusRaw) statusRaw = deep.statusRaw;
  if (!detectedCurrency && deep.currency) detectedCurrency = deep.currency;
  if (!amount && deep.amountRaw) {
    amount = formatMoney(deep.amountRaw, detectedCurrency || 'BRL', deep.amountIsCents);
  }
  if (!occasionOverride) {
    occasionOverride = firstNonEmpty(payload, ['ocasiao', 'occasion']);
  }

  const phone = rawPhone ? (normalizePhoneFn ? normalizePhoneFn(rawPhone, prefix) : rawPhone.replace(/\D/g, '')) : '';
  const isRefund = isRefundOrChargeback(eventType, statusRaw) || normalizeKey(occasionOverride) === 'reembolso';
  const occasion = occasionOverride
    ? canonicalOccasionKey(occasionOverride) || normalizeKey(occasionOverride)
    : mapRawEventToOccasion(eventType, statusRaw);
  const currency = detectedCurrency || firstNonEmpty(payload, [
    'Commissions.currency', 'data.purchase.price.currency_code', 'data.purchase.price.currency_value',
    'currency', 'presentment_currency', 'moeda',
  ]).toUpperCase() || 'BRL';

  const vars = collectFlatVars(payload);
  const tracking = { ...deep.tracking, ...extractTrackingParams(payload, vars) };
  for (const [tk, tv] of Object.entries(tracking)) {
    if (tv && !vars[tk]) vars[tk] = tv;
  }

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
    checkoutUrl,
    pixCode,
    paymentMethod,
    tracking,
    vars,
  };
}

function toUtmifyDate(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().replace('T', ' ').slice(0, 19);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

function normalizeUtmifyPaymentMethod(raw = '') {
  const s = String(raw || '').toLowerCase();
  if (/pix/.test(s)) return 'pix';
  if (/boleto|billet|bank_slip/.test(s)) return 'boleto';
  if (/card|cart|credit|credito|stripe/.test(s)) return 'credit_card';
  if (/paypal/.test(s)) return 'paypal';
  return 'pix';
}

// Build official UTMify S2S Order API payload (POST https://api.utmify.com.br/api-credentials/orders)
export function buildUtmifyOrderPayload({
  orderId,
  platform = 'Dispatch',
  paymentMethod = 'pix',
  status = 'paid', // waiting_payment | paid | refused | refunded | chargedback
  createdAt = new Date(),
  approvedDate = null,
  refundedAt = null,
  customer = {},
  productName = 'Oferta WhatsApp',
  productId = 'dispatch-offer',
  amount = 0,
  currency = 'BRL',
  tracking = {},
  isTest = false,
} = {}) {
  const priceInCents = typeof amount === 'number' && Number.isInteger(amount) && amount >= 0
    ? amount
    : parseMoneyToCents(amount);
  const safeStatus = ['waiting_payment', 'paid', 'refused', 'refunded', 'chargedback'].includes(status)
    ? status
    : 'paid';
  const nowStr = toUtmifyDate(createdAt);
  return {
    orderId: String(orderId || `dsp_${Date.now()}`),
    platform: String(platform || 'Dispatch').slice(0, 60),
    paymentMethod: normalizeUtmifyPaymentMethod(paymentMethod),
    status: safeStatus,
    createdAt: nowStr,
    approvedDate: safeStatus === 'paid' ? toUtmifyDate(approvedDate || new Date()) : null,
    refundedAt: (safeStatus === 'refunded' || safeStatus === 'chargedback') ? toUtmifyDate(refundedAt || new Date()) : null,
    customer: {
      name: String(customer.name || 'Cliente').slice(0, 120),
      email: String(customer.email || `${String(customer.phone || 'lead').replace(/\D/g, '') || 'lead'}@whatsapp.dispatch`).slice(0, 140),
      phone: String(customer.phone || '').replace(/\D/g, '') || null,
      document: customer.document ? String(customer.document).replace(/\D/g, '') : null,
      country: String(customer.country || 'BR').toUpperCase().slice(0, 2),
      ip: customer.ip || null,
    },
    products: [
      {
        id: String(productId || 'dispatch-offer').slice(0, 80),
        name: String(productName || 'Oferta WhatsApp').slice(0, 160),
        planId: null,
        planName: null,
        quantity: 1,
        priceInCents,
      },
    ],
    trackingParameters: {
      src: tracking?.src || null,
      sck: tracking?.sck || null,
      utm_source: tracking?.utm_source || null,
      utm_campaign: tracking?.utm_campaign || null,
      utm_medium: tracking?.utm_medium || null,
      utm_content: tracking?.utm_content || null,
      utm_term: tracking?.utm_term || null,
    },
    commission: {
      totalPriceInCents: priceInCents,
      gatewayFeeInCents: 0,
      userCommissionInCents: priceInCents,
      currency: String(currency || 'BRL').toUpperCase(),
    },
    isTest: Boolean(isTest),
  };
}

// Compute scheduled send ISO timestamp respecting America/Sao_Paulo business hours window (with optional morning jitter)
export function computeScheduledTime({ delayMin = 15, windowStart = '08:00', windowEnd = '21:00', now = new Date(), morningJitterMaxMin = 24 } = {}) {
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
      hourCycle: 'h23',
    }).formatToParts(target);
    const rawH = Number(parts.find((p) => p.type === 'hour')?.value || 12);
    const curH = rawH === 24 ? 0 : rawH;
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
    const maxJitter = Math.max(0, Math.min(45, Number(morningJitterMaxMin) || 0));
    const jitterMin = maxJitter > 0 ? Math.floor(Math.random() * maxJitter) + 2 : 0;
    return new Date(targetMs + (deltaMin + jitterMin) * 60_000).toISOString();
  } catch {
    return target.toISOString();
  }
}

export function buildSimulatedWebhookPayload(preset = 'kiwify_pix', phone = '5511999991111') {
  const cleanPhone = String(phone || '5511999991111').replace(/\D/g, '') || '5511999991111';
  switch (preset) {
    case 'utmify_pix':
      return {
        source: 'utmify',
        body: {
          orderId: 'UTM-' + Math.floor(100000 + Math.random() * 900000),
          platform: 'Kiwify',
          paymentMethod: 'pix',
          status: 'waiting_payment',
          customer: { name: 'Rafael Lima', email: 'rafael@exemplo.com', phone: cleanPhone },
          products: [{ id: 'p1', name: 'Protocolo Escala 2.0', quantity: 1, priceInCents: 19700 }],
          trackingParameters: { utm_source: 'FB', utm_campaign: 'cbo_escala_01', src: 'ad01' },
          commission: { totalPriceInCents: 19700, gatewayFeeInCents: 1200, userCommissionInCents: 18500 },
        },
        headers: {},
      };
    case 'cartpanda_cart':
      return {
        source: 'cartpanda',
        body: {
          event: 'abandoned_cart',
          order: {
            id: 'CP-' + Math.floor(10000 + Math.random() * 90000),
            shop_id: 9021,
            currency: 'BRL',
            total_price: '249.90',
            abandoned_checkout_url: 'https://loja.mycartpanda.com/recover/abc',
            customer: { first_name: 'Juliana', last_name: 'Alves', phone: cleanPhone, email: 'ju@exemplo.com' },
            line_items: [{ title: 'Kit Skincare Completo' }],
          },
        },
        headers: {},
      };
    case 'perfectpay_pix':
      return {
        source: 'perfectpay',
        body: {
          code: 'PP-' + Math.floor(10000 + Math.random() * 90000),
          sale_status_enum: 1,
          sale_status_detail: 'pending',
          payment_type_enum: 4,
          payment_method: 'pix',
          sale_amount: 147.00,
          pix_code: '00020126580014BR.GOV.BCB.PIX0136exemplo-chave-pix-perfectpay5204000053039865802BR',
          customer: { full_name: 'Marcos Souza', email: 'marcos@exemplo.com', phone_area_code: '11', phone_number: cleanPhone.slice(-9) },
          product: { name: 'Desafio 21 Dias' },
        },
        headers: {},
      };
    case 'asaas_pix':
      return {
        source: 'asaas',
        body: {
          event: 'PAYMENT_CREATED',
          payment: {
            id: 'pay_' + Math.floor(100000 + Math.random() * 900000),
            status: 'PENDING',
            billingType: 'PIX',
            value: 297.0,
            description: 'Assinatura Mensal VIP',
            invoiceUrl: 'https://www.asaas.com/i/exemplo123',
          },
          customer: { name: 'Fernanda Costa', email: 'fer@exemplo.com', mobilePhone: cleanPhone },
        },
        headers: {},
      };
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
