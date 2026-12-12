// language: Node 22+ ESM | Defensive Perimeter Engine: Hardening Headers, Rate Limit, Honeypot Traps, Payload Sensor, Geo Intel & Alerts
import { ADMIN_WORKSPACE_ID } from './db.js';

export const DEFAULT_SECURITY_CONFIG = {
  honeypotEnabled: true,
  honeypotAutoBan: true,
  honeypotBanHours: 168,
  honeypotTarpitMs: 950,
  bruteForceMaxFails: 5,
  bruteForceBanHours: 24,
  allowWebKeyLogin: true,
  lockdownMode: false,
  alertWhatsappPhone: '',
  alertWebhookUrl: '',
  alertMinSeverity: 'high',
};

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
      || /^\/(server|db|security|wa-manager|webhooks|whatsapp|personalizer)\.js$/i.test(p)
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
  '/.env · /.env.production · /.git/config',
  '/config.json · /KEY.txt · /dispatch.db · /backup.sql',
  '/server.js · /package.json · /Dockerfile',
  '/wp-login.php · /wp-admin · /phpmyadmin · /admin.php',
  '/shell.php · /cmd.php · /xmlrpc.php · /cgi-bin/*',
  '/api/admin · /api/debug · /v1/internal/keys · /swagger.json',
  'Campo fantasma anti-bot (company_code) no formulário de Login',
  'Sensor de payload: SQLi · XSS · Path Traversal · JNDI · Proto Pollution',
];

const SEVERITY_RANK = { info: 0, low: 1, medium: 2, high: 3, critical: 4 };

export function normalizeIp(raw) {
  let s = String(raw || '').trim();
  if (!s) return '0.0.0.0';
  if (s.includes(',')) s = s.split(',')[0].trim();
  if (s.startsWith('::ffff:')) s = s.slice(7);
  if (s === '::1') return '127.0.0.1';
  // Strip port if IPv4:port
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

export function extractClientIp(req) {
  const candidates = [
    req.headers['cf-connecting-ip'],
    req.headers['true-client-ip'],
    req.headers['x-real-ip'],
    req.headers['x-forwarded-for'],
    req.ip,
    req.socket?.remoteAddress,
  ];
  for (const c of candidates) {
    if (!c) continue;
    const parts = String(c).split(',').map((x) => normalizeIp(x)).filter(Boolean);
    const pub = parts.find((p) => p && !isPrivateOrLocalIp(p));
    if (pub) return pub;
  }
  for (const c of candidates) {
    if (!c) continue;
    const norm = normalizeIp(c);
    if (norm && norm !== '0.0.0.0') return norm;
  }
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
      serialized = JSON.stringify(safeClone).slice(0, 3000);
    } catch {}
    const bodyHit = checkText(serialized, 'BODY');
    if (bodyHit) return bodyHit;
  }

  return null;
}

export function createSecurityEngine({ store, waManager }) {
  // In-memory sliding windows (auto-cleaned)
  const failWindows = new Map();       // ip -> [timestamps]
  const rateWindows = new Map();       // bucketKey -> [timestamps]
  const alertThrottle = new Map();     // ip:ruleId -> lastSentMs
  const geoInFlight = new Set();

  function getConfig() {
    const saved = store.platformGet('security_config')?.value;
    return { ...DEFAULT_SECURITY_CONFIG, ...(saved && typeof saved === 'object' ? saved : {}) };
  }

  function saveConfig(patch = {}) {
    const cur = getConfig();
    const next = {
      honeypotEnabled: patch.honeypotEnabled !== undefined ? Boolean(patch.honeypotEnabled) : cur.honeypotEnabled,
      honeypotAutoBan: patch.honeypotAutoBan !== undefined ? Boolean(patch.honeypotAutoBan) : cur.honeypotAutoBan,
      honeypotBanHours: patch.honeypotBanHours !== undefined ? Math.max(0, Math.min(8760, Number(patch.honeypotBanHours) || 0)) : cur.honeypotBanHours,
      honeypotTarpitMs: patch.honeypotTarpitMs !== undefined ? Math.max(0, Math.min(4000, Number(patch.honeypotTarpitMs) || 0)) : cur.honeypotTarpitMs,
      bruteForceMaxFails: patch.bruteForceMaxFails !== undefined ? Math.max(3, Math.min(50, Number(patch.bruteForceMaxFails) || 5)) : cur.bruteForceMaxFails,
      bruteForceBanHours: patch.bruteForceBanHours !== undefined ? Math.max(1, Math.min(8760, Number(patch.bruteForceBanHours) || 24)) : cur.bruteForceBanHours,
      allowWebKeyLogin: patch.allowWebKeyLogin !== undefined ? Boolean(patch.allowWebKeyLogin) : cur.allowWebKeyLogin,
      lockdownMode: patch.lockdownMode !== undefined ? Boolean(patch.lockdownMode) : cur.lockdownMode,
      alertWhatsappPhone: patch.alertWhatsappPhone !== undefined ? String(patch.alertWhatsappPhone || '').replace(/\D/g, '').slice(0, 20) : cur.alertWhatsappPhone,
      alertWebhookUrl: patch.alertWebhookUrl !== undefined ? String(patch.alertWebhookUrl || '').trim().slice(0, 400) : cur.alertWebhookUrl,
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
      `🚨 *DISPATCH · ALERTA DE SEGURANÇA*`,
      `• Severidade: *${String(event.severity || 'high').toUpperCase()}* (${event.ruleId})`,
      `• IP: \`${event.ip}\` (${geoStr})`,
      `• Alvo: ${event.method || 'GET'} ${event.path || '/'}`,
      `• Ação: ${event.actionTaken || 'logged'}`,
      event.userEmail ? `• Conta/Alvo: ${event.userEmail}` : null,
      event.payloadSnippet ? `• Amostra: ${event.payloadSnippet.slice(0, 140)}` : null,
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

    if (cfg.alertWebhookUrl && /^https?:\/\//i.test(cfg.alertWebhookUrl)) {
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

  function recordEvent(req, details = {}) {
    const ip = details.ip || extractClientIp(req);
    const cached = store.getIpIntelCache(ip);
    const cfCountry = req ? String(req.headers['cf-ipcountry'] || '') : '';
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
      headers: req ? collectForensicHeaders(req) : {},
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
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'"
    );
    const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
    if (isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    return next();
  }

  function banGateMiddleware(req, res, next) {
    // Allow internal localhost healthcheck probes from Docker/Coolify
    const ip = extractClientIp(req);
    if ((req.path === '/health' || req.path === '/v1/health') && isPrivateOrLocalIp(ip)) {
      return next();
    }
    if (isProtectedIp(ip)) return next();

    const ban = store.getIpBan(ip);
    if (!ban) return next();

    // Throttle ban hit logs to avoid flooding DB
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

    // Never interfere with internal healthcheck
    if ((p === '/health' || p === '/v1/health') && isPrivateOrLocalIp(ip)) return next();

    // 1. Check Honeypot / Canary Decoy Paths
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
        if (delay > 0) {
          setTimeout(respondDecoy, delay);
        } else {
          respondDecoy();
        }
        return;
      }
    }

    // 2. Check Attack Payloads (skip normal authenticated message bodies to avoid false positives)
    const skipBodyRoutes = /^\/v1\/(messages|campaign\/|templates|bases|panel-config|ai\/|webhooks\/in\/|admin\/master-ai)/i.test(p);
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

  // Periodic memory cleanup for rate/fail maps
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
    enrichIpAsync,
    sendExternalAlert,
    recordEvent,
    checkRateLimit,
    recordAuthFailure,
    clearAuthFailures,
    headersMiddleware,
    banGateMiddleware,
    honeypotAndSensorMiddleware,
    shutdown: () => clearInterval(gcTimer),
  };
}
