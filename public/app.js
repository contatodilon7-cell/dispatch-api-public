(() => {
  const KEY_LS = 'dispatch_api_key';
  const THEME_LS = 'dispatch_panel_theme_v6';
  const THEME_LS_PREV = 'dispatch_panel_theme_v5';
  const REMOVED_BGS = new Set([
    '/assets/anon-hood.jpg',
    '/assets/mask-br.jpg',
    '/assets/yuba-dispatch.webp',
    '/assets/yuba-dispatch.jpg',
  ]);

  let svgUidCounter = 0;
  function makeLogoSvg(id) {
    const u = 'lg' + (++svgUidCounter);
    switch (id) {
      case 'anon-j':
        return `<svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <polygon points="20,2.5 37.5,20 20,37.5 2.5,20" fill="#070A08" stroke="#00C247" stroke-width="1.5"/>
          <path d="M20 7.2C14.3 7.2 11.2 11.8 11.7 18.4C12.2 24.4 15.3 29.8 20 32.8C24.7 29.8 27.8 24.4 28.3 18.4C28.8 11.8 25.7 7.2 20 7.2Z" fill="#0D120F" stroke="#F5C814" stroke-width="1.25"/>
          <path d="M13.6 15.8Q16.2 13.7 18.6 15.3M21.4 15.3Q23.8 13.7 26.4 15.8" stroke="#00C247" stroke-width="1.45" stroke-linecap="round"/>
          <path d="M14.1 17.7Q16.2 16.5 18.3 17.7Q16.2 18.8 14.1 17.7ZM21.7 17.7Q23.8 16.5 25.9 17.7Q23.8 18.8 21.7 17.7Z" fill="#F3F7FF"/>
          <path d="M20 22.8C18.5 22 16.5 24 14.2 22.7C15.6 25 18.4 24.9 20 23.9C21.6 24.9 24.4 25 25.8 22.7C23.5 24 21.5 22 20 22.8Z" fill="#F5C814"/>
          <path d="M20 26L21.3 30.6L20 32.3L18.7 30.6Z" fill="#00C247"/>
          <path d="M21.5 9.2V12.8C21.5 13.9 20.8 14.5 19.7 14.5C19 14.5 18.4 14.2 18.1 13.6L19 13.1C19.2 13.4 19.4 13.5 19.7 13.5C20.2 13.5 20.4 13.2 20.4 12.7V9.2H21.5Z" fill="#F5C814"/>
        </svg>`;
      case 'hood-anon':
        return `<svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <clipPath id="${u}h"><path d="M20 9.5C14.8 9.5 12 13.7 12.5 19.8C13 25.4 15.8 30.4 20 33.2C24.2 30.4 27 25.4 27.5 19.8C28 13.7 25.2 9.5 20 9.5Z"/></clipPath>
          </defs>
          <path d="M6.5 36C6.5 26 8.5 16 12.2 9.5C14.8 5.2 17.4 3.5 20 3.5C22.6 3.5 25.2 5.2 27.8 9.5C31.5 16 33.5 26 33.5 36Z" fill="#090D0B" stroke="#00C247" stroke-width="1.5" stroke-linejoin="round"/>
          <path d="M9.8 34.5C10.2 25.5 11.6 17.5 14.4 11.8C16.2 8.2 18.1 6.8 20 6.8C21.9 6.8 23.8 8.2 25.6 11.8C28.4 17.5 29.8 25.5 30.2 34.5" stroke="#F5C814" stroke-width="1" stroke-opacity="0.7"/>
          <g clip-path="url(#${u}h)">
            <rect width="40" height="40" fill="#009C3B"/>
            <polygon points="8,8 32,8 32,18 8,24" fill="#F5C814"/>
            <polygon points="8,21.5 32,15.5 32,19 8,25" fill="#F3F7FF"/>
          </g>
          <path d="M14.2 17.4Q16.5 15.4 18.7 16.9M21.3 16.9Q23.5 15.4 25.8 17.4" stroke="#040605" stroke-width="1.45" stroke-linecap="round"/>
          <path d="M14.6 19.2Q16.5 18 18.4 19.2Q16.5 20.2 14.6 19.2ZM21.6 19.2Q23.5 18 25.4 19.2Q23.5 20.2 21.6 19.2Z" fill="#040605"/>
          <path d="M20 24C18.6 23.2 16.8 25.1 14.7 23.9C16 26.1 18.6 26 20 25C21.4 26 24 26.1 25.3 23.9C23.2 25.1 21.4 23.2 20 24Z" fill="#040605"/>
          <path d="M20 26.8L21.3 31.2L20 32.8L18.7 31.2Z" fill="#040605"/>
        </svg>`;
      case 'br-escudo':
        return `<svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="2.5" y="5" width="35" height="30" rx="4" fill="#008A33" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/>
          <polygon points="20,8.2 34.4,20 20,31.8 5.6,20" fill="#F5C814"/>
          <circle cx="20" cy="20" r="7.4" fill="#0A2B6E"/>
          <path d="M12.9 18.4C17.4 16.8 22.8 17.5 27.1 20.4" stroke="#F4F8FF" stroke-width="2.1" stroke-linecap="round"/>
          <circle cx="20" cy="23.4" r="0.85" fill="#F4F8FF"/>
          <circle cx="17.8" cy="22.1" r="0.7" fill="#F4F8FF"/>
          <circle cx="22.2" cy="22.1" r="0.7" fill="#F4F8FF"/>
          <circle cx="20" cy="20.7" r="0.75" fill="#F4F8FF"/>
          <path d="M22.2 11.4V18.8C22.2 20.6 21 21.7 19.1 21.7C17.8 21.7 16.8 21.1 16.3 20.2L17.9 19.2C18.2 19.7 18.6 19.9 19.1 19.9C19.9 19.9 20.3 19.5 20.3 18.6V11.4H22.2Z" fill="#F5C814" stroke="#060807" stroke-width="0.9" stroke-linejoin="round"/>
        </svg>`;
      case 'globo-ordem':
        return `<svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="20" cy="20" r="16.5" stroke="#00C247" stroke-width="1.4" stroke-dasharray="6 3"/>
          <line x1="20" y1="1.5" x2="20" y2="6.5" stroke="#F5C814" stroke-width="1.5" stroke-linecap="round"/>
          <line x1="20" y1="33.5" x2="20" y2="38.5" stroke="#F5C814" stroke-width="1.5" stroke-linecap="round"/>
          <line x1="1.5" y1="20" x2="6.5" y2="20" stroke="#F5C814" stroke-width="1.5" stroke-linecap="round"/>
          <line x1="33.5" y1="20" x2="38.5" y2="20" stroke="#F5C814" stroke-width="1.5" stroke-linecap="round"/>
          <circle cx="20" cy="20" r="11.6" fill="#0A2B6E" stroke="#F5C814" stroke-width="1.3"/>
          <path d="M8.8 18.2C15.4 15.6 24.4 16.6 31.1 21" stroke="#F4F8FF" stroke-width="3.2"/>
          <path d="M10.4 18C16.2 15.9 23.8 16.8 29.7 20.4" stroke="#009C3B" stroke-width="1" stroke-dasharray="2.2 1.8"/>
          <circle cx="22.8" cy="13.8" r="1.1" fill="#F5C814"/>
          <circle cx="20" cy="25.6" r="1.1" fill="#F4F8FF"/>
          <circle cx="17.3" cy="23.6" r="0.95" fill="#F4F8FF"/>
          <circle cx="22.7" cy="23.6" r="0.95" fill="#F4F8FF"/>
          <circle cx="20" cy="22" r="1" fill="#F4F8FF"/>
          <circle cx="21.5" cy="24.5" r="0.7" fill="#F4F8FF"/>
        </svg>`;
      case 'losango-j':
        return `<svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <polygon points="20,2.5 37.5,20 20,37.5 2.5,20" fill="rgba(0,194,71,0.14)" stroke="#00C247" stroke-width="1.8"/>
          <polygon points="20,7 33,20 20,33 7,20" fill="rgba(10,43,110,0.45)" stroke="#F5C814" stroke-width="1.3"/>
          <path d="M23.5 12.2V23.4C23.5 26.2 21.5 27.9 18.5 27.9C16.5 27.9 14.9 27 14 25.5L16.5 23.9C17 24.7 17.6 25.2 18.5 25.2C19.8 25.2 20.5 24.4 20.5 23V12.2H23.5Z" fill="#F4F8FF"/>
        </svg>`;
      case 'anon-br':
      default:
        return `<svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <clipPath id="${u}c">
              <path d="M20 3.6C12.7 3.6 8.6 9.5 9.2 17.9C9.8 25.6 13.9 32.3 20 36.4C26.1 32.3 30.2 25.6 30.8 17.9C31.4 9.5 27.3 3.6 20 3.6Z"/>
            </clipPath>
            <linearGradient id="${u}s" x1="8" y1="20" x2="26" y2="20" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#000000" stop-opacity="0.52"/>
              <stop offset="48%" stop-color="#000000" stop-opacity="0.08"/>
              <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
            </linearGradient>
          </defs>
          <g clip-path="url(#${u}c)">
            <rect width="40" height="40" fill="#009C3B"/>
            <polygon points="4,0 38,0 38,14.5 4,24" fill="#F5C814"/>
            <polygon points="4,18.8 38,9.2 38,15.2 4,25" fill="#F4F7F5"/>
            <rect width="40" height="40" fill="url(#${u}s)"/>
          </g>
          <path d="M20 3.6C12.7 3.6 8.6 9.5 9.2 17.9C9.8 25.6 13.9 32.3 20 36.4C26.1 32.3 30.2 25.6 30.8 17.9C31.4 9.5 27.3 3.6 20 3.6Z" stroke="rgba(255,255,255,0.2)" stroke-width="0.9"/>
          <path d="M11.6 14.3Q15 11.1 18.2 13.6M21.8 13.6Q25 11.1 28.4 14.3" stroke="#040605" stroke-width="1.9" stroke-linecap="round"/>
          <path d="M12.3 16.5Q15.2 14.8 18.1 16.5Q15.2 17.9 12.3 16.5ZM21.9 16.5Q24.8 14.8 27.7 16.5Q24.8 17.9 21.9 16.5Z" fill="#040605"/>
          <path d="M19.2 18.8L20 21.2L20.8 18.8" stroke="#040605" stroke-width="0.9" stroke-opacity="0.45" stroke-linecap="round"/>
          <path d="M20 22.8C18.2 21.8 15.6 24.4 12.5 22.6C14.5 25.6 18 25.5 20 24.1C22 25.5 25.5 25.6 27.5 22.6C24.4 24.4 21.8 21.8 20 22.8Z" fill="#040605"/>
          <path d="M17.2 25.9Q20 27.1 22.8 25.9" stroke="#040605" stroke-width="1.15" stroke-linecap="round"/>
          <path d="M20 26.9L21.8 32.9L20 35.4L18.2 32.9Z" fill="#040605"/>
        </svg>`;
    }
  }

  const LOGO_PRESETS = [
    { id: 'anon-br', label: 'Máscara 3D BR', src: '/assets/mask-br-3d.png?v=2' },
    { id: 'anon-j', label: 'Ordem 3D', src: '/assets/mask-ordem-3d.png?v=2' },
    { id: 'hood-anon', label: 'Dupla 3D', src: '/assets/mask-dupla-3d.png?v=2' },
  ];

  function getLogoPresetObj(id) {
    return LOGO_PRESETS.find((p) => p.id === id) || LOGO_PRESETS[0];
  }

  function makeLogoHtml(id) {
    const p = getLogoPresetObj(id);
    return `<img class="brand-mask-3d" src="${p.src}" alt="${p.label}" draggable="false" />`;
  }

  const SYMBOL_PACKS = {
    'anon-br': {
      disparo: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><polygon points="10,2 18,10 10,18 2,10"/><path d="M11 6.2L7.6 10.6H10.2L9 13.8L12.4 9.4H9.8L11 6.2Z" fill="currentColor" stroke="none"/></svg>`,
      fila: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3.5 5.5H13.5M3.5 10H16.5M3.5 14.5H11"/><circle cx="15.5" cy="14.5" r="1.6" fill="#F5C814" stroke="none"/></svg>`,
      rastro: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="10" cy="10" r="6.5"/><path d="M10 1.8V4.6M10 15.4V18.2M1.8 10H4.6M15.4 10H18.2"/><circle cx="10" cy="10" r="1.6" fill="currentColor" stroke="none"/></svg>`,
      canal: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.2C6.4 2.2 4.5 5.2 4.8 9.2C5.1 13 7 16.2 10 18C13 16.2 14.9 13 15.2 9.2C15.5 5.2 13.6 2.2 10 2.2Z"/><path d="M6.8 8.3H8.7M11.3 8.3H13.2"/><path d="M7.1 12.1C8.3 13 9.4 12.6 10 12C10.6 12.6 11.7 13 12.9 12.1"/><path d="M10 13.8V16"/></svg>`,
    },
    'bandeira': {
      disparo: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><polygon points="10,2.5 18,10 10,17.5 2,10"/><circle cx="10" cy="10" r="2.7" fill="#F5C814" stroke="none"/></svg>`,
      fila: `<svg viewBox="0 0 20 20" fill="none"><rect x="2.5" y="4" width="15" height="3" rx="1" fill="#00C247"/><rect x="2.5" y="8.5" width="15" height="3" rx="1" fill="#F5C814"/><rect x="2.5" y="13" width="11" height="3" rx="1" fill="#2563EB"/></svg>`,
      rastro: `<svg viewBox="0 0 20 20" fill="currentColor"><path d="M10 2.2L11 5.1L14 5.2L11.6 7L12.5 9.9L10 8.2L7.5 9.9L8.4 7L6 5.2L9 5.1Z"/><circle cx="10" cy="16.2" r="1.4"/><circle cx="5.5" cy="12.6" r="1.2"/><circle cx="14.5" cy="12.6" r="1.2"/></svg>`,
      canal: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="7.2"/><path d="M3.2 8.8C7.4 7.3 12.6 7.8 16.8 10.6"/><circle cx="10" cy="12.6" r="1.2" fill="#F5C814" stroke="none"/></svg>`,
    },
    'tatico': {
      disparo: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10H16M11.5 5.5L16.5 10L11.5 14.5"/></svg>`,
      fila: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3.5" width="14" height="3.5" rx="1"/><rect x="3" y="9" width="14" height="3.5" rx="1"/><path d="M3 16H11"/></svg>`,
      rastro: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14.5L7.5 10L11 13L17 6"/><path d="M13.5 6H17V9.5"/></svg>`,
      canal: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="5.5" height="5.5" rx="1"/><rect x="11.5" y="3" width="5.5" height="5.5" rx="1"/><rect x="3" y="11.5" width="5.5" height="5.5" rx="1"/><path d="M11.5 11.5H14V14H17M14 17H17"/></svg>`,
    },
    'limpo': { disparo: '', fila: '', rastro: '', canal: '' },
  };

  const DEFAULT_THEME = {
    bgSrc: '/assets/dispatch-art-oficial.webp',
    fit: 'contain',
    zoom: 100,
    posX: 50,
    posY: 50,
    bright: 100,
    scrim: 14,
    layout: 'split',
    theme: 'br-brutal',
    customAccent: '',
    panelAlpha: 90,
    panelBlur: 18,
    radius: 8,
    title: 'DISPATCH',
    tag: '(J) · YUBA',
    motto: 'ORDEM E PROGRESSO',
    logoPreset: 'anon-br',
    customLogo: '',
    logoFrame: 'tatico',
    logoSize: 36,
    symbolPack: 'anon-br',
    fontPack: 'tatico',
    mottoStyle: 'flag-tricolor',
    stageOverlay: 'checker',
    flagBar: 'brasil',
    consoleWidth: 0,
    consoleAutoHover: false,
    stealthMode: false,
    updatedAt: 0,
  };

  const THEME_ACCENTS = {
    'br-brutal': { hex: '#00C247', ink: '#031509' },
    'ouro-yuba': { hex: '#F5C814', ink: '#120F02' },
    'nocturne': { hex: '#18C964', ink: '#03170B' },
    'aco-br': { hex: '#E8ECEF', ink: '#07080A' },
  };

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

  const CLIENT_ARTS = new Set([
    '/assets/dispatch-art-duo.webp',
    '/assets/dispatch-art-par.webp',
    '/assets/dispatch-art-oficial.webp',
    ...Array.from({ length: 18 }, (_, i) => `/assets/dispatch-art-s${String(i + 1).padStart(2, '0')}.webp`),
  ]);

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

  let themeCfg = { ...DEFAULT_THEME };
  let themeOwner = false;
  let themePainted = false;
  let allLogs = [];
  let logFilter = 'all';
  let checkerFilter = 'all';
  let lastCampaign = null;
  let lastCampProcessed = -1;
  let liveDirectPending = null;
  let countdownTimer = null;
  let connectedMeRaw = '';
  let sessionAuthed = false;
  let selectedWaChannelId = '';
  let directMediaId = '';
  let campMediaId = '';
  let mediaLibrary = [];
  let pollTimer = null;
  let toastTimer = null;
  let logoutConfirmArmed = false;
  let logoutConfirmTimer = null;
  let aiState = {
    configured: true,
    source: 'free_builtin',
    provider: 'free_auto',
    model: 'auto-free-pool',
    baseUrl: '',
    keyHint: '',
    providers: [
      { id: 'free_auto', label: 'IA Grátis Dispatch (Sem Chave · Automática)', defaultModel: 'auto-free-pool', noKeyRequired: true, models: ['auto-free-pool', 'pollinations/gpt-6-luna', 'apiaifree/free-ai'] },
      { id: 'groq', label: 'Groq (Grátis sem cartão · Ultra rápido)', defaultModel: 'openai/gpt-oss-120b', models: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'meta-llama/llama-4-maverick-17b-128e-instruct'] },
      { id: 'gemini', label: 'Google Gemini (Grátis AI Studio · 3.8 Flash / 4)', defaultModel: 'gemini-3.8-flash', models: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon'] },
      { id: 'sambanova', label: 'SambaNova (Grátis sem cartão · GPT-OSS / Gemma 4)', defaultModel: 'gpt-oss-120b', models: ['gpt-oss-120b', 'gemma-4-31B-it', 'GLM-5.3-Flash', 'MiniMax-M3.1-Flash'] },
      { id: 'mistral', label: 'Mistral AI (Grátis sem cartão)', defaultModel: 'mistral-small-latest', models: ['mistral-small-latest', 'mistral-medium-latest', 'open-mistral-nemo'] },
      { id: 'openrouter', label: 'OpenRouter (Modelos :free + Multi-modelo)', defaultModel: 'openrouter/free', models: ['openrouter/free', 'google/gemma-4-31b-it:free', 'nvidia/nemotron-3-ultra:free', 'meta/muse-ember-1.1:free', 'anthropic/claude-sonnet-5-5', 'google/gemini-3.8-flash', 'openai/gpt-5.4-mini'] },
      { id: 'pollinations', label: 'Pollinations (Chave grátis sem cooldown)', defaultModel: 'openai-fast', models: ['openai-fast', 'openai', 'mistral', 'deepseek'] },
      { id: 'anthropic', label: 'Anthropic Claude (Pago · Sonnet 5.5 / Haiku 5.5)', defaultModel: 'claude-sonnet-5-5', models: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'] },
      { id: 'openai', label: 'OpenAI (Pago · GPT-5.4 / GPT-6)', defaultModel: 'gpt-5.4-mini', models: ['gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-5.4', 'gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra'] },
      { id: 'custom', label: 'Custom / Ollama (Open-Source próprio)', defaultModel: 'llama4', models: [] },
    ],
  };

  function detectAiProviderClient(key) {
    const k = String(key || '').trim();
    if (!k) return null;
    if (/^gsk_[A-Za-z0-9_-]{12,}/.test(k)) return 'groq';
    if (/^AIza[A-Za-z0-9_-]{20,}/.test(k)) return 'gemini';
    if (/^sk-or-/.test(k)) return 'openrouter';
    if (/^sk-ant-/.test(k)) return 'anthropic';
    if (/^plln_/.test(k)) return 'pollinations';
    if (/^sk-(?:proj-)?[A-Za-z0-9_-]{20,}/.test(k)) return 'openai';
    return null;
  }
  let previewState = { items: [], truncated: false, totalParsed: 0, stale: false, recentSkippedCount: 0, cooldownHours: 24 };
  const STANDARD_OCCASIONS = ['simulou', 'pendente', 'expirou', 'pos_venda'];
  const OCC_ALIASES_C = {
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
  const DEFAULT_OCC_TEMPLATES = {
    default: '{Oi|Olá|Fala} {{primeiro_nome}}, {{saudacao}}! Vi seu interesse em {{ocasiao|nosso atendimento}} e quis te chamar por aqui — como posso te ajudar agora?',
    simulou: '{Oi|Olá|Fala} {{primeiro_nome}}, {{saudacao}}! Vi aqui que você simulou {{valor_simulado|sua condição}} e parou antes de finalizar. Travou em alguma parte ou ficou alguma dúvida rápida?',
    pendente: '{Oi|Olá|Fala} {{primeiro_nome}}, {{saudacao}}! Seu pagamento de {{valor_pedido|valor_simulado|seu pedido}} ainda aparece em aberto aqui. Quer que eu te reenvie o código agora pra já liberar?',
    expirou: '{Oi|Olá|Fala} {{primeiro_nome}}, {{saudacao}}! O código anterior de {{valor_pedido|valor_simulado|seu pedido}} venceu antes de confirmar. Ainda consegue ativar hoje — quer que eu gere um novo agora?',
    pos_venda: '{Oi|Olá|Fala} {{primeiro_nome}}, {{saudacao}}! Tudo confirmado por aqui com seu pedido. Já conseguiu acessar certinho ou precisa de ajuda no primeiro passo?',
  };
  let occTemplates = { ...DEFAULT_OCC_TEMPLATES };
  let activeOccKey = 'default';
  let occRoutingMode = 'single'; // 'single' = 1 copy (Padrão) p/ todos | 'multi' = Modelos por ocasião
  let showAllOccLibrary = false;
  let lastDetectedOccs = [];
  let trackingState = {
    configured: false,
    source: 'none',
    baseUrl: '',
    tokenHint: '',
    offers: [],
  };

  const $ = (id) => document.getElementById(id);
  const tokenInput = $('token');
  const quickToken = $('quickToken');
  const keyGate = $('keyGate');
  const keyStateLabel = $('keyStateLabel');
  const banner = $('banner');
  const bannerText = $('bannerText');
  const bannerAction = $('bannerAction');
  const livePill = $('livePill');
  const liveText = $('liveText');
  const waLine = $('waLine');
  const qrBox = $('qrBox');
  const qrImg = $('qrImg');
  const statusEl = $('status');
  const campStatus = $('campStatus');
  const prog = $('prog');
  const progPct = $('progPct');
  const logsBody = $('logsBody');
  const stageFeedList = $('stageFeedList');
  const stageFeedMeta = $('stageFeedMeta');
  const checkerList = $('checkerList');
  const chkBeacon = $('chkBeacon');
  const chkBeaconText = $('chkBeaconText');
  const chkCountdown = $('chkCountdown');
  const chkActiveBar = $('chkActiveBar');
  const chkActiveText = $('chkActiveText');
  const chkActivePct = $('chkActivePct');
  const chkActiveFill = $('chkActiveFill');
  const chkFootMeta = $('chkFootMeta');
  const tabRastroCount = $('tabRastroCount');
  const tabCanalDot = $('tabCanalDot');
  const tabFilaDot = $('tabFilaDot');
  const rastroSummary = $('rastroSummary');
  const toastEl = $('toast');

  function showToast(msg, kind = '') {
    toastEl.textContent = msg;
    toastEl.className = 'toast show ' + kind;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.className = 'toast'; }, 2800);
  }

  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function hexToRgb(hex) {
    const clean = String(hex || '').replace('#', '');
    if (clean.length !== 6) return '0, 194, 71';
    const n = parseInt(clean, 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  }

  function contrastInk(hex) {
    const clean = String(hex || '').replace('#', '');
    if (clean.length !== 6) return '#031509';
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.54 ? '#050806' : '#F4F6F5';
  }

  function buildFlagWordsHtml(text) {
    const clean = String(text || '').trim();
    if (!clean) return '';
    const parts = clean.split(/\s+/);
    if (parts.length >= 3) {
      const first = escapeHtml(parts[0]);
      const mid = escapeHtml(parts.slice(1, -1).join(' '));
      const last = escapeHtml(parts[parts.length - 1]);
      return `<span class="motto-g">${first}</span><span class="motto-y">${mid}</span><span class="motto-b">${last}</span>`;
    }
    if (parts.length === 2) {
      return `<span class="motto-g">${escapeHtml(parts[0])}</span><span class="motto-y">${escapeHtml(parts[1])}</span>`;
    }
    const word = clean;
    const a = Math.max(1, Math.ceil(word.length / 3));
    const b = Math.max(a + 1, Math.ceil((word.length * 2) / 3));
    return `<span class="motto-g">${escapeHtml(word.slice(0, a))}</span><span class="motto-y">${escapeHtml(word.slice(a, b))}</span><span class="motto-b">${escapeHtml(word.slice(b))}</span>`;
  }

  const CLEAN_LOGIN_FAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40' fill='none'%3E%3Crect width='40' height='40' rx='10' fill='%23070B09'/%3E%3Crect x='1' y='1' width='38' height='38' rx='9' stroke='%2300C247' stroke-opacity='.35'/%3E%3Cpath d='M11 11H21.5C26.75 11 30 14.55 30 20C30 25.45 26.75 29 21.5 29H11V11Z' stroke='%23F3F6F4' stroke-width='2.4' stroke-linejoin='round'/%3E%3Cpath d='M16.5 20H24.5M21.5 16.5L25 20L21.5 23.5' stroke='%2300C247' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E";

  const STEALTH_FAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40' fill='none'%3E%3Crect width='40' height='40' rx='10' fill='%232563EB'/%3E%3Crect x='10' y='11' width='8' height='8' rx='2' fill='%23FFFFFF'/%3E%3Crect x='22' y='11' width='8' height='8' rx='2' fill='%23FFFFFF' fill-opacity='.78'/%3E%3Crect x='10' y='22' width='8' height='7' rx='2' fill='%23FFFFFF' fill-opacity='.78'/%3E%3Crect x='22' y='22' width='8' height='7' rx='2' fill='%23FFFFFF'/%3E%3C/svg%3E";
  const STEALTH_BRAND_SVG = `<svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#2563EB"/><rect x="10" y="11" width="8" height="8" rx="2" fill="#FFFFFF"/><rect x="22" y="11" width="8" height="8" rx="2" fill="#FFFFFF" fill-opacity="0.78"/><rect x="10" y="22" width="8" height="7" rx="2" fill="#FFFFFF" fill-opacity="0.78"/><rect x="22" y="22" width="8" height="7" rx="2" fill="#FFFFFF"/></svg>`;

  function updateFaviconFromLogo() {
    const fav = $('dynFavicon');
    if (!fav) return;
    if (themeCfg.stealthMode) {
      fav.type = 'image/svg+xml';
      fav.href = STEALTH_FAVICON;
      return;
    }
    if (!sessionAuthed) {
      fav.type = 'image/png';
      fav.href = '/assets/mask-br-3d.png?v=2';
      return;
    }
    const p = getLogoPresetObj(themeCfg.logoPreset || 'anon-br');
    fav.type = 'image/png';
    fav.href = p.src;
  }

  function renderLogoVisuals() {
    if (themeCfg.stealthMode) {
      $('brandMarkInner').innerHTML = STEALTH_BRAND_SVG;
      $('stageSigilLogo').innerHTML = '';
      updateFaviconFromLogo();
      return;
    }
    const html = makeLogoHtml(themeCfg.logoPreset || 'anon-br');
    $('brandMarkInner').innerHTML = html;
    $('stageSigilLogo').innerHTML = html;
    updateFaviconFromLogo();
  }

  function renderSymbols() {
    const pack = themeCfg.stealthMode ? SYMBOL_PACKS['tatico'] : (SYMBOL_PACKS[themeCfg.symbolPack] || SYMBOL_PACKS['anon-br']);
    document.querySelectorAll('[data-sym]').forEach((el) => {
      el.innerHTML = pack[el.dataset.sym] || '';
    });
  }

  const logoGrid = $('logoPickerGrid');
  logoGrid.innerHTML = LOGO_PRESETS.map((p) => `
    <button class="logo-card" type="button" data-logo-preset="${p.id}" aria-pressed="false">
      <span class="logo-card-preview">${makeLogoHtml(p.id)}</span>
      <span>${p.label}</span>
    </button>
  `).join('');

  function sanitizeTheme(cfg) {
    const merged = { ...DEFAULT_THEME, ...(cfg || {}) };
    merged.bgSrc = normalizeDispatchArtUrl(merged.bgSrc);
    if (REMOVED_BGS.has(merged.bgSrc)) merged.bgSrc = DEFAULT_THEME.bgSrc;
    if (!LOGO_PRESETS.some((p) => p.id === merged.logoPreset)) merged.logoPreset = DEFAULT_THEME.logoPreset;
    merged.customLogo = '';
    merged.title = 'DISPATCH';
    merged.stageOverlay = merged.stageOverlay === 'limpo' ? 'limpo' : 'checker';
    if (!SYMBOL_PACKS[merged.symbolPack]) merged.symbolPack = DEFAULT_THEME.symbolPack;
    if (!['tatico', 'cyber', 'imperial', 'brutal'].includes(merged.fontPack)) merged.fontPack = DEFAULT_THEME.fontPack;
    const cw = Number(merged.consoleWidth || 0);
    merged.consoleWidth = Number.isFinite(cw) && cw >= 420 ? Math.min(1320, Math.round(cw)) : 0;
    merged.consoleAutoHover = Boolean(merged.consoleAutoHover);
    merged.stealthMode = Boolean(merged.stealthMode);
    return merged;
  }

  let consoleHoverExpanded = false;
  let consoleResizing = false;
  let consoleAnimTimer = null;
  let consoleAnimRaf = 0;

  function setShellConsoleTrack(px) {
    const shell = document.querySelector('.shell');
    const root = document.documentElement;
    if (!shell) return;
    if (px > 0 && window.innerWidth > 960 && themeCfg.layout !== 'wide' && !document.body.classList.contains('peek-art')) {
      const val = Math.round(px) + 'px';
      root.style.setProperty('--console-width', val);
      shell.style.gridTemplateColumns = `minmax(0, 1fr) ${val}`;
    } else {
      root.style.removeProperty('--console-width');
      shell.style.removeProperty('grid-template-columns');
    }
  }

  function getConsoleBounds() {
    const vw = window.innerWidth || 1440;
    const isFull = document.documentElement.getAttribute('data-layout') === 'full';
    const minW = 420;
    const maxW = Math.max(540, Math.min(vw - 76, 1320));
    const defaultW = isFull
      ? Math.round(Math.min(520, Math.max(420, vw * 0.38)))
      : Math.round(Math.min(540, Math.max(430, vw * 0.41)));
    const expandedW = Math.min(maxW, Math.max(760, Math.round(vw * 0.68)));
    return { vw, minW, maxW, defaultW, expandedW, marginRight: isFull ? 16 : 0 };
  }

  function isConsoleResizableActive() {
    const layout = document.documentElement.getAttribute('data-layout');
    return (
      window.innerWidth > 960 &&
      layout !== 'wide' &&
      !document.body.classList.contains('peek-art') &&
      !document.body.classList.contains('auth-locked') &&
      !document.body.classList.contains('auth-loading')
    );
  }

  function syncConsoleWidthState(explicitPx = null, applyTrack = true) {
    const shell = document.querySelector('.shell');
    const bounds = getConsoleBounds();
    const savedW = Number(themeCfg.consoleWidth || 0);
    let targetW = explicitPx !== null ? explicitPx : savedW;
    if (targetW > 0) targetW = Math.max(bounds.minW, Math.min(bounds.maxW, Math.round(targetW)));

    if (applyTrack) {
      setShellConsoleTrack(targetW > 0 ? targetW : 0);
    }

    const effectiveW = targetW > 0 ? targetW : bounds.defaultW;
    const stageW = Math.max(0, bounds.vw - effectiveW - bounds.marginRight);
    const isWide = effectiveW >= 660;

    if (shell) {
      shell.classList.toggle('is-console-wide', isWide && themeCfg.layout !== 'wide' && window.innerWidth > 960);
      shell.classList.toggle('is-stage-compact', stageW < 580 && themeCfg.layout !== 'wide' && window.innerWidth > 960);
      shell.classList.toggle('is-stage-tight', stageW < 285 && themeCfg.layout !== 'wide' && window.innerWidth > 960);
    }

    const btnExp = $('btnConsoleExpand');
    if (btnExp) {
      btnExp.setAttribute('aria-pressed', String(isWide));
      btnExp.title = isWide
        ? 'Recolher painel para largura padrão (clique ou duplo clique na borda)'
        : 'Esticar painel para o lado (clique ou duplo clique na borda)';
    }

    const btnAuto = $('btnConsoleAutoHover');
    const pill = $('consoleResizePill');
    if (btnAuto) btnAuto.setAttribute('aria-pressed', String(Boolean(themeCfg.consoleAutoHover)));
    if (pill) pill.classList.toggle('has-auto-hover', Boolean(themeCfg.consoleAutoHover));

    const rngW = $('rngConsoleWidth');
    const valW = $('valConsoleWidth');
    if (rngW) {
      rngW.max = String(Math.max(760, bounds.maxW));
      rngW.value = String(Math.min(Number(rngW.max), Math.max(bounds.minW, effectiveW)));
    }
    if (valW) {
      valW.textContent = savedW > 0 ? `${Math.min(bounds.maxW, savedW)}px` : `Auto (${bounds.defaultW}px)`;
    }
    const chkAuto = $('chkConsoleAutoHover');
    if (chkAuto) chkAuto.checked = Boolean(themeCfg.consoleAutoHover);

    const readout = $('consoleResizeReadout');
    if (readout) {
      const pct = Math.round((effectiveW / Math.max(1, bounds.vw)) * 100);
      readout.textContent = `${effectiveW}px · ${pct}%`;
    }
  }

  function animateConsoleWidth(targetPx, commitSaved = false) {
    const shell = document.querySelector('.shell');
    const pane = $('consoleMain');
    const bounds = getConsoleBounds();
    if (!shell || !pane || !isConsoleResizableActive()) {
      if (commitSaved) {
        applyTheme({ ...themeCfg, consoleWidth: targetPx > 0 ? targetPx : 0 });
        scheduleClientThemeSave();
      }
      return;
    }

    const startPx = Math.round(pane.getBoundingClientRect().width) || bounds.defaultW;
    const endPx = targetPx > 0 ? Math.max(bounds.minW, Math.min(bounds.maxW, Math.round(targetPx))) : bounds.defaultW;

    clearTimeout(consoleAnimTimer);
    if (consoleAnimRaf) { cancelAnimationFrame(consoleAnimRaf); consoleAnimRaf = 0; }

    if (commitSaved) {
      themeCfg = sanitizeTheme({ ...themeCfg, consoleWidth: targetPx > 0 ? endPx : 0 });
      themeCfg.updatedAt = Date.now();
      try { localStorage.setItem(THEME_LS, JSON.stringify(themeCfg)); } catch {}
      scheduleClientThemeSave();
    }

    shell.classList.remove('is-console-animating');
    setShellConsoleTrack(startPx);
    void shell.offsetWidth;

    consoleAnimRaf = requestAnimationFrame(() => {
      consoleAnimRaf = 0;
      shell.classList.add('is-console-animating');
      setShellConsoleTrack(endPx);
      syncConsoleWidthState(endPx, false);

      consoleAnimTimer = setTimeout(() => {
        shell.classList.remove('is-console-animating');
        if (targetPx <= 0 && !consoleHoverExpanded) {
          setShellConsoleTrack(0);
        }
        syncConsoleWidthState(consoleHoverExpanded ? endPx : null, false);
      }, 280);
    });
  }

  function clientThemeView(stored) {
    const clientBg = CLIENT_ARTS.has(stored.bgSrc) ? stored.bgSrc : OFFICIAL_ART.bgSrc;
    const layout = stored.layout === 'full' || stored.layout === 'wide' || stored.layout === 'split'
      ? stored.layout
      : 'split';
    let consoleWidth = Number(stored.consoleWidth);
    if (!Number.isFinite(consoleWidth)) consoleWidth = 0;
    consoleWidth = Math.max(0, Math.min(1120, Math.round(consoleWidth)));
    const clampNum = (n, min, max, fallback) => {
      const v = Number(n);
      if (!Number.isFinite(v)) return fallback;
      return Math.max(min, Math.min(max, Math.round(v)));
    };
    const logoPreset = LOGO_PRESETS.some((p) => p.id === stored.logoPreset) ? stored.logoPreset : 'anon-br';
    const logoFrame = ['tatico', 'losango', 'circulo', 'livre'].includes(stored.logoFrame) ? stored.logoFrame : 'tatico';
    const logoSize = clampNum(stored.logoSize, 28, 46, 36);
    const stageOverlay = stored.stageOverlay === 'checker' ? 'checker' : 'limpo';
    const fontPack = ['tatico', 'cyber', 'imperial', 'brutal'].includes(stored.fontPack) ? stored.fontPack : 'tatico';
    const symbolPack = ['anon-br', 'bandeira', 'tatico', 'limpo'].includes(stored.symbolPack) ? stored.symbolPack : 'limpo';
    const mottoStyle = ['flag-tricolor', 'flag-faixa', 'flag-gradiente', 'tema', 'mono'].includes(stored.mottoStyle) ? stored.mottoStyle : 'flag-tricolor';
    const flagBar = ['brasil', 'accent', 'off'].includes(stored.flagBar) ? stored.flagBar : 'brasil';
    return {
      ...stored,
      ...OFFICIAL_ART,
      bgSrc: clientBg,
      title: 'DISPATCH',
      tag: '',
      motto: stored.motto !== undefined ? String(stored.motto).slice(0, 40) : 'ORDEM E PROGRESSO',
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
      consoleAutoHover: stored.consoleAutoHover === true,
      zoom: clampNum(stored.zoom, 70, 150, 100),
      posX: clampNum(stored.posX, 0, 100, 50),
      posY: clampNum(stored.posY, 0, 100, 50),
      bright: clampNum(stored.bright, 30, 125, 100),
      scrim: clampNum(stored.scrim, 0, 85, 14),
      stageOverlay,
      stealthMode: Boolean(stored.stealthMode),
    };
  }

  let clientThemeSaveTimer = null;
  async function saveClientThemeNow(okMsg) {
    if (!sessionAuthed && !getRawKey()) return false;
    clearTimeout(clientThemeSaveTimer);
    themeCfg.updatedAt = Date.now();
    try { localStorage.setItem(THEME_LS, JSON.stringify(themeCfg)); } catch {}
    try {
      const r = await fetch('/v1/panel-config', {
        method: 'POST',
        headers: tokenHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify({ config: themeCfg }),
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        if (okMsg) showToast(okMsg, 'ok');
        return true;
      }
      if (okMsg) showToast(data.error || 'Não salvou nesta conta.', 'err');
      return false;
    } catch {
      if (okMsg) showToast('Sem conexão com o servidor.', 'err');
      return false;
    }
  }
  function scheduleClientThemeSave() {
    if (!sessionAuthed && !getRawKey()) return;
    clearTimeout(clientThemeSaveTimer);
    clientThemeSaveTimer = setTimeout(() => { saveClientThemeNow(''); }, 420);
  }

  let optionalFontsLoaded = false;
  function ensureOptionalFontsLoaded() {
    if (optionalFontsLoaded) return;
    optionalFontsLoaded = true;
    if (document.getElementById('dispatchOptFontsLink')) return;
    const link = document.createElement('link');
    link.id = 'dispatchOptFontsLink';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Cinzel:wght@700;800&family=Oxanium:wght@600;700;800&family=Syne:wght@700;800&display=swap';
    document.head.appendChild(link);
  }

  function applyTheme(cfg, persistLocal = true) {
    const prevLayout = themeCfg.layout;
    if (cfg?.fontPack && cfg.fontPack !== 'tatico') ensureOptionalFontsLoaded();
    const prevWidth = Number(themeCfg.consoleWidth || 0);
    const stored = sanitizeTheme(cfg);
    const view = themeOwner ? stored : clientThemeView(stored);
    themeCfg = view;
    const root = document.documentElement;
    const isStealth = Boolean(themeCfg.stealthMode);
    window.__bootStealth = isStealth;
    if (isStealth) {
      root.setAttribute('data-stealth', '1');
    } else {
      root.removeAttribute('data-stealth');
    }
    try { localStorage.setItem('dispatch_stealth_v1', isStealth ? '1' : '0'); } catch {}

    root.setAttribute('data-theme', themeCfg.theme);
    root.setAttribute('data-font', isStealth ? 'imperial' : themeCfg.fontPack);
    root.setAttribute('data-layout', isStealth ? 'wide' : themeCfg.layout);
    root.setAttribute('data-fit', themeCfg.fit);
    root.setAttribute('data-logo-frame', isStealth ? 'livre' : themeCfg.logoFrame);
    root.setAttribute('data-flag-bar', isStealth ? 'off' : themeCfg.flagBar);
    root.setAttribute('data-motto-style', themeCfg.mottoStyle);
    root.setAttribute('data-symbols', isStealth ? 'tatico' : themeCfg.symbolPack);
    root.setAttribute('data-stage-overlay', themeCfg.stageOverlay);

    const accentHex = isStealth ? '#2563EB' : (themeCfg.customAccent || (THEME_ACCENTS[themeCfg.theme]?.hex || '#00C247'));
    const accentInk = isStealth ? '#FFFFFF' : (themeCfg.customAccent ? contrastInk(themeCfg.customAccent) : (THEME_ACCENTS[themeCfg.theme]?.ink || '#031509'));

    root.style.setProperty('--accent', accentHex);
    root.style.setProperty('--accent-rgb', hexToRgb(accentHex));
    root.style.setProperty('--accent-ink', accentInk);
    root.style.setProperty('--logo-size', themeCfg.logoSize + 'px');
    const posXNum = Number.isFinite(Number(themeCfg.posX)) ? Number(themeCfg.posX) : 50;
    const posYNum = Number.isFinite(Number(themeCfg.posY)) ? Number(themeCfg.posY) : 50;
    const zoomRatio = Math.max(0.5, (Number(themeCfg.zoom) || 100) / 100);
    const coverScale = zoomRatio >= 1 ? Math.max(1.26, zoomRatio) : zoomRatio;
    const maxCoverShiftPct = coverScale > 1 ? ((coverScale - 1) / (2 * coverScale)) * 100 : 0;
    const coverTxPct = ((50 - posXNum) / 50) * maxCoverShiftPct;
    const coverTyPct = ((50 - posYNum) / 50) * maxCoverShiftPct;

    root.style.setProperty('--art-fit', themeCfg.fit);
    root.style.setProperty('--art-x', posXNum + '%');
    root.style.setProperty('--art-y', posYNum + '%');
    root.style.setProperty('--art-x-num', String(posXNum));
    root.style.setProperty('--art-y-num', String(posYNum));
    root.style.setProperty('--art-zoom', zoomRatio.toFixed(2));
    root.style.setProperty('--art-cover-scale', coverScale.toFixed(3));
    root.style.setProperty('--art-cover-tx', coverTxPct.toFixed(3) + '%');
    root.style.setProperty('--art-cover-ty', coverTyPct.toFixed(3) + '%');
    root.style.setProperty('--art-bright', (themeCfg.bright / 100).toFixed(2));
    root.style.setProperty('--art-scrim', (themeCfg.scrim / 100).toFixed(2));
    root.style.setProperty('--panel-alpha', (themeCfg.panelAlpha / 100).toFixed(2));
    root.style.setProperty('--panel-blur', themeCfg.panelBlur + 'px');
    root.style.setProperty('--radius', themeCfg.radius + 'px');
    root.style.setProperty('--radius-sm', Math.max(2, themeCfg.radius - 2) + 'px');
    root.style.setProperty('--radius-lg', (themeCfg.radius + 2) + 'px');

    const artDisplaySrc = (u) => (u && u.startsWith('/assets/dispatch-art-') && !u.includes('?') ? `${u}?v=2` : u);
    const stageImg = $('stageImg');
    const globalBgImg = $('globalBgImg');
    if (isStealth || !themeCfg.bgSrc || themeCfg.bgSrc === 'none') {
      stageImg.dataset.empty = '1';
      globalBgImg.dataset.empty = '1';
      stageImg.removeAttribute('src');
      globalBgImg.removeAttribute('src');
    } else {
      const dispBg = artDisplaySrc(themeCfg.bgSrc);
      stageImg.dataset.empty = '0';
      globalBgImg.dataset.empty = '0';
      if (stageImg.getAttribute('src') !== dispBg) stageImg.src = dispBg;
      if (globalBgImg.getAttribute('src') !== dispBg) globalBgImg.src = dispBg;
    }
    const livePrev = $('artLivePreview');
    if (livePrev) {
      if (isStealth || !themeCfg.bgSrc || themeCfg.bgSrc === 'none') {
        livePrev.dataset.empty = '1';
        livePrev.removeAttribute('src');
      } else {
        const dispBg = artDisplaySrc(themeCfg.bgSrc);
        livePrev.dataset.empty = '0';
        if (livePrev.getAttribute('src') !== dispBg) livePrev.src = dispBg;
      }
      livePrev.style.removeProperty('left');
      livePrev.style.removeProperty('top');
      livePrev.style.removeProperty('width');
      livePrev.style.removeProperty('height');
      livePrev.style.removeProperty('transform');
      livePrev.style.removeProperty('object-fit');
      livePrev.style.removeProperty('object-position');
      livePrev.style.setProperty('filter', 'brightness(' + (Number(themeCfg.bright) / 100).toFixed(2) + ')');
    }
    const liveGlass = document.querySelector('.art-live-glass');
    if (liveGlass) {
      const a = (Number(themeCfg.panelAlpha) / 100).toFixed(2);
      const blurPx = Number(themeCfg.panelBlur) || 0;
      liveGlass.style.setProperty('background', 'rgba(var(--surface-rgb), ' + a + ')', 'important');
      liveGlass.style.setProperty('backdrop-filter', 'blur(' + blurPx + 'px) saturate(140%)', 'important');
      liveGlass.style.setProperty('-webkit-backdrop-filter', 'blur(' + blurPx + 'px) saturate(140%)', 'important');
    }

    const t = isStealth ? 'Workspace' : (themeCfg.title || 'DISPATCH').trim();
    const tag = isStealth ? '' : (themeCfg.tag || '').trim();
    const motto = isStealth ? '' : (themeCfg.motto || '').trim();
    const wordsHtml = buildFlagWordsHtml(motto);

    $('brandTitleEl').textContent = t;
    $('stageEmptyTitle').textContent = t;
    if ($('authCardTitle')) $('authCardTitle').textContent = t;
    const sessionTag = String(window.__dispatchSessionTag || '').trim();
    const shownTag = isStealth ? 'CRM' : (sessionTag || (themeOwner ? tag : ''));
    $('brandTagEl').textContent = shownTag;
    $('brandTagEl').style.display = shownTag ? '' : 'none';
    $('stageSigilTag').textContent = shownTag || t;
    $('stageRibbonTag').textContent = shownTag || t;

    const mottoEl = $('brandMottoEl');
    if (motto && !isStealth) {
      mottoEl.style.display = '';
      mottoEl.setAttribute('aria-label', motto);
      mottoEl.innerHTML = `<span class="motto-words">${wordsHtml}</span>`;
      $('stageSigilMotto').innerHTML = wordsHtml;
      $('stageRibbonMotto').innerHTML = wordsHtml;
    } else {
      mottoEl.style.display = 'none';
      $('stageSigilMotto').innerHTML = '';
      $('stageRibbonMotto').innerHTML = '';
    }
    document.title = isStealth ? 'Workspace · Atendimento' : 'DispatchBrazil';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isStealth ? '#141C2B' : '#050706');

    const chkStealth = $('chkStealthMode');
    if (chkStealth) chkStealth.checked = isStealth;
    const btnStealth = $('btnStealthMode');
    if (btnStealth) {
      btnStealth.setAttribute('aria-pressed', String(isStealth));
      const lbl = btnStealth.querySelector('.btn-label');
      if (lbl) lbl.textContent = isStealth ? 'Oculto ativo' : 'Modo oculto';
    }
    const btnLoginStealth = $('btnLoginStealth');
    if (btnLoginStealth) {
      btnLoginStealth.setAttribute('aria-pressed', String(isStealth));
      const sp = btnLoginStealth.querySelector('span');
      if (sp) sp.textContent = isStealth ? 'Sair do modo oculto' : 'Modo oculto';
    }

    renderLogoVisuals();
    renderSymbols();

    $('rngLogoSize').value = themeCfg.logoSize;
    $('valLogoSize').textContent = themeCfg.logoSize + 'px';
    $('rngZoom').value = themeCfg.zoom;
    $('valZoom').textContent = themeCfg.zoom + '%';
    $('rngPosX').value = themeCfg.posX;
    $('valPosX').textContent = themeCfg.posX + '%';
    $('rngPosY').value = themeCfg.posY;
    $('valPosY').textContent = themeCfg.posY + '%';
    $('rngBright').value = themeCfg.bright;
    $('valBright').textContent = themeCfg.bright + '%';
    $('rngScrim').value = themeCfg.scrim;
    $('valScrim').textContent = themeCfg.scrim + '%';
    $('rngAlpha').value = themeCfg.panelAlpha;
    $('valAlpha').textContent = themeCfg.panelAlpha + '%';
    $('rngBlur').value = themeCfg.panelBlur;
    $('valBlur').textContent = themeCfg.panelBlur + 'px';
    $('customAccent').value = accentHex;
    $('cfgTag').value = themeCfg.tag;
    $('cfgMotto').value = themeCfg.motto;

    document.querySelectorAll('[data-logo-preset]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.logoPreset === themeCfg.logoPreset));
    });
    document.querySelectorAll('[data-logo-frame-opt]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.logoFrameOpt === themeCfg.logoFrame));
    });
    document.querySelectorAll('[data-symbol-opt]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.symbolOpt === themeCfg.symbolPack));
    });
    document.querySelectorAll('[data-font-opt]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.fontOpt === themeCfg.fontPack));
    });
    document.querySelectorAll('[data-motto-style-opt]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.mottoStyleOpt === themeCfg.mottoStyle));
    });
    document.querySelectorAll('[data-stage-overlay-opt]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.stageOverlayOpt === themeCfg.stageOverlay));
    });
    document.querySelectorAll('[data-flag-bar-opt]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.flagBarOpt === themeCfg.flagBar));
    });
    document.querySelectorAll('[data-bg-preset]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.bgPreset === themeCfg.bgSrc));
    });
    document.querySelectorAll('[data-client-bg]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.clientBg === themeCfg.bgSrc));
    });
    document.querySelectorAll('[data-fit-opt]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.fitOpt === themeCfg.fit));
    });
    document.querySelectorAll('[data-layout-opt]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.layoutOpt === themeCfg.layout));
    });
    const wideBtn = $('btnWideMode');
    if (wideBtn) {
      const isWideLayout = themeCfg.layout === 'wide';
      wideBtn.setAttribute('aria-pressed', String(isWideLayout));
      const lbl = wideBtn.querySelector('.btn-label');
      if (lbl) lbl.textContent = isWideLayout ? 'Dividir tela' : 'Tela cheia';
      wideBtn.title = isWideLayout
        ? 'Voltar para visualização dividida com arte/checker'
        : 'Expandir painel para tela cheia (melhor campo de visão)';
    }
    document.querySelectorAll('[data-theme-opt]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.themeOpt === themeCfg.theme && !themeCfg.customAccent));
    });
    document.querySelectorAll('[data-radius-opt]').forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.radiusOpt) === Number(themeCfg.radius)));
    });

    const layoutChanged = !themePainted
      || themeCfg.layout !== prevLayout
      || Number(themeCfg.consoleWidth || 0) !== prevWidth;
    themePainted = true;
    if (layoutChanged) {
      consoleHoverExpanded = false;
      syncConsoleWidthState();
    }

    if (persistLocal) {
      themeCfg.updatedAt = Date.now();
      try { localStorage.setItem(THEME_LS, JSON.stringify(themeCfg)); } catch {}
      scheduleClientThemeSave();
    }
  }

  try {
    let localSaved = JSON.parse(localStorage.getItem(THEME_LS) || 'null');
    if (!localSaved) {
      const prev = JSON.parse(localStorage.getItem(THEME_LS_PREV) || 'null');
      if (prev) {
        localSaved = { ...prev, stageOverlay: 'checker' };
      }
    }
    const bootStealthPref = localStorage.getItem('dispatch_stealth_v1');
    const initialCfg = { ...(localSaved || DEFAULT_THEME) };
    if (bootStealthPref === '1') initialCfg.stealthMode = true;
    else if (bootStealthPref === '0') initialCfg.stealthMode = false;
    applyTheme(initialCfg, false);
  } catch {
    applyTheme(DEFAULT_THEME, false);
  }

  window.addEventListener('storage', (e) => {
    if (e.key === THEME_LS && e.newValue) {
      try { applyTheme(JSON.parse(e.newValue), false); } catch {}
    }
  });

  function activeThemeStorageKey() {
    const wsId = String(window.__dispatchActiveWsId || '').trim();
    if (window.__dispatchIsImpersonating && wsId) return `${THEME_LS}:imp:${wsId}`;
    return wsId && wsId !== 'ws_admin' ? `${THEME_LS}:${wsId}` : THEME_LS;
  }

  async function loadServerThemeIfNeeded() {
    try {
      const r = await fetch('/v1/panel-config', { credentials: 'same-origin', cache: 'no-store' });
      if (!r.ok) return;
      const data = await r.json().catch(() => ({}));
      if (data?.config) {
        const lsKey = activeThemeStorageKey();
        const localRaw = localStorage.getItem(lsKey);
        let localTs = 0;
        if (localRaw) {
          try { localTs = Number(JSON.parse(localRaw)?.updatedAt || 0); } catch {}
        }
        const srvTs = Number(data.config.updatedAt || 0);
        if (window.__dispatchIsImpersonating || !localRaw || srvTs > localTs) {
          applyTheme(data.config, false);
          if (!window.__dispatchIsImpersonating) {
            try { localStorage.setItem(lsKey, JSON.stringify(themeCfg)); } catch {}
          }
        }
      }
    } catch {}
  }

  function switchTab(name) {
    let targetSub = '';
    if (name === 'pacotes') {
      name = 'plano';
      targetSub = 'pacotes';
    }
    if (['acerto', 'contas', 'seguranca'].includes(name) && $('tab-' + name)?.classList.contains('is-hidden')) {
      name = 'disparo';
    }
    if (document.body.classList.contains('account-locked') && name !== 'plano') {
      showToast('Escolha um plano ou um pacote de créditos para liberar esta aba.', 'warn');
      name = 'plano';
    }
    if (name !== 'chat') {
      document.body.classList.remove('livechat-focus-mode');
      const focusBtn = $('btnLiveChatFocus');
      if (focusBtn) focusBtn.textContent = 'Tela cheia';
    }
    const viewName = (name === 'chat' || name === 'webhook') ? 'automacao' : name;
    let activeTabBtn = null;
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const isMatch = btn.dataset.tab === name;
      btn.setAttribute('aria-selected', String(isMatch));
      if (isMatch) activeTabBtn = btn;
    });
    if (activeTabBtn && window.innerWidth <= 960) {
      try { activeTabBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); } catch {}
    }
    document.querySelectorAll('.view').forEach((v) => {
      v.classList.toggle('active', v.id === 'view-' + viewName);
    });
    if ($('autoTopSectionHead')) {
      $('autoTopSectionHead').style.display = (name === 'chat' || name === 'webhook') ? 'none' : '';
    }
    if (name === 'chat') {
      window.DispatchWorkspace?.openLiveChat?.();
    } else if (name === 'webhook') {
      window.DispatchWorkspace?.openWebhook?.();
    } else if (name === 'automacao') {
      window.DispatchWorkspace?.openAutomationDefault?.();
    } else if (name === 'voz') {
      window.DispatchVoice?.loadAll?.();
    }
    if (targetSub === 'pacotes') {
      document.querySelector('[data-plano-sub="pacotes"]')?.click();
    }
    const bodyEl = document.querySelector('.console-body');
    if (bodyEl) bodyEl.scrollTop = 0;
    if (window.innerWidth <= 960) {
      const consoleEl = $('consoleMain');
      if (consoleEl) {
        const topbarH = document.querySelector('.topbar')?.getBoundingClientRect().height || 54;
        const targetY = Math.max(0, Math.round(consoleEl.getBoundingClientRect().top + window.scrollY - topbarH));
        if (window.scrollY > targetY + 24) {
          window.scrollTo({ top: targetY, behavior: 'smooth' });
        }
      }
    }
  }
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  $('btnJumpRastro').addEventListener('click', () => switchTab('rastro'));
  $('btnChkRastro').addEventListener('click', () => switchTab('rastro'));
  document.querySelectorAll('[data-chk-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      checkerFilter = btn.dataset.chkFilter;
      document.querySelectorAll('[data-chk-filter]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      renderChecker();
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('livechat-focus-mode')) {
      document.body.classList.remove('livechat-focus-mode');
      const focusBtn = $('btnLiveChatFocus');
      if (focusBtn) focusBtn.textContent = 'Tela cheia';
      return;
    }
    if (e.key === 'Escape' && $('customizerDrawer').classList.contains('open')) {
      closeDrawer();
      return;
    }
    if (e.altKey && ['1', '2', '3', '4', '5', '6'].includes(e.key)) {
      e.preventDefault();
      const tabs = ['chat', 'fila', 'disparo', 'automacao', 'webhook', 'canal'];
      switchTab(tabs[Number(e.key) - 1]);
    }
  });

  let lastNonWideLayout = themeCfg.layout === 'wide' ? 'split' : (themeCfg.layout || 'split');
  $('btnWideMode')?.addEventListener('click', () => {
    if (document.body.classList.contains('peek-art')) {
      document.body.classList.remove('peek-art');
      $('btnPeekArt')?.setAttribute('aria-pressed', 'false');
    }
    if (themeCfg.layout === 'wide') {
      applyTheme({ ...themeCfg, layout: lastNonWideLayout || 'split' });
    } else {
      lastNonWideLayout = themeCfg.layout || 'split';
      applyTheme({ ...themeCfg, layout: 'wide' });
    }
  });

  $('btnPeekArt').addEventListener('click', () => {
    const next = !document.body.classList.contains('peek-art');
    document.body.classList.toggle('peek-art', next);
    $('btnPeekArt').setAttribute('aria-pressed', String(next));
    syncConsoleWidthState();
  });

  // ===== Console Edge Stretch / Hover Resize Controller =====
  (() => {
    const pane = $('consoleMain');
    const rail = $('consoleResizeRail');
    const pill = $('consoleResizePill');
    const btnExpand = $('btnConsoleExpand');
    const btnAutoHover = $('btnConsoleAutoHover');
    const stagePane = document.querySelector('.stage-pane');
    if (!pane || !rail) return;

    let rafId = 0;
    let pendingW = 0;
    let enterTimer = null;
    let leaveTimer = null;
    let edgeYLocked = false;

    function updatePillY(clientY) {
      if (!pill || consoleResizing) return;
      const rect = pane.getBoundingClientRect();
      if (!rect.height) return;
      const bodyEl = pane.querySelector('.console-body');
      const bodyTop = bodyEl ? Math.max(0, bodyEl.offsetTop) : 112;
      const minY = Math.min(rect.height - 84, Math.max(128, bodyTop + 44));
      const maxY = Math.max(minY, rect.height - 84);
      const relY = Math.max(minY, Math.min(maxY, clientY - rect.top));
      pill.style.setProperty('--rail-y', Math.round(relY) + 'px');
    }

    // Show handle smoothly when cursor nears left edge of console
    pane.addEventListener('mousemove', (e) => {
      if (!isConsoleResizableActive() || consoleResizing) return;
      const rect = pane.getBoundingClientRect();
      const distLeft = e.clientX - rect.left;
      const near = distLeft >= -14 && distLeft <= 34;
      if (near) {
        if (!pane.classList.contains('is-edge-near') && !edgeYLocked) {
          updatePillY(e.clientY);
          edgeYLocked = true;
        }
        pane.classList.add('is-edge-near');
      } else if (!rail.matches(':hover')) {
        pane.classList.remove('is-edge-near');
        edgeYLocked = false;
      }
    });

    pane.addEventListener('mouseleave', () => {
      if (!consoleResizing) {
        pane.classList.remove('is-edge-near');
        edgeYLocked = false;
      }
    });

    rail.addEventListener('mouseenter', (e) => {
      if (!isConsoleResizableActive() || consoleResizing) return;
      if (!pill || !pill.contains(e.target)) {
        updatePillY(e.clientY);
      }
    });

    // Drag left/right anywhere on the rail (except the pill buttons)
    rail.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !isConsoleResizableActive()) return;
      if (e.target.closest('.console-resize-btn')) return;

      e.preventDefault();
      clearTimeout(enterTimer);
      clearTimeout(leaveTimer);
      clearTimeout(consoleAnimTimer);
      consoleResizing = true;
      consoleHoverExpanded = false;

      const shell = document.querySelector('.shell');
      if (shell) shell.classList.remove('is-console-animating');
      document.body.classList.add('is-console-resizing');
      rail.setPointerCapture(e.pointerId);

      const bounds = getConsoleBounds();
      pendingW = Math.round(pane.getBoundingClientRect().width) || bounds.defaultW;
      syncConsoleWidthState(pendingW);

      const onMove = (ev) => {
        const b = getConsoleBounds();
        pendingW = Math.max(b.minW, Math.min(b.maxW, Math.round(b.vw - ev.clientX - b.marginRight)));
        if (!rafId) {
          rafId = requestAnimationFrame(() => {
            rafId = 0;
            syncConsoleWidthState(pendingW);
          });
        }
      };

      const finish = () => {
        rail.removeEventListener('pointermove', onMove);
        rail.removeEventListener('pointerup', finish);
        rail.removeEventListener('pointercancel', finish);
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        consoleResizing = false;
        document.body.classList.remove('is-console-resizing');
        const b = getConsoleBounds();
        const committed = Math.abs(pendingW - b.defaultW) <= 14 ? 0 : pendingW;
        themeCfg = sanitizeTheme({ ...themeCfg, consoleWidth: committed });
        themeCfg.updatedAt = Date.now();
        try { localStorage.setItem(THEME_LS, JSON.stringify(themeCfg)); } catch {}
        syncConsoleWidthState();
        scheduleClientThemeSave();
      };

      rail.addEventListener('pointermove', onMove);
      rail.addEventListener('pointerup', finish);
      rail.addEventListener('pointercancel', finish);
    });

    function toggleExpandWidth() {
      if (!isConsoleResizableActive()) return;
      clearTimeout(enterTimer);
      clearTimeout(leaveTimer);
      consoleHoverExpanded = false;
      const bounds = getConsoleBounds();
      const curW = Math.round(pane.getBoundingClientRect().width) || bounds.defaultW;
      if (curW >= 660) {
        animateConsoleWidth(0, true);
      } else {
        animateConsoleWidth(bounds.expandedW, true);
      }
    }

    rail.addEventListener('dblclick', (e) => {
      if (e.target.closest('.console-resize-btn')) return;
      toggleExpandWidth();
    });

    if (btnExpand) {
      btnExpand.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleExpandWidth();
      });
    }

    function setAutoHoverMode(enabled, notify = true) {
      clearTimeout(enterTimer);
      clearTimeout(leaveTimer);
      consoleHoverExpanded = false;
      applyTheme({ ...themeCfg, consoleAutoHover: Boolean(enabled) }, true);
      scheduleClientThemeSave();
      if (notify) {
        showToast(
          enabled
            ? 'Auto-esticar ao passar o mouse ativado.'
            : 'Auto-esticar ao passar o mouse desativado.',
          enabled ? 'ok' : ''
        );
      }
    }

    if (btnAutoHover) {
      btnAutoHover.addEventListener('click', (e) => {
        e.stopPropagation();
        setAutoHoverMode(!themeCfg.consoleAutoHover, true);
      });
    }

    // Optional Auto-Hover Stretch: expand when hovering console, restore when returning to stage
    pane.addEventListener('mouseenter', () => {
      if (!themeCfg.consoleAutoHover || !isConsoleResizableActive() || consoleResizing) return;
      clearTimeout(leaveTimer);
      const bounds = getConsoleBounds();
      const baseW = themeCfg.consoleWidth > 0 ? themeCfg.consoleWidth : bounds.defaultW;
      const targetW = Math.min(bounds.maxW, Math.max(bounds.expandedW, baseW + 200));
      if (baseW >= targetW - 24) return;
      clearTimeout(enterTimer);
      enterTimer = setTimeout(() => {
        if (!themeCfg.consoleAutoHover || consoleResizing || !isConsoleResizableActive()) return;
        consoleHoverExpanded = true;
        animateConsoleWidth(targetW, false);
      }, 110);
    });

    if (stagePane) {
      stagePane.addEventListener('mouseenter', () => {
        if (!consoleHoverExpanded || consoleResizing) return;
        clearTimeout(enterTimer);
        clearTimeout(leaveTimer);
        leaveTimer = setTimeout(() => {
          if (!consoleHoverExpanded || consoleResizing) return;
          consoleHoverExpanded = false;
          animateConsoleWidth(themeCfg.consoleWidth || 0, false);
        }, 180);
      });
    }

    // Keyboard resize support
    rail.addEventListener('keydown', (e) => {
      if (!isConsoleResizableActive()) return;
      const bounds = getConsoleBounds();
      const curW = Math.round(pane.getBoundingClientRect().width) || bounds.defaultW;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        animateConsoleWidth(Math.min(bounds.maxW, curW + 40), true);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        animateConsoleWidth(Math.max(bounds.minW, curW - 40), true);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleExpandWidth();
      } else if (e.key === 'Home') {
        e.preventDefault();
        animateConsoleWidth(0, true);
      }
    });

    // Customizer drawer width slider, reset, and auto-hover checkbox
    $('rngConsoleWidth')?.addEventListener('input', (e) => {
      consoleHoverExpanded = false;
      applyTheme({ ...themeCfg, consoleWidth: Number(e.target.value) }, true);
      scheduleClientThemeSave();
    });
    $('btnResetConsoleWidth')?.addEventListener('click', () => {
      consoleHoverExpanded = false;
      animateConsoleWidth(0, true);
      showToast('Largura do console restaurada.', 'ok');
    });
    $('chkConsoleAutoHover')?.addEventListener('change', (e) => {
      setAutoHoverMode(e.target.checked, false);
    });

    window.addEventListener('resize', () => {
      if (!consoleResizing) syncConsoleWidthState();
    });
  })();

  function openDrawer() {
    ensureOptionalFontsLoaded();
    $('drawerScrim').classList.add('open');
    $('customizerDrawer').classList.add('open');
    $('customizerDrawer').setAttribute('aria-hidden', 'false');
    $('btnCustomize').setAttribute('aria-expanded', 'true');
  }
  function closeDrawer() {
    if ($('customizerDrawer').contains(document.activeElement)) $('btnCustomize').focus();
    $('drawerScrim').classList.remove('open');
    $('customizerDrawer').classList.remove('open');
    $('customizerDrawer').setAttribute('aria-hidden', 'true');
    $('btnCustomize').setAttribute('aria-expanded', 'false');
  }
  $('btnCustomize').addEventListener('click', () => {
    if ($('customizerDrawer').classList.contains('open')) closeDrawer();
    else openDrawer();
  });
  $('btnCloseDrawer').addEventListener('click', closeDrawer);
  $('drawerScrim').addEventListener('click', closeDrawer);

  document.querySelectorAll('[data-logo-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyTheme({ ...themeCfg, logoPreset: btn.dataset.logoPreset, customLogo: '' });
      saveClientThemeNow('');
    });
  });
  document.querySelectorAll('[data-logo-frame-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyTheme({ ...themeCfg, logoFrame: btn.dataset.logoFrameOpt });
      saveClientThemeNow('');
    });
  });
  document.querySelectorAll('[data-symbol-opt]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme({ ...themeCfg, symbolPack: btn.dataset.symbolOpt }));
  });
  document.querySelectorAll('[data-font-opt]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme({ ...themeCfg, fontPack: btn.dataset.fontOpt }));
  });
  document.querySelectorAll('[data-motto-style-opt]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme({ ...themeCfg, mottoStyle: btn.dataset.mottoStyleOpt }));
  });
  document.querySelectorAll('[data-stage-overlay-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.stageOverlayOpt === 'limpo' ? 'limpo' : 'checker';
      applyTheme({ ...themeCfg, stageOverlay: next });
      saveClientThemeNow('');
    });
  });
  document.querySelectorAll('[data-flag-bar-opt]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme({ ...themeCfg, flagBar: btn.dataset.flagBarOpt }));
  });
  $('rngLogoSize').addEventListener('input', (e) => applyTheme({ ...themeCfg, logoSize: Number(e.target.value) }));

  function makeArtCard(src, attr, label) {
    const btn = document.createElement('button');
    btn.className = 'art-card';
    btn.type = 'button';
    btn.dataset[attr] = src;
    btn.setAttribute('aria-pressed', 'false');
    const img = document.createElement('img');
    img.className = 'art-thumb';
    img.src = src && src.startsWith('/assets/dispatch-art-') && !src.includes('?') ? `${src}?v=2` : src;
    img.alt = 'Arte ' + label;
    img.loading = 'lazy';
    img.draggable = false;
    const cap = document.createElement('span');
    cap.className = 'art-caption';
    cap.textContent = label;
    btn.append(img, cap);
    return btn;
  }
  const extraArts = Array.from({ length: 18 }, (_, i) => `/assets/dispatch-art-s${String(i + 1).padStart(2, '0')}.webp`);
  const clientArtGrid = document.querySelector('[aria-label="Artes do cliente"]');
  const adminArtGrid = document.querySelector('[aria-label="Fundo oficial"]');
  extraArts.forEach((src, i) => {
    const label = String(i + 1).padStart(2, '0');
    if (clientArtGrid) clientArtGrid.append(makeArtCard(src, 'clientBg', label));
    if (adminArtGrid) {
      const blank = adminArtGrid.querySelector('[data-bg-preset="none"]');
      adminArtGrid.insertBefore(makeArtCard(src, 'bgPreset', label), blank);
    }
  });
  // Re-sync aria-pressed on dynamically appended cards
  document.querySelectorAll('[data-bg-preset]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.bgPreset === themeCfg.bgSrc));
  });
  document.querySelectorAll('[data-client-bg]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.clientBg === themeCfg.bgSrc));
  });

  // Apple-fluid 1:1 horizontal drag/swipe + momentum projection for Art carousels
  function centerSelectedArtCard(track, smooth = false) {
    if (!track) return;
    const active = track.querySelector('.art-card[aria-pressed="true"]');
    if (!active) return;
    const targetLeft = active.offsetLeft - (track.clientWidth - active.offsetWidth) / 2;
    track.scrollTo({ left: Math.max(0, targetLeft), behavior: smooth ? 'smooth' : 'auto' });
  }

  function initHorizontalArtCarousel(track) {
    if (!track) return;
    let pointerId = null;
    let startX = 0;
    let startScroll = 0;
    let dragging = false;
    let suppressClickUntil = 0;
    let samples = [];

    track.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return; // let native iOS/Android 120fps touch scroll-snap handle finger swipes
      if (e.button !== 0) return;
      pointerId = e.pointerId;
      startX = e.clientX;
      startScroll = track.scrollLeft;
      dragging = false;
      samples = [{ x: e.clientX, t: performance.now() }];
    });

    track.addEventListener('pointermove', (e) => {
      if (pointerId === null || e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      if (!dragging && Math.abs(dx) > 7) {
        dragging = true;
        track.classList.add('is-dragging');
        try { track.setPointerCapture(pointerId); } catch {}
      }
      if (dragging) {
        e.preventDefault();
        track.scrollLeft = startScroll - dx;
        const now = performance.now();
        samples.push({ x: e.clientX, t: now });
        while (samples.length > 6 && now - samples[0].t > 90) samples.shift();
      }
    });

    function finishPointerDrag(e) {
      if (pointerId === null || (e && e.pointerId !== pointerId)) return;
      const wasDragging = dragging;
      if (wasDragging) {
        suppressClickUntil = performance.now() + 180;
        track.classList.remove('is-dragging');
        try { track.releasePointerCapture(pointerId); } catch {}
        // Momentum projection: project resting position from release velocity
        if (samples.length >= 2) {
          const first = samples[0];
          const last = samples[samples.length - 1];
          const dt = Math.max(8, last.t - first.t);
          const velocityPxPerSec = ((first.x - last.x) / dt) * 1000;
          if (Math.abs(velocityPxPerSec) > 120) {
            const decel = 0.992;
            const projectedDelta = (velocityPxPerSec / 1000) * decel / (1 - decel);
            const rawTarget = track.scrollLeft + projectedDelta * 0.42;
            const step = 166;
            const snapped = Math.round(rawTarget / step) * step;
            track.scrollTo({ left: Math.max(0, snapped), behavior: 'smooth' });
          }
        }
      }
      pointerId = null;
      dragging = false;
      samples = [];
    }

    track.addEventListener('pointerup', finishPointerDrag);
    track.addEventListener('pointercancel', finishPointerDrag);

    track.addEventListener('click', (e) => {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    track.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && track.scrollWidth > track.clientWidth) {
        e.preventDefault();
        track.scrollLeft += e.deltaY;
      }
    }, { passive: false });

    requestAnimationFrame(() => centerSelectedArtCard(track, false));
  }

  initHorizontalArtCarousel(clientArtGrid);
  initHorizontalArtCarousel(adminArtGrid);

  document.querySelectorAll('[data-art-prev], [data-art-next]').forEach((navBtn) => {
    navBtn.addEventListener('click', () => {
      const isPrev = navBtn.hasAttribute('data-art-prev');
      const kind = navBtn.getAttribute('data-art-prev') || navBtn.getAttribute('data-art-next');
      const track = kind === 'client' ? clientArtGrid : adminArtGrid;
      if (!track) return;
      const step = Math.max(166, Math.round(track.clientWidth * 0.72));
      track.scrollBy({ left: isPrev ? -step : step, behavior: 'smooth' });
    });
  });

  function toggleStealthMode(forceVal) {
    const nextVal = typeof forceVal === 'boolean' ? forceVal : !themeCfg.stealthMode;
    if (nextVal) {
      document.body.classList.remove('peek-art');
      const peekBtn = $('btnPeekArt');
      if (peekBtn) peekBtn.setAttribute('aria-pressed', 'false');
    }
    applyTheme({ ...themeCfg, stealthMode: nextVal }, true);
    saveClientThemeNow(nextVal ? 'Modo oculto White ativado.' : 'Visual original restaurado.');
    if (!nextVal) {
      requestAnimationFrame(() => {
        centerSelectedArtCard(clientArtGrid, false);
        centerSelectedArtCard(adminArtGrid, false);
      });
    }
  }

  $('btnStealthMode')?.addEventListener('click', () => toggleStealthMode());
  $('btnLoginStealth')?.addEventListener('click', () => toggleStealthMode());
  $('chkStealthMode')?.addEventListener('change', (e) => toggleStealthMode(Boolean(e.target.checked)));

  window.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'o' || e.key === 'O' || e.key === 'w' || e.key === 'W')) {
      e.preventDefault();
      toggleStealthMode();
    }
  });

  $('btnCustomize')?.addEventListener('click', () => {
    setTimeout(() => {
      centerSelectedArtCard(clientArtGrid, false);
      centerSelectedArtCard(adminArtGrid, false);
    }, 60);
  });

  document.querySelectorAll('[data-bg-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyTheme({ ...themeCfg, bgSrc: btn.dataset.bgPreset });
      centerSelectedArtCard(adminArtGrid, true);
    });
  });
  document.querySelectorAll('[data-client-bg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyTheme({ ...themeCfg, bgSrc: btn.dataset.clientBg });
      centerSelectedArtCard(clientArtGrid, true);
      saveClientThemeNow('Arte salva nesta conta.');
    });
  });
  document.querySelectorAll('[data-fit-opt]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme({ ...themeCfg, fit: btn.dataset.fitOpt }));
  });
  document.querySelectorAll('[data-layout-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyTheme({ ...themeCfg, layout: btn.dataset.layoutOpt });
      saveClientThemeNow('Modo de tela salvo nesta conta.');
    });
  });
  document.querySelectorAll('[data-theme-opt]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme({ ...themeCfg, theme: btn.dataset.themeOpt, customAccent: '' }));
  });
  document.querySelectorAll('[data-radius-opt]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme({ ...themeCfg, radius: Number(btn.dataset.radiusOpt) }));
  });

  $('rngZoom').addEventListener('input', (e) => { applyTheme({ ...themeCfg, zoom: Number(e.target.value) }); scheduleClientThemeSave(); });
  $('rngPosX').addEventListener('input', (e) => { applyTheme({ ...themeCfg, posX: Number(e.target.value) }); scheduleClientThemeSave(); });
  $('rngPosY').addEventListener('input', (e) => { applyTheme({ ...themeCfg, posY: Number(e.target.value) }); scheduleClientThemeSave(); });
  $('rngBright').addEventListener('input', (e) => { applyTheme({ ...themeCfg, bright: Number(e.target.value) }); scheduleClientThemeSave(); });
  $('rngScrim').addEventListener('input', (e) => { applyTheme({ ...themeCfg, scrim: Number(e.target.value) }); scheduleClientThemeSave(); });
  $('rngAlpha').addEventListener('input', (e) => applyTheme({ ...themeCfg, panelAlpha: Number(e.target.value) }));
  $('rngBlur').addEventListener('input', (e) => applyTheme({ ...themeCfg, panelBlur: Number(e.target.value) }));
  $('customAccent').addEventListener('input', (e) => applyTheme({ ...themeCfg, customAccent: e.target.value }));
  $('cfgTag').addEventListener('input', (e) => applyTheme({ ...themeCfg, tag: e.target.value }));
  $('cfgMotto').addEventListener('input', (e) => { applyTheme({ ...themeCfg, motto: e.target.value }); scheduleClientThemeSave(); });

  $('btnApplyBgUrl').addEventListener('click', () => {
    const u = $('bgUrlInput').value.trim();
    if (!u) return;
    applyTheme({ ...themeCfg, bgSrc: u });
    showToast('Imagem aplicada pela URL.', 'ok');
  });

  $('bgFileUpload').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 1920;
        const maxH = 1200;
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        const ratio = Math.min(1, maxW / w, maxH / h);
        w = Math.round(w * ratio);
        h = Math.round(h * ratio);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        let dataUrl = canvas.toDataURL('image/webp', 0.88);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        }
        applyTheme({ ...themeCfg, bgSrc: dataUrl });
        showToast('Imagem carregada no painel.', 'ok');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  });

  $('btnResetTheme').addEventListener('click', () => {
    try { localStorage.removeItem(activeThemeStorageKey()); } catch {}
    localStorage.removeItem(THEME_LS);
    const resetCfg = themeOwner
      ? DEFAULT_THEME
      : { ...DEFAULT_THEME, symbolPack: 'limpo', stageOverlay: 'limpo' };
    applyTheme(resetCfg, true);
    showToast(themeOwner ? 'Visual restaurado para o padrão Anônimo BR.' : 'Visual restaurado para o padrão Limpo.', 'ok');
  });

  $('btnSaveServerTheme').addEventListener('click', async () => {
    if (!sessionAuthed && !getKey()) {
      showToast('Faça login para salvar suas preferências.', 'err');
      keyGate.classList.add('open');
      quickToken.focus();
      return;
    }
    const btn = $('btnSaveServerTheme');
    btn.disabled = true;
    themeCfg.updatedAt = Date.now();
    try { localStorage.setItem(THEME_LS, JSON.stringify(themeCfg)); } catch {}
    try {
      const r = await fetch('/v1/panel-config', {
        method: 'POST',
        headers: tokenHeaders(),
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ config: themeCfg }),
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        showToast('Preferências salvas na sua conta (sincronizadas em todos os aparelhos).', 'ok');
      } else {
        showToast(data.error || 'Falha ao salvar preferências.', 'err');
      }
    } catch {
      showToast('Sem conexão com o servidor.', 'err');
    } finally {
      btn.disabled = false;
    }
  });

  function getRawKey() { return (tokenInput?.value || '').trim(); }
  function getKey() { return sessionAuthed ? '__session__' : getRawKey(); }
  function setKey(val) {
    const clean = String(val || '').trim();
    if (tokenInput) tokenInput.value = clean;
    if (quickToken) quickToken.value = clean;
    if (clean) localStorage.setItem(KEY_LS, clean);
    else localStorage.removeItem(KEY_LS);
    if (keyStateLabel) keyStateLabel.textContent = clean ? 'Chave ativa da conta' : 'Para n8n / scripts';
    if (keyGate) keyGate.classList.toggle('open', !sessionAuthed && !clean);
  }

  setKey(localStorage.getItem(KEY_LS) || '');

  $('btnQuickUnlock').addEventListener('click', () => {
    const v = quickToken.value.trim();
    if (!v) { showToast('Cole a chave antes de destravar.', 'err'); return; }
    setKey(v);
    showToast('Chave aplicada.', 'ok');
    refreshAll();
  });
  quickToken.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('btnQuickUnlock').click();
  });

  $('btnSaveKey').addEventListener('click', () => {
    setKey(tokenInput.value);
    showToast('Chave salva neste navegador.', 'ok');
    refreshAll();
  });
  $('btnClearKey').addEventListener('click', () => {
    setKey('');
    showToast('Chave removida do navegador.');
  });
  $('btnToggleKey').addEventListener('click', () => {
    tokenInput.type = tokenInput.type === 'password' ? 'text' : 'password';
  });

  function tokenHeaders() {
    const h = { 'Content-Type': 'application/json' };
    const t = getRawKey();
    if (t && !sessionAuthed) h['X-Api-Key'] = t;
    return h;
  }

  function setStatus(el, text, kind) {
    el.textContent = text || '';
    const base = el.dataset.statusBase || 'inline-status';
    el.className = base + (kind ? ' ' + kind : '');
  }

  function cleanJid(jid) { return String(jid || '').split(':')[0].split('@')[0]; }

  function normalizePhoneClient(raw) {
    const s = String(raw || '').trim();
    const hasPlus = s.startsWith('+');
    const d = s.replace(/\D/g, '');
    if (!d) return '';
    if (hasPlus || d.length >= 12) return d;
    if (d.length <= 11) return '55' + d;
    return d;
  }

  function fmtTime(iso) {
    try {
      return new Date(iso).toLocaleString('pt-BR', {
        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
      });
    } catch {
      return iso || '';
    }
  }

  function fmtShortTime(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleTimeString('pt-BR', {
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      });
    } catch {
      return '';
    }
  }

  function fmtInterval(sec) {
    if (sec >= 120 && sec % 60 === 0) return (sec / 60) + ' min';
    return sec + 's';
  }

  function setMetric(id, text, kind = '') {
    const a = $(id);
    const b = $(id + 'W');
    if (a) { a.textContent = text; a.className = 'metric-val ' + kind; }
    if (b) { b.textContent = text; b.className = 'metric-val ' + kind; }
  }

  function setBanner(text, kind, ctaText = '', ctaFn = null, pillOverride = '') {
    bannerText.textContent = text;
    banner.className = 'alert-strip ' + (kind || 'warn');
    livePill.className = 'status-chip ' + (kind || 'warn');
    liveText.textContent =
      pillOverride ||
      (kind === 'ok' ? 'online' :
      kind === 'err' ? 'offline' :
      kind === 'warn' ? 'aguardando' : 'lendo');

    if (ctaText && ctaFn) {
      bannerAction.textContent = ctaText;
      bannerAction.style.display = 'inline-block';
      bannerAction.onclick = ctaFn;
    } else {
      bannerAction.style.display = 'none';
      bannerAction.onclick = null;
    }
  }

  $('phone').addEventListener('input', () => {
    const norm = normalizePhoneClient($('phone').value);
    const preview = $('phonePreview');
    if (!norm) {
      preview.textContent = 'DDI + DDD + número';
      preview.className = 'field-meta';
      return;
    }
    const me = cleanJid(connectedMeRaw);
    if (me && norm === me) {
      preview.textContent = 'Mesmo número da sessão (use outro destino)';
      preview.className = 'field-meta warn';
    } else {
      preview.textContent = 'Envio para: +' + norm;
      preview.className = 'field-meta ok';
    }
  });

  $('message').addEventListener('input', () => {
    const n = $('message').value.length;
    $('msgChars').textContent = n + (n === 1 ? ' caractere' : ' caracteres');
  });
  $('message').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      $('btnSend').click();
    }
  });
  $('btnClearDirect').addEventListener('click', () => {
    $('phone').value = '';
    $('message').value = '';
    $('phonePreview').textContent = 'DDI + DDD + número';
    $('phonePreview').className = 'field-meta';
    $('msgChars').textContent = '0 caracteres';
    directMediaId = '';
    renderMediaAttachmentUI('direct');
    setStatus(statusEl, '', '');
  });

  // ===== Media, Visual Attachments (Image / Video MP4 / PDF), Combo Funnel & Smart Live Voice Recorder (v4.1.0) =====
  function mediaIconForKind(kind) {
    if (kind === 'audio') return '[ÁUDIO]';
    if (kind === 'image') return '[IMG]';
    if (kind === 'video') return '[MP4]';
    return '[PDF]';
  }

  function mediaLabelForKind(kind) {
    if (kind === 'audio') return 'Áudio PTT Blindado';
    if (kind === 'image') return 'Imagem';
    if (kind === 'video') return 'Vídeo MP4';
    return 'Documento PDF';
  }

  function populateAllMediaSelects() {
    const opts = '<option value="">Cofre de mídias salvas...</option>' + mediaLibrary.map((m) => {
      const ico = mediaIconForKind(m.kind);
      const kb = Math.max(1, Math.round((m.sizeBytes || 0) / 1024));
      const secTxt = m.seconds ? ` · ${m.seconds}s` : '';
      return `<option value="${escapeHtml(m.id)}">${ico} ${escapeHtml(m.filename)} (${kb} KB${secTxt})</option>`;
    }).join('');
    ['directMediaLibSelect', 'campMediaLibSelect'].forEach((id) => {
      const sel = $(id);
      if (sel) sel.innerHTML = opts;
    });
    const cadOpts = '<option value="">Sem mídia</option>' + mediaLibrary.map((m) => {
      const ico = mediaIconForKind(m.kind);
      return `<option value="${escapeHtml(m.id)}">${ico} ${escapeHtml(m.filename)}</option>`;
    }).join('');
    ['cadMedia0', 'cadMedia1', 'cadMedia2'].forEach((id) => {
      const sel = $(id);
      if (!sel) return;
      const prev = sel.value;
      sel.innerHTML = cadOpts;
      if (prev) sel.value = prev;
    });
  }

  async function loadMediaLibrary() {
    if (!getKey()) return;
    try {
      const r = await fetch('/v1/media', { headers: tokenHeaders(), credentials: 'same-origin' });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        mediaLibrary = data.items || [];
        populateAllMediaSelects();
        renderMediaAttachmentUI('direct');
        renderMediaAttachmentUI('camp');
      }
    } catch {}
  }

  function updateComboFunnelBanner(target) {
    const isDirect = target === 'direct';
    const banner = $(isDirect ? 'directComboBanner' : 'campComboBanner');
    if (!banner) return;
    const mediaId = isDirect ? directMediaId : campMediaId;
    const voiceOn = Boolean($(isDirect ? 'directVoiceToggle' : 'campVoiceToggle')?.checked);
    const asset = mediaId ? mediaLibrary.find((m) => m.id === mediaId) : null;
    if (asset && asset.kind !== 'audio' && voiceOn) {
      const visualName = asset.kind === 'video' ? 'o Vídeo MP4' : asset.kind === 'image' ? 'a Imagem' : 'o PDF';
      const vName = window.DispatchVoice?.getSelectedVoiceLabel?.(target) || 'Voz Gerada';
      banner.style.display = '';
      banner.innerHTML = `<strong>Combo Funil Ativo:</strong> envia ${visualName} primeiro (c/ anti-hash) e logo em seguida entra <strong>"gravando áudio..."</strong> com o PTT na voz <strong>${escapeHtml(vName)}</strong>.`;
    } else {
      banner.style.display = 'none';
      banner.innerHTML = '';
    }
  }

  function renderMediaAttachmentUI(target) {
    const isDirect = target === 'direct';
    const mediaId = isDirect ? directMediaId : campMediaId;
    const chip = $(isDirect ? 'directMediaChip' : 'campMediaChip');
    updateComboFunnelBanner(target);
    if (!isDirect) {
      updateQualityRadar?.();
      if ($('focusEditorModal')?.classList.contains('open')) updateFocusLivePreview?.();
    }
    if (!chip) return;
    if (!mediaId) {
      chip.style.display = 'none';
      chip.innerHTML = '';
      return;
    }
    const asset = mediaLibrary.find((m) => m.id === mediaId);
    const kind = asset?.kind || 'document';
    const fileUrl = `/v1/media/${encodeURIComponent(mediaId)}/file`;
    const kb = asset ? Math.max(1, Math.round((asset.sizeBytes || 0) / 1024)) + ' KB' : '';
    const secBadge = asset?.seconds ? `<span class="mini-tag">${asset.seconds}s</span>` : '';
    const voiceBadge = asset?.voiceLabel ? `<span class="mini-tag ok">${escapeHtml(asset.voiceLabel)}</span>` : '';

    let visualPrev = '';
    if (kind === 'image') {
      visualPrev = `<img class="media-thumb-preview" src="${fileUrl}" alt="Prévia da imagem" />`;
    } else if (kind === 'video') {
      visualPrev = `<video class="media-video-preview" src="${fileUrl}" muted playsinline controls preload="metadata"></video>`;
    } else if (kind === 'audio') {
      visualPrev = `<audio controls preload="none" src="${fileUrl}" style="height:30px;max-width:220px"></audio>`;
    }

    chip.style.display = 'flex';
    chip.innerHTML = `
      <div class="media-attached-card">
        ${visualPrev}
        <div class="media-attached-info">
          <div><span>${mediaLabelForKind(kind)}:</span> <strong>${escapeHtml(asset?.filename || mediaId)}</strong> ${kb ? `<span class="mono" style="font-size:0.7rem;color:var(--ink-3)">(${kb})</span>` : ''}</div>
          <div class="media-attached-badges">
            <span class="mini-tag ok">Cofre AES-256</span>
            <span class="mini-tag ok">Anti-Hash Único</span>
            ${secBadge}
            ${voiceBadge}
          </div>
        </div>
        <button class="link-btn is-danger" type="button" data-clear-media="${target}">Remover</button>
      </div>
    `;
    chip.querySelector('[data-clear-media]')?.addEventListener('click', () => {
      if (isDirect) directMediaId = '';
      else campMediaId = '';
      renderMediaAttachmentUI(target);
    });
  }

  async function uploadMediaBase64(target, { kind, filename, mimetype, dataBase64, ptt = true, voiceLabel = '' }) {
    const stEl = $(target === 'direct' ? 'directMediaStatus' : 'campMediaStatus');
    setStatus(stEl, 'Criptografando (AES-256) e preparando mídia na VPS...', 'warn');
    try {
      const r = await fetch('/v1/media/upload', {
        method: 'POST',
        headers: tokenHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify({ kind, filename, mimetype, dataBase64, ptt, voiceLabel }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok || !data.media) {
        setStatus(stEl, data.error || 'Falha ao subir arquivo.', 'err');
        return null;
      }
      mediaLibrary = [data.media, ...mediaLibrary.filter((m) => m.id !== data.media.id)];
      populateAllMediaSelects();
      if (target === 'direct') directMediaId = data.media.id;
      else campMediaId = data.media.id;
      renderMediaAttachmentUI(target);
      setStatus(stEl, `Blindado em AES-256: ${data.media.filename}`, 'ok');
      showToast(`Mídia anexada e criptografada (${data.media.kind}).`, 'ok');
      return data.media;
    } catch {
      setStatus(stEl, 'Erro de rede ao subir mídia.', 'err');
      return null;
    }
  }

  function handleMediaFileSelection(target, file) {
    const stEl = $(target === 'direct' ? 'directMediaStatus' : 'campMediaStatus');
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setStatus(stEl, 'Arquivo acima do limite de 20 MB.', 'err');
      showToast('Arquivo acima de 20 MB.', 'err');
      return;
    }
    const dock = $(target === 'direct' ? 'directMediaDock' : 'campMediaDock');
    if (dock && dock.style.display === 'none') dock.style.display = '';
    const reader = new FileReader();
    reader.onload = () => {
      const mime = file.type || 'application/octet-stream';
      const extLow = String(file.name || '').toLowerCase();
      const kind = mime.startsWith('image/')
        ? 'image'
        : (mime.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(extLow) && !mime.startsWith('audio/'))
          ? 'video'
          : mime.startsWith('audio/')
            ? 'audio'
            : 'document';
      uploadMediaBase64(target, {
        kind,
        filename: file.name,
        mimetype: mime,
        dataBase64: String(reader.result || ''),
        ptt: kind === 'audio',
      });
    };
    reader.readAsDataURL(file);
  }

  function wireMediaDock(target) {
    const isDirect = target === 'direct';
    const toggleBtn = $(isDirect ? 'btnDirectMediaToggle' : 'btnCampMediaToggle');
    const dock = $(isDirect ? 'directMediaDock' : 'campMediaDock');
    const dropzone = $(isDirect ? 'directMediaDropzone' : 'campMediaDropzone');
    const mainTa = $(isDirect ? 'message' : 'campMessage');
    const fileInp = $(isDirect ? 'directMediaFile' : 'campMediaFile');
    const libSel = $(isDirect ? 'directMediaLibSelect' : 'campMediaLibSelect');
    const recBtn = $(isDirect ? 'btnDirectRecPtt' : 'btnCampRecPtt');
    const recTimer = $(isDirect ? 'directRecTimer' : 'campRecTimer');
    const stEl = $(isDirect ? 'directMediaStatus' : 'campMediaStatus');

    toggleBtn?.addEventListener('click', () => {
      if (!dock) return;
      const open = dock.style.display === 'none';
      dock.style.display = open ? '' : 'none';
      if (open && !mediaLibrary.length) loadMediaLibrary();
    });

    libSel?.addEventListener('change', () => {
      const id = libSel.value;
      if (!id) return;
      if (isDirect) directMediaId = id;
      else campMediaId = id;
      renderMediaAttachmentUI(target);
      libSel.value = '';
    });

    fileInp?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) handleMediaFileSelection(target, file);
      e.target.value = '';
    });

    // Drag & Drop support on media dropzone and textarea
    [dropzone, mainTa].filter(Boolean).forEach((zone) => {
      zone.addEventListener('dragover', (e) => {
        if (e.dataTransfer?.types && [...e.dataTransfer.types].includes('Files')) {
          e.preventDefault();
          dropzone?.classList.add('is-dragover');
        }
      });
      zone.addEventListener('dragleave', () => dropzone?.classList.remove('is-dragover'));
      zone.addEventListener('drop', (e) => {
        dropzone?.classList.remove('is-dragover');
        const file = e.dataTransfer?.files?.[0];
        if (!file) return;
        // Let CSV/TXT files dropped onto phones list go to contacts, but media files go to media uploader
        if (/\.(csv|txt)$/i.test(file.name || '') && !file.type.startsWith('image/') && !file.type.startsWith('video/') && !file.type.startsWith('audio/')) {
          return;
        }
        e.preventDefault();
        handleMediaFileSelection(target, file);
      });
    });

    let recorder = null;
    let recStream = null;
    let recChunks = [];
    let recInterval = null;
    let recSec = 0;
    let recMonitor = null;
    const recMonitorEl = $(`${target}RecMonitor`);

    recBtn?.addEventListener('click', async () => {
      if (recorder && recorder.state === 'recording') {
        recorder.stop();
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setStatus(stEl, 'Microfone indisponível neste navegador (use HTTPS ou suba um arquivo .ogg/.mp3).', 'err');
        return;
      }
      try {
        recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeCandidates = ['audio/ogg; codecs=opus', 'audio/webm; codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4'];
        const chosenMime = typeof MediaRecorder.isTypeSupported === 'function'
          ? (mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '')
          : '';
        recorder = chosenMime ? new MediaRecorder(recStream, { mimeType: chosenMime }) : new MediaRecorder(recStream);
        recChunks = [];
        recSec = 0;
        recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) recChunks.push(ev.data); };
        recorder.onstop = () => {
          clearInterval(recInterval);
          const summary = recMonitor ? recMonitor.stop() : null;
          recMonitor = null;
          if (recTimer) recTimer.style.display = 'none';
          recBtn.classList.remove('is-recording');
          recBtn.textContent = 'Gravar PTT direto';
          recStream?.getTracks().forEach((t) => t.stop());
          const finalMime = recorder.mimeType || chosenMime || 'audio/mp4';
          const ext = finalMime.includes('ogg') ? '.ogg' : (finalMime.includes('mp4') || finalMime.includes('m4a') || finalMime.includes('aac')) ? '.m4a' : '.webm';
          const blob = new Blob(recChunks, { type: finalMime });
          if (blob.size < 200) {
            setStatus(stEl, 'Gravação muito curta.', 'warn');
            return;
          }
          if (summary && !summary.hadSpeech) {
            setStatus(stEl, `Áudio gravado, mas quase sem som (${summary.peakDb} dB). Cheque se o microfone não está mutado.`, 'warn');
          }
          const rd = new FileReader();
          rd.onload = () => {
            uploadMediaBase64(target, {
              kind: 'audio',
              filename: `voz-direta-${Date.now().toString().slice(-5)}${ext}`,
              mimetype: finalMime.split(';')[0].trim(),
              dataBase64: String(rd.result || ''),
              ptt: true,
              voiceLabel: 'Minha Voz Direta (OGG AES-256)',
            });
          };
          rd.readAsDataURL(blob);
        };
        recorder.start(250);
        recBtn.classList.add('is-recording');
        recBtn.textContent = 'Parar gravação';
        if (recTimer) { recTimer.style.display = ''; recTimer.textContent = '00:00'; }
        recMonitor = createMicMonitor(recMonitorEl, recStream);
        setStatus(stEl, 'Gravando sua voz direta (será convertida p/ OGG nativo + criptografada em AES-256)...', 'warn');
        recInterval = setInterval(() => {
          recSec++;
          const mm = String(Math.floor(recSec / 60)).padStart(2, '0');
          const ss = String(recSec % 60).padStart(2, '0');
          if (recTimer) recTimer.textContent = `${mm}:${ss}`;
        }, 1000);
      } catch {
        setStatus(stEl, 'Permissão de microfone negada ou exige HTTPS. Você pode subir um áudio .ogg/.mp3.', 'err');
      }
    });
  }
  wireMediaDock('direct');
  wireMediaDock('camp');

  // ===== Smart Live Voice Recorder: Speak Once -> Choose Output in Generated Encrypted Voice, Text X1, Audio+Text, or Blindada Direct Voice =====
  function setCampaignCopyText(newText) {
    const clean = String(newText ?? '');
    if ($('campMessage')) $('campMessage').value = clean;
    if ($('focusEditorTa') && $('focusEditorModal')?.classList.contains('open')) {
      $('focusEditorTa').value = clean;
    }
    syncActiveOccasionText?.();
    if ($('flowStepCopy')) $('flowStepCopy').classList.toggle('is-done', Boolean(clean.trim()));
    renderOccasionBar?.();
    markPreviewStaleIfNeeded?.();
    updateCampMsgMeter?.();
    updateQualityRadar?.();
    if ($('focusEditorModal')?.classList.contains('open')) updateFocusLivePreview?.();
  }

  function setTargetCopyText(target, newText) {
    if (target === 'direct') {
      if ($('message')) {
        $('message').value = String(newText ?? '');
        $('message').dispatchEvent(new Event('input'));
      }
    } else {
      setCampaignCopyText(newText);
    }
  }

  function wireLiveVoiceStudio(target) {
    const isDirect = target === 'direct';
    const prefix = isDirect ? 'directLive' : 'campLive';
    const toggleBtn = $(isDirect ? 'btnDirectLiveVoiceToggle' : 'btnCampLiveVoiceToggle');
    const closeBtn = $(isDirect ? 'btnDirectLiveVoiceClose' : 'btnCampLiveVoiceClose');
    const dock = $(`${prefix}VoiceDock`);
    const recBtn = $(`btn${isDirect ? 'Direct' : 'Camp'}LiveRec`);
    const timerEl = $(`${prefix}RecTimer`);
    const audioFileInp = $(`${prefix}AudioFile`);
    const voiceSel = $(`${prefix}VoiceId`);
    const addNameChk = $('campLiveAddName');
    const micMonitorEl = $(`${prefix}MicMonitor`);
    const stEl = $(`${prefix}Status`);
    const resBox = $(`${prefix}ResultBox`);
    const transcriptTa = $(`${prefix}TranscriptTa`);
    const audioWrap = $(`${prefix}AudioWrap`);
    const audioMeta = $(`${prefix}AudioMeta`);
    const audioPlayer = $(`${prefix}AudioPlayer`);

    const state = {
      rawTranscript: '',
      spokenTemplate: '',
      textTemplate: '',
      directBlindadaMedia: null,
      lastRecordedAudio: null,
      generatedVoice: null,
      activeMode: 'voice_generated',
      lastSynthesizedKey: '',
    };

    function highlightModeCards(mode) {
      state.activeMode = mode;
      dock?.querySelectorAll('[data-live-mode]').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.liveMode === mode);
      });
    }

    function activeDestUrl() {
      if (isDirect) {
        const curMsg = String($('message')?.value || '');
        const m = curMsg.match(/https?:\/\/[^\s]+/i);
        return m ? normalizeClientUrl(m[0]) : '';
      }
      return normalizeClientUrl($('quickLinkInput')?.value || $('copyGenDestUrl')?.value || $('copyGenUrl')?.value || '');
    }

    function extractLinksOnlyFromText(str) {
      const matches = String(str || '').match(/https?:\/\/[^\s]+|\{\{\s*(?:link|checkout|url|checkout_url|link_pagamento|carrinho)(?:\|[^}]*)?\s*\}\}/gi);
      if (matches && matches.length) return [...new Set(matches)].join('\n');
      return activeDestUrl();
    }

    function clearRawAudioMediaIfAttached() {
      const curId = isDirect ? directMediaId : campMediaId;
      if (!curId) return;
      const asset = mediaLibrary.find((m) => m.id === curId);
      if (!asset || asset.kind === 'audio') {
        if (isDirect) directMediaId = '';
        else campMediaId = '';
        renderMediaAttachmentUI(target);
      }
    }

    function toggleTargetGeneratedVoice(on, deliveryMode = 'audio_plus_links') {
      const mainToggle = $(isDirect ? 'directVoiceToggle' : 'campVoiceToggle');
      const mainBox = $(isDirect ? 'directVoiceOptionsBox' : 'campVoiceOptionsBox');
      const mainVoiceSel = $(isDirect ? 'directVoiceId' : 'campVoiceId');
      const mainDelivery = $(isDirect ? 'directVoiceDelivery' : 'campVoiceDelivery');
      if (voiceSel?.value && mainVoiceSel) mainVoiceSel.value = voiceSel.value;
      if (mainDelivery && deliveryMode) mainDelivery.value = deliveryMode;
      if (mainToggle) {
        mainToggle.checked = Boolean(on);
        if (mainBox) mainBox.style.display = on ? '' : 'none';
      }
      window.DispatchVoice?.updateVoiceSummaryBadges?.();
      updateComboFunnelBanner(target);
      if (!isDirect) {
        updateQualityRadar?.();
        if ($('focusEditorModal')?.classList.contains('open')) updateFocusLivePreview?.();
      }
    }

    async function ensureGeneratedPreviewForCurrentScript() {
      const curScript = String(transcriptTa?.value || state.spokenTemplate || state.rawTranscript || '').trim();
      const vid = voiceSel?.value || $(isDirect ? 'directVoiceId' : 'campVoiceId')?.value || 'edge:pt-BR-AntonioNeural';
      const isClone = vid.startsWith('clone:');
      const hasRawAudio = Boolean(state.lastRecordedAudio?.dataBase64);
      const hasTemplateVars = curScript.includes('{{');
      const baseSpoken = String(state.spokenTemplate || state.rawTranscript || '').trim();
      const userEditedText = Boolean(baseSpoken && curScript && curScript !== baseSpoken);
      const useDirectVc = isClone && hasRawAudio && !hasTemplateVars && !userEditedText;
      if (!curScript && !useDirectVc) return null;

      const cacheKey = useDirectVc
        ? `vc::${vid}::${state.lastRecordedAudio.filename || ''}`
        : `${vid}::${curScript}`;
      if (state.generatedVoice && state.lastSynthesizedKey === cacheKey) {
        return state.generatedVoice;
      }
      setStatus(
        stEl,
        useDirectVc
          ? 'Convertendo sua fala direto para o timbre clonado (Voz-para-Voz Seed-VC · ~3s)...'
          : 'Gerando áudio na Voz Criptografada selecionada...',
        'warn'
      );
      try {
        const bodyPayload = useDirectVc
          ? {
              dataBase64: state.lastRecordedAudio.dataBase64,
              mimetype: state.lastRecordedAudio.mimetype,
              filename: state.lastRecordedAudio.filename,
              skipStt: true,
              directVoiceConvert: true,
              addFirstName: false,
              isCampaign: !isDirect,
              synthesizePreview: true,
              saveGeneratedToMedia: true,
              voiceId: vid,
            }
          : {
              overrideTranscript: curScript,
              addFirstName: false,
              isCampaign: !isDirect,
              synthesizePreview: true,
              voiceId: vid,
            };
        const r = await fetch('/v1/voices/live-record', {
          method: 'POST',
          headers: tokenHeaders(),
          credentials: 'same-origin',
          body: JSON.stringify(bodyPayload),
        });
        const data = await r.json().catch(() => ({}));
        if (r.ok && data.ok && data.generatedVoice) {
          state.generatedVoice = data.generatedVoice;
          state.lastSynthesizedKey = cacheKey;
          const tag = data.generatedVoice.directVc ? 'Voz-para-Voz Direto · Sotaque Real' : 'Cofre AES-256';
          setStatus(stEl, `Pronto na voz "${data.generatedVoice.voiceName}" (${data.generatedVoice.seconds}s · ${tag})`, 'ok');
          return data.generatedVoice;
        }
        setStatus(stEl, data.error || 'Falha ao gerar prévia na voz selecionada.', 'err');
      } catch {
        setStatus(stEl, 'Erro de conexão ao gerar voz.', 'err');
      }
      return null;
    }

    async function applyLiveOutputMode(mode, { autoPlay = true } = {}) {
      let editedText = String(transcriptTa?.value || '').trim();
      if (!editedText && mode !== 'voice_direct') {
        editedText = mode === 'text_only'
          ? (state.textTemplate || state.spokenTemplate || state.rawTranscript || '')
          : (state.spokenTemplate || state.rawTranscript || state.textTemplate || '');
        if (editedText && transcriptTa) transcriptTa.value = editedText;
      }
      if (!editedText && mode !== 'voice_direct' && !(state.lastRecordedAudio?.dataBase64 && (mode === 'voice_generated' || mode === 'voice_and_text'))) {
        setStatus(stEl, 'Grave sua fala ou digite o roteiro acima primeiro.', 'warn');
        return;
      }
      highlightModeCards(mode);

      if (mode === 'text_only') {
        // Pure written WhatsApp X1 message (digitando...)
        const writtenCopy = (editedText === state.spokenTemplate && state.textTemplate)
          ? state.textTemplate
          : editedText;
        clearRawAudioMediaIfAttached();
        toggleTargetGeneratedVoice(false);
        setTargetCopyText(target, writtenCopy);
        if (audioWrap) audioWrap.style.display = 'none';
        setStatus(stEl, 'Modo TEXTO ativado: sua fala vai sair escrita como conversa X1 (com "digitando...").', 'ok');
        showToast('Saída definida para Texto Escrito X1!', 'ok');
        return;
      }

      if (mode === 'voice_direct') {
        // User's own recorded timbre converted to native OGG/Opus + encrypted AES-256 + Anti-Hash
        if (!state.directBlindadaMedia?.id) {
          setStatus(stEl, 'Grave pelo microfone ou suba um áudio para usar sua Voz Direta Blindada.', 'warn');
          return;
        }
        toggleTargetGeneratedVoice(false);
        mediaLibrary = [state.directBlindadaMedia, ...mediaLibrary.filter((m) => m.id !== state.directBlindadaMedia.id)];
        populateAllMediaSelects();
        if (isDirect) directMediaId = state.directBlindadaMedia.id;
        else campMediaId = state.directBlindadaMedia.id;
        renderMediaAttachmentUI(target);
        // Keep ONLY destination URLs/variables in companion text so PTT never sends duplicate spoken transcript below
        const linksOnly = extractLinksOnlyFromText(editedText || state.spokenTemplate || '');
        setTargetCopyText(target, linksOnly || '');
        if (audioWrap && audioPlayer) {
          audioWrap.style.display = 'flex';
          if (audioMeta) audioMeta.textContent = `Minha Voz Direta (${state.directBlindadaMedia.seconds || 0}s · OGG AES-256)`;
          audioPlayer.src = `/v1/media/${encodeURIComponent(state.directBlindadaMedia.id)}/file`;
          if (autoPlay) audioPlayer.play().catch(() => {});
        }
        setStatus(stEl, 'Minha Voz Direta Blindada (OGG/Opus AES-256 + Anti-Hash) anexada e pronta!', 'ok');
        showToast('Saída definida: Minha Voz Direta Blindada (AES-256)!', 'ok');
        return;
      }

      // voice_generated OR voice_and_text
      const delivery = mode === 'voice_and_text' ? 'audio_plus_text' : 'audio_plus_links';
      clearRawAudioMediaIfAttached();
      setTargetCopyText(target, editedText);
      toggleTargetGeneratedVoice(true, delivery);

      const gen = await ensureGeneratedPreviewForCurrentScript();
      if (gen && gen.directVc && gen.media?.id) {
        // Direct Seed-VC Speech-to-Speech: attach exact converted PTT so send uses your real human cadence + cloned timbre (zero Qwen3 drift)
        toggleTargetGeneratedVoice(false);
        mediaLibrary = [gen.media, ...mediaLibrary.filter((m) => m.id !== gen.media.id)];
        populateAllMediaSelects();
        if (isDirect) directMediaId = gen.media.id;
        else campMediaId = gen.media.id;
        renderMediaAttachmentUI(target);
        if (mode === 'voice_generated') {
          const linksOnly = extractLinksOnlyFromText(editedText || state.spokenTemplate || '');
          setTargetCopyText(target, linksOnly || '');
        }
      }
      if (gen && audioWrap && audioPlayer) {
        audioWrap.style.display = 'flex';
        if (audioMeta) {
          const vcTag = gen.directVc ? 'Voz-para-Voz Direto' : (gen.cloned ? 'Minha Voz Clonada' : 'Voz Gerada');
          audioMeta.textContent = `${vcTag}: ${gen.voiceName} (${gen.seconds}s · AES-256)`;
        }
        audioPlayer.src = `data:${gen.mimetype || 'audio/ogg'};base64,${gen.audioBase64}`;
        if (autoPlay) audioPlayer.play().catch(() => {});
      }
      const modeDesc = gen?.directVc
        ? (mode === 'voice_and_text'
            ? `Voz-para-Voz Direto ativado ("${gen.voiceName}"): sua própria entonação BR no timbre clonado + texto abaixo!`
            : `Voz-para-Voz Direto ativado ("${gen.voiceName}"): sua fala real convertida pro timbre clonado (~100% natural)!`)
        : (mode === 'voice_and_text'
            ? 'Modo ÁUDIO + TEXTO ativado: envia PTT na Voz Gerada Criptografada + mensagem escrita abaixo!'
            : 'Modo ÁUDIO (Voz Gerada Criptografada) ativado: envia PTT c/ "gravando áudio..."!');
      setStatus(stEl, modeDesc, 'ok');
      showToast(gen?.directVc ? `Voz-para-Voz pronto em "${gen.voiceName}"!` : (mode === 'voice_and_text' ? 'Saída definida: Voz Gerada + Texto!' : 'Saída definida: Áudio na Voz Gerada Criptografada!'), 'ok');
    }

    async function processRecordedAudioPayload({ dataBase64, mimetype, filename, browserHint = '' }) {
      state.lastRecordedAudio = dataBase64 ? { dataBase64, mimetype, filename } : null;
      setStatus(stEl, 'Processando sua gravação...', 'warn');
      if (resBox) resBox.style.display = '';
      try {
        // Step 1: Fast transcription + blindada OGG AES-256 vault save (~1-3s) so transcript & 4 output choices respond immediately
        const r = await fetch('/v1/voices/live-record', {
          method: 'POST',
          headers: tokenHeaders(),
          credentials: 'same-origin',
          body: JSON.stringify({
            dataBase64,
            mimetype,
            filename,
            browserTranscriptHint: browserHint,
            addFirstName: !isDirect && Boolean(addNameChk?.checked),
            destUrl: activeDestUrl(),
            isCampaign: !isDirect,
            saveDirectBlindada: true,
            synthesizePreview: false,
          }),
        });
        const data = await r.json().catch(() => ({}));
        if (!r.ok || !data.ok) {
          setStatus(stEl, data.error || 'Não foi possível capturar a fala.', 'err');
          return;
        }
        state.rawTranscript = data.transcript || '';
        state.spokenTemplate = data.spokenTemplate || data.transcript || '';
        state.textTemplate = data.textTemplate || data.transcript || '';
        state.directBlindadaMedia = data.directBlindadaMedia || null;
        state.generatedVoice = null;
        state.lastSynthesizedKey = '';

        if (state.directBlindadaMedia) {
          mediaLibrary = [state.directBlindadaMedia, ...mediaLibrary.filter((m) => m.id !== state.directBlindadaMedia.id)];
          populateAllMediaSelects();
        }
        if (transcriptTa) {
          transcriptTa.value = state.activeMode === 'text_only' ? state.textTemplate : state.spokenTemplate;
        }
        // Step 2: Apply chosen output mode (if voice_generated / voice_and_text, synthesizes encrypted preview asynchronously)
        await applyLiveOutputMode(state.activeMode || 'voice_generated', { autoPlay: true });
      } catch {
        setStatus(stEl, 'Erro de rede ao processar gravação.', 'err');
      }
    }

    toggleBtn?.addEventListener('click', () => {
      if (!dock) return;
      const open = dock.style.display === 'none';
      dock.style.display = open ? '' : 'none';
      toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        window.DispatchVoice?.loadAll?.();
      }
    });
    closeBtn?.addEventListener('click', () => {
      if (dock) dock.style.display = 'none';
      toggleBtn?.setAttribute('aria-expanded', 'false');
    });

    dock?.querySelectorAll('[data-live-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyLiveOutputMode(btn.dataset.liveMode, { autoPlay: true });
      });
    });

    voiceSel?.addEventListener('change', () => {
      if (state.activeMode === 'voice_generated' || state.activeMode === 'voice_and_text') {
        if (String(transcriptTa?.value || '').trim() || state.lastRecordedAudio?.dataBase64) {
          applyLiveOutputMode(state.activeMode, { autoPlay: true });
        }
      }
    });

    addNameChk?.addEventListener('change', async () => {
      if (!state.rawTranscript) return;
      const r = await fetch('/v1/voices/live-record', {
        method: 'POST',
        headers: tokenHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify({
          overrideTranscript: state.rawTranscript,
          addFirstName: Boolean(addNameChk.checked),
          destUrl: activeDestUrl(),
          isCampaign: !isDirect,
          synthesizePreview: false,
        }),
      }).catch(() => null);
      const data = r ? await r.json().catch(() => ({})) : {};
      if (data?.ok) {
        state.spokenTemplate = data.spokenTemplate;
        state.textTemplate = data.textTemplate;
        if (transcriptTa) {
          transcriptTa.value = state.activeMode === 'text_only' ? state.textTemplate : state.spokenTemplate;
        }
        applyLiveOutputMode(state.activeMode, { autoPlay: false });
      }
    });

    transcriptTa?.addEventListener('input', () => {
      const val = transcriptTa.value;
      if (state.activeMode !== 'voice_direct') {
        setTargetCopyText(target, val);
      }
    });

    audioFileInp?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 18 * 1024 * 1024) {
        setStatus(stEl, 'Áudio acima de 18 MB.', 'err');
        e.target.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        processRecordedAudioPayload({
          dataBase64: String(reader.result || ''),
          mimetype: file.type || 'audio/ogg',
          filename: file.name || 'speech.ogg',
          browserHint: '',
        });
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    });

    let liveRec = null;
    let liveStream = null;
    let liveChunks = [];
    let liveTimerInt = null;
    let liveMonitor = null;
    let liveSpeechRec = null;
    let liveSpeechHint = '';

    recBtn?.addEventListener('click', async () => {
      if (liveRec && liveRec.state === 'recording') {
        liveRec.stop();
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setStatus(stEl, 'Microfone indisponível neste navegador — use o botão "Subir fala" ao lado.', 'err');
        return;
      }
      try {
        liveStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimes = ['audio/webm; codecs=opus', 'audio/ogg; codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4'];
        const chosen = typeof MediaRecorder.isTypeSupported === 'function'
          ? (mimes.find((m) => MediaRecorder.isTypeSupported(m)) || '')
          : '';
        liveRec = chosen ? new MediaRecorder(liveStream, { mimeType: chosen }) : new MediaRecorder(liveStream);
        liveChunks = [];
        liveSpeechHint = '';

        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SpeechRec) {
          try {
            liveSpeechRec = new SpeechRec();
            liveSpeechRec.lang = 'pt-BR';
            liveSpeechRec.continuous = true;
            liveSpeechRec.interimResults = true;
            liveSpeechRec.onresult = (ev) => {
              let full = '';
              for (let i = 0; i < ev.results.length; i++) {
                full += ev.results[i][0].transcript + ' ';
              }
              liveSpeechHint = full.trim();
              if (liveSpeechHint) {
                if (resBox) resBox.style.display = '';
                if (transcriptTa) transcriptTa.value = liveSpeechHint;
              }
            };
            liveSpeechRec.start();
          } catch {}
        }

        let sec = 0;
        liveRec.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) liveChunks.push(ev.data); };
        liveRec.onstop = () => {
          clearInterval(liveTimerInt);
          try { liveSpeechRec?.stop(); } catch {}
          liveSpeechRec = null;
          if (liveMonitor) { liveMonitor.stop(); liveMonitor = null; }
          if (timerEl) timerEl.style.display = 'none';
          recBtn.classList.remove('is-recording');
          recBtn.textContent = isDirect ? 'Gravar minha fala' : 'Gravar minha fala agora';
          liveStream?.getTracks().forEach((t) => t.stop());

          const finalMime = liveRec.mimeType || chosen || 'audio/mp4';
          const ext = finalMime.includes('ogg') ? '.ogg' : (finalMime.includes('mp4') || finalMime.includes('m4a') || finalMime.includes('aac')) ? '.m4a' : '.webm';
          const blob = new Blob(liveChunks, { type: finalMime });
          if (blob.size < 250 && !liveSpeechHint) {
            setStatus(stEl, 'Gravação muito curta. Fale por pelo menos 2 segundos.', 'warn');
            return;
          }
          const rd = new FileReader();
          rd.onload = () => {
            processRecordedAudioPayload({
              dataBase64: String(rd.result || ''),
              mimetype: finalMime.split(';')[0].trim(),
              filename: `live-speech-${Date.now().toString().slice(-5)}${ext}`,
              browserHint: liveSpeechHint,
            });
          };
          rd.readAsDataURL(blob);
        };

        liveRec.start(250);
        recBtn.classList.add('is-recording');
        recBtn.textContent = 'Parar e escolher saída';
        if (timerEl) { timerEl.style.display = ''; timerEl.textContent = '00:00'; }
        liveMonitor = createMicMonitor(micMonitorEl, liveStream);
        setStatus(stEl, 'Ouvindo sua fala... fale normalmente e clique em "Parar" para escolher se sai em Áudio ou Texto.', 'warn');
        liveTimerInt = setInterval(() => {
          sec++;
          if (timerEl) timerEl.textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
        }, 1000);
      } catch {
        setStatus(stEl, 'Permissão de microfone negada. Use HTTPS ou clique em "Subir fala".', 'err');
      }
    });
  }
  wireLiveVoiceStudio('direct');
  wireLiveVoiceStudio('camp');
  $('directVoiceToggle')?.addEventListener('change', () => setTimeout(() => updateComboFunnelBanner('direct'), 15));
  $('campVoiceToggle')?.addEventListener('change', () => setTimeout(() => updateComboFunnelBanner('camp'), 15));

  // ===== Schedule input helper =====
  $('campScheduleAt')?.addEventListener('change', () => {
    const hasVal = Boolean($('campScheduleAt').value);
    if ($('btnClearSchedule')) $('btnClearSchedule').style.display = hasVal ? '' : 'none';
    updateStartBtnLabel();
  });
  $('btnClearSchedule')?.addEventListener('click', () => {
    if ($('campScheduleAt')) $('campScheduleAt').value = '';
    if ($('btnClearSchedule')) $('btnClearSchedule').style.display = 'none';
    updateStartBtnLabel();
  });

  // ===== Batch WhatsApp Number Validator =====
  $('btnValidateWa')?.addEventListener('click', async () => {
    const phones = ($('phones')?.value || '').trim();
    if (!phones) { showToast('Cole números na lista antes de validar.', 'err'); return; }
    const btn = $('btnValidateWa');
    const prevTxt = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Validando...';
    setStatus(campStatus, 'Consultando números ativos no WhatsApp...', 'warn');
    try {
      const channelId = $('campChannelSelect')?.value || '';
      const r = await fetch('/v1/whatsapp/validate', {
        method: 'POST',
        headers: tokenHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify({ phones, channelId: channelId === 'rotate' ? '' : channelId }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok) {
        setStatus(campStatus, data.error || 'Falha ao validar números.', 'err');
        return;
      }
      if (data.invalidCount > 0 && data.validCsv) {
        $('phones').value = data.validCsv;
        clearPreviewUI();
        updateQueuePreview();
        setStatus(campStatus, `Validação concluída: ${data.validCount} ativos mantidos · ${data.invalidCount} sem WhatsApp removidos.`, 'ok');
        showToast(`${data.invalidCount} número(s) sem WhatsApp removidos!`, 'ok');
      } else {
        setStatus(campStatus, `Todos os ${data.validCount} números estão ativos no WhatsApp.`, 'ok');
        showToast(`${data.validCount}/${data.total} números válidos no WhatsApp.`, 'ok');
      }
    } catch {
      setStatus(campStatus, 'Erro de rede ao validar WhatsApp.', 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = prevTxt;
    }
  });

  const BUILTIN_VAR_CHIPS = new Set([
    'primeiro_nome', 'nome', 'nome_completo', 'full_name', 'nombre', 'cliente',
    'email', 'e_mail', 'correo', 'mail',
    'documento', 'cpf', 'rfc', 'curp', 'dni', 'cedula', 'doc',
    'valor_simulado', 'valor', 'monto', 'amount',
    'etapa', 'onde_parou', 'estagio', 'stage', 'status',
    'link', 'url', 'checkout', 'checkout_url', 'link_checkout', 'link_pagamento', 'payment_url', 'pix_link', 'pagina', 'carrinho',
    'ocasiao', 'obs', 'saudacao',
    'phone', 'telefone', 'numero', 'num', 'celular', 'whatsapp', 'zap', 'wpp', 'fone', 'contato', 'destino', 'tel', 'chat_id',
  ]);
  const PHONE_HEADERS_C = new Set(['phone', 'telefone', 'numero', 'num', 'celular', 'whatsapp', 'zap', 'wpp', 'fone', 'contato', 'destino', 'tel', 'chat_id']);
  const OCC_PRIMARY_C = new Set(['ocasiao', 'occasion']);
  const OCC_STAGE_C = new Set(['etapa', 'onde_parou', 'estagio', 'stage', 'evento', 'status_pagamento']);
  const OCC_FALLBACK_C = new Set(['assunto', 'motivo', 'campanha', 'tema', 'tipo', 'contexto']);
  const OCC_HEADERS_C = new Set([...OCC_PRIMARY_C, ...OCC_STAGE_C, ...OCC_FALLBACK_C]);
  const KNOWN_COL_HEADERS_C = new Set(['nome', 'name', 'cliente', 'nome_completo', 'nombre', 'full_name', 'ocasiao', 'assunto', 'motivo', 'obs', 'observacao', 'detalhes', 'email', 'e_mail', 'correo', 'mail', 'valor_simulado', 'valor', 'monto', 'valor_pedido', 'status_pagamento', 'metodo_pagamento', 'referencia', 'oferta', 'produto', 'onde_parou', 'etapa', 'estagio', 'stage', 'documento', 'cpf', 'rfc', 'curp', 'dni', 'cedula', 'doc', 'link', 'url', 'checkout', 'checkout_url', 'link_checkout', 'link_pagamento', 'payment_url', 'pix_link', 'pagina', 'carrinho', ...PHONE_HEADERS_C]);

  function canonicalOccClient(raw) {
    const k = normKeyClient(raw);
    if (!k) return '';
    if (OCC_ALIASES_C[k]) return OCC_ALIASES_C[k];
    if (/(aprovad|pago|paid|approved|pos_venda|concluid|complet)/.test(k) && !/(nao_|sem_|incomplet)/.test(k)) return 'pos_venda';
    if (/(expir|vencid|falh|recusad|cancel|failed|refused|deixou_de_pagar)/.test(k)) return 'expirou';
    if (/(pendente|aguard|processando|pending|waiting|em_aberto|checkout_pix|pix_gerad|boleto_gerad)/.test(k)) return 'pendente';
    if (/(simul|abandon|carrinho|cart|iniciou_checkout)/.test(k)) return 'simulou';
    return k;
  }

  function pickOccColIndexClient(headers) {
    const p1 = headers.findIndex((h) => OCC_PRIMARY_C.has(h));
    if (p1 >= 0) return p1;
    const p2 = headers.findIndex((h) => OCC_STAGE_C.has(h));
    if (p2 >= 0) return p2;
    return headers.findIndex((h) => OCC_FALLBACK_C.has(h));
  }

  function normKeyClient(s) {
    return String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  }

  function detectDelimClient(line) {
    if (line.includes('\t')) return '\t';
    if (line.includes(';')) return ';';
    if (line.includes('|')) return '|';
    if (line.includes(',')) return ',';
    return null;
  }

  function splitCsvClient(line, delim) {
    const out = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = !inQ;
      } else if (ch === delim && !inQ) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function looksPhoneClient(cell) {
    const s = String(cell || '').trim();
    if (!s || /[a-zA-ZÀ-ÿ]/.test(s)) return false;
    const d = s.replace(/\D/g, '');
    return d.length >= 8 && d.length <= 16;
  }

  function analyzeRecipientInput(rawText) {
    const lines = String(rawText || '')
      .replace(/[\uFEFF\u200B-\u200F\u202A-\u202E\u2060]/g, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));

    if (!lines.length) return { count: 0, hasVars: false, customCols: [], detectedCols: [], hasLinkCol: false, hasHeader: false, headerLine: '', occasions: [] };

    let hasHeader = false;
    let headers = [];
    let startIdx = 0;
    const d0 = detectDelimClient(lines[0]);
    if (d0) {
      const c0 = splitCsvClient(lines[0], d0);
      const headerHits = c0.filter((c) => KNOWN_COL_HEADERS_C.has(normKeyClient(c)) && !looksPhoneClient(c)).length;
      if (headerHits >= 2 && !c0.some((c) => looksPhoneClient(c))) {
        hasHeader = true;
        headers = c0.map((c, idx) => normKeyClient(c) || `col_${idx + 1}`);
        startIdx = 1;
      }
    }

    const occIdx = hasHeader ? pickOccColIndexClient(headers) : 2;
    const occMap = new Map();

    let count = 0;
    let hasVars = hasHeader;
    let positionalMaxCols = 0;
    for (let i = startIdx; i < lines.length; i++) {
      const line = lines[i];
      const d = hasHeader ? (detectDelimClient(line) || d0) : detectDelimClient(line);
      if (!d) {
        count += 1;
      } else {
        const cells = splitCsvClient(line, d);
        if (!hasHeader && cells.length > 1 && cells.every((c) => !c || looksPhoneClient(c))) {
          count += cells.filter(Boolean).length;
        } else {
          count += 1;
          if (!hasHeader && cells.length > positionalMaxCols) positionalMaxCols = cells.length;
          if (cells.length > 1 && cells.slice(1).some(Boolean)) hasVars = true;
          if (occIdx >= 0 && cells[occIdx]) {
            const rawOcc = cells[occIdx].trim();
            const key = canonicalOccClient(rawOcc);
            if (key) {
              const prev = occMap.get(key);
              if (prev) prev.count += 1;
              else occMap.set(key, { key, label: key, count: 1 });
            }
          }
        }
      }
    }

    const customCols = headers.filter((h) => h && !BUILTIN_VAR_CHIPS.has(h));
    const detectedCols = hasHeader
      ? headers.filter((h) => h && !PHONE_HEADERS_C.has(h))
      : [
          ...(positionalMaxCols >= 2 ? ['nome'] : []),
          ...(positionalMaxCols >= 3 ? ['ocasiao'] : []),
          ...(positionalMaxCols >= 4 ? ['obs', 'valor_simulado'] : []),
          ...(positionalMaxCols >= 5 ? ['link'] : []),
        ];
    const linkColAliases = new Set(['link', 'url', 'checkout', 'checkout_url', 'link_checkout', 'link_pagamento', 'payment_url', 'pix_link', 'pagina', 'carrinho']);
    const hasLinkCol = detectedCols.some((c) => linkColAliases.has(c));
    const occasions = [...occMap.values()].sort((a, b) => b.count - a.count);
    return { count, hasVars, customCols, detectedCols, hasLinkCol, hasHeader, headerLine: hasHeader ? lines[0] : '', occasions };
  }

  function getCooldownHours() {
    if (!$('cooldownToggle')?.checked) return 0;
    const n = Number($('cooldownHours')?.value || 24);
    if (!Number.isFinite(n) || n < 1) return 24;
    return Math.min(720, Math.round(n));
  }

  function fmtAgoMin(min) {
    const m = Number(min || 0);
    if (m < 60) return `${Math.max(1, m)}min`;
    const h = Math.round(m / 60);
    if (h < 48) return `${h}h`;
    return `${Math.round(h / 24)}d`;
  }

  function syncActiveOccasionText() {
    const ta = $('campMessage');
    if (!ta) return;
    occTemplates[activeOccKey] = ta.value;
  }

  function collectAllOccasionTemplatesRaw() {
    syncActiveOccasionText();
    const out = {};
    for (const [k, v] of Object.entries(occTemplates)) {
      const clean = String(v || '').trim();
      if (clean) out[k] = clean;
    }
    return out;
  }

  function collectOccasionTemplates() {
    syncActiveOccasionText();
    if (occRoutingMode !== 'multi') {
      // Single-copy mode: never let untouched occasion templates hijack the main Padrão message!
      return {};
    }
    return collectAllOccasionTemplatesRaw();
  }

  function setOccRoutingMode(mode, { quiet = false } = {}) {
    occRoutingMode = mode === 'multi' ? 'multi' : 'single';
    if (occRoutingMode === 'single' && activeOccKey !== 'default') {
      syncActiveOccasionText();
      activeOccKey = 'default';
      if ($('campMessage')) $('campMessage').value = occTemplates.default || '';
    }
    renderOccasionBar();
    markPreviewStaleIfNeeded();
    if (typeof updateCampMsgMeter === 'function') updateCampMsgMeter();
    if (typeof updateQualityRadar === 'function') updateQualityRadar();
    if (!quiet) {
      showToast(
        occRoutingMode === 'multi'
          ? 'Modo Por Ocasião ativo: cada cliente recebe o modelo da sua etapa.'
          : 'Modo 1 copy p/ todos ativo: todos os clientes recebem a mensagem Padrão.',
        'ok'
      );
    }
  }

  $('btnOccModeSingle')?.addEventListener('click', () => setOccRoutingMode('single'));
  $('btnOccModeMulti')?.addEventListener('click', () => setOccRoutingMode('multi'));

  function getDefaultMessage() {
    syncActiveOccasionText();
    const def = String(occTemplates.default || '').trim();
    if (def) return def;
    const cur = String($('campMessage')?.value || '').trim();
    if (cur) return cur;
    return String($('message')?.value || '').trim();
  }

  function selectOccasionTab(key, { focus = false } = {}) {
    syncActiveOccasionText();
    activeOccKey = key || 'default';
    if (activeOccKey !== 'default' && occRoutingMode !== 'multi') {
      occRoutingMode = 'multi';
    }
    const ta = $('campMessage');
    if (ta) {
      ta.value = occTemplates[activeOccKey] || '';
      if (focus) ta.focus();
    }
    renderOccasionBar();
    if (typeof updateCampMsgMeter === 'function') updateCampMsgMeter();
    if (typeof updateQualityRadar === 'function') updateQualityRadar();
  }

  function renderOccasionBar() {
    const bar = $('occasionBar');
    const modeStrip = $('occModeStrip');
    const btnSingle = $('btnOccModeSingle');
    const btnMulti = $('btnOccModeMulti');
    const modeHint = $('occModeHint');
    const saveBtn = $('btnSaveTemplates');
    const libBtn = $('btnToggleOccLibrary');
    const labelEl = $('campMsgLabel');
    if (!bar) return;

    const detectedMap = new Map(lastDetectedOccs.map((o) => [o.key, o.count]));
    const hasOccContext = lastDetectedOccs.length > 0 || showAllOccLibrary || activeOccKey !== 'default' || occRoutingMode === 'multi';
    if (modeStrip) modeStrip.style.display = hasOccContext ? '' : 'none';
    if (btnSingle) btnSingle.classList.toggle('is-active', occRoutingMode !== 'multi');
    if (btnMulti) btnMulti.classList.toggle('is-active', occRoutingMode === 'multi');
    if (modeHint) {
      modeHint.textContent = occRoutingMode === 'multi'
        ? 'Cada etapa usa seu próprio modelo abaixo'
        : 'Todos os clientes recebem a copy Padrão';
    }

    const shouldShowTabs = occRoutingMode === 'multi' || showAllOccLibrary || activeOccKey !== 'default';
    bar.style.display = shouldShowTabs ? '' : 'none';
    if (saveBtn) saveBtn.style.display = shouldShowTabs ? '' : 'none';
    if (libBtn) libBtn.textContent = showAllOccLibrary ? 'Modelos ▴' : 'Modelos ▾';

    if (labelEl) {
      if (activeOccKey === 'default') {
        labelEl.textContent = occRoutingMode === 'multi' && lastDetectedOccs.length
          ? 'Mensagem padrão (ocasiões sem modelo específico)'
          : 'Mensagem do disparo (personalizada por cliente)';
      } else {
        const cnt = detectedMap.get(activeOccKey);
        labelEl.textContent = `Modelo · ${activeOccKey}${cnt ? ` (${cnt})` : ''}`;
      }
    }

    if (!shouldShowTabs) return;

    const keys = ['default'];
    lastDetectedOccs.forEach((o) => {
      if (!keys.includes(o.key)) keys.push(o.key);
    });
    if (showAllOccLibrary || occRoutingMode === 'multi') {
      STANDARD_OCCASIONS.forEach((k) => {
        if (!keys.includes(k)) keys.push(k);
      });
      Object.keys(occTemplates).forEach((k) => {
        if (k && k !== 'default' && !keys.includes(k)) keys.push(k);
      });
    } else if (activeOccKey !== 'default' && !keys.includes(activeOccKey)) {
      keys.push(activeOccKey);
    }

    bar.innerHTML = keys.map((k) => {
      const cnt = detectedMap.get(k) || 0;
      const hasTpl = Boolean(String(occTemplates[k] || '').trim());
      const label = k === 'default' ? 'Padrão' : k;
      const cls = ['occ-chip', hasTpl ? 'has-tpl' : '', `is-${k}`].filter(Boolean).join(' ');
      return `<button class="${cls}" type="button" role="tab" data-occ-tab="${escapeHtml(k)}" aria-selected="${String(k === activeOccKey)}">
        <span class="occ-dot" aria-hidden="true"></span>
        <span>${escapeHtml(label)}</span>
        ${cnt ? `<span class="occ-cnt">${cnt}</span>` : ''}
      </button>`;
    }).join('');
  }

  $('occasionBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-occ-tab]');
    if (!btn) return;
    selectOccasionTab(btn.dataset.occTab, { focus: true });
  });

  $('btnToggleOccLibrary')?.addEventListener('click', () => {
    showAllOccLibrary = !showAllOccLibrary;
    if (showAllOccLibrary && occRoutingMode !== 'multi') {
      occRoutingMode = 'multi';
    }
    renderOccasionBar();
  });

  function isLegacyFactoryClient(text) {
    const s = String(text || '').trim();
    if (!s) return false;
    return (
      /Passando rapidinho sobre \{\{\s*(?:ocasiao|etapa|onde_parou|assunto)/i.test(s) ||
      /\{\{\s*primeiro_nome\s*\|\s*tudo\s+bem\s*\}\},\s*\{\{\s*saudacao\s*\}\}/i.test(s) ||
      /Passando pra confirmar que está tudo certo com seu pedido/i.test(s)
    );
  }

  async function loadTemplates() {
    if (!getKey()) return;
    try {
      const r = await fetch('/v1/templates', { headers: tokenHeaders() });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok || !data.templates) return;
      const incomingClean = {};
      for (const [k, v] of Object.entries(data.templates)) {
        if (typeof v === 'string' && v.trim() && !isLegacyFactoryClient(v)) {
          incomingClean[k] = v.trim();
        }
      }
      occTemplates = { ...DEFAULT_OCC_TEMPLATES, ...incomingClean };
      renderOccasionBar();
      if (typeof updateQualityRadar === 'function') updateQualityRadar();
    } catch {}
  }

  $('btnSaveTemplates')?.addEventListener('click', async () => {
    if (!getKey()) {
      keyGate.classList.add('open');
      quickToken.focus();
      showToast('Informe a API Key primeiro.', 'err');
      return;
    }
    const btn = $('btnSaveTemplates');
    const prevTxt = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Salvando...';
    try {
      const r = await fetch('/v1/templates', {
        method: 'POST',
        headers: tokenHeaders(),
        body: JSON.stringify({ templates: collectAllOccasionTemplatesRaw() }),
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        occTemplates = { ...DEFAULT_OCC_TEMPLATES, ...(data.templates || {}) };
        occRoutingMode = 'multi';
        renderOccasionBar();
        showToast('Modelos por ocasião salvos na VPS.', 'ok');
      } else {
        showToast(data.error || 'Falha ao salvar modelos.', 'err');
      }
    } catch {
      showToast('Erro de rede ao salvar modelos.', 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = prevTxt;
    }
  });

  // ===== Gerador de Copy IA (Leitor de URL / Página / Briefing) =====
  let copyGenCachedBrief = null;

  function collectAvailableVarsForCopyGen() {
    const info = analyzeRecipientInput($('phones')?.value || '');
    const vars = ['primeiro_nome', 'saudacao'];
    const aliasMap = {
      nome_completo: 'nome',
      full_name: 'nome',
      nombre: 'nome',
      e_mail: 'email',
      correo: 'email',
      cpf: 'documento',
      rfc: 'documento',
      curp: 'documento',
      dni: 'documento',
      valor: 'valor_simulado',
      monto: 'valor_simulado',
      amount: 'valor_simulado',
      checkout: 'link',
      checkout_url: 'link',
      url: 'link',
      link_pagamento: 'link',
      payment_url: 'link',
      carrinho: 'link',
    };
    (info.detectedCols || []).forEach((col) => {
      const mapped = aliasMap[col] || col;
      if (mapped && !PHONE_HEADERS_C.has(mapped) && !vars.includes(mapped)) {
        vars.push(mapped);
      }
    });
    return vars;
  }

  function extractSampleLeadForCopyGen() {
    const raw = String($('phones')?.value || '').trim();
    if (!raw) return null;
    const info = analyzeRecipientInput(raw);
    const lines = raw.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    if (!lines.length) return null;
    if (info.hasHeader && lines.length >= 2) {
      const sep = detectDelimClient(lines[0]) || ';';
      const headers = splitCsvClient(lines[0], sep).map((h) => normKeyClient(h));
      const vals = splitCsvClient(lines[1], sep);
      const sample = {};
      headers.forEach((h, i) => {
        if (h && vals[i] && !PHONE_HEADERS_C.has(h)) {
          sample[h] = vals[i];
        }
      });
      return Object.keys(sample).length ? sample : null;
    }
    const sep = detectDelimClient(lines[0]);
    if (!sep) return null;
    const cells = splitCsvClient(lines[0], sep);
    if (cells.length < 2 || cells.every((c) => !c || looksPhoneClient(c))) return null;
    const sample = {};
    if (cells[1]) sample.nome = cells[1];
    if (cells[2]) sample.ocasiao = cells[2];
    if (cells[3]) sample.obs = cells[3];
    return Object.keys(sample).length ? sample : null;
  }

  function setCopyGenStatus(msg, cls = '') {
    const box = $('copyGenStatus');
    if (!box) return;
    if (!msg) {
      box.style.display = 'none';
      box.textContent = '';
      box.className = 'copy-gen-status';
      return;
    }
    box.style.display = '';
    box.className = 'copy-gen-status' + (cls ? ` ${cls}` : '');
    box.textContent = msg;
  }

  function toggleCopyGenDock(forceOpen) {
    const dock = $('copyGenDock');
    const btn = $('btnCopyGenToggle');
    if (!dock) return;
    const open = forceOpen !== undefined ? Boolean(forceOpen) : dock.style.display === 'none';
    dock.style.display = open ? '' : 'none';
    if (btn) btn.setAttribute('aria-expanded', String(open));
    if (open) {
      const singleBtn = $('btnCopyGenSingle');
      if (singleBtn) {
        const lbl = activeOccKey === 'default' ? 'Padrão' : activeOccKey;
        singleBtn.textContent = `Gerar copy p/ ${lbl}`;
      }
      $('copyGenUrl')?.focus();
    }
  }

  $('btnCopyGenToggle')?.addEventListener('click', () => toggleCopyGenDock());
  $('btnCopyGenClose')?.addEventListener('click', () => toggleCopyGenDock(false));

  async function runAiCopyGeneration(mode) {
    if (!getKey()) {
      keyGate.classList.add('open');
      quickToken.focus();
      showToast('Informe a API Key primeiro.', 'err');
      return;
    }
    const url = String($('copyGenUrl')?.value || '').trim();
    const destinationUrl = String($('copyGenDestUrl')?.value || '').trim();
    const includeLink = $('copyGenIncludeLink') ? $('copyGenIncludeLink').checked : true;
    const context = String($('copyGenContext')?.value || '').trim();
    const niche = String($('copyGenNiche')?.value || 'auto');
    const style = String($('copyGenStyle')?.value || 'direto_conversao');
    const language = String($('copyGenLang')?.value || 'auto');
    const currentCopy = String($('campMessage')?.value || '').trim();

    if (!url && !destinationUrl && !context && !currentCopy) {
      setCopyGenStatus('Cole a URL da página/oferta, o link do checkout ou escreva um resumo no campo de contexto para gerar a copy.', 'warn');
      $('copyGenUrl')?.focus();
      return;
    }

    const btnSingle = $('btnCopyGenSingle');
    const btnAll = $('btnCopyGenAll');
    const metaEl = $('copyGenMeta');
    const prevSingle = btnSingle?.textContent || '';
    const prevAll = btnAll?.textContent || '';
    if (btnSingle) btnSingle.disabled = true;
    if (btnAll) btnAll.disabled = true;
    const hasScrapeUrl = Boolean(url || destinationUrl);
    if (mode === 'all' && btnAll) btnAll.textContent = hasScrapeUrl ? 'Lendo página e criando 5 copys...' : 'Gerando 5 copys...';
    if (mode !== 'all' && btnSingle) btnSingle.textContent = hasScrapeUrl ? 'Lendo página e escrevendo...' : 'Escrevendo copy...';
    setCopyGenStatus(hasScrapeUrl ? 'Acessando a página, extraindo oferta/benefícios e montando a copy...' : 'Montando copy de alta conversão com base no seu contexto...', 'warn');

    try {
      const scrapeTarget = url || destinationUrl;
      const normalizedUrl = scrapeTarget ? (/^https?:\/\//i.test(scrapeTarget) ? scrapeTarget : `https://${scrapeTarget}`) : '';
      const cachedToSend = copyGenCachedBrief && copyGenCachedBrief.url === normalizedUrl ? copyGenCachedBrief : null;
      const r = await fetch('/v1/ai/generate-copy', {
        method: 'POST',
        headers: tokenHeaders(),
        body: JSON.stringify({
          url,
          destinationUrl,
          includeLink,
          context,
          niche,
          currentCopy,
          occasion: activeOccKey || 'default',
          mode,
          style,
          language,
          availableVars: collectAvailableVarsForCopyGen(),
          sampleLead: extractSampleLeadForCopyGen(),
          cachedPageBrief: cachedToSend,
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok) {
        setCopyGenStatus(data.error || `Falha ao gerar copy com IA (HTTP ${r.status}).`, 'err');
        showToast(data.error || 'Falha ao gerar copy.', 'err');
        return;
      }

      if (data.pageBrief && data.pageBrief.ok) {
        copyGenCachedBrief = data.pageBrief;
      }

      const ta = $('campMessage');
      if (mode === 'all' && data.templates && typeof data.templates === 'object') {
        Object.entries(data.templates).forEach(([k, val]) => {
          if (val) occTemplates[k] = val;
        });
        occRoutingMode = 'multi';
        showAllOccLibrary = true;
        if (ta) {
          ta.value = occTemplates[activeOccKey] || data.copy || '';
        }
        syncActiveOccasionText();
        renderOccasionBar();
        markPreviewStaleIfNeeded();
        updateCampMsgMeter();
        if (typeof updateQualityRadar === 'function') updateQualityRadar();
        showToast('5 copys prontas (Modo Por Ocasião ativado automaticamente)!', 'ok');
      } else if (data.copy) {
        occTemplates[activeOccKey] = data.copy;
        if (activeOccKey === 'default') {
          occRoutingMode = 'single';
        } else {
          occRoutingMode = 'multi';
        }
        if (ta) {
          ta.value = data.copy;
        }
        syncActiveOccasionText();
        renderOccasionBar();
        markPreviewStaleIfNeeded();
        updateCampMsgMeter();
        if (typeof updateQualityRadar === 'function') updateQualityRadar();
        showToast(
          activeOccKey === 'default'
            ? 'Copy gerada e ativa para todos os clientes da lista!'
            : `Copy gerada para "${activeOccKey}"!`,
          'ok'
        );
      }

      if (data.effectiveLink && /^https?:\/\//i.test(data.effectiveLink)) {
        if ($('quickLinkInput') && !$('quickLinkInput').value.trim()) $('quickLinkInput').value = data.effectiveLink;
        if ($('focusLinkInput') && !$('focusLinkInput').value.trim()) $('focusLinkInput').value = data.effectiveLink;
      }

      if ($('flowStepCopy')) {
        $('flowStepCopy').classList.toggle('is-done', Boolean(String(ta?.value || '').trim()));
      }

      if (ta) {
        ta.classList.add('is-copy-flash');
        setTimeout(() => ta.classList.remove('is-copy-flash'), 1200);
      }

      const infoBits = [];
      if (data.pageBrief?.title) infoBits.push(`Página lida: "${data.pageBrief.title}" (${data.pageBrief.charCount} chars)`);
      if (data.effectiveLink) infoBits.push(`Link incluído: ${data.effectiveLink}`);
      if (data.summary) infoBits.push(data.summary);
      if (data.localNotice) infoBits.push(data.localNotice);
      if (data.urlWarning) infoBits.push(`Aviso URL: ${data.urlWarning}`);
      setCopyGenStatus(infoBits.join(' · ') || 'Copy aplicada no editor abaixo.', data.localEngine ? 'warn' : 'ok');

      if (metaEl) {
        const sec = data.latencyMs ? `${(data.latencyMs / 1000).toFixed(1)}s` : '';
        metaEl.textContent = [data.model, data.language, sec].filter(Boolean).join(' · ');
      }
    } catch {
      setCopyGenStatus('Erro de rede ao conectar com o motor de IA.', 'err');
      showToast('Erro de rede ao gerar copy.', 'err');
    } finally {
      if (btnSingle) {
        btnSingle.disabled = false;
        const lbl = activeOccKey === 'default' ? 'Padrão' : activeOccKey;
        btnSingle.textContent = `Gerar copy p/ ${lbl}` || prevSingle;
      }
      if (btnAll) {
        btnAll.disabled = false;
        btnAll.textContent = prevAll || 'Gerar todas as ocasiões';
      }
    }
  }

  $('btnCopyGenSingle')?.addEventListener('click', () => runAiCopyGeneration('single'));
  $('btnCopyGenAll')?.addEventListener('click', () => runAiCopyGeneration('all'));
  $('occasionBar')?.addEventListener('click', () => {
    const singleBtn = $('btnCopyGenSingle');
    if (singleBtn && !singleBtn.disabled) {
      const lbl = activeOccKey === 'default' ? 'Padrão' : activeOccKey;
      singleBtn.textContent = `Gerar copy p/ ${lbl}`;
    }
  });

  function renderTrackingStatusUI() {
    const dot = $('trkDot');
    const pill = $('trkStatusPill');
    const srcEl = $('trkCfgSource');
    const hintEl = $('trkTokenHint');
    const delBtn = $('btnDelTrkCfg');
    if (dot) dot.className = 'trk-dot' + (trackingState.configured ? ' ok' : '');
    if (pill) {
      pill.className = 'ai-pill ' + (trackingState.configured ? 'ok' : 'warn');
      pill.textContent = trackingState.configured ? 'conectado' : 'não conectado';
    }
    if (srcEl) {
      srcEl.textContent =
        trackingState.source === 'panel' ? 'salvo na VPS' :
        trackingState.source === 'env' ? 'env Coolify' : 'não configurado';
    }
    if (hintEl) {
      hintEl.textContent = trackingState.tokenHint
        ? `ativo: ${trackingState.tokenHint}`
        : (trackingState.configured ? 'salvo na conta' : 'nada salvo');
    }
    if (delBtn) delBtn.style.display = trackingState.source === 'panel' ? '' : 'none';
    if ($('trkBaseUrl') && !$('trkBaseUrl').matches(':focus')) {
      $('trkBaseUrl').value = trackingState.baseUrl || '';
    }
  }

  function populateTrackingOffers(offers) {
    const sel = $('trkOffer');
    if (!sel) return;
    const prev = sel.value;
    trackingState.offers = Array.isArray(offers) ? offers : [];
    sel.innerHTML = '<option value="">Todas as ofertas</option>' + trackingState.offers.map((o) =>
      `<option value="${escapeHtml(o.id)}">${escapeHtml(o.name)} (${escapeHtml(o.environment || 'LIVE')})</option>`
    ).join('');
    if (prev && trackingState.offers.some((o) => o.id === prev)) sel.value = prev;
  }

  async function loadTrackingOffers() {
    if (!themeOwner || !getKey() || !trackingState.configured) return;
    try {
      const r = await fetch('/v1/tracking/offers', { headers: tokenHeaders() });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) populateTrackingOffers(data.offers || []);
    } catch {}
  }

  async function loadTrackingConfig() {
    if (!themeOwner || !getKey()) return;
    try {
      const r = await fetch('/v1/tracking/config', { headers: tokenHeaders() });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok) return;
      trackingState = { ...trackingState, ...data };
      renderTrackingStatusUI();
      if (trackingState.configured) loadTrackingOffers();
    } catch {}
  }

  $('btnToggleTracking')?.addEventListener('click', async () => {
    const box = $('trackingPullBox');
    const open = box.style.display === 'none';
    box.style.display = open ? '' : 'none';
    $('btnToggleTracking').setAttribute('aria-expanded', String(open));
    if (open) {
      await loadTrackingConfig();
      if (!trackingState.configured) {
        $('trkCfgPanel').style.display = '';
        $('btnToggleTrkCfg').setAttribute('aria-expanded', 'true');
      }
    }
  });

  $('btnCloseTracking')?.addEventListener('click', () => {
    $('trackingPullBox').style.display = 'none';
    $('btnToggleTracking')?.setAttribute('aria-expanded', 'false');
  });

  // ---- Universal Client Lead Pull (Google Sheets CSV / Any CSV / Any JSON API) ----
  $('btnToggleUrlPull')?.addEventListener('click', () => {
    const box = $('urlPullBox');
    if (!box) return;
    const open = box.style.display === 'none';
    box.style.display = open ? '' : 'none';
    $('btnToggleUrlPull')?.setAttribute('aria-expanded', String(open));
    if (open) {
      const savedUrl = localStorage.getItem('dispatch_last_pull_url') || '';
      if ($('urlPullInput') && !$('urlPullInput').value && savedUrl) $('urlPullInput').value = savedUrl;
    }
  });

  $('btnCloseUrlPull')?.addEventListener('click', () => {
    if ($('urlPullBox')) $('urlPullBox').style.display = 'none';
    $('btnToggleUrlPull')?.setAttribute('aria-expanded', 'false');
  });

  $('btnRunUrlPull')?.addEventListener('click', async () => {
    const url = ($('urlPullInput')?.value || '').trim();
    const bearerToken = ($('urlPullToken')?.value || '').trim();
    if (!url) {
      setStatus($('urlPullStatus'), 'Cole o link da planilha (Google Sheets/CSV) ou API JSON.', 'err');
      return;
    }
    const btn = $('btnRunUrlPull');
    btn.disabled = true;
    setStatus($('urlPullStatus'), 'Puxando leads da URL...', '');
    try {
      const res = await fetch('/v1/leads/pull-url', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...(getKey() ? { 'x-api-key': getKey() } : {}) },
        body: JSON.stringify({ url, bearerToken }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setStatus($('urlPullStatus'), data.error || `Erro HTTP ${res.status}`, 'err');
        return;
      }
      try { localStorage.setItem('dispatch_last_pull_url', url); } catch {}
      if (data.csvText) {
        window.DispatchCore?.loadCsvIntoQueue?.(data.csvText, `URL (${String(data.format || 'csv').toUpperCase()})`);
      }
      setStatus($('urlPullStatus'), `${data.count} leads carregados (${String(data.format || 'csv').toUpperCase()}) direto na fila!`, 'ok');
    } catch (err) {
      setStatus($('urlPullStatus'), err?.message || 'Falha de rede ao puxar lista.', 'err');
    } finally {
      btn.disabled = false;
    }
  });

  $('btnToggleTrkCfg')?.addEventListener('click', () => {
    const panel = $('trkCfgPanel');
    const open = panel.style.display === 'none';
    panel.style.display = open ? '' : 'none';
    $('btnToggleTrkCfg').setAttribute('aria-expanded', String(open));
  });

  $('trkOccasion')?.addEventListener('change', () => {
    const val = $('trkOccasion').value;
    if ($('trkExcludePaid')) $('trkExcludePaid').checked = val !== 'pos_venda';
  });

  $('btnSaveTrkCfg')?.addEventListener('click', async () => {
    if (!getKey()) {
      keyGate.classList.add('open');
      quickToken.focus();
      showToast('Informe a API Key primeiro.', 'err');
      return;
    }
    const btn = $('btnSaveTrkCfg');
    btn.disabled = true;
    setStatus($('trkCfgStatus'), 'Salvando conexão na VPS...', '');
    try {
      const r = await fetch('/v1/tracking/config', {
        method: 'POST',
        headers: tokenHeaders(),
        body: JSON.stringify({
          baseUrl: $('trkBaseUrl').value.trim(),
          token: $('trkToken').value.trim(),
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        trackingState = { ...trackingState, ...data };
        $('trkToken').value = '';
        renderTrackingStatusUI();
        setStatus($('trkCfgStatus'), 'Conexão salva na VPS.', 'ok');
        showToast('Tracking conectado na VPS.', 'ok');
        await loadTrackingOffers();
      } else {
        setStatus($('trkCfgStatus'), data.error || 'Falha ao salvar.', 'err');
      }
    } catch {
      setStatus($('trkCfgStatus'), 'Erro de rede ao salvar.', 'err');
    } finally {
      btn.disabled = false;
    }
  });

  $('btnTestTrkCfg')?.addEventListener('click', async () => {
    if (!getKey()) {
      keyGate.classList.add('open');
      quickToken.focus();
      return;
    }
    const btn = $('btnTestTrkCfg');
    btn.disabled = true;
    setStatus($('trkCfgStatus'), 'Testando conexão com Tracking...', 'warn');
    try {
      const r = await fetch('/v1/tracking/offers', { headers: tokenHeaders() });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        populateTrackingOffers(data.offers || []);
        setStatus($('trkCfgStatus'), `Conectado — ${(data.offers || []).length} oferta(s) encontradas.`, 'ok');
      } else {
        setStatus($('trkCfgStatus'), data.error || 'Falha ao conectar.', 'err');
      }
    } catch {
      setStatus($('trkCfgStatus'), 'Sem resposta do servidor.', 'err');
    } finally {
      btn.disabled = false;
    }
  });

  $('btnDelTrkCfg')?.addEventListener('click', async () => {
    if (!getKey()) return;
    try {
      const r = await fetch('/v1/tracking/config', { method: 'DELETE', headers: tokenHeaders() });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        trackingState = { ...trackingState, ...data };
        renderTrackingStatusUI();
        setStatus($('trkCfgStatus'), 'Configuração removida.', '');
      }
    } catch {
      setStatus($('trkCfgStatus'), 'Erro ao remover.', 'err');
    }
  });

  $('btnPullTracking')?.addEventListener('click', async () => {
    if (!getKey()) {
      keyGate.classList.add('open');
      quickToken.focus();
      showToast('Informe a API Key primeiro.', 'err');
      return;
    }
    const btn = $('btnPullTracking');
    btn.disabled = true;
    btn.textContent = 'Puxando...';
    setStatus($('trkPullStatus'), 'Consultando leads no Tracking...', 'warn');
    try {
      const r = await fetch('/v1/tracking/pull', {
        method: 'POST',
        headers: tokenHeaders(),
        body: JSON.stringify({
          projectId: $('trkOffer')?.value || '',
          occasion: $('trkOccasion')?.value || 'all_unpaid',
          days: Number($('trkDays')?.value ?? 7),
          environment: $('trkEnv')?.value || 'LIVE',
          excludePaid: !!$('trkExcludePaid')?.checked,
          cooldownHours: getCooldownHours(),
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok) {
        setStatus($('trkPullStatus'), data.error || `Falha ao puxar do Tracking (HTTP ${r.status}).`, 'err');
        if (r.status === 400) {
          $('trkCfgPanel').style.display = '';
          $('btnToggleTrkCfg').setAttribute('aria-expanded', 'true');
        }
        return;
      }
      if (Array.isArray(data.offers)) populateTrackingOffers(data.offers);
      const sum = data.summary || {};
      const by = sum.byOccasion || {};
      const breakdown = Object.entries(by)
        .filter(([, n]) => n > 0)
        .map(([k, n]) => `${k}: ${n}`)
        .join(' · ');

      if (!data.leads || !data.leads.length) {
        const extra = sum.excludedPaid ? ` (${sum.excludedPaid} pagos ignorados)` : '';
        setStatus($('trkPullStatus'), `Nenhum lead encontrado com esses filtros${extra}.`, 'warn');
        showToast('Nenhum lead encontrado nesse filtro.');
        return;
      }

      $('phones').value = data.csvText || '';
      clearPreviewUI();
      updateQueuePreview();

      const bits = [`${data.leads.length} lead(s) carregado(s)`];
      if (breakdown) bits.push(breakdown);
      if (sum.excludedPaid) bits.push(`${sum.excludedPaid} pago(s) excluído(s)`);
      if (sum.recentSentCount) bits.push(`${sum.recentSentCount} já enviado(s) recentemente`);
      setStatus($('trkPullStatus'), bits.join(' · '), 'ok');
      showToast(`${data.leads.length} lead(s) puxados do Tracking.`, 'ok');
    } catch {
      setStatus($('trkPullStatus'), 'Erro de conexão ao puxar leads.', 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Puxar leads agora';
    }
  });

  function renderCustomVarChips(customCols) {
    const bar = $('varChipsBar');
    if (!bar) return;
    bar.querySelectorAll('.var-chip.is-custom').forEach((el) => el.remove());
    const existingKeys = new Set();
    bar.querySelectorAll('.var-chip[data-insert-var]').forEach((el) => {
      const m = String(el.dataset.insertVar || '').match(/^\{\{([^|}]+)/);
      if (m) existingKeys.add(normKeyClient(m[1]));
    });
    const added = new Set();
    customCols.forEach((col) => {
      const nk = normKeyClient(col);
      if (!nk || BUILTIN_VAR_CHIPS.has(nk) || existingKeys.has(nk) || added.has(nk)) return;
      if (added.size >= 10) return;
      added.add(nk);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'var-chip is-custom';
      btn.dataset.insertVar = `{{${col}}}`;
      btn.textContent = `+ ${col}`;
      bar.appendChild(btn);
    });
  }

  function markPreviewStaleIfNeeded() {
    if (previewState.items.length && !previewState.stale) {
      previewState.stale = true;
      updatePreviewHeaderUI();
    }
  }

  function updateStartBtnLabel() {
    const btn = $('btnStart');
    if (!btn) return;
    const isSched = Boolean($('campScheduleAt')?.value);
    if (previewState.items.length && !previewState.truncated && !previewState.stale) {
      const readyCount = previewState.items.filter((i) => !i.skippedRecent).length;
      btn.textContent = isSched ? `Agendar fila (${readyCount})` : `Iniciar fila (${readyCount} prontos)`;
    } else {
      btn.textContent = isSched ? 'Agendar fila' : 'Iniciar fila';
    }
  }

  function updateQueuePreview() {
    const info = analyzeRecipientInput($('phones').value);
    lastDetectedOccs = info.occasions || [];
    renderCustomVarChips(info.customCols);
    renderOccasionBar();
    const occTxt = lastDetectedOccs.length > 1
      ? ` · ${lastDetectedOccs.length} ocasiões`
      : lastDetectedOccs.length === 1
        ? ` · ${lastDetectedOccs[0].key}`
        : info.hasVars
          ? ' · c/ variáveis'
          : '';
    $('listCount').textContent =
      info.count +
      (info.count === 1 ? ' cliente' : ' clientes') +
      occTxt;

    const unit = $('unit').value;
    const minFloor = unit === 'minutes' ? 1 : 60;
    $('interval').min = String(minFloor);
    $('intervalMax').min = String(minFloor);

    let iv = Number($('interval').value || minFloor);
    if (!Number.isFinite(iv) || iv < minFloor) iv = minFloor;
    const rawMax = $('intervalMax').value.trim();
    let ivMax = rawMax ? Number(rawMax) : iv;
    if (!Number.isFinite(ivMax) || ivMax < iv) ivMax = iv;

    const minSec = unit === 'minutes' ? iv * 60 : Math.max(60, iv);
    const maxSec = unit === 'minutes' ? ivMax * 60 : Math.max(minSec, ivMax);
    const avgSec = (minSec + maxSec) / 2;

    if (info.count > 1) {
      const totalMin = Math.ceil(((info.count - 1) * avgSec) / 60);
      const rangeTxt = maxSec > minSec ? ` (${fmtInterval(minSec)}–${fmtInterval(maxSec)})` : '';
      $('etaLabel').textContent = `~${totalMin} min${rangeTxt}`;
    } else {
      $('etaLabel').textContent = maxSec > minSec ? `Ritmo ${fmtInterval(minSec)}–${fmtInterval(maxSec)}` : 'Intervalo mínimo 60s';
    }

    // Auto-collapse starter box once user has contacts, and update 4-step flow strip + advanced summary
    if ($('filaStartCard')) {
      $('filaStartCard').style.display = info.count > 0 ? 'none' : '';
    }
    if ($('flowStepLista')) {
      $('flowStepLista').classList.toggle('is-done', info.count > 0);
    }
    if ($('flowStepListaLabel')) {
      $('flowStepListaLabel').textContent = info.count > 0
        ? `Lista (${info.count})`
        : 'Subir lista';
    }
    if ($('flowStepCopy')) {
      const hasMsg = Boolean(String($('campMessage')?.value || '').trim());
      $('flowStepCopy').classList.toggle('is-done', hasMsg);
    }
    if ($('filaAdvSummaryMeta')) {
      const parts = [maxSec > minSec ? `${fmtInterval(minSec)}–${fmtInterval(maxSec)}` : `${fmtInterval(minSec)}`];
      if ($('cooldownToggle')?.checked) parts.push(`Anti-repetição ${getCooldownHours()}h`);
      if ($('campPreCheckWa')?.checked) parts.push('Validar WA');
      if ($('campMicroPause')?.checked) parts.push('Respiro anti-ban');
      if ($('campQuietHours')?.checked) parts.push('Horário 08h–21h');
      if ($('campScheduleAt')?.value) parts.push('Agendado');
      $('filaAdvSummaryMeta').textContent = parts.join(' · ');
    }
    if (typeof updateQualityRadar === 'function') updateQualityRadar();
  }
  $('phones').addEventListener('input', () => { updateQueuePreview(); markPreviewStaleIfNeeded(); });
  $('campMessage').addEventListener('input', () => {
    syncActiveOccasionText();
    if ($('flowStepCopy')) $('flowStepCopy').classList.toggle('is-done', Boolean($('campMessage').value.trim()));
    renderOccasionBar();
    markPreviewStaleIfNeeded();
    updateCampMsgMeter();
    if (typeof updateQualityRadar === 'function') updateQualityRadar();
  });
  $('cooldownToggle')?.addEventListener('change', updateQueuePreview);
  $('cooldownHours')?.addEventListener('input', updateQueuePreview);
  $('campPreCheckWa')?.addEventListener('change', updateQueuePreview);
  $('campMicroPause')?.addEventListener('change', updateQueuePreview);
  $('campQuietHours')?.addEventListener('change', updateQueuePreview);
  $('campScheduleAt')?.addEventListener('change', updateQueuePreview);
  $('flowStepLista')?.addEventListener('click', () => {
    $('phones')?.focus();
    $('phones')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  $('flowStepCopy')?.addEventListener('click', () => {
    const dock = $('copyGenDock');
    if (dock && dock.style.display === 'none') {
      $('btnCopyGenToggle')?.click();
    }
    $('copyGenUrl')?.focus();
    dock?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  $('flowStepGo')?.addEventListener('click', () => {
    $('btnPreview')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('btnPreview')?.focus();
  });
  $('cooldownToggle')?.addEventListener('change', () => {
    if ($('cooldownHours')) $('cooldownHours').disabled = !$('cooldownToggle').checked;
    markPreviewStaleIfNeeded();
  });
  $('cooldownHours')?.addEventListener('input', markPreviewStaleIfNeeded);
  $('interval').addEventListener('input', updateQueuePreview);
  $('intervalMax').addEventListener('input', updateQueuePreview);
  $('unit').addEventListener('change', () => {
    if ($('unit').value === 'minutes') {
      if (Number($('interval').value) >= 60) $('interval').value = '1';
      if (Number($('intervalMax').value) >= 60) $('intervalMax').value = '2';
    } else {
      if (Number($('interval').value) < 60) $('interval').value = '60';
      if ($('intervalMax').value && Number($('intervalMax').value) < 60) $('intervalMax').value = '85';
    }
    updateQueuePreview();
  });

  function insertTokenAtCursor(ta, token) {
    if (!ta) return;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    const before = ta.value.slice(0, start);
    const after = ta.value.slice(end);
    const padLeft = before && !/[\s\n]$/.test(before) ? ' ' : '';
    const insert = padLeft + token;
    ta.value = before + insert + after;
    const pos = start + insert.length;
    ta.focus();
    ta.setSelectionRange(pos, pos);
  }

  function normalizeClientUrl(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^\{\{\s*[a-zA-Z0-9_|]+\s*\}\}$/.test(s)) return s;
    if (/^https?:\/\//i.test(s)) return s;
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(s)) return `https://${s}`;
    return '';
  }

  function updateCampMsgMeter() {
    const txt = String($('campMessage')?.value || '');
    const countEl = $('campMsgCount');
    const pillEl = $('campMsgLinkPill');
    const lines = txt.trim() ? txt.trim().split(/\r?\n/).length : 0;
    if (countEl) {
      countEl.textContent = `${txt.length} caracteres · ${lines} ${lines === 1 ? 'linha' : 'linhas'}`;
    }
    if (pillEl) {
      const hasUrl = /https?:\/\/[^\s<>"')]+/i.test(txt);
      const hasLinkVar = /\{\{\s*(?:link|checkout|checkout_url|url)\b/i.test(txt);
      const openBraces = (txt.match(/\{/g) || []).length;
      const closeBraces = (txt.match(/\}/g) || []).length;
      if (openBraces !== closeBraces) {
        pillEl.className = 'msg-meter-pill warn';
        pillEl.textContent = 'chave { } aberta';
      } else if (hasUrl) {
        pillEl.className = 'msg-meter-pill ok';
        pillEl.textContent = 'link fixo ';
      } else if (hasLinkVar) {
        pillEl.className = 'msg-meter-pill ok';
        pillEl.textContent = '{{link}} por cliente ';
      } else {
        pillEl.className = 'msg-meter-pill';
        pillEl.textContent = 'sem link';
      }
    }
  }

  function applyLinkToAllOccasions(rawUrl) {
    const url = normalizeClientUrl(rawUrl);
    if (!url) {
      showToast('Cole um link válido (ex.: https://pay.kiwify.com.br/...).', 'err');
      return false;
    }
    syncActiveOccasionText();
    const keySet = new Set(['default', 'simulou', 'pendente', 'expirou']);
    lastDetectedOccs.forEach((o) => { if (o.key && o.key !== 'pos_venda') keySet.add(o.key); });
    Object.keys(occTemplates).forEach((k) => { if (k && k !== 'pos_venda') keySet.add(k); });
    let updated = 0;
    keySet.forEach((k) => {
      const cur = String(occTemplates[k] || '').trim();
      if (!cur) return;
      if (cur.includes(url)) return;
      if (/https?:\/\/[^\s<>"')]+/i.test(cur)) {
        occTemplates[k] = cur.replace(/https?:\/\/[^\s<>"')]+/gi, url);
      } else {
        occTemplates[k] = `${cur}\n\nSegue o link direto: ${url}`;
      }
      updated++;
    });
    const ta = $('campMessage');
    if (ta) {
      if (!ta.value.trim()) {
        ta.value = `Segue o link direto: ${url}`;
        syncActiveOccasionText();
      } else if (occTemplates[activeOccKey]) {
        ta.value = occTemplates[activeOccKey];
      }
    }
    if ($('flowStepCopy')) $('flowStepCopy').classList.toggle('is-done', Boolean($('campMessage')?.value.trim()));
    renderOccasionBar();
    markPreviewStaleIfNeeded();
    updateCampMsgMeter();
    if (typeof updateQualityRadar === 'function') updateQualityRadar();
    showToast(updated > 0 ? `Link aplicado em ${updated} modelo(s)!` : 'Link já estava presente nos modelos.', 'ok');
    return true;
  }

  $('btnQuickLinkToggle')?.addEventListener('click', () => {
    const dock = $('quickLinkDock');
    const btn = $('btnQuickLinkToggle');
    if (!dock) return;
    const open = dock.style.display === 'none';
    dock.style.display = open ? '' : 'none';
    if (btn) btn.setAttribute('aria-expanded', String(open));
    if (open) $('quickLinkInput')?.focus();
  });
  $('btnQuickLinkClose')?.addEventListener('click', () => {
    if ($('quickLinkDock')) $('quickLinkDock').style.display = 'none';
    $('btnQuickLinkToggle')?.setAttribute('aria-expanded', 'false');
  });
  $('btnQuickLinkInsert')?.addEventListener('click', () => {
    const url = normalizeClientUrl($('quickLinkInput')?.value || '');
    if (!url) {
      showToast('Cole um link válido (ex.: https://sua-pagina.com/checkout).', 'err');
      $('quickLinkInput')?.focus();
      return;
    }
    const ta = $('campMessage');
    const cur = String(ta?.value || '');
    if (cur.trim() && (ta.selectionStart === cur.length || ta.selectionStart === 0)) {
      ta.value = `${cur.trimEnd()}\n\n${url}`;
      ta.focus();
    } else {
      insertTokenAtCursor(ta, url);
    }
    syncActiveOccasionText();
    if ($('flowStepCopy')) $('flowStepCopy').classList.toggle('is-done', Boolean(ta.value.trim()));
    renderOccasionBar();
    markPreviewStaleIfNeeded();
    updateCampMsgMeter();
    showToast('Link inserido na mensagem!', 'ok');
  });
  $('btnQuickLinkApplyAll')?.addEventListener('click', () => {
    applyLinkToAllOccasions($('quickLinkInput')?.value || '');
  });
  $('btnQuickLinkVar')?.addEventListener('click', () => {
    insertTokenAtCursor($('campMessage'), '{{link}}');
    syncActiveOccasionText();
    if ($('flowStepCopy')) $('flowStepCopy').classList.toggle('is-done', Boolean($('campMessage')?.value.trim()));
    renderOccasionBar();
    markPreviewStaleIfNeeded();
    updateCampMsgMeter();
    showToast('Variável {{link}} inserida (puxa o link individual da coluna link/checkout).', 'ok');
  });

  $('varChipsBar')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-insert-var]');
    if (!chip) return;
    const token = chip.dataset.insertVar;
    const ta = $('campMessage');
    insertTokenAtCursor(ta, token);
    syncActiveOccasionText();
    if ($('flowStepCopy')) $('flowStepCopy').classList.toggle('is-done', Boolean(ta.value.trim()));
    renderOccasionBar();
    markPreviewStaleIfNeeded();
    updateCampMsgMeter();
  });

  $('csvFileUpload')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '').replace(/^\uFEFF/, '').trim();
      if (!content) {
        showToast('Arquivo vazio.', 'err');
        return;
      }
      $('phones').value = content;
      updateQueuePreview();
      clearPreviewUI();
      const info = analyzeRecipientInput(content);
      showToast(`${info.count} cliente(s) importado(s) de ${file.name}.`, 'ok');
    };
    reader.readAsText(file, 'UTF-8');
    e.target.value = '';
  });

  const STARTER_LIST = [
    'nome_completo;numero;email;documento;valor_simulado;etapa;link',
    'Ana Souza Exemplo;5511900001001;ana.exemplo@email.test;000.000.000-00;R$ 4.500,00;simulou;https://sua-oferta.com/checkout/ana',
    'Luis Perez Exemplo;5215500001002;luis.exemplo@email.test;XAXX010101000;MXN 2.800;pendente;https://sua-oferta.com/checkout/luis',
    'Carla Dias Exemplo;5511900001003;carla.exemplo@email.test;111.111.111-11;R$ 890,00;expirou;https://sua-oferta.com/checkout/carla',
  ].join('\n');
  const STARTER_COPY = '{Oi|Olá} {{primeiro_nome}}, {{saudacao}}! Vi que você parou na etapa {{etapa|seu atendimento}}, no valor de {{valor_simulado|seu pedido}}. Quer concluir agora?\n\nSegue seu link direto: {{link}}';

  function loadStarterList() {
    $('phones').value = STARTER_LIST;
    if ($('campMessage') && !$('campMessage').value.trim()) {
      $('campMessage').value = STARTER_COPY;
      syncActiveOccasionText();
    }
    updateQueuePreview();
    updateCampMsgMeter();
    clearPreviewUI();
    showToast('Lista modelo carregada (já com coluna link). Troque pelos seus clientes e gere a prévia.', 'ok');
  }

  $('btnLoadSample')?.addEventListener('click', loadStarterList);
  $('btnLoadStarterList')?.addEventListener('click', loadStarterList);
  $('btnDownloadStarterCsv')?.addEventListener('click', () => {
    const blob = new Blob(['\uFEFF' + STARTER_LIST + '\n'], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'lista-modelo-dispatch.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  function runDedupContacts() {
    const rawLines = $('phones').value.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!rawLines.length) { showToast('Lista vazia.'); return; }
    const info = analyzeRecipientInput($('phones').value);
    const out = [];
    const seen = new Set();
    let removed = 0;
    let startIdx = 0;
    let phoneColIdx = 0;
    if (info.hasHeader) {
      out.push(rawLines[0]);
      startIdx = 1;
      const d0 = detectDelimClient(rawLines[0]);
      if (d0) {
        const hdrs = splitCsvClient(rawLines[0], d0).map((c) => normKeyClient(c));
        const foundIdx = hdrs.findIndex((h) => PHONE_HEADERS_C.has(h));
        if (foundIdx >= 0) phoneColIdx = foundIdx;
      }
    }
    for (let i = startIdx; i < rawLines.length; i++) {
      const line = rawLines[i];
      if (line.startsWith('#')) { out.push(line); continue; }
      const d = detectDelimClient(line);
      if (d && !info.hasHeader) {
        const cells = splitCsvClient(line, d);
        if (cells.length > 1 && cells.every((c) => !c || looksPhoneClient(c))) {
          for (const c of cells) {
            if (!c) continue;
            const k = normalizePhoneClient(c) || c;
            if (seen.has(k)) { removed++; continue; }
            seen.add(k);
            out.push(c);
          }
          continue;
        }
      }
      const cells = d ? splitCsvClient(line, d) : [line];
      let phoneCell = cells[phoneColIdx] || '';
      if (!looksPhoneClient(phoneCell)) {
        const detected = cells.find((c) => looksPhoneClient(c));
        if (detected) phoneCell = detected;
        else if (!phoneCell) phoneCell = cells[0] || line;
      }
      const key = normalizePhoneClient(phoneCell) || phoneCell.toLowerCase();
      if (seen.has(key)) { removed++; continue; }
      seen.add(key);
      out.push(line);
    }
    $('phones').value = out.join('\n');
    updateQueuePreview();
    markPreviewStaleIfNeeded();
    if ($('focusPhonesModal')?.classList.contains('open')) {
      syncFocusPhonesFromMain();
    }
    showToast(removed > 0 ? `${removed} duplicado(s) removido(s).` : 'Nenhum duplicado na lista.', 'ok');
  }
  $('btnDedup').addEventListener('click', runDedupContacts);

  function getAiOptions() {
    return {
      enabled: !!$('aiEnabledToggle')?.checked,
      tone: $('aiTone')?.value || 'natural',
      creativity: $('aiCreativity')?.value || 'media',
      instruction: ($('aiInstruction')?.value || '').trim(),
      humanPresence: $('campHumanPresence') ? $('campHumanPresence').checked : true,
      splitBubbles: Boolean($('campSplitBubbles')?.checked),
      microPause: $('campMicroPause') ? $('campMicroPause').checked : true,
      respectQuietHours: Boolean($('campQuietHours')?.checked),
      quietStart: '08:00',
      quietEnd: '21:00',
    };
  }

  function renderAiProviderModels(providerId, preserveModel = false) {
    const prov = (aiState.providers || []).find((p) => p.id === providerId) || aiState.providers[0];
    const dl = $('aiModelHints');
    if (dl && prov) {
      dl.innerHTML = (prov.models || []).map((m) => `<option value="${escapeHtml(m)}"></option>`).join('');
    }
    const isFree = providerId === 'free_auto';
    const baseWrap = $('aiBaseUrlField');
    if (baseWrap) baseWrap.style.display = providerId === 'custom' ? '' : 'none';
    const keyWrap = $('aiApiKeyField');
    if (keyWrap) keyWrap.style.display = isFree ? 'none' : '';
    const freeHint = $('aiFreeAutoHint');
    if (freeHint) freeHint.style.display = isFree ? '' : 'none';
    if (!preserveModel && prov) {
      $('aiModel').value = prov.defaultModel || '';
      $('aiModel').placeholder = prov.defaultModel || 'modelo';
    }
  }

  function renderAiStatusUI() {
    const badge = $('aiStatusBadge');
    const srcEl = $('aiConfigSource');
    const hintEl = $('aiKeyHint');
    const delBtn = $('btnDeleteAiCfg');
    const q = aiState.quota || {};
    if (badge) {
      if (aiState.quotaExceeded) {
        badge.className = 'ai-pill warn';
        badge.textContent = `cota esgotada (${q.used || 0}/${q.quota || 0})`;
      } else if (aiState.configured && aiState.source === 'included') {
        badge.className = 'ai-pill ok';
        badge.textContent = q.unlimited
          ? `IA inclusa · ilimitada`
          : `IA inclusa · ${q.used || 0}/${q.quota || 0}`;
      } else if (aiState.configured && (!themeOwner || aiState.source === 'platform' || aiState.source === 'free_builtin')) {
        badge.className = 'ai-pill ok';
        badge.textContent = themeOwner && aiState.source === 'free_builtin' ? 'IA grátis ativa' : 'IA ativa';
      } else if (aiState.configured) {
        badge.className = 'ai-pill ok';
        badge.textContent = aiState.provider ? `IA própria · ${aiState.provider}` : 'IA ativa';
      } else {
        badge.className = 'ai-pill warn';
        badge.textContent = 'desativada';
      }
    }
    if (srcEl) {
      srcEl.textContent =
        aiState.source === 'panel' ? 'API própria salva' :
        aiState.source === 'free_builtin' ? 'IA grátis embutida (sem chave)' :
        aiState.source === 'included' ? 'IA inclusa na conta' : 'desativada';
    }
    if (hintEl) {
      hintEl.textContent = aiState.keyHint ? `ativa: ${aiState.keyHint}` : 'salva só na VPS';
    }
    if (delBtn) {
      delBtn.style.display = aiState.source === 'panel' ? '' : 'none';
    }
  }

  async function loadAiConfig() {
    if (!getKey()) return;
    try {
      const r = await fetch('/v1/ai/config', { headers: tokenHeaders() });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok) return;
      aiState = { ...aiState, ...data };
      if ($('aiProvider')) $('aiProvider').value = aiState.provider || 'free_auto';
      renderAiProviderModels(aiState.provider || 'free_auto', true);
      if ($('aiModel') && aiState.model) $('aiModel').value = aiState.model;
      if ($('aiBaseUrl') && aiState.baseUrl) $('aiBaseUrl').value = aiState.baseUrl;
      renderAiStatusUI();
    } catch {}
  }

  $('aiApiKey')?.addEventListener('input', (e) => {
    const det = detectAiProviderClient(e.target.value);
    const provSel = $('aiProvider');
    if (det && provSel && provSel.value !== det && provSel.value !== 'custom') {
      provSel.value = det;
      renderAiProviderModels(det, false);
      setStatus($('aiCfgStatus'), `Provedor detectado pela chave: ${det}.`, 'ok');
    }
  });

  $('aiEnabledToggle')?.addEventListener('change', () => {
    const on = $('aiEnabledToggle').checked;
    $('aiOptionsBox').style.display = on ? '' : 'none';
    markPreviewStaleIfNeeded();
    if (on && !aiState.configured) {
      showToast(themeOwner ? 'IA ativada. Configure uma chave em "Configurar IA" (sem chave, usa o texto-base).' : 'IA indisponível no plano atual (será usado o texto-base).', '');
    }
  });
  $('aiTone')?.addEventListener('change', markPreviewStaleIfNeeded);
  $('aiCreativity')?.addEventListener('change', markPreviewStaleIfNeeded);
  $('aiInstruction')?.addEventListener('input', markPreviewStaleIfNeeded);

  $('btnToggleAiConfig')?.addEventListener('click', () => {
    const panel = $('aiConfigPanel');
    const open = panel.style.display === 'none';
    panel.style.display = open ? '' : 'none';
    $('btnToggleAiConfig').setAttribute('aria-expanded', String(open));
    if (open) {
      renderAiProviderModels($('aiProvider').value, true);
      loadAiConfig();
    }
  });

  $('aiProvider')?.addEventListener('change', (e) => {
    renderAiProviderModels(e.target.value, false);
  });

  $('btnSaveAiCfg')?.addEventListener('click', async () => {
    if (!getKey()) {
      keyGate.classList.add('open');
      quickToken.focus();
      showToast('Informe a API Key do painel primeiro.', 'err');
      return;
    }
    const btn = $('btnSaveAiCfg');
    btn.disabled = true;
    setStatus($('aiCfgStatus'), 'Salvando na VPS...', '');
    try {
      const r = await fetch('/v1/ai/config', {
        method: 'POST',
        headers: tokenHeaders(),
        body: JSON.stringify({
          provider: $('aiProvider').value,
          model: $('aiModel').value.trim(),
          baseUrl: $('aiBaseUrl').value.trim(),
          apiKey: $('aiApiKey').value.trim(),
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        aiState = { ...aiState, ...data };
        $('aiApiKey').value = '';
        renderAiStatusUI();
        setStatus($('aiCfgStatus'), `Salvo (${data.provider} · ${data.model}).`, 'ok');
        showToast('Chave de IA salva na VPS.', 'ok');
      } else {
        setStatus($('aiCfgStatus'), data.error || 'Falha ao salvar.', 'err');
      }
    } catch {
      setStatus($('aiCfgStatus'), 'Erro de rede ao salvar na VPS.', 'err');
    } finally {
      btn.disabled = false;
    }
  });

  $('btnTestAi')?.addEventListener('click', async () => {
    if (!getKey()) {
      keyGate.classList.add('open');
      quickToken.focus();
      showToast('Informe a API Key do painel primeiro.', 'err');
      return;
    }
    const btn = $('btnTestAi');
    btn.disabled = true;
    setStatus($('aiCfgStatus'), 'Testando chamada de IA...', 'warn');
    try {
      const r = await fetch('/v1/ai/test', {
        method: 'POST',
        headers: tokenHeaders(),
        body: JSON.stringify({
          provider: $('aiProvider').value,
          model: $('aiModel').value.trim(),
          baseUrl: $('aiBaseUrl').value.trim(),
          apiKey: $('aiApiKey').value.trim(),
          ...getAiOptions(),
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        setStatus($('aiCfgStatus'), `OK (${data.latencyMs}ms · ${data.model}): "${data.sample}"`, 'ok');
      } else {
        setStatus($('aiCfgStatus'), data.error || 'Falha no teste de IA.', 'err');
      }
    } catch {
      setStatus($('aiCfgStatus'), 'Erro de rede ao testar IA.', 'err');
    } finally {
      btn.disabled = false;
    }
  });

  $('btnDeleteAiCfg')?.addEventListener('click', async () => {
    if (!getKey()) return;
    try {
      const r = await fetch('/v1/ai/config', { method: 'DELETE', headers: tokenHeaders() });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        aiState = { ...aiState, ...data };
        renderAiStatusUI();
        setStatus($('aiCfgStatus'), 'Chave removida da VPS.', '');
        showToast('Chave de IA removida.');
      }
    } catch {
      setStatus($('aiCfgStatus'), 'Erro ao remover chave.', 'err');
    }
  });

  let previewHomeAnchor = null;
  function setPreviewFullscreen(open) {
    const panel = $('previewPanel');
    const btn = $('btnExpandPreview');
    const fbar = $('previewFilterBar');
    if (!panel) return;
    if (open) {
      if (!previewHomeAnchor && panel.parentNode) {
        previewHomeAnchor = document.createComment('preview-panel-anchor');
        panel.parentNode.insertBefore(previewHomeAnchor, panel);
      }
      if (panel.parentNode !== document.body) {
        document.body.appendChild(panel);
      }
    } else if (previewHomeAnchor && previewHomeAnchor.parentNode && panel.parentNode === document.body) {
      previewHomeAnchor.parentNode.insertBefore(panel, previewHomeAnchor.nextSibling);
    }
    panel.classList.toggle('is-fullscreen', open);
    if (fbar) fbar.style.display = open ? '' : 'none';
    if (btn) {
      btn.innerHTML = open
        ? 'Sair tela cheia'
        : '<svg class="ui-ico" viewBox="0 0 24 24" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>Tela cheia';
    }
    if (!open && $('previewSearchInput')) {
      $('previewSearchInput').value = '';
      filterPreviewCards('');
    } else if (open) {
      $('previewSearchInput')?.focus();
    }
  }

  function filterPreviewCards(q) {
    const needle = String(q || '').trim().toLowerCase();
    document.querySelectorAll('#previewList .preview-item').forEach((card) => {
      if (!needle) { card.style.display = ''; return; }
      const hay = (card.textContent + ' ' + (card.querySelector('textarea')?.value || '')).toLowerCase();
      card.style.display = hay.includes(needle) ? '' : 'none';
    });
  }

  $('btnExpandPreview')?.addEventListener('click', async () => {
    const isFs = $('previewPanel')?.classList.contains('is-fullscreen');
    if (isFs) {
      setPreviewFullscreen(false);
      return;
    }
    if (!previewState.items.length) {
      await generatePreview();
    }
    if (previewState.items.length) {
      setPreviewFullscreen(true);
    }
  });
  $('previewSearchInput')?.addEventListener('input', (e) => filterPreviewCards(e.target.value));
  $('btnStartFromPreview')?.addEventListener('click', () => {
    setPreviewFullscreen(false);
    $('btnStart')?.click();
  });

  function clearPreviewUI() {
    setPreviewFullscreen(false);
    previewState = { items: [], truncated: false, totalParsed: 0, stale: false, recentSkippedCount: 0, cooldownHours: getCooldownHours() };
    const panel = $('previewPanel');
    if (panel) panel.style.display = 'none';
    if ($('previewList')) $('previewList').innerHTML = '';
    updateStartBtnLabel();
  }

  function updatePreviewHeaderUI() {
    const items = previewState.items;
    if (!items.length) {
      clearPreviewUI();
      return;
    }
    const activeItems = items.filter((i) => !i.skippedRecent);
    const skippedCnt = items.length - activeItems.length;
    const aiCnt = activeItems.filter((i) => i.source === 'ai').length;
    const editCnt = activeItems.filter((i) => i.source === 'edited').length;
    const fbCnt = activeItems.filter((i) => i.source === 'fallback').length;
    $('previewTitle').textContent = skippedCnt
      ? `Prévia (${activeItems.length} prontos · ${skippedCnt} pulado(s))`
      : `Prévia (${items.length})`;
    const bits = [];
    if (aiCnt) bits.push(`${aiCnt} IA`);
    if (editCnt) bits.push(`${editCnt} editado(s)`);
    if (fbCnt) bits.push(`${fbCnt} fallback`);
    if (skippedCnt) bits.push(`${skippedCnt} já enviado(s)`);
    if (!bits.length) bits.push('modelos por ocasião');
    $('previewMeta').textContent = bits.join(' · ');

    const notice = $('previewNotice');
    if (previewState.stale) {
      notice.style.display = '';
      notice.textContent = 'Lista, modelos ou filtros mudaram — clique em "Re-sortear" para atualizar a prévia antes de iniciar.';
    } else if (previewState.truncated) {
      notice.style.display = '';
      notice.textContent = `Exibindo amostra dos primeiros ${items.length} de ${previewState.totalParsed} clientes. Ao iniciar, toda a lista será personalizada na fila.`;
    } else if (skippedCnt > 0) {
      notice.style.display = '';
      notice.textContent = `${skippedCnt} cliente(s) já receberam envio OK nas últimas ${previewState.cooldownHours || 24}h e serão pulados (clique em "Incluir" se quiser reenviar).`;
    } else {
      notice.style.display = 'none';
      notice.textContent = '';
    }
    updateStartBtnLabel();
  }

  function renderPreviewList() {
    const panel = $('previewPanel');
    const list = $('previewList');
    if (!previewState.items.length) {
      clearPreviewUI();
      return;
    }
    panel.style.display = '';
    updatePreviewHeaderUI();

    const srcLabels = { ai: 'IA', spintax: 'SPINTAX', template: 'VARS', edited: 'EDITADO', fallback: 'FALLBACK', base: 'BASE', blacklist: 'BLACKLIST' };
    const attachedCampAsset = campMediaId ? mediaLibrary.find((m) => m.id === campMediaId) : null;
    const isCampVoiceOn = Boolean($('campVoiceToggle')?.checked);
    const campVoiceLabel = isCampVoiceOn ? (window.DispatchVoice?.getSelectedVoiceLabel?.('camp') || 'Voz Gerada') : '';
    let deliveryFormatPill = '';
    if (attachedCampAsset && attachedCampAsset.kind !== 'audio' && isCampVoiceOn) {
      deliveryFormatPill = `<div class="preview-media-pill">Combo ${mediaLabelForKind(attachedCampAsset.kind)} + PTT (${escapeHtml(campVoiceLabel)})</div>`;
    } else if (isCampVoiceOn) {
      deliveryFormatPill = `<div class="preview-media-pill">Saída em Áudio PTT (${escapeHtml(campVoiceLabel)} · Cofre AES-256)</div>`;
    } else if (attachedCampAsset) {
      deliveryFormatPill = `<div class="preview-media-pill">${mediaLabelForKind(attachedCampAsset.kind)}: ${escapeHtml(attachedCampAsset.filename)} (AES-256 · Anti-Hash)</div>`;
    }

    list.innerHTML = previewState.items.map((it, idx) => {
      const occClass = it.matchedOccasion ? ` occ-${escapeHtml(it.matchedOccasion)}` : '';
      const skipped = !!it.skippedRecent || !!it.blacklisted;
      const recentBadge = it.blacklisted
        ? `<span class="src-tag blacklist">blacklist · bloqueado</span>`
        : it.recentSentAt
          ? `<span class="src-tag recent">${skipped ? `enviado há ${fmtAgoMin(it.recentAgoMin)} · pulado` : `enviado há ${fmtAgoMin(it.recentAgoMin)}`}</span>`
          : '';
      const skipBtn = !it.blacklisted && it.recentSentAt
        ? `<button class="preview-mini-btn" type="button" data-prev-skip-toggle="${idx}" title="${skipped ? 'Incluir mesmo assim' : 'Pular este cliente'}">${skipped ? 'Incluir' : 'Pular'}</button>`
        : '';
      const msgText = String(it.message || '');
      const approxRows = Math.max(3, Math.min(8, msgText.split(/\r?\n/).length + Math.floor(msgText.length / 72)));
      return `
      <div class="preview-item${skipped ? ' is-skipped' : ''}" data-prev-idx="${idx}">
        <div class="preview-item-top">
          <div class="preview-who">
            <span class="preview-seq">#${idx + 1}</span>
            ${it.name ? `<span class="preview-name">${escapeHtml(it.name)}</span>` : ''}
            <span class="preview-phone">${escapeHtml(it.phone)}</span>
            ${it.occasion ? `<span class="preview-occ${occClass}">${escapeHtml(it.occasion)}</span>` : ''}
          </div>
          <div class="preview-item-controls">
            ${recentBadge}
            <span class="src-tag ${escapeHtml(it.source || 'base')}">${srcLabels[it.source] || 'BASE'}</span>
            ${skipBtn}
            <button class="preview-mini-btn" type="button" data-prev-voice="${idx}" title="Ouvir prévia em áudio PTT para este cliente">Ouvir</button>
            <button class="preview-mini-btn" type="button" data-prev-reroll="${idx}" title="Gerar nova variação para este cliente">Nova</button>
            <button class="preview-mini-btn is-del" type="button" data-prev-del="${idx}" title="Remover da prévia"><span class="x-mark" aria-hidden="true"></span></button>
          </div>
        </div>
        ${deliveryFormatPill}
        <textarea class="preview-edit" data-prev-edit="${idx}" rows="${approxRows}" placeholder="${attachedCampAsset ? 'Sem legenda adicional (envia mídia/áudio direto)' : ''}">${escapeHtml(msgText)}</textarea>
        ${it.aiError ? `<div class="preview-item-err">Aviso: ${escapeHtml(it.aiError)}</div>` : ''}
      </div>`;
    }).join('');

    list.querySelectorAll('[data-prev-edit]').forEach((ta) => {
      ta.addEventListener('input', () => {
        const i = Number(ta.dataset.prevEdit);
        if (!previewState.items[i]) return;
        previewState.items[i].message = ta.value;
        previewState.items[i].source = 'edited';
        const card = ta.closest('.preview-item');
        const badge = card?.querySelector('.src-tag:not(.recent)');
        if (badge) { badge.className = 'src-tag edited'; badge.textContent = 'EDITADO'; }
        updatePreviewHeaderUI();
      });
    });

    list.querySelectorAll('[data-prev-skip-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.prevSkipToggle);
        if (!previewState.items[i]) return;
        previewState.items[i].skippedRecent = !previewState.items[i].skippedRecent;
        renderPreviewList();
      });
    });

    list.querySelectorAll('[data-prev-voice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.prevVoice);
        const item = previewState.items[i];
        if (!item) return;
        window.DispatchVoice?.previewQueueItemAudio?.(item.message || '', btn);
      });
    });

    list.querySelectorAll('[data-prev-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.prevDel);
        previewState.items.splice(i, 1);
        renderPreviewList();
      });
    });

    list.querySelectorAll('[data-prev-reroll]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const i = Number(btn.dataset.prevReroll);
        const item = previewState.items[i];
        if (!item) return;
        const message = getDefaultMessage();
        const occasionTemplates = collectOccasionTemplates();
        if (!message && !Object.keys(occasionTemplates).length) {
          showToast('Preencha um texto-base para re-sortear.', 'err');
          return;
        }
        btn.disabled = true;
        btn.textContent = '…';
        try {
          const r = await fetch('/v1/campaign/preview', {
            method: 'POST',
            headers: tokenHeaders(),
            body: JSON.stringify({
              recipients: [{ ...item, message: undefined }],
              message,
              occasionTemplates,
              cooldownHours: 0,
              ai: getAiOptions(),
              limit: 1,
            }),
          });
          const data = await r.json().catch(() => ({}));
          if (r.ok && data.ok && data.items?.[0]) {
            previewState.items[i] = {
              ...data.items[0],
              seq: i + 1,
              recentSentAt: item.recentSentAt || '',
              recentAgoMin: item.recentAgoMin || 0,
              skippedRecent: false,
            };
            renderPreviewList();
          } else {
            showToast(data.error || 'Falha ao re-sortear.', 'err');
          }
        } catch {
          showToast('Erro de rede ao re-sortear.', 'err');
        } finally {
          btn.disabled = false;
          btn.textContent = 'Nova';
        }
      });
    });
  }

  async function generatePreview() {
    if (!getKey()) {
      setStatus(campStatus, 'Informe a API Key primeiro.', 'err');
      keyGate.classList.add('open');
      quickToken.focus();
      return;
    }
    const phones = $('phones').value.trim();
    const message = getDefaultMessage();
    const occasionTemplates = collectOccasionTemplates();
    const cooldownHours = getCooldownHours();
    if (!phones || (!message && !campMediaId && !Object.keys(occasionTemplates).length)) {
      setStatus(campStatus, 'Informe a lista de clientes e o texto-base (ou mídia/áudio anexado) para gerar prévia.', 'err');
      return;
    }
    const aiOpts = getAiOptions();
    const btn = $('btnPreview');
    const btnRe = $('btnRerollPreview');
    btn.disabled = true;
    if (btnRe) btnRe.disabled = true;
    btn.textContent = aiOpts.enabled ? 'Gerando com IA...' : 'Gerando...';
    try {
      const r = await fetch('/v1/campaign/preview', {
        method: 'POST',
        headers: tokenHeaders(),
        body: JSON.stringify({ phones, message, mediaId: campMediaId || undefined, occasionTemplates, cooldownHours, ai: aiOpts }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok) {
        setStatus(campStatus, data.error || 'Falha ao gerar prévia.', 'err');
        return;
      }
      previewState = {
        items: data.items || [],
        truncated: !!data.truncated,
        totalParsed: Number(data.totalParsed || 0),
        stale: false,
        recentSkippedCount: Number(data.recentSkippedCount || 0),
        cooldownHours,
      };
      renderPreviewList();
      const readyN = previewState.items.filter((i) => !i.skippedRecent).length;
      if (aiOpts.enabled && !data.aiConfigured) {
        showToast('Prévia gerada sem IA (configure a chave para ativar reescrita).', '');
      } else if (data.aiFallbacks > 0) {
        showToast(`Prévia gerada (${data.aiUsed} IA · ${data.aiFallbacks} fallback).`, '');
      } else if (previewState.recentSkippedCount > 0) {
        showToast(`Prévia pronta: ${readyN} prontos · ${previewState.recentSkippedCount} pulado(s) pela trava ${cooldownHours}h.`, 'ok');
      } else {
        showToast(`Prévia pronta para ${readyN} cliente(s).`, 'ok');
      }
    } catch {
      setStatus(campStatus, 'Erro de conexão ao gerar prévia.', 'err');
    } finally {
      btn.disabled = false;
      if (btnRe) btnRe.disabled = false;
      btn.textContent = 'Gerar prévia';
    }
  }

  $('btnPreview')?.addEventListener('click', generatePreview);
  $('btnRerollPreview')?.addEventListener('click', generatePreview);
  $('btnClearPreview')?.addEventListener('click', clearPreviewUI);

  async function refreshHealth() {
    if (!getKey()) return null;
    try {
      const r = await fetch('/health', { credentials: 'same-origin', cache: 'no-store' });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.authenticated) {
        return data;
      }
      const wa = data.whatsapp || {};
      connectedMeRaw = wa.me || '';
      $('waTransportLabel').textContent = (data.transport || 'whatsapp').toUpperCase();
      if (data.ai) {
        aiState.configured = !!data.ai.configured;
        if (data.ai.provider) aiState.provider = data.ai.provider;
        if (data.ai.model) aiState.model = data.ai.model;
        if (data.ai.source) aiState.source = data.ai.source;
        if (data.ai.quota) aiState.quota = data.ai.quota;
        aiState.quotaExceeded = !!data.ai.quotaExceeded;
        renderAiStatusUI();
      }
      if (data.tracking) {
        const isAdminOwner = data.user?.role === 'admin' && !data.impersonating?.active;
        trackingState.configured = isAdminOwner && !!data.tracking.configured;
        trackingState.baseUrl = isAdminOwner ? (data.tracking.baseUrl || '') : '';
        if (isAdminOwner && data.tracking.source) trackingState.source = data.tracking.source;
        renderTrackingStatusUI();
        if ($('btnToggleTracking')) {
          $('btnToggleTracking').style.display = (isAdminOwner && trackingState.configured) ? '' : 'none';
        }
      }

      if ($('flowStepCanal')) {
        $('flowStepCanal').classList.toggle('is-done', Boolean(wa.ready));
        const span = $('flowStepCanal').querySelector('span:last-child');
        if (span) span.textContent = wa.ready ? 'WhatsApp ativo' : 'Conectar WhatsApp';
      }
      if ($('qgStepChip')) {
        $('qgStepChip').classList.toggle('is-done', Boolean(wa.ready));
        const sub = $('qgChipSub');
        if (sub) sub.textContent = wa.ready ? 'Conectado' : 'Ler QR Code';
      }

      const chipsInfo = wa.totalChannels > 1 ? ` (${wa.readyCount}/${wa.totalChannels} chips)` : '';
      if (wa.ready) {
        const meNum = cleanJid(wa.me);
        setBanner('Sessão WhatsApp conectada' + (meNum ? ' — ' + meNum : '') + chipsInfo, 'ok', '', null, 'online');
        setMetric('mChannel', (meNum || 'Conectado') + (wa.totalChannels > 1 ? ` (${wa.readyCount}/${wa.totalChannels})` : ''), 'ok');
        tabCanalDot.classList.remove('show');
      } else if (wa.hasQr || wa.status === 'qr') {
        setBanner('Escaneie o QR para ativar o WhatsApp.', 'warn', 'Ver QR', () => switchTab('canal'), 'falta QR');
        setMetric('mChannel', 'Pedindo QR', 'warn');
        tabCanalDot.classList.add('show');
      } else if (wa.status === 'reconnecting') {
        setBanner('Reconectando WhatsApp automaticamente...', 'warn', 'Abrir Canal', () => switchTab('canal'), 'reconectando');
        setMetric('mChannel', 'Reconectando', 'warn');
        tabCanalDot.classList.remove('show');
      } else if (wa.status === 'starting' || wa.status === 'connecting' || wa.status === 'idle') {
        setBanner('Conecte seu WhatsApp na aba Canal para começar.', 'warn', 'Abrir Canal', () => switchTab('canal'), 'conectar');
        setMetric('mChannel', wa.status === 'idle' ? 'Sem QR' : 'Iniciando', 'warn');
        tabCanalDot.classList.add('show');
      } else {
        setBanner('WhatsApp desconectado (' + (wa.status || 'offline') + ').', 'err', 'Abrir Canal', () => switchTab('canal'), 'offline');
        setMetric('mChannel', 'Desconectado', 'err');
        tabCanalDot.classList.add('show');
      }
      return data;
    } catch {
      setBanner('Sem resposta da API. Verifique se o container está ativo.', 'err');
      setMetric('mChannel', 'Offline', 'err');
      return null;
    }
  }

  async function refreshWa() {
    if (!getKey()) return;
    try {
      const qs = selectedWaChannelId ? `?channelId=${encodeURIComponent(selectedWaChannelId)}` : '';
      const r = await fetch('/v1/whatsapp/status' + qs, { headers: tokenHeaders(), credentials: 'same-origin', cache: 'no-store' });
      const data = await r.json().catch(() => ({}));
      if (r.status === 401) {
        window.__onAuthExpired?.();
        return;
      }
      if (!r.ok) {
        setStatus(waLine, data.error || 'Sem resposta do canal.', 'err');
        qrBox.style.display = 'none';
        return;
      }
      if (data.id && !selectedWaChannelId) selectedWaChannelId = data.id;
      window.__onWaStatusPayload?.(data);
      const pairBox = $('waPairingBox');
      const healthPill = $('waDeliveryHealthPill');
      if (healthPill) {
        const ds = data.deliveryStats;
        const ackPct = ds?.deliveryRate ?? ds?.ackRatePct ?? null;
        if (ds && ds.softBanSuspected) {
          healthPill.className = 'ai-pill err';
          healthPill.textContent = `Alerta Soft-Ban · ACK ${ackPct ?? 0}%`;
          healthPill.style.display = 'inline-flex';
        } else if (data.ready && ds && Number(ds.eligible || 0) >= 5 && ackPct !== null) {
          healthPill.className = ackPct >= 85 ? 'ai-pill ok' : 'ai-pill warn';
          healthPill.textContent = `Entrega ACK ${ackPct}%`;
          healthPill.style.display = 'inline-flex';
        } else {
          healthPill.style.display = 'none';
        }
      }
      if (data.ready) {
        const num = cleanJid(data.me?.id);
        setStatus(waLine, `${data.label || 'Chip'} conectado` + (num ? ' — ' + num : ''), 'ok');
        qrBox.style.display = 'none';
        if (pairBox) pairBox.style.display = 'none';
      } else if (data.qrDataUrl) {
        setStatus(waLine, `${data.label || 'Chip'}: escaneie o QR Code abaixo ou use o código de 8 dígitos`, 'warn');
        qrImg.src = data.qrDataUrl;
        qrBox.style.display = 'block';
        if (pairBox) pairBox.style.display = 'block';
      } else if (data.status === 'qr_paused') {
        setStatus(waLine, `${data.label || 'Chip'}: QR pausado por inatividade — clique em "Atualizar / Gerar QR" ou use o código`, 'warn');
        qrBox.style.display = 'none';
        if (pairBox) pairBox.style.display = 'block';
      } else if (data.status === 'reconnecting') {
        setStatus(waLine, `${data.label || 'Chip'}: ${data.lastError || 'reconectando automaticamente...'}`, 'warn');
        qrBox.style.display = 'none';
        if (pairBox) pairBox.style.display = 'none';
      } else {
        setStatus(waLine, `${data.label || 'Chip'}: ${data.status || 'iniciando'}` + (data.lastError ? ' — ' + data.lastError : ''), 'warn');
        qrBox.style.display = 'none';
        if (pairBox) pairBox.style.display = 'block';
      }
    } catch {
      setStatus(waLine, 'Falha de rede ao consultar o canal.', 'err');
    }
  }

  function updateCheckerCountdown() {
    const camp = lastCampaign;
    if (camp && camp.running && camp.nextSendAt) {
      const left = Math.max(0, Math.ceil((new Date(camp.nextSendAt).getTime() - Date.now()) / 1000));
      chkCountdown.textContent = left > 0 ? `próx ${left}s` : 'disparando...';
      chkCountdown.style.display = '';
      if (chkActiveBar.style.display !== 'none' && !camp.currentPhone && !liveDirectPending) {
        chkActiveText.textContent = left > 0 ? `Aguardando ${left}s (${camp.index}/${camp.total})` : `Disparando (${camp.index + 1}/${camp.total})`;
      }
    } else {
      chkCountdown.style.display = 'none';
    }
  }

  function ensureCountdownLoop(active) {
    if (active && !countdownTimer) {
      countdownTimer = setInterval(updateCheckerCountdown, 1000);
    } else if (!active && countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  function renderChecker() {
    const camp = lastCampaign;
    const okCount = allLogs.filter((i) => i.ok).length;
    const failCount = allLogs.length - okCount;
    const campRunning = !!(camp && camp.running);
    const procCount = (liveDirectPending ? 1 : 0) + (campRunning ? Number(camp.remaining || 0) : 0);
    const allCount = okCount + failCount + procCount;

    $('chkCountOk').textContent = String(okCount);
    $('chkCountFail').textContent = String(failCount);
    $('chkCountProc').textContent = String(procCount);
    $('chkCountAll').textContent = String(allCount);

    const busy = campRunning || !!liveDirectPending;
    chkBeacon.classList.toggle('is-busy', busy);
    chkBeaconText.textContent = liveDirectPending ? 'send' : campRunning ? 'fila' : 'live';

    if (campRunning) {
      const pct = camp.total ? Math.round((camp.index / camp.total) * 100) : 0;
      chkActiveBar.style.display = '';
      chkActiveFill.style.width = pct + '%';
      chkActivePct.textContent = pct + '%';
      chkActiveText.textContent = camp.currentPhone
        ? `Enviando ${camp.currentPhone}...`
        : `Fila ${camp.index}/${camp.total}`;
    } else if (liveDirectPending) {
      chkActiveBar.style.display = '';
      chkActiveFill.style.width = '100%';
      chkActivePct.textContent = '...';
      chkActiveText.textContent = `Enviando ${liveDirectPending.phone}...`;
    } else {
      chkActiveBar.style.display = 'none';
    }
    ensureCountdownLoop(campRunning && !!camp.nextSendAt);
    updateCheckerCountdown();

    const rows = [];
    if (liveDirectPending) {
      rows.push({
        state: 'send',
        group: 'processing',
        phone: liveDirectPending.phone,
        time: fmtShortTime(liveDirectPending.at),
        sub: 'enviando disparo direto...',
      });
    }
    if (campRunning && Array.isArray(camp.items)) {
      const sending = camp.items.filter((i) => i.status === 'sending');
      const queued = camp.items.filter((i) => i.status === 'queued').slice(0, 8);
      sending.forEach((it) => {
        rows.push({
          state: 'send',
          group: 'processing',
          phone: it.phone || it.raw,
          name: it.name || '',
          time: fmtShortTime(it.at),
          sub: it.message ? `${it.source === 'ai' ? '[IA] ' : ''}${it.message}` : `enviando agora (#${it.seq || '?'})`,
        });
      });
      queued.forEach((it) => {
        rows.push({
          state: 'queue',
          group: 'processing',
          phone: it.phone || it.raw,
          name: it.name || '',
          time: `#${it.seq || ''}`,
          sub: it.message ? `${it.source === 'ai' ? '[IA] ' : ''}${it.message}` : (it.occasion ? `na fila · ${it.occasion}` : 'na fila aguardando ritmo'),
        });
      });
    }

    allLogs.slice(0, 40).forEach((l) => {
      const errReason = !l.ok ? String(l.response || 'falha no envio') : '';
      const srcPref = l.ok && l.source === 'ai' ? '[IA] ' : '';
      rows.push({
        state: l.ok ? 'ok' : 'fail',
        group: l.ok ? 'ok' : 'failed',
        phone: l.phone || '',
        name: l.name || '',
        time: fmtShortTime(l.at),
        sub: l.ok ? (srcPref + (l.message || 'entregue')) : errReason,
      });
    });

    const visible = rows.filter((r) => {
      if (checkerFilter === 'all') return true;
      return r.group === checkerFilter;
    });

    const rate = allLogs.length ? Math.round((okCount / allLogs.length) * 100) : 0;
    chkFootMeta.textContent = allLogs.length
      ? `taxa OK ${rate}% · ${allLogs.length} log(s)`
      : (busy ? 'processando...' : 'pronto · 0 registros');
    const btnChkClear = $('btnChkClear');
    if (btnChkClear) btnChkClear.style.display = allLogs.length ? '' : 'none';

    if (!visible.length) {
      const emptyMsg =
        checkerFilter === 'all'
          ? '&gt; aguardando disparos_'
          : `&gt; nenhum item em ${checkerFilter.toUpperCase()}_`;
      const emptySub =
        checkerFilter === 'all'
          ? 'envios diretos e fila aparecem aqui ao vivo'
          : 'toque em ALL acima para ver todos';
      checkerList.innerHTML = `<div class="chk-empty"><div class="chk-empty-line">${emptyMsg}</div><div class="chk-empty-sub">${emptySub}</div></div>`;
      return;
    }

    const tagLabel = { ok: 'OK', fail: 'FAIL', send: 'SEND', queue: '… QUEUE' };
    checkerList.innerHTML = visible.map((r) => `
      <div class="chk-row is-${r.state}">
        <div class="chk-row-top">
          <span class="chk-tag ${r.state}">${tagLabel[r.state]}</span>
          <button class="chk-num" type="button" data-chk-pick="${escapeHtml(r.phone)}" title="Carregar no disparo direto">${escapeHtml(r.phone)}</button>
          ${r.name ? `<span class="chk-name-chip">${escapeHtml(r.name)}</span>` : ''}
          <span class="chk-time">${escapeHtml(r.time)}</span>
        </div>
        ${r.sub ? `<div class="chk-sub">${escapeHtml(r.sub)}</div>` : ''}
      </div>
    `).join('');

    checkerList.querySelectorAll('[data-chk-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('phone').value = btn.dataset.chkPick;
        $('phone').dispatchEvent(new Event('input'));
        switchTab('disparo');
        $('message').focus();
        showToast('Número carregado no disparo direto.');
      });
    });
  }

  function renderLogs() {
    const q = ($('logSearch').value || '').trim().toLowerCase();
    const okTotal = allLogs.filter((i) => i.ok).length;
    const errTotal = allLogs.length - okTotal;
    setMetric('mSent', String(okTotal), okTotal > 0 ? 'ok' : '');
    setMetric('mFailed', String(errTotal), errTotal > 0 ? 'err' : '');
    tabRastroCount.textContent = String(allLogs.length);
    renderChecker();

    if (!allLogs.length) {
      stageFeedList.innerHTML = '<div class="stage-feed-empty">Nenhum disparo registrado nesta sessão ainda.</div>';
      stageFeedMeta.textContent = '0 registros';
    } else {
      const top6 = allLogs.slice(0, 6);
      stageFeedMeta.textContent = `${okTotal} OK · ${errTotal} falha(s)`;
      stageFeedList.innerHTML = top6.map((i) => `
        <div class="stage-feed-item ${i.ok ? '' : 'is-err'}">
          <span class="stage-feed-time">${escapeHtml(fmtTime(i.at))}</span>
          <button class="stage-feed-phone" type="button" data-stage-pick="${escapeHtml(i.phone)}" title="Usar no disparo direto">${escapeHtml(i.phone)}</button>
          <span class="stage-feed-msg">${escapeHtml(i.message)}</span>
          <span class="badge-pill ${i.ok ? 'ok' : 'err'}">${i.ok ? 'OK' : 'Falha'}</span>
        </div>`).join('');
      stageFeedList.querySelectorAll('[data-stage-pick]').forEach((btn) => {
        btn.addEventListener('click', () => {
          $('phone').value = btn.dataset.stagePick;
          $('phone').dispatchEvent(new Event('input'));
          switchTab('disparo');
          $('message').focus();
          showToast('Número carregado no disparo direto.');
        });
      });
    }

    const filtered = allLogs.filter((i) => {
      if (logFilter === 'ok' && !i.ok) return false;
      if (logFilter === 'err' && i.ok) return false;
      if (q) {
        const hay = `${i.phone || ''} ${i.name || ''} ${i.occasion || ''} ${i.message || ''} ${i.provider || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    rastroSummary.textContent = `${filtered.length} de ${allLogs.length}`;
    const btnClearLogs = $('btnClearLogs');
    const rastroFootNote = $('rastroFootNote');
    if (btnClearLogs) btnClearLogs.disabled = allLogs.length === 0;
    if (rastroFootNote) {
      rastroFootNote.textContent = allLogs.length
        ? `${allLogs.length} registro(s) no histórico`
        : 'Nenhum registro salvo';
    }

    if (!filtered.length) {
      logsBody.innerHTML = '<tr><td colspan="4" style="color:var(--ink-3)">Nenhum registro encontrado para este filtro.</td></tr>';
      return;
    }
    logsBody.innerHTML = filtered.map((i) => `
      <tr>
        <td class="td-time">${escapeHtml(fmtTime(i.at))}</td>
        <td class="td-phone">
          <button class="phone-pick" type="button" data-pick-phone="${escapeHtml(i.phone)}" title="Usar no disparo direto">${escapeHtml(i.phone)}</button>
          ${i.name ? `<span class="td-sub-name">${escapeHtml(i.name)}${i.occasion ? ' · ' + escapeHtml(i.occasion) : ''}</span>` : ''}
        </td>
        <td><span class="badge-pill ${i.ok ? 'ok' : 'err'}">${i.ok ? 'OK' : 'Falha'}</span></td>
        <td class="td-msg">${escapeHtml(i.message)}</td>
      </tr>`).join('');

    logsBody.querySelectorAll('[data-pick-phone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('phone').value = btn.dataset.pickPhone;
        $('phone').dispatchEvent(new Event('input'));
        switchTab('disparo');
        $('message').focus();
        showToast('Número carregado no disparo direto.');
      });
    });
  }

  document.querySelectorAll('[data-log-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      logFilter = btn.dataset.logFilter;
      document.querySelectorAll('[data-log-filter]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      renderLogs();
    });
  });
  $('logSearch').addEventListener('input', renderLogs);

  async function loadLogs() {
    if (!getKey()) return;
    try {
      const r = await fetch('/v1/logs', { headers: tokenHeaders() });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) return;
      allLogs = data.items || [];
      renderLogs();
    } catch {}
  }

  function renderCampaign(s) {
    if (!s) return;
    lastCampaign = s;
    const pct = s.total ? Math.round((s.index / s.total) * 100) : 0;
    prog.style.width = pct + '%';
    progPct.textContent = pct + '%';

    const btnPause = $('btnPause');
    const btnResume = $('btnResume');
    if (btnPause) btnPause.style.display = s.running ? '' : 'none';
    if (btnResume) btnResume.style.display = (s.paused || s.scheduled) ? '' : 'none';

    const rotLiveEl = $('campRotationLiveBadge');
    if (rotLiveEl) {
      const rl = s.running ? s.rotationLive : null;
      if (rl && rl.mode && rl.mode !== 'single' && rl.activeLabel) {
        const modeTag = rl.mode === 'batch'
          ? `Bloco (${rl.sentInBlock || 0}/${rl.blockTarget || rl.batchSize})`
          : 'Rodízio 1 em 1';
        const nextTxt = rl.nextLabel ? ` → próximo: <strong>${escapeHtml(rl.nextLabel)}</strong>` : '';
        rotLiveEl.innerHTML = `<span class="rot-live-dot" aria-hidden="true"></span><span>${modeTag} · <strong>${escapeHtml(rl.activeLabel)}</strong>${nextTxt} (${rl.poolCount || 1} chip${(rl.poolCount || 1) === 1 ? '' : 's'})</span>`;
        rotLiveEl.style.display = 'flex';
      } else {
        rotLiveEl.style.display = 'none';
      }
    }

    if (s.running) {
      tabFilaDot.classList.add('show');
      const ivText = s.intervalMaxSec && s.intervalMaxSec > s.intervalSec
        ? `${fmtInterval(s.intervalSec)}–${fmtInterval(s.intervalMaxSec)}`
        : fmtInterval(s.intervalSec);
      const aiTxt = s.aiEnabled ? ' · IA' : '';
      const vTxt = s.voiceEnabled ? ' · VOZ PTT' : '';
      const rl = s.rotationLive;
      const rotTxt = rl && rl.mode && rl.mode !== 'single' && rl.activeLabel
        ? (rl.mode === 'batch'
          ? ` · ${rl.activeLabel} (${rl.sentInBlock || 0}/${rl.blockTarget || rl.batchSize})`
          : ` · ${rl.activeLabel}`)
        : '';
      setMetric('mQueue', `${s.index}/${s.total} (${ivText})`, 'warn');
      setStatus(
        campStatus,
        `Em andamento: ${s.index}/${s.total} (OK ${s.sent}, Falha ${s.failed}) — ritmo ${ivText}${aiTxt}${vTxt}${rotTxt}` +
          (s.currentPhone ? ` — enviando: ${s.currentPhone}` : s.lastPhone ? ` — último: ${s.lastPhone}` : '') +
          (s.lastError ? ` — erro: ${s.lastError}` : ''),
        'warn'
      );
    } else if (s.scheduled) {
      tabFilaDot.classList.add('show');
      setMetric('mQueue', `Agendada (${s.total})`, 'warn');
      setStatus(campStatus, `Fila agendada para ${fmtTime(s.scheduledStartAt)} (${s.total} contatos). Clique em "Retomar" para iniciar agora.`, 'warn');
    } else if (s.paused) {
      tabFilaDot.classList.add('show');
      setMetric('mQueue', `Pausada ${s.index}/${s.total}`, 'warn');
      setStatus(campStatus, `Fila pausada em ${s.index}/${s.total} (OK ${s.sent}, Falha ${s.failed}). Clique em "Retomar" para continuar do ponto exato.`, 'warn');
    } else if (s.total > 0 && s.index >= s.total) {
      tabFilaDot.classList.remove('show');
      setMetric('mQueue', `Concluída ${s.sent}/${s.total}`, 'ok');
      setStatus(campStatus, `Fila concluída: ${s.sent} enviados, ${s.failed} falhas de ${s.total}.`, 'ok');
    } else if (s.total > 0 && s.index > 0) {
      tabFilaDot.classList.remove('show');
      setMetric('mQueue', `Parada ${s.index}/${s.total}`, 'warn');
      setStatus(campStatus, `Fila interrompida em ${s.index}/${s.total}.`, 'warn');
    } else {
      tabFilaDot.classList.remove('show');
      setMetric('mQueue', 'Parada (60s)', '');
      setStatus(campStatus, 'Fila parada.', '');
    }
    renderChecker();
  }

  function startCampaignPoll() {
    if (pollTimer) return;
    pollTimer = setInterval(async () => {
      const d = await refreshCampaign();
      if (d) {
        const processed = Number(d.sent || 0) + Number(d.failed || 0);
        if (processed !== lastCampProcessed) {
          lastCampProcessed = processed;
          await loadLogs();
        }
        if (!d.running) {
          clearInterval(pollTimer);
          pollTimer = null;
          await loadLogs();
        }
      }
    }, 2000);
  }

  async function refreshCampaign() {
    if (!getKey()) return null;
    try {
      const r = await fetch('/v1/campaign', { headers: tokenHeaders() });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) return null;
      renderCampaign(data);
      if (data.running) startCampaignPoll();
      return data;
    } catch {
      return null;
    }
  }

  async function refreshAll() {
    await Promise.allSettled([
      refreshHealth(),
      refreshWa(),
      loadMediaLibrary(),
      loadAiConfig(),
      loadTemplates(),
      loadTrackingConfig(),
      refreshCampaign(),
      loadLogs(),
    ]);
  }

  $('btnSend').addEventListener('click', async () => {
    const phone = $('phone').value.trim();
    const message = $('message').value.trim();
    if (!getKey()) {
      setStatus(statusEl, 'Informe a API Key primeiro.', 'err');
      keyGate.classList.add('open');
      quickToken.focus();
      return;
    }
    if (!phone || (!message && !directMediaId)) {
      setStatus(statusEl, 'Preencha o número e uma mensagem ou mídia anexada.', 'err');
      return;
    }
    const btn = $('btnSend');
    btn.disabled = true;
    setStatus(statusEl, 'Enviando...', '');
    liveDirectPending = {
      phone: normalizePhoneClient(phone) || phone,
      at: new Date().toISOString(),
      message: message || '[Mídia anexada]',
    };
    renderChecker();
    try {
      const channelId = $('directChannelSelect')?.value || '';
      const voiceOpts = window.DispatchVoice?.getDirectVoiceOptions?.();
      if (voiceOpts?.enabled) {
        setStatus(statusEl, 'Gravando áudio PTT humanizado e enviando...', 'warn');
      } else {
        setStatus(statusEl, 'Simulando digitando... e enviando...', 'warn');
      }
      const r = await fetch('/v1/messages', {
        method: 'POST',
        headers: tokenHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify({
          phone,
          message,
          mediaId: directMediaId || undefined,
          voice: voiceOpts?.enabled ? voiceOpts : undefined,
          humanPresence: true,
          splitBubbles: Boolean($('directSplitBubbles')?.checked),
          channelId,
        }),
      });
      const data = await r.json().catch(() => ({}));
      liveDirectPending = null;
      if (r.ok && data.ok) {
        const vNote = data.voice ? ` (PTT ${data.voice.voiceName} · ${data.voice.seconds}s)` : '';
        setStatus(statusEl, 'Entregue para ' + data.phone + vNote, 'ok');
        showToast('Mensagem entregue para ' + data.phone + vNote, 'ok');
        await loadLogs();
      } else {
        setStatus(statusEl, data.error || ('Erro HTTP ' + r.status), 'err');
        showToast(data.error || 'Falha no envio.', 'err');
        await loadLogs();
      }
    } catch {
      liveDirectPending = null;
      renderChecker();
      setStatus(statusEl, 'Sem resposta do servidor.', 'err');
      await refreshHealth();
    } finally {
      btn.disabled = false;
    }
  });

  $('btnStart').addEventListener('click', async () => {
    if (!getKey()) {
      setStatus(campStatus, 'Informe a API Key primeiro.', 'err');
      keyGate.classList.add('open');
      quickToken.focus();
      return;
    }
    const phones = $('phones').value.trim();
    const message = getDefaultMessage();
    const occasionTemplates = collectOccasionTemplates();
    const cooldownHours = getCooldownHours();
    let interval = Number($('interval').value || 60);
    const unit = $('unit').value;
    if (unit === 'seconds' && interval < 60) interval = 60;
    const rawMax = $('intervalMax')?.value?.trim();
    let intervalMax = rawMax ? Number(rawMax) : undefined;
    if (intervalMax !== undefined && (!Number.isFinite(intervalMax) || intervalMax <= interval)) {
      intervalMax = undefined;
    }
    const schedRaw = $('campScheduleAt')?.value || '';
    const scheduledStartAt = schedRaw ? new Date(schedRaw).toISOString() : '';

    const usePreviewItems = previewState.items.length > 0 && !previewState.truncated && !previewState.stale;
    const activePreviewItems = usePreviewItems ? previewState.items.filter((i) => !i.skippedRecent) : [];
    if (usePreviewItems && !activePreviewItems.length) {
      setStatus(campStatus, 'Todos os clientes da prévia estão pulados. Clique em "Incluir" em ao menos 1 ou desative a trava.', 'err');
      return;
    }
    if (!usePreviewItems && (!phones || (!message && !campMediaId && !Object.keys(occasionTemplates).length))) {
      setStatus(campStatus, 'Informe a lista de clientes e a mensagem (ou anexe uma mídia).', 'err');
      return;
    }

    const rotCfg = window.DispatchWorkspace?.getCampaignRotationConfig?.() || {
      channelId: $('campChannelSelect')?.value || '',
      rotation: undefined,
    };
    const channelId = rotCfg.channelId || '';
    const rotation = rotCfg.rotation;
    const preCheckWa = $('campPreCheckWa') ? $('campPreCheckWa').checked : true;
    const campVoice = window.DispatchVoice?.getCampVoiceOptions?.();
    const payload = usePreviewItems
      ? { recipients: activePreviewItems, message, mediaId: campMediaId || undefined, scheduledStartAt: scheduledStartAt || undefined, occasionTemplates, interval, intervalMax, unit, ai: getAiOptions(), voice: campVoice?.enabled ? campVoice : undefined, channelId, rotation, preCheckWa }
      : { phones, message, mediaId: campMediaId || undefined, scheduledStartAt: scheduledStartAt || undefined, occasionTemplates, cooldownHours, interval, intervalMax, unit, ai: getAiOptions(), voice: campVoice?.enabled ? campVoice : undefined, channelId, rotation, preCheckWa };

    try {
      const r = await fetch('/v1/campaign/start', {
        method: 'POST',
        headers: tokenHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setStatus(campStatus, data.error || 'Não foi possível iniciar a fila.', 'err');
        return;
      }
      lastCampProcessed = -1;
      if ($('campScheduleAt')) $('campScheduleAt').value = '';
      if ($('btnClearSchedule')) $('btnClearSchedule').style.display = 'none';
      renderCampaign(data);
      const skipNote = data.skippedRecentTotal ? ` (${data.skippedRecentTotal} já enviado(s) pulado(s))` : '';
      showToast(
        data.scheduled
          ? `Fila agendada para ${fmtTime(data.scheduledStartAt)}.`
          : usePreviewItems
            ? `Fila iniciada com ${activePreviewItems.length} mensagens personalizadas.`
            : `Fila iniciada${skipNote}.`,
        'ok'
      );
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      if (data.running) startCampaignPoll();
    } catch {
      setStatus(campStatus, 'Erro de conexão ao iniciar fila.', 'err');
    }
  });

  $('btnPause')?.addEventListener('click', async () => {
    try {
      const r = await fetch('/v1/campaign/pause', { method: 'POST', headers: tokenHeaders(), credentials: 'same-origin' });
      const data = await r.json().catch(() => ({}));
      renderCampaign(data);
      showToast('Fila pausada. Você pode retomar do ponto exato.', 'ok');
    } catch {
      setStatus(campStatus, 'Erro ao pausar fila.', 'err');
    }
  });

  $('btnResume')?.addEventListener('click', async () => {
    try {
      const r = await fetch('/v1/campaign/resume', { method: 'POST', headers: tokenHeaders(), credentials: 'same-origin' });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setStatus(campStatus, data.error || 'Não foi possível retomar.', 'err');
        return;
      }
      renderCampaign(data);
      showToast('Fila retomada!', 'ok');
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      startCampaignPoll();
    } catch {
      setStatus(campStatus, 'Erro ao retomar fila.', 'err');
    }
  });

  $('btnStop').addEventListener('click', async () => {
    try {
      const r = await fetch('/v1/campaign/stop', { method: 'POST', headers: tokenHeaders(), credentials: 'same-origin' });
      const data = await r.json().catch(() => ({}));
      renderCampaign(data);
      showToast('Fila interrompida.');
      await loadLogs();
    } catch {
      setStatus(campStatus, 'Erro ao parar fila.', 'err');
    }
  });

  $('btnLogout').addEventListener('click', async () => {
    const btn = $('btnLogout');
    if (!logoutConfirmArmed) {
      logoutConfirmArmed = true;
      btn.textContent = 'Confirmar desconexão?';
      clearTimeout(logoutConfirmTimer);
      logoutConfirmTimer = setTimeout(() => {
        logoutConfirmArmed = false;
        btn.textContent = 'Desconectar sessão';
      }, 4000);
      return;
    }
    logoutConfirmArmed = false;
    clearTimeout(logoutConfirmTimer);
    btn.textContent = 'Desconectar sessão';
    try {
      await fetch('/v1/whatsapp/logout', {
        method: 'POST',
        headers: tokenHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify({ channelId: selectedWaChannelId || undefined }),
      });
      showToast('Sessão WhatsApp desconectada.');
      await refreshWa();
      await refreshHealth();
    } catch {
      setStatus(waLine, 'Falha ao desconectar sessão.', 'err');
    }
  });

  $('btnWa').addEventListener('click', refreshWa);
  $('btnWaPairCode')?.addEventListener('click', async () => {
    const phoneInput = $('waPairPhone');
    const outEl = $('waPairCodeOut');
    const btn = $('btnWaPairCode');
    const raw = String(phoneInput?.value || '').replace(/\D/g, '');
    if (raw.length < 10) {
      if (outEl) { outEl.style.display = 'block'; setStatus(outEl, 'Informe DDI + DDD + número (ex.: 5511999999999).', 'err'); }
      return;
    }
    const chId = selectedWaChannelId || 'default';
    if (btn) btn.disabled = true;
    if (outEl) { outEl.style.display = 'block'; setStatus(outEl, 'Solicitando código de pareamento ao WhatsApp...', 'warn'); }
    try {
      const r = await fetch(`/v1/whatsapp/channels/${encodeURIComponent(chId)}/pairing-code`, {
        method: 'POST',
        headers: tokenHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify({ phone: raw }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.code) {
        if (outEl) setStatus(outEl, data.error || 'Não foi possível gerar o código agora.', 'err');
        return;
      }
      const code = String(data.code).trim();
      if (outEl) {
        outEl.className = 'inline-status ok';
        outEl.innerHTML = `Código gerado: <strong class="mono" style="font-size:1.05rem;letter-spacing:0.12em;cursor:pointer" id="waPairCodeCopy" title="Clique para copiar">${escapeHtml(code)}</strong> · digite no WhatsApp em até 60s`;
        $('waPairCodeCopy')?.addEventListener('click', () => {
          navigator.clipboard?.writeText(code).then(() => showToast('Código copiado!', 'ok')).catch(() => {});
        });
      }
      showToast(`Código ${code} gerado! Digite no WhatsApp do celular.`, 'ok');
    } catch {
      if (outEl) setStatus(outEl, 'Falha de conexão ao solicitar código.', 'err');
    } finally {
      if (btn) btn.disabled = false;
    }
  });
  $('btnRefresh').addEventListener('click', refreshCampaign);
  $('btnLogs').addEventListener('click', loadLogs);

  let clearLogsArmed = false;
  let clearLogsTimer = null;
  let chkClearArmed = false;
  let chkClearTimer = null;

  function resetClearConfirmUI() {
    clearLogsArmed = false;
    chkClearArmed = false;
    clearTimeout(clearLogsTimer);
    clearTimeout(chkClearTimer);
    const b1 = $('btnClearLogs');
    if (b1) {
      b1.textContent = 'Limpar histórico';
      b1.classList.remove('is-armed');
    }
    const b2 = $('btnChkClear');
    if (b2) b2.textContent = 'Limpar';
  }

  async function executeClearLogs() {
    if (!getKey()) {
      keyGate.classList.add('open');
      quickToken.focus();
      showToast('Informe a API Key para limpar o histórico.', 'err');
      return;
    }
    resetClearConfirmUI();
    const b1 = $('btnClearLogs');
    if (b1) b1.disabled = true;
    try {
      let r = await fetch('/v1/logs', { method: 'DELETE', headers: tokenHeaders(), credentials: 'same-origin', cache: 'no-store' });
      if (r.status === 405 || r.status === 404) {
        r = await fetch('/v1/logs/clear', { method: 'POST', headers: tokenHeaders(), credentials: 'same-origin', cache: 'no-store' });
      }
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        allLogs = [];
        renderLogs();
        showToast('Histórico limpo.', 'ok');
      } else {
        showToast(data.error || 'Falha ao limpar histórico.', 'err');
        if (b1) b1.disabled = allLogs.length === 0;
      }
    } catch {
      showToast('Erro de rede ao limpar histórico.', 'err');
      if (b1) b1.disabled = allLogs.length === 0;
    }
  }

  $('btnClearLogs')?.addEventListener('click', async () => {
    const btn = $('btnClearLogs');
    if (!allLogs.length) return;
    if (!clearLogsArmed) {
      clearLogsArmed = true;
      btn.textContent = 'Confirmar limpeza?';
      btn.classList.add('is-armed');
      clearTimeout(clearLogsTimer);
      clearLogsTimer = setTimeout(resetClearConfirmUI, 4000);
      return;
    }
    await executeClearLogs();
  });

  $('btnChkClear')?.addEventListener('click', async () => {
    const btn = $('btnChkClear');
    if (!allLogs.length) return;
    if (!chkClearArmed) {
      chkClearArmed = true;
      btn.textContent = 'Confirmar?';
      clearTimeout(chkClearTimer);
      chkClearTimer = setTimeout(resetClearConfirmUI, 4000);
      return;
    }
    await executeClearLogs();
  });

  const origin = location.origin;
  $('apiUrlSend').textContent = `POST ${origin}/v1/messages`;
  $('apiUrlCamp').textContent = `POST ${origin}/v1/campaign/start`;
  if ($('apiUrlPreview')) $('apiUrlPreview').textContent = `POST ${origin}/v1/campaign/preview`;
  $('apiUrlHealth').textContent = `GET ${origin}/health`;
  document.querySelectorAll('[data-copy-target]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const text = $(btn.dataset.copyTarget)?.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        showToast('Endpoint copiado.', 'ok');
      } catch {
        showToast('Copie manualmente da caixa.');
      }
    });
  });

  renderAiProviderModels(aiState.provider, true);
  renderAiStatusUI();
  updateQueuePreview();

  // ===== Live WebAudio Microphone Voice Capture Monitor (VU + 28-bar spectrum) =====
  function createMicMonitor(containerEl, stream) {
    if (!containerEl || !stream) {
      return { stop: () => ({ hadSpeech: true, peakRms: 0, peakDb: -60, speechMs: 0, deviceLabel: '' }) };
    }
    const BAR_COUNT = 28;
    const track = stream.getAudioTracks?.()[0];
    const deviceLabel = (track?.label || 'Microfone padrão do sistema').trim();

    containerEl.className = 'mic-live-box is-silent';
    containerEl.style.display = '';
    containerEl.innerHTML = `
      <div class="mic-live-head">
        <span class="mic-live-state"><span class="mic-live-dot"></span><span data-mic-txt>OUVINDO MICROFONE...</span></span>
        <span class="mic-live-db" data-mic-db>-- dB</span>
      </div>
      <div class="mic-live-bars" data-mic-bars>${Array.from({ length: BAR_COUNT }, () => '<i></i>').join('')}</div>
      <div class="mic-live-vu-track"><div class="mic-live-vu-fill" data-mic-vu></div></div>
      <div class="mic-live-foot">
        <span class="mic-live-device">Mic: ${escapeHtml(deviceLabel)}</span>
        <span data-mic-hint>Fale normalmente perto do mic</span>
      </div>
    `;

    const txtEl = containerEl.querySelector('[data-mic-txt]');
    const dbEl = containerEl.querySelector('[data-mic-db]');
    const vuEl = containerEl.querySelector('[data-mic-vu]');
    const hintEl = containerEl.querySelector('[data-mic-hint]');
    const bars = Array.from(containerEl.querySelectorAll('[data-mic-bars] i'));

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    let ctx = null;
    let analyser = null;
    let source = null;
    let rafId = 0;
    let stopped = false;

    const startedAt = Date.now();
    let lastSpeechAt = 0;
    let lastFrameAt = startedAt;
    let peakRmsEver = 0;
    let speechMs = 0;
    let smoothLevel = 0;

    try {
      if (AudioCtx) {
        ctx = new AudioCtx();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        source = ctx.createMediaStreamSource(stream);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
      }
    } catch {
      ctx = null;
      analyser = null;
    }

    const timeData = analyser ? new Uint8Array(analyser.fftSize) : null;
    const freqData = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;

    function tick() {
      if (stopped || !analyser) return;
      const now = Date.now();
      const dt = Math.min(120, Math.max(0, now - lastFrameAt));
      lastFrameAt = now;

      analyser.getByteTimeDomainData(timeData);
      analyser.getByteFrequencyData(freqData);

      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < timeData.length; i++) {
        const v = (timeData[i] - 128) / 128;
        const av = Math.abs(v);
        if (av > peak) peak = av;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / timeData.length);
      if (rms > peakRmsEver) peakRmsEver = rms;

      const isSpeaking = rms >= 0.015 || peak >= 0.06;
      const isClipping = peak >= 0.94;
      if (isSpeaking) {
        lastSpeechAt = now;
        speechMs += dt;
      }

      const db = rms > 0.0001 ? Math.max(-60, Math.round(20 * Math.log10(rms))) : -60;
      const targetPct = Math.min(100, Math.max(0, Math.round(Math.pow(Math.min(1, rms * 4.2), 0.72) * 100)));
      smoothLevel = smoothLevel * 0.55 + targetPct * 0.45;

      if (vuEl) vuEl.style.width = `${Math.round(smoothLevel)}%`;
      if (dbEl) dbEl.textContent = rms > 0.0004 ? `${db} dB · ${Math.round(smoothLevel)}%` : 'sem sinal';

      // Vocal band bins (skip DC/sub-bass, span ~150Hz..5kHz across 28 bars)
      const usableBins = Math.min(freqData.length - 2, 42);
      for (let b = 0; b < BAR_COUNT; b++) {
        const binIdx = 1 + Math.floor((b / BAR_COUNT) * usableBins);
        const fVal = (freqData[binIdx] || 0) / 255;
        const combined = Math.min(1, fVal * 0.78 + Math.min(1, rms * 3.8) * 0.42);
        const hPct = Math.max(10, Math.round(combined * 100));
        const bar = bars[b];
        if (!bar) continue;
        bar.style.height = `${hPct}%`;
        if (combined > 0.85) bar.style.background = '#ff4757';
        else if (combined > 0.58) bar.style.background = '#f5c814';
        else if (combined > 0.14) bar.style.background = '#00c247';
        else bar.style.background = 'rgba(255,255,255,0.16)';
      }

      const silenceMs = lastSpeechAt ? (now - lastSpeechAt) : (now - startedAt);
      if (isClipping) {
        containerEl.className = 'mic-live-box is-clip';
        if (txtEl) txtEl.textContent = 'VOZ MUITO ALTA · ESTOURANDO';
        if (hintEl) hintEl.textContent = 'Afaste um pouco o microfone';
      } else if (isSpeaking || (lastSpeechAt && silenceMs < 550)) {
        containerEl.className = 'mic-live-box is-hot';
        if (txtEl) txtEl.textContent = 'CAPTANDO VOZ · SINAL OK';
        if (hintEl) hintEl.textContent = 'Áudio entrando limpo';
      } else if (silenceMs >= 3500 && speechMs < 250) {
        containerEl.className = 'mic-live-box is-dead';
        if (txtEl) txtEl.textContent = 'SEM SINAL — CHEQUE O MICROFONE';
        if (hintEl) hintEl.textContent = 'Troque o mic ou desmute no Windows';
      } else if (silenceMs >= 1100) {
        containerEl.className = 'mic-live-box is-silent';
        if (txtEl) txtEl.textContent = 'SILÊNCIO — FALE NO MICROFONE';
        if (hintEl) hintEl.textContent = 'Aguardando sua voz...';
      }

      rafId = requestAnimationFrame(tick);
    }

    if (analyser) {
      rafId = requestAnimationFrame(tick);
    } else if (txtEl) {
      txtEl.textContent = 'GRAVANDO (MEDIDOR INDISPONÍVEL)';
    }

    return {
      stop() {
        stopped = true;
        if (rafId) cancelAnimationFrame(rafId);
        try { source?.disconnect(); } catch {}
        try { analyser?.disconnect(); } catch {}
        try { ctx?.close(); } catch {}
        containerEl.style.display = 'none';
        containerEl.innerHTML = '';
        const peakDb = peakRmsEver > 0.0001 ? Math.max(-60, Math.round(20 * Math.log10(peakRmsEver))) : -60;
        return {
          hadSpeech: peakRmsEver >= 0.012 || speechMs >= 200,
          peakRms: peakRmsEver,
          peakDb,
          speechMs,
          deviceLabel,
        };
      },
    };
  }

  // ===== Focus Fullscreen Copy Editor + Live WhatsApp Preview & Fullscreen List Modal (v3.9) =====
  let focusLeadsCache = [];
  let focusLeadIdx = 0;
  let focusSpinNonce = 0;

  const SLUG_HUMAN_MAP_C = {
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
  const HUMANIZABLE_KEYS_C = new Set([
    'ocasiao', 'motivo', 'assunto', 'etapa', 'onde_parou', 'estagio', 'stage',
    'status', 'status_pagamento', 'payment_status', 'metodo_pagamento', 'payment_method',
    'evento', 'tipo', 'obs', 'observacao', 'detalhes',
  ]);
  const NEVER_HUMANIZE_C = new Set([
    'link', 'url', 'checkout', 'checkout_url', 'link_checkout', 'link_pagamento', 'payment_url', 'pix_link',
    'email', 'e_mail', 'correo', 'mail', 'documento', 'cpf', 'rfc', 'curp', 'dni', 'referencia', 'pedido',
    'order_ref', 'order_id', 'pix', 'pix_code', 'clabe', 'codigo', 'phone', 'telefone', 'numero',
  ]);

  function isPlaceholderClient(val) {
    const s = String(val ?? '').trim();
    if (!s) return true;
    return /^(-|--|—|n\/a|na|null|undefined|none|nil|vazio|sem_dados|\?)$/i.test(s);
  }

  function humanizeVarClient(key, rawVal) {
    const s = String(rawVal ?? '').trim();
    if (isPlaceholderClient(s)) return '';
    const nk = normKeyClient(key);
    if (NEVER_HUMANIZE_C.has(nk)) return s;
    if (/^https?:\/\//i.test(s) || s.includes('@')) return s;
    const low = s.toLowerCase();
    if (SLUG_HUMAN_MAP_C[low]) return SLUG_HUMAN_MAP_C[low];
    const normVal = normKeyClient(s);
    if (HUMANIZABLE_KEYS_C.has(nk) && SLUG_HUMAN_MAP_C[normVal]) return SLUG_HUMAN_MAP_C[normVal];
    if ((HUMANIZABLE_KEYS_C.has(nk) || /^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(s)) && s.includes('_') && !/\s/.test(s)) {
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

  function cleanRenderedClient(text) {
    return String(text || '')
      .split('\n')
      .map((line) =>
        line
          .replace(/\(\s*[-—]?\s*\)/g, '')
          .replace(/\[\s*[-—]?\s*\]/g, '')
          .replace(/(?:\s+(?:no valor de|na etapa(?: de)?|em nome de|referente a|sobre))+\s*([,.;!?]|$)/gi, '$1')
          .replace(/[ \t]{2,}/g, ' ')
          .replace(/\s+([,.;!?])/g, '$1')
          .replace(/,\s*,+/g, ',')
          .replace(/,\s*([.!?])/g, '$1')
          .replace(/(?<!\.)\.{2}(?!\.)/g, '.')
          .replace(/([(\[])\s+/g, '$1')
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

  function splitBubblesClient(rawText, splitEnabled = false) {
    const raw = String(rawText || '').trim();
    if (!raw) return [];
    if (/(?:^|\n)\s*---+\s*(?:\n|$)/.test(raw)) {
      const parts = raw.split(/(?:^|\n)\s*---+\s*(?:\n|$)/).map((p) => p.trim()).filter(Boolean);
      return parts.length <= 3 ? parts : [...parts.slice(0, 2), parts.slice(2).join('\n\n')];
    }
    if (!splitEnabled) return [raw];
    const blocks = raw.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    if (blocks.length <= 1) return [raw];
    if (blocks.length <= 3) return blocks;
    return [blocks[0], blocks.slice(1, -1).join('\n\n'), blocks[blocks.length - 1]];
  }

  function parseClientLeadsForPreview(rawText) {
    const lines = String(rawText || '').replace(/[\uFEFF\u200B-\u200F\u202A-\u202E\u2060]/g, '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    if (!lines.length) return [];
    const info = analyzeRecipientInput(rawText);
    const leads = [];
    let headers = [];
    let startIdx = 0;
    let d0 = null;
    if (info.hasHeader) {
      d0 = detectDelimClient(lines[0]);
      headers = splitCsvClient(lines[0], d0).map((c, idx) => normKeyClient(c) || `col_${idx + 1}`);
      startIdx = 1;
    }
    const maxLeads = Math.min(lines.length, startIdx + 50);
    for (let i = startIdx; i < maxLeads; i++) {
      const line = lines[i];
      const d = info.hasHeader ? (detectDelimClient(line) || d0) : detectDelimClient(line);
      if (!d) {
        leads.push({ phone: line, name: '', occasion: '', obs: '', vars: {} });
        continue;
      }
      const cells = splitCsvClient(line, d);
      if (info.hasHeader) {
        const phoneIdx = Math.max(0, headers.findIndex((h) => PHONE_HEADERS_C.has(h)));
        const vars = {};
        let name = '';
        let occasion = '';
        let occPrio = 0;
        let obs = '';
        headers.forEach((h, c) => {
          const val = String(cells[c] || '').trim();
          if (!val) return;
          vars[h] = val;
          if (c !== phoneIdx) {
            if (!name && ['nome', 'name', 'cliente', 'nome_completo', 'full_name', 'nombre', 'primeiro_nome'].includes(h)) name = val;
            const p = OCC_PRIMARY_C.has(h) ? 3 : OCC_STAGE_C.has(h) ? 2 : OCC_FALLBACK_C.has(h) ? 1 : 0;
            if (p > occPrio) {
              const mapped = canonicalOccClient(val) || val;
              if (mapped) { occasion = mapped; occPrio = p; }
            }
            if (!obs && ['obs', 'observacao', 'observacoes', 'detalhes', 'nota', 'notas'].includes(h)) obs = val;
            if (['valor', 'monto', 'amount', 'valor_simulado'].includes(h)) vars.valor_simulado = val;
            if (['cpf', 'rfc', 'curp', 'dni', 'cedula', 'doc', 'documento'].includes(h)) vars.documento = val;
            if (['e_mail', 'correo', 'mail', 'email'].includes(h)) vars.email = val;
            if (['etapa', 'estagio', 'stage', 'onde_parou', 'status'].includes(h)) { vars.etapa = val; vars.onde_parou = val; }
            if (['link', 'url', 'checkout', 'checkout_url', 'link_checkout', 'link_pagamento', 'payment_url', 'pix_link', 'pagina', 'carrinho'].includes(h)) {
              vars.link = val;
              vars.checkout = val;
              vars.checkout_url = val;
            }
          }
        });
        if (occasion && !vars.ocasiao) vars.ocasiao = occasion;
        leads.push({ phone: cells[phoneIdx] || '', name, occasion, obs, vars });
      } else {
        let phoneCol = cells.findIndex((c) => looksPhoneClient(c));
        if (phoneCol < 0) phoneCol = 0;
        const phoneVal = String(cells[phoneCol] || '').trim();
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
        const nameVal = nonSpecial[0] || '';
        const rawOccPos = nonSpecial[1] || '';
        const occVal = rawOccPos ? (canonicalOccClient(rawOccPos) || rawOccPos) : '';
        let obsVal = nonSpecial[2] || '';
        const vars = {};
        if (nameVal) vars.nome = nameVal;
        if (rawOccPos) {
          vars.ocasiao = occVal;
          vars.etapa = rawOccPos;
        }
        if (obsVal) vars.obs = obsVal;
        if (moneyVal) {
          vars.valor_simulado = moneyVal;
          if (!obsVal) { obsVal = moneyVal; vars.obs = moneyVal; }
        }
        if (linkVal) {
          vars.link = linkVal;
          vars.checkout = linkVal;
          vars.checkout_url = linkVal;
        }
        leads.push({
          phone: phoneVal,
          name: nameVal,
          occasion: occVal,
          obs: obsVal,
          vars,
        });
      }
    }
    return leads;
  }

  function clientGreetingBR() {
    const h = new Date().getHours();
    if (h >= 5 && h < 12) return 'Bom dia';
    if (h >= 12 && h < 18) return 'Boa tarde';
    return 'Boa noite';
  }

  function renderClientWhatsAppPreview(template, lead) {
    const vars = { ...(lead?.vars || {}) };
    const fullName = String(lead?.name || vars.nome || '').trim();
    const firstName = fullName ? fullName.split(/\s+/)[0] : '';
    const linkVal = String(vars.link || vars.checkout || vars.checkout_url || vars.url || '').trim();
    const lookup = {
      ...vars,
      nome: fullName,
      name: fullName,
      cliente: fullName,
      primeiro_nome: firstName,
      ocasiao: String(lead?.occasion || vars.ocasiao || '').trim(),
      obs: String(lead?.obs || vars.obs || '').trim(),
      link: linkVal,
      checkout: linkVal,
      checkout_url: linkVal,
      url: linkVal,
      saudacao: clientGreetingBR(),
      data: new Date().toLocaleDateString('pt-BR'),
    };
    const audit = [];
    const seenVars = new Set();
    const knownEmpty = new Set(['valor_pedido', 'valor_simulado', 'referencia', 'clabe', 'email', 'oferta', 'pedido', 'metodo_pagamento', 'status_pagamento', 'onde_parou', 'moeda', 'link', 'checkout', 'checkout_url', 'url']);

    let out = String(template || '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_m, expr) => {
      const parts = String(expr).split('|').map((p) => p.trim()).filter(Boolean);
      if (!parts.length) return '';
      const primaryKey = normKeyClient(parts[0]);
      for (let i = 0; i < parts.length; i++) {
        const k = normKeyClient(parts[i]);
        const cleanVal = humanizeVarClient(k, lookup[k]);
        if (cleanVal) {
          if (!seenVars.has(primaryKey)) {
            seenVars.add(primaryKey);
            audit.push({ key: primaryKey, val: cleanVal, missing: false });
          }
          return cleanVal;
        }
      }
      if (parts.length > 1) {
        const last = parts[parts.length - 1];
        const lk = normKeyClient(last);
        if (!(lk in lookup) && !knownEmpty.has(lk)) {
          if (!seenVars.has(primaryKey)) {
            seenVars.add(primaryKey);
            audit.push({ key: primaryKey, val: `${last} (padrão)`, missing: false });
          }
          return last;
        }
      }
      if (!seenVars.has(primaryKey)) {
        seenVars.add(primaryKey);
        audit.push({ key: primaryKey, val: 'vazio neste cliente', missing: true });
      }
      return '';
    });

    let spinIdx = 0;
    let guard = 0;
    while (guard < 30) {
      guard++;
      let changed = false;
      out = out.replace(/\{([^{}]*\|[^{}]*)\}/g, (_m, inner) => {
        changed = true;
        const opts = inner.split('|');
        const pick = opts[(focusSpinNonce + spinIdx++) % opts.length];
        return pick;
      });
      if (!changed) break;
    }

    const cleaned = cleanRenderedClient(out);
    return { text: cleaned, audit };
  }

  function formatWhatsAppHtml(rawText) {
    let html = escapeHtml(String(rawText || ''));
    html = html.replace(/(https?:\/\/(?:(?!&lt;|&gt;|&quot;|&#39;|\s).)+)/gi, (full) => {
      const m = full.match(/^(.*?)([.,;!?)]*)$/);
      const url = m ? m[1] : full;
      const tail = m ? m[2] : '';
      return `<a class="wa-link-hl" href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>${tail}`;
    });
    html = html.replace(/\*([^\n*]+)\*/g, '<strong>$1</strong>');
    html = html.replace(/(^|[\s(])_([^\n_]+)_(?=[\s.,!?;:)]|$)/g, '$1<em>$2</em>');
    html = html.replace(/~([^\n~]+)~/g, '<s>$1</s>');
    return html || '<span style="opacity:.55">Escreva sua copy ao lado para conferir exatamente como chegará no WhatsApp...</span>';
  }

  function renderFocusEditorOccTabs() {
    const bar = $('focusEditorOccBar');
    if (!bar) return;
    const keys = ['default', ...STANDARD_OCCASIONS];
    lastDetectedOccs.forEach((o) => { if (!keys.includes(o.key)) keys.push(o.key); });
    Object.keys(occTemplates).forEach((k) => { if (k && !keys.includes(k)) keys.push(k); });
    bar.innerHTML = keys.map((k) => {
      const hasTpl = Boolean(String(occTemplates[k] || '').trim());
      const label = k === 'default' ? 'Padrão' : k;
      return `<button class="occ-chip ${hasTpl ? 'has-tpl' : ''} is-${escapeHtml(k)}" type="button" role="tab" data-focus-occ="${escapeHtml(k)}" aria-selected="${String(k === activeOccKey)}">
        <span class="occ-dot" aria-hidden="true"></span>
        <span>${escapeHtml(label)}</span>
      </button>`;
    }).join('');
    if ($('focusEditorOccLabel')) {
      $('focusEditorOccLabel').textContent = activeOccKey === 'default' ? 'Padrão' : activeOccKey;
    }
  }

  function renderFocusEditorChips() {
    const target = $('focusEditorChips');
    const src = $('varChipsBar');
    if (!target || !src) return;
    target.innerHTML = src.innerHTML;
  }

  function updateFocusLivePreview() {
    const ta = $('focusEditorTa');
    const txt = String(ta?.value || '');
    const statsEl = $('focusEditorStats');
    const lines = txt.trim() ? txt.trim().split(/\r?\n/).length : 0;
    const hasUrl = /https?:\/\/[^\s<>"')]+/i.test(txt);
    const hasLinkVar = /\{\{\s*(?:link|checkout|checkout_url|url)\b/i.test(txt);
    const spinCount = (txt.match(/\{[^{}]*\|[^{}]*\}/g) || []).length;
    const openB = (txt.match(/\{/g) || []).length;
    const closeB = (txt.match(/\}/g) || []).length;

    if (statsEl) {
      const pills = [
        `<span>${txt.length} chars · ${lines} ${lines === 1 ? 'linha' : 'linhas'}</span>`,
        `<span class="msg-meter-pill ${hasUrl || hasLinkVar ? 'ok' : ''}">${hasUrl ? 'link fixo ' : hasLinkVar ? '{{link}} dinâmico ' : 'sem link'}</span>`,
        spinCount ? `<span class="msg-meter-pill ok">${spinCount} spintax</span>` : '',
        openB !== closeB ? `<span class="msg-meter-pill warn">chave { } sem fechar</span>` : '',
      ].filter(Boolean);
      statsEl.innerHTML = pills.join('');
    }

    const fallbackLead = {
      phone: '5511999999999',
      name: 'Ana Souza (exemplo)',
      occasion: activeOccKey === 'default' ? 'simulou' : activeOccKey,
      obs: 'R$ 297,00',
      vars: {
        nome: 'Ana Souza',
        email: 'ana@exemplo.com',
        documento: '000.000.000-00',
        valor_simulado: 'R$ 297,00',
        valor_pedido: 'R$ 297,00',
        etapa: activeOccKey === 'default' ? 'simulou' : activeOccKey,
        link: normalizeClientUrl($('focusLinkInput')?.value || $('quickLinkInput')?.value || $('copyGenDestUrl')?.value || $('copyGenUrl')?.value || '') || 'https://sua-oferta.com/checkout',
      },
    };
    const activeLead = focusLeadsCache.length
      ? focusLeadsCache[focusLeadIdx % focusLeadsCache.length]
      : fallbackLead;

    if ($('focusLeadCounter')) {
      $('focusLeadCounter').textContent = focusLeadsCache.length
        ? `Cliente ${((focusLeadIdx % focusLeadsCache.length) + 1)}/${focusLeadsCache.length}`
        : 'Cliente exemplo';
    }
    const displayName = activeLead.name || 'Sem nome na lista';
    const focusAv = $('focusWaAvatar');
    if (focusAv) {
      const avInitial = (displayName[0] || 'C').toUpperCase();
      const leadDigits = String(activeLead.phone || '').replace(/\D/g, '');
      if (leadDigits.length >= 10 && leadDigits !== '5511999999999') {
        const avUrl = `/v1/chatbot/avatar/${encodeURIComponent(leadDigits)}`;
        if (focusAv.dataset.avUrl !== avUrl) {
          focusAv.dataset.avUrl = avUrl;
          focusAv.innerHTML = `<span class="wa-av-fallback">${escapeHtml(avInitial)}</span><img class="wa-av-img" src="${escapeHtml(avUrl)}" alt="" loading="lazy" />`;
          const avImg = focusAv.querySelector('.wa-av-img');
          if (avImg && avImg.complete && avImg.naturalWidth > 0) avImg.classList.add('is-loaded');
        }
      } else {
        focusAv.dataset.avUrl = '';
        focusAv.textContent = avInitial;
      }
    }
    if ($('focusWaContactName')) $('focusWaContactName').textContent = displayName;
    if ($('focusWaContactMeta')) $('focusWaContactMeta').textContent = activeLead.phone || '—';
    const isVoiceOn = Boolean($('campVoiceToggle')?.checked);
    const isPresenceOn = $('campHumanPresence') ? $('campHumanPresence').checked : true;
    const isSplitOn = Boolean($('campSplitBubbles')?.checked);
    if ($('focusWaPresenceState')) {
      $('focusWaPresenceState').textContent = isVoiceOn
        ? 'gravando áudio...'
        : isPresenceOn
          ? 'digitando...'
          : 'online';
      $('focusWaPresenceState').style.opacity = isPresenceOn || isVoiceOn ? '1' : '0.55';
    }
    const leadOcc = activeLead.occasion || 'default';
    const effectiveOccForLead = (occRoutingMode === 'multi' && leadOcc && occTemplates[leadOcc]) ? leadOcc : 'default';
    if ($('focusWaOccTag')) {
      $('focusWaOccTag').textContent = occRoutingMode === 'multi'
        ? `modelo: ${effectiveOccForLead === 'default' ? 'padrão' : effectiveOccForLead}`
        : (activeLead.occasion ? `${activeLead.occasion} · usa Padrão` : 'padrão');
    }
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const prev = renderClientWhatsAppPreview(txt, activeLead);
    const chatBg = $('focusWaChatBg');
    const attachedAsset = campMediaId ? mediaLibrary.find((m) => m.id === campMediaId) : null;
    const attachedKind = attachedAsset?.kind || '';
    const attachedUrl = campMediaId ? `/v1/media/${encodeURIComponent(campMediaId)}/file` : '';
    const voiceDelivery = $('campVoiceDelivery')?.value || 'audio_plus_links';
    const voiceLabel = window.DispatchVoice?.getSelectedVoiceLabel?.('camp') || 'Voz Gerada';
    const urlMatches = prev.text.match(/https?:\/\/[^\s<>"')]+/gi) || [];
    const spokenClean = prev.text.replace(/https?:\/\/[^\s<>"')]+/gi, '').trim();
    const estVoiceSec = attachedKind === 'audio' && attachedAsset?.seconds
      ? attachedAsset.seconds
      : Math.max(4, Math.min(48, Math.round((spokenClean.length || 30) / 14)));

    function buildPttBubbleHtml(labelTxt, secs) {
      const bars = Array.from({ length: 32 }, (_, i) => {
        const h = 24 + ((i * 29 + (spokenClean.length % 17)) % 72);
        return `<i style="height:${h}%"></i>`;
      }).join('');
      return `
        <div class="focus-wa-bubble">
          <div class="focus-wa-ptt-row">
            <span class="focus-wa-ptt-play">Ouvir</span>
            <div class="focus-wa-ptt-bars">${bars}</div>
          </div>
          <div class="focus-wa-ptt-sub">
            <span>0:${String(secs).padStart(2, '0')} · ${escapeHtml(labelTxt)}</span>
            <span>${timeStr} <span class="focus-wa-checks"></span></span>
          </div>
        </div>
      `;
    }

    function buildVisualHeaderHtml() {
      if (!attachedAsset || attachedKind === 'audio') return '';
      if (attachedKind === 'image') {
        return `<img class="focus-wa-media-img" src="${attachedUrl}" alt="${escapeHtml(attachedAsset.filename)}" />`;
      }
      if (attachedKind === 'video') {
        return `<video class="focus-wa-media-video" src="${attachedUrl}" muted playsinline controls preload="metadata"></video>`;
      }
      return `<div class="focus-wa-media-doc">[PDF] <strong>${escapeHtml(attachedAsset.filename)}</strong></div>`;
    }

    if (chatBg) {
      const renderedBubblesHtml = [];
      const visualHtml = buildVisualHeaderHtml();

      if (attachedKind === 'audio') {
        // Direct Blindada Audio PTT + optional text/link below
        renderedBubblesHtml.push(buildPttBubbleHtml(attachedAsset?.voiceLabel || 'Minha Voz Blindada AES-256', estVoiceSec));
        if (prev.text.trim()) {
          renderedBubblesHtml.push(`
            <div class="focus-wa-bubble">
              <div class="focus-wa-bubble-text">${formatWhatsAppHtml(prev.text)}</div>
              <div class="focus-wa-bubble-meta"><span>${timeStr}</span> <span class="focus-wa-checks"></span></div>
            </div>
          `);
        }
      } else if (visualHtml && isVoiceOn) {
        // COMBO FUNNEL: Visual (with link/full caption) -> Voice Note PTT
        const capTxt = voiceDelivery === 'audio_only'
          ? ''
          : voiceDelivery === 'audio_plus_text'
            ? prev.text
            : urlMatches.join('\n');
        renderedBubblesHtml.push(`
          <div class="focus-wa-bubble">
            ${visualHtml}
            ${capTxt ? `<div class="focus-wa-bubble-text">${formatWhatsAppHtml(capTxt)}</div>` : ''}
            <div class="focus-wa-bubble-meta"><span>${timeStr}</span> <span class="focus-wa-checks"></span></div>
          </div>
        `);
        renderedBubblesHtml.push(buildPttBubbleHtml(voiceLabel, estVoiceSec));
      } else if (isVoiceOn) {
        // Pure Generated Encrypted Voice Note PTT (+ optional link or full text bubble below)
        renderedBubblesHtml.push(buildPttBubbleHtml(voiceLabel, estVoiceSec));
        const afterTxt = voiceDelivery === 'audio_plus_text'
          ? prev.text
          : voiceDelivery === 'audio_plus_links'
            ? urlMatches.join('\n')
            : '';
        if (afterTxt.trim()) {
          renderedBubblesHtml.push(`
            <div class="focus-wa-bubble">
              <div class="focus-wa-bubble-text">${formatWhatsAppHtml(afterTxt)}</div>
              <div class="focus-wa-bubble-meta"><span>${timeStr}</span> <span class="focus-wa-checks"></span></div>
            </div>
          `);
        }
      } else if (visualHtml) {
        // Visual (Image / Video / PDF) + Caption
        renderedBubblesHtml.push(`
          <div class="focus-wa-bubble">
            ${visualHtml}
            ${prev.text.trim() ? `<div class="focus-wa-bubble-text">${formatWhatsAppHtml(prev.text)}</div>` : ''}
            <div class="focus-wa-bubble-meta"><span>${timeStr}</span> <span class="focus-wa-checks"></span></div>
          </div>
        `);
      } else {
        // Text / Multi-Bubble X1
        const bubbles = splitBubblesClient(prev.text, isSplitOn);
        if (bubbles.length > 1) {
          bubbles.forEach((bText) => {
            renderedBubblesHtml.push(`
              <div class="focus-wa-bubble">
                <div class="focus-wa-bubble-text">${formatWhatsAppHtml(bText)}</div>
                <div class="focus-wa-bubble-meta"><span>${timeStr}</span> <span class="focus-wa-checks"></span></div>
              </div>
            `);
          });
        } else {
          renderedBubblesHtml.push(`
            <div class="focus-wa-bubble">
              <div id="focusWaBubbleText" class="focus-wa-bubble-text">${formatWhatsAppHtml(prev.text)}</div>
              <div class="focus-wa-bubble-meta"><span id="focusWaTime">${timeStr}</span> <span class="focus-wa-checks"></span></div>
            </div>
          `);
        }
      }
      chatBg.innerHTML = renderedBubblesHtml.join('');
    } else if ($('focusWaBubbleText')) {
      $('focusWaBubbleText').innerHTML = formatWhatsAppHtml(prev.text);
    }
    if ($('focusVarsAudit')) {
      const routeWarn = (occRoutingMode === 'multi' && effectiveOccForLead !== activeOccKey)
        ? `<button type="button" class="focus-var-badge is-missing" data-jump-focus-occ="${escapeHtml(effectiveOccForLead)}" style="cursor:pointer">Este cliente receberá a aba "${escapeHtml(effectiveOccForLead)}" — clique p/ ver</button>`
        : '';
      if (!prev.audit.length && !routeWarn) {
        $('focusVarsAudit').innerHTML = '<span style="color:var(--ink-3)">Nenhuma variável {{...}} usada nesta mensagem.</span>';
      } else {
        $('focusVarsAudit').innerHTML = routeWarn + prev.audit.map((a) =>
          `<span class="focus-var-badge${a.missing ? ' is-missing' : ''}">${escapeHtml(a.key)}: ${escapeHtml(a.val.slice(0, 42))}</span>`
        ).join('');
      }
    }
  }

  function setFocusMobilePane(pane) {
    const mode = pane === 'preview' ? 'preview' : 'edit';
    const split = $('focusEditorSplit') || document.querySelector('.focus-editor-split');
    if (split) split.setAttribute('data-mob-pane', mode);
    document.querySelectorAll('[data-focus-mob-pane]').forEach((btn) => {
      const active = btn.dataset.focusMobPane === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    if (mode === 'preview') updateFocusLivePreview();
  }

  $('focusMobilePaneTabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-focus-mob-pane]');
    if (!btn) return;
    setFocusMobilePane(btn.dataset.focusMobPane);
  });

  function openFocusEditorModal() {
    const modal = $('focusEditorModal');
    const ta = $('focusEditorTa');
    if (!modal || !ta) return;
    syncActiveOccasionText();
    focusLeadsCache = parseClientLeadsForPreview($('phones')?.value || '');
    focusLeadIdx = 0;
    ta.value = $('campMessage')?.value || '';
    if ($('focusLinkInput') && !$('focusLinkInput').value.trim()) {
      $('focusLinkInput').value = $('quickLinkInput')?.value || $('copyGenDestUrl')?.value || $('copyGenUrl')?.value || '';
    }
    setFocusMobilePane('edit');
    renderFocusEditorOccTabs();
    renderFocusEditorChips();
    updateFocusLivePreview();
    modal.classList.add('open');
    if (window.innerWidth > 900) setTimeout(() => ta.focus(), 40);
  }

  function closeFocusEditorModal() {
    $('focusEditorModal')?.classList.remove('open');
    updateCampMsgMeter();
  }

  $('btnExpandEditor')?.addEventListener('click', openFocusEditorModal);
  $('btnExpandEditorFoot')?.addEventListener('click', openFocusEditorModal);
  $('btnCloseFocusEditor')?.addEventListener('click', closeFocusEditorModal);
  $('btnFocusDone')?.addEventListener('click', closeFocusEditorModal);
  $('focusEditorModal')?.addEventListener('click', (e) => {
    if (e.target === $('focusEditorModal')) closeFocusEditorModal();
  });
  $('campMessage')?.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'e') {
      e.preventDefault();
      openFocusEditorModal();
    }
  });
  $('focusEditorTa')?.addEventListener('input', () => {
    const val = $('focusEditorTa').value;
    if ($('campMessage')) $('campMessage').value = val;
    syncActiveOccasionText();
    if ($('flowStepCopy')) $('flowStepCopy').classList.toggle('is-done', Boolean(val.trim()));
    renderOccasionBar();
    renderFocusEditorOccTabs();
    markPreviewStaleIfNeeded();
    updateCampMsgMeter();
    updateFocusLivePreview();
  });
  $('focusEditorOccBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-focus-occ]');
    if (!btn) return;
    selectOccasionTab(btn.dataset.focusOcc, { focus: false });
    if ($('focusEditorTa')) $('focusEditorTa').value = $('campMessage')?.value || '';
    renderFocusEditorOccTabs();
    updateFocusLivePreview();
    $('focusEditorTa')?.focus();
  });
  $('focusEditorChips')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-insert-var]');
    if (!chip) return;
    const ta = $('focusEditorTa');
    insertTokenAtCursor(ta, chip.dataset.insertVar);
    if ($('campMessage')) $('campMessage').value = ta.value;
    syncActiveOccasionText();
    markPreviewStaleIfNeeded();
    updateCampMsgMeter();
    updateFocusLivePreview();
  });
  $('btnFocusInsertLink')?.addEventListener('click', () => {
    const url = normalizeClientUrl($('focusLinkInput')?.value || '');
    if (!url) {
      showToast('Cole um link válido (https://...).', 'err');
      $('focusLinkInput')?.focus();
      return;
    }
    if ($('quickLinkInput')) $('quickLinkInput').value = url;
    const ta = $('focusEditorTa');
    const cur = String(ta?.value || '');
    if (cur.trim() && (ta.selectionStart === cur.length || ta.selectionStart === 0)) {
      ta.value = `${cur.trimEnd()}\n\n${url}`;
    } else {
      insertTokenAtCursor(ta, url);
    }
    if ($('campMessage')) $('campMessage').value = ta.value;
    syncActiveOccasionText();
    markPreviewStaleIfNeeded();
    updateCampMsgMeter();
    updateFocusLivePreview();
    showToast('Link inserido na copy!', 'ok');
  });
  $('btnFocusApplyLinkAll')?.addEventListener('click', () => {
    const raw = $('focusLinkInput')?.value || '';
    if (applyLinkToAllOccasions(raw)) {
      if ($('quickLinkInput')) $('quickLinkInput').value = normalizeClientUrl(raw);
      if ($('focusEditorTa')) $('focusEditorTa').value = $('campMessage')?.value || '';
      renderFocusEditorOccTabs();
      updateFocusLivePreview();
    }
  });
  $('btnFocusInsertLinkVar')?.addEventListener('click', () => {
    const ta = $('focusEditorTa');
    insertTokenAtCursor(ta, '{{link}}');
    if ($('campMessage')) $('campMessage').value = ta.value;
    syncActiveOccasionText();
    markPreviewStaleIfNeeded();
    updateCampMsgMeter();
    updateFocusLivePreview();
  });
  $('btnFocusSaveTpls')?.addEventListener('click', () => $('btnSaveTemplates')?.click());
  $('btnFocusJumpLiveVoice')?.addEventListener('click', () => {
    closeFocusEditorModal();
    const dock = $('campLiveVoiceDock');
    if (dock) dock.style.display = '';
    window.DispatchVoice?.loadAll?.();
    $('btnCampLiveRec')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  $('btnFocusJumpMedia')?.addEventListener('click', () => {
    closeFocusEditorModal();
    const dock = $('campMediaDock');
    if (dock) dock.style.display = '';
    if (!mediaLibrary.length) loadMediaLibrary();
    $('campMediaDropzone')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  $('btnFocusPrevLead')?.addEventListener('click', () => {
    if (!focusLeadsCache.length) return;
    focusLeadIdx = (focusLeadIdx - 1 + focusLeadsCache.length) % focusLeadsCache.length;
    updateFocusLivePreview();
  });
  $('btnFocusNextLead')?.addEventListener('click', () => {
    if (!focusLeadsCache.length) return;
    focusLeadIdx = (focusLeadIdx + 1) % focusLeadsCache.length;
    updateFocusLivePreview();
  });
  $('btnFocusReroll')?.addEventListener('click', () => {
    focusSpinNonce += 1;
    updateFocusLivePreview();
  });

  function syncFocusPhonesFromMain() {
    const raw = String($('phones')?.value || '');
    if ($('focusPhonesTa') && $('focusPhonesTa').value !== raw) {
      $('focusPhonesTa').value = raw;
    }
    const info = analyzeRecipientInput(raw);
    if ($('focusPhonesCountPill')) {
      $('focusPhonesCountPill').textContent = `${info.count} ${info.count === 1 ? 'cliente' : 'clientes'}`;
    }
    if ($('focusPhonesMetaBar')) {
      const bits = [];
      bits.push(info.hasHeader ? `Cabeçalho detectado: ${info.headerLine}` : 'Sem cabeçalho (formato: número;nome;ocasião;obs)');
      if (info.occasions?.length) {
        bits.push('Ocasiões: ' + info.occasions.map((o) => `${o.key} (${o.count})`).join(', '));
      }
      $('focusPhonesMetaBar').textContent = bits.join(' · ');
    }
  }
  function openFocusPhonesModal() {
    const modal = $('focusPhonesModal');
    if (!modal) return;
    syncFocusPhonesFromMain();
    modal.classList.add('open');
    setTimeout(() => $('focusPhonesTa')?.focus(), 40);
  }
  function closeFocusPhonesModal() {
    $('focusPhonesModal')?.classList.remove('open');
  }
  $('btnExpandPhones')?.addEventListener('click', openFocusPhonesModal);
  $('btnCloseFocusPhones')?.addEventListener('click', closeFocusPhonesModal);
  $('btnFocusPhonesDone')?.addEventListener('click', closeFocusPhonesModal);
  $('focusPhonesModal')?.addEventListener('click', (e) => {
    if (e.target === $('focusPhonesModal')) closeFocusPhonesModal();
  });
  $('focusPhonesTa')?.addEventListener('input', () => {
    if ($('phones')) $('phones').value = $('focusPhonesTa').value;
    updateQueuePreview();
    markPreviewStaleIfNeeded();
    syncFocusPhonesFromMain();
  });
  $('btnFocusPhonesDedup')?.addEventListener('click', runDedupContacts);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if ($('focusEditorModal')?.classList.contains('open')) {
      closeFocusEditorModal();
      return;
    }
    if ($('focusPhonesModal')?.classList.contains('open')) {
      closeFocusPhonesModal();
      return;
    }
    if ($('previewPanel')?.classList.contains('is-fullscreen')) {
      setPreviewFullscreen(false);
    }
  });

  // ===== Dispatch v4.0.0 · Radar Motor 01 & 1-Click Live WhatsApp Test =====
  const TEST_PHONE_LS = 'dispatch_test_phone_v1';
  try {
    const savedTestPhone = localStorage.getItem(TEST_PHONE_LS) || '';
    if (savedTestPhone && $('testSendPhone')) $('testSendPhone').value = savedTestPhone;
  } catch {}

  function syncPresenceLabelUI() {
    const isVoice = Boolean($('campVoiceToggle')?.checked);
    const isPres = $('campHumanPresence') ? $('campHumanPresence').checked : true;
    const lbl = $('campPresenceKindLabel');
    if (lbl) {
      lbl.textContent = !isPres
        ? 'desativada'
        : isVoice
          ? 'gravando áudio...'
          : 'digitando...';
    }
  }

  function updateQualityRadar() {
    syncPresenceLabelUI();
    const radar = $('filaQualityRadar');
    const badge = $('radarScoreBadge');
    const wrap = $('radarChecksWrap');
    if (!radar || !badge || !wrap) return;

    const rawPhones = $('phones')?.value || '';
    const info = analyzeRecipientInput(rawPhones);
    const leadsSample = parseClientLeadsForPreview(rawPhones);
    const txt = String($('campMessage')?.value || '');
    const isVoice = Boolean($('campVoiceToggle')?.checked);
    const isAi = Boolean($('aiEnabledToggle')?.checked);
    const isPres = $('campHumanPresence') ? $('campHumanPresence').checked : true;
    const isSplit = Boolean($('campSplitBubbles')?.checked) || /(?:^|\n)\s*---+\s*(?:\n|$)/.test(txt);

    const checks = [];
    let score = 100;
    const attachedAsset = campMediaId ? mediaLibrary.find((m) => m.id === campMediaId) : null;
    const hasAudioAsset = attachedAsset?.kind === 'audio';
    const hasVisualAsset = Boolean(attachedAsset && attachedAsset.kind !== 'audio');

    if (isPres) {
      checks.push({ ok: true, text: (isVoice || hasAudioAsset) ? 'Gravando áudio... ativo' : 'Digitando... ativo' });
    } else {
      score -= 20;
      checks.push({ ok: false, text: 'Presença humana desligada' });
    }

    if (hasVisualAsset && isVoice) {
      checks.push({ ok: true, text: `Combo ${attachedAsset.kind === 'video' ? 'Vídeo' : 'Imagem'} + Voz PTT` });
    } else if (hasVisualAsset) {
      checks.push({ ok: true, text: `${attachedAsset.kind === 'video' ? 'Vídeo MP4' : 'Mídia'} + Anti-Hash` });
    } else if (isVoice || hasAudioAsset) {
      checks.push({ ok: true, text: 'Voz AES-256 + Anti-Hash' });
    }

    if (isSplit && !isVoice && !hasVisualAsset && !hasAudioAsset) {
      checks.push({ ok: true, text: 'Conversa X1 (multi-bolhas)' });
    }

    if (txt.trim()) {
      const openB = (txt.match(/\{/g) || []).length;
      const closeB = (txt.match(/\}/g) || []).length;
      if (openB !== closeB) {
        score -= 35;
        checks.push({ ok: false, text: 'Chave { } sem fechar na copy' });
      }

      // Check if any {{var}} without static fallback is missing across sample leads
      if (leadsSample.length > 0) {
        const prev0 = renderClientWhatsAppPreview(txt, leadsSample[0]);
        const missingVars = prev0.audit.filter((a) => a.missing).map((a) => a.key);
        if (missingVars.length) {
          score -= 25;
          const firstMissing = missingVars[0];
          const hint = (firstMissing === 'link' || firstMissing === 'checkout')
            ? '{{link}} vazia na lista (use + Link fixo)'
            : `{{${firstMissing}}} vazia nesta lista`;
          checks.push({ ok: false, text: hint });
        } else if (prev0.audit.length) {
          checks.push({ ok: true, text: `${prev0.audit.length} variável(is) preenchida(s)` });
        }
      }

      const hasSpintax = /\{[^{}]*\|[^{}]*\}/.test(txt);
      const hasVars = /\{\{[^}]+\}\}/.test(txt);
      if (info.count >= 5 && !hasSpintax && !hasVars && !isAi && !isVoice) {
        score -= 20;
        checks.push({ ok: false, text: 'Texto 100% igual (adicione {Oi|Olá} ou {{primeiro_nome}})' });
      } else {
        checks.push({ ok: true, text: isAi ? 'Reescrita IA única' : 'Variação anti-spam' });
      }
    } else {
      checks.push({ ok: true, text: 'Escreva ou gere a copy c/ IA' });
    }

    score = Math.max(30, Math.min(100, score));
    const hasWarn = checks.some((c) => !c.ok);
    badge.className = `radar-score-pill ${hasWarn ? 'warn' : 'ok'}`;
    badge.textContent = hasWarn ? `Atenção · ${score}%` : `Blindagem 01 · ${score}%`;
    wrap.innerHTML = checks.map((c) =>
      `<span class="radar-chk ${c.ok ? 'is-ok' : 'is-warn'}">${escapeHtml(c.text)}</span>`
    ).join('');
  }

  $('campHumanPresence')?.addEventListener('change', () => {
    updateQualityRadar();
    if ($('focusEditorModal')?.classList.contains('open')) updateFocusLivePreview();
  });
  $('campSplitBubbles')?.addEventListener('change', () => {
    markPreviewStaleIfNeeded();
    updateQualityRadar();
    if ($('focusEditorModal')?.classList.contains('open')) updateFocusLivePreview();
  });
  $('campVoiceToggle')?.addEventListener('change', () => {
    setTimeout(() => {
      updateQualityRadar();
      if ($('focusEditorModal')?.classList.contains('open')) updateFocusLivePreview();
    }, 20);
  });
  $('aiEnabledToggle')?.addEventListener('change', updateQualityRadar);

  $('focusVarsAudit')?.addEventListener('click', (e) => {
    const jumpBtn = e.target.closest('[data-jump-focus-occ]');
    if (!jumpBtn) return;
    const targetOcc = jumpBtn.dataset.jumpFocusOcc;
    if (!targetOcc) return;
    selectOccasionTab(targetOcc, { focus: false });
    if ($('focusEditorTa')) $('focusEditorTa').value = $('campMessage')?.value || '';
    renderFocusEditorOccTabs();
    updateFocusLivePreview();
  });

  function pickTemplateForClientLead(lead) {
    syncActiveOccasionText();
    if (occRoutingMode === 'multi') {
      const k = lead?.occasion || '';
      if (k && occTemplates[k] && String(occTemplates[k]).trim()) {
        return String(occTemplates[k]).trim();
      }
    }
    return getDefaultMessage();
  }

  async function executeRealTestSend({ customPhone = '', fromFocus = false } = {}) {
    if (!getKey()) {
      keyGate.classList.add('open');
      quickToken.focus();
      showToast('Informe a API Key primeiro.', 'err');
      return;
    }
    const leads = parseClientLeadsForPreview($('phones')?.value || '');
    const sampleLead = (fromFocus && focusLeadsCache.length)
      ? focusLeadsCache[focusLeadIdx % focusLeadsCache.length]
      : (leads[0] || {
          phone: '',
          name: 'Cliente Teste',
          occasion: activeOccKey === 'default' ? 'simulou' : activeOccKey,
          obs: 'Teste Motor 01',
          vars: {
            nome: 'Cliente Teste',
            valor_simulado: 'R$ 297,00',
            valor_pedido: 'R$ 297,00',
            etapa: 'simulação',
            link: normalizeClientUrl($('focusLinkInput')?.value || $('quickLinkInput')?.value || $('copyGenDestUrl')?.value || $('copyGenUrl')?.value || '') || 'https://dispatchbrazil.sbs',
          },
        });

    const tpl = fromFocus
      ? String($('focusEditorTa')?.value || '').trim()
      : pickTemplateForClientLead(sampleLead);
    if (!tpl && !campMediaId) {
      showToast('Escreva ou gere uma copy antes de disparar o teste.', 'err');
      return;
    }

    const phoneClean = String(customPhone || '').trim();
    if (phoneClean) {
      try { localStorage.setItem(TEST_PHONE_LS, phoneClean); } catch {}
    }

    const stEl = $('testSendStatus');
    const btnRun = $('btnRunTestSend');
    const btnFocus = $('btnFocusTestWa');
    const campVoice = window.DispatchVoice?.getCampVoiceOptions?.();
    const isVoice = Boolean(campVoice?.enabled);
    const presenceMsg = isVoice ? 'Simulando "gravando áudio..." e enviando PTT real...' : 'Simulando "digitando..." e enviando no WhatsApp...';
    if (stEl) setStatus(stEl, presenceMsg, 'warn');
    if (fromFocus) showToast(presenceMsg, '');
    if (btnRun) btnRun.disabled = true;
    if (btnFocus) { btnFocus.disabled = true; btnFocus.textContent = isVoice ? 'Gravando...' : 'Digitando...'; }

    try {
      const channelId = $('campChannelSelect')?.value || '';
      const r = await fetch('/v1/messages', {
        method: 'POST',
        headers: tokenHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify({
          phone: phoneClean || 'self',
          allowSelf: true,
          trackLinks: false,
          message: tpl,
          name: sampleLead.name || 'Cliente Teste',
          occasion: sampleLead.occasion || '',
          obs: sampleLead.obs || '',
          vars: sampleLead.vars || {},
          mediaId: campMediaId || undefined,
          voice: isVoice ? campVoice : undefined,
          humanPresence: $('campHumanPresence') ? $('campHumanPresence').checked : true,
          splitBubbles: Boolean($('campSplitBubbles')?.checked),
          channelId,
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        const okTxt = `Teste entregue em ${data.phone}${data.voice ? ` (PTT ${data.voice.seconds}s)` : ''} — confira no WhatsApp!`;
        if (stEl) setStatus(stEl, okTxt, 'ok');
        showToast(okTxt, 'ok');
        await loadLogs();
      } else {
        const errTxt = data.error || 'Falha no envio de teste.';
        if (stEl) setStatus(stEl, errTxt, 'err');
        showToast(errTxt, 'err');
      }
    } catch {
      if (stEl) setStatus(stEl, 'Erro de conexão ao enviar teste.', 'err');
      showToast('Erro de conexão ao enviar teste.', 'err');
    } finally {
      if (btnRun) btnRun.disabled = false;
      if (btnFocus) {
        btnFocus.disabled = false;
        btnFocus.innerHTML = '<svg class="ui-ico" viewBox="0 0 24 24" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>Testar no WhatsApp';
      }
    }
  }

  $('btnTestOneWa')?.addEventListener('click', () => {
    const dock = $('testSendDock');
    if (!dock) return;
    const open = dock.style.display === 'none';
    dock.style.display = open ? '' : 'none';
    if (open) $('testSendPhone')?.focus();
  });
  $('btnCloseTestSend')?.addEventListener('click', () => {
    if ($('testSendDock')) $('testSendDock').style.display = 'none';
  });
  $('btnRunTestSend')?.addEventListener('click', () => {
    executeRealTestSend({ customPhone: $('testSendPhone')?.value || '', fromFocus: false });
  });
  $('btnFocusTestWa')?.addEventListener('click', () => {
    const saved = $('testSendPhone')?.value?.trim() || '';
    executeRealTestSend({ customPhone: saved, fromFocus: true });
  });

  updateCampMsgMeter();
  updateQualityRadar();

  function resetSessionUI() {
    allLogs = [];
    lastCampaign = null;
    selectedWaChannelId = '';
    try { localStorage.removeItem(KEY_LS); } catch {}
    if (tokenInput) tokenInput.value = '';
    if (keyStateLabel) keyStateLabel.textContent = 'Para n8n / scripts';
    if ($('phones')) $('phones').value = '';
    if ($('campMessage')) $('campMessage').value = '';
    if ($('toPhone')) $('toPhone').value = '';
    if ($('directMsg')) $('directMsg').value = '';
    try { clearPreviewUI(); } catch {}
    try { renderLogs(); } catch {}
  }

  window.DispatchCore = {
    resetSessionUI,
    setAuthed(val) {
      sessionAuthed = Boolean(val);
      if (!val) {
        resetSessionUI();
        document.title = 'DispatchBrazil';
        updateFaviconFromLogo();
        themeOwner = false;
        document.body.classList.remove('is-theme-owner');
      } else {
        applyTheme(themeCfg, false);
      }
    },
    setThemeOwner(isOwner) {
      const next = Boolean(isOwner);
      const turningOn = next && !themeOwner;
      themeOwner = next;
      document.body.classList.toggle('is-theme-owner', next);
      if (turningOn) {
        try {
          const raw = JSON.parse(localStorage.getItem(THEME_LS) || 'null');
          if (raw) {
            applyTheme(raw, false);
            loadServerThemeIfNeeded();
            return;
          }
        } catch {}
      }
      applyTheme(themeCfg, false);
      if (sessionAuthed) loadServerThemeIfNeeded();
    },
    setWorkspaceApiKey(k) {
      if (tokenInput) tokenInput.value = k || '';
      if (keyStateLabel) keyStateLabel.textContent = k ? 'Chave ativa da conta' : 'Para n8n / scripts';
    },
    setSelectedChannelId(id) { selectedWaChannelId = id || ''; },
    getSelectedChannelId() { return selectedWaChannelId; },
    refreshAll,
    refreshHealth,
    refreshWa,
    loadLogs,
    loadMediaLibrary,
    loadAiConfig,
    loadTemplates,
    loadTrackingConfig,
    loadServerThemeIfNeeded,
    switchTab,
    showToast,
    escapeHtml,
    fmtTime,
    setStatus,
    tokenHeaders,
    createMicMonitor,
    setCampaignCopyText,
    loadCsvIntoQueue(csvText, sourceLabel = 'Base') {
      if (!csvText) return;
      $('phones').value = csvText;
      clearPreviewUI();
      updateQueuePreview();
      switchTab('fila');
      showToast(`Contatos carregados na Fila (${sourceLabel}).`, 'ok');
    },
  };

  setInterval(() => {
    if (sessionAuthed && document.visibilityState === 'visible') refreshHealth();
  }, 20000);
  let waPollTick = 0;
  setInterval(() => {
    if (!sessionAuthed || document.visibilityState !== 'visible' || document.body.classList.contains('account-locked')) return;
    waPollTick++;
    const canalOpen = $('view-canal')?.classList.contains('active');
    if (canalOpen || waPollTick % 3 === 0) refreshWa();
  }, 4000);
})();
