// language: Node 18+ ESM | Hybrid personalization engine (CSV/TXT vars + nested spintax + multi-provider AI rewrite)
import fs from 'fs';

export const AI_PROVIDERS = {
  openai: {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1/chat/completions',
    models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1-nano', 'gpt-4o'],
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-2.5-flash',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    models: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'],
  },
  groq: {
    id: 'groq',
    label: 'Groq (Ultra rápido)',
    defaultModel: 'llama-3.3-70b-versatile',
    baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-20b'],
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'openai/gpt-4o-mini',
    baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
    models: ['openai/gpt-4o-mini', 'google/gemini-2.5-flash', 'meta-llama/llama-3.3-70b-instruct'],
  },
  custom: {
    id: 'custom',
    label: 'Custom (OpenAI-compat)',
    defaultModel: 'gpt-4o-mini',
    baseUrl: '',
    models: [],
  },
};

export const TONE_PRESETS = {
  natural: 'Conversa humana de WhatsApp, natural, direta e educada, sem cara de robô ou disparo em massa.',
  comercial: 'Comercial consultivo e objetivo, gera confiança e convida resposta rápida sem soar spam.',
  amigavel: 'Próximo, leve e simpático, como um atendimento humano que já conhece o cliente.',
  formal: 'Educado, claro e profissional, sem gírias, mantendo objetividade.',
};

const CREATIVITY_TEMPS = {
  baixa: 0.45,
  media: 0.75,
  alta: 0.95,
};

export const DEFAULT_OCCASION_TEMPLATES = {
  default: '{Oi|Olá|Salve} {{primeiro_nome|tudo bem}}, {{saudacao}}! Passando rapidinho sobre {{ocasiao|seu atendimento}}.',
  simulou: '{Oi|Olá} {{primeiro_nome|tudo bem}}, {{saudacao}}! Vi que você fez uma simulação de {{valor_simulado|seu atendimento}} e parou antes de finalizar. Ficou alguma dúvida que eu possa te ajudar?',
  pendente: '{Oi|Olá} {{primeiro_nome|tudo bem}}, {{saudacao}}! Notei que seu pagamento de {{valor_pedido|valor_simulado|seu pedido}} ainda consta como pendente. Precisa de ajuda ou quer que eu reenvie os dados?',
  expirou: '{Oi|Olá} {{primeiro_nome|tudo bem}}, {{saudacao}}! Seu pagamento anterior de {{valor_pedido|valor_simulado|seu pedido}} expirou antes de concluir. Se quiser finalizar, consigo gerar um novo agora pra você.',
  pos_venda: '{Oi|Olá} {{primeiro_nome|tudo bem}}, {{saudacao}}! Passando pra confirmar que está tudo certo com seu pedido. Qualquer dúvida, pode chamar aqui.',
};

const OCCASION_ALIASES = {
  simulacao: 'simulou',
  simulou_sem_gerar: 'simulou',
  abandonou: 'simulou',
  checkout: 'simulou',
  pagamento_pendente: 'pendente',
  processando: 'pendente',
  processando_pagamento: 'pendente',
  aguardando: 'pendente',
  pending: 'pendente',
  pagamento_expirado: 'expirou',
  pagamento_falhou: 'expirou',
  deixou_de_pagar: 'expirou',
  falhou: 'expirou',
  expired: 'expirou',
  failed: 'expirou',
  pago: 'pos_venda',
  aprovado: 'pos_venda',
  paid: 'pos_venda',
  cliente: 'pos_venda',
};

export function canonicalOccasionKey(raw) {
  const k = normalizeKey(raw);
  if (!k) return '';
  return OCCASION_ALIASES[k] || k;
}

export function resolveOccasionTemplate(recipient = {}, defaultMessage = '', occasionTemplates = null) {
  const customCopy = String(
    recipient.customCopy ||
    recipient.vars?.copy ||
    recipient.vars?.mensagem ||
    recipient.vars?.roteiro ||
    recipient.vars?.script ||
    recipient.vars?.audio_texto ||
    ''
  ).trim();
  const rawOcc = String(recipient.occasion || recipient.vars?.ocasiao || '').trim();
  const exactKey = normalizeKey(rawOcc);
  const aliasKey = canonicalOccasionKey(rawOcc);

  if (customCopy) {
    return { template: customCopy, matchedOccasion: exactKey || aliasKey || 'custom', usedOccasionTemplate: true };
  }

  if (occasionTemplates && typeof occasionTemplates === 'object') {
    const map = {};
    for (const [k, v] of Object.entries(occasionTemplates)) {
      const nk = normalizeKey(k);
      const text = String(v || '').trim();
      if (nk && text) map[nk] = text;
    }
    if (exactKey && map[exactKey]) {
      return { template: map[exactKey], matchedOccasion: exactKey, usedOccasionTemplate: true };
    }
    if (aliasKey && map[aliasKey]) {
      return { template: map[aliasKey], matchedOccasion: aliasKey, usedOccasionTemplate: true };
    }
    if (!String(defaultMessage || '').trim() && map.default) {
      return { template: map.default, matchedOccasion: 'default', usedOccasionTemplate: false };
    }
  }

  return {
    template: String(defaultMessage || '').trim(),
    matchedOccasion: exactKey || aliasKey || 'default',
    usedOccasionTemplate: false,
  };
}

export function createTemplateStore(filePath) {
  function readFileSafe() {
    try {
      if (!fs.existsSync(filePath)) return null;
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!parsed || typeof parsed !== 'object') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function get() {
    const saved = readFileSafe();
    const merged = { ...DEFAULT_OCCASION_TEMPLATES };
    const customKeys = [];
    if (saved?.templates && typeof saved.templates === 'object') {
      for (const [k, v] of Object.entries(saved.templates)) {
        const nk = normalizeKey(k);
        if (!nk || typeof v !== 'string') continue;
        const clean = v.trim();
        if (clean) {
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

  function save(incoming) {
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      throw new Error('Modelos inválidos.');
    }
    const prev = readFileSafe()?.templates || {};
    const next = { ...prev };
    const entries = Object.entries(incoming).slice(0, 60);
    for (const [k, v] of entries) {
      const nk = normalizeKey(k);
      if (!nk) continue;
      const clean = String(v ?? '').trim().slice(0, 4000);
      if (!clean) {
        delete next[nk];
      } else {
        next[nk] = clean;
      }
    }
    const payload = { templates: next, updatedAt: new Date().toISOString() };
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
    return get();
  }

  return { get, save };
}

export function createTrackingConfigStore(filePath) {
  function readPanelFile() {
    try {
      if (!fs.existsSync(filePath)) return null;
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!raw || typeof raw !== 'object') return null;
      return raw;
    } catch {
      return null;
    }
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

  function resolve() {
    const panel = readPanelFile();
    if (panel && cleanBaseUrl(panel.baseUrl) && String(panel.token || '').trim()) {
      return {
        configured: true,
        source: 'panel',
        baseUrl: cleanBaseUrl(panel.baseUrl),
        token: String(panel.token).trim(),
        updatedAt: panel.updatedAt || '',
      };
    }
    const envUrl = cleanBaseUrl(process.env.TRACKING_BASE_URL || process.env.NOCTRA_BASE_URL || '');
    const envTok = String(process.env.TRACKING_SYNC_TOKEN || process.env.DISPATCH_SYNC_TOKEN || '').trim();
    if (envUrl && envTok) {
      return {
        configured: true,
        source: 'env',
        baseUrl: envUrl,
        token: envTok,
        updatedAt: '',
      };
    }
    return {
      configured: false,
      source: 'none',
      baseUrl: cleanBaseUrl(panel?.baseUrl || envUrl || 'https://noctra.yubabahub.online'),
      token: '',
      updatedAt: '',
    };
  }

  function getPublicStatus() {
    const cfg = resolve();
    return {
      configured: cfg.configured,
      source: cfg.source,
      baseUrl: cfg.baseUrl,
      tokenHint: cfg.configured ? maskSecret(cfg.token) : '',
      updatedAt: cfg.updatedAt,
    };
  }

  function save({ baseUrl, token }) {
    const prev = readPanelFile() || {};
    const cleanUrl = cleanBaseUrl(baseUrl || prev.baseUrl || process.env.TRACKING_BASE_URL || '');
    if (!cleanUrl) {
      throw new Error('Informe uma URL válida do painel de tracking (https://...).');
    }
    const cleanTok =
      token !== undefined && String(token).trim()
        ? String(token).trim()
        : String(prev.token || process.env.TRACKING_SYNC_TOKEN || process.env.DISPATCH_SYNC_TOKEN || '').trim();
    if (!cleanTok) {
      throw new Error('Informe o token de sincronização (DISPATCH_SYNC_TOKEN).');
    }
    const payload = {
      baseUrl: cleanUrl,
      token: cleanTok,
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
    return getPublicStatus();
  }

  function clear() {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    return getPublicStatus();
  }

  return { resolve, getPublicStatus, save, clear };
}

export function normalizeKey(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function splitCsvLine(line, delimiter) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function detectDelimiter(line) {
  if (line.includes('\t')) return '\t';
  if (line.includes(';')) return ';';
  if (line.includes('|')) return '|';
  if (line.includes(',')) return ',';
  return null;
}

function looksLikePhone(cell) {
  const s = String(cell || '').trim();
  if (!s) return false;
  if (/[a-zA-ZÀ-ÿ]/.test(s)) return false;
  const digits = s.replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 16;
}

const PHONE_HEADERS = new Set([
  'phone', 'telefone', 'numero', 'num', 'celular', 'whatsapp', 'zap', 'wpp', 'fone', 'contato', 'destino', 'tel', 'chat_id',
]);
const NAME_HEADERS = new Set([
  'nome', 'name', 'cliente', 'nome_completo', 'lead', 'pessoa', 'destinatario', 'primeiro_nome',
]);
const HEADER_ALIASES = {
  nome_completo: 'nome',
  full_name: 'nome',
  nombre: 'nome',
  e_mail: 'email',
  correo: 'email',
  mail: 'email',
  cpf: 'documento',
  rfc: 'documento',
  curp: 'documento',
  dni: 'documento',
  cedula: 'documento',
  nif: 'documento',
  doc: 'documento',
  id_documento: 'documento',
  documento: 'documento',
  valor: 'valor_simulado',
  monto: 'valor_simulado',
  amount: 'valor_simulado',
  etapa: 'etapa',
  estagio: 'etapa',
  stage: 'etapa',
  onde_parou: 'etapa',
  status: 'etapa',
};
const HEADER_KNOWN = new Set([
  ...PHONE_HEADERS,
  ...NAME_HEADERS,
  'email', 'documento', 'valor_simulado', 'valor_pedido', 'etapa', 'ocasiao', 'obs', 'copy', 'mensagem',
]);

export function canonicalHeader(raw) {
  const k = normalizeKey(raw);
  return HEADER_ALIASES[k] || k;
}
const OCCASION_HEADERS = new Set([
  'ocasiao', 'assunto', 'motivo', 'campanha', 'tema', 'evento', 'produto', 'servico', 'contexto', 'occasion', 'tipo',
]);
const OBS_HEADERS = new Set([
  'obs', 'observacao', 'observacoes', 'nota', 'notas', 'detalhe', 'detalhes', 'info', 'extra', 'contexto_extra', 'notes', 'comentario',
]);
const MESSAGE_HEADERS = new Set([
  'copy', 'mensagem', 'message', 'texto', 'roteiro', 'script', 'audio_texto',
]);

function looksLikeHeaderRow(cells) {
  if (!cells.length || cells.length < 2) return false;
  if (cells.some((c) => looksLikePhone(c))) return false;
  const hits = cells.map((c) => canonicalHeader(c)).filter((k) => HEADER_KNOWN.has(k)).length;
  return hits >= 2;
}

export function parseRecipientList(input, { normalizePhoneFn, prefix = '55', transport = 'whatsapp' } = {}) {
  if (Array.isArray(input)) {
    const out = [];
    for (let i = 0; i < input.length; i++) {
      const item = input[i];
      if (typeof item === 'string') {
        out.push(...parseRecipientList(item, { normalizePhoneFn, prefix, transport }));
      } else if (item && typeof item === 'object') {
        const rawPhone = String(item.phone || item.raw || item.to || '').trim();
        if (!rawPhone) continue;
        const phone =
          transport === 'telegram'
            ? rawPhone
            : (normalizePhoneFn ? normalizePhoneFn(rawPhone, prefix) : rawPhone.replace(/\D/g, ''));
        const vars = {};
        if (item.vars && typeof item.vars === 'object') {
          for (const [k, v] of Object.entries(item.vars)) {
            const nk = normalizeKey(k);
            if (nk) vars[nk] = String(v ?? '').trim();
          }
        }
        const name = String(item.name || vars.nome || '').trim();
        const occasion = String(item.occasion || vars.ocasiao || '').trim();
        const obs = String(item.obs || vars.obs || '').trim();
        if (name && !vars.nome) vars.nome = name;
        if (occasion && !vars.ocasiao) vars.ocasiao = occasion;
        if (obs && !vars.obs) vars.obs = obs;
        out.push({
          raw: rawPhone,
          phone: phone || rawPhone,
          valid: Boolean(phone),
          name,
          occasion,
          obs,
          vars,
          message: typeof item.message === 'string' ? item.message : undefined,
          baseMessage: typeof item.baseMessage === 'string' ? item.baseMessage : undefined,
          source: typeof item.source === 'string' ? item.source : undefined,
        });
      }
    }
    return out;
  }

  const text = String(input || '').replace(/^\uFEFF/, '');
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  if (!lines.length) return [];

  let headers = null;
  let startIdx = 0;
  const firstDelim = detectDelimiter(lines[0]);
  if (firstDelim) {
    const firstCells = splitCsvLine(lines[0], firstDelim);
    if (looksLikeHeaderRow(firstCells)) {
      headers = firstCells.map((c, idx) => canonicalHeader(c) || `col_${idx + 1}`);
      startIdx = 1;
    }
  }

  const results = [];
  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i];
    const delim = headers ? (detectDelimiter(line) || firstDelim) : detectDelimiter(line);

    if (!delim) {
      const rawPhone = line.trim();
      if (!rawPhone) continue;
      const phone =
        transport === 'telegram'
          ? rawPhone
          : (normalizePhoneFn ? normalizePhoneFn(rawPhone, prefix) : rawPhone.replace(/\D/g, ''));
      results.push({
        raw: rawPhone,
        phone: phone || rawPhone,
        valid: Boolean(phone),
        name: '',
        occasion: '',
        obs: '',
        vars: {},
      });
      continue;
    }

    const cells = splitCsvLine(line, delim);

    // If no header row and EVERY non-empty cell looks like a phone number (e.g. "5511..., 5521..."), split into multiple recipients
    if (!headers && cells.length > 1 && cells.every((c) => !c || looksLikePhone(c))) {
      for (const c of cells) {
        if (!c) continue;
        const phone =
          transport === 'telegram'
            ? c
            : (normalizePhoneFn ? normalizePhoneFn(c, prefix) : c.replace(/\D/g, ''));
        results.push({
          raw: c,
          phone: phone || c,
          valid: Boolean(phone),
          name: '',
          occasion: '',
          obs: '',
          vars: {},
        });
      }
      continue;
    }

    let rawPhone = '';
    let name = '';
    let occasion = '';
    let obs = '';
    let customCopy = '';
    const vars = {};

    if (headers) {
      let phoneIdx = headers.findIndex((h) => PHONE_HEADERS.has(h));
      if (phoneIdx < 0) phoneIdx = 0;
      rawPhone = String(cells[phoneIdx] || '').trim();
      for (let c = 0; c < headers.length; c++) {
        const key = headers[c];
        const val = String(cells[c] || '').trim();
        if (!val) continue;
        vars[key] = val;
        if (c !== phoneIdx) {
          if (!name && (NAME_HEADERS.has(key) || key === 'nome')) name = val;
          else if (!occasion && (OCCASION_HEADERS.has(key) || key === 'etapa')) occasion = canonicalOccasionKey(val) || val;
          else if (!obs && OBS_HEADERS.has(key)) obs = val;
          else if (!customCopy && MESSAGE_HEADERS.has(key)) customCopy = val;
          if (key === 'documento') {
            vars.documento = val;
            vars.cpf = val;
          }
          if (key === 'etapa') {
            vars.etapa = val;
            vars.onde_parou = val;
            vars.ocasiao = vars.ocasiao || (canonicalOccasionKey(val) || val);
          }
          if (key === 'valor_simulado') vars.valor_simulado = val;
          if (key === 'email') vars.email = val;
        }
      }
    } else {
      rawPhone = String(cells[0] || '').trim();
      name = String(cells[1] || '').trim();
      occasion = String(cells[2] || '').trim();
      obs = String(cells[3] || '').trim();
      if (name) vars.nome = name;
      if (occasion) vars.ocasiao = occasion;
      if (obs) vars.obs = obs;
      for (let c = 4; c < cells.length; c++) {
        const val = String(cells[c] || '').trim();
        if (val) vars[`extra${c - 3}`] = val;
      }
    }

    if (!rawPhone) continue;
    const phone =
      transport === 'telegram'
        ? rawPhone
        : (normalizePhoneFn ? normalizePhoneFn(rawPhone, prefix) : rawPhone.replace(/\D/g, ''));
    results.push({
      raw: rawPhone,
      phone: phone || rawPhone,
      valid: Boolean(phone),
      name,
      occasion,
      obs,
      customCopy: customCopy || undefined,
      vars,
    });
  }

  return results;
}

export function brazilGreeting(date = new Date()) {
  try {
    const hourStr = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      hour12: false,
    }).format(date);
    const h = Number(hourStr);
    if (h >= 5 && h < 12) return 'Bom dia';
    if (h >= 12 && h < 18) return 'Boa tarde';
    return 'Boa noite';
  } catch {
    return 'Olá';
  }
}

export function brazilDate(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function resolveSpintax(text) {
  let out = String(text || '');
  let usedSpintax = false;
  let guard = 0;
  // Iteratively resolve innermost {a|b|c} blocks (only when containing at least one '|')
  while (guard < 40) {
    guard++;
    let changed = false;
    out = out.replace(/\{([^{}]*\|[^{}]*)\}/g, (_match, inner) => {
      changed = true;
      usedSpintax = true;
      const options = inner.split('|');
      const pick = options[Math.floor(Math.random() * options.length)];
      return pick;
    });
    if (!changed) break;
  }
  return { text: out, usedSpintax };
}

export function cleanRenderedText(text) {
  return String(text || '')
    .split('\n')
    .map((line) =>
      line
        .replace(/\(\s*\)/g, '')
        .replace(/\[\s*\]/g, '')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\s+([,.;!?])/g, '$1')
        .replace(/([(\[])\s+/g, '$1')
        .trim()
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function renderTemplate(template, recipient = {}) {
  const vars = {};
  if (recipient.vars && typeof recipient.vars === 'object') {
    for (const [k, v] of Object.entries(recipient.vars)) {
      const nk = normalizeKey(k);
      if (nk && v !== undefined && v !== null) vars[nk] = String(v).trim();
    }
  }
  const fullName = String(recipient.name || vars.nome || '').trim();
  const firstName = fullName ? fullName.split(/\s+/)[0] : '';
  const occasion = String(recipient.occasion || vars.ocasiao || '').trim();
  const obs = String(recipient.obs || vars.obs || '').trim();
  const phone = String(recipient.phone || recipient.raw || '').trim();

  const lookup = {
    ...vars,
    nome: fullName,
    name: fullName,
    cliente: fullName,
    primeiro_nome: firstName,
    primeironome: firstName,
    ocasiao: occasion,
    motivo: occasion,
    assunto: occasion,
    obs,
    observacao: obs,
    detalhes: obs,
    numero: phone,
    telefone: phone,
    phone,
    saudacao: brazilGreeting(),
    data: brazilDate(),
  };

  let usedVars = false;
  // Replace {{var}}, {{var1|var2}}, or {{var|fallback text}}
  const withVars = String(template || '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_m, expr) => {
    usedVars = true;
    const parts = String(expr).split('|').map((p) => p.trim()).filter((p) => p.length > 0);
    if (!parts.length) return '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const key = normalizeKey(part);
      const val = lookup[key];
      if (val && String(val).trim()) return String(val).trim();
    }
    if (parts.length > 1) {
      const last = parts[parts.length - 1];
      const lastKey = normalizeKey(last);
      const KNOWN_EMPTY_VAR_KEYS = new Set([
        'valor_pedido', 'valor_simulado', 'referencia', 'clabe', 'email',
        'oferta', 'pedido', 'metodo_pagamento', 'status_pagamento', 'onde_parou', 'moeda',
      ]);
      if (!(lastKey in lookup) && !KNOWN_EMPTY_VAR_KEYS.has(lastKey)) {
        return last;
      }
    }
    return '';
  });

  const spin = resolveSpintax(withVars);
  const cleaned = cleanRenderedText(spin.text);
  return {
    text: cleaned,
    usedVars,
    usedSpintax: spin.usedSpintax,
    source: spin.usedSpintax ? 'spintax' : usedVars ? 'template' : 'base',
  };
}

export function maskSecret(secret) {
  const s = String(secret || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '••••' + s.slice(-2);
  return s.slice(0, 4) + '••••' + s.slice(-4);
}

export function readEnvAiConfig() {
  const explicitKey = String(process.env.AI_API_KEY || '').trim();
  if (explicitKey) {
    const provider = String(process.env.AI_PROVIDER || 'openai').trim().toLowerCase();
    const meta = AI_PROVIDERS[provider] || AI_PROVIDERS.openai;
    return {
      configured: true,
      source: 'env',
      provider: AI_PROVIDERS[provider] ? provider : 'openai',
      apiKey: explicitKey,
      model: String(process.env.AI_MODEL || meta.defaultModel).trim(),
      baseUrl: String(process.env.AI_BASE_URL || meta.baseUrl).trim(),
    };
  }
  const auto = [
    { env: 'OPENAI_API_KEY', provider: 'openai' },
    { env: 'GEMINI_API_KEY', provider: 'gemini' },
    { env: 'GOOGLE_API_KEY', provider: 'gemini' },
    { env: 'GROQ_API_KEY', provider: 'groq' },
    { env: 'OPENROUTER_API_KEY', provider: 'openrouter' },
  ];
  for (const item of auto) {
    const key = String(process.env[item.env] || '').trim();
    if (key) {
      const meta = AI_PROVIDERS[item.provider];
      return {
        configured: true,
        source: 'env',
        provider: item.provider,
        apiKey: key,
        model: String(process.env.AI_MODEL || meta.defaultModel).trim(),
        baseUrl: String(process.env.AI_BASE_URL || meta.baseUrl).trim(),
      };
    }
  }
  return {
    configured: false,
    source: 'none',
    provider: 'openai',
    apiKey: '',
    model: AI_PROVIDERS.openai.defaultModel,
    baseUrl: AI_PROVIDERS.openai.baseUrl,
  };
}

export function createAiConfigStore(filePath) {
  function readPanelFile() {
    try {
      if (!fs.existsSync(filePath)) return null;
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!raw || typeof raw !== 'object') return null;
      return raw;
    } catch {
      return null;
    }
  }

  function resolve() {
    const panel = readPanelFile();
    if (panel && String(panel.apiKey || '').trim()) {
      const provider = AI_PROVIDERS[panel.provider] ? panel.provider : 'openai';
      const meta = AI_PROVIDERS[provider];
      return {
        configured: true,
        source: 'panel',
        provider,
        apiKey: String(panel.apiKey).trim(),
        model: String(panel.model || meta.defaultModel).trim(),
        baseUrl: String(panel.baseUrl || meta.baseUrl).trim(),
        updatedAt: panel.updatedAt || '',
      };
    }
    return readEnvAiConfig();
  }

  function getPublicStatus() {
    const cfg = resolve();
    return {
      configured: cfg.configured,
      source: cfg.source,
      provider: cfg.provider,
      model: cfg.model,
      baseUrl: cfg.provider === 'custom' ? cfg.baseUrl : '',
      keyHint: cfg.configured ? maskSecret(cfg.apiKey) : '',
      providers: Object.values(AI_PROVIDERS).map((p) => ({
        id: p.id,
        label: p.label,
        defaultModel: p.defaultModel,
        models: p.models,
      })),
    };
  }

  function save({ provider, apiKey, model, baseUrl }) {
    const prev = readPanelFile() || {};
    const prov = AI_PROVIDERS[provider] ? provider : (prev.provider || 'openai');
    const meta = AI_PROVIDERS[prov];
    const cleanKey = apiKey !== undefined && String(apiKey).trim()
      ? String(apiKey).trim()
      : String(prev.apiKey || '').trim();
    if (!cleanKey) {
      throw new Error('Informe a API Key do provedor de IA.');
    }
    const cleanBase = prov === 'custom'
      ? String(baseUrl || prev.baseUrl || '').trim()
      : meta.baseUrl;
    if (prov === 'custom' && !cleanBase) {
      throw new Error('Para provedor Custom, informe a URL do endpoint OpenAI-compatível.');
    }
    const payload = {
      provider: prov,
      apiKey: cleanKey,
      model: String(model || meta.defaultModel).trim() || meta.defaultModel,
      baseUrl: cleanBase,
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
    return getPublicStatus();
  }

  function clear() {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    return getPublicStatus();
  }

  return { resolve, getPublicStatus, save, clear };
}

function stripWrappingQuotes(s) {
  let out = String(s || '').trim();
  if ((out.startsWith('"') && out.endsWith('"')) || (out.startsWith('“') && out.endsWith('”'))) {
    out = out.slice(1, -1).trim();
  }
  return out;
}

export async function rewriteWithAI({
  aiConfig,
  baseMessage,
  recipient = {},
  tone = 'natural',
  instruction = '',
  creativity = 'media',
  variationSeed = 1,
  timeoutMs = 15000,
}) {
  if (!aiConfig || !aiConfig.configured || !aiConfig.apiKey) {
    return { ok: false, error: 'IA não configurada', fallbackMessage: baseMessage };
  }

  const toneDesc = TONE_PRESETS[tone] || TONE_PRESETS.natural;
  const temperature = CREATIVITY_TEMPS[creativity] ?? 0.75;

  const contextLines = [];
  if (recipient.name) contextLines.push(`Nome do cliente: ${recipient.name}`);
  if (recipient.occasion) contextLines.push(`Ocasião/motivo: ${recipient.occasion}`);
  if (recipient.obs) contextLines.push(`Observação/contexto: ${recipient.obs}`);
  if (recipient.vars && typeof recipient.vars === 'object') {
    for (const [k, v] of Object.entries(recipient.vars)) {
      if (!v || ['nome', 'ocasiao', 'obs', 'phone', 'telefone', 'numero'].includes(k)) continue;
      contextLines.push(`${k}: ${v}`);
    }
  }

  const systemPrompt = [
    'Você é um redator especialista em mensagens individuais de WhatsApp.',
    'Reescreva a mensagem-base para este cliente específico de forma humana, natural e única (evitando cara de disparo repetitivo).',
    `Tom desejado: ${toneDesc}`,
    'Regras obrigatórias:',
    '1. Retorne SOMENTE o texto final da mensagem pronta para enviar no WhatsApp, sem explicações, sem títulos, sem aspas em volta e sem markdown de código.',
    '2. PRESERVE exatamente qualquer valor monetário, data, horário, código, chave PIX, telefone ou link presente na mensagem-base ou nos dados do cliente.',
    '3. NUNCA invente valores, descontos, datas, prazos ou links que não foram informados.',
    '4. Use os dados do cliente (nome, ocasião, observação) com naturalidade; não jogue rótulos como "Ocasião:" no texto.',
    '5. Mantenha no idioma da mensagem-base (padrão português do Brasil) e tamanho semelhante ao texto-base.',
    instruction ? `Instrução extra do operador: ${String(instruction).trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = [
    `Variação #${variationSeed}`,
    contextLines.length ? `Dados deste cliente:\n${contextLines.join('\n')}` : 'Dados deste cliente: (somente número)',
    `Mensagem-base:\n${baseMessage}`,
  ].join('\n\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();

  try {
    let text = '';
    const prov = aiConfig.provider;
    const model = aiConfig.model;

    if (prov === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': aiConfig.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature,
            maxOutputTokens: 450,
          },
        }),
      });
      const raw = await res.text();
      if (!res.ok) {
        let detail = raw.slice(0, 220);
        try {
          detail = JSON.parse(raw)?.error?.message || detail;
        } catch {}
        return { ok: false, error: `Gemini HTTP ${res.status}: ${detail}`, fallbackMessage: baseMessage };
      }
      const parsed = JSON.parse(raw);
      const parts = parsed?.candidates?.[0]?.content?.parts || [];
      text = parts.map((p) => p.text || '').join('').trim();
    } else {
      const endpoint = aiConfig.baseUrl || AI_PROVIDERS[prov]?.baseUrl;
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${aiConfig.apiKey}`,
      };
      if (prov === 'openrouter') {
        headers['HTTP-Referer'] = 'https://dispatch-api.local';
        headers['X-Title'] = 'Dispatch API';
      }
      const res = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers,
        body: JSON.stringify({
          model,
          temperature,
          max_tokens: 450,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      const raw = await res.text();
      if (!res.ok) {
        let detail = raw.slice(0, 220);
        try {
          detail = JSON.parse(raw)?.error?.message || detail;
        } catch {}
        return { ok: false, error: `${prov} HTTP ${res.status}: ${detail}`, fallbackMessage: baseMessage };
      }
      const parsed = JSON.parse(raw);
      text = String(parsed?.choices?.[0]?.message?.content || '').trim();
    }

    const cleaned = stripWrappingQuotes(text);
    if (!cleaned) {
      return { ok: false, error: 'IA retornou resposta vazia', fallbackMessage: baseMessage };
    }
    return {
      ok: true,
      message: cleaned,
      provider: prov,
      model,
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    const msg = err?.name === 'AbortError' ? 'Tempo limite da IA excedido (15s)' : (err?.message || String(err));
    return { ok: false, error: msg, fallbackMessage: baseMessage };
  } finally {
    clearTimeout(timer);
  }
}

export async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const i = nextIdx++;
      if (i >= items.length) break;
      results[i] = await worker(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}
