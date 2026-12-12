// language: Node 22+ ESM | SQLite persistence layer (node:sqlite) for multi-workspace Dispatch
import { DatabaseSync } from 'node:sqlite';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export const ADMIN_WORKSPACE_ID = 'ws_admin';
export const ADMIN_CHANNEL_ID = 'ch_admin_main';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password, storedHash) {
  try {
    const parts = String(storedHash || '').split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, hex] = parts;
    const expected = Buffer.from(hex, 'hex');
    const actual = crypto.scryptSync(String(password), salt, expected.length);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function sha256Hex(str) {
  return crypto.createHash('sha256').update(String(str)).digest('hex');
}

export function randomToken(prefix = '', bytes = 24) {
  return prefix + crypto.randomBytes(bytes).toString('hex');
}

export function currentMonthKey(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value || String(date.getUTCFullYear());
    const m = parts.find((p) => p.type === 'month')?.value || String(date.getUTCMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  } catch {
    return date.toISOString().slice(0, 7);
  }
}

export function slugify(text) {
  const s = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return s || 'conta';
}

export function createDatabase({ dataDir, legacyConfig = {} }) {
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'dispatch.db');
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      api_key TEXT UNIQUE NOT NULL,
      webhook_token TEXT UNIQUE NOT NULL,
      ai_mode TEXT NOT NULL DEFAULT 'included',
      ai_monthly_quota INTEGER NOT NULL DEFAULT 2000,
      ai_used_month TEXT NOT NULL DEFAULT '',
      ai_used_count INTEGER NOT NULL DEFAULT 0,
      max_channels INTEGER NOT NULL DEFAULT 1,
      webhook_auto_enabled INTEGER NOT NULL DEFAULT 0,
      webhook_auto_pos_venda INTEGER NOT NULL DEFAULT 0,
      webhook_delay_min INTEGER NOT NULL DEFAULT 15,
      webhook_window_start TEXT NOT NULL DEFAULT '08:00',
      webhook_window_end TEXT NOT NULL DEFAULT '21:00',
      webhook_ai_enabled INTEGER NOT NULL DEFAULT 0,
      webhook_ai_tone TEXT NOT NULL DEFAULT 'natural',
      webhook_ai_instruction TEXT NOT NULL DEFAULT '',
      webhook_cooldown_hours INTEGER NOT NULL DEFAULT 24,
      phone_prefix TEXT NOT NULL DEFAULT '55',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'client',
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspace_kv (
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (workspace_id, key)
    );

    CREATE TABLE IF NOT EXISTS platform_config (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      auth_rel_dir TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contact_lists (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '',
      default_occasion TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      list_id TEXT NOT NULL REFERENCES contact_lists(id) ON DELETE CASCADE,
      phone TEXT NOT NULL,
      raw_phone TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      occasion TEXT NOT NULL DEFAULT '',
      obs TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      vars_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      UNIQUE(workspace_id, list_id, phone)
    );

    CREATE TABLE IF NOT EXISTS blacklist (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      phone TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT 'opt_out',
      created_at TEXT NOT NULL,
      UNIQUE(workspace_id, phone)
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      channel_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'running',
      message TEXT NOT NULL DEFAULT '',
      occasion_templates_json TEXT NOT NULL DEFAULT '{}',
      interval_sec INTEGER NOT NULL DEFAULT 60,
      interval_max_sec INTEGER NOT NULL DEFAULT 60,
      ai_json TEXT NOT NULL DEFAULT '{}',
      total INTEGER NOT NULL DEFAULT 0,
      sent INTEGER NOT NULL DEFAULT 0,
      failed INTEGER NOT NULL DEFAULT 0,
      current_index INTEGER NOT NULL DEFAULT 0,
      next_send_at TEXT NOT NULL DEFAULT '',
      last_phone TEXT NOT NULL DEFAULT '',
      last_ok INTEGER DEFAULT NULL,
      last_at TEXT NOT NULL DEFAULT '',
      last_error TEXT NOT NULL DEFAULT '',
      started_at TEXT NOT NULL,
      finished_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS campaign_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      raw TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      valid INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL DEFAULT '',
      occasion TEXT NOT NULL DEFAULT '',
      obs TEXT NOT NULL DEFAULT '',
      vars_json TEXT NOT NULL DEFAULT '{}',
      base_message TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'base',
      status TEXT NOT NULL DEFAULT 'queued',
      at TEXT NOT NULL DEFAULT '',
      error TEXT NOT NULL DEFAULT '',
      ai_error TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS webhook_events (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      source TEXT NOT NULL DEFAULT 'generic',
      event_type TEXT NOT NULL DEFAULT '',
      occasion TEXT NOT NULL DEFAULT 'geral',
      phone TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      order_ref TEXT NOT NULL DEFAULT '',
      amount TEXT NOT NULL DEFAULT '',
      vars_json TEXT NOT NULL DEFAULT '{}',
      raw_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'inbox',
      scheduled_for TEXT NOT NULL DEFAULT '',
      attempts INTEGER NOT NULL DEFAULT 0,
      sent_at TEXT NOT NULL DEFAULT '',
      sent_message TEXT NOT NULL DEFAULT '',
      error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS send_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      channel_id TEXT NOT NULL DEFAULT '',
      at TEXT NOT NULL,
      phone TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      occasion TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'base',
      ok INTEGER NOT NULL,
      status INTEGER NOT NULL DEFAULT 0,
      response TEXT NOT NULL DEFAULT '',
      mode TEXT NOT NULL DEFAULT 'manual',
      provider TEXT NOT NULL DEFAULT 'whatsapp'
    );

    CREATE INDEX IF NOT EXISTS idx_logs_ws_at ON send_logs(workspace_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_logs_ws_phone ON send_logs(workspace_id, phone, ok);
    CREATE INDEX IF NOT EXISTS idx_camp_ws ON campaigns(workspace_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_citems_camp ON campaign_items(campaign_id, seq);
    CREATE INDEX IF NOT EXISTS idx_wh_ws_created ON webhook_events(workspace_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_wh_sched ON webhook_events(status, scheduled_for);
    CREATE INDEX IF NOT EXISTS idx_contacts_list ON contacts(workspace_id, list_id);
    CREATE INDEX IF NOT EXISTS idx_blacklist_ws ON blacklist(workspace_id, phone);

    CREATE TABLE IF NOT EXISTS security_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'probe',
      severity TEXT NOT NULL DEFAULT 'medium',
      rule_id TEXT NOT NULL DEFAULT '',
      score INTEGER NOT NULL DEFAULT 0,
      ip TEXT NOT NULL DEFAULT '',
      forwarded_for TEXT NOT NULL DEFAULT '',
      method TEXT NOT NULL DEFAULT '',
      path TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      referer TEXT NOT NULL DEFAULT '',
      accept_lang TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      isp TEXT NOT NULL DEFAULT '',
      asn TEXT NOT NULL DEFAULT '',
      is_proxy INTEGER NOT NULL DEFAULT 0,
      workspace_id TEXT NOT NULL DEFAULT '',
      user_email TEXT NOT NULL DEFAULT '',
      payload_snippet TEXT NOT NULL DEFAULT '',
      headers_json TEXT NOT NULL DEFAULT '{}',
      action_taken TEXT NOT NULL DEFAULT 'logged',
      acknowledged INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS ip_bans (
      ip TEXT PRIMARY KEY,
      reason TEXT NOT NULL DEFAULT '',
      rule_id TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'auto',
      hits INTEGER NOT NULL DEFAULT 1,
      score INTEGER NOT NULL DEFAULT 100,
      expires_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      geo_summary TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS ip_whitelist (
      ip TEXT PRIMARY KEY,
      label TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ip_intel_cache (
      ip TEXT PRIMARY KEY,
      country TEXT NOT NULL DEFAULT '',
      country_code TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      isp TEXT NOT NULL DEFAULT '',
      org TEXT NOT NULL DEFAULT '',
      asn TEXT NOT NULL DEFAULT '',
      is_proxy INTEGER NOT NULL DEFAULT 0,
      fetched_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sec_events_at ON security_events(id DESC);
    CREATE INDEX IF NOT EXISTS idx_sec_events_ip ON security_events(ip, id DESC);
    CREATE INDEX IF NOT EXISTS idx_sec_events_sev ON security_events(severity, acknowledged, id DESC);
    CREATE INDEX IF NOT EXISTS idx_sec_events_cat ON security_events(category, id DESC);
  `);

  // Safe schema migrations for existing SQLite databases (preserves live sessions & data)
  {
    const sessionCols = new Set(db.prepare('PRAGMA table_info(sessions)').all().map((c) => c.name));
    const addSessionCol = (col, ddl) => {
      if (!sessionCols.has(col)) {
        try { db.exec(`ALTER TABLE sessions ADD COLUMN ${ddl}`); } catch {}
      }
    };
    addSessionCol('ip', "ip TEXT NOT NULL DEFAULT ''");
    addSessionCol('user_agent', "user_agent TEXT NOT NULL DEFAULT ''");
    addSessionCol('device_label', "device_label TEXT NOT NULL DEFAULT ''");
    addSessionCol('auth_method', "auth_method TEXT NOT NULL DEFAULT 'password'");
    addSessionCol('last_seen_at', "last_seen_at TEXT NOT NULL DEFAULT ''");
  }

  function kvGet(workspaceId, key) {
    const row = db
      .prepare('SELECT value_json, updated_at FROM workspace_kv WHERE workspace_id = ? AND key = ?')
      .get(workspaceId, key);
    if (!row) return null;
    try {
      return { value: JSON.parse(row.value_json), updatedAt: row.updated_at };
    } catch {
      return null;
    }
  }

  function kvSet(workspaceId, key, value) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO workspace_kv (workspace_id, key, value_json, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(workspace_id, key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
    `).run(workspaceId, key, JSON.stringify(value), now);
    return now;
  }

  function kvDelete(workspaceId, key) {
    db.prepare('DELETE FROM workspace_kv WHERE workspace_id = ? AND key = ?').run(workspaceId, key);
  }

  function platformGet(key) {
    const row = db.prepare('SELECT value_json, updated_at FROM platform_config WHERE key = ?').get(key);
    if (!row) return null;
    try {
      return { value: JSON.parse(row.value_json), updatedAt: row.updated_at };
    } catch {
      return null;
    }
  }

  function platformSet(key, value) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO platform_config (key, value_json, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
    `).run(key, JSON.stringify(value), now);
    return now;
  }

  function platformDelete(key) {
    db.prepare('DELETE FROM platform_config WHERE key = ?').run(key);
  }

  // ---- Bootstrap Admin Workspace, Admin User & Migrate Legacy Files ----
  function bootstrap() {
    const now = new Date().toISOString();
    const envApiKey = String(process.env.DISPATCH_API_KEY || '').trim();
    const fallbackKey =
      (Array.isArray(legacyConfig.apiKeys) && String(legacyConfig.apiKeys[0] || '').trim()) ||
      randomToken('dsp_', 20);
    const adminApiKey = envApiKey || fallbackKey;
    const prefix = String(process.env.PHONE_PREFIX || legacyConfig.phoneCountryPrefix || '55').trim() || '55';

    let adminWs = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(ADMIN_WORKSPACE_ID);
    if (!adminWs) {
      db.prepare(`
        INSERT INTO workspaces (
          id, name, slug, status, api_key, webhook_token,
          ai_mode, ai_monthly_quota, ai_used_month, ai_used_count,
          max_channels, phone_prefix, created_at
        ) VALUES (?, ?, ?, 'active', ?, ?, 'included', 0, ?, 0, 5, ?, ?)
      `).run(
        ADMIN_WORKSPACE_ID,
        'Admin · Principal',
        'admin',
        adminApiKey,
        randomToken('whk_', 18),
        currentMonthKey(),
        prefix,
        now
      );
      adminWs = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(ADMIN_WORKSPACE_ID);
    } else if (envApiKey && adminWs.api_key !== envApiKey) {
      // Keep env DISPATCH_API_KEY synchronized on admin workspace
      try {
        db.prepare('UPDATE workspaces SET api_key = ? WHERE id = ?').run(envApiKey, ADMIN_WORKSPACE_ID);
      } catch {}
    }

    // Ensure default WhatsApp channel maps directly to /app/data/wa-auth (preserves live WA session!)
    const adminCh = db.prepare('SELECT id FROM channels WHERE id = ?').get(ADMIN_CHANNEL_ID);
    if (!adminCh) {
      db.prepare(`
        INSERT INTO channels (id, workspace_id, label, auth_rel_dir, is_default, created_at)
        VALUES (?, ?, 'Principal', 'wa-auth', 1, ?)
      `).run(ADMIN_CHANNEL_ID, ADMIN_WORKSPACE_ID, now);
    }

    // Seed initial admin user if no admin exists yet
    const adminEmail = String(process.env.ADMIN_EMAIL || 'admin@yubabahub.online').trim().toLowerCase();
    const envPass = String(process.env.ADMIN_PASSWORD || '').trim();
    const existingAdmin = db.prepare("SELECT * FROM users WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1").get();
    let bootstrapCredentials = null;

    if (!existingAdmin) {
      const initialPassword = envPass || 'Dispatch@2026!';
      db.prepare(`
        INSERT INTO users (id, workspace_id, email, name, role, password_hash, active, created_at)
        VALUES (?, ?, ?, 'Administrador', 'admin', ?, 1, ?)
      `).run('usr_admin', ADMIN_WORKSPACE_ID, adminEmail, hashPassword(initialPassword), now);
      bootstrapCredentials = { email: adminEmail, generatedDefault: !envPass };
    } else if (process.env.ADMIN_FORCE_RESET === '1' && envPass) {
      db.prepare('UPDATE users SET email = ?, password_hash = ?, active = 1 WHERE id = ?').run(
        adminEmail,
        hashPassword(envPass),
        existingAdmin.id
      );
    }

    // One-time migration of legacy JSON / JSONL files into ws_admin
    const migrated = platformGet('legacy_migrated_v2');
    if (!migrated) {
      const tryImportJson = (filename, kvKey, extractFn = (v) => v) => {
        const p = path.join(dataDir, filename);
        if (!fs.existsSync(p) || kvGet(ADMIN_WORKSPACE_ID, kvKey)) return;
        try {
          const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
          if (parsed && typeof parsed === 'object') {
            kvSet(ADMIN_WORKSPACE_ID, kvKey, extractFn(parsed));
          }
        } catch {}
      };

      tryImportJson('panel-theme.json', 'panel_theme');
      tryImportJson('occasion-templates.json', 'templates');
      tryImportJson('ai-config.json', 'ai_config');
      tryImportJson('tracking-config.json', 'tracking_config');

      const logFile = path.join(dataDir, 'sends.jsonl');
      if (fs.existsSync(logFile)) {
        const existingLogCount = db
          .prepare('SELECT COUNT(*) AS n FROM send_logs WHERE workspace_id = ?')
          .get(ADMIN_WORKSPACE_ID)?.n || 0;
        if (existingLogCount === 0) {
          try {
            const lines = fs.readFileSync(logFile, 'utf8').split(/\r?\n/).filter(Boolean).slice(-1000);
            const insertLog = db.prepare(`
              INSERT INTO send_logs (workspace_id, channel_id, at, phone, name, occasion, message, source, ok, status, response, mode, provider)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);
            for (const line of lines) {
              let e = null;
              try { e = JSON.parse(line); } catch { continue; }
              if (!e || !e.phone) continue;
              insertLog.run(
                ADMIN_WORKSPACE_ID,
                ADMIN_CHANNEL_ID,
                String(e.at || now),
                String(e.phone || ''),
                String(e.name || ''),
                String(e.occasion || ''),
                String(e.message || ''),
                String(e.source || 'base'),
                e.ok ? 1 : 0,
                Number(e.status || 0),
                String(e.response || '').slice(0, 2000),
                String(e.mode || 'manual'),
                String(e.provider || 'whatsapp')
              );
            }
          } catch {}
        }
      }

      platformSet('legacy_migrated_v2', { at: now });
    }

    // Purge expired sessions on boot
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
    return { bootstrapCredentials };
  }

  const bootInfo = bootstrap();

  // ---- Auth & Sessions ----
  function createSession(user, meta = {}) {
    const rawToken = randomToken('sid_', 32);
    const tokenHash = sha256Hex(rawToken);
    const now = new Date();
    const nowIso = now.toISOString();
    const expires = new Date(now.getTime() + 30 * 24 * 3600_000).toISOString();
    db.prepare(`
      INSERT INTO sessions (token_hash, user_id, workspace_id, expires_at, created_at, ip, user_agent, device_label, auth_method, last_seen_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      tokenHash,
      user.id,
      user.workspace_id,
      expires,
      nowIso,
      String(meta.ip || '').slice(0, 64),
      String(meta.userAgent || '').slice(0, 320),
      String(meta.deviceLabel || '').slice(0, 80),
      String(meta.authMethod || 'password').slice(0, 24),
      nowIso
    );
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso, user.id);
    return { token: rawToken, tokenHash, expiresAt: expires };
  }

  function getSessionContext(rawToken, clientIp = '') {
    if (!rawToken) return null;
    const tokenHash = sha256Hex(rawToken);
    const row = db.prepare(`
      SELECT
        s.token_hash, s.expires_at, s.last_seen_at, s.ip AS session_ip, s.device_label, s.auth_method,
        u.id AS user_id, u.email, u.name AS user_name, u.role, u.active AS user_active,
        w.*
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      JOIN workspaces w ON w.id = s.workspace_id
      WHERE s.token_hash = ?
    `).get(tokenHash);
    if (!row) return null;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    if (row.expires_at < nowIso) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }
    if (!row.user_active || row.status !== 'active') return null;

    // Throttled session heartbeat update (max once per 60s)
    const lastMs = row.last_seen_at ? Date.parse(row.last_seen_at) : 0;
    if (!Number.isFinite(lastMs) || nowMs - lastMs > 60_000) {
      try {
        db.prepare('UPDATE sessions SET last_seen_at = ?, ip = CASE WHEN ? != \'\' THEN ? ELSE ip END WHERE token_hash = ?')
          .run(nowIso, String(clientIp || '').slice(0, 64), String(clientIp || '').slice(0, 64), tokenHash);
      } catch {}
    }

    return {
      authType: 'session',
      sessionHash: tokenHash,
      sessionPrefix: tokenHash.slice(0, 12),
      user: {
        id: row.user_id,
        email: row.email,
        name: row.user_name,
        role: row.role,
        workspaceId: row.id,
      },
      workspace: extractWorkspaceRow(row),
    };
  }

  function deleteSession(rawToken) {
    if (!rawToken) return;
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256Hex(rawToken));
  }

  function listActiveSessions(currentSessionHash = '') {
    const nowIso = new Date().toISOString();
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(nowIso);
    const rows = db.prepare(`
      SELECT
        s.token_hash, s.ip, s.user_agent, s.device_label, s.auth_method, s.created_at, s.last_seen_at, s.expires_at,
        u.id AS user_id, u.email, u.name AS user_name, u.role,
        w.id AS workspace_id, w.name AS workspace_name, w.status AS workspace_status
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      JOIN workspaces w ON w.id = s.workspace_id
      ORDER BY COALESCE(NULLIF(s.last_seen_at, ''), s.created_at) DESC
      LIMIT 150
    `).all();
    return rows.map((r) => ({
      id: r.token_hash.slice(0, 16),
      isCurrent: Boolean(currentSessionHash && r.token_hash === currentSessionHash),
      userId: r.user_id,
      email: r.email,
      userName: r.user_name,
      role: r.role,
      workspaceId: r.workspace_id,
      workspaceName: r.workspace_name,
      workspaceStatus: r.workspace_status,
      ip: r.ip || '',
      userAgent: r.user_agent || '',
      deviceLabel: r.device_label || 'Navegador',
      authMethod: r.auth_method || 'password',
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at || r.created_at,
      expiresAt: r.expires_at,
    }));
  }

  function revokeSessionByPrefix(prefix) {
    const clean = String(prefix || '').replace(/[^a-f0-9]/gi, '').slice(0, 32);
    if (clean.length < 8) return 0;
    const res = db.prepare('DELETE FROM sessions WHERE token_hash LIKE ?').run(`${clean}%`);
    return Number(res.changes || 0);
  }

  function revokeWorkspaceSessions(workspaceId) {
    const res = db.prepare('DELETE FROM sessions WHERE workspace_id = ?').run(workspaceId);
    return Number(res.changes || 0);
  }

  function revokeAllClientSessions() {
    const res = db.prepare(`
      DELETE FROM sessions
      WHERE user_id IN (SELECT id FROM users WHERE role != 'admin')
    `).run();
    return Number(res.changes || 0);
  }

  function revokeOtherAdminSessions(keepTokenHash) {
    if (!keepTokenHash) return 0;
    const res = db.prepare(`
      DELETE FROM sessions
      WHERE token_hash != ?
        AND user_id IN (SELECT id FROM users WHERE role = 'admin')
    `).run(keepTokenHash);
    return Number(res.changes || 0);
  }

  function getApiKeyContext(apiKey) {
    const clean = String(apiKey || '').trim();
    if (!clean) return null;
    const ws = db.prepare('SELECT * FROM workspaces WHERE api_key = ?').get(clean);
    if (!ws || ws.status !== 'active') return null;
    const owner = db
      .prepare('SELECT id, email, name, role FROM users WHERE workspace_id = ? AND active = 1 ORDER BY role ASC, created_at ASC LIMIT 1')
      .get(ws.id);
    return {
      authType: 'apikey',
      user: owner
        ? { id: owner.id, email: owner.email, name: owner.name, role: owner.role, workspaceId: ws.id }
        : { id: 'api', email: 'api@key', name: ws.name, role: ws.id === ADMIN_WORKSPACE_ID ? 'admin' : 'client', workspaceId: ws.id },
      workspace: extractWorkspaceRow(ws),
    };
  }

  function extractWorkspaceRow(r) {
    return {
      id: r.id,
      name: r.name,
      slug: r.slug,
      status: r.status,
      apiKey: r.api_key,
      webhookToken: r.webhook_token,
      aiMode: r.ai_mode,
      aiMonthlyQuota: Number(r.ai_monthly_quota || 0),
      aiUsedMonth: r.ai_used_month || '',
      aiUsedCount: Number(r.ai_used_count || 0),
      maxChannels: Number(r.max_channels || 1),
      webhookAutoEnabled: Boolean(r.webhook_auto_enabled),
      webhookAutoPosVenda: Boolean(r.webhook_auto_pos_venda),
      webhookDelayMin: Number(r.webhook_delay_min ?? 15),
      webhookWindowStart: r.webhook_window_start || '08:00',
      webhookWindowEnd: r.webhook_window_end || '21:00',
      webhookAiEnabled: Boolean(r.webhook_ai_enabled),
      webhookAiTone: r.webhook_ai_tone || 'natural',
      webhookAiInstruction: r.webhook_ai_instruction || '',
      webhookCooldownHours: Number(r.webhook_cooldown_hours ?? 24),
      phonePrefix: r.phone_prefix || '55',
      createdAt: r.created_at,
    };
  }

  function getWorkspaceById(id) {
    const row = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(id);
    return row ? extractWorkspaceRow(row) : null;
  }

  function getWorkspaceByWebhookToken(token) {
    const row = db.prepare('SELECT * FROM workspaces WHERE webhook_token = ?').get(String(token || '').trim());
    return row ? extractWorkspaceRow(row) : null;
  }

  function getUserByEmail(email) {
    return db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim().toLowerCase()) || null;
  }

  function getUserById(id) {
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id) || null;
  }

  function updateUserPassword(userId, newPassword) {
    const hash = hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, userId);
  }

  function rotateWorkspaceApiKey(workspaceId) {
    const nextKey = randomToken('dsp_', 20);
    db.prepare('UPDATE workspaces SET api_key = ? WHERE id = ?').run(nextKey, workspaceId);
    return nextKey;
  }

  function rotateWorkspaceWebhookToken(workspaceId) {
    const nextTok = randomToken('whk_', 18);
    db.prepare('UPDATE workspaces SET webhook_token = ? WHERE id = ?').run(nextTok, workspaceId);
    return nextTok;
  }

  // ---- AI Quota Accounting ----
  function getAiQuotaState(workspaceId) {
    const ws = getWorkspaceById(workspaceId);
    if (!ws) return { mode: 'disabled', quota: 0, used: 0, remaining: 0, unlimited: false, month: currentMonthKey() };
    const month = currentMonthKey();
    let used = ws.aiUsedCount;
    if (ws.aiUsedMonth !== month) {
      used = 0;
      db.prepare('UPDATE workspaces SET ai_used_month = ?, ai_used_count = 0 WHERE id = ?').run(month, workspaceId);
    }
    const unlimited = ws.aiMonthlyQuota === 0;
    const remaining = unlimited ? 999999 : Math.max(0, ws.aiMonthlyQuota - used);
    return {
      mode: ws.aiMode,
      quota: ws.aiMonthlyQuota,
      used,
      remaining,
      unlimited,
      month,
    };
  }

  function incrementAiUsage(workspaceId, delta = 1) {
    const month = currentMonthKey();
    const ws = getWorkspaceById(workspaceId);
    if (!ws) return;
    if (ws.aiUsedMonth !== month) {
      db.prepare('UPDATE workspaces SET ai_used_month = ?, ai_used_count = ? WHERE id = ?').run(month, delta, workspaceId);
    } else {
      db.prepare('UPDATE workspaces SET ai_used_count = ai_used_count + ? WHERE id = ?').run(delta, workspaceId);
    }
  }

  // ---- Workspaces / Admin Account Management ----
  function createClientWorkspace({
    workspaceName,
    email,
    userName,
    password,
    aiMode = 'included',
    aiMonthlyQuota = 2000,
    maxChannels = 1,
    phonePrefix = '55',
  }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanWsName = String(workspaceName || '').trim();
    const cleanUserName = String(userName || cleanWsName || 'Cliente').trim();
    const cleanPass = String(password || '').trim();
    if (!cleanWsName) throw new Error('Informe o nome da conta/empresa.');
    if (!cleanEmail || !cleanEmail.includes('@')) throw new Error('Informe um e-mail válido.');
    if (cleanPass.length < 6) throw new Error('A senha deve ter ao menos 6 caracteres.');
    if (getUserByEmail(cleanEmail)) throw new Error('Já existe uma conta cadastrada com este e-mail.');

    const now = new Date().toISOString();
    const wsId = 'ws_' + crypto.randomBytes(6).toString('hex');
    const userId = 'usr_' + crypto.randomBytes(6).toString('hex');
    const chId = 'ch_' + crypto.randomBytes(6).toString('hex');
    const baseSlug = slugify(cleanWsName);
    let slug = baseSlug;
    let suffix = 1;
    while (db.prepare('SELECT id FROM workspaces WHERE slug = ?').get(slug)) {
      slug = `${baseSlug}-${++suffix}`;
    }

    const validAiMode = ['included', 'byok', 'disabled'].includes(aiMode) ? aiMode : 'included';
    const quota = Math.max(0, Math.round(Number(aiMonthlyQuota) || 0));
    const maxCh = Math.min(10, Math.max(1, Math.round(Number(maxChannels) || 1)));

    db.prepare(`
      INSERT INTO workspaces (
        id, name, slug, status, api_key, webhook_token,
        ai_mode, ai_monthly_quota, ai_used_month, ai_used_count,
        max_channels, phone_prefix, created_at
      ) VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, 0, ?, ?, ?)
    `).run(
      wsId,
      cleanWsName,
      slug,
      randomToken('dsp_', 20),
      randomToken('whk_', 18),
      validAiMode,
      quota,
      currentMonthKey(),
      maxCh,
      String(phonePrefix || '55').replace(/\D/g, '') || '55',
      now
    );

    db.prepare(`
      INSERT INTO users (id, workspace_id, email, name, role, password_hash, active, created_at)
      VALUES (?, ?, ?, ?, 'client', ?, 1, ?)
    `).run(userId, wsId, cleanEmail, cleanUserName, hashPassword(cleanPass), now);

    db.prepare(`
      INSERT INTO channels (id, workspace_id, label, auth_rel_dir, is_default, created_at)
      VALUES (?, ?, 'Principal', ?, 1, ?)
    `).run(chId, wsId, `wa-channels/${chId}`, now);

    return {
      workspace: getWorkspaceById(wsId),
      user: { id: userId, email: cleanEmail, name: cleanUserName, role: 'client' },
      channelId: chId,
    };
  }

  function listWorkspacesForAdmin() {
    const rows = db.prepare(`
      SELECT
        w.*,
        (SELECT email FROM users u WHERE u.workspace_id = w.id ORDER BY role ASC, created_at ASC LIMIT 1) AS owner_email,
        (SELECT name FROM users u WHERE u.workspace_id = w.id ORDER BY role ASC, created_at ASC LIMIT 1) AS owner_name,
        (SELECT id FROM users u WHERE u.workspace_id = w.id ORDER BY role ASC, created_at ASC LIMIT 1) AS owner_user_id,
        (SELECT role FROM users u WHERE u.workspace_id = w.id ORDER BY role ASC, created_at ASC LIMIT 1) AS owner_role,
        (SELECT last_login_at FROM users u WHERE u.workspace_id = w.id ORDER BY role ASC, created_at ASC LIMIT 1) AS last_login_at,
        (SELECT COUNT(*) FROM channels c WHERE c.workspace_id = w.id) AS channel_count,
        (SELECT COUNT(*) FROM send_logs l WHERE l.workspace_id = w.id AND l.ok = 1) AS total_sent,
        (SELECT COUNT(*) FROM contacts ct WHERE ct.workspace_id = w.id) AS total_contacts
      FROM workspaces w
      ORDER BY CASE WHEN w.id = 'ws_admin' THEN 0 ELSE 1 END, w.created_at DESC
    `).all();
    return rows.map((r) => ({
      ...extractWorkspaceRow(r),
      ownerEmail: r.owner_email || '',
      ownerName: r.owner_name || '',
      ownerUserId: r.owner_user_id || '',
      ownerRole: r.owner_role || 'client',
      lastLoginAt: r.last_login_at || '',
      channelCount: Number(r.channel_count || 0),
      totalSent: Number(r.total_sent || 0),
      totalContacts: Number(r.total_contacts || 0),
    }));
  }

  function updateWorkspaceAdmin(workspaceId, patch = {}) {
    const ws = getWorkspaceById(workspaceId);
    if (!ws) throw new Error('Conta não encontrada.');
    const name = patch.name !== undefined ? String(patch.name).trim() || ws.name : ws.name;
    const status =
      workspaceId === ADMIN_WORKSPACE_ID
        ? 'active'
        : ['active', 'paused'].includes(patch.status)
          ? patch.status
          : ws.status;
    const aiMode = ['included', 'byok', 'disabled'].includes(patch.aiMode) ? patch.aiMode : ws.aiMode;
    const aiMonthlyQuota =
      patch.aiMonthlyQuota !== undefined
        ? Math.max(0, Math.round(Number(patch.aiMonthlyQuota) || 0))
        : ws.aiMonthlyQuota;
    const maxChannels =
      patch.maxChannels !== undefined
        ? Math.min(10, Math.max(1, Math.round(Number(patch.maxChannels) || 1)))
        : ws.maxChannels;

    db.prepare(`
      UPDATE workspaces
      SET name = ?, status = ?, ai_mode = ?, ai_monthly_quota = ?, max_channels = ?
      WHERE id = ?
    `).run(name, status, aiMode, aiMonthlyQuota, maxChannels, workspaceId);

    if (status === 'paused') {
      db.prepare('DELETE FROM sessions WHERE workspace_id = ?').run(workspaceId);
    }
    return getWorkspaceById(workspaceId);
  }

  function deleteClientWorkspace(workspaceId) {
    if (workspaceId === ADMIN_WORKSPACE_ID) throw new Error('Não é possível excluir a conta Admin principal.');
    const chs = listChannels(workspaceId);
    db.prepare('DELETE FROM workspaces WHERE id = ?').run(workspaceId);
    return chs;
  }

  function updateWebhookSettings(workspaceId, patch = {}) {
    const ws = getWorkspaceById(workspaceId);
    if (!ws) throw new Error('Conta não encontrada.');
    const autoEnabled = patch.webhookAutoEnabled !== undefined ? (patch.webhookAutoEnabled ? 1 : 0) : (ws.webhookAutoEnabled ? 1 : 0);
    const autoPosVenda = patch.webhookAutoPosVenda !== undefined ? (patch.webhookAutoPosVenda ? 1 : 0) : (ws.webhookAutoPosVenda ? 1 : 0);
    const delayMin = patch.webhookDelayMin !== undefined
      ? Math.min(1440, Math.max(1, Math.round(Number(patch.webhookDelayMin) || 15)))
      : ws.webhookDelayMin;
    const winStart = /^\d{2}:\d{2}$/.test(String(patch.webhookWindowStart || '')) ? String(patch.webhookWindowStart) : ws.webhookWindowStart;
    const winEnd = /^\d{2}:\d{2}$/.test(String(patch.webhookWindowEnd || '')) ? String(patch.webhookWindowEnd) : ws.webhookWindowEnd;
    const aiEnabled = patch.webhookAiEnabled !== undefined ? (patch.webhookAiEnabled ? 1 : 0) : (ws.webhookAiEnabled ? 1 : 0);
    const aiTone = String(patch.webhookAiTone || ws.webhookAiTone || 'natural').slice(0, 32);
    const aiInstruction = patch.webhookAiInstruction !== undefined
      ? String(patch.webhookAiInstruction || '').slice(0, 500)
      : ws.webhookAiInstruction;
    const cooldownHours = patch.webhookCooldownHours !== undefined
      ? Math.min(720, Math.max(0, Math.round(Number(patch.webhookCooldownHours) || 0)))
      : ws.webhookCooldownHours;

    db.prepare(`
      UPDATE workspaces
      SET webhook_auto_enabled = ?,
          webhook_auto_pos_venda = ?,
          webhook_delay_min = ?,
          webhook_window_start = ?,
          webhook_window_end = ?,
          webhook_ai_enabled = ?,
          webhook_ai_tone = ?,
          webhook_ai_instruction = ?,
          webhook_cooldown_hours = ?
      WHERE id = ?
    `).run(autoEnabled, autoPosVenda, delayMin, winStart, winEnd, aiEnabled, aiTone, aiInstruction, cooldownHours, workspaceId);

    return getWorkspaceById(workspaceId);
  }

  // ---- Channels (Multi-WhatsApp) ----
  function listChannels(workspaceId) {
    return db
      .prepare('SELECT * FROM channels WHERE workspace_id = ? ORDER BY is_default DESC, created_at ASC')
      .all(workspaceId)
      .map((c) => ({
        id: c.id,
        workspaceId: c.workspace_id,
        label: c.label,
        authRelDir: c.auth_rel_dir,
        isDefault: Boolean(c.is_default),
        createdAt: c.created_at,
      }));
  }

  function listAllChannels() {
    return db
      .prepare(`
        SELECT c.* FROM channels c
        JOIN workspaces w ON w.id = c.workspace_id
        WHERE w.status = 'active'
        ORDER BY c.is_default DESC, c.created_at ASC
      `)
      .all()
      .map((c) => ({
        id: c.id,
        workspaceId: c.workspace_id,
        label: c.label,
        authRelDir: c.auth_rel_dir,
        isDefault: Boolean(c.is_default),
        createdAt: c.created_at,
      }));
  }

  function getChannelById(workspaceId, channelId) {
    const c = db
      .prepare('SELECT * FROM channels WHERE workspace_id = ? AND id = ?')
      .get(workspaceId, channelId);
    if (!c) return null;
    return {
      id: c.id,
      workspaceId: c.workspace_id,
      label: c.label,
      authRelDir: c.auth_rel_dir,
      isDefault: Boolean(c.is_default),
      createdAt: c.created_at,
    };
  }

  function getDefaultChannel(workspaceId) {
    const chs = listChannels(workspaceId);
    return chs[0] || null;
  }

  function createChannel(workspaceId, label) {
    const ws = getWorkspaceById(workspaceId);
    if (!ws) throw new Error('Conta não encontrada.');
    const existing = listChannels(workspaceId);
    if (existing.length >= ws.maxChannels) {
      throw new Error(`Limite de ${ws.maxChannels} chip(s) atingido nesta conta.`);
    }
    const id = 'ch_' + crypto.randomBytes(6).toString('hex');
    const now = new Date().toISOString();
    const cleanLabel = String(label || `Chip ${existing.length + 1}`).trim().slice(0, 40) || `Chip ${existing.length + 1}`;
    const isDefault = existing.length === 0 ? 1 : 0;
    db.prepare(`
      INSERT INTO channels (id, workspace_id, label, auth_rel_dir, is_default, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, workspaceId, cleanLabel, `wa-channels/${id}`, isDefault, now);
    return getChannelById(workspaceId, id);
  }

  function deleteChannel(workspaceId, channelId) {
    if (channelId === ADMIN_CHANNEL_ID) throw new Error('O canal principal não pode ser excluído (use Desconectar para trocar o QR).');
    const existing = listChannels(workspaceId);
    if (existing.length <= 1) throw new Error('A conta precisa manter ao menos 1 canal WhatsApp.');
    const target = existing.find((c) => c.id === channelId);
    if (!target) throw new Error('Canal não encontrado.');
    db.prepare('DELETE FROM channels WHERE id = ? AND workspace_id = ?').run(channelId, workspaceId);
    if (target.isDefault) {
      const next = existing.find((c) => c.id !== channelId);
      if (next) db.prepare('UPDATE channels SET is_default = 1 WHERE id = ?').run(next.id);
    }
    return target;
  }

  function setDefaultChannel(workspaceId, channelId) {
    const target = getChannelById(workspaceId, channelId);
    if (!target) throw new Error('Canal não encontrado.');
    db.prepare('UPDATE channels SET is_default = 0 WHERE workspace_id = ?').run(workspaceId);
    db.prepare('UPDATE channels SET is_default = 1 WHERE id = ? AND workspace_id = ?').run(channelId, workspaceId);
    return getChannelById(workspaceId, channelId);
  }

  // ---- Logs & Cooldown ----
  function appendSendLog(workspaceId, entry) {
    db.prepare(`
      INSERT INTO send_logs (workspace_id, channel_id, at, phone, name, occasion, message, source, ok, status, response, mode, provider)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      workspaceId,
      String(entry.channelId || ''),
      String(entry.at || new Date().toISOString()),
      String(entry.phone || ''),
      String(entry.name || ''),
      String(entry.occasion || ''),
      String(entry.message || ''),
      String(entry.source || 'base'),
      entry.ok ? 1 : 0,
      Number(entry.status || 0),
      String(entry.response || '').slice(0, 2000),
      String(entry.mode || 'manual'),
      String(entry.provider || 'whatsapp')
    );
  }

  function recentSendLogs(workspaceId, limit = 80) {
    const lim = Math.min(300, Math.max(10, Number(limit) || 80));
    return db
      .prepare('SELECT * FROM send_logs WHERE workspace_id = ? ORDER BY id DESC LIMIT ?')
      .all(workspaceId, lim)
      .map((r) => ({
        id: r.id,
        channelId: r.channel_id,
        at: r.at,
        phone: r.phone,
        name: r.name,
        occasion: r.occasion,
        message: r.message,
        source: r.source,
        ok: Boolean(r.ok),
        status: r.status,
        response: r.response,
        mode: r.mode,
        provider: r.provider,
      }));
  }

  function clearSendLogs(workspaceId) {
    db.prepare('DELETE FROM send_logs WHERE workspace_id = ?').run(workspaceId);
  }

  function buildRecentSentIndex(workspaceId, hours = 24, phoneMatchKeysFn) {
    const map = new Map();
    const h = Number(hours);
    if (!Number.isFinite(h) || h <= 0) return map;
    const cutoffIso = new Date(Date.now() - h * 3600_000).toISOString();
    const rows = db
      .prepare('SELECT phone, at, occasion FROM send_logs WHERE workspace_id = ? AND ok = 1 AND at >= ? ORDER BY id DESC')
      .all(workspaceId, cutoffIso);
    for (const row of rows) {
      const ms = new Date(row.at).getTime();
      if (!Number.isFinite(ms)) continue;
      const keys = phoneMatchKeysFn ? phoneMatchKeysFn(row.phone) : [String(row.phone || '').replace(/\D/g, '')];
      for (const k of keys) {
        if (k && !map.has(k)) {
          map.set(k, { at: row.at, ms, occasion: row.occasion || '' });
        }
      }
    }
    return map;
  }

  // ---- Blacklist (Opt-out) ----
  function listBlacklist(workspaceId) {
    return db
      .prepare('SELECT id, phone, reason, created_at FROM blacklist WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 1000')
      .all(workspaceId)
      .map((r) => ({ id: r.id, phone: r.phone, reason: r.reason, createdAt: r.created_at }));
  }

  function buildBlacklistSet(workspaceId, phoneMatchKeysFn) {
    const set = new Set();
    const rows = db.prepare('SELECT phone FROM blacklist WHERE workspace_id = ?').all(workspaceId);
    for (const r of rows) {
      const keys = phoneMatchKeysFn ? phoneMatchKeysFn(r.phone) : [String(r.phone || '').replace(/\D/g, '')];
      for (const k of keys) if (k) set.add(k);
    }
    return set;
  }

  function isBlacklisted(workspaceId, phone, phoneMatchKeysFn) {
    const set = buildBlacklistSet(workspaceId, phoneMatchKeysFn);
    const keys = phoneMatchKeysFn ? phoneMatchKeysFn(phone) : [String(phone || '').replace(/\D/g, '')];
    return keys.some((k) => set.has(k));
  }

  function addBlacklistPhones(workspaceId, phones = [], reason = 'opt_out') {
    const now = new Date().toISOString();
    const cleanReason = String(reason || 'opt_out').trim().slice(0, 80) || 'opt_out';
    const stmt = db.prepare(`
      INSERT INTO blacklist (id, workspace_id, phone, reason, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(workspace_id, phone) DO UPDATE SET reason = excluded.reason
    `);
    let added = 0;
    for (const raw of phones) {
      const digits = String(raw || '').replace(/\D/g, '');
      if (digits.length < 8) continue;
      stmt.run('blk_' + crypto.randomBytes(6).toString('hex'), workspaceId, digits, cleanReason, now);
      added++;
    }
    return added;
  }

  function removeBlacklistEntry(workspaceId, idOrPhone) {
    const clean = String(idOrPhone || '').trim();
    const digits = clean.replace(/\D/g, '');
    const res = db
      .prepare('DELETE FROM blacklist WHERE workspace_id = ? AND (id = ? OR phone = ?)')
      .run(workspaceId, clean, digits || clean);
    return Number(res.changes || 0);
  }

  // ---- Saved Contact Bases ----
  function listContactLists(workspaceId) {
    return db
      .prepare(`
        SELECT l.*,
          (SELECT COUNT(*) FROM contacts c WHERE c.list_id = l.id) AS contact_count
        FROM contact_lists l
        WHERE l.workspace_id = ?
        ORDER BY l.updated_at DESC
      `)
      .all(workspaceId)
      .map((r) => ({
        id: r.id,
        name: r.name,
        tags: r.tags ? r.tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
        defaultOccasion: r.default_occasion,
        contactCount: Number(r.contact_count || 0),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
  }

  function upsertContactListWithContacts(workspaceId, { id, name, tags = '', defaultOccasion = '', contacts = [] }) {
    const now = new Date().toISOString();
    const cleanName = String(name || '').trim().slice(0, 80);
    if (!cleanName) throw new Error('Informe o nome da base.');
    const cleanTags = Array.isArray(tags)
      ? tags.map((t) => String(t).trim()).filter(Boolean).join(',')
      : String(tags || '').split(/[,;]+/).map((t) => t.trim()).filter(Boolean).join(',');
    const cleanOcc = String(defaultOccasion || '').trim().slice(0, 40);

    let listId = id && db.prepare('SELECT id FROM contact_lists WHERE id = ? AND workspace_id = ?').get(id, workspaceId)?.id;
    if (!listId) {
      listId = 'lst_' + crypto.randomBytes(6).toString('hex');
      db.prepare(`
        INSERT INTO contact_lists (id, workspace_id, name, tags, default_occasion, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(listId, workspaceId, cleanName, cleanTags, cleanOcc, now, now);
    } else {
      db.prepare(`
        UPDATE contact_lists SET name = ?, tags = ?, default_occasion = ?, updated_at = ?
        WHERE id = ? AND workspace_id = ?
      `).run(cleanName, cleanTags, cleanOcc, now, listId, workspaceId);
    }

    let imported = 0;
    if (Array.isArray(contacts) && contacts.length) {
      const stmt = db.prepare(`
        INSERT INTO contacts (id, workspace_id, list_id, phone, raw_phone, name, email, occasion, obs, tags, vars_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(workspace_id, list_id, phone) DO UPDATE SET
          name = CASE WHEN excluded.name != '' THEN excluded.name ELSE contacts.name END,
          email = CASE WHEN excluded.email != '' THEN excluded.email ELSE contacts.email END,
          occasion = CASE WHEN excluded.occasion != '' THEN excluded.occasion ELSE contacts.occasion END,
          obs = CASE WHEN excluded.obs != '' THEN excluded.obs ELSE contacts.obs END,
          vars_json = excluded.vars_json
      `);
      for (const c of contacts) {
        if (!c || !c.phone || !c.valid) continue;
        const vars = c.vars && typeof c.vars === 'object' ? c.vars : {};
        stmt.run(
          'ct_' + crypto.randomBytes(6).toString('hex'),
          workspaceId,
          listId,
          String(c.phone),
          String(c.raw || c.phone),
          String(c.name || ''),
          String(vars.email || c.email || ''),
          String(c.occasion || cleanOcc || ''),
          String(c.obs || ''),
          cleanTags,
          JSON.stringify(vars),
          now
        );
        imported++;
      }
    }

    const row = db
      .prepare('SELECT l.*, (SELECT COUNT(*) FROM contacts c WHERE c.list_id = l.id) AS contact_count FROM contact_lists l WHERE l.id = ?')
      .get(listId);
    return {
      id: row.id,
      name: row.name,
      tags: row.tags ? row.tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
      defaultOccasion: row.default_occasion,
      contactCount: Number(row.contact_count || 0),
      imported,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function getContactsByList(workspaceId, listId, { occasion = '', search = '', limit = 1000 } = {}) {
    const clauses = ['workspace_id = ?'];
    const params = [workspaceId];
    if (listId && listId !== 'all') {
      clauses.push('list_id = ?');
      params.push(listId);
    }
    if (occasion) {
      clauses.push('LOWER(occasion) = LOWER(?)');
      params.push(occasion);
    }
    if (search) {
      clauses.push('(phone LIKE ? OR LOWER(name) LIKE ? OR LOWER(tags) LIKE ? OR LOWER(occasion) LIKE ?)');
      const q = `%${String(search).toLowerCase()}%`;
      params.push(q, q, q, q);
    }
    params.push(Math.min(2000, Math.max(1, Number(limit) || 1000)));
    const rows = db
      .prepare(`SELECT * FROM contacts WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC LIMIT ?`)
      .all(...params);
    return rows.map((r) => {
      let vars = {};
      try { vars = JSON.parse(r.vars_json || '{}'); } catch {}
      return {
        id: r.id,
        listId: r.list_id,
        phone: r.phone,
        raw: r.raw_phone || r.phone,
        name: r.name,
        email: r.email,
        occasion: r.occasion,
        obs: r.obs,
        tags: r.tags,
        vars,
        createdAt: r.created_at,
      };
    });
  }

  function deleteContactList(workspaceId, listId) {
    const res = db.prepare('DELETE FROM contact_lists WHERE workspace_id = ? AND id = ?').run(workspaceId, listId);
    return Number(res.changes || 0);
  }

  // ---- Persistent Campaigns ----
  function createCampaign(workspaceId, payload) {
    const id = 'cmp_' + crypto.randomBytes(6).toString('hex');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO campaigns (
        id, workspace_id, channel_id, status, message, occasion_templates_json,
        interval_sec, interval_max_sec, ai_json, total, sent, failed, current_index, started_at
      ) VALUES (?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, 0, 0, 0, ?)
    `).run(
      id,
      workspaceId,
      String(payload.channelId || ''),
      String(payload.message || ''),
      JSON.stringify(payload.occasionTemplates || {}),
      Number(payload.intervalSec || 60),
      Number(payload.intervalMaxSec || payload.intervalSec || 60),
      JSON.stringify(payload.ai || {}),
      payload.items.length,
      now
    );

    const insItem = db.prepare(`
      INSERT INTO campaign_items (
        campaign_id, seq, raw, phone, valid, name, occasion, obs, vars_json,
        base_message, message, source, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued')
    `);
    for (let i = 0; i < payload.items.length; i++) {
      const it = payload.items[i];
      insItem.run(
        id,
        i + 1,
        String(it.raw || it.phone || ''),
        String(it.phone || ''),
        it.valid ? 1 : 0,
        String(it.name || ''),
        String(it.occasion || ''),
        String(it.obs || ''),
        JSON.stringify(it.vars || {}),
        String(it.baseMessage || ''),
        String(it.message || ''),
        String(it.source || 'base')
      );
    }
    return getCampaignById(id);
  }

  function getCampaignById(campaignId) {
    const c = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId);
    if (!c) return null;
    let occTpls = {};
    let ai = {};
    try { occTpls = JSON.parse(c.occasion_templates_json || '{}'); } catch {}
    try { ai = JSON.parse(c.ai_json || '{}'); } catch {}
    return {
      id: c.id,
      workspaceId: c.workspace_id,
      channelId: c.channel_id,
      status: c.status,
      running: c.status === 'running',
      message: c.message,
      occasionTemplates: occTpls,
      intervalSec: c.interval_sec,
      intervalMaxSec: c.interval_max_sec,
      ai,
      total: c.total,
      sent: c.sent,
      failed: c.failed,
      index: c.current_index,
      nextSendAt: c.next_send_at,
      lastPhone: c.last_phone,
      lastOk: c.last_ok === null ? null : Boolean(c.last_ok),
      lastAt: c.last_at,
      lastError: c.last_error,
      startedAt: c.started_at,
      finishedAt: c.finished_at,
    };
  }

  function getLatestCampaign(workspaceId) {
    const row = db
      .prepare('SELECT id FROM campaigns WHERE workspace_id = ? ORDER BY started_at DESC LIMIT 1')
      .get(workspaceId);
    return row ? getCampaignById(row.id) : null;
  }

  function getRunningCampaigns() {
    return db
      .prepare("SELECT id FROM campaigns WHERE status = 'running'")
      .all()
      .map((r) => getCampaignById(r.id))
      .filter(Boolean);
  }

  function getNextQueuedCampaignItem(campaignId) {
    const r = db
      .prepare("SELECT * FROM campaign_items WHERE campaign_id = ? AND status = 'queued' ORDER BY seq ASC LIMIT 1")
      .get(campaignId);
    if (!r) return null;
    let vars = {};
    try { vars = JSON.parse(r.vars_json || '{}'); } catch {}
    return {
      id: r.id,
      campaignId: r.campaign_id,
      seq: r.seq,
      raw: r.raw,
      phone: r.phone,
      valid: Boolean(r.valid),
      name: r.name,
      occasion: r.occasion,
      obs: r.obs,
      vars,
      baseMessage: r.base_message,
      message: r.message,
      source: r.source,
      status: r.status,
      at: r.at,
      error: r.error,
      aiError: r.ai_error,
    };
  }

  function resetStuckSendingItems(campaignId) {
    db.prepare("UPDATE campaign_items SET status = 'queued' WHERE campaign_id = ? AND status = 'sending'").run(campaignId);
  }

  function updateCampaignItem(itemId, patch) {
    const sets = [];
    const params = [];
    const map = {
      status: 'status',
      at: 'at',
      baseMessage: 'base_message',
      message: 'message',
      source: 'source',
      error: 'error',
      aiError: 'ai_error',
    };
    for (const [k, col] of Object.entries(map)) {
      if (patch[k] !== undefined) {
        sets.push(`${col} = ?`);
        params.push(String(patch[k] ?? ''));
      }
    }
    if (!sets.length) return;
    params.push(itemId);
    db.prepare(`UPDATE campaign_items SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  }

  function updateCampaignRow(campaignId, patch) {
    const sets = [];
    const params = [];
    const map = {
      status: 'status',
      sent: 'sent',
      failed: 'failed',
      index: 'current_index',
      nextSendAt: 'next_send_at',
      lastPhone: 'last_phone',
      lastOk: 'last_ok',
      lastAt: 'last_at',
      lastError: 'last_error',
      finishedAt: 'finished_at',
    };
    for (const [k, col] of Object.entries(map)) {
      if (patch[k] !== undefined) {
        sets.push(`${col} = ?`);
        if (k === 'lastOk') params.push(patch[k] === null ? null : patch[k] ? 1 : 0);
        else params.push(patch[k]);
      }
    }
    if (!sets.length) return;
    params.push(campaignId);
    db.prepare(`UPDATE campaigns SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  }

  function getCompactCampaignItems(campaignId) {
    const rows = db
      .prepare('SELECT seq, raw, phone, name, occasion, source, message, status, at, error, ai_error FROM campaign_items WHERE campaign_id = ? ORDER BY seq ASC')
      .all(campaignId);
    const mapRow = (i) => ({
      seq: i.seq,
      raw: i.raw,
      phone: i.phone,
      name: i.name || '',
      occasion: i.occasion || '',
      source: i.source || 'base',
      message: i.message ? String(i.message).slice(0, 240) : '',
      status: i.status,
      at: i.at || '',
      error: i.error || '',
      aiError: i.ai_error || '',
    });
    if (rows.length <= 120) return rows.map(mapRow);
    const done = rows.filter((i) => i.status === 'ok' || i.status === 'failed').slice(-50);
    const active = rows.filter((i) => i.status === 'sending');
    const queued = rows.filter((i) => i.status === 'queued').slice(0, 30);
    return [...done, ...active, ...queued].map(mapRow);
  }

  // ---- Webhook Events ----
  function insertWebhookEvent(workspaceId, ev) {
    const id = 'wev_' + crypto.randomBytes(6).toString('hex');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO webhook_events (
        id, workspace_id, source, event_type, occasion, phone, name, email,
        order_ref, amount, vars_json, raw_json, status, scheduled_for, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      workspaceId,
      String(ev.source || 'generic'),
      String(ev.eventType || ''),
      String(ev.occasion || 'geral'),
      String(ev.phone || ''),
      String(ev.name || ''),
      String(ev.email || ''),
      String(ev.orderRef || ''),
      String(ev.amount || ''),
      JSON.stringify(ev.vars || {}),
      JSON.stringify(ev.raw || {}).slice(0, 8000),
      String(ev.status || 'inbox'),
      String(ev.scheduledFor || ''),
      now
    );
    return getWebhookEventById(workspaceId, id);
  }

  function mapWebhookRow(r) {
    let vars = {};
    try { vars = JSON.parse(r.vars_json || '{}'); } catch {}
    return {
      id: r.id,
      workspaceId: r.workspace_id,
      source: r.source,
      eventType: r.event_type,
      occasion: r.occasion,
      phone: r.phone,
      name: r.name,
      email: r.email,
      orderRef: r.order_ref,
      amount: r.amount,
      vars,
      status: r.status,
      scheduledFor: r.scheduled_for,
      attempts: Number(r.attempts || 0),
      sentAt: r.sent_at,
      sentMessage: r.sent_message,
      error: r.error,
      createdAt: r.created_at,
    };
  }

  function getWebhookEventById(workspaceId, id) {
    const r = db.prepare('SELECT * FROM webhook_events WHERE workspace_id = ? AND id = ?').get(workspaceId, id);
    return r ? mapWebhookRow(r) : null;
  }

  function listWebhookEvents(workspaceId, limit = 80) {
    const lim = Math.min(250, Math.max(10, Number(limit) || 80));
    return db
      .prepare('SELECT * FROM webhook_events WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(workspaceId, lim)
      .map(mapWebhookRow);
  }

  function cancelPendingRecoveriesForPhone(workspaceId, phoneKeys = []) {
    if (!phoneKeys.length) return 0;
    const cutoff = new Date(Date.now() - 72 * 3600_000).toISOString();
    const rows = db
      .prepare(`
        SELECT id, phone FROM webhook_events
        WHERE workspace_id = ?
          AND status IN ('inbox', 'scheduled')
          AND occasion != 'pos_venda'
          AND created_at >= ?
      `)
      .all(workspaceId, cutoff);
    const keySet = new Set(phoneKeys);
    let canceled = 0;
    const upd = db.prepare("UPDATE webhook_events SET status = 'canceled_paid', error = 'Pagamento aprovado antes do disparo' WHERE id = ?");
    for (const r of rows) {
      const digits = String(r.phone || '').replace(/\D/g, '');
      if (keySet.has(digits)) {
        upd.run(r.id);
        canceled++;
      }
    }
    return canceled;
  }

  function getDueScheduledWebhookEvents(nowIso, limit = 15) {
    return db
      .prepare(`
        SELECT e.* FROM webhook_events e
        JOIN workspaces w ON w.id = e.workspace_id
        WHERE e.status = 'scheduled'
          AND e.scheduled_for != ''
          AND e.scheduled_for <= ?
          AND w.status = 'active'
        ORDER BY e.scheduled_for ASC
        LIMIT ?
      `)
      .all(nowIso, limit)
      .map(mapWebhookRow);
  }

  function updateWebhookEvent(id, patch) {
    const sets = [];
    const params = [];
    const map = {
      status: 'status',
      scheduledFor: 'scheduled_for',
      attempts: 'attempts',
      sentAt: 'sent_at',
      sentMessage: 'sent_message',
      error: 'error',
    };
    for (const [k, col] of Object.entries(map)) {
      if (patch[k] !== undefined) {
        sets.push(`${col} = ?`);
        params.push(patch[k]);
      }
    }
    if (!sets.length) return;
    params.push(id);
    db.prepare(`UPDATE webhook_events SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  }

  function clearWebhookEvents(workspaceId) {
    db.prepare('DELETE FROM webhook_events WHERE workspace_id = ?').run(workspaceId);
  }

  // ---- Security Events, IP Bans, Whitelist & Geo Intel Cache ----
  function mapSecurityEventRow(r) {
    let headers = {};
    try { headers = JSON.parse(r.headers_json || '{}'); } catch {}
    return {
      id: r.id,
      at: r.at,
      category: r.category,
      severity: r.severity,
      ruleId: r.rule_id,
      score: Number(r.score || 0),
      ip: r.ip,
      forwardedFor: r.forwarded_for || '',
      method: r.method || '',
      path: r.path || '',
      userAgent: r.user_agent || '',
      referer: r.referer || '',
      acceptLang: r.accept_lang || '',
      country: r.country || '',
      region: r.region || '',
      city: r.city || '',
      isp: r.isp || '',
      asn: r.asn || '',
      isProxy: Boolean(r.is_proxy),
      workspaceId: r.workspace_id || '',
      userEmail: r.user_email || '',
      payloadSnippet: r.payload_snippet || '',
      headers,
      actionTaken: r.action_taken || 'logged',
      acknowledged: Boolean(r.acknowledged),
    };
  }

  function insertSecurityEvent(ev) {
    const at = ev.at || new Date().toISOString();
    const res = db.prepare(`
      INSERT INTO security_events (
        at, category, severity, rule_id, score, ip, forwarded_for,
        method, path, user_agent, referer, accept_lang,
        country, region, city, isp, asn, is_proxy,
        workspace_id, user_email, payload_snippet, headers_json, action_taken, acknowledged
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      at,
      String(ev.category || 'probe').slice(0, 32),
      String(ev.severity || 'medium').slice(0, 16),
      String(ev.ruleId || '').slice(0, 48),
      Number(ev.score || 0),
      String(ev.ip || '').slice(0, 64),
      String(ev.forwardedFor || '').slice(0, 200),
      String(ev.method || '').slice(0, 16),
      String(ev.path || '').slice(0, 400),
      String(ev.userAgent || '').slice(0, 360),
      String(ev.referer || '').slice(0, 260),
      String(ev.acceptLang || '').slice(0, 80),
      String(ev.country || '').slice(0, 80),
      String(ev.region || '').slice(0, 80),
      String(ev.city || '').slice(0, 80),
      String(ev.isp || '').slice(0, 140),
      String(ev.asn || '').slice(0, 60),
      ev.isProxy ? 1 : 0,
      String(ev.workspaceId || '').slice(0, 64),
      String(ev.userEmail || '').slice(0, 120),
      String(ev.payloadSnippet || '').slice(0, 700),
      JSON.stringify(ev.headers || {}).slice(0, 2000),
      String(ev.actionTaken || 'logged').slice(0, 32),
      ev.acknowledged ? 1 : 0
    );

    const insertedId = Number(res.lastInsertRowid || 0);
    // Keep SQLite compact: trim older events beyond 2500 rows occasionally
    if (insertedId > 0 && insertedId % 100 === 0) {
      try {
        db.prepare(`
          DELETE FROM security_events
          WHERE id <= (SELECT id FROM security_events ORDER BY id DESC LIMIT 1 OFFSET 2500)
        `).run();
      } catch {}
    }

    const row = db.prepare('SELECT * FROM security_events WHERE id = ?').get(insertedId);
    return row ? mapSecurityEventRow(row) : null;
  }

  function backfillIpGeo(ip, intel) {
    if (!ip || !intel) return;
    const summary = [intel.country, intel.city, intel.isp].filter(Boolean).join(' · ').slice(0, 180);
    try {
      db.prepare(`
        UPDATE security_events
        SET country = ?, region = ?, city = ?, isp = ?, asn = ?, is_proxy = ?
        WHERE ip = ? AND country = ''
      `).run(
        String(intel.country || '').slice(0, 80),
        String(intel.region || '').slice(0, 80),
        String(intel.city || '').slice(0, 80),
        String(intel.isp || '').slice(0, 140),
        String(intel.asn || '').slice(0, 60),
        intel.isProxy ? 1 : 0,
        ip
      );
      if (summary) {
        db.prepare("UPDATE ip_bans SET geo_summary = ? WHERE ip = ? AND geo_summary = ''").run(summary, ip);
      }
    } catch {}
  }

  function listSecurityEvents({ category = '', severity = '', ip = '', limit = 100, onlyAlerts = false } = {}) {
    const clauses = [];
    const params = [];
    if (category && category !== 'all') {
      if (category === 'threats') {
        clauses.push("category IN ('honeypot', 'probe', 'ban', 'tamper')");
      } else if (category === 'auth') {
        clauses.push("category IN ('auth_ok', 'auth_fail', 'lockdown')");
      } else {
        clauses.push('category = ?');
        params.push(category);
      }
    }
    if (severity && severity !== 'all') {
      clauses.push('severity = ?');
      params.push(severity);
    }
    if (ip) {
      clauses.push('ip LIKE ?');
      params.push(`%${String(ip).trim()}%`);
    }
    if (onlyAlerts) {
      clauses.push("severity IN ('high', 'critical') AND acknowledged = 0");
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const lim = Math.min(300, Math.max(10, Number(limit) || 100));
    params.push(lim);
    return db
      .prepare(`SELECT * FROM security_events ${where} ORDER BY id DESC LIMIT ?`)
      .all(...params)
      .map(mapSecurityEventRow);
  }

  function acknowledgeSecurityAlerts(eventId = null) {
    if (eventId) {
      db.prepare('UPDATE security_events SET acknowledged = 1 WHERE id = ?').run(Number(eventId));
    } else {
      db.prepare('UPDATE security_events SET acknowledged = 1 WHERE acknowledged = 0').run();
    }
  }

  function clearSecurityEvents() {
    db.prepare('DELETE FROM security_events').run();
  }

  function getIpBan(ip) {
    const clean = String(ip || '').trim();
    if (!clean) return null;
    const row = db.prepare('SELECT * FROM ip_bans WHERE ip = ?').get(clean);
    if (!row) return null;
    if (row.expires_at && row.expires_at < new Date().toISOString()) {
      db.prepare('DELETE FROM ip_bans WHERE ip = ?').run(clean);
      return null;
    }
    return {
      ip: row.ip,
      reason: row.reason,
      ruleId: row.rule_id,
      source: row.source,
      hits: Number(row.hits || 1),
      score: Number(row.score || 100),
      expiresAt: row.expires_at || '',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      geoSummary: row.geo_summary || '',
    };
  }

  function listIpBans() {
    const nowIso = new Date().toISOString();
    db.prepare("DELETE FROM ip_bans WHERE expires_at != '' AND expires_at < ?").run(nowIso);
    return db.prepare('SELECT * FROM ip_bans ORDER BY updated_at DESC LIMIT 300').all().map((r) => ({
      ip: r.ip,
      reason: r.reason,
      ruleId: r.rule_id,
      source: r.source,
      hits: Number(r.hits || 1),
      score: Number(r.score || 100),
      expiresAt: r.expires_at || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      geoSummary: r.geo_summary || '',
    }));
  }

  function upsertIpBan({ ip, reason = 'Atividade suspeita', ruleId = 'MANUAL', source = 'auto', score = 100, durationHours = 168, geoSummary = '' }) {
    const clean = String(ip || '').trim().slice(0, 64);
    if (!clean) throw new Error('Informe um IP válido.');
    const now = new Date();
    const nowIso = now.toISOString();
    const dur = Number(durationHours);
    const expiresAt = Number.isFinite(dur) && dur > 0 ? new Date(now.getTime() + dur * 3600_000).toISOString() : '';
    db.prepare(`
      INSERT INTO ip_bans (ip, reason, rule_id, source, hits, score, expires_at, created_at, updated_at, geo_summary)
      VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
      ON CONFLICT(ip) DO UPDATE SET
        reason = excluded.reason,
        rule_id = excluded.rule_id,
        source = CASE WHEN ip_bans.source = 'manual' AND excluded.source = 'auto' THEN 'manual' ELSE excluded.source END,
        hits = ip_bans.hits + 1,
        score = MAX(ip_bans.score, excluded.score),
        expires_at = CASE WHEN ip_bans.expires_at = '' THEN '' ELSE excluded.expires_at END,
        updated_at = excluded.updated_at,
        geo_summary = CASE WHEN excluded.geo_summary != '' THEN excluded.geo_summary ELSE ip_bans.geo_summary END
    `).run(clean, String(reason).slice(0, 220), String(ruleId).slice(0, 48), source, Number(score || 100), expiresAt, nowIso, nowIso, String(geoSummary || '').slice(0, 180));
    return getIpBan(clean);
  }

  function removeIpBan(ip) {
    db.prepare('DELETE FROM ip_bans WHERE ip = ?').run(String(ip || '').trim());
  }

  function isIpWhitelisted(ip) {
    const clean = String(ip || '').trim();
    if (!clean) return false;
    return Boolean(db.prepare('SELECT 1 FROM ip_whitelist WHERE ip = ?').get(clean));
  }

  function listIpWhitelist() {
    return db.prepare('SELECT * FROM ip_whitelist ORDER BY created_at DESC LIMIT 100').all().map((r) => ({
      ip: r.ip,
      label: r.label,
      createdAt: r.created_at,
    }));
  }

  function addIpWhitelist(ip, label = 'IP confiável') {
    const clean = String(ip || '').trim().slice(0, 64);
    if (!clean) throw new Error('Informe um IP válido.');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO ip_whitelist (ip, label, created_at)
      VALUES (?, ?, ?)
      ON CONFLICT(ip) DO UPDATE SET label = excluded.label
    `).run(clean, String(label || 'IP confiável').slice(0, 80), now);
    // Also unban immediately if previously banned
    db.prepare('DELETE FROM ip_bans WHERE ip = ?').run(clean);
    return { ip: clean, label, createdAt: now };
  }

  function removeIpWhitelist(ip) {
    db.prepare('DELETE FROM ip_whitelist WHERE ip = ?').run(String(ip || '').trim());
  }

  function getIpIntelCache(ip) {
    const row = db.prepare('SELECT * FROM ip_intel_cache WHERE ip = ?').get(String(ip || '').trim());
    if (!row) return null;
    const ageMs = Date.now() - Date.parse(row.fetched_at || 0);
    if (!Number.isFinite(ageMs) || ageMs > 24 * 3600_000) return null;
    return {
      ip: row.ip,
      country: row.country,
      countryCode: row.country_code,
      region: row.region,
      city: row.city,
      isp: row.isp,
      org: row.org,
      asn: row.asn,
      isProxy: Boolean(row.is_proxy),
      fetchedAt: row.fetched_at,
    };
  }

  function saveIpIntelCache(ip, intel) {
    const clean = String(ip || '').trim().slice(0, 64);
    if (!clean || !intel) return;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO ip_intel_cache (ip, country, country_code, region, city, isp, org, asn, is_proxy, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(ip) DO UPDATE SET
        country = excluded.country,
        country_code = excluded.country_code,
        region = excluded.region,
        city = excluded.city,
        isp = excluded.isp,
        org = excluded.org,
        asn = excluded.asn,
        is_proxy = excluded.is_proxy,
        fetched_at = excluded.fetched_at
    `).run(
      clean,
      String(intel.country || '').slice(0, 80),
      String(intel.countryCode || '').slice(0, 12),
      String(intel.region || '').slice(0, 80),
      String(intel.city || '').slice(0, 80),
      String(intel.isp || '').slice(0, 140),
      String(intel.org || '').slice(0, 140),
      String(intel.asn || '').slice(0, 60),
      intel.isProxy ? 1 : 0,
      now
    );
    backfillIpGeo(clean, intel);
  }

  function getSecuritySummary() {
    const since24h = new Date(Date.now() - 24 * 3600_000).toISOString();
    const nowIso = new Date().toISOString();
    db.prepare("DELETE FROM ip_bans WHERE expires_at != '' AND expires_at < ?").run(nowIso);
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(nowIso);

    const events24h = db.prepare('SELECT COUNT(*) AS n FROM security_events WHERE at >= ?').get(since24h)?.n || 0;
    const honeypot24h = db.prepare("SELECT COUNT(*) AS n FROM security_events WHERE at >= ? AND category = 'honeypot'").get(since24h)?.n || 0;
    const threats24h = db.prepare("SELECT COUNT(*) AS n FROM security_events WHERE at >= ? AND category IN ('honeypot','probe','tamper','ban')").get(since24h)?.n || 0;
    const authFail24h = db.prepare("SELECT COUNT(*) AS n FROM security_events WHERE at >= ? AND category = 'auth_fail'").get(since24h)?.n || 0;
    const unreadAlerts = db.prepare("SELECT COUNT(*) AS n FROM security_events WHERE severity IN ('high','critical') AND acknowledged = 0").get()?.n || 0;
    const activeBans = db.prepare('SELECT COUNT(*) AS n FROM ip_bans').get()?.n || 0;
    const activeSessions = db.prepare('SELECT COUNT(*) AS n FROM sessions').get()?.n || 0;
    const topIps = db.prepare(`
      SELECT ip, COUNT(*) AS hits, MAX(score) AS max_score, MAX(country) AS country, MAX(city) AS city, MAX(isp) AS isp, MAX(at) AS last_at
      FROM security_events
      WHERE at >= ? AND category IN ('honeypot','probe','auth_fail','tamper','ban')
      GROUP BY ip
      ORDER BY hits DESC, max_score DESC
      LIMIT 8
    `).all(since24h);

    return {
      events24h,
      honeypot24h,
      threats24h,
      authFail24h,
      unreadAlerts,
      activeBans,
      activeSessions,
      topIps,
    };
  }

  return {
    db,
    dbPath,
    bootInfo,
    kvGet,
    kvSet,
    kvDelete,
    platformGet,
    platformSet,
    platformDelete,
    createSession,
    getSessionContext,
    deleteSession,
    listActiveSessions,
    revokeSessionByPrefix,
    revokeWorkspaceSessions,
    revokeAllClientSessions,
    revokeOtherAdminSessions,
    getApiKeyContext,
    getWorkspaceById,
    getWorkspaceByWebhookToken,
    getUserByEmail,
    getUserById,
    updateUserPassword,
    rotateWorkspaceApiKey,
    rotateWorkspaceWebhookToken,
    getAiQuotaState,
    incrementAiUsage,
    createClientWorkspace,
    listWorkspacesForAdmin,
    updateWorkspaceAdmin,
    deleteClientWorkspace,
    updateWebhookSettings,
    listChannels,
    listAllChannels,
    getChannelById,
    getDefaultChannel,
    createChannel,
    deleteChannel,
    setDefaultChannel,
    appendSendLog,
    recentSendLogs,
    clearSendLogs,
    buildRecentSentIndex,
    listBlacklist,
    buildBlacklistSet,
    isBlacklisted,
    addBlacklistPhones,
    removeBlacklistEntry,
    listContactLists,
    upsertContactListWithContacts,
    getContactsByList,
    deleteContactList,
    createCampaign,
    getCampaignById,
    getLatestCampaign,
    getRunningCampaigns,
    getNextQueuedCampaignItem,
    resetStuckSendingItems,
    updateCampaignItem,
    updateCampaignRow,
    getCompactCampaignItems,
    insertWebhookEvent,
    getWebhookEventById,
    listWebhookEvents,
    cancelPendingRecoveriesForPhone,
    getDueScheduledWebhookEvents,
    updateWebhookEvent,
    clearWebhookEvents,
    insertSecurityEvent,
    listSecurityEvents,
    acknowledgeSecurityAlerts,
    clearSecurityEvents,
    getIpBan,
    listIpBans,
    upsertIpBan,
    removeIpBan,
    isIpWhitelisted,
    listIpWhitelist,
    addIpWhitelist,
    removeIpWhitelist,
    getIpIntelCache,
    saveIpIntelCache,
    getSecuritySummary,
  };
}
