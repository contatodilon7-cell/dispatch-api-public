// language: Node 18+ ESM | Hybrid personalization engine (CSV/TXT vars + nested spintax + multi-provider AI rewrite + URL/Offer Copy Architect)
import fs from 'fs';
import dns from 'dns/promises';
import net from 'net';

export const AI_PROVIDERS = {
  free_auto: {
    id: 'free_auto',
    label: 'IA Grátis Dispatch (Sem Chave · Automática)',
    defaultModel: 'auto-free-pool',
    baseUrl: 'https://text.pollinations.ai/openai',
    noKeyRequired: true,
    freeTier: true,
    models: ['auto-free-pool', 'pollinations/gpt-6-luna', 'apiaifree/free-ai'],
  },
  groq: {
    id: 'groq',
    label: 'Groq (Grátis sem cartão · Ultra rápido)',
    defaultModel: 'openai/gpt-oss-120b',
    baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
    freeTier: true,
    models: [
      'openai/gpt-oss-120b',
      'qwen/qwen3.8-27b',
      'openai/gpt-oss-20b',
      'llama-3.3-70b-versatile',
      'meta-llama/llama-4-maverick-17b-128e-instruct',
    ],
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini (Grátis AI Studio · 3.8 Flash / 4)',
    defaultModel: 'gemini-3.8-flash',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    freeTier: true,
    models: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon'],
  },
  sambanova: {
    id: 'sambanova',
    label: 'SambaNova (Grátis sem cartão · GPT-OSS / Gemma 4)',
    defaultModel: 'gpt-oss-120b',
    baseUrl: 'https://api.sambanova.ai/v1/chat/completions',
    freeTier: true,
    models: ['gpt-oss-120b', 'gemma-4-31B-it', 'GLM-5.3-Flash', 'MiniMax-M3.1-Flash'],
  },
  mistral: {
    id: 'mistral',
    label: 'Mistral AI (Grátis sem cartão)',
    defaultModel: 'mistral-small-latest',
    baseUrl: 'https://api.mistral.ai/v1/chat/completions',
    freeTier: true,
    models: ['mistral-small-latest', 'mistral-medium-latest', 'open-mistral-nemo'],
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter (Modelos :free + Multi-modelo)',
    defaultModel: 'openrouter/free',
    baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
    freeTier: true,
    models: [
      'openrouter/free',
      'google/gemma-4-31b-it:free',
      'nvidia/nemotron-3-ultra:free',
      'meta/muse-ember-1.1:free',
      'anthropic/claude-sonnet-5-5',
      'google/gemini-3.8-flash',
      'openai/gpt-5.4-mini',
    ],
  },
  pollinations: {
    id: 'pollinations',
    label: 'Pollinations (Chave grátis sem cooldown)',
    defaultModel: 'openai-fast',
    baseUrl: 'https://gen.pollinations.ai/v1/chat/completions',
    freeTier: true,
    models: ['openai-fast', 'openai', 'mistral', 'deepseek'],
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude (Pago · Sonnet 5.5 / Haiku 5.5)',
    defaultModel: 'claude-sonnet-5-5',
    baseUrl: 'https://api.anthropic.com/v1/messages',
    models: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'],
  },
  openai: {
    id: 'openai',
    label: 'OpenAI (Pago · GPT-5.4 / GPT-6)',
    defaultModel: 'gpt-5.4-mini',
    baseUrl: 'https://api.openai.com/v1/chat/completions',
    models: ['gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-5.4', 'gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra'],
  },
  custom: {
    id: 'custom',
    label: 'Custom / Ollama (Open-Source próprio)',
    defaultModel: 'llama4',
    baseUrl: '',
    models: [],
  },
};

export function detectProviderFromApiKey(apiKey) {
  const k = String(apiKey || '').trim();
  if (!k) return null;
  if (/^gsk_[A-Za-z0-9_-]{12,}/.test(k)) return 'groq';
  if (/^AIza[A-Za-z0-9_-]{20,}/.test(k)) return 'gemini';
  if (/^sk-or-v1-[A-Za-z0-9_-]{16,}/.test(k) || /^sk-or-/.test(k)) return 'openrouter';
  if (/^sk-ant-[A-Za-z0-9_-]{16,}/.test(k)) return 'anthropic';
  if (/^(?:plln_|pk_|sk_)[A-Za-z0-9_-]{16,}/.test(k) && k.startsWith('plln_')) return 'pollinations';
  if (/^sk-(?:proj-)?[A-Za-z0-9_-]{20,}/.test(k)) return 'openai';
  return null;
}

export function isAiConfigRunnable(aiConfig) {
  if (!aiConfig || !aiConfig.configured) return false;
  if (aiConfig.provider === 'free_auto') return true;
  if (aiConfig.provider === 'custom' && String(aiConfig.baseUrl || '').trim()) return true;
  return Boolean(String(aiConfig.apiKey || '').trim());
}

export const FREE_BUILTIN_AI_CONFIG = Object.freeze({
  configured: true,
  source: 'free_builtin',
  usesQuota: false,
  quotaExceeded: false,
  provider: 'free_auto',
  apiKey: '',
  model: 'auto-free-pool',
  baseUrl: 'https://text.pollinations.ai/openai',
});

export const NICHE_PRESETS = {
  auto: {
    id: 'auto',
    label: 'Automático (detectar da página/oferta)',
    strategy: 'Identifique automaticamente o nicho exato pela página ou contexto (infoproduto, e-commerce, saúde, financeiro, serviço local, SaaS, causa solidária, B2B etc.) e adapte totalmente o vocabulário, os gatilhos mentais, a quebra de objeção e o CTA para o perfil real do cliente daquela oferta.',
  },
  infoproduto: {
    id: 'infoproduto',
    label: 'Infoproduto / Curso / Mentoria',
    strategy: 'Nicho Infoproduto/Educação: foque na transformação prática e no método (sem promessas irreais), quebre objeções de "não tenho tempo" ou "será que funciona pra mim", destaque acesso imediato/suporte/garantia extraídos da oferta e feche com pergunta leve que convida à conversa.',
  },
  ecommerce: {
    id: 'ecommerce',
    label: 'E-commerce / Produto Físico / Loja',
    strategy: 'Nicho E-commerce/Loja: destaque o benefício tangível do produto no dia a dia, facilidade de entrega/frete/garantia, escassez real de estoque ou condição ativa e convide o cliente a confirmar tamanho/cor/envio ou concluir o pedido sem atrito.',
  },
  saude_bemestar: {
    id: 'saude_bemestar',
    label: 'Saúde / Bem-estar / Estética / Suplemento',
    strategy: 'Nicho Saúde/Bem-estar/Estética: abordagem empática, confiável e específica para a dor ou objetivo do cliente (rotina simples, cuidado real, autoestima), sem promessas milagrosas bloqueáveis, com foco em segurança e orientação direta no WhatsApp.',
  },
  financeiro_credito: {
    id: 'financeiro_credito',
    label: 'Financeiro / Crédito / Empréstimo / Consórcio',
    strategy: 'Nicho Financeiro/Crédito: priorize clareza absoluta, transparência, segurança e agilidade (valor simulado/aprovado, etapa pendente, confirmação rápida). Quebre objeções de insegurança com tom calmo, profissional e objetivo, sem parecer spam.',
  },
  servicos_local: {
    id: 'servicos_local',
    label: 'Serviço Local / Clínica / Estética / Delivery',
    strategy: 'Nicho Serviço Local/Atendimento: tom próximo de atendimento humano da cidade/bairro, praticidade para agendar ou confirmar horário/entrega hoje, reduzindo ao máximo o esforço do cliente para responder.',
  },
  saas_digital: {
    id: 'saas_digital',
    label: 'SaaS / Software / Assinatura / Ferramenta',
    strategy: 'Nicho SaaS/Ferramenta Digital: destaque ganho de tempo, automação, resultado prático e facilidade de ativação em poucos minutos. Mostre que o cliente não perde tempo configurando e ofereça destravar o acesso agora.',
  },
  causa_solidaria: {
    id: 'causa_solidaria',
    label: 'Causa Solidária / Vaquinha / Apoio Médico',
    strategy: 'Nicho Causa Solidária / Apoio Humano: escreva com empatia genuína, calor humano, respeito e transparência total sobre a história/necessidade real (ex.: medicamentos, tratamento, urgência familiar). Jamais use jargão de venda agressiva ("compre agora", "desconto imperdível"); convide com delicadeza para contribuir com qualquer valor ou compartilhar.',
  },
  comunidade_vip: {
    id: 'comunidade_vip',
    label: 'Comunidade / Grupo VIP / Assinatura',
    strategy: 'Nicho Comunidade/Grupo VIP: destaque pertencimento, acesso direto a alertas/benefícios exclusivos da comunidade, simplicidade para entrar hoje e pergunta rápida para liberar o link de acesso.',
  },
  b2b_consultoria: {
    id: 'b2b_consultoria',
    label: 'B2B / Agência / Consultoria / High-Ticket',
    strategy: 'Nicho B2B/Consultoria High-Ticket: postura de par/especialista executivo (zero bajulação, zero textão vendedor), diagnóstico objetivo focado em ROI/eficiência e pergunta direta para validar se faz sentido alinhar os próximos passos.',
  },
};

export const TONE_PRESETS = {
  natural: 'Conversa real de WhatsApp entre humanos: natural, específica, persuasiva sem parecer anúncio nem robô, frases limpas e ritmo fluido.',
  comercial: 'Closer consultivo de WhatsApp: direto ao ponto, destaca o benefício concreto da oferta, quebra objeção com naturalidade e fecha com pergunta de resposta rápida.',
  amigavel: 'Próximo, humano e confiante, como um especialista que já acompanha o cliente e resolve a pendência na hora.',
  formal: 'Executivo, claro e de alta autoridade: objetivo, respeitoso, sem gírias, transmitindo credibilidade imediata.',
  persuasivo: 'Resposta direta de alta conversão: gancho forte ligado à oferta/etapa, benefício tangível, leve senso de urgência real e CTA cirúrgico.',
};

export const COPY_STYLES = {
  direto_conversao: {
    label: 'Conversão Direta (X1)',
    guide: 'Copy de WhatsApp X1 de alta conversão: abertura natural (zero clichê), gancho conectado exatamente ao que o lead fez + benefício/mecanismo real extraído da oferta/página, quebra sutil da principal objeção e 1 pergunta fechada de baixo atrito para puxar resposta imediata. Use 2 a 4 parágrafos curtos (estilo WhatsApp real, fácil de ler no celular).',
  },
  consultivo_autoridade: {
    label: 'Consultivo / Especialista',
    guide: 'Postura de especialista/consultor real que analisou o caso do cliente: mencione detalhes específicos da oferta (nome, proposta de valor, diferencial ou garantia extraídos da página), transmita segurança e conduza o cliente ao próximo passo com clareza.',
  },
  urgencia_escassez: {
    label: 'Urgência / Última Chamada',
    guide: 'Copy focada em destravar decisão agora: destaque o que o cliente está deixando na mesa ou a condição/prazo/pagamento que precisa ser concluído, reforce o benefício central da página e finalize com CTA imediato e direto.',
  },
  audio_roteiro: {
    label: 'Roteiro p/ Áudio PTT',
    guide: 'Roteiro 100% FALADO para gravação/síntese de áudio PTT no WhatsApp (15 a 25 segundos). Escreva exatamente como uma pessoa fala em voz alta: frases curtas, pausas naturais com vírgulas e reticências, ritmo conversacional, ZERO emojis, ZERO asteriscos, ZERO bullet points, ZERO links escritos.',
  },
  curto_impacto: {
    label: 'Curto & Cirúrgico',
    guide: 'Mensagem ultra-enxuta de altíssima taxa de resposta (máximo 2 a 3 linhas curtas): pattern interrupt específico da oferta, benefício concreto em 1 frase e uma pergunta curta impossível de ignorar.',
  },
};

const CREATIVITY_TEMPS = {
  baixa: 0.45,
  media: 0.75,
  alta: 0.95,
};

export const DEFAULT_OCCASION_TEMPLATES = {
  default: '{Oi|Olá|Fala} {{primeiro_nome}}, {{saudacao}}! Vi seu interesse em {{ocasiao|nosso atendimento}} e quis te chamar por aqui — como posso te ajudar agora?',
  simulou: '{Oi|Olá|Fala} {{primeiro_nome}}, {{saudacao}}! Vi aqui que você simulou {{valor_simulado|sua condição}} e parou antes de finalizar. Travou em alguma parte ou ficou alguma dúvida rápida?',
  pendente: '{Oi|Olá|Fala} {{primeiro_nome}}, {{saudacao}}! Seu pagamento de {{valor_pedido|valor_simulado|seu pedido}} ainda aparece em aberto aqui. Quer que eu te reenvie o código agora pra já liberar?',
  expirou: '{Oi|Olá|Fala} {{primeiro_nome}}, {{saudacao}}! O código anterior de {{valor_pedido|valor_simulado|seu pedido}} venceu antes de confirmar. Ainda consegue ativar hoje — quer que eu gere um novo agora?',
  pos_venda: '{Oi|Olá|Fala} {{primeiro_nome}}, {{saudacao}}! Tudo confirmado por aqui com seu pedido. Já conseguiu acessar certinho ou precisa de ajuda no primeiro passo?',
};

const OCCASION_ALIASES = {
  simulacao: 'simulou',
  simulacao_planos: 'simulou',
  simulacao_plano: 'simulou',
  simulou_sem_gerar: 'simulou',
  abandonou: 'simulou',
  abandono: 'simulou',
  abandono_carrinho: 'simulou',
  carrinho_abandonado: 'simulou',
  checkout: 'simulou',
  checkout_abandonado: 'simulou',
  iniciou_checkout: 'simulou',
  cart_abandoned: 'simulou',
  checkout_pix: 'pendente',
  pix_pendente: 'pendente',
  pix_gerado: 'pendente',
  boleto_pendente: 'pendente',
  boleto_gerado: 'pendente',
  pagamento_pendente: 'pendente',
  aguardando_pagamento: 'pendente',
  processando: 'pendente',
  processando_pagamento: 'pendente',
  aguardando: 'pendente',
  em_aberto: 'pendente',
  pending: 'pendente',
  waiting_payment: 'pendente',
  pix_expirado: 'expirou',
  boleto_expirado: 'expirou',
  boleto_vencido: 'expirou',
  pagamento_expirado: 'expirou',
  pagamento_falhou: 'expirou',
  pagamento_recusado: 'expirou',
  deixou_de_pagar: 'expirou',
  expirado: 'expirou',
  vencido: 'expirou',
  recusado: 'expirou',
  cancelado: 'expirou',
  falhou: 'expirou',
  expired: 'expirou',
  failed: 'expirou',
  refused: 'expirou',
  pago: 'pos_venda',
  aprovado: 'pos_venda',
  pagamento_aprovado: 'pos_venda',
  compra_aprovada: 'pos_venda',
  pedido_aprovado: 'pos_venda',
  venda_aprovada: 'pos_venda',
  paid: 'pos_venda',
  approved: 'pos_venda',
  completed: 'pos_venda',
  cliente: 'pos_venda',
  pos_venda: 'pos_venda',
};

export function canonicalOccasionKey(raw) {
  const k = normalizeKey(raw);
  if (!k) return '';
  if (OCCASION_ALIASES[k]) return OCCASION_ALIASES[k];
  if (/(aprovad|pago|paid|approved|pos_venda|concluid|complet)/.test(k) && !/(nao_|sem_|incomplet)/.test(k)) return 'pos_venda';
  if (/(expir|vencid|falh|recusad|cancel|failed|refused|deixou_de_pagar)/.test(k)) return 'expirou';
  if (/(pendente|aguard|processando|pending|waiting|em_aberto|checkout_pix|pix_gerad|boleto_gerad)/.test(k)) return 'pendente';
  if (/(simul|abandon|carrinho|cart|iniciou_checkout)/.test(k)) return 'simulou';
  return k;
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

export function isLegacyFactoryTemplate(text) {
  const s = String(text || '').trim();
  if (!s) return false;
  return (
    /Passando rapidinho sobre \{\{\s*(?:ocasiao|etapa|onde_parou|assunto)/i.test(s) ||
    /\{\{\s*primeiro_nome\s*\|\s*tudo\s+bem\s*\}\},\s*\{\{\s*saudacao\s*\}\}/i.test(s) ||
    /Passando pra confirmar que está tudo certo com seu pedido/i.test(s)
  );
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
  link: 'link',
  url: 'link',
  checkout: 'link',
  checkout_url: 'link',
  link_checkout: 'link',
  link_pagamento: 'link',
  payment_url: 'link',
  pix_link: 'link',
  pagina: 'link',
  carrinho: 'link',
  abandoned_checkout_url: 'link',
};
const HEADER_KNOWN = new Set([
  ...PHONE_HEADERS,
  ...NAME_HEADERS,
  'email', 'documento', 'valor_simulado', 'valor_pedido', 'etapa', 'ocasiao', 'obs', 'copy', 'mensagem', 'link',
  'oferta', 'produto', 'status_pagamento', 'metodo_pagamento', 'referencia', 'onde_parou', 'moeda', 'pedido',
]);

export function canonicalHeader(raw) {
  const k = normalizeKey(raw);
  return HEADER_ALIASES[k] || k;
}
const OCCASION_PRIMARY_HEADERS = new Set(['ocasiao', 'occasion']);
const OCCASION_STAGE_HEADERS = new Set(['etapa', 'onde_parou', 'estagio', 'stage', 'evento', 'status_pagamento']);
const OCCASION_FALLBACK_HEADERS = new Set(['assunto', 'motivo', 'campanha', 'tema', 'tipo', 'contexto']);
const OCCASION_HEADERS = new Set([
  ...OCCASION_PRIMARY_HEADERS,
  ...OCCASION_STAGE_HEADERS,
  ...OCCASION_FALLBACK_HEADERS,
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

  const text = String(input || '').replace(/[\uFEFF\u200B-\u200F\u202A-\u202E\u2060]/g, '');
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
    const delim = headers && firstDelim && line.includes(firstDelim)
      ? firstDelim
      : (detectDelimiter(line) || firstDelim);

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
      let occPriority = 0; // 3 = explicit ocasiao, 2 = etapa/stage, 1 = fallback topic
      for (let c = 0; c < headers.length; c++) {
        const key = headers[c];
        const val = String(cells[c] || '').trim();
        if (!val) continue;
        vars[key] = val;
        if (c !== phoneIdx) {
          if (!name && (NAME_HEADERS.has(key) || key === 'nome')) name = val;
          else if (!obs && OBS_HEADERS.has(key)) obs = val;
          else if (!customCopy && MESSAGE_HEADERS.has(key)) customCopy = val;

          const p = OCCASION_PRIMARY_HEADERS.has(key) ? 3
            : (OCCASION_STAGE_HEADERS.has(key) || key === 'etapa') ? 2
            : OCCASION_FALLBACK_HEADERS.has(key) ? 1
            : 0;
          if (p > occPriority) {
            const mapped = canonicalOccasionKey(val) || val;
            if (mapped) {
              occasion = mapped;
              occPriority = p;
            }
          }
          if (key === 'documento') {
            vars.documento = val;
            vars.cpf = val;
          }
          if (key === 'etapa') {
            vars.etapa = val;
            vars.onde_parou = val;
          }
          if (key === 'valor_simulado') vars.valor_simulado = val;
          if (key === 'email') vars.email = val;
          if (key === 'link') {
            vars.link = val;
            vars.checkout = val;
            vars.checkout_url = val;
            vars.url = val;
          }
        }
      }
      if (occasion && !vars.ocasiao) {
        vars.ocasiao = occasion;
      }
    } else {
      let phoneCol = cells.findIndex((c) => looksLikePhone(c));
      if (phoneCol < 0) phoneCol = 0;
      rawPhone = String(cells[phoneCol] || '').trim();
      const rest = cells.filter((_, idx) => idx !== phoneCol).map((c) => String(c || '').trim());
      let linkVal = '';
      let moneyVal = '';
      const nonSpecial = [];
      for (const cell of rest) {
        if (!cell) continue;
        if (!linkVal && /^https?:\/\/\S+$/i.test(cell)) {
          linkVal = cell;
        } else if (!moneyVal && /^(?:R\$|MXN|USD|US\$|€|\$)\s*\d|\d+[.,]\d{2}\s*(?:BRL|MXN|USD|reais|pesos)$/i.test(cell)) {
          moneyVal = cell;
        } else {
          nonSpecial.push(cell);
        }
      }
      name = String(nonSpecial[0] || '').trim();
      const rawOccPos = String(nonSpecial[1] || '').trim();
      occasion = rawOccPos ? (canonicalOccasionKey(rawOccPos) || rawOccPos) : '';
      obs = String(nonSpecial[2] || '').trim();
      if (name) vars.nome = name;
      if (rawOccPos) {
        vars.ocasiao = occasion;
        if (!vars.etapa) vars.etapa = rawOccPos;
      }
      if (obs) vars.obs = obs;
      if (moneyVal) {
        vars.valor_simulado = moneyVal;
        if (!obs) { obs = moneyVal; vars.obs = moneyVal; }
      }
      if (linkVal) {
        vars.link = linkVal;
        vars.checkout = linkVal;
        vars.checkout_url = linkVal;
        vars.url = linkVal;
      }
      for (let c = 3; c < nonSpecial.length; c++) {
        const val = String(nonSpecial[c] || '').trim();
        if (val) vars[`extra${c - 2}`] = val;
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

const SLUG_HUMAN_MAP = {
  simulou: 'sua simulação',
  simulacao: 'sua simulação',
  simulacao_planos: 'simulação de planos',
  simulacao_plano: 'simulação de plano',
  simulou_sem_gerar: 'simulação iniciada',
  abandono: 'carrinho em aberto',
  abandonou: 'etapa final',
  abandono_carrinho: 'carrinho em aberto',
  carrinho_abandonado: 'carrinho em aberto',
  checkout: 'checkout',
  checkout_abandonado: 'checkout em aberto',
  iniciou_checkout: 'checkout iniciado',
  checkout_pix: 'pagamento via Pix',
  pix_pendente: 'Pix pendente',
  pix_gerado: 'Pix gerado',
  boleto_pendente: 'boleto pendente',
  boleto_gerado: 'boleto gerado',
  pendente: 'pagamento pendente',
  pagamento_pendente: 'pagamento pendente',
  aguardando: 'aguardando confirmação',
  aguardando_pagamento: 'aguardando pagamento',
  processando: 'em processamento',
  processando_pagamento: 'pagamento em processamento',
  em_aberto: 'em aberto',
  pending: 'pagamento pendente',
  waiting_payment: 'aguardando pagamento',
  expirou: 'pagamento expirado',
  expirado: 'pagamento expirado',
  pix_expirado: 'Pix expirado',
  boleto_expirado: 'boleto vencido',
  boleto_vencido: 'boleto vencido',
  pagamento_expirado: 'pagamento expirado',
  pagamento_falhou: 'tentativa de pagamento',
  pagamento_recusado: 'pagamento recusado',
  deixou_de_pagar: 'pagamento pendente',
  vencido: 'vencido',
  recusado: 'pagamento recusado',
  cancelado: 'pedido cancelado',
  falhou: 'tentativa anterior',
  expired: 'expirado',
  failed: 'falhou',
  pos_venda: 'seu pedido',
  pago: 'pagamento confirmado',
  aprovado: 'pagamento aprovado',
  pagamento_aprovado: 'pagamento aprovado',
  compra_aprovada: 'compra aprovada',
  pedido_aprovado: 'pedido aprovado',
  venda_aprovada: 'pedido aprovado',
  paid: 'confirmado',
  approved: 'aprovado',
  nao_iniciado: 'etapa de finalização',
  nao_pago: 'pagamento em aberto',
  sem_pagamento: 'pagamento em aberto',
  gerou_pix: 'Pix gerado',
  aguardando_pix: 'aguardando Pix',
  pix_copia_e_cola: 'Pix Copia e Cola',
  cartao_recusado: 'cartão recusado',
  saldo_insuficiente: 'cartão não aprovado',
  reembolsado: 'pedido reembolsado',
  estornado: 'pedido estornado',
  chargeback: 'contestação',
  lead_quente: 'atendimento prioritário',
  lead_frio: 'atendimento',
  novo_lead: 'novo cadastro',
  pix: 'Pix',
  cartao: 'cartão',
  cartao_credito: 'cartão de crédito',
  credit_card: 'cartão de crédito',
  boleto: 'boleto',
};

const HUMANIZABLE_VAR_KEYS = new Set([
  'ocasiao', 'motivo', 'assunto', 'etapa', 'onde_parou', 'estagio', 'stage',
  'status', 'status_pagamento', 'payment_status', 'metodo_pagamento', 'payment_method',
  'evento', 'tipo', 'obs', 'observacao', 'detalhes',
]);

const NEVER_HUMANIZE_KEYS = new Set([
  'link', 'url', 'checkout', 'checkout_url', 'link_checkout', 'link_pagamento', 'payment_url', 'pix_link',
  'email', 'e_mail', 'correo', 'mail', 'documento', 'cpf', 'rfc', 'curp', 'dni', 'referencia', 'pedido',
  'order_ref', 'order_id', 'pix', 'pix_code', 'clabe', 'codigo', 'phone', 'telefone', 'numero',
]);

export function isPlaceholderVarValue(val) {
  const s = String(val ?? '').trim();
  if (!s) return true;
  return /^(-|--|—|n\/a|na|null|undefined|none|nil|vazio|sem_dados|\?)$/i.test(s);
}

export function humanizeVarValue(key, rawVal) {
  const s = String(rawVal ?? '').trim();
  if (isPlaceholderVarValue(s)) return '';
  const nk = normalizeKey(key);
  if (NEVER_HUMANIZE_KEYS.has(nk)) return s;
  if (/^https?:\/\//i.test(s) || s.includes('@')) return s;

  const exactSlug = s.toLowerCase().trim();
  if (SLUG_HUMAN_MAP[exactSlug]) return SLUG_HUMAN_MAP[exactSlug];

  const normVal = normalizeKey(s);
  if (HUMANIZABLE_VAR_KEYS.has(nk) && SLUG_HUMAN_MAP[normVal]) {
    return SLUG_HUMAN_MAP[normVal];
  }

  // Convert raw snake_case machine codes like "simulacao_especial_vip" -> "simulação especial vip"
  if ((HUMANIZABLE_VAR_KEYS.has(nk) || /^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(s)) && s.includes('_') && !/\s/.test(s)) {
    return s
      .replace(/_/g, ' ')
      .replace(/\bsimulacao\b/gi, 'simulação')
      .replace(/\bcartao\b/gi, 'cartão')
      .replace(/\bnao\b/gi, 'não')
      .replace(/\bconcluido\b/gi, 'concluído')
      .replace(/\bconfirmacao\b/gi, 'confirmação')
      .replace(/\bpix\b/gi, 'Pix')
      .trim();
  }
  return s;
}

export function splitIntoHumanBubbles(text, maxBubbles = 3) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  // Explicit divider "---" always splits cleanly
  if (/(?:^|\n)\s*---+\s*(?:\n|$)/.test(raw)) {
    const parts = raw.split(/(?:^|\n)\s*---+\s*(?:\n|$)/).map((p) => p.trim()).filter(Boolean);
    if (parts.length <= maxBubbles) return parts;
    return [...parts.slice(0, maxBubbles - 1), parts.slice(maxBubbles - 1).join('\n\n')];
  }
  const blocks = raw.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  if (blocks.length <= 1) return [raw];
  if (blocks.length <= maxBubbles) return blocks;
  // Merge middle blocks if more than maxBubbles paragraphs so greeting is #1, meat is #2, CTA/link is #3
  if (maxBubbles === 2) {
    return [blocks[0], blocks.slice(1).join('\n\n')];
  }
  return [
    blocks[0],
    blocks.slice(1, -1).join('\n\n'),
    blocks[blocks.length - 1],
  ];
}

export function cleanRenderedText(text) {
  return String(text || '')
    .split('\n')
    .map((line) =>
      line
        .replace(/\(\s*[-—]?\s*\)/g, '')
        .replace(/\[\s*[-—]?\s*\]/g, '')
        // Clean dangling prepositions (including chained ones) caused by empty variables right before punctuation
        .replace(/(?:\s+(?:no valor de|na etapa(?: de)?|em nome de|referente a|sobre))+\s*([,.;!?]|$)/gi, '$1')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\s+([,.;!?])/g, '$1')
        .replace(/,\s*,+/g, ',')
        .replace(/,\s*([.!?])/g, '$1')
        .replace(/(?<!\.)\.{2}(?!\.)/g, '.')
        .replace(/([(\[])\s+/g, '$1')
        // Lowercase mid-sentence greetings after comma ("Oi Diego, Boa noite!" -> "Oi Diego, boa noite!")
        .replace(/,\s+(Bom dia|Boa tarde|Boa noite|Buenos días|Buenas tardes|Buenas noches)\b/g, (_m, g) => `, ${g.charAt(0).toLowerCase()}${g.slice(1)}`)
        .replace(/^(Oi|Olá|Ola|Fala|Opa|Salve),?\s+([A-ZÀ-Ú][a-zà-úçãõéêíóôú]{1,22})\?(?=\s|$)/g, (m, g, n) => (
          /^(Tudo|Como|Beleza|Bora|Você|Voce|Quem|Qual|Onde)$/i.test(n) ? m : `${g} ${n}, tudo bem?`
        ))
        .replace(/^(Hola),?\s+([A-ZÀ-Ú][a-zà-úñáéíóú]{1,22})\?(?=\s|$)/g, (m, g, n) => (
          /^(Todo|Como|Cómo|Qué|Que)$/i.test(n) ? m : `${g} ${n}, ¿todo bien?`
        ))
        .replace(/^(Hey|Hi),?\s+([A-Z][a-z]{1,22})\?(?=\s|$)/g, (m, g, n) => (
          /^(There|All|How|What)$/i.test(n) ? m : `${g} ${n}!`
        ))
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

  const linkVal = String(
    vars.link || vars.checkout || vars.checkout_url || vars.url || vars.link_checkout || vars.link_pagamento || vars.payment_url || ''
  ).trim();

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
    link: linkVal,
    checkout: linkVal,
    checkout_url: linkVal,
    url: linkVal,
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
      const rawVal = lookup[key];
      const cleanVal = humanizeVarValue(key, rawVal);
      if (cleanVal) return cleanVal;
    }
    if (parts.length > 1) {
      const last = parts[parts.length - 1];
      const lastKey = normalizeKey(last);
      const KNOWN_EMPTY_VAR_KEYS = new Set([
        'valor_pedido', 'valor_simulado', 'referencia', 'clabe', 'email',
        'oferta', 'pedido', 'metodo_pagamento', 'status_pagamento', 'onde_parou', 'moeda',
        'link', 'checkout', 'checkout_url', 'url',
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
    { env: 'ANTHROPIC_API_KEY', provider: 'anthropic' },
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

function isPrivateIpAddress(ip) {
  const clean = String(ip || '').trim().toLowerCase();
  if (!clean) return true;
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80')) return true;
    if (clean.startsWith('::ffff:')) return isPrivateIpAddress(clean.slice(7));
    return false;
  }
  return true;
}

function decodeHtmlEntities(str) {
  const named = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    mdash: '—', ndash: '–', hellip: '...', bull: '•', middot: '·',
    copy: '©', reg: '®', trade: '™',
    aacute: 'á', aacuteU: 'Á', agrave: 'à', atilde: 'ã', acirc: 'â',
    eacute: 'é', ecirc: 'ê', iacute: 'í', oacute: 'ó', otilde: 'õ', ocirc: 'ô',
    uacute: 'ú', ccedil: 'ç', ntilde: 'ñ', iquest: '¿', iexcl: '¡',
  };
  return String(str || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ' ';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ' ';
    })
    .replace(/&([a-zA-Z]+);/g, (m, k) => {
      if (named[k]) return named[k];
      const low = k.toLowerCase();
      if (named[low]) return k[0] === k[0].toUpperCase() ? named[low].toUpperCase() : named[low];
      return m;
    });
}

function cleanTextFragment(s, maxLen = 240) {
  return decodeHtmlEntities(String(s || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function detectDominantLang(text) {
  const sample = ` ${String(text || '').toLowerCase()} `;
  let pt = 0;
  let es = 0;
  let en = 0;
  const ptTokens = [' você ', ' para ', ' com ', ' não ', ' seu ', ' sua ', ' mais ', ' pagamento ', ' pix ', ' simulação ', ' oferta ', ' acesso ', ' agora ', ' grátis ', ' garantia ', ' r$ ', ' whatsapp '];
  const esTokens = [' usted ', ' para ', ' con ', ' tu ', ' tus ', ' más ', ' pago ', ' préstamo ', ' crédito ', ' solicitud ', ' ahora ', ' gratis ', ' garantía ', ' mxn ', ' clabe ', ' spei ', ' pesos ', ' envía ', ' obtén '];
  const enTokens = [' the ', ' your ', ' with ', ' get ', ' now ', ' free ', ' order ', ' checkout ', ' payment ', ' access ', ' guarantee ', ' instant ', ' today ', ' start ', ' usd ', ' this ', ' for ', ' more '];
  for (const t of ptTokens) if (sample.includes(t)) pt += 1;
  for (const t of esTokens) if (sample.includes(t)) es += 1;
  for (const t of enTokens) if (sample.includes(t)) en += 1;
  if (/[ãõç]/.test(sample)) pt += 3;
  if (/[ñ¿¡]/.test(sample)) es += 3;
  if (es > pt && es >= en && es >= 2) return 'es';
  if (en > pt && en > es && en >= 2) return 'en';
  return 'pt-BR';
}

function extractMetaContent(html, attrName, attrVal) {
  const rx1 = new RegExp(`<meta[^>]*${attrName}=["']${attrVal}["'][^>]*content=["']([^"']+)["'][^>]*>`, 'i');
  const rx2 = new RegExp(`<meta[^>]*content=["']([^"']+)["'][^>]*${attrName}=["']${attrVal}["'][^>]*>`, 'i');
  const m = html.match(rx1) || html.match(rx2);
  return m ? cleanTextFragment(m[1], 360) : '';
}

function extractJsonLdSummary(html) {
  const out = [];
  const rx = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = rx.exec(html)) && out.length < 4) {
    try {
      const raw = JSON.parse(m[1].trim());
      const list = Array.isArray(raw) ? raw : (Array.isArray(raw['@graph']) ? raw['@graph'] : [raw]);
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const name = cleanTextFragment(item.name || item.headline || '', 140);
        const desc = cleanTextFragment(item.description || '', 260);
        const offer = Array.isArray(item.offers) ? item.offers[0] : item.offers;
        const price = offer?.price ? `${offer.priceCurrency || ''} ${offer.price}`.trim() : '';
        if (name || desc || price) {
          out.push([name, price ? `(${price})` : '', desc].filter(Boolean).join(' — '));
        }
      }
    } catch {}
  }
  return out.slice(0, 4);
}

function isPrivateOrMetaHost(hostname) {
  const h = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.)/.test(h)) return true;
  const m172 = /^172\.(\d+)\./.exec(h);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  if (h === '::1' || h === '::' || h.startsWith('::ffff:127.') || h.startsWith('::ffff:10.') || h.startsWith('::ffff:169.254.') || h.startsWith('::ffff:192.168.')) return true;
  if (/^(fc[0-9a-f]{2}:|fd[0-9a-f]{2}:|fe80:)/i.test(h)) return true;
  return false;
}

async function fetchLimitedText(url, headers, timeoutMs, maxBytes = 650000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let currentUrl = new URL(url);
    if (!['http:', 'https:'].includes(currentUrl.protocol) || isPrivateOrMetaHost(currentUrl.hostname)) {
      throw new Error('URL bloqueada por política SSRF.');
    }
    let res = null;
    for (let hop = 0; hop < 4; hop++) {
      res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers,
      });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get('location');
        if (!loc) throw new Error(`HTTP ${res.status}`);
        const nextUrl = new URL(loc, currentUrl);
        if (!['http:', 'https:'].includes(nextUrl.protocol) || isPrivateOrMetaHost(nextUrl.hostname)) {
          throw new Error('Redirecionamento bloqueado por política SSRF.');
        }
        try {
          const hopAddrs = await dns.lookup(nextUrl.hostname, { all: true });
          if (!hopAddrs.length || hopAddrs.some((a) => isPrivateIpAddress(a.address))) {
            throw new Error('Redirecionamento resolve para rede privada (bloqueado).');
          }
        } catch (dnsErr) {
          if (String(dnsErr?.message || '').includes('bloqueado')) throw dnsErr;
          throw new Error('Falha ao resolver host de redirecionamento.');
        }
        currentUrl = nextUrl;
        continue;
      }
      break;
    }
    if (!res || !res.ok) {
      throw new Error(`HTTP ${res ? res.status : 'erro'}`);
    }
    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    const reader = res.body?.getReader?.();
    let text = '';
    if (reader) {
      const dec = new TextDecoder('utf-8', { fatal: false });
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        text += dec.decode(value, { stream: true });
        if (received >= maxBytes) {
          try { await reader.cancel(); } catch {}
          break;
        }
      }
      text += dec.decode();
    } else {
      text = (await res.text()).slice(0, maxBytes);
    }
    return { text, contentType, finalUrl: res.url || url };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAndExtractPageBrief(rawUrl, timeoutMs = 13000) {
  const started = Date.now();
  let urlStr = String(rawUrl || '').trim();
  if (!urlStr) return { ok: false, error: 'Informe uma URL válida.' };
  if (!/^https?:\/\//i.test(urlStr)) urlStr = `https://${urlStr}`;

  let parsedUrl;
  try {
    parsedUrl = new URL(urlStr);
  } catch {
    return { ok: false, error: 'URL inválida. Use o formato https://exemplo.com/pagina' };
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    return { ok: false, error: 'Apenas URLs http:// ou https:// são permitidas.' };
  }
  const host = parsedUrl.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    (net.isIP(host) && isPrivateIpAddress(host))
  ) {
    return { ok: false, error: 'Endereço local ou privado bloqueado por segurança.' };
  }
  try {
    const addrs = await dns.lookup(host, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateIpAddress(a.address))) {
      return { ok: false, error: 'Host resolve para rede privada (bloqueado).' };
    }
  } catch {
    return { ok: false, error: `Não foi possível resolver o domínio "${host}".` };
  }

  const browserHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5',
    'Accept-Language': 'pt-BR,pt;q=0.9,es-MX;q=0.8,es;q=0.7,en;q=0.6',
    'Cache-Control': 'no-cache',
  };

  let fetched;
  let source = 'html';
  try {
    fetched = await fetchLimitedText(parsedUrl.toString(), browserHeaders, timeoutMs);
  } catch (err) {
    // Fallback via Jina Reader when direct fetch is blocked by Cloudflare/WAF
    try {
      const jina = await fetchLimitedText(`https://r.jina.ai/${parsedUrl.toString()}`, {
        'User-Agent': browserHeaders['User-Agent'],
        Accept: 'text/plain, text/markdown',
      }, 10000, 120000);
      const md = String(jina.text || '').trim();
      if (md.length >= 120) {
        const titleLine = (md.match(/^Title:\s*(.+)$/m)?.[1] || '').trim();
        const bodyClean = md.replace(/^Title:.*\n?/m, '').replace(/^URL Source:.*\n?/m, '').replace(/^Markdown Content:\s*/m, '').trim().slice(0, 4600);
        const prices = Array.from(new Set((bodyClean.match(/(?:R\$|MXN|USD|US\$|\$)\s?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?(?:\s?(?:MXN|BRL|USD|pesos|reais))?/gi) || []).map((p) => p.trim()))).slice(0, 10);
        return {
          ok: true,
          url: parsedUrl.toString(),
          finalUrl: parsedUrl.toString(),
          title: titleLine || host,
          siteName: host,
          description: bodyClean.slice(0, 260),
          headings: [],
          bullets: [],
          ctas: [],
          prices,
          jsonLd: [],
          text: bodyClean,
          language: detectDominantLang(`${titleLine} ${bodyClean}`),
          source: 'reader',
          charCount: bodyClean.length,
          fetchMs: Date.now() - started,
        };
      }
    } catch {}
    const reason = err?.name === 'AbortError' ? 'tempo limite esgotado' : (err?.message || 'falha na conexão');
    return { ok: false, error: `Não consegui ler "${host}" (${reason}).` };
  }

  const raw = String(fetched.text || '');
  const isPlain = fetched.contentType.includes('text/plain') || fetched.contentType.includes('application/json');
  if (isPlain) {
    const clean = raw.replace(/\s+/g, ' ').trim().slice(0, 4600);
    return {
      ok: true,
      url: parsedUrl.toString(),
      finalUrl: fetched.finalUrl,
      title: host,
      siteName: host,
      description: clean.slice(0, 260),
      headings: [],
      bullets: [],
      ctas: [],
      prices: [],
      jsonLd: [],
      text: clean,
      language: detectDominantLang(clean),
      source: 'plain',
      charCount: clean.length,
      fetchMs: Date.now() - started,
    };
  }

  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = cleanTextFragment(titleMatch ? titleMatch[1] : '', 180)
    || extractMetaContent(raw, 'property', 'og:title')
    || extractMetaContent(raw, 'name', 'twitter:title')
    || host;
  const siteName = extractMetaContent(raw, 'property', 'og:site_name') || host;
  const description = extractMetaContent(raw, 'name', 'description')
    || extractMetaContent(raw, 'property', 'og:description')
    || extractMetaContent(raw, 'name', 'twitter:description')
    || '';
  const jsonLd = extractJsonLdSummary(raw);

  // Strip non-content tags
  let bodyHtml = raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const headings = [];
  const seenH = new Set();
  const hRx = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let hm;
  while ((hm = hRx.exec(bodyHtml)) && headings.length < 18) {
    const t = cleanTextFragment(hm[1], 180);
    const k = t.toLowerCase();
    if (t.length >= 4 && !seenH.has(k)) {
      seenH.add(k);
      headings.push(t);
    }
  }

  const bullets = [];
  const seenB = new Set();
  const liRx = /<li[^>]*>([\s\S]*?)<\/li>/gi;
  let lm;
  while ((lm = liRx.exec(bodyHtml)) && bullets.length < 16) {
    const t = cleanTextFragment(lm[1], 180);
    const k = t.toLowerCase();
    if (t.length >= 8 && t.length <= 170 && !seenB.has(k)) {
      seenB.add(k);
      bullets.push(t);
    }
  }

  const ctas = [];
  const seenC = new Set();
  const ctaRx = /<(?:button|a)[^>]*>([\s\S]*?)<\/(?:button|a)>/gi;
  let cm;
  while ((cm = ctaRx.exec(bodyHtml)) && ctas.length < 10) {
    const t = cleanTextFragment(cm[1], 70);
    const k = t.toLowerCase();
    if (t.length >= 4 && t.length <= 55 && !seenC.has(k) && !/^(menu|login|entrar|fechar|home|início|contato|sobre|termos|privacidade)$/i.test(t)) {
      seenC.add(k);
      ctas.push(t);
    }
  }

  // Strip nav/footer for main body text
  const mainHtml = bodyHtml
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, ' ');
  let text = decodeHtmlEntities(
    mainHtml
      .replace(/<\/?(?:p|div|section|article|br|li|tr|h[1-6])[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length >= 3)
    .join('\n')
    .slice(0, 4400);

  // If SPA produced almost empty HTML, try rendered markdown via Jina Reader
  if (text.length < 280) {
    try {
      const jina = await fetchLimitedText(`https://r.jina.ai/${fetched.finalUrl || parsedUrl.toString()}`, {
        'User-Agent': browserHeaders['User-Agent'],
        Accept: 'text/plain, text/markdown',
      }, 9000, 120000);
      const md = String(jina.text || '').replace(/^Title:.*\n?/m, '').replace(/^URL Source:.*\n?/m, '').replace(/^Markdown Content:\s*/m, '').trim();
      if (md.length > text.length + 120) {
        text = md.slice(0, 4600);
        source = 'html+reader';
      }
    } catch {}
  }

  const pricePool = `${title} ${description} ${headings.join(' ')} ${text}`;
  const prices = Array.from(
    new Set(
      (pricePool.match(/(?:R\$|MXN|USD|US\$|\$)\s?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?(?:\s?(?:MXN|BRL|USD|pesos|reais))?/gi) || [])
        .map((p) => p.trim())
    )
  ).slice(0, 10);

  const lang = detectDominantLang(`${title} ${description} ${headings.slice(0, 5).join(' ')} ${text.slice(0, 1400)}`);

  return {
    ok: true,
    url: parsedUrl.toString(),
    finalUrl: fetched.finalUrl,
    title,
    siteName,
    description,
    headings,
    bullets,
    ctas,
    prices,
    jsonLd,
    text,
    language: lang,
    source,
    charCount: text.length,
    fetchMs: Date.now() - started,
  };
}

let pollinationsAnonCooldownUntil = 0;

async function callSingleFreeEndpoint({
  name,
  endpoint,
  model,
  systemPrompt,
  userPrompt,
  temperature = 0.75,
  maxTokens = 900,
  timeoutMs = 20000,
}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    const raw = await res.text();
    if (!res.ok) {
      if (name === 'pollinations' && (res.status === 402 || res.status === 429)) {
        const retryMatch = raw.match(/after\s+(\d+)\s*s/i) || raw.match(/wait\s+(\d+)\s*s/i);
        const waitSec = retryMatch ? Math.max(10, Math.min(60, Number(retryMatch[1]) + 2)) : 46;
        pollinationsAnonCooldownUntil = Date.now() + waitSec * 1000;
      }
      let detail = raw.slice(0, 200);
      try { detail = JSON.parse(raw)?.error?.message || detail; } catch {}
      return { ok: false, error: `${name} HTTP ${res.status}: ${detail}` };
    }
    const parsed = JSON.parse(raw);
    const text = String(parsed?.choices?.[0]?.message?.content || '').trim();
    const resolvedModel = String(parsed?.model || model || name).trim();
    if (name === 'pollinations') {
      pollinationsAnonCooldownUntil = Date.now() + 46000;
    }
    if (!text) return { ok: false, error: `${name} retornou resposta vazia` };
    return {
      ok: true,
      text,
      provider: 'free_auto',
      model: `${name}/${resolvedModel}`,
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    const msg = err?.name === 'AbortError'
      ? `${name} tempo limite excedido`
      : (err?.message || String(err));
    return { ok: false, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

async function callFreeAiPool({
  preferModel = 'auto-free-pool',
  systemPrompt,
  userPrompt,
  temperature = 0.78,
  maxTokens = 1000,
  timeoutMs = 24000,
}) {
  const candidates = [];
  const pollReady = Date.now() >= pollinationsAnonCooldownUntil;
  const pollSpec = {
    name: 'pollinations',
    endpoint: 'https://text.pollinations.ai/openai',
    model: 'openai-fast',
  };
  const apiFreeSpec = {
    name: 'apiaifree',
    endpoint: 'https://api.apiaifree.com/v1/chat/completions',
    model: 'free-ai',
  };

  if (preferModel === 'apiaifree/free-ai') {
    candidates.push(apiFreeSpec);
    if (pollReady) candidates.push(pollSpec);
  } else if (preferModel === 'pollinations/gpt-6-luna') {
    if (pollReady) candidates.push(pollSpec);
    candidates.push(apiFreeSpec);
  } else {
    // Auto pool: prefer Pollinations (GPT-6 Luna) when cooldown is ready; instant fallback to ApiAiFree (no 45s cooldown)
    if (pollReady) candidates.push(pollSpec);
    candidates.push(apiFreeSpec);
  }

  const errors = [];
  const perAttemptMs = Math.max(10000, Math.min(timeoutMs, 22000));
  for (const cand of candidates) {
    const res = await callSingleFreeEndpoint({
      ...cand,
      systemPrompt,
      userPrompt,
      temperature,
      maxTokens,
      timeoutMs: perAttemptMs,
    });
    if (res.ok) return res;
    errors.push(res.error);
  }
  return { ok: false, error: errors.join(' | ') || 'Pool gratuito temporariamente indisponível' };
}

function normalizeMustacheVars(text, knownVars = []) {
  let out = String(text || '');
  if (!out) return out;
  const known = new Set([
    'primeiro_nome',
    'nome',
    'saudacao',
    'ocasiao',
    'valor_simulado',
    'valor_pedido',
    'oferta',
    'etapa',
    'onde_parou',
    'email',
    'documento',
    'referencia',
    'obs',
    'clabe',
    'pix',
    'link',
    'checkout',
    'checkout_url',
    'url',
    'produto',
    'metodo_pagamento',
    'status_pagamento',
    ...(Array.isArray(knownVars) ? knownVars.map((v) => String(v || '').replace(/[{}]/g, '').trim().toLowerCase()) : []),
  ]);
  // Fix single-brace variable mistakes like {primeiro_nome} or {valor_pedido|seu pedido} -> {{...}}
  // without touching valid spintax like {Oi|Olá|Fala}
  out = out.replace(/(?<!\{)\{([a-zA-Z_][a-zA-Z0-9_]*(?:\|[^\{\}\n]{1,40})?)\}(?!\})/g, (match, inner) => {
    const firstKey = inner.split('|')[0].trim().toLowerCase();
    if (known.has(firstKey)) {
      return `{{${inner}}}`;
    }
    return match;
  });
  // Fix awkward greeting punctuation like "{Oi|Olá}, {{primeiro_nome|tudo bem}}?" -> "{Oi|Olá} {{primeiro_nome}}! {Tudo bem|Tudo certo}?"
  out = out.replace(
    /(^|\n)(\s*(?:\{[^{}\n]*\|[^{}\n]*\}|Oi|Olá|Ola|Fala|Opa|Salve))[,\s]+\{\{\s*primeiro_nome\s*\|\s*tudo\s+(?:bem|certo)\s*\}\}\s*\?/gim,
    '$1$2 {{primeiro_nome}}! {Tudo bem|Tudo certo}?'
  );
  out = out.replace(
    /(^|\n)(\s*(?:\{[^{}\n]*\|[^{}\n]*\}|Hola|Qué tal|Que tal))[,\s]+\{\{\s*primeiro_nome\s*\|\s*todo\s+bien\s*\}\}\s*\?/gim,
    '$1$2 {{primeiro_nome}}! {¿Todo bien|¿Cómo estás}?'
  );
  out = out.replace(
    /(^|\n)(\s*(?:\{[^{}\n]*\|[^{}\n]*\}|Oi|Olá|Ola|Fala|Opa|Salve|Hola|Hey|Hi))[,\s]+\{\{\s*primeiro_nome\s*\}\}\s*\?/gim,
    '$1$2 {{primeiro_nome}}!'
  );
  // Remove stray trailing closing braces occasionally appended by open models (e.g. "ajudar?}}")
  out = out.replace(/([.!?…])\s*\}{1,2}\s*$/g, '$1');
  return out;
}

async function callAiCompletion({
  aiConfig,
  systemPrompt,
  userPrompt,
  temperature = 0.75,
  maxTokens = 650,
  timeoutMs = 20000,
  jsonMode = false,
}) {
  if (aiConfig?.provider === 'free_auto') {
    return callFreeAiPool({
      preferModel: aiConfig.model || 'auto-free-pool',
      systemPrompt,
      userPrompt,
      temperature,
      maxTokens,
      timeoutMs,
    });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  const prov = aiConfig.provider;
  const model = aiConfig.model;

  try {
    let text = '';
    if (prov === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const genConfig = {
        temperature,
        maxOutputTokens: maxTokens,
      };
      if (jsonMode) genConfig.responseMimeType = 'application/json';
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
          generationConfig: genConfig,
        }),
      });
      const raw = await res.text();
      if (!res.ok) {
        let detail = raw.slice(0, 240);
        try { detail = JSON.parse(raw)?.error?.message || detail; } catch {}
        return { ok: false, error: `Gemini HTTP ${res.status}: ${detail}` };
      }
      const parsed = JSON.parse(raw);
      const parts = parsed?.candidates?.[0]?.content?.parts || [];
      text = parts.map((p) => p.text || '').join('').trim();
    } else if (prov === 'anthropic') {
      const endpoint = aiConfig.baseUrl || AI_PROVIDERS.anthropic.baseUrl;
      const res = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': aiConfig.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          temperature,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
      });
      const raw = await res.text();
      if (!res.ok) {
        let detail = raw.slice(0, 240);
        try { detail = JSON.parse(raw)?.error?.message || detail; } catch {}
        return { ok: false, error: `Anthropic HTTP ${res.status}: ${detail}` };
      }
      const parsed = JSON.parse(raw);
      const blocks = Array.isArray(parsed?.content) ? parsed.content : [];
      text = blocks.filter((b) => b.type === 'text').map((b) => b.text || '').join('').trim();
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
      const isNewOpenAi = prov === 'openai' && /^(?:gpt-[56]|o[134])/i.test(model);
      const payload = {
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      };
      if (isNewOpenAi) {
        payload.max_completion_tokens = maxTokens;
      } else {
        payload.temperature = temperature;
        payload.max_tokens = maxTokens;
      }
      if (jsonMode && (prov === 'openai' || prov === 'groq')) {
        payload.response_format = { type: 'json_object' };
      }
      const res = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers,
        body: JSON.stringify(payload),
      });
      const raw = await res.text();
      if (!res.ok) {
        let detail = raw.slice(0, 240);
        try { detail = JSON.parse(raw)?.error?.message || detail; } catch {}
        return { ok: false, error: `${prov} HTTP ${res.status}: ${detail}` };
      }
      const parsed = JSON.parse(raw);
      text = String(parsed?.choices?.[0]?.message?.content || '').trim();
    }

    if (!text) return { ok: false, error: 'IA retornou resposta vazia' };
    return { ok: true, text, provider: prov, model, latencyMs: Date.now() - started };
  } catch (err) {
    const msg = err?.name === 'AbortError'
      ? `Tempo limite da IA excedido (${Math.round(timeoutMs / 1000)}s)`
      : (err?.message || String(err));
    return { ok: false, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

function escapeRawNewlinesInJsonStrings(str) {
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (esc) {
      out += ch;
      esc = false;
      continue;
    }
    if (ch === '\\' && inStr) {
      out += ch;
      esc = true;
      continue;
    }
    if (ch === '"') {
      inStr = !inStr;
      out += ch;
      continue;
    }
    if (inStr) {
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') { continue; }
      if (ch === '\t') { out += '\\t'; continue; }
    }
    out += ch;
  }
  return out;
}

function parseJsonLoose(raw) {
  let s = String(raw || '').trim();
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) s = fenced[1].trim();
  const firstBrace = s.indexOf('{');
  const lastBrace = s.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    s = s.slice(firstBrace, lastBrace + 1);
  }
  try {
    return JSON.parse(s);
  } catch {
    const repaired = escapeRawNewlinesInJsonStrings(s).replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(repaired);
  }
}

function normalizeDestinationLink(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\{\{\s*[a-zA-Z0-9_|]+\s*\}\}$/.test(s)) return s;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(s)) return `https://${s}`;
  return '';
}

function resolveEffectiveCopyLink({ includeLink = false, destinationUrl = '', pageBrief = null, availableVars = [], sampleLead = null } = {}) {
  if (!includeLink) return '';
  const explicit = normalizeDestinationLink(destinationUrl);
  if (explicit) return explicit;
  const sampleHasLink = Boolean(
    sampleLead && typeof sampleLead === 'object' &&
    (sampleLead.link || sampleLead.checkout || sampleLead.checkout_url || sampleLead.url || sampleLead.link_pagamento)
  );
  const varsLower = new Set(
    (Array.isArray(availableVars) ? availableVars : [])
      .map((v) => String(v || '').replace(/[{}]/g, '').trim().toLowerCase())
  );
  const hasRealLinkCol = sampleHasLink || (
    !sampleLead && (varsLower.has('link') || varsLower.has('checkout') || varsLower.has('checkout_url') || varsLower.has('url'))
  );
  if (hasRealLinkCol) {
    return '{{link}}';
  }
  const pageUrl = normalizeDestinationLink(pageBrief?.url || '');
  if (pageUrl) return pageUrl;
  if (varsLower.has('link') || varsLower.has('checkout') || varsLower.has('checkout_url') || varsLower.has('url')) {
    return '{{link}}';
  }
  return '';
}

function ensureDestinationLinkInCopy(copy, effectiveLink, { occasion = 'default', language = 'pt-BR', style = 'direto_conversao' } = {}) {
  const text = String(copy || '').trim();
  const link = String(effectiveLink || '').trim();
  if (!text || !link) return text;
  if (occasion === 'pos_venda') return text;
  if (text.includes(link)) return text;
  if (link === '{{link}}' && /\{\{\s*(?:link|checkout|checkout_url|url)\b/i.test(text)) return text;
  if (style === 'audio_roteiro') {
    return `${text}\n\n${link}`;
  }
  const leadIn = language === 'es'
    ? 'Aquí tienes el enlace directo:'
    : language === 'en'
      ? 'Here is the direct link:'
      : 'Segue o link direto:';
  return `${text}\n\n${leadIn} ${link}`;
}

function preserveUrlsInRewrite(baseMessage, rewritten) {
  const out = String(rewritten || '').trim();
  if (!out) return out;
  const baseUrls = Array.from(new Set(String(baseMessage || '').match(/https?:\/\/[^\s<>"')]+/gi) || []))
    .map((u) => u.replace(/[.,;!?]+$/, ''));
  if (!baseUrls.length) return out;
  const missing = baseUrls.filter((u) => !out.includes(u));
  if (!missing.length) return out;
  return `${out}\n\n${missing.join('\n')}`;
}

export function buildSmartHeuristicCopy({
  pageBrief = null,
  userBrief = '',
  occasion = 'default',
  mode = 'single',
  style = 'direto_conversao',
  language = 'auto',
  availableVars = [],
  sampleLead = null,
  includeLink = false,
  destinationUrl = '',
}) {
  const varsSet = new Set((availableVars || []).map((v) => String(v || '').replace(/[{}]/g, '').trim().toLowerCase()));
  const sampleText = sampleLead && typeof sampleLead === 'object' ? Object.values(sampleLead).join(' ') : '';
  let lang = language;
  if (!lang || lang === 'auto') {
    lang = detectDominantLang(`${userBrief || ''} ${pageBrief?.title || ''} ${pageBrief?.description || ''} ${(pageBrief?.text || '').slice(0, 800)} ${sampleText}`);
  }

  const rawTitle = String(pageBrief?.title || pageBrief?.siteName || '').split(/[|\-–—]/)[0].trim();
  const offerName = rawTitle.length >= 3 && rawTitle.length <= 65
    ? rawTitle
    : (varsSet.has('oferta') ? '{{oferta|sua oferta}}' : (lang === 'es' ? 'tu solicitud' : lang === 'en' ? 'your request' : 'sua oferta'));

  const firstHeading = (pageBrief?.headings || []).find((h) => h.length >= 12 && h.length <= 130 && h.toLowerCase() !== rawTitle.toLowerCase()) || '';
  const desc = String(pageBrief?.description || '').trim();
  const bestHook = String(userBrief || '').trim().split(/\r?\n/)[0]?.slice(0, 170)
    || firstHeading
    || desc.slice(0, 160)
    || '';
  const topBullets = (pageBrief?.bullets || []).filter((b) => b.length >= 12 && b.length <= 115).slice(0, 2);
  const detectedPrice = (pageBrief?.prices || [])[0] || '';

  const valSim = varsSet.has('valor_simulado') ? '{{valor_simulado}}' : (detectedPrice || (lang === 'es' ? 'tu simulación' : 'sua simulação'));
  const valPed = varsSet.has('valor_pedido')
    ? '{{valor_pedido|valor_simulado}}'
    : (varsSet.has('valor_simulado') ? '{{valor_simulado}}' : (detectedPrice || (lang === 'es' ? 'tu pedido' : 'seu pedido')));
  const stageVar = varsSet.has('onde_parou') ? '{{onde_parou}}' : (varsSet.has('etapa') ? '{{etapa}}' : '');
  const isAudio = style === 'audio_roteiro';
  const isShort = style === 'curto_impacto';
  const isUrgent = style === 'urgencia_escassez';

  const benefitSentence = (() => {
    if (topBullets.length >= 2) {
      return lang === 'es'
        ? `Incluye ${topBullets[0].toLowerCase()} y ${topBullets[1].toLowerCase()}.`
        : lang === 'en'
          ? `It includes ${topBullets[0]} and ${topBullets[1]}.`
          : `Você já garante ${topBullets[0].toLowerCase()} e ${topBullets[1].toLowerCase()}.`;
    }
    if (bestHook) return bestHook.endsWith('.') ? bestHook : `${bestHook}.`;
    return '';
  })();

  function compose(occ) {
    if (lang === 'es') {
      const open = isAudio
        ? `{Hola|Qué tal} {{primeiro_nome|amigo}}, {{saudacao}}... te hablo rápido por tu registro en ${offerName}.`
        : `{Hola|Qué tal} {{primeiro_nome|todo bien}}, {{saudacao}}!`;
      if (occ === 'simulou') {
        if (isShort) return `${open}\nVi que dejaste tu simulación en ${offerName} (${valSim}) sin terminar${stageVar ? ` en ${stageVar}` : ''}. ${benefitSentence}\n¿Quieres que te ayude a activarlo ahora mismo?`;
        if (isAudio) return `${open} Vi aquí en el sistema que avanzaste con ${valSim}${stageVar ? ` y te quedaste en ${stageVar}` : ''}... ${benefitSentence} Si te trabaste en algún paso o tienes alguna duda, dime por aquí y lo destrabamos en dos minutos, ¿vale?`;
        return `${open}\n\nVi que iniciaste tu simulación en *${offerName}* (${valSim})${stageVar ? ` y te detuviste en ${stageVar}` : ''}.\n${benefitSentence ? `\n${benefitSentence}\n` : ''}\n${isUrgent ? 'Tu condición sigue disponible hoy, pero puede cerrar en cualquier momento.' : 'A veces falta solo un detalle para liberar todo sin fricción.'}\n\n¿Te ayudo a terminarlo ahora o te quedó alguna duda puntual?`;
      }
      if (occ === 'pendente') {
        if (isShort) return `${open}\nTu pago de ${valPed} en ${offerName} sigue pendiente. ${isUrgent ? 'Aún está a tiempo de liberarse hoy.' : ''}\n¿Necesitas que te reenvíe los datos ahora?`;
        if (isAudio) return `${open} Solo para avisarte que tu pago de ${valPed} todavía aparece como pendiente aquí... ${benefitSentence} Si necesitas que te reenvíe los datos o prefieres confirmar cómo concluirlo rápido, solo respóndeme este audio.`;
        return `${open}\n\nNoté que tu pago de *${valPed}* en *${offerName}* todavía figura como pendiente.\n${benefitSentence ? `\nEn cuanto se confirme, liberas todo de inmediato: ${benefitSentence}\n` : ''}\n${isUrgent ? 'Para no perder tu lugar ni dejar que venza el código, vale concluir hoy.' : 'Si tuviste algún problema al pagar, te ayudo en segundos.'}\n\n¿Quieres que te reenvíe los datos de pago ahora?`;
      }
      if (occ === 'expirou') {
        if (isAudio) return `${open} Tu código anterior de ${valPed} venció antes de confirmarse... pero todavía puedo generarte uno nuevo ahora mismo para que no pierdas lo de ${offerName}. ¿Te lo mando?`;
        return `${open}\n\nTu pago anterior de *${valPed}* en *${offerName}* expiró antes de completarse.\n${benefitSentence ? `\n${benefitSentence}\n` : ''}\nSi todavía quieres activarlo, te genero un nuevo acceso en segundos.\n\n¿Te lo envío ahora?`;
      }
      if (occ === 'pos_venda') {
        if (isAudio) return `${open} Confirmado aquí tu acceso a ${offerName}... ya quedó todo liberado. Cualquier cosa que necesites en tus primeros pasos, mándame mensaje aquí directo.`;
        return `${open}\n\n¡Confirmado! Tu acceso en *${offerName}* (${valPed}) ya está activo.\n${benefitSentence ? `\n${benefitSentence}\n` : ''}\n¿Pudiste entrar sin problema o quieres que te guíe en el primer paso?`;
      }
      if (isAudio) return `${open} ${benefitSentence} Quería saber si ya pudiste revisar todo o si prefieres que te ayude a avanzar hoy mismo.`;
      return `${open}\n\nTe escribo sobre *${offerName}*${detectedPrice ? ` (${detectedPrice})` : ''}.\n${benefitSentence ? `\n${benefitSentence}\n` : ''}\n¿Quieres que te muestre cómo avanzar ahora en menos de 2 minutos?`;
    }

    if (lang === 'en') {
      const open = `{Hey|Hi} {{primeiro_nome|there}}!`;
      if (occ === 'pendente') return `${open}\n\nI saw your ${valPed} payment for *${offerName}* is still pending.${benefitSentence ? `\n${benefitSentence}` : ''}\n\nWant me to resend the checkout details so you can unlock access right away?`;
      if (occ === 'expirou') return `${open}\n\nYour previous ${valPed} link for *${offerName}* expired before completing.${benefitSentence ? `\n${benefitSentence}` : ''}\n\nShould I generate a fresh one for you now?`;
      if (occ === 'pos_venda') return `${open}\n\nYour access to *${offerName}* is confirmed and live. Need any help with your first step?`;
      return `${open}\n\nNoticed you checked out *${offerName}* (${valSim}) and stopped right before finishing.${benefitSentence ? `\n${benefitSentence}` : ''}\n\nWas there any quick question holding you back, or should I help you finish now?`;
    }

    // Português (BR)
    const open = isAudio
      ? `{Oi|Fala|Opa} {{primeiro_nome}}, {{saudacao}}... tô te mandando esse áudio rapidinho por conta do seu registro em ${offerName}.`
      : `{Oi|Fala|Opa} {{primeiro_nome}}, {{saudacao}}!`;
    if (occ === 'simulou') {
      if (isShort) {
        return `${open}\nVi que você avançou em *${offerName}* (${valSim})${stageVar ? ` e travou em ${stageVar}` : ''}. ${benefitSentence}\nQuer que eu te ajude a finalizar agora em 1 minuto?`;
      }
      if (isAudio) {
        return `${open} Vi aqui que você simulou ${valSim}${stageVar ? ` e parou ali na parte de ${stageVar}` : ''}... ${benefitSentence} Às vezes falta só um detalhe pra destravar tudo na hora. Me responde aqui se ficou alguma dúvida ou se quer que eu já libere pra você hoje.`;
      }
      return `${open}\n\nVi que você iniciou em *${offerName}* (${valSim})${stageVar ? ` e parou na etapa ${stageVar}` : ''}.\n${benefitSentence ? `\n${benefitSentence}\n` : ''}\n${isUrgent ? 'Essa condição ainda está ativa agora, mas pode sair do ar a qualquer momento.' : 'Normalmente quando alguém para nesse ponto é só uma dúvida rápida ou detalhe na finalização.'}\n\nQuer que eu destrave seu acesso agora ou ficou alguma dúvida específica?`;
    }
    if (occ === 'pendente') {
      if (isShort) {
        return `${open}\nSeu pagamento de *${valPed}* em *${offerName}* ainda está em aberto. ${isUrgent ? 'Ainda dá tempo de liberar hoje na hora.' : ''}\nQuer que eu reenvie o Pix/link aqui?`;
      }
      if (isAudio) {
        return `${open} Só te dando um toque porque o seu pagamento de ${valPed} ainda aparece como pendente aqui no sistema... ${benefitSentence} Assim que compensar já libera automático. Se o código tiver dado erro ou quiser que eu reenvie aqui, só me dar um ok.`;
      }
      return `${open}\n\nSeu pagamento de *${valPed}* em *${offerName}* ainda aparece em aberto aqui.\n${benefitSentence ? `\nAssim que confirmar, já entra no ar: ${benefitSentence}\n` : ''}\n${isUrgent ? 'Pra não deixar o código vencer e perder a condição, consigo te ajudar a concluir agora.' : 'Se o banco travou ou fechou a tela antes de copiar o código, te mando aqui em segundos.'}\n\nQuer que eu reenvie o código agora?`;
    }
    if (occ === 'expirou') {
      if (isAudio) {
        return `${open} Vi que o seu código anterior de ${valPed} acabou expirando antes de confirmar... mas ainda consigo gerar um novo agora pra você não perder o que viu em ${offerName}. Quer que eu já mande aqui?`;
      }
      return `${open}\n\nSeu pagamento anterior de *${valPed}* em *${offerName}* expirou antes de concluir.\n${benefitSentence ? `\n${benefitSentence}\n` : ''}\nSe ainda fizer sentido pra você ativar hoje, gero um novo código atualizado em segundos.\n\nPosso mandar agora?`;
    }
    if (occ === 'pos_venda') {
      if (isAudio) {
        return `${open} Passando só pra confirmar que o seu acesso em ${offerName} já está ativo e rodando certinho... qualquer detalhe que precisar nesses primeiros passos, pode me chamar direto aqui.`;
      }
      return `${open}\n\nTudo confirmado por aqui — seu acesso em *${offerName}* (${valPed}) já está liberado!\n${benefitSentence ? `\n${benefitSentence}\n` : ''}\nJá conseguiu acessar tranquilo ou quer que eu te passe o atalho pra começar mais rápido?`;
    }
    if (isShort) {
      return `${open}\nSobre *${offerName}*${detectedPrice ? ` (${detectedPrice})` : ''}: ${benefitSentence || 'já está disponível para ativação imediata.'}\nQuer que eu te mostre como ativar agora?`;
    }
    if (isAudio) {
      return `${open} ${benefitSentence} Queria ver com você se já deu uma olhada ou se prefere que eu te ajude a colocar isso pra rodar hoje mesmo.`;
    }
    return `${open}\n\nTô te chamando sobre *${offerName}*${detectedPrice ? ` (${detectedPrice})` : ''}.\n${benefitSentence ? `\n${benefitSentence}\n` : ''}\n${isUrgent ? 'A condição atual segue liberada hoje.' : 'Se quiser, te passo tudo mastigado pra você começar ainda hoje.'}\n\nFaz sentido pra você avançar agora?`;
  }

  const summary = pageBrief?.ok
    ? `Página lida (${pageBrief.source}): "${pageBrief.title}"${detectedPrice ? ` · valor detectado: ${detectedPrice}` : ''}.`
    : 'Copy estruturada a partir do seu briefing.';

  const effectiveLink = resolveEffectiveCopyLink({ includeLink, destinationUrl, pageBrief, availableVars, sampleLead });
  const finalizeOcc = (occ, txt) => ensureDestinationLinkInCopy(txt, effectiveLink, { occasion: occ, language: lang, style });

  if (mode === 'all') {
    const templates = {
      default: finalizeOcc('default', compose('default')),
      simulou: finalizeOcc('simulou', compose('simulou')),
      pendente: finalizeOcc('pendente', compose('pendente')),
      expirou: finalizeOcc('expirou', compose('expirou')),
      pos_venda: finalizeOcc('pos_venda', compose('pos_venda')),
    };
    return {
      ok: true,
      mode: 'all',
      occasion,
      summary,
      templates,
      copy: templates[occasion] || templates.default,
      effectiveLink,
      language: lang,
      style,
      provider: 'local-reader',
      model: 'leitor-inteligente',
      localEngine: true,
      latencyMs: pageBrief?.fetchMs || 15,
    };
  }

  return {
    ok: true,
    mode: 'single',
    occasion,
    summary,
    copy: finalizeOcc(occasion, compose(occasion)),
    effectiveLink,
    language: lang,
    style,
    provider: 'local-reader',
    model: 'leitor-inteligente',
    localEngine: true,
    latencyMs: pageBrief?.fetchMs || 15,
  };
}

export async function generateCampaignCopyWithAI({
  aiConfig,
  pageBrief = null,
  userBrief = '',
  niche = 'auto',
  occasion = 'default',
  mode = 'single',
  style = 'direto_conversao',
  language = 'auto',
  availableVars = [],
  sampleLead = null,
  currentCopy = '',
  includeLink = false,
  destinationUrl = '',
  timeoutMs = 34000,
}) {
  if (!isAiConfigRunnable(aiConfig)) {
    return { ok: false, error: 'IA não configurada. Conecte uma chave de IA ou ative sua cota.' };
  }

  const styleObj = COPY_STYLES[style] || COPY_STYLES.direto_conversao;
  const nicheObj = NICHE_PRESETS[niche] || NICHE_PRESETS.auto;
  const cleanVars = Array.from(
    new Set(
      (Array.isArray(availableVars) ? availableVars : [])
        .map((v) => String(v || '').replace(/[{}]/g, '').trim())
        .filter((v) => v && !['phone', 'telefone', 'numero'].includes(v.toLowerCase()))
    )
  ).slice(0, 18);

  const sampleContextText = sampleLead && typeof sampleLead === 'object'
    ? Object.entries(sampleLead)
        .filter(([k]) => !['phone', 'telefone', 'numero'].includes(k.toLowerCase()))
        .map(([k, v]) => [k, humanizeVarValue(k, v)])
        .filter(([, hv]) => Boolean(hv))
        .map(([k, hv]) => `${k}=${String(hv).slice(0, 80)}`)
        .join(' | ')
    : '';

  // Resolve target language automatically if 'auto'
  let targetLang = language;
  if (!targetLang || targetLang === 'auto') {
    const langSeed = `${userBrief || ''} ${pageBrief?.title || ''} ${pageBrief?.description || ''} ${(pageBrief?.text || '').slice(0, 800)} ${sampleContextText}`;
    targetLang = detectDominantLang(langSeed);
  }
  const langInstruction = targetLang === 'es'
    ? 'Español natural de México/LATAM (cercano, humano, sin sonar robot ni traductor).'
    : targetLang === 'en'
      ? 'Natural conversational English for WhatsApp (direct, human, high-converting).'
      : 'Português do Brasil natural de WhatsApp (humano, direto, persuasivo, zero robotização).';

  const briefParts = [];
  if (pageBrief && pageBrief.ok) {
    briefParts.push(`=== PÁGINA / OFERTA LIDA (${pageBrief.url}) ===`);
    if (pageBrief.title) briefParts.push(`Título: ${pageBrief.title}`);
    if (pageBrief.siteName) briefParts.push(`Marca/Site: ${pageBrief.siteName}`);
    if (pageBrief.description) briefParts.push(`Descrição: ${pageBrief.description}`);
    if (pageBrief.prices?.length) briefParts.push(`Valores/Preços encontrados: ${pageBrief.prices.join(' | ')}`);
    if (pageBrief.headings?.length) briefParts.push(`Manchetes/Seções:\n- ${pageBrief.headings.slice(0, 12).join('\n- ')}`);
    if (pageBrief.bullets?.length) briefParts.push(`Benefícios/Pontos:\n- ${pageBrief.bullets.slice(0, 12).join('\n- ')}`);
    if (pageBrief.ctas?.length) briefParts.push(`CTAs da página: ${pageBrief.ctas.slice(0, 6).join(' | ')}`);
    if (pageBrief.jsonLd?.length) briefParts.push(`Dados estruturados:\n- ${pageBrief.jsonLd.join('\n- ')}`);
    if (pageBrief.text) briefParts.push(`Conteúdo principal extraído:\n${pageBrief.text.slice(0, 3400)}`);
  }
  if (String(userBrief || '').trim()) {
    briefParts.push(`=== CONTEXTO / INSTRUÇÕES DO OPERADOR ===\n${String(userBrief).trim().slice(0, 2600)}`);
  }
  if (!briefParts.length && String(currentCopy || '').trim()) {
    briefParts.push(`=== TEXTO ATUAL PARA TURBINAR ===\n${String(currentCopy).trim().slice(0, 1200)}`);
  }

  const occGuides = {
    default: 'Abordagem geral de alta conversão baseada na oferta para leads sem estágio específico.',
    simulou: 'Lead que SIMULOU / iniciou cadastro ou carrinho na oferta, mas parou antes de gerar o pagamento. Reacenda o interesse citando o benefício real da página + o valor/etapa onde parou e puxe resposta.',
    pendente: 'Lead que JÁ GEROU o pagamento (Pix / SPEI / pedido), mas ainda não concluiu. Ajude a destravar agora com clareza, segurança e senso de conclusão rápida.',
    expirou: 'Lead cujo pagamento/link EXPIROU antes de pagar. Retome sem pressão agressiva, lembre o benefício real que ele ia garantir e ofereça gerar um novo acesso/pagamento em segundos.',
    pos_venda: 'Cliente que JÁ PAGOU / APROVOU. Boas-vindas com autoridade, confirmação de ativação e abertura natural para suporte ou próximo passo/upsell.',
  };

  const isAll = mode === 'all';
  const occKey = String(occasion || 'default').trim().toLowerCase() || 'default';
  const currentOccDesc = occGuides[occKey] || `Lead na ocasião "${occKey}". Crie copy sob medida para esse momento exato do funil.`;
  const effectiveLink = resolveEffectiveCopyLink({ includeLink, destinationUrl, pageBrief, availableVars: cleanVars, sampleLead });

  const linkRule = effectiveLink
    ? (style === 'audio_roteiro'
        ? `8. LINK DE DESTINO / CHECKOUT: escreva o roteiro falado natural SEM ler URL em voz alta, e coloque EXATAMENTE "${effectiveLink}" isolado na última linha (separado por uma linha em branco) — o Dispatch envia esse link clicável logo abaixo do áudio. Não altere nem invente outro link.`
        : `8. LINK DE DESTINO / CHECKOUT OBRIGATÓRIO: inclua EXATAMENTE "${effectiveLink}" no fechamento/CTA da mensagem (para default, simulou, pendente e expirou) de forma natural, levando o cliente a clicar para concluir ou ver a oferta. NUNCA altere, encurte ou invente outro link.`)
    : '8. NÃO inclua links/URLs inventados; foque em puxar a resposta direta do cliente no WhatsApp.';

  const systemPrompt = [
    'Você é um copywriter sênior de resposta direta (Direct Response) especialista em fechamento X1 no WhatsApp.',
    'Sua missão é transformar o conteúdo real de uma página/oferta (ou briefing) em mensagens de WhatsApp que realmente geram RESPOSTA e VENDA — com ritmo de conversa humana de 1-para-1, zero cara de robô, zero tom de SAC ou panfleto.',
    '',
    `Idioma obrigatório das copys: ${langInstruction}`,
    `Nicho / Mercado (${nicheObj.label}): ${nicheObj.strategy}`,
    `Estilo escolhido (${styleObj.label}): ${styleObj.guide}`,
    '',
    'ARQUITETURA DE PERSUASÃO X1 (aplique com naturalidade, sem rótulos):',
    '- Abertura limpa e real: NUNCA use ponto de interrogação logo após {{primeiro_nome}} (ex.: NUNCA escreva "Oi, {{primeiro_nome|tudo bem}}?" porque quando entra o nome vira "Oi, Ana?"). Use sempre "{Oi|Fala|Opa} {{primeiro_nome}}, {{saudacao}}!" ou "{Oi|Olá} {{primeiro_nome}}! {Tudo certo|Tudo bem}?".',
    '- Gancho (Pattern Interrupt): vá direto ao ponto conectando a dor, desejo ou etapa real do lead com um detalhe concreto da oferta (não recite ficha técnica como um catálogo).',
    '- Benefício tangível + Quebra de objeção: mostre em 1 ou 2 linhas curtas o resultado prático ou o alívio real que a oferta entrega e tire o principal atrito (tempo, complexidade, segurança ou código vencido).',
    '- Micro-CTA irresistível: feche com 1 pergunta curta, fechada ou binária, fácil de responder com 1 palavra no celular.',
    '',
    'EXEMPLO DE CONTRASTE (APRENDA A DIFERENÇA):',
    '✗ RUIM (tom de SAC / panfleto — NUNCA ESCREVA ASSIM): "Olá, Ana? O treinamento custa R$ 297 e traz scripts prontos e mentoria. Estamos à disposição. Quer que eu te envie o link para conhecer?"',
    '✓ BOM (X1 WhatsApp que converte): "{Oi|Fala} {{primeiro_nome}}, {{saudacao}}!\n\nVi que você olhou o *Método X* e parou antes de finalizar. A maioria trava achando que não vai ter tempo pra aplicar, mas os scripts já vêm prontos pra copiar e colar em 10 minutos.\n\nAinda consigo segurar a condição com bônus hoje — quer que eu te mande o link direto ou ficou alguma dúvida pontual?"',
    '',
    'REGRAS INEGOCIÁVEIS DE QUALIDADE:',
    '1. BANIDO usar frases de SAC/robô: "Passando rapidinho", "Espero que esteja bem", "Estamos à disposição", "Obrigado pela atenção", "Gostaria de apresentar", "Quer que eu te envie o link para conhecer?", "Caso tenha interesse".',
    '2. Traga elementos REAIS da oferta/página lida (nome da oferta/produto/causa, benefício específico, mecanismo, diferencial, garantia ou valor).',
    '3. USE as variáveis dinâmicas da lista SEMPRE com CHAVES DUPLAS {{...}} de forma ORGÂNICA dentro da frase (ex.: {{primeiro_nome}}, {{saudacao}}, {{valor_simulado|seu valor}}, {{valor_pedido|seu pedido}}). NUNCA use chave simples em variáveis e NUNCA empilhe variáveis soltas no final.',
    '4. INCLUA spintax leve e natural com chave simples (ex.: {Oi|Olá|Fala} ou {agora|hoje}) em 2 ou 3 pontos da mensagem para variar cada disparo sem quebrar a leitura.',
    '5. NÃO invente preços, descontos, porcentagens, prazos ou bônus que não estejam na página/briefing ou nas variáveis da lista.',
    '6. Formate em 2 a 4 blocos curtos de WhatsApp real (1 a 2 frases por bloco, fáceis de ler no celular), exceto se o estilo for Roteiro p/ Áudio PTT (texto corrido falado, sem asteriscos).',
    '7. ZERO EMOJIS: NUNCA use emojis (foguete, fogo, brilho, check verde, celular, seta, etc.), a menos que o operador peça explicitamente no briefing. Conversa X1 humana real é texto limpo, sem cara de IA.',
    '8. Retorne EXCLUSIVAMENTE um objeto JSON válido (sem markdown em volta, sem comentários).',
    linkRule,
  ].join('\n');

  const varsInfo = cleanVars.length
    ? `Variáveis disponíveis na lista carregada: ${cleanVars.map((v) => `{{${v}}}`).join(', ')}`
    : 'Variáveis padrão disponíveis: {{primeiro_nome}}, {{saudacao}}, {{valor_simulado}}, {{valor_pedido}}, {{etapa}}, {{obs}}';

  const outputSpec = isAll
    ? [
        'Retorne JSON exatamente neste formato:',
        '{',
        '  "summary": "Resumo curto (1-2 frases em PT-BR) do que foi identificado na página/oferta (nome, proposta, diferencial/preço).",',
        '  "templates": {',
        '    "default": "copy pronta geral",',
        '    "simulou": "copy pronta para quem simulou / abandonou antes de pagar",',
        '    "pendente": "copy pronta para pagamento gerado e pendente",',
        '    "expirou": "copy pronta para pagamento expirado",',
        '    "pos_venda": "copy pronta para pós-venda / cliente aprovado"',
        '  }',
        '}',
      ].join('\n')
    : [
        `Ocasião alvo: ${occKey} — ${currentOccDesc}`,
        'Retorne JSON exatamente neste formato:',
        '{',
        '  "summary": "Resumo curto (1-2 frases em PT-BR) do que foi identificado na página/oferta (nome, proposta, diferencial/preço).",',
        '  "copy": "copy completa pronta para colar no WhatsApp com variáveis e spintax"',
        '}',
      ].join('\n');

  const userPrompt = [
    briefParts.join('\n\n'),
    effectiveLink ? `Link de destino / checkout para incluir no CTA da mensagem: ${effectiveLink}` : '',
    varsInfo,
    sampleContextText ? `Exemplo real de 1 lead da fila (use só para entender o formato dos dados/moeda, NÃO fixe o nome desse lead no modelo): ${sampleContextText}` : '',
    outputSpec,
  ].filter(Boolean).join('\n\n');

  const aiRes = await callAiCompletion({
    aiConfig,
    systemPrompt,
    userPrompt,
    temperature: 0.78,
    maxTokens: isAll ? 2200 : 900,
    timeoutMs,
    jsonMode: true,
  });

  if (!aiRes.ok) return { ok: false, error: aiRes.error };

  const wantsEmojis = /\bemoji/i.test(String(userBrief || '')) || /[\u{1F300}-\u{1FAFF}]/u.test(String(userBrief || ''));
  const cleanCopyOut = (s) => {
    const raw = String(s || '');
    if (wantsEmojis) return raw;
    return raw
      .replace(/[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/^[ \t]+/gm, '')
      .trim();
  };

  try {
    const parsed = parseJsonLoose(aiRes.text);
    const summary = cleanCopyOut(parsed?.summary || '');
    if (isAll) {
      const t = parsed?.templates || parsed || {};
      const templates = {};
      for (const k of ['default', 'simulou', 'pendente', 'expirou', 'pos_venda']) {
        const val = ensureDestinationLinkInCopy(
          normalizeMustacheVars(cleanCopyOut(stripWrappingQuotes(t[k] || '')), cleanVars),
          effectiveLink,
          { occasion: k, language: targetLang, style }
        );
        if (val) templates[k] = val;
      }
      if (!Object.keys(templates).length) {
        return { ok: false, error: 'A IA não retornou modelos válidos. Tente novamente.' };
      }
      return {
        ok: true,
        mode: 'all',
        occasion: occKey,
        niche: nicheObj.id,
        summary,
        templates,
        copy: templates[occKey] || templates.default || Object.values(templates)[0],
        effectiveLink,
        language: targetLang,
        style,
        provider: aiRes.provider,
        model: aiRes.model,
        latencyMs: aiRes.latencyMs,
      };
    }

    const copy = ensureDestinationLinkInCopy(
      normalizeMustacheVars(cleanCopyOut(stripWrappingQuotes(parsed?.copy || parsed?.message || parsed?.text || '')), cleanVars),
      effectiveLink,
      { occasion: occKey, language: targetLang, style }
    );
    if (!copy) {
      return { ok: false, error: 'A IA retornou copy vazia. Tente novamente.' };
    }
    return {
      ok: true,
      mode: 'single',
      occasion: occKey,
      niche: nicheObj.id,
      summary,
      copy,
      effectiveLink,
      language: targetLang,
      style,
      provider: aiRes.provider,
      model: aiRes.model,
      latencyMs: aiRes.latencyMs,
    };
  } catch {
    // Graceful fallback if provider returned plain text instead of JSON in single mode
    const rawClean = ensureDestinationLinkInCopy(
      normalizeMustacheVars(
        cleanCopyOut(stripWrappingQuotes(aiRes.text.replace(/```[\s\S]*?```/g, (m) => m.replace(/```[a-z]*\n?/gi, '').replace(/```/g, '')))),
        cleanVars
      ),
      effectiveLink,
      { occasion: occKey, language: targetLang, style }
    );
    if (!isAll && rawClean.length >= 20) {
      return {
        ok: true,
        mode: 'single',
        occasion: occKey,
        niche: nicheObj.id,
        summary: pageBrief?.title ? `Baseado em "${pageBrief.title}"` : 'Copy gerada pelo motor IA',
        copy: rawClean,
        effectiveLink,
        language: targetLang,
        style,
        provider: aiRes.provider,
        model: aiRes.model,
        latencyMs: aiRes.latencyMs,
      };
    }
    return { ok: false, error: 'Resposta da IA veio fora do padrão JSON. Tente clicar em gerar novamente.' };
  }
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
  if (!isAiConfigRunnable(aiConfig)) {
    return { ok: false, error: 'IA não configurada', fallbackMessage: baseMessage };
  }

  const toneDesc = TONE_PRESETS[tone] || TONE_PRESETS.natural;
  const temperature = CREATIVITY_TEMPS[creativity] ?? 0.75;

  const contextLines = [];
  if (recipient.name) contextLines.push(`Nome do cliente: ${recipient.name}`);
  if (recipient.occasion) {
    const humOcc = humanizeVarValue('ocasiao', recipient.occasion);
    if (humOcc) contextLines.push(`Ocasião/motivo: ${humOcc}`);
  }
  if (recipient.obs) {
    const humObs = humanizeVarValue('obs', recipient.obs);
    if (humObs) contextLines.push(`Observação/contexto: ${humObs}`);
  }
  if (recipient.vars && typeof recipient.vars === 'object') {
    for (const [k, v] of Object.entries(recipient.vars)) {
      if (!v || ['nome', 'ocasiao', 'obs', 'phone', 'telefone', 'numero'].includes(k)) continue;
      const hv = humanizeVarValue(k, v);
      if (hv) contextLines.push(`${k}: ${hv}`);
    }
  }

  const systemPrompt = [
    'Você é um closer e copywriter especialista em conversas individuais de WhatsApp de alta conversão.',
    'Reescreva a mensagem-base para este cliente específico de forma humana, afiada e única (nunca parecendo robô nem disparo em massa).',
    `Tom desejado: ${toneDesc}`,
    'Regras obrigatórias:',
    '1. Retorne SOMENTE o texto final da mensagem pronta para enviar no WhatsApp, sem explicações, sem títulos, sem aspas em volta e sem markdown de código.',
    '2. PRESERVE exatamente qualquer valor monetário, data, horário, código, chave PIX/CLABE, telefone ou link presente na mensagem-base ou nos dados do cliente.',
    '3. PRESERVE a força persuasiva, os benefícios concretos da oferta e o gancho/CTA do texto-base — NÃO dilua em frases de SAC tipo "Passando rapidinho", "Espero que esteja bem", "Estamos à disposição" ou "Quer que eu te envie o link para conhecer?".',
    '4. NUNCA coloque interrogação logo após o nome do cliente (ex.: nunca "Oi, Ana?"; use "Oi Ana, tudo bem?" ou "Fala Ana!").',
    '5. NUNCA invente valores, descontos, datas, prazos ou links que não foram informados.',
    '6. Integre os dados do cliente (nome, etapa, oferta, valor, observação) com naturalidade; não jogue rótulos crus como "Ocasião:" nem empilhe dados soltos.',
    '7. Mantenha no idioma da mensagem-base (padrão português do Brasil) e com estrutura limpa de WhatsApp.',
    '8. NUNCA adicione emojis (foguete, fogo, brilho, check, etc.) que não estejam presentes na mensagem-base.',
    instruction ? `Instrução extra do operador: ${String(instruction).trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = [
    `Variação #${variationSeed}`,
    contextLines.length ? `Dados deste cliente:\n${contextLines.join('\n')}` : 'Dados deste cliente: (somente número)',
    `Mensagem-base:\n${baseMessage}`,
  ].join('\n\n');

  let res = await callAiCompletion({
    aiConfig,
    systemPrompt,
    userPrompt,
    temperature,
    maxTokens: 650,
    timeoutMs,
    jsonMode: false,
  });

  if (!res.ok && aiConfig?.provider !== 'free_auto' && (!aiConfig?.apiKey || aiConfig?.allowFreeFallback === true)) {
    const freeFallback = await callAiCompletion({
      aiConfig: FREE_BUILTIN_AI_CONFIG,
      systemPrompt,
      userPrompt,
      temperature,
      maxTokens: 650,
      timeoutMs: Math.max(timeoutMs, 20000),
      jsonMode: false,
    });
    if (freeFallback.ok) res = freeFallback;
  }

  if (!res.ok) {
    return { ok: false, error: res.error, fallbackMessage: baseMessage };
  }
  const baseHasEmoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(String(baseMessage || '') + ' ' + String(instruction || '')) || /\bemoji/i.test(String(instruction || ''));
  let rewrittenRaw = stripWrappingQuotes(res.text);
  if (!baseHasEmoji) {
    rewrittenRaw = rewrittenRaw
      .replace(/[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/^[ \t]+/gm, '');
  }
  const cleaned = preserveUrlsInRewrite(baseMessage, cleanRenderedText(rewrittenRaw));
  if (!cleaned) {
    return { ok: false, error: 'IA retornou resposta vazia', fallbackMessage: baseMessage };
  }
  return {
    ok: true,
    message: cleaned,
    provider: res.provider,
    model: res.model,
    latencyMs: res.latencyMs,
  };
}

export async function generateChatbotReplyWithAI({
  aiConfig,
  niche = 'auto',
  agentName = '',
  pageBrief = null,
  instructions = '',
  destinationUrl = '',
  leadName = '',
  leadMessage = '',
  timeline = [],
  forVoice = false,
  timeoutMs = 22000,
}) {
  const activeCfg = isAiConfigRunnable(aiConfig) ? aiConfig : FREE_BUILTIN_AI_CONFIG;
  const nicheObj = NICHE_PRESETS[niche] || NICHE_PRESETS.auto;

  const briefLines = [];
  if (pageBrief && pageBrief.ok) {
    briefLines.push(`=== PÁGINA / OFERTA (${pageBrief.url || destinationUrl || ''}) ===`);
    if (pageBrief.title) briefLines.push(`Título: ${pageBrief.title}`);
    if (pageBrief.siteName) briefLines.push(`Marca: ${pageBrief.siteName}`);
    if (pageBrief.description) briefLines.push(`Resumo: ${pageBrief.description}`);
    if (pageBrief.prices?.length) briefLines.push(`Preços/Valores na página: ${pageBrief.prices.join(' | ')}`);
    if (pageBrief.headings?.length) briefLines.push(`Tópicos: ${pageBrief.headings.slice(0, 10).join(' | ')}`);
    if (pageBrief.bullets?.length) briefLines.push(`Benefícios: ${pageBrief.bullets.slice(0, 10).join(' | ')}`);
    if (pageBrief.text) briefLines.push(`Conteúdo da página:\n${String(pageBrief.text).slice(0, 2600)}`);
  }
  if (destinationUrl) {
    briefLines.push(`Link oficial para enviar quando fizer sentido (checkout/página): ${destinationUrl}`);
  }
  if (instructions) {
    briefLines.push(`=== REGRAS E CONTEXTO DO OPERADOR ===\n${String(instructions).slice(0, 2000)}`);
  }

  const historyText = Array.isArray(timeline) && timeline.length
    ? timeline
        .slice(-6)
        .map((t) => `${t.role === 'lead' ? 'Cliente' : 'Atendimento'}: ${String(t.text || '').slice(0, 320)}`)
        .join('\n')
    : '(início do atendimento)';

  const personaLine = agentName
    ? `Você atende no WhatsApp em nome de "${agentName}".`
    : 'Você é o atendimento humano oficial desta oferta no WhatsApp.';

  const systemPrompt = [
    personaLine,
    nicheObj.strategy,
    'Responda à última mensagem do cliente de forma 100% humana, direta, natural e prestativa, como alguém digitando no WhatsApp.',
    'Regras obrigatórias:',
    '1. Retorne SOMENTE a resposta pronta para o cliente, sem aspas em volta, sem rótulos ("Atendimento:") e sem explicações.',
    '2. Responda exatamente o que o cliente perguntou usando os dados reais da página/contexto. NUNCA invente preços, prazos, garantias ou links que não estejam no contexto.',
    '3. Se uma informação não estiver na página/contexto, seja honesto de forma leve e conduza para o próximo passo ou para o link oficial.',
    '4. Mensagens enxutas de WhatsApp (2 a 4 frases curtas, fáceis de ler no celular). Se já cumprimentou no histórico recente, NÃO repita "Oi, tudo bem?" de novo.',
    '5. ZERO emojis artificiais (foguete, fogo, brilho, robô, check colorido). Texto limpo de pessoa real.',
    destinationUrl
      ? (forVoice
          ? `6. MODO ÁUDIO PTT: escreva a fala natural sem soletrar URL, e se precisar mandar o link coloque "${destinationUrl}" sozinho na última linha.`
          : `6. Quando o cliente demonstrar interesse, pedir link, preço ou como acessar/comprar, inclua o link exato: ${destinationUrl}`)
      : '6. Feche conduzindo a conversa com naturalidade.',
    '7. Se a mensagem vier marcada como "[Cliente enviou áudio de voz]:", responda normalmente ao que ele falou como alguém que acabou de ouvir o áudio no WhatsApp (NUNCA mencione "transcrição", "texto convertido" ou "sistema").',
  ].join('\n');

  const userPrompt = [
    briefLines.length ? briefLines.join('\n\n') : 'Contexto: atendimento consultivo direto no WhatsApp.',
    `Histórico recente:\n${historyText}`,
    `Cliente (${leadName || 'Lead'}) acabou de enviar:\n${String(leadMessage || '').slice(0, 800)}`,
  ].join('\n\n');

  let res = await callAiCompletion({
    aiConfig: activeCfg,
    systemPrompt,
    userPrompt,
    temperature: 0.55,
    maxTokens: 480,
    timeoutMs,
    jsonMode: false,
  });

  if (!res.ok && activeCfg.provider !== 'free_auto' && (!activeCfg?.apiKey || activeCfg?.allowFreeFallback === true)) {
    const freeRes = await callAiCompletion({
      aiConfig: FREE_BUILTIN_AI_CONFIG,
      systemPrompt,
      userPrompt,
      temperature: 0.55,
      maxTokens: 480,
      timeoutMs: Math.max(timeoutMs, 22000),
      jsonMode: false,
    });
    if (freeRes.ok) res = freeRes;
  }

  if (!res.ok) {
    return { ok: false, error: res.error || 'Falha ao gerar resposta automática.' };
  }

  const cleaned = cleanRenderedText(
    stripWrappingQuotes(res.text)
      .replace(/^(atendimento|resposta|assistente)\s*:\s*/i, '')
      .replace(/[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
      .replace(/[ \t]{2,}/g, ' ')
  );
  if (!cleaned) {
    return { ok: false, error: 'Resposta vazia da IA.' };
  }
  return {
    ok: true,
    reply: cleaned,
    provider: res.provider,
    model: res.model,
    latencyMs: res.latencyMs,
  };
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
