// language: Node 22+ ESM | Defensive Perimeter Engine v3: Hardening Headers, Rate Limit, Honeypot + Interactive Decoy Panel, Canary Tokens, Anti-Hijack, Geo/Whitelist Admin Gate, Payload Sensor & Alerts
import { ADMIN_WORKSPACE_ID } from './db.js';

export const DEFAULT_SECURITY_CONFIG = {
  honeypotEnabled: true,
  interactiveTrapEnabled: true,
  honeypotAutoBan: true,
  honeypotBanHours: 168,
  honeypotTarpitMs: 950,
  bruteForceMaxFails: 5,
  bruteForceBanHours: 24,
  allowWebKeyLogin: true,
  lockdownMode: false,
  antiHijackEnabled: true,
  adminAllowedCountries: '',
  adminWhitelistOnly: false,
  alertWhatsappPhone: '',
  alertWebhookUrl: '',
  alertMinSeverity: 'high',
};

export const INTERACTIVE_DECOY_PATHS = /^\/(admin-panel|painel-antigo|backup-keys|root-console|internal-admin|painel-v1|sysadmin|legacy-admin)(\/|$)/i;

export const HONEYPOT_RULES = [
  {
    id: 'HONEYPOT_ENV',
    severity: 'critical',
    score: 100,
    label: 'Tentativa de leitura de .env / segredos',
    test: (p) => /^\/(\.env(\..+)?|secrets?\.json|credentials\.json|key\.txt|id_rsa|config(\.docker)?\.json)$/i.test(p),
  },
  {
    id: 'HONEYPOT_GIT',
    severity: 'critical',
    score: 100,
    label: 'Sonda em repositório .git / .svn / .hg',
    test: (p) => /^\/(\.git|\.svn|\.hg|\.ds_store|\.htaccess|\.htpasswd)(\/|$)/i.test(p),
  },
  {
    id: 'HONEYPOT_DB_SRC',
    severity: 'critical',
    score: 100,
    label: 'Tentativa de baixar banco SQLite / backup / código-fonte',
    test: (p) => /^\/(backup|dump|database|db|dispatch)\.(sql|sqlite|sqlite3|db|zip|tar|gz|bak)$/i.test(p)
      || /^\/(server|db|security|wa-manager|webhooks|whatsapp|personalizer|totp|split-engine|voice-engine)\.js$/i.test(p)
      || /^\/(package(-lock)?\.json|dockerfile|docker-compose\.ya?ml|watchdog\.ps1)$/i.test(p)
      || /\.(bak|old|orig|swp|sql|sqlite|db|env|log)$/i.test(p),
  },
  {
    id: 'HONEYPOT_WP_CMS',
    severity: 'critical',
    score: 95,
    label: 'Scanner WordPress / PHP / phpMyAdmin',
    test: (p) => /^\/(wp-login\.php|wp-admin|wp-content|wp-includes|xmlrpc\.php|phpmyadmin|pma|myadmin|adminer\.php|cpanel|webmail)(\/|$)/i.test(p),
  },
  {
    id: 'HONEYPOT_WEBSHELL',
    severity: 'critical',
    score: 100,
    label: 'Sonda de webshell / painel PHP / RCE',
    test: (p) => /^\/(admin\.php|administrator|login\.php|shell\.php|cmd\.php|eval\.php|upload\.php|alfa\.php|wso\.php|vendor\/phpunit|cgi-bin|boaform)(\/|$)/i.test(p)
      || /\.php(\/|$)/i.test(p),
  },
  {
    id: 'HONEYPOT_DEV_API',
    severity: 'high',
    score: 90,
    label: 'Sonda em rota administrativa / debug / swagger isca',
    test: (p) => /^\/(api\/(v\d+\/)?(admin|debug|keys|users|config|dump)|v1\/(admin\/dump|internal\/keys|debug|secrets)|debug|_debug|console|actuator|swagger(\.json)?|openapi\.json|graphql|graphiql|metrics|server-status|telescope)(\/|$)/i.test(p),
  },
];

export const ACTIVE_HONEYPOT_PATHS_DISPLAY = [
  'Falso Painel Admin Interativo: /admin-panel · /painel-antigo · /backup-keys · /root-console · /sysadmin (coleta Canvas/WebGL/GPU/TZ + credenciais)',
  'Chaves Isca (Canary Tokens): dsp_live_... — uso imediato dispara alerta crítico e auto-ban',
  'Anti-Hijack de Sessão: derruba cookie clonado se mudar dispositivo/país no meio da sessão',
  '/.env · /.env.production · /.git/config · /config.json · /KEY.txt · /dispatch.db · /backup.sql',
  '/server.js · /package.json · /Dockerfile · /wp-login.php · /phpmyadmin · /shell.php',
  '/api/admin · /api/debug · /v1/internal/keys · /swagger.json',
  'Campo fantasma anti-bot (company_code) no formulário de Login',
  'Sensor de payload: SQLi · XSS · Path Traversal · JNDI · Command Injection · Proto Pollution',
];

const SEVERITY_RANK = { info: 0, low: 1, medium: 2, high: 3, critical: 4 };

export function normalizeIp(raw) {
  let s = String(raw || '').trim();
  if (!s) return '0.0.0.0';
  if (s.includes(',')) s = s.split(',')[0].trim();
  if (s.startsWith('::ffff:')) s = s.slice(7);
  if (s === '::1') return '127.0.0.1';
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(s)) s = s.split(':')[0];
  return s.slice(0, 64);
}

export function isPrivateOrLocalIp(ip) {
  const s = normalizeIp(ip);
  if (s === '127.0.0.1' || s === '0.0.0.0' || s === 'localhost' || s === '::1') return true;
  if (/^10\./.test(s)) return true;
  if (/^192\.168\./.test(s)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(s)) return true;
  if (/^fc00:|^fd|^fe80:/i.test(s)) return true;
  return false;
}

export function isTrustedCloudflareProxy(req) {
  if (process.env.TRUST_CLOUDFLARE_PROXY !== '1') return false;
  const peer = normalizeIp(req?.socket?.remoteAddress || '');
  return isPrivateOrLocalIp(peer);
}

export function trustedCfCountry(req) {
  if (!req || !isTrustedCloudflareProxy(req)) return '';
  const cc = String(req.headers['cf-ipcountry'] || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(cc) && cc !== 'XX' && cc !== 'T1' ? cc : '';
}

export function isSafeOutboundWebhookUrl(rawUrl) {
  const str = String(rawUrl || '').trim();
  if (!str) return false;
  let parsed;
  try {
    parsed = new URL(str);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const host = String(parsed.hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host === 'host.docker.internal') {
    return false;
  }
  if (isPrivateOrLocalIp(host) || /^169\.254\./.test(host) || /^127\./.test(host) || /^0\./.test(host)) {
    return false;
  }
  return true;
}

export function extractClientIp(req) {
  // Never trust client-spoofable CF-Connecting-IP / True-Client-IP unless explicitly behind verified Cloudflare proxy
  if (isTrustedCloudflareProxy(req)) {
    const cfIp = normalizeIp(req.headers['cf-connecting-ip'] || '');
    if (cfIp && cfIp !== '0.0.0.0' && !isPrivateOrLocalIp(cfIp)) return cfIp;
  }
  // Express req.ip honors app.set('trust proxy', 1) using the rightmost hop set by local Traefik
  if (req?.ip) {
    const expressIp = normalizeIp(req.ip);
    if (expressIp && expressIp !== '0.0.0.0') return expressIp;
  }
  const xff = String(req?.headers?.['x-forwarded-for'] || '');
  if (xff) {
    const parts = xff.split(',').map((x) => normalizeIp(x)).filter((x) => x && x !== '0.0.0.0');
    for (let i = parts.length - 1; i >= 0; i--) {
      if (!isPrivateOrLocalIp(parts[i])) return parts[i];
    }
    if (parts.length) return parts[parts.length - 1];
  }
  const sockIp = normalizeIp(req?.socket?.remoteAddress || '');
  if (sockIp && sockIp !== '0.0.0.0') return sockIp;
  return '127.0.0.1';
}

export function parseDeviceLabel(uaRaw) {
  const ua = String(uaRaw || '');
  if (!ua) return 'Sem User-Agent';
  if (/sqlmap|nikto|nmap|nuclei|masscan|gobuster|ffuf|dirbuster|wpscan|acunetix|zgrab|censys|shodan/i.test(ua)) {
    return 'Scanner / Ferramenta';
  }
  if (/python-requests|python-urllib|curl\/|wget\/|go-http-client|axios\/|node-fetch|libwww-perl|scrapy|headlesschrome/i.test(ua)) {
    const m = ua.match(/(curl|wget|python-requests|go-http-client|axios|scrapy|headlesschrome)/i);
    return `Script / Bot (${m ? m[1] : 'HTTP'})`;
  }
  let os = 'Desconhecido';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Navegador';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';
  return `${os} · ${browser}`;
}

export function extractUaFamily(uaRaw) {
  const label = parseDeviceLabel(uaRaw);
  return label.toLowerCase().replace(/\s+/g, '');
}

export function collectForensicHeaders(req) {
  const keys = [
    'host', 'user-agent', 'accept-language', 'referer', 'origin',
    'x-forwarded-for', 'x-real-ip', 'cf-connecting-ip', 'cf-ipcountry',
    'sec-ch-ua', 'sec-ch-ua-platform', 'sec-ch-ua-mobile', 'sec-fetch-site', 'sec-fetch-mode',
  ];
  const out = {};
  for (const k of keys) {
    const v = req.headers[k];
    if (v !== undefined && v !== '') out[k] = String(v).slice(0, 260);
  }
  return out;
}

export function matchHoneypotPath(reqPath) {
  const raw = String(reqPath || '/');
  let decoded = raw;
  try { decoded = decodeURIComponent(raw); } catch {}
  const cleanPath = decoded.split('?')[0].replace(/\/{2,}/g, '/');
  for (const rule of HONEYPOT_RULES) {
    if (rule.test(cleanPath)) return rule;
  }
  return null;
}

export function detectAttackPayload(req, { inspectBody = true } = {}) {
  const rawUrl = String(req.originalUrl || req.url || '');
  let decodedUrl = rawUrl;
  try { decodedUrl = decodeURIComponent(rawUrl); } catch {}

  const checkText = (str, source) => {
    if (!str) return null;
    if (/(\.\.[\/\\]|%2e%2e[\/\\]|\/etc\/passwd|\/etc\/shadow|\/proc\/self\/environ|win\.ini)/i.test(str)) {
      return { id: 'PATH_TRAVERSAL', severity: 'critical', score: 95, label: `Tentativa de Path Traversal (${source})`, snippet: str.slice(0, 280) };
    }
    if (/(\$\{jndi:(ldap|rmi|dns|http):)/i.test(str)) {
      return { id: 'JNDI_INJECTION', severity: 'critical', score: 100, label: `Tentativa Log4Shell / JNDI (${source})`, snippet: str.slice(0, 280) };
    }
    if (/(__proto__|constructor\s*\.\s*prototype|\["__proto__"\]|\["constructor"\])/i.test(str)) {
      return { id: 'PROTO_POLLUTION', severity: 'high', score: 85, label: `Tentativa de Prototype Pollution (${source})`, snippet: str.slice(0, 280) };
    }
    if (/(union\s+(all\s+)?select\b|information_schema\b|sqlite_master\b|sleep\s*\(\s*\d+\s*\)|benchmark\s*\(|;\s*drop\s+table\b|'\s*or\s+['"]?\d+['"]?\s*=\s*['"]?\d+)/i.test(str)) {
      return { id: 'SQLI_PROBE', severity: 'critical', score: 95, label: `Tentativa de SQL Injection (${source})`, snippet: str.slice(0, 280) };
    }
    if (/(<script\b|javascript\s*:|onerror\s*=|onload\s*=|document\.cookie)/i.test(str)) {
      return { id: 'XSS_PROBE', severity: 'high', score: 85, label: `Tentativa de XSS / Script Injection (${source})`, snippet: str.slice(0, 280) };
    }
    if (/(;\s*(cat|wget|curl|sh|bash|nc|python|perl|php)\s+|`[^`]{2,}`|\|\s*(sh|bash|nc)\b)/i.test(str)) {
      return { id: 'CMDI_PROBE', severity: 'critical', score: 98, label: `Tentativa de Command Injection (${source})`, snippet: str.slice(0, 280) };
    }
    return null;
  };

  const urlHit = checkText(decodedUrl, 'URL');
  if (urlHit) return urlHit;

  if (inspectBody && req.body && typeof req.body === 'object') {
    let serialized = '';
    try {
      const safeClone = { ...req.body };
      if ('password' in safeClone) safeClone.password = safeClone.password ? '[REDACTED]' : '';
      if ('currentPassword' in safeClone) safeClone.currentPassword = '[REDACTED]';
      if ('newPassword' in safeClone) safeClone.newPassword = '[REDACTED]';
      if ('dataBase64' in safeClone) safeClone.dataBase64 = '[BINARY]';
      serialized = JSON.stringify(safeClone).slice(0, 3000);
    } catch {}
    const bodyHit = checkText(serialized, 'BODY');
    if (bodyHit) return bodyHit;
  }

  return null;
}

export function buildDecoyAdminHtml(canaryToken = '') {
  const hiddenHint = canaryToken
    ? `<!-- legacy-fallback-key: ${canaryToken} -->`
    : '<!-- dispatch-legacy-admin-v1 -->';
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Dispatch Legacy Console · Admin</title>
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #070a08; color: #e4ece7; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; padding: 20px; }
    .box { width: 100%; max-width: 400px; padding: 28px 24px; border: 1px solid rgba(0,194,71,.28); border-radius: 10px; background: #0c120e; box-shadow: 0 24px 60px rgba(0,0,0,.78); }
    .eyebrow { font-size: 11px; letter-spacing: .12em; color: #00c247; text-transform: uppercase; margin-bottom: 6px; }
    h1 { margin: 0 0 6px; font-size: 19px; color: #f4f7f5; }
    p { margin: 0 0 18px; font-size: 12px; color: #84928a; line-height: 1.5; }
    label { display: block; font-size: 11px; color: #a7b5ad; margin-bottom: 5px; text-transform: uppercase; letter-spacing: .06em; }
    input { width: 100%; height: 40px; padding: 0 12px; margin-bottom: 13px; border-radius: 6px; border: 1px solid rgba(255,255,255,.12); background: #050806; color: #f4f7f5; font-family: inherit; font-size: 13px; }
    input:focus { outline: none; border-color: #00c247; }
    button { width: 100%; height: 42px; border: 0; border-radius: 6px; background: #00c247; color: #04160a; font-weight: 700; font-size: 13px; cursor: pointer; letter-spacing: .04em; }
    button:disabled { opacity: .6; cursor: wait; }
    .msg { margin-top: 12px; font-size: 12px; color: #f5c814; min-height: 18px; }
    .foot { margin-top: 16px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,.08); font-size: 11px; color: #5c6a62; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  ${hiddenHint}
  <main class="box">
    <div class="eyebrow">● INTERNAL NODE · LEGACY GATEWAY</div>
    <h1>Console Administrativo</h1>
    <p>Autentique com credencial administrativa ou chave mestre para acessar backups e chaves da instância.</p>
    <form id="decoyForm" autocomplete="off">
      <label for="decoyUser">Usuário / E-mail Root</label>
      <input id="decoyUser" name="user" type="text" placeholder="admin@interno.local" required />
      <label for="decoySecret">Senha ou Master Key</label>
      <input id="decoySecret" name="secret" type="password" placeholder="••••••••••••" required />
      <button id="decoyBtn" type="submit">Autenticar sessão</button>
      <div id="decoyMsg" class="msg"></div>
    </form>
    <div class="foot"><span>build 1.4.2-legacy</span><span>TLS/Internal</span></div>
  </main>
  <script src="/sys-core/init.js" defer></script>
</body>
</html>`;
}

export const DECOY_TELEMETRY_SCRIPT = `(() => {
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }
  function getCanvasFp() {
    try {
      const c = document.createElement('canvas');
      c.width = 240; c.height = 48;
      const ctx = c.getContext('2d');
      ctx.textBaseline = 'top';
      ctx.font = '14px Arial';
      ctx.fillStyle = '#069';
      ctx.fillRect(4, 4, 90, 24);
      ctx.fillStyle = '#0f0';
      ctx.fillText('dispatch-fp-v3', 8, 10);
      return hashStr(c.toDataURL());
    } catch { return ''; }
  }
  function getWebGl() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return { vendor: '', renderer: '' };
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        vendor: dbg ? String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || '') : String(gl.getParameter(gl.VENDOR) || ''),
        renderer: dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : String(gl.getParameter(gl.RENDERER) || ''),
      };
    } catch { return { vendor: '', renderer: '' }; }
  }
  function collectFp() {
    const gl = getWebGl();
    return {
      path: location.pathname,
      canvasHash: getCanvasFp(),
      gpuVendor: gl.vendor.slice(0, 100),
      gpuRenderer: gl.renderer.slice(0, 140),
      screen: screen.width + 'x' + screen.height + '@' + (window.devicePixelRatio || 1) + 'x/' + screen.colorDepth + 'b',
      tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || '').slice(0, 64),
      langs: (navigator.languages || [navigator.language || '']).slice(0, 5).join(','),
      cores: navigator.hardwareConcurrency || 0,
      memGb: navigator.deviceMemory || 0,
      platform: String(navigator.platform || '').slice(0, 64),
      touch: navigator.maxTouchPoints || 0,
      webdriver: Boolean(navigator.webdriver),
    };
  }
  function sendBeaconJson(payload) {
    try {
      fetch('/v1/decoy/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(() => {});
    } catch {}
  }
  const fp = collectFp();
  sendBeaconJson({ stage: 'visit', fp });
  const form = document.getElementById('decoyForm');
  const btn = document.getElementById('decoyBtn');
  const msg = document.getElementById('decoyMsg');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const enteredUser = (document.getElementById('decoyUser')?.value || '').trim().slice(0, 120);
      const enteredSecret = (document.getElementById('decoySecret')?.value || '').slice(0, 120);
      if (btn) { btn.disabled = true; btn.textContent = 'Verificando certificado...'; }
      if (msg) msg.textContent = 'Validando assinatura e chaves do nó...';
      sendBeaconJson({ stage: 'submit', fp, enteredUser, enteredSecret });
      setTimeout(() => {
        if (msg) msg.textContent = 'Sincronizando sessão segura (aguarde)...';
      }, 2400);
      setTimeout(() => {
        if (btn) { btn.disabled = false; btn.textContent = 'Autenticar sessão'; }
        if (msg) msg.textContent = 'Tempo limite do módulo interno (ERR_CERT_NODE_408). Tente novamente.';
      }, 6500);
    });
  }
})();`;

export function formatForensicCsv(dossier) {
  const esc = (v) => {
    const s = String(v ?? '').replace(/\r?\n/g, ' ');
    return /[;"\t,]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const header = ['id', 'at', 'severity', 'category', 'ruleId', 'ip', 'country', 'city', 'isp', 'asn', 'isProxy', 'method', 'path', 'actionTaken', 'userEmail', 'userAgent', 'payloadSnippet'].join(';');
  const rows = (dossier?.events || []).map((e) =>
    [e.id, e.at, e.severity, e.category, e.ruleId, e.ip, e.country, e.city, e.isp, e.asn, e.isProxy ? '1' : '0', e.method, e.path, e.actionTaken, e.userEmail, e.userAgent, e.payloadSnippet]
      .map(esc)
      .join(';')
  );
  return [header, ...rows].join('\n');
}

export function createSecurityEngine({ store, waManager }) {
  const failWindows = new Map();
  const rateWindows = new Map();
  const alertThrottle = new Map();
  const geoInFlight = new Set();

  function getConfig() {
    const saved = store.platformGet('security_config')?.value;
    return { ...DEFAULT_SECURITY_CONFIG, ...(saved && typeof saved === 'object' ? saved : {}) };
  }

  function saveConfig(patch = {}) {
    const cur = getConfig();
    const cleanCountries = patch.adminAllowedCountries !== undefined
      ? String(patch.adminAllowedCountries || '')
          .toUpperCase()
          .split(/[\s,;]+/)
          .map((c) => c.replace(/[^A-Z]/g, '').slice(0, 2))
          .filter((c) => c.length === 2)
          .join(',')
      : cur.adminAllowedCountries;
    const next = {
      honeypotEnabled: patch.honeypotEnabled !== undefined ? Boolean(patch.honeypotEnabled) : cur.honeypotEnabled,
      interactiveTrapEnabled: patch.interactiveTrapEnabled !== undefined ? Boolean(patch.interactiveTrapEnabled) : cur.interactiveTrapEnabled,
      honeypotAutoBan: patch.honeypotAutoBan !== undefined ? Boolean(patch.honeypotAutoBan) : cur.honeypotAutoBan,
      honeypotBanHours: patch.honeypotBanHours !== undefined ? Math.max(0, Math.min(8760, Number(patch.honeypotBanHours) || 0)) : cur.honeypotBanHours,
      honeypotTarpitMs: patch.honeypotTarpitMs !== undefined ? Math.max(0, Math.min(4000, Number(patch.honeypotTarpitMs) || 0)) : cur.honeypotTarpitMs,
      bruteForceMaxFails: patch.bruteForceMaxFails !== undefined ? Math.max(3, Math.min(50, Number(patch.bruteForceMaxFails) || 5)) : cur.bruteForceMaxFails,
      bruteForceBanHours: patch.bruteForceBanHours !== undefined ? Math.max(1, Math.min(8760, Number(patch.bruteForceBanHours) || 24)) : cur.bruteForceBanHours,
      allowWebKeyLogin: patch.allowWebKeyLogin !== undefined ? Boolean(patch.allowWebKeyLogin) : cur.allowWebKeyLogin,
      lockdownMode: patch.lockdownMode !== undefined ? Boolean(patch.lockdownMode) : cur.lockdownMode,
      antiHijackEnabled: patch.antiHijackEnabled !== undefined ? Boolean(patch.antiHijackEnabled) : cur.antiHijackEnabled,
      adminAllowedCountries: cleanCountries,
      adminWhitelistOnly: patch.adminWhitelistOnly !== undefined ? Boolean(patch.adminWhitelistOnly) : cur.adminWhitelistOnly,
      alertWhatsappPhone: patch.alertWhatsappPhone !== undefined ? String(patch.alertWhatsappPhone || '').replace(/\D/g, '').slice(0, 20) : cur.alertWhatsappPhone,
      alertWebhookUrl: patch.alertWebhookUrl !== undefined
        ? (String(patch.alertWebhookUrl || '').trim() === ''
            ? ''
            : (isSafeOutboundWebhookUrl(patch.alertWebhookUrl) ? String(patch.alertWebhookUrl).trim().slice(0, 400) : cur.alertWebhookUrl))
        : cur.alertWebhookUrl,
      alertMinSeverity: ['medium', 'high', 'critical'].includes(patch.alertMinSeverity) ? patch.alertMinSeverity : cur.alertMinSeverity,
    };
    store.platformSet('security_config', next);
    return next;
  }

  function isProtectedIp(ip) {
    const norm = normalizeIp(ip);
    if (isPrivateOrLocalIp(norm)) return true;
    return store.isIpWhitelisted(norm);
  }

  function enrichIpAsync(ip) {
    const norm = normalizeIp(ip);
    if (!norm || isPrivateOrLocalIp(norm)) return;
    if (store.getIpIntelCache(norm)) return;
    if (geoInFlight.has(norm)) return;
    geoInFlight.add(norm);

    (async () => {
      try {
        const res = await fetch(`https://ipwho.is/${encodeURIComponent(norm)}`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(2500),
        });
        if (!res.ok) return;
        const d = await res.json().catch(() => null);
        if (!d || d.success === false) return;
        const intel = {
          country: String(d.country || ''),
          countryCode: String(d.country_code || ''),
          region: String(d.region || ''),
          city: String(d.city || ''),
          isp: String(d.connection?.isp || d.connection?.org || ''),
          org: String(d.connection?.org || ''),
          asn: d.connection?.asn ? `AS${d.connection.asn}` : '',
          isProxy: Boolean(d.security?.proxy || d.security?.vpn || d.security?.tor || d.security?.hosting),
        };
        store.saveIpIntelCache(norm, intel);
      } catch {
        // Non-blocking best-effort enrichment
      } finally {
        geoInFlight.delete(norm);
      }
    })();
  }

  async function sendExternalAlert(event, { force = false } = {}) {
    const cfg = getConfig();
    const minRank = SEVERITY_RANK[cfg.alertMinSeverity] ?? 3;
    const evRank = SEVERITY_RANK[event.severity] ?? 0;
    if (!force && evRank < minRank) return { sent: false, reason: 'below_threshold' };

    const key = `${event.ip}:${event.ruleId}`;
    const now = Date.now();
    if (!force && alertThrottle.has(key) && now - alertThrottle.get(key) < 5 * 60_000) {
      return { sent: false, reason: 'throttled' };
    }
    alertThrottle.set(key, now);

    const geoStr = [event.country, event.city, event.isp].filter(Boolean).join(' · ') || (isPrivateOrLocalIp(event.ip) ? 'Rede local' : 'Resolvendo geo...');
    const text = [
      `*[DISPATCH · ALERTA DE SEGURANÇA]*`,
      `• Severidade: *${String(event.severity || 'high').toUpperCase()}* (${event.ruleId})`,
      `• IP: \`${event.ip}\` (${geoStr})`,
      `• Alvo: ${event.method || 'GET'} ${event.path || '/'}`,
      `• Ação: ${event.actionTaken || 'logged'}`,
      event.userEmail ? `• Conta/Alvo: ${event.userEmail}` : null,
      event.payloadSnippet ? `• Amostra: ${event.payloadSnippet.slice(0, 180)}` : null,
      `• Dispositivo: ${parseDeviceLabel(event.userAgent)}`,
    ].filter(Boolean).join('\n');

    const results = { whatsapp: null, webhook: null };

    if (cfg.alertWhatsappPhone && waManager) {
      try {
        results.whatsapp = await waManager.sendText(ADMIN_WORKSPACE_ID, cfg.alertWhatsappPhone, text, '');
      } catch (err) {
        results.whatsapp = { ok: false, error: err?.message || String(err) };
      }
    }

    if (cfg.alertWebhookUrl && isSafeOutboundWebhookUrl(cfg.alertWebhookUrl)) {
      try {
        const isDiscord = /discord(app)?\.com\/api\/webhooks\//i.test(cfg.alertWebhookUrl);
        const payload = isDiscord
          ? { content: text.replace(/\*/g, '**') }
          : { service: 'dispatch-security', summary: text, event };
        const res = await fetch(cfg.alertWebhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(4000),
        });
        results.webhook = { ok: res.ok, status: res.status };
      } catch (err) {
        results.webhook = { ok: false, error: err?.message || String(err) };
      }
    }

    return { sent: true, results };
  }

  async function sendCustomAlert({ title = 'ALERTA', body = '', throttleKey = '', cooldownMs = 5 * 60_000, force = false } = {}) {
    const cfg = getConfig();
    const now = Date.now();
    if (!force && throttleKey && alertThrottle.has(throttleKey) && now - alertThrottle.get(throttleKey) < cooldownMs) {
      return { sent: false, reason: 'throttled' };
    }
    if (throttleKey) alertThrottle.set(throttleKey, now);

    const text = `*[DISPATCH · ${title}]*\n${body}`.trim();
    const results = { whatsapp: null, webhook: null };

    if (cfg.alertWhatsappPhone && waManager) {
      try {
        results.whatsapp = await waManager.sendText(ADMIN_WORKSPACE_ID, cfg.alertWhatsappPhone, text, '');
      } catch (err) {
        results.whatsapp = { ok: false, error: err?.message || String(err) };
      }
    }
    if (cfg.alertWebhookUrl && isSafeOutboundWebhookUrl(cfg.alertWebhookUrl)) {
      try {
        const isDiscord = /discord(app)?\.com\/api\/webhooks\//i.test(cfg.alertWebhookUrl);
        const payload = isDiscord
          ? { content: text.replace(/\*/g, '**') }
          : { service: 'dispatch-finance-sentinel', title, summary: text };
        const res = await fetch(cfg.alertWebhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(4000),
        });
        results.webhook = { ok: res.ok, status: res.status };
      } catch (err) {
        results.webhook = { ok: false, error: err?.message || String(err) };
      }
    }
    return { sent: true, results };
  }

  function recordEvent(req, details = {}) {
    const ip = details.ip || extractClientIp(req);
    const cached = store.getIpIntelCache(ip);
    const cfCountry = trustedCfCountry(req);
    const extraHeaders = details.headersExtra && typeof details.headersExtra === 'object' ? details.headersExtra : {};
    const event = store.insertSecurityEvent({
      category: details.category || 'probe',
      severity: details.severity || 'medium',
      ruleId: details.ruleId || 'EVENT',
      score: details.score ?? 50,
      ip,
      forwardedFor: req ? String(req.headers['x-forwarded-for'] || '') : '',
      method: req ? req.method : (details.method || ''),
      path: details.path || (req ? String(req.originalUrl || req.url || '') : ''),
      userAgent: req ? String(req.headers['user-agent'] || '') : (details.userAgent || ''),
      referer: req ? String(req.headers.referer || '') : '',
      acceptLang: req ? String(req.headers['accept-language'] || '') : '',
      country: cached?.country || cfCountry || (isPrivateOrLocalIp(ip) ? 'Local' : ''),
      region: cached?.region || '',
      city: cached?.city || '',
      isp: cached?.isp || '',
      asn: cached?.asn || '',
      isProxy: Boolean(cached?.isProxy),
      workspaceId: details.workspaceId || '',
      userEmail: details.userEmail || '',
      payloadSnippet: details.payloadSnippet || '',
      headers: { ...(req ? collectForensicHeaders(req) : {}), ...extraHeaders },
      actionTaken: details.actionTaken || 'logged',
      acknowledged: details.acknowledged ?? (SEVERITY_RANK[details.severity || 'medium'] < 3),
    });

    if (!cached) enrichIpAsync(ip);
    if (event && !details.suppressExternalAlert) {
      sendExternalAlert(event).catch(() => {});
    }
    return event;
  }

  function checkRateLimit(bucket, ip, maxRequests, windowMs) {
    const key = `${bucket}:${ip}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const arr = (rateWindows.get(key) || []).filter((t) => t > cutoff);
    arr.push(now);
    rateWindows.set(key, arr);
    return { allowed: arr.length <= maxRequests, count: arr.length, remaining: Math.max(0, maxRequests - arr.length) };
  }

  function checkCanaryKey(req, rawKey) {
    const clean = String(rawKey || '').trim();
    if (!clean) return null;
    const canary = store.matchCanaryToken(clean);
    if (!canary) return null;
    const ip = extractClientIp(req);
    const cfg = getConfig();
    store.recordCanaryHit(canary.id, ip);

    let actionTaken = 'blocked';
    if (cfg.honeypotAutoBan && !isProtectedIp(ip)) {
      actionTaken = 'auto_banned';
      const cached = store.getIpIntelCache(ip);
      const geoSummary = cached ? [cached.country, cached.city, cached.isp].filter(Boolean).join(' · ') : '';
      store.upsertIpBan({
        ip,
        reason: `Chave isca (Canary Token) acionada: ${canary.label}`,
        ruleId: 'CANARY_TOKEN_TRIGGERED',
        source: 'auto',
        score: 100,
        durationHours: cfg.honeypotBanHours,
        geoSummary,
      });
    }
    recordEvent(req, {
      category: 'canary',
      severity: 'critical',
      ruleId: 'CANARY_TOKEN_TRIGGERED',
      score: 100,
      ip,
      payloadSnippet: `Chave isca "${canary.label}" usada em ${req.method} ${req.path}`,
      actionTaken,
    });
    return canary;
  }

  function checkSessionHijack(req, ctx) {
    const cfg = getConfig();
    if (!cfg.antiHijackEnabled || !ctx || ctx.authType !== 'session' || !ctx.sessionMeta) return { hijacked: false };
    const ip = extractClientIp(req);
    if (isProtectedIp(ip)) return { hijacked: false };

    const initIp = ctx.sessionMeta.initialIp || '';
    const initUa = ctx.sessionMeta.uaFamily || '';
    const curUa = extractUaFamily(req.headers['user-agent'] || '');
    const initCountry = String(ctx.sessionMeta.initialCountry || '').toUpperCase();
    const cachedGeo = store.getIpIntelCache(ip);
    const curCountry = String(trustedCfCountry(req) || cachedGeo?.countryCode || cachedGeo?.country || '').toUpperCase();

    const ipChanged = Boolean(initIp && ip && initIp !== ip);
    const uaChanged = Boolean(initUa && curUa && initUa !== curUa);
    const countryChanged = Boolean(initCountry && curCountry && initCountry !== 'LOCAL' && curCountry !== 'LOCAL' && initCountry !== curCountry);

    if (ipChanged && (uaChanged || countryChanged)) {
      store.revokeSessionByHash(ctx.sessionHash);
      recordEvent(req, {
        category: 'hijack',
        severity: 'critical',
        ruleId: 'SESSION_HIJACK_DETECTED',
        score: 100,
        ip,
        workspaceId: ctx.workspace?.id || '',
        userEmail: ctx.user?.email || '',
        payloadSnippet: `Cookie usado de outro ambiente: origem ${initIp} (${initCountry || '?'}/${initUa}) -> atual ${ip} (${curCountry || '?'}/${curUa})`,
        actionTaken: 'revoked',
      });
      return { hijacked: true };
    }
    return { hijacked: false };
  }

  function checkAdminAccessGate(req, userEmail = '') {
    const cfg = getConfig();
    const ip = extractClientIp(req);
    if (isProtectedIp(ip)) return { allowed: true };

    if (cfg.adminWhitelistOnly) {
      recordEvent(req, {
        category: 'auth_fail',
        severity: 'high',
        ruleId: 'ADMIN_WHITELIST_BLOCK',
        score: 85,
        ip,
        userEmail,
        payloadSnippet: `Tentativa de acesso Admin bloqueada pela trava de Whitelist (${ip})`,
        actionTaken: 'blocked',
      });
      return { allowed: false, error: 'Acesso Admin restrito aos IPs autorizados na Whitelist.' };
    }

    const allowedList = String(cfg.adminAllowedCountries || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
    if (allowedList.length) {
      const cached = store.getIpIntelCache(ip);
      const cc = String(trustedCfCountry(req) || cached?.countryCode || '').trim().toUpperCase();
      if (cc && cc.length === 2 && !allowedList.includes(cc)) {
        recordEvent(req, {
          category: 'auth_fail',
          severity: 'high',
          ruleId: 'ADMIN_GEO_BLOCK',
          score: 85,
          ip,
          userEmail,
          payloadSnippet: `Tentativa de acesso Admin fora dos países permitidos (${cc} não está em ${allowedList.join(',')})`,
          actionTaken: 'blocked',
        });
        return { allowed: false, error: 'Acesso Admin bloqueado para esta região geográfica.' };
      }
    }
    return { allowed: true };
  }

  function recordAuthFailure(req, { ruleId = 'LOGIN_FAIL', userEmail = '', payloadSnippet = '' } = {}) {
    const ip = extractClientIp(req);
    const cfg = getConfig();
    const now = Date.now();
    const cutoff = now - 10 * 60_000;
    const arr = (failWindows.get(ip) || []).filter((t) => t > cutoff);
    arr.push(now);
    failWindows.set(ip, arr);

    const protectedIp = isProtectedIp(ip);
    const hitLimit = arr.length >= cfg.bruteForceMaxFails;
    let actionTaken = 'logged';
    let severity = arr.length >= 3 ? 'medium' : 'low';
    let finalRule = ruleId;

    if (hitLimit && !protectedIp) {
      finalRule = ruleId === 'KEY_FAIL' ? 'KEY_SPRAY_BAN' : 'BRUTE_FORCE_BAN';
      severity = 'high';
      actionTaken = 'auto_banned';
      const cached = store.getIpIntelCache(ip);
      const geoSummary = cached ? [cached.country, cached.city, cached.isp].filter(Boolean).join(' · ') : '';
      store.upsertIpBan({
        ip,
        reason: `Bloqueio automático após ${arr.length} tentativas inválidas em 10 min (${finalRule})`,
        ruleId: finalRule,
        source: 'auto',
        score: 90,
        durationHours: cfg.bruteForceBanHours,
        geoSummary,
      });
    } else if (hitLimit && protectedIp) {
      severity = 'medium';
      actionTaken = 'whitelisted_warn';
    }

    const ev = recordEvent(req, {
      category: 'auth_fail',
      severity,
      ruleId: finalRule,
      score: hitLimit ? 90 : Math.min(75, arr.length * 15),
      ip,
      userEmail,
      payloadSnippet,
      actionTaken,
    });

    return {
      attempts: arr.length,
      maxFails: cfg.bruteForceMaxFails,
      banned: actionTaken === 'auto_banned',
      remainingAttempts: Math.max(0, cfg.bruteForceMaxFails - arr.length),
      event: ev,
    };
  }

  function clearAuthFailures(ip) {
    failWindows.delete(normalizeIp(ip));
  }

  // ---- Express Middlewares ----
  function headersMiddleware(req, res, next) {
    res.removeHeader('X-Powered-By');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    // Allow microphone on same-origin ONLY so the PTT audio recorder works cleanly inside Dispatch
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'"
    );
    const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
    if (isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    return next();
  }

  function banGateMiddleware(req, res, next) {
    const ip = extractClientIp(req);
    if ((req.path === '/health' || req.path === '/v1/health') && isPrivateOrLocalIp(ip)) {
      return next();
    }
    if (isProtectedIp(ip)) return next();

    const ban = store.getIpBan(ip);
    if (!ban) return next();

    const hitRate = checkRateLimit('ban_log', ip, 1, 60_000);
    if (hitRate.allowed) {
      recordEvent(req, {
        category: 'ban',
        severity: 'low',
        ruleId: 'BANNED_IP_BLOCKED',
        score: 80,
        ip,
        actionTaken: 'blocked',
        suppressExternalAlert: true,
      });
    }
    return res.status(403).json({ ok: false, error: 'Acesso temporariamente indisponível.' });
  }

  function honeypotAndSensorMiddleware(req, res, next) {
    const ip = extractClientIp(req);
    const cfg = getConfig();
    const p = String(req.path || '/');

    if ((p === '/health' || p === '/v1/health') && isPrivateOrLocalIp(ip)) return next();

    // 0. Interactive Decoy Admin Trap (captures machine fingerprint + entered credentials before banning)
    if (cfg.honeypotEnabled && cfg.interactiveTrapEnabled && req.method === 'GET' && INTERACTIVE_DECOY_PATHS.test(p)) {
      const canaries = store.listCanaryTokens();
      const firstCanary = canaries[0]?.token || '';
      recordEvent(req, {
        category: 'honeypot',
        severity: 'high',
        ruleId: 'DECOY_PANEL_OPEN',
        score: 90,
        ip,
        payloadSnippet: `Visitante abriu falso painel admin: ${p}`,
        actionTaken: 'decoy_served',
      });
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).type('text/html; charset=utf-8').send(buildDecoyAdminHtml(firstCanary));
    }

    // 1. Check Classic Honeypot Paths
    if (cfg.honeypotEnabled) {
      const trap = matchHoneypotPath(p);
      if (trap) {
        const protectedIp = isProtectedIp(ip);
        let actionTaken = 'tarpit';
        if (cfg.honeypotAutoBan && !protectedIp) {
          actionTaken = 'auto_banned';
          const cached = store.getIpIntelCache(ip);
          const geoSummary = cached ? [cached.country, cached.city, cached.isp].filter(Boolean).join(' · ') : '';
          store.upsertIpBan({
            ip,
            reason: `Ratoeira acionada: ${trap.label} (${p})`,
            ruleId: trap.id,
            source: 'auto',
            score: trap.score,
            durationHours: cfg.honeypotBanHours,
            geoSummary,
          });
        }
        recordEvent(req, {
          category: 'honeypot',
          severity: trap.severity,
          ruleId: trap.id,
          score: trap.score,
          ip,
          payloadSnippet: `${req.method} ${String(req.originalUrl || p).slice(0, 320)}`,
          actionTaken,
        });

        const delay = Math.min(3500, Math.max(0, Number(cfg.honeypotTarpitMs || 0)));
        const respondDecoy = () => {
          res.status(404).type('text/plain').send('Not Found');
        };
        if (delay > 0) setTimeout(respondDecoy, delay);
        else respondDecoy();
        return;
      }
    }

    // 2. Check Attack Payloads (skip media/message/decoy-telemetry/split bodies to avoid false positives)
    const skipBodyRoutes = /^\/v1\/(messages|campaign\/|templates|bases|panel-config|ai\/|webhooks\/|billing\/|admin\/master-ai|admin\/backups|admin\/ops-alerts|admin\/billing|auth\/forgot-password|auth\/reset-password|media\/|decoy\/telemetry|split\/|whatsapp\/simulate-reply|whatsapp\/channels\/|whatsapp\/test-self)/i.test(p);
    const probe = detectAttackPayload(req, { inspectBody: !skipBodyRoutes });
    if (probe) {
      const protectedIp = isProtectedIp(ip);
      let actionTaken = 'blocked';
      if (cfg.honeypotAutoBan && !protectedIp && probe.score >= 90) {
        actionTaken = 'auto_banned';
        const cached = store.getIpIntelCache(ip);
        const geoSummary = cached ? [cached.country, cached.city, cached.isp].filter(Boolean).join(' · ') : '';
        store.upsertIpBan({
          ip,
          reason: `Sensor de ataque: ${probe.label}`,
          ruleId: probe.id,
          source: 'auto',
          score: probe.score,
          durationHours: cfg.honeypotBanHours,
          geoSummary,
        });
      }
      recordEvent(req, {
        category: 'probe',
        severity: probe.severity,
        ruleId: probe.id,
        score: probe.score,
        ip,
        payloadSnippet: probe.snippet,
        actionTaken,
      });
      return res.status(403).json({ ok: false, error: 'Requisição bloqueada pela política de segurança.' });
    }

    return next();
  }

  const gcTimer = setInterval(() => {
    const cutoff = Date.now() - 15 * 60_000;
    for (const [k, arr] of failWindows) {
      const kept = arr.filter((t) => t > cutoff);
      if (!kept.length) failWindows.delete(k);
      else failWindows.set(k, kept);
    }
    for (const [k, arr] of rateWindows) {
      const kept = arr.filter((t) => t > cutoff);
      if (!kept.length) rateWindows.delete(k);
      else rateWindows.set(k, kept);
    }
    for (const [k, ts] of alertThrottle) {
      if (Date.now() - ts > 15 * 60_000) alertThrottle.delete(k);
    }
  }, 5 * 60_000);
  if (typeof gcTimer.unref === 'function') gcTimer.unref();

  return {
    getConfig,
    saveConfig,
    isProtectedIp,
    extractClientIp,
    parseDeviceLabel,
    extractUaFamily,
    enrichIpAsync,
    sendExternalAlert,
    sendCustomAlert,
    recordEvent,
    checkRateLimit,
    checkCanaryKey,
    checkSessionHijack,
    checkAdminAccessGate,
    recordAuthFailure,
    clearAuthFailures,
    headersMiddleware,
    banGateMiddleware,
    honeypotAndSensorMiddleware,
    shutdown: () => clearInterval(gcTimer),
  };
}
