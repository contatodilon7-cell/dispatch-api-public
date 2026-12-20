// language: Node 22+ ESM | SQLite persistence layer (node:sqlite) for multi-workspace Dispatch
import { DatabaseSync } from 'node:sqlite';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { DEFAULT_SPLIT_CONFIG, calculateSplitAmounts, roundMoney } from './split-engine.js';
import { encryptVoiceBuffer, decryptVoiceBuffer } from './voice-engine.js';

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
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA cache_size = -32000;
    PRAGMA temp_store = MEMORY;
    PRAGMA auto_vacuum = INCREMENTAL;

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
      login_claimed INTEGER NOT NULL DEFAULT 0,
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

    CREATE TABLE IF NOT EXISTS media_assets (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'document',
      filename TEXT NOT NULL DEFAULT '',
      mimetype TEXT NOT NULL DEFAULT 'application/octet-stream',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      rel_path TEXT NOT NULL,
      ptt INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS incoming_replies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      channel_id TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      push_name TEXT NOT NULL DEFAULT '',
      text TEXT NOT NULL DEFAULT '',
      action_taken TEXT NOT NULL DEFAULT 'logged',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS canary_tokens (
      id TEXT PRIMARY KEY,
      token TEXT UNIQUE NOT NULL,
      label TEXT NOT NULL DEFAULT 'Chave isca',
      hits INTEGER NOT NULL DEFAULT 0,
      last_hit_at TEXT NOT NULL DEFAULT '',
      last_hit_ip TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      workspace_id TEXT NOT NULL DEFAULT '',
      actor_email TEXT NOT NULL DEFAULT '',
      actor_role TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT '',
      detail TEXT NOT NULL DEFAULT '',
      ip TEXT NOT NULL DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_media_ws ON media_assets(workspace_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_replies_ws ON incoming_replies(workspace_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_ws ON audit_logs(workspace_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_all ON audit_logs(id DESC);

    CREATE TABLE IF NOT EXISTS split_configs (
      workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
      enabled INTEGER NOT NULL DEFAULT 1,
      partner_name TEXT NOT NULL DEFAULT 'Parceiro',
      operator_pct REAL NOT NULL DEFAULT 50,
      partner_pct REAL NOT NULL DEFAULT 50,
      gateway_fee_pct REAL NOT NULL DEFAULT 0,
      gateway_fee_fixed REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'BRL',
      attribution_hours INTEGER NOT NULL DEFAULT 72,
      auto_track_links INTEGER NOT NULL DEFAULT 1,
      auto_reconcile_noctra INTEGER NOT NULL DEFAULT 1,
      noctra_project_id TEXT NOT NULL DEFAULT '',
      alert_divergence_min INTEGER NOT NULL DEFAULT 30,
      alert_silence_clicks INTEGER NOT NULL DEFAULT 15,
      alert_silence_hours INTEGER NOT NULL DEFAULT 12,
      share_token TEXT UNIQUE NOT NULL,
      share_enabled INTEGER NOT NULL DEFAULT 1,
      last_sync_at TEXT NOT NULL DEFAULT '',
      last_sync_status TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS financial_ledger (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      dedup_key TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'webhook',
      offer_name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      customer_name TEXT NOT NULL DEFAULT '',
      order_ref TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'BRL',
      gross_amount REAL NOT NULL DEFAULT 0,
      fee_amount REAL NOT NULL DEFAULT 0,
      net_amount REAL NOT NULL DEFAULT 0,
      operator_pct REAL NOT NULL DEFAULT 50,
      operator_share REAL NOT NULL DEFAULT 0,
      partner_share REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'confirmed',
      attributed INTEGER NOT NULL DEFAULT 1,
      attributed_send_log_id INTEGER NOT NULL DEFAULT 0,
      attributed_send_at TEXT NOT NULL DEFAULT '',
      attributed_click_id TEXT NOT NULL DEFAULT '',
      attributed_click_at TEXT NOT NULL DEFAULT '',
      paid_at TEXT NOT NULL,
      settlement_id TEXT NOT NULL DEFAULT '',
      proof_note TEXT NOT NULL DEFAULT '',
      raw_amount TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(workspace_id, dedup_key)
    );

    CREATE TABLE IF NOT EXISTS split_settlements (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'BRL',
      entries_count INTEGER NOT NULL DEFAULT 0,
      gross_total REAL NOT NULL DEFAULT 0,
      fee_total REAL NOT NULL DEFAULT 0,
      net_total REAL NOT NULL DEFAULT 0,
      operator_total REAL NOT NULL DEFAULT 0,
      partner_total REAL NOT NULL DEFAULT 0,
      receipt_note TEXT NOT NULL DEFAULT '',
      paid_at TEXT NOT NULL,
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tracked_links (
      code TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      phone TEXT NOT NULL DEFAULT '',
      lead_name TEXT NOT NULL DEFAULT '',
      order_ref TEXT NOT NULL DEFAULT '',
      offer_name TEXT NOT NULL DEFAULT '',
      target_url TEXT NOT NULL,
      send_log_id INTEGER NOT NULL DEFAULT 0,
      clicks INTEGER NOT NULL DEFAULT 0,
      first_clicked_at TEXT NOT NULL DEFAULT '',
      last_clicked_at TEXT NOT NULL DEFAULT '',
      last_click_ip TEXT NOT NULL DEFAULT '',
      last_click_ua TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_claims (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      phone TEXT NOT NULL,
      push_name TEXT NOT NULL DEFAULT '',
      reply_text TEXT NOT NULL DEFAULT '',
      media_type TEXT NOT NULL DEFAULT '',
      send_log_id INTEGER NOT NULL DEFAULT 0,
      claimed_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      matched_ledger_id TEXT NOT NULL DEFAULT '',
      alerted_at TEXT NOT NULL DEFAULT '',
      resolution_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ledger_ws_paid ON financial_ledger(workspace_id, paid_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ledger_ws_phone ON financial_ledger(workspace_id, phone);
    CREATE INDEX IF NOT EXISTS idx_ledger_ws_status ON financial_ledger(workspace_id, status, settlement_id);
    CREATE INDEX IF NOT EXISTS idx_settle_ws ON split_settlements(workspace_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_links_ws ON tracked_links(workspace_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_links_ws_phone ON tracked_links(workspace_id, phone);
    CREATE INDEX IF NOT EXISTS idx_claims_ws ON payment_claims(workspace_id, claimed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_claims_status ON payment_claims(status, claimed_at);

    CREATE TABLE IF NOT EXISTS voice_profiles (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      gender TEXT NOT NULL DEFAULT 'male',
      base_lang TEXT NOT NULL DEFAULT 'pt-BR',
      default_style TEXT NOT NULL DEFAULT 'natural',
      mic_profile TEXT NOT NULL DEFAULT 'whatsapp_real',
      notes TEXT NOT NULL DEFAULT '',
      rel_path TEXT NOT NULL,
      mimetype TEXT NOT NULL DEFAULT 'audio/wav',
      duration_sec REAL NOT NULL DEFAULT 0,
      quality TEXT NOT NULL DEFAULT 'boa',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      audio_hash TEXT NOT NULL DEFAULT '',
      encrypted INTEGER NOT NULL DEFAULT 1,
      is_shared INTEGER NOT NULL DEFAULT 0,
      external_voice_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_voices_ws ON voice_profiles(workspace_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pwreset_email ON password_resets(email, created_at DESC);

    CREATE TABLE IF NOT EXISTS billing_events (
      id TEXT PRIMARY KEY,
      external_event_id TEXT UNIQUE NOT NULL,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      provider TEXT NOT NULL DEFAULT 'pix',
      event_type TEXT NOT NULL DEFAULT 'payment.paid',
      amount_cents INTEGER NOT NULL DEFAULT 0,
      plan_name TEXT NOT NULL DEFAULT '',
      days_added INTEGER NOT NULL DEFAULT 0,
      credits_added INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'applied',
      raw_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_billing_ws ON billing_events(workspace_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS billing_orders (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      provider TEXT NOT NULL DEFAULT 'mercadopago',
      mp_payment_id TEXT UNIQUE NOT NULL,
      item_key TEXT NOT NULL,
      item_kind TEXT NOT NULL DEFAULT 'plan',
      plan_name TEXT NOT NULL DEFAULT '',
      plan_cycle TEXT NOT NULL DEFAULT '',
      days_added INTEGER NOT NULL DEFAULT 0,
      credits_added INTEGER NOT NULL DEFAULT 0,
      send_limit INTEGER NOT NULL DEFAULT 0,
      max_channels INTEGER NOT NULL DEFAULT 0,
      ai_quota INTEGER NOT NULL DEFAULT 0,
      amount_cents INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      qr_code TEXT NOT NULL DEFAULT '',
      qr_code_base64 TEXT NOT NULL DEFAULT '',
      ticket_url TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL DEFAULT '',
      paid_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_billing_orders_ws ON billing_orders(workspace_id, created_at DESC);
  `);

  // Safe schema migrations for existing SQLite databases (preserves live sessions & data)
  {
    const addColIfMissing = (table, col, ddl) => {
      const cols = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
      if (!cols.has(col)) {
        try { db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`); } catch {}
      }
    };
    addColIfMissing('sessions', 'ip', "ip TEXT NOT NULL DEFAULT ''");
    addColIfMissing('sessions', 'user_agent', "user_agent TEXT NOT NULL DEFAULT ''");
    addColIfMissing('sessions', 'device_label', "device_label TEXT NOT NULL DEFAULT ''");
    addColIfMissing('sessions', 'auth_method', "auth_method TEXT NOT NULL DEFAULT 'password'");
    addColIfMissing('sessions', 'last_seen_at', "last_seen_at TEXT NOT NULL DEFAULT ''");
    addColIfMissing('sessions', 'initial_ip', "initial_ip TEXT NOT NULL DEFAULT ''");
    addColIfMissing('sessions', 'initial_country', "initial_country TEXT NOT NULL DEFAULT ''");
    addColIfMissing('sessions', 'initial_asn', "initial_asn TEXT NOT NULL DEFAULT ''");
    addColIfMissing('sessions', 'ua_family', "ua_family TEXT NOT NULL DEFAULT ''");
    addColIfMissing('sessions', 'impersonate_workspace_id', "impersonate_workspace_id TEXT NOT NULL DEFAULT ''");

    addColIfMissing('workspaces', 'monthly_send_limit', 'monthly_send_limit INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('workspaces', 'send_used_month', "send_used_month TEXT NOT NULL DEFAULT ''");
    addColIfMissing('workspaces', 'send_used_count', 'send_used_count INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('workspaces', 'plan_expires_at', "plan_expires_at TEXT NOT NULL DEFAULT ''");
    addColIfMissing('workspaces', 'auto_pause_expired', 'auto_pause_expired INTEGER NOT NULL DEFAULT 1');
    addColIfMissing('workspaces', 'plan_name', "plan_name TEXT NOT NULL DEFAULT 'Pro'");
    addColIfMissing('workspaces', 'plan_cycle', "plan_cycle TEXT NOT NULL DEFAULT 'monthly'");
    addColIfMissing('workspaces', 'credit_balance', 'credit_balance INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('workspaces', 'webhook_stop_on_reply', 'webhook_stop_on_reply INTEGER NOT NULL DEFAULT 1');
    addColIfMissing('workspaces', 'auto_optout_enabled', 'auto_optout_enabled INTEGER NOT NULL DEFAULT 1');
    addColIfMissing('workspaces', 'auto_optout_keywords', "auto_optout_keywords TEXT NOT NULL DEFAULT 'sair,parar,pare,stop,cancelar,remover,descadastrar,nao quero,não quero'");
    addColIfMissing('workspaces', 'owner_phone', "owner_phone TEXT NOT NULL DEFAULT ''");
    addColIfMissing('workspaces', 'recovery_notified_at', "recovery_notified_at TEXT NOT NULL DEFAULT ''");
    addColIfMissing('workspaces', 'signup_plan_hint', "signup_plan_hint TEXT NOT NULL DEFAULT ''");

    addColIfMissing('users', 'totp_secret', "totp_secret TEXT NOT NULL DEFAULT ''");
    addColIfMissing('users', 'totp_enabled', 'totp_enabled INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('users', 'totp_backup_codes_json', "totp_backup_codes_json TEXT NOT NULL DEFAULT '[]'");
    addColIfMissing('users', 'login_claimed', 'login_claimed INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('users', 'username', "username TEXT NOT NULL DEFAULT ''");
    try { db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username) WHERE username != ''"); } catch {}

    addColIfMissing('channels', 'daily_limit', 'daily_limit INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('channels', 'consecutive_fails', 'consecutive_fails INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('channels', 'circuit_breaker_max', 'circuit_breaker_max INTEGER NOT NULL DEFAULT 5');
    addColIfMissing('channels', 'paused_until', "paused_until TEXT NOT NULL DEFAULT ''");
    addColIfMissing('media_assets', 'encrypted', 'encrypted INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('media_assets', 'meta_json', "meta_json TEXT NOT NULL DEFAULT '{}'");
    addColIfMissing('channels', 'last_error_reason', "last_error_reason TEXT NOT NULL DEFAULT ''");
    addColIfMissing('channels', 'proxy_url', "proxy_url TEXT NOT NULL DEFAULT ''");
    addColIfMissing('channels', 'warmup_enabled', 'warmup_enabled INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('channels', 'warmup_started_at', "warmup_started_at TEXT NOT NULL DEFAULT ''");

    addColIfMissing('campaigns', 'scheduled_start_at', "scheduled_start_at TEXT NOT NULL DEFAULT ''");
    addColIfMissing('campaigns', 'media_id', "media_id TEXT NOT NULL DEFAULT ''");
    addColIfMissing('campaigns', 'voice_json', "voice_json TEXT NOT NULL DEFAULT '{}'");
    addColIfMissing('campaigns', 'pre_check_wa', 'pre_check_wa INTEGER NOT NULL DEFAULT 1');

    addColIfMissing('webhook_events', 'cadence_group_id', "cadence_group_id TEXT NOT NULL DEFAULT ''");
    addColIfMissing('webhook_events', 'step_index', 'step_index INTEGER NOT NULL DEFAULT 1');
    addColIfMissing('webhook_events', 'step_total', 'step_total INTEGER NOT NULL DEFAULT 1');
    addColIfMissing('webhook_events', 'step_message', "step_message TEXT NOT NULL DEFAULT ''");
    addColIfMissing('webhook_events', 'media_id', "media_id TEXT NOT NULL DEFAULT ''");
    addColIfMissing('webhook_events', 'voice_json', "voice_json TEXT NOT NULL DEFAULT '{}'");
    addColIfMissing('webhook_events', 'attributed_revenue', 'attributed_revenue REAL NOT NULL DEFAULT 0');
    addColIfMissing('webhook_events', 'attributed_send_log_id', 'attributed_send_log_id INTEGER NOT NULL DEFAULT 0');

    addColIfMissing('send_logs', 'media_kind', "media_kind TEXT NOT NULL DEFAULT ''");
    addColIfMissing('send_logs', 'media_file', "media_file TEXT NOT NULL DEFAULT ''");
    addColIfMissing('incoming_replies', 'media_type', "media_type TEXT NOT NULL DEFAULT ''");
    addColIfMissing('incoming_replies', 'media_file', "media_file TEXT NOT NULL DEFAULT ''");
    addColIfMissing('incoming_replies', 'payment_claim', 'payment_claim INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('voice_profiles', 'is_shared', 'is_shared INTEGER NOT NULL DEFAULT 0');

    try {
      db.prepare(`
        UPDATE channels
           SET consecutive_fails = 0,
               paused_until = '',
               last_error_reason = ''
         WHERE consecutive_fails > 0
           AND (last_error_reason LIKE '%QR%' OR last_error_reason LIKE '%conectado%' OR last_error_reason LIKE '%conecte%' OR last_error_reason = '')
      `).run();
    } catch {}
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
    // Ensure composite indexes for hot paths (thermometer, replies, sessions, webhooks, billing orders)
    try {
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_logs_ws_ch_ok_at ON send_logs(workspace_id, channel_id, ok, at DESC);
        CREATE INDEX IF NOT EXISTS idx_replies_ws_ch_created ON incoming_replies(workspace_id, channel_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_replies_ws_phone ON incoming_replies(workspace_id, phone, id DESC);
        CREATE INDEX IF NOT EXISTS idx_channels_ws ON channels(workspace_id, is_default DESC, created_at ASC);
        CREATE INDEX IF NOT EXISTS idx_sessions_ws ON sessions(workspace_id);
        CREATE INDEX IF NOT EXISTS idx_sessions_exp ON sessions(expires_at);
        CREATE INDEX IF NOT EXISTS idx_billing_orders_prov_ext ON billing_orders(provider, mp_payment_id);
        CREATE INDEX IF NOT EXISTS idx_wh_ws_status_sched ON webhook_events(workspace_id, status, scheduled_for);
        CREATE INDEX IF NOT EXISTS idx_wh_ws_dedup ON webhook_events(workspace_id, source, order_ref, occasion, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_lists_ws ON contact_lists(workspace_id, updated_at DESC);
        CREATE TABLE IF NOT EXISTS jid_cache (
          channel_id TEXT NOT NULL,
          phone TEXT NOT NULL,
          jid TEXT NOT NULL,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (channel_id, phone)
        );
        CREATE INDEX IF NOT EXISTS idx_jid_cache_updated ON jid_cache(updated_at);
      `);
    } catch {}

    const now = new Date().toISOString();
    const envApiKey = String(process.env.DISPATCH_API_KEY || '').trim();
    const rawLegacyKey = Array.isArray(legacyConfig.apiKeys) ? String(legacyConfig.apiKeys[0] || '').trim() : '';
    const safeLegacyKey = rawLegacyKey && !/^change[_-]?me$/i.test(rawLegacyKey) ? rawLegacyKey : '';
    const fallbackKey = safeLegacyKey || randomToken('dsp_', 20);
    const adminApiKey = (envApiKey && !/^change[_-]?me$/i.test(envApiKey)) ? envApiKey : fallbackKey;
    const prefix = String(process.env.PHONE_PREFIX || legacyConfig.phoneCountryPrefix || '55').trim() || '55';

    let adminWs = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(ADMIN_WORKSPACE_ID);
    if (!adminWs) {
      db.prepare(`
        INSERT INTO workspaces (
          id, name, slug, status, api_key, webhook_token,
          ai_mode, ai_monthly_quota, ai_used_month, ai_used_count,
          max_channels, phone_prefix, created_at
        ) VALUES (?, ?, ?, 'active', ?, ?, 'included', 0, ?, 0, 999, ?, ?)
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
    } else {
      if (envApiKey && !/^change[_-]?me$/i.test(envApiKey) && adminWs.api_key !== envApiKey) {
        try {
          db.prepare('UPDATE workspaces SET api_key = ? WHERE id = ?').run(envApiKey, ADMIN_WORKSPACE_ID);
        } catch {}
      } else if (/^change[_-]?me$/i.test(String(adminWs.api_key || '').trim())) {
        try {
          db.prepare('UPDATE workspaces SET api_key = ? WHERE id = ?').run(randomToken('dsp_', 20), ADMIN_WORKSPACE_ID);
        } catch {}
      }
      if (Number(adminWs.max_channels || 0) <= 5) {
        try {
          db.prepare('UPDATE workspaces SET max_channels = 999 WHERE id = ?').run(ADMIN_WORKSPACE_ID);
        } catch {}
      }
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

    db.prepare("UPDATE users SET login_claimed = 1 WHERE role = 'admin'").run();

    // Purge expired sessions on boot
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);

    // Seed 1 default canary token so perimeter traps can plant it immediately
    const canaryCnt = db.prepare('SELECT COUNT(*) AS n FROM canary_tokens').get()?.n || 0;
    if (canaryCnt === 0) {
      db.prepare(`
        INSERT INTO canary_tokens (id, token, label, hits, created_at)
        VALUES (?, ?, ?, 0, ?)
      `).run('cnr_' + crypto.randomBytes(6).toString('hex'), randomToken('dsp_live_', 18), 'Isca Padrão (Painel Falso / .env)', now);
    }

    return { bootstrapCredentials };
  }

  const bootInfo = bootstrap();

  function todayKeyBr(date = new Date()) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(date);
      const y = parts.find((p) => p.type === 'year')?.value || String(date.getUTCFullYear());
      const m = parts.find((p) => p.type === 'month')?.value || String(date.getUTCMonth() + 1).padStart(2, '0');
      const d = parts.find((p) => p.type === 'day')?.value || String(date.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    } catch {
      return date.toISOString().slice(0, 10);
    }
  }

  function parseCurrencyNumber(raw) {
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
    const s = String(raw || '').trim();
    if (!s) return 0;
    const cleaned = s.replace(/[^\d.,-]/g, '');
    if (!cleaned) return 0;
    // Handle pt-BR "1.297,50" vs US "1,297.50"
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    let norm = cleaned;
    if (lastComma > lastDot) {
      norm = cleaned.replace(/\./g, '').replace(',', '.');
    } else if (lastDot > lastComma) {
      norm = cleaned.replace(/,/g, '');
    } else {
      norm = cleaned.replace(',', '.');
    }
    const n = Number(norm);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function checkWorkspacePlanStatus(ws) {
    if (!ws) {
      return { active: false, canLogin: false, locked: true, pendingPayment: false, expired: false, reason: 'Conta não encontrada.' };
    }
    if (ws.id === ADMIN_WORKSPACE_ID) {
      return { active: true, canLogin: true, locked: false, pendingPayment: false, expired: false, reason: '' };
    }
    if (ws.status === 'pending_review') {
      return {
        active: false,
        canLogin: false,
        locked: true,
        pendingPayment: false,
        expired: false,
        reason: 'Cadastro em processamento. Aguarde a liberação.',
      };
    }
    if (ws.status === 'refused') {
      return {
        active: false,
        canLogin: false,
        locked: true,
        pendingPayment: false,
        expired: false,
        reason: 'Cadastro recusado.',
      };
    }
    if (ws.status === 'pending_payment') {
      return {
        active: false,
        canLogin: true,
        locked: true,
        pendingPayment: true,
        expired: false,
        reason: 'Escolha um plano ou um pacote de créditos para disparar.',
      };
    }
    if (ws.status !== 'active') {
      return {
        active: false,
        canLogin: false,
        locked: true,
        pendingPayment: false,
        expired: false,
        reason: 'Esta conta está pausada. Fale com o administrador.',
      };
    }
    if (ws.planExpiresAt && /^\d{4}-\d{2}-\d{2}$/.test(ws.planExpiresAt)) {
      const today = todayKeyBr();
      if (ws.planExpiresAt < today) {
        return {
          active: false,
          canLogin: true,
          locked: true,
          pendingPayment: false,
          expired: true,
          reason: `Plano vencido em ${ws.planExpiresAt}. Renove o plano ou compre um pacote de créditos.`,
        };
      }
    }
    return { active: true, canLogin: true, locked: false, pendingPayment: false, expired: false, reason: '' };
  }

  // ---- Auth & Sessions ----
  function createSession(user, meta = {}) {
    const rawToken = randomToken('sid_', 32);
    const tokenHash = sha256Hex(rawToken);
    const now = new Date();
    const nowIso = now.toISOString();
    const expires = new Date(now.getTime() + 30 * 24 * 3600_000).toISOString();
    const ipClean = String(meta.ip || '').slice(0, 64);
    db.prepare(`
      INSERT INTO sessions (
        token_hash, user_id, workspace_id, expires_at, created_at,
        ip, user_agent, device_label, auth_method, last_seen_at,
        initial_ip, initial_country, initial_asn, ua_family, impersonate_workspace_id
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')
    `).run(
      tokenHash,
      user.id,
      user.workspace_id,
      expires,
      nowIso,
      ipClean,
      String(meta.userAgent || '').slice(0, 320),
      String(meta.deviceLabel || '').slice(0, 80),
      String(meta.authMethod || 'password').slice(0, 24),
      nowIso,
      ipClean,
      String(meta.country || '').slice(0, 80),
      String(meta.asn || '').slice(0, 60),
      String(meta.uaFamily || '').slice(0, 64)
    );
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso, user.id);
    return { token: rawToken, tokenHash, expiresAt: expires };
  }

  function getSessionContext(rawToken, clientIp = '') {
    if (!rawToken) return null;
    const tokenHash = sha256Hex(rawToken);
    const row = db.prepare(`
      SELECT
        s.token_hash, s.expires_at, s.last_seen_at, s.ip AS session_ip,
        s.initial_ip, s.initial_country, s.initial_asn, s.ua_family, s.impersonate_workspace_id,
        s.device_label, s.auth_method,
        u.id AS user_id, u.email, u.username AS user_username, u.name AS user_name, u.role, u.active AS user_active, u.totp_enabled, u.login_claimed,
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
    const baseWs = extractWorkspaceRow(row);
    const planCheck = checkWorkspacePlanStatus(baseWs);
    if (!row.user_active || !planCheck.canLogin) return null;

    // Resolve optional Admin impersonation (view/configure client workspace safely)
    let activeWs = baseWs;
    let impersonating = null;
    if (row.role === 'admin' && row.impersonate_workspace_id && row.impersonate_workspace_id !== baseWs.id) {
      const targetWs = getWorkspaceById(row.impersonate_workspace_id);
      if (targetWs) {
        activeWs = targetWs;
        impersonating = {
          active: true,
          workspaceId: targetWs.id,
          workspaceName: targetWs.name,
          adminWorkspaceId: baseWs.id,
        };
      } else {
        try { db.prepare("UPDATE sessions SET impersonate_workspace_id = '' WHERE token_hash = ?").run(tokenHash); } catch {}
      }
    }

    // Throttled session heartbeat update (max once per 60s)
    const lastMs = row.last_seen_at ? Date.parse(row.last_seen_at) : 0;
    if (!Number.isFinite(lastMs) || nowMs - lastMs > 60_000) {
      try {
        db.prepare("UPDATE sessions SET last_seen_at = ?, ip = CASE WHEN ? != '' THEN ? ELSE ip END WHERE token_hash = ?")
          .run(nowIso, String(clientIp || '').slice(0, 64), String(clientIp || '').slice(0, 64), tokenHash);
      } catch {}
    }

    const dispatchQuota = getSendQuotaState(activeWs.id);
    const dispatchLocked = row.role !== 'admin' && !impersonating && Boolean(dispatchQuota.exceeded);
    return {
      authType: 'session',
      sessionHash: tokenHash,
      sessionPrefix: tokenHash.slice(0, 12),
      sessionMeta: {
        ip: row.session_ip || '',
        initialIp: row.initial_ip || row.session_ip || '',
        initialCountry: row.initial_country || '',
        initialAsn: row.initial_asn || '',
        uaFamily: row.ua_family || '',
        deviceLabel: row.device_label || '',
      },
      impersonating,
      accessLocked: dispatchLocked,
      lockReason: dispatchLocked ? (dispatchQuota.lockReason || 'no_balance') : '',
      lockMessage: dispatchLocked ? (dispatchQuota.lockMessage || '') : '',
      user: {
        id: row.user_id,
        email: row.email,
        username: String(row.user_username || '').trim(),
        name: row.user_name,
        role: row.role,
        totpEnabled: Boolean(row.totp_enabled),
        loginClaimed: Boolean(row.login_claimed),
        needsLoginSetup: row.role === 'client'
          && !Number(row.login_claimed)
          && !impersonating,
        workspaceId: activeWs.id,
        realWorkspaceId: baseWs.id,
      },
      workspace: activeWs,
    };
  }

  function setSessionImpersonation(tokenHash, targetWorkspaceId = '') {
    if (!tokenHash) return;
    db.prepare('UPDATE sessions SET impersonate_workspace_id = ? WHERE token_hash = ?')
      .run(String(targetWorkspaceId || '').trim(), tokenHash);
  }

  function revokeSessionByHash(tokenHash) {
    if (!tokenHash) return;
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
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

  function workspaceOwnerLabel(workspaceId) {
    const row = db.prepare(`
      SELECT username, name FROM users
      WHERE workspace_id = ? AND active = 1
      ORDER BY CASE role WHEN 'client' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, created_at ASC
      LIMIT 1
    `).get(workspaceId);
    return String(row?.username || row?.name || '').trim();
  }

  function getApiKeyContext(apiKey) {
    const clean = String(apiKey || '').trim();
    if (!clean) return null;
    const wsRow = db.prepare('SELECT * FROM workspaces WHERE api_key = ?').get(clean);
    if (!wsRow) return null;
    const ws = extractWorkspaceRow(wsRow);
    const planCheck = checkWorkspacePlanStatus(ws);
    if (!planCheck.canLogin) return null;
    const quota = getSendQuotaState(ws.id);
    const dispatchLocked = ws.id !== ADMIN_WORKSPACE_ID && Boolean(quota.exceeded);
    const owner = db
      .prepare('SELECT id, email, username, name, role, totp_enabled, login_claimed FROM users WHERE workspace_id = ? AND active = 1 ORDER BY role ASC, created_at ASC LIMIT 1')
      .get(ws.id);
    return {
      authType: 'apikey',
      accessLocked: dispatchLocked,
      lockReason: dispatchLocked ? (quota.lockReason || 'no_balance') : '',
      lockMessage: dispatchLocked ? (quota.lockMessage || '') : '',
      user: owner
        ? { id: owner.id, email: owner.email, username: String(owner.username || '').trim(), name: owner.name, role: owner.role, totpEnabled: Boolean(owner.totp_enabled), loginClaimed: Boolean(owner.login_claimed), workspaceId: ws.id, realWorkspaceId: ws.id }
        : { id: 'api', email: 'api@key', username: '', name: ws.name, role: ws.id === ADMIN_WORKSPACE_ID ? 'admin' : 'client', totpEnabled: false, workspaceId: ws.id, realWorkspaceId: ws.id },
      workspace: ws,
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
      monthlySendLimit: Number(r.monthly_send_limit || 0),
      sendUsedMonth: r.send_used_month || '',
      sendUsedCount: Number(r.send_used_count || 0),
      planExpiresAt: r.plan_expires_at || '',
      autoPauseExpired: r.auto_pause_expired === undefined ? true : Boolean(r.auto_pause_expired),
      planName: r.plan_name || 'Teste',
      planCycle: normalizePlanCycle(r.plan_cycle, 'monthly'),
      creditBalance: Math.max(0, Math.round(Number(r.credit_balance || 0))),
      maxChannels: Number(r.max_channels) === 0 ? 999 : Math.max(1, Number(r.max_channels || 1)),
      webhookAutoEnabled: Boolean(r.webhook_auto_enabled),
      webhookAutoPosVenda: Boolean(r.webhook_auto_pos_venda),
      webhookDelayMin: Number(r.webhook_delay_min ?? 15),
      webhookWindowStart: r.webhook_window_start || '08:00',
      webhookWindowEnd: r.webhook_window_end || '21:00',
      webhookAiEnabled: Boolean(r.webhook_ai_enabled),
      webhookAiTone: r.webhook_ai_tone || 'natural',
      webhookAiInstruction: r.webhook_ai_instruction || '',
      webhookCooldownHours: Number(r.webhook_cooldown_hours ?? 24),
      webhookStopOnReply: r.webhook_stop_on_reply === undefined ? true : Boolean(r.webhook_stop_on_reply),
      autoOptoutEnabled: r.auto_optout_enabled === undefined ? true : Boolean(r.auto_optout_enabled),
      autoOptoutKeywords: r.auto_optout_keywords || 'sair,parar,pare,stop,cancelar,remover,descadastrar,nao quero,não quero',
      ownerPhone: r.owner_phone || '',
      recoveryNotifiedAt: r.recovery_notified_at || '',
      signupPlanHint: r.signup_plan_hint || '',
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

  function getUserByLogin(login) {
    const clean = String(login || '').trim().toLowerCase();
    if (!clean) return null;
    const byEmail = getUserByEmail(clean);
    if (byEmail) return byEmail;
    return db.prepare('SELECT * FROM users WHERE username = ?').get(clean) || null;
  }

  function getUserById(id) {
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id) || null;
  }

  function updateUserPassword(userId, newPassword) {
    const hash = hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, userId);
  }

  function claimUserLogin(userId, email, password) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Informe um e-mail válido.');
    }
    if (cleanPass.length < 6) throw new Error('A senha precisa ter ao menos 6 caracteres.');
    const user = getUserById(userId);
    if (!user || !user.active) throw new Error('Conta não encontrada.');
    if (user.role !== 'client') throw new Error('Esta conta já tem acesso próprio.');
    const other = getUserByEmail(cleanEmail);
    if (other && other.id !== user.id) throw new Error('Este e-mail já está em outra conta.');
    db.prepare('UPDATE users SET email = ?, password_hash = ?, login_claimed = 1 WHERE id = ?')
      .run(cleanEmail, hashPassword(cleanPass), user.id);
    return { id: user.id, email: cleanEmail, name: user.name, role: user.role };
  }

  function reopenUserLoginClaim(userId) {
    const user = getUserById(userId);
    if (!user || !user.active) throw new Error('Usuário da conta não encontrado.');
    if (user.role === 'admin') throw new Error('Conta admin já entra com chave.');
    db.prepare('UPDATE users SET login_claimed = 0 WHERE id = ?').run(user.id);
    return { id: user.id, email: user.email, loginClaimed: false };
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

  function addDaysYmd(ymd, days) {
    const [y, m, d] = String(ymd || '').split('-').map(Number);
    if (!y || !m || !d) return '';
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + days);
    return dt.toISOString().slice(0, 10);
  }

  function normalizePlanCycle(raw, fallback = 'daily') {
    const s = String(raw || '').trim().toLowerCase();
    if (s === 'daily' || s === 'diario' || s === 'diário') return 'daily';
    if (s === 'weekly' || s === 'semanal') return 'weekly';
    if (s === 'monthly' || s === 'mensal') return 'monthly';
    return fallback;
  }

  function periodKeyForCycle(cycle, date = new Date()) {
    const norm = normalizePlanCycle(cycle, 'monthly');
    if (norm === 'daily') return todayKeyBr(date);
    if (norm !== 'weekly') return currentMonthKey(date);
    const [y, m, d] = todayKeyBr(date).split('-').map(Number);
    const utc = new Date(Date.UTC(y, m - 1, d));
    const day = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    const week = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
    return `${utc.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
  }

  function normalizeMaxChannels(val, fallback = 1) {
    if (val === undefined || val === null || String(val).trim() === '') return fallback;
    const n = Math.round(Number(val));
    if (!Number.isFinite(n)) return fallback;
    if (n <= 0 || n >= 999) return 999;
    return Math.max(1, Math.min(998, n));
  }

  function resolvePlanPreset(preset) {
    const p = String(preset || '').trim().toLowerCase();
    if (!p) return null;
    const exp = (days) => addDaysYmd(todayKeyBr(), days);
    if (p === 'teste' || p === 'test') {
      return { planName: 'Teste', planCycle: 'daily', monthlySendLimit: 150, maxChannels: 1, aiMonthlyQuota: 30, aiMode: 'included', planExpiresAt: exp(3) };
    }
    if (p === 'semanal' || p === 'weekly') {
      return { planName: 'Semanal', planCycle: 'daily', monthlySendLimit: 500, maxChannels: 3, aiMonthlyQuota: 100, aiMode: 'included', planExpiresAt: exp(7) };
    }
    if (p === 'mensal' || p === 'monthly') {
      return { planName: 'Mensal', planCycle: 'daily', monthlySendLimit: 2500, maxChannels: 5, aiMonthlyQuota: 350, aiMode: 'included', planExpiresAt: exp(30) };
    }
    if (p === 'pro') {
      return { planName: 'Pro', planCycle: 'daily', monthlySendLimit: 10000, maxChannels: 999, aiMonthlyQuota: 1000, aiMode: 'included', planExpiresAt: exp(30) };
    }
    return null;
  }

  // ---- Send quota: period allowance first, then credits that do not reset ----
  function getSendQuotaState(workspaceId) {
    const ws = getWorkspaceById(workspaceId);
    const cycle = normalizePlanCycle(ws?.planCycle, 'monthly');
    const period = periodKeyForCycle(cycle);
    if (!ws) {
      return {
        limit: 0, used: 0, remaining: 0, credits: 0, planRemaining: 0, totalRemaining: 0,
        unlimited: false, exceeded: true, locked: true, lockReason: 'paused',
        lockMessage: 'Conta não encontrada.', month: period, period, cycle, planName: '',
      };
    }
    let used = ws.sendUsedCount;
    if (ws.sendUsedMonth !== period) {
      used = 0;
      db.prepare('UPDATE workspaces SET send_used_month = ?, send_used_count = 0 WHERE id = ?').run(period, workspaceId);
    }
    const credits = Math.max(0, Number(ws.creditBalance || 0));
    const planCheck = checkWorkspacePlanStatus(ws);
    const isAdmin = ws.id === ADMIN_WORKSPACE_ID;
    const planOpen = isAdmin || planCheck.active;
    const rawLimit = Math.max(0, Number(ws.monthlySendLimit || 0));
    // Active workspace with monthlySendLimit === 0 explicitly means unlimited sends (0 = ∞)
    const unlimited = isAdmin || (planOpen && rawLimit === 0);
    const limit = planOpen && !unlimited ? rawLimit : 0;
    const planRemaining = unlimited ? 9999999 : (limit > 0 ? Math.max(0, limit - used) : 0);
    // Decision 3A: expired/inactive plan locks panel even if extra credits are stored (credits stay preserved until renewal)
    const totalRemaining = unlimited ? 9999999 : (planOpen ? (planRemaining + credits) : 0);
    const exceeded = !unlimited && (!planOpen || totalRemaining <= 0);
    let lockReason = '';
    let lockMessage = '';
    if (exceeded) {
      if (!planCheck.active) {
        lockReason = planCheck.pendingPayment ? 'pending_payment' : (planCheck.expired ? 'plan_expired' : 'paused');
        lockMessage = planCheck.reason || 'Escolha um plano ou um pacote de créditos para disparar.';
      } else {
        lockReason = 'no_balance';
        lockMessage = cycle === 'daily'
          ? 'A cota diária de hoje acabou e não há créditos extras. Volte amanhã (00:00) ou adicione um pacote de créditos para continuar hoje.'
          : 'A cota do plano acabou e não há créditos. Escolha um plano ou um pacote para voltar a disparar.';
      }
    }
    return {
      limit: unlimited ? 0 : limit,
      used,
      remaining: planRemaining,
      credits,
      planRemaining,
      totalRemaining,
      unlimited,
      exceeded,
      locked: exceeded,
      lockReason,
      lockMessage,
      month: period,
      period,
      cycle,
      planName: ws.planName || '',
    };
  }

  function incrementSendUsage(workspaceId, delta = 1) {
    const n = Math.max(0, Math.round(Number(delta) || 0));
    if (!n) return;
    const ws = getWorkspaceById(workspaceId);
    if (!ws) return;
    const cycle = normalizePlanCycle(ws.planCycle, 'monthly');
    const period = periodKeyForCycle(cycle);
    let used = ws.sendUsedMonth === period ? ws.sendUsedCount : 0;
    let credits = Math.max(0, Number(ws.creditBalance || 0));
    const unlimited = ws.id === ADMIN_WORKSPACE_ID;
    if (unlimited) {
      db.prepare('UPDATE workspaces SET send_used_month = ?, send_used_count = ? WHERE id = ?').run(period, used + n, workspaceId);
      return;
    }
    const planOpen = checkWorkspacePlanStatus(ws).active;
    const room = planOpen && ws.monthlySendLimit > 0 ? Math.max(0, ws.monthlySendLimit - used) : 0;
    const fromPlan = Math.min(n, room);
    const fromCredit = Math.min(Math.max(0, n - fromPlan), credits);
    db.prepare('UPDATE workspaces SET send_used_month = ?, send_used_count = ?, credit_balance = ? WHERE id = ?')
      .run(period, used + fromPlan, credits - fromCredit, workspaceId);
  }

  // ---- User 2FA (TOTP) Helpers ----
  function setUserTotpSecret(userId, secret) {
    db.prepare('UPDATE users SET totp_secret = ? WHERE id = ?').run(String(secret || ''), userId);
  }

  function enableUserTotp(userId, backupCodeHashes = []) {
    db.prepare('UPDATE users SET totp_enabled = 1, totp_backup_codes_json = ? WHERE id = ?')
      .run(JSON.stringify(backupCodeHashes), userId);
  }

  function disableUserTotp(userId) {
    db.prepare("UPDATE users SET totp_enabled = 0, totp_secret = '', totp_backup_codes_json = '[]' WHERE id = ?").run(userId);
  }

  function consumeUserBackupCode(userId, rawCode) {
    const user = getUserById(userId);
    if (!user || !user.totp_enabled) return false;
    const norm = String(rawCode || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!norm) return false;
    const hash = sha256Hex(norm);
    let list = [];
    try { list = JSON.parse(user.totp_backup_codes_json || '[]'); } catch {}
    const idx = list.indexOf(hash);
    if (idx < 0) return false;
    list.splice(idx, 1);
    db.prepare('UPDATE users SET totp_backup_codes_json = ? WHERE id = ?').run(JSON.stringify(list), userId);
    return true;
  }

  // ---- Workspaces / Admin Account Management ----
  function createClientWorkspace({
    workspaceName,
    email,
    userName,
    password,
    aiMode,
    aiMonthlyQuota,
    monthlySendLimit,
    planExpiresAt,
    planName,
    planCycle,
    planPreset = '',
    creditBalance = 0,
    maxChannels,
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

    const preset = resolvePlanPreset(planPreset);
    const validAiMode = ['included', 'byok', 'disabled'].includes(aiMode)
      ? aiMode
      : (preset?.aiMode || 'included');
    const quota = aiMonthlyQuota !== undefined && aiMonthlyQuota !== null && String(aiMonthlyQuota) !== ''
      ? Math.max(0, Math.round(Number(aiMonthlyQuota) || 0))
      : (preset ? preset.aiMonthlyQuota : 2000);
    const sendLim = monthlySendLimit !== undefined && monthlySendLimit !== null && String(monthlySendLimit) !== ''
      ? Math.max(0, Math.round(Number(monthlySendLimit) || 0))
      : (preset ? preset.monthlySendLimit : 0);
    const maxCh = normalizeMaxChannels(maxChannels, preset ? preset.maxChannels : 1);
    const expRaw = String(planExpiresAt || '').trim();
    const expClean = /^\d{4}-\d{2}-\d{2}$/.test(expRaw) ? expRaw : (preset?.planExpiresAt || '');
    const cycleAsked = String(planCycle || '').trim().toLowerCase();
    const cycleClean = cycleAsked
      ? normalizePlanCycle(cycleAsked, preset?.planCycle || 'daily')
      : (preset?.planCycle || 'daily');
    const planClean = String(planName || preset?.planName || 'Pro').trim().slice(0, 32) || 'Pro';
    const credits = Math.max(0, Math.round(Number(creditBalance) || 0));
    const period = periodKeyForCycle(cycleClean);

    db.prepare(`
      INSERT INTO workspaces (
        id, name, slug, status, api_key, webhook_token,
        ai_mode, ai_monthly_quota, ai_used_month, ai_used_count,
        monthly_send_limit, send_used_month, send_used_count, plan_expires_at, plan_name,
        plan_cycle, credit_balance,
        max_channels, phone_prefix, created_at
      ) VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, 0, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      wsId,
      cleanWsName,
      slug,
      randomToken('dsp_', 20),
      randomToken('whk_', 18),
      validAiMode,
      quota,
      currentMonthKey(),
      sendLim,
      period,
      expClean,
      planClean,
      cycleClean,
      credits,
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

  function registerPublicAccount({ username, name, email, password, phone = '', planHint = '' }) {
    const cleanUser = String(username || name || '').trim().toLowerCase().replace(/\s+/g, '');
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    const cleanPhone = String(phone || '').replace(/\D/g, '').slice(0, 20);
    const cleanHint = ['teste', 'semanal', 'mensal', 'pro'].includes(String(planHint || '').trim().toLowerCase())
      ? String(planHint || '').trim().toLowerCase()
      : '';
    if (!/^[a-z0-9._-]{3,24}$/.test(cleanUser)) throw new Error('Usuário: 3 a 24 letras ou números, sem espaço.');
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('Informe um e-mail válido.');
    if (cleanPass.length < 6) throw new Error('A senha precisa ter ao menos 6 caracteres.');
    if (cleanPhone.length < 10) throw new Error('Informe um WhatsApp válido com DDD.');
    if (getUserByEmail(cleanEmail)) throw new Error('Este e-mail já está cadastrado.');
    if (db.prepare('SELECT id FROM users WHERE username = ?').get(cleanUser)) throw new Error('Este usuário já existe. Escolha outro.');

    const now = new Date().toISOString();
    const wsId = 'ws_' + crypto.randomBytes(6).toString('hex');
    const userId = 'usr_' + crypto.randomBytes(6).toString('hex');
    const chId = 'ch_' + crypto.randomBytes(6).toString('hex');
    const baseSlug = slugify(cleanUser);
    let slug = baseSlug;
    let suffix = 1;
    while (db.prepare('SELECT id FROM workspaces WHERE slug = ?').get(slug)) {
      slug = `${baseSlug}-${++suffix}`;
    }

    const phoneWithDdi = cleanPhone.startsWith('55') || cleanPhone.length >= 12 ? cleanPhone : `55${cleanPhone}`;
    const period = periodKeyForCycle('monthly');

    const initialStatus = arguments[0]?.requireManualApproval === true ? 'pending_review' : 'pending_payment';
    const initialPlanLabel = initialStatus === 'pending_review' ? 'Em análise' : 'Aguardando Pix';

    db.prepare(`
      INSERT INTO workspaces (
        id, name, slug, status, api_key, webhook_token,
        ai_mode, ai_monthly_quota, ai_used_month, ai_used_count,
        monthly_send_limit, send_used_month, send_used_count, plan_expires_at, plan_name,
        plan_cycle, credit_balance, max_channels, phone_prefix,
        owner_phone, recovery_notified_at, signup_plan_hint, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'included', 0, ?, 0, 0, ?, 0, '', ?, 'monthly', 0, 1, '55', ?, '', ?, ?)
    `).run(
      wsId,
      cleanUser,
      slug,
      initialStatus,
      randomToken('dsp_', 20),
      randomToken('whk_', 18),
      currentMonthKey(),
      period,
      initialPlanLabel,
      phoneWithDdi,
      cleanHint,
      now
    );

    db.prepare(`
      INSERT INTO users (id, workspace_id, email, name, role, password_hash, active, login_claimed, username, created_at)
      VALUES (?, ?, ?, ?, 'client', ?, 1, 1, ?, ?)
    `).run(userId, wsId, cleanEmail, cleanUser, hashPassword(cleanPass), cleanUser, now);

    db.prepare(`
      INSERT INTO channels (id, workspace_id, label, auth_rel_dir, is_default, created_at)
      VALUES (?, ?, 'Principal', ?, 1, ?)
    `).run(chId, wsId, `wa-channels/${chId}`, now);

    return {
      workspace: getWorkspaceById(wsId),
      user: getUserById(userId),
      channelId: chId,
    };
  }

  function listPendingSignupRecovery(delayMin = 15) {
    const mins = Math.max(3, Math.min(240, Number(delayMin) || 15));
    const cutoffMax = new Date(Date.now() - mins * 60_000).toISOString();
    const cutoffMin = new Date(Date.now() - 24 * 3600_000).toISOString();
    const rows = db.prepare(`
      SELECT w.*, u.email AS owner_email, u.name AS owner_name
      FROM workspaces w
      LEFT JOIN users u ON u.workspace_id = w.id AND u.active = 1
      WHERE w.id != ?
        AND w.status IN ('pending_payment', 'pending_review')
        AND w.owner_phone != ''
        AND w.recovery_notified_at = ''
        AND w.created_at <= ?
        AND w.created_at >= ?
      ORDER BY w.created_at ASC
      LIMIT 15
    `).all(ADMIN_WORKSPACE_ID, cutoffMax, cutoffMin);
    return rows.map((r) => ({
      ...extractWorkspaceRow(r),
      ownerEmail: r.owner_email || '',
      ownerName: r.owner_name || r.name,
    }));
  }

  function markWorkspaceRecoveryNotified(workspaceId) {
    db.prepare('UPDATE workspaces SET recovery_notified_at = ? WHERE id = ?')
      .run(new Date().toISOString(), workspaceId);
  }

  function cleanupAbandonedPendingWorkspaces(daysOld = 7) {
    const cutoff = new Date(Date.now() - Math.max(1, Number(daysOld) || 7) * 86400_000).toISOString();
    const rows = db.prepare(`
      SELECT id FROM workspaces
      WHERE id != ?
        AND status = 'pending_payment'
        AND created_at < ?
        AND NOT EXISTS (
          SELECT 1 FROM billing_orders bo WHERE bo.workspace_id = workspaces.id AND bo.status = 'approved'
        )
    `).all(ADMIN_WORKSPACE_ID, cutoff);
    let removed = 0;
    for (const r of rows) {
      db.prepare('DELETE FROM workspaces WHERE id = ?').run(r.id);
      removed += 1;
    }
    return removed;
  }

  function listWorkspacesForAdmin() {
    const rows = db.prepare(`
      SELECT
        w.*,
        (SELECT email FROM users u WHERE u.workspace_id = w.id ORDER BY role ASC, created_at ASC LIMIT 1) AS owner_email,
        (SELECT name FROM users u WHERE u.workspace_id = w.id ORDER BY role ASC, created_at ASC LIMIT 1) AS owner_name,
        (SELECT id FROM users u WHERE u.workspace_id = w.id ORDER BY role ASC, created_at ASC LIMIT 1) AS owner_user_id,
        (SELECT role FROM users u WHERE u.workspace_id = w.id ORDER BY role ASC, created_at ASC LIMIT 1) AS owner_role,
        (SELECT login_claimed FROM users u WHERE u.workspace_id = w.id ORDER BY role ASC, created_at ASC LIMIT 1) AS owner_login_claimed,
        (SELECT username FROM users u WHERE u.workspace_id = w.id ORDER BY role ASC, created_at ASC LIMIT 1) AS owner_username,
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
      ownerLoginClaimed: Boolean(r.owner_login_claimed),
      ownerUsername: r.owner_username || '',
      lastLoginAt: r.last_login_at || '',
      channelCount: Number(r.channel_count || 0),
      totalSent: Number(r.total_sent || 0),
      totalContacts: Number(r.total_contacts || 0),
    }));
  }

  function updateWorkspaceAdmin(workspaceId, patch = {}) {
    const ws = getWorkspaceById(workspaceId);
    if (!ws) throw new Error('Conta não encontrada.');
    const preset = resolvePlanPreset(patch.planPreset);
    const name = patch.name !== undefined ? String(patch.name).trim() || ws.name : ws.name;
    const status =
      workspaceId === ADMIN_WORKSPACE_ID
        ? 'active'
        : ['active', 'paused', 'pending_payment', 'pending_review', 'refused'].includes(patch.status)
          ? patch.status
          : ws.status;
    const aiMode = ['included', 'byok', 'disabled'].includes(patch.aiMode) ? patch.aiMode : ws.aiMode;
    const aiMonthlyQuota =
      patch.aiMonthlyQuota !== undefined
        ? Math.max(0, Math.round(Number(patch.aiMonthlyQuota) || 0))
        : (preset?.aiMonthlyQuota ?? ws.aiMonthlyQuota);
    const monthlySendLimit =
      patch.monthlySendLimit !== undefined
        ? Math.max(0, Math.round(Number(patch.monthlySendLimit) || 0))
        : (preset ? preset.monthlySendLimit : ws.monthlySendLimit);
    const planExpiresAt =
      patch.planExpiresAt !== undefined
        ? (/^\d{4}-\d{2}-\d{2}$/.test(String(patch.planExpiresAt || '').trim()) ? String(patch.planExpiresAt).trim() : '')
        : (preset?.planExpiresAt || ws.planExpiresAt);
    const planName =
      patch.planName !== undefined
        ? String(patch.planName || preset?.planName || 'Pro').trim().slice(0, 32) || 'Pro'
        : (preset?.planName || ws.planName);
    const cycleAsked = patch.planCycle !== undefined ? String(patch.planCycle || '').trim().toLowerCase() : '';
    const planCycle = cycleAsked
      ? normalizePlanCycle(cycleAsked, preset?.planCycle || ws.planCycle || 'daily')
      : (preset?.planCycle || ws.planCycle || 'daily');
    let creditBalance = Math.max(0, Math.round(Number(ws.creditBalance || 0)));
    if (patch.creditBalance !== undefined && patch.creditBalance !== null && String(patch.creditBalance) !== '') {
      creditBalance = Math.max(0, Math.round(Number(patch.creditBalance) || 0));
    }
    if (patch.addCredits !== undefined && patch.addCredits !== null && String(patch.addCredits) !== '') {
      creditBalance = Math.max(0, creditBalance + Math.round(Number(patch.addCredits) || 0));
    }
    const autoPauseExpired =
      patch.autoPauseExpired !== undefined
        ? (patch.autoPauseExpired ? 1 : 0)
        : (ws.autoPauseExpired ? 1 : 0);
    const maxChannels =
      patch.maxChannels !== undefined
        ? normalizeMaxChannels(patch.maxChannels, ws.maxChannels)
        : (preset?.maxChannels || ws.maxChannels);

    db.prepare(`
      UPDATE workspaces
      SET name = ?, status = ?, ai_mode = ?, ai_monthly_quota = ?, max_channels = ?,
          monthly_send_limit = ?, plan_expires_at = ?, plan_name = ?, plan_cycle = ?,
          credit_balance = ?, auto_pause_expired = ?
      WHERE id = ?
    `).run(
      name, status, aiMode, aiMonthlyQuota, maxChannels,
      monthlySendLimit, planExpiresAt, planName, planCycle,
      creditBalance, autoPauseExpired, workspaceId
    );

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
    const stopOnReply = patch.webhookStopOnReply !== undefined ? (patch.webhookStopOnReply ? 1 : 0) : (ws.webhookStopOnReply ? 1 : 0);
    const autoOptout = patch.autoOptoutEnabled !== undefined ? (patch.autoOptoutEnabled ? 1 : 0) : (ws.autoOptoutEnabled ? 1 : 0);
    const optoutKw = patch.autoOptoutKeywords !== undefined
      ? String(patch.autoOptoutKeywords || '').slice(0, 320)
      : ws.autoOptoutKeywords;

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
          webhook_cooldown_hours = ?,
          webhook_stop_on_reply = ?,
          auto_optout_enabled = ?,
          auto_optout_keywords = ?
      WHERE id = ?
    `).run(autoEnabled, autoPosVenda, delayMin, winStart, winEnd, aiEnabled, aiTone, aiInstruction, cooldownHours, stopOnReply, autoOptout, optoutKw, workspaceId);

    return getWorkspaceById(workspaceId);
  }

  // ---- Channels (Multi-WhatsApp + Daily Cap + Circuit Breaker) ----
  function mapChannelRow(c) {
    return {
      id: c.id,
      workspaceId: c.workspace_id,
      label: c.label,
      authRelDir: c.auth_rel_dir,
      isDefault: Boolean(c.is_default),
      dailyLimit: Number(c.daily_limit || 0),
      consecutiveFails: Number(c.consecutive_fails || 0),
      circuitBreakerMax: Number(c.circuit_breaker_max || 5),
      pausedUntil: c.paused_until || '',
      lastErrorReason: c.last_error_reason || '',
      proxyUrl: c.proxy_url || '',
      warmupEnabled: Boolean(c.warmup_enabled),
      warmupStartedAt: c.warmup_started_at || '',
      createdAt: c.created_at,
    };
  }

  function listChannels(workspaceId) {
    return db
      .prepare('SELECT * FROM channels WHERE workspace_id = ? ORDER BY is_default DESC, created_at ASC')
      .all(workspaceId)
      .map(mapChannelRow);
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
      .map(mapChannelRow);
  }

  function getChannelById(workspaceId, channelId) {
    const c = db
      .prepare('SELECT * FROM channels WHERE workspace_id = ? AND id = ?')
      .get(workspaceId, channelId);
    return c ? mapChannelRow(c) : null;
  }

  function countChannelSentToday(channelId) {
    const todayPrefix = todayKeyBr();
    // Match sends from last 24h converted by Brazil midnight approximation using UTC-3 offset
    const nowBrStart = new Date(`${todayPrefix}T00:00:00-03:00`).toISOString();
    return Number(
      db.prepare("SELECT COUNT(*) AS n FROM send_logs WHERE channel_id = ? AND ok = 1 AND source NOT IN ('wa_sync', 'phone_human') AND at >= ?")
        .get(channelId, nowBrStart)?.n || 0
    );
  }

  function getChannelTelemetry(workspaceId, channelId) {
    const now = Date.now();
    const iso24h = new Date(now - 24 * 3600_000).toISOString();
    const iso6h = new Date(now - 6 * 3600_000).toISOString();
    const iso7d = new Date(now - 7 * 86400_000).toISOString();

    const s7 = db.prepare(`
      SELECT
        SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) AS sent7d,
        SUM(CASE WHEN ok = 0 AND mode != 'auto_skip' THEN 1 ELSE 0 END) AS failed7d,
        MIN(at) AS firstAt
      FROM send_logs
      WHERE workspace_id = ? AND (channel_id = ? OR channel_id = '') AND source NOT IN ('wa_sync', 'phone_human') AND at >= ?
    `).get(workspaceId, channelId, iso7d) || {};

    const s24 = db.prepare(`
      SELECT
        SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) AS sent24h,
        SUM(CASE WHEN ok = 0 AND mode != 'auto_skip' THEN 1 ELSE 0 END) AS failed24h
      FROM send_logs
      WHERE workspace_id = ? AND channel_id = ? AND source NOT IN ('wa_sync', 'phone_human') AND at >= ?
    `).get(workspaceId, channelId, iso24h) || {};

    const s6 = db.prepare(`
      SELECT SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) AS sent6h
      FROM send_logs
      WHERE workspace_id = ? AND channel_id = ? AND source NOT IN ('wa_sync', 'phone_human') AND at >= ?
    `).get(workspaceId, channelId, iso6h) || {};

    const earliestRow = db.prepare(`
      SELECT MIN(at) AS firstEverAt FROM send_logs WHERE workspace_id = ? AND channel_id = ? AND ok = 1
    `).get(workspaceId, channelId) || {};

    const r7 = db.prepare(`
      SELECT COUNT(*) AS n FROM incoming_replies
      WHERE workspace_id = ? AND (channel_id = ? OR channel_id = '') AND created_at >= ?
    `).get(workspaceId, channelId, iso7d) || {};

    const r24 = db.prepare(`
      SELECT COUNT(*) AS n FROM incoming_replies
      WHERE workspace_id = ? AND (channel_id = ? OR channel_id = '') AND created_at >= ?
    `).get(workspaceId, channelId, iso24h) || {};

    const r6 = db.prepare(`
      SELECT COUNT(*) AS n FROM incoming_replies
      WHERE workspace_id = ? AND (channel_id = ? OR channel_id = '') AND created_at >= ?
    `).get(workspaceId, channelId, iso6h) || {};

    return {
      sent7d: Number(s7.sent7d || 0),
      failed7d: Number(s7.failed7d || 0),
      sent24h: Number(s24.sent24h || 0),
      failed24h: Number(s24.failed24h || 0),
      sent6h: Number(s6.sent6h || 0),
      replies7d: Number(r7.n || 0),
      replies24h: Number(r24.n || 0),
      replies6h: Number(r6.n || 0),
      firstEverSendAt: earliestRow.firstEverAt || s7.firstAt || '',
    };
  }

  function updateChannelSettings(workspaceId, channelId, patch = {}) {
    const ch = getChannelById(workspaceId, channelId);
    if (!ch) throw new Error('Canal não encontrado.');
    const label = patch.label !== undefined ? (String(patch.label).trim().slice(0, 40) || ch.label) : ch.label;
    const dailyLimit = patch.dailyLimit !== undefined ? Math.max(0, Math.min(50000, Math.round(Number(patch.dailyLimit) || 0))) : ch.dailyLimit;
    const circuitBreakerMax = patch.circuitBreakerMax !== undefined ? Math.max(2, Math.min(50, Math.round(Number(patch.circuitBreakerMax) || 5))) : ch.circuitBreakerMax;
    let proxyUrl = ch.proxyUrl || '';
    if (patch.proxyUrl !== undefined && patch.proxyUrl !== '__KEEP__') {
      const cleanProxy = String(patch.proxyUrl || '').trim().slice(0, 260);
      if (cleanProxy && !/^(https?|socks4|socks5h?):\/\/.+/i.test(cleanProxy)) {
        throw new Error('Proxy inválido. Use http://, https:// ou socks5://usuario:senha@host:porta');
      }
      proxyUrl = cleanProxy;
    }
    const warmupEnabled = patch.warmupEnabled !== undefined ? (patch.warmupEnabled ? 1 : 0) : (ch.warmupEnabled ? 1 : 0);
    let warmupStartedAt = ch.warmupStartedAt || '';
    if (warmupEnabled && !warmupStartedAt) {
      warmupStartedAt = todayKeyBr();
    } else if (patch.warmupReset) {
      warmupStartedAt = todayKeyBr();
    } else if (!warmupEnabled && patch.warmupEnabled === false) {
      warmupStartedAt = '';
    }
    const resetHealth = Boolean(patch.resetHealth);
    if (resetHealth) {
      db.prepare("UPDATE channels SET label = ?, daily_limit = ?, circuit_breaker_max = ?, proxy_url = ?, warmup_enabled = ?, warmup_started_at = ?, consecutive_fails = 0, paused_until = '', last_error_reason = '' WHERE id = ? AND workspace_id = ?")
        .run(label, dailyLimit, circuitBreakerMax, proxyUrl, warmupEnabled, warmupStartedAt, channelId, workspaceId);
    } else {
      db.prepare('UPDATE channels SET label = ?, daily_limit = ?, circuit_breaker_max = ?, proxy_url = ?, warmup_enabled = ?, warmup_started_at = ? WHERE id = ? AND workspace_id = ?')
        .run(label, dailyLimit, circuitBreakerMax, proxyUrl, warmupEnabled, warmupStartedAt, channelId, workspaceId);
    }
    return getChannelById(workspaceId, channelId);
  }

  function recordChannelSendOutcome(channelId, ok, errorMsg = '') {
    if (!channelId) return { tripped: false };
    if (ok) {
      db.prepare("UPDATE channels SET consecutive_fails = 0, last_error_reason = '' WHERE id = ?").run(channelId);
      return { tripped: false };
    }
    const row = db.prepare('SELECT consecutive_fails, circuit_breaker_max, paused_until FROM channels WHERE id = ?').get(channelId);
    if (!row) return { tripped: false };
    const nextFails = Number(row.consecutive_fails || 0) + 1;
    const maxFails = Math.max(2, Number(row.circuit_breaker_max || 5));
    const wasPaused = Boolean(row.paused_until && row.paused_until > new Date().toISOString());
    if (nextFails >= maxFails) {
      const pauseUntil = new Date(Date.now() + 30 * 60_000).toISOString();
      db.prepare('UPDATE channels SET consecutive_fails = ?, paused_until = ?, last_error_reason = ? WHERE id = ?')
        .run(nextFails, pauseUntil, String(errorMsg || 'Circuit-breaker acionado').slice(0, 220), channelId);
      return { tripped: !wasPaused, channelId, consecutiveFails: nextFails, pausedUntil: pauseUntil, errorMsg: String(errorMsg || '') };
    } else {
      db.prepare('UPDATE channels SET consecutive_fails = ?, last_error_reason = ? WHERE id = ?')
        .run(nextFails, String(errorMsg || '').slice(0, 220), channelId);
      return { tripped: false };
    }
  }

  function getDefaultChannel(workspaceId) {
    const chs = listChannels(workspaceId);
    return chs[0] || null;
  }

  function createChannel(workspaceId, label) {
    const ws = getWorkspaceById(workspaceId);
    if (!ws) throw new Error('Conta não encontrada.');
    const existing = listChannels(workspaceId);
    if (ws.maxChannels > 0 && ws.maxChannels < 999 && existing.length >= ws.maxChannels) {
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
    const res = db.prepare(`
      INSERT INTO send_logs (workspace_id, channel_id, at, phone, name, occasion, message, source, ok, status, response, mode, provider, media_kind, media_file)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      String(entry.provider || 'whatsapp'),
      String(entry.mediaKind || ''),
      String(entry.mediaFile || '').slice(0, 180)
    );
    if (entry.ok) incrementSendUsage(workspaceId, 1);
    return Number(res.lastInsertRowid || 0);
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
        mediaKind: r.media_kind || '',
        mediaFile: r.media_file || '',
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
      .prepare("SELECT phone, at, occasion FROM send_logs WHERE workspace_id = ? AND ok = 1 AND source NOT IN ('wa_sync', 'phone_human') AND at >= ? ORDER BY id DESC")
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
    const schedAt = String(payload.scheduledStartAt || '').trim();
    const isFuture = schedAt && Date.parse(schedAt) > Date.now() + 15_000;
    const initialStatus = isFuture ? 'scheduled' : 'running';
    db.prepare(`
      INSERT INTO campaigns (
        id, workspace_id, channel_id, status, message, occasion_templates_json,
        interval_sec, interval_max_sec, ai_json, voice_json, pre_check_wa, total, sent, failed, current_index,
        next_send_at, scheduled_start_at, media_id, started_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?)
    `).run(
      id,
      workspaceId,
      String(payload.channelId || ''),
      initialStatus,
      String(payload.message || ''),
      JSON.stringify(payload.occasionTemplates || {}),
      Number(payload.intervalSec || 60),
      Number(payload.intervalMaxSec || payload.intervalSec || 60),
      JSON.stringify(payload.ai || {}),
      JSON.stringify(payload.voice || {}),
      payload.preCheckWa === false ? 0 : 1,
      payload.items.length,
      isFuture ? schedAt : '',
      isFuture ? schedAt : '',
      String(payload.mediaId || ''),
      now
    );

    const insItem = db.prepare(`
      INSERT INTO campaign_items (
        campaign_id, seq, raw, phone, valid, name, occasion, obs, vars_json,
        base_message, message, source, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued')
    `);
    db.exec('BEGIN IMMEDIATE');
    try {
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
      db.exec('COMMIT');
    } catch (txErr) {
      try { db.exec('ROLLBACK'); } catch {}
      throw txErr;
    }
    return getCampaignById(id);
  }

  function getCampaignById(campaignId) {
    const c = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId);
    if (!c) return null;
    let occTpls = {};
    let ai = {};
    let voice = {};
    try { occTpls = JSON.parse(c.occasion_templates_json || '{}'); } catch {}
    try { ai = JSON.parse(c.ai_json || '{}'); } catch {}
    try { voice = JSON.parse(c.voice_json || '{}'); } catch {}
    return {
      id: c.id,
      workspaceId: c.workspace_id,
      channelId: c.channel_id,
      status: c.status,
      running: c.status === 'running',
      paused: c.status === 'paused',
      scheduled: c.status === 'scheduled',
      scheduledStartAt: c.scheduled_start_at || '',
      mediaId: c.media_id || '',
      message: c.message,
      occasionTemplates: occTpls,
      intervalSec: c.interval_sec,
      intervalMaxSec: c.interval_max_sec,
      ai,
      voice,
      preCheckWa: c.pre_check_wa !== 0,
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

  function getDueScheduledCampaigns(nowIso) {
    return db
      .prepare(`
        SELECT c.id FROM campaigns c
        JOIN workspaces w ON w.id = c.workspace_id
        WHERE c.status = 'scheduled'
          AND c.scheduled_start_at != ''
          AND c.scheduled_start_at <= ?
          AND w.status = 'active'
        ORDER BY c.scheduled_start_at ASC
      `)
      .all(nowIso)
      .map((r) => getCampaignById(r.id))
      .filter(Boolean);
  }

  function listUpcomingScheduledCampaigns(workspaceId) {
    return db
      .prepare(`
        SELECT id FROM campaigns
        WHERE workspace_id = ? AND status IN ('scheduled', 'paused', 'running')
        ORDER BY started_at DESC
        LIMIT 8
      `)
      .all(workspaceId)
      .map((r) => getCampaignById(r.id))
      .filter(Boolean);
  }

  function cancelQueuedCampaignItemsForPhone(workspaceId, phoneKeys = [], reason = 'Auto opt-out') {
    if (!phoneKeys.length) return 0;
    const rows = db.prepare(`
      SELECT ci.id, ci.phone
      FROM campaign_items ci
      JOIN campaigns c ON c.id = ci.campaign_id
      WHERE c.workspace_id = ? AND c.status IN ('running', 'paused', 'scheduled') AND ci.status = 'queued'
    `).all(workspaceId);
    const set = new Set(phoneKeys);
    const upd = db.prepare("UPDATE campaign_items SET status = 'skipped', error = ? WHERE id = ?");
    let count = 0;
    for (const r of rows) {
      const d = String(r.phone || '').replace(/\D/g, '');
      if (set.has(d)) {
        upd.run(String(reason).slice(0, 140), r.id);
        count++;
      }
    }
    return count;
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

  // ---- Webhook Events & Cadences ----
  function insertWebhookEvent(workspaceId, ev) {
    const id = 'wev_' + crypto.randomBytes(6).toString('hex');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO webhook_events (
        id, workspace_id, source, event_type, occasion, phone, name, email,
        order_ref, amount, vars_json, raw_json, status, scheduled_for,
        cadence_group_id, step_index, step_total, step_message, media_id, voice_json,
        attributed_revenue, attributed_send_log_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      String(ev.cadenceGroupId || ''),
      Number(ev.stepIndex || 1),
      Number(ev.stepTotal || 1),
      String(ev.stepMessage || ''),
      String(ev.mediaId || ''),
      JSON.stringify(ev.voice || {}),
      Number(ev.attributedRevenue || 0),
      Number(ev.attributedSendLogId || 0),
      now
    );
    return getWebhookEventById(workspaceId, id);
  }

  function mapWebhookRow(r) {
    let vars = {};
    let voice = {};
    try { vars = JSON.parse(r.vars_json || '{}'); } catch {}
    try { voice = JSON.parse(r.voice_json || '{}'); } catch {}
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
      voice,
      status: r.status,
      scheduledFor: r.scheduled_for,
      cadenceGroupId: r.cadence_group_id || '',
      stepIndex: Number(r.step_index || 1),
      stepTotal: Number(r.step_total || 1),
      stepMessage: r.step_message || '',
      mediaId: r.media_id || '',
      attributedRevenue: Number(r.attributed_revenue || 0),
      attributedSendLogId: Number(r.attributed_send_log_id || 0),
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

  function cancelPendingRecoveriesForPhone(workspaceId, phoneKeys = [], opts = {}) {
    if (!phoneKeys.length) return 0;
    const status = String(opts.status || 'canceled_paid');
    const error = String(opts.error || 'Pagamento aprovado antes do disparo');
    const cutoff = new Date(Date.now() - 168 * 3600_000).toISOString();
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
    const upd = db.prepare("UPDATE webhook_events SET status = ?, scheduled_for = '', error = ? WHERE id = ?");
    for (const r of rows) {
      const digits = String(r.phone || '').replace(/\D/g, '');
      if (keySet.has(digits)) {
        upd.run(status, error, r.id);
        canceled++;
      }
    }
    return canceled;
  }

  function findRecentSendForAttribution(workspaceId, phoneKeys = [], hours = 72, beforeIso = '') {
    if (!phoneKeys.length) return null;
    const refMs = beforeIso ? Date.parse(beforeIso) : Date.now();
    const anchorMs = Number.isFinite(refMs) ? refMs : Date.now();
    const cutoff = new Date(anchorMs - hours * 3600_000).toISOString();
    const upperBound = new Date(anchorMs + 5 * 60_000).toISOString();
    const rows = db
      .prepare('SELECT id, phone, at, occasion, mode, name FROM send_logs WHERE workspace_id = ? AND ok = 1 AND at >= ? AND at <= ? ORDER BY id DESC LIMIT 500')
      .all(workspaceId, cutoff, upperBound);
    const set = new Set(phoneKeys);
    for (const r of rows) {
      const d = String(r.phone || '').replace(/\D/g, '');
      if (set.has(d)) return r;
    }
    return null;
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
        clauses.push("category IN ('honeypot', 'probe', 'ban', 'tamper', 'canary', 'hijack')");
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
    const honeypot24h = db.prepare("SELECT COUNT(*) AS n FROM security_events WHERE at >= ? AND category IN ('honeypot','canary')").get(since24h)?.n || 0;
    const threats24h = db.prepare("SELECT COUNT(*) AS n FROM security_events WHERE at >= ? AND category IN ('honeypot','probe','tamper','ban','canary','hijack')").get(since24h)?.n || 0;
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

  // ---- Media Assets (PTT Audio / Images / PDFs) ----
  function saveMediaAsset(workspaceId, {
    kind,
    filename,
    mimetype,
    buffer,
    ptt = true,
    seconds = 0,
    waveformBase64 = '',
    humanized = false,
    voiceLabel = '',
  }) {
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('Arquivo de mídia vazio.');
    if (buffer.length > 20 * 1024 * 1024) throw new Error('Arquivo excede o limite de 20 MB.');
    const id = 'med_' + crypto.randomBytes(6).toString('hex');
    const cleanKind = ['image', 'video', 'audio', 'document'].includes(kind) ? kind : 'document';
    const extFromMime = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'video/quicktime': '.mov',
      'audio/ogg': '.ogg',
      'audio/webm': '.webm',
      'audio/mpeg': '.mp3',
      'audio/mp4': '.m4a',
      'audio/wav': '.wav',
      'application/pdf': '.pdf',
    };
    const baseMime = String(mimetype || 'application/octet-stream').split(';')[0].trim().toLowerCase();
    const origExt = path.extname(String(filename || '')).replace(/[^a-z0-9.]/gi, '').slice(0, 8);
    const ext = origExt || extFromMime[baseMime] || '.bin';
    const relPath = path.join('media', workspaceId, `${id}${ext}.enc`).replace(/\\/g, '/');
    const absPath = path.join(dataDir, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    const encBuf = encryptVoiceBuffer(buffer, dataDir);
    fs.writeFileSync(absPath, encBuf, { mode: 0o600 });
    const now = new Date().toISOString();
    const safeName = String(filename || `${cleanKind}${ext}`).replace(/[^\w.\-\s()]/g, '_').slice(0, 120);
    const metaJson = JSON.stringify({
      seconds: Math.max(0, Math.round(Number(seconds) || 0)),
      waveformBase64: String(waveformBase64 || ''),
      humanized: Boolean(humanized),
      voiceLabel: String(voiceLabel || '').slice(0, 80),
      antiHash: true,
    });
    db.prepare(`
      INSERT INTO media_assets (id, workspace_id, kind, filename, mimetype, size_bytes, rel_path, ptt, encrypted, meta_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(id, workspaceId, cleanKind, safeName, String(mimetype || baseMime), buffer.length, relPath, ptt ? 1 : 0, metaJson, now);
    return getMediaAsset(workspaceId, id);
  }

  function mapMediaRow(r) {
    let meta = {};
    try { meta = r.meta_json ? JSON.parse(r.meta_json) : {}; } catch {}
    return {
      id: r.id,
      workspaceId: r.workspace_id,
      kind: r.kind,
      filename: r.filename,
      mimetype: r.mimetype,
      sizeBytes: Number(r.size_bytes || 0),
      relPath: r.rel_path,
      absPath: path.join(dataDir, r.rel_path),
      ptt: Boolean(r.ptt),
      encrypted: Boolean(r.encrypted),
      seconds: Number(meta.seconds || 0),
      waveformBase64: String(meta.waveformBase64 || ''),
      humanized: Boolean(meta.humanized),
      voiceLabel: String(meta.voiceLabel || ''),
      createdAt: r.created_at,
    };
  }

  function getMediaAsset(workspaceId, mediaId, { includeBuffer = false } = {}) {
    if (!mediaId) return null;
    const row = db.prepare('SELECT * FROM media_assets WHERE workspace_id = ? AND id = ?').get(workspaceId, mediaId);
    if (!row) return null;
    const asset = mapMediaRow(row);
    if (includeBuffer) {
      if (!fs.existsSync(asset.absPath)) return null;
      const rawDisk = fs.readFileSync(asset.absPath);
      asset.buffer = decryptVoiceBuffer(rawDisk, dataDir);
      if (asset.waveformBase64) {
        try {
          const wfBuf = Buffer.from(asset.waveformBase64, 'base64');
          if (wfBuf.length === 64) asset.waveform = new Uint8Array(wfBuf);
        } catch {}
      }
    }
    return asset;
  }

  function listMediaAssets(workspaceId, limit = 30) {
    return db
      .prepare('SELECT * FROM media_assets WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(workspaceId, Math.min(60, Math.max(5, Number(limit) || 30)))
      .map((r) => {
        const a = mapMediaRow(r);
        delete a.absPath;
        return a;
      });
  }

  function deleteMediaAsset(workspaceId, mediaId) {
    const asset = getMediaAsset(workspaceId, mediaId);
    if (!asset) return false;
    db.prepare('DELETE FROM media_assets WHERE workspace_id = ? AND id = ?').run(workspaceId, mediaId);
    try { fs.rmSync(asset.absPath, { force: true }); } catch {}
    return true;
  }

  // ---- Incoming Replies ----
  function insertIncomingReply(workspaceId, { channelId = '', phone, pushName = '', text = '', mediaType = '', mediaFile = '', paymentClaim = false, actionTaken = 'logged', createdAt }) {
    const at = createdAt || new Date().toISOString();
    const res = db.prepare(`
      INSERT INTO incoming_replies (workspace_id, channel_id, phone, push_name, text, media_type, media_file, payment_claim, action_taken, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      workspaceId,
      String(channelId || ''),
      String(phone || '').replace(/\D/g, ''),
      String(pushName || '').slice(0, 80),
      String(text || '').slice(0, 800),
      String(mediaType || '').slice(0, 24),
      String(mediaFile || '').slice(0, 180),
      paymentClaim ? 1 : 0,
      String(actionTaken || 'logged').slice(0, 64),
      at
    );
    return Number(res.lastInsertRowid || 0);
  }

  function listIncomingReplies(workspaceId, limit = 40) {
    return db
      .prepare('SELECT * FROM incoming_replies WHERE workspace_id = ? ORDER BY id DESC LIMIT ?')
      .all(workspaceId, Math.min(120, Math.max(5, Number(limit) || 40)))
      .map((r) => ({
        id: r.id,
        channelId: r.channel_id,
        phone: r.phone,
        pushName: r.push_name,
        text: r.text,
        mediaType: r.media_type || '',
        mediaFile: r.media_file || '',
        paymentClaim: Boolean(r.payment_claim),
        actionTaken: r.action_taken,
        createdAt: r.created_at,
      }));
  }

  function listContactTranscriptData(workspaceId, phoneKeys = [], tail8 = '') {
    const cleanKeys = [...new Set((phoneKeys || []).map((k) => String(k || '').replace(/\D/g, '')).filter(Boolean))];
    const cleanTail = String(tail8 || '').replace(/\D/g, '');
    if (!cleanKeys.length && cleanTail.length < 8) {
      return { recentIn: [], recentOut: [], botReplies24h: 0, hasRecentDispatch72h: false };
    }
    const clauses = [];
    const params = [workspaceId];
    if (cleanKeys.length) {
      clauses.push(`phone IN (${cleanKeys.map(() => '?').join(',')})`);
      params.push(...cleanKeys);
    }
    if (cleanTail.length === 8) {
      clauses.push('phone LIKE ?');
      params.push(`%${cleanTail}`);
    }
    const wherePhone = `(${clauses.join(' OR ')})`;
    const cutoff24h = new Date(Date.now() - 24 * 3600_000).toISOString();
    const cutoff72h = new Date(Date.now() - 72 * 3600_000).toISOString();

    const inRows = db
      .prepare(`SELECT id, phone, push_name, text, media_type, media_file, created_at FROM incoming_replies WHERE workspace_id = ? AND ${wherePhone} ORDER BY id DESC LIMIT 10`)
      .all(...params)
      .map((r) => ({
        id: r.id,
        phone: r.phone,
        pushName: r.push_name,
        text: r.text,
        mediaType: r.media_type || '',
        mediaFile: r.media_file || '',
        createdAt: r.created_at,
      }));

    const outRows = db
      .prepare(`SELECT id, phone, at, mode, message, ok FROM send_logs WHERE workspace_id = ? AND ok = 1 AND ${wherePhone} ORDER BY id DESC LIMIT 12`)
      .all(...params)
      .map((r) => ({
        id: r.id,
        phone: r.phone,
        at: r.at,
        mode: r.mode || '',
        message: r.message || '',
        ok: Boolean(r.ok),
      }));

    const botReplies24h = Number(
      db
        .prepare(`SELECT COUNT(*) AS n FROM send_logs WHERE workspace_id = ? AND ok = 1 AND mode = 'chatbot' AND at >= ? AND ${wherePhone}`)
        .get(workspaceId, cutoff24h, ...params.slice(1))?.n || 0
    );

    const hasRecentDispatch72h = Boolean(
      db
        .prepare(`SELECT 1 AS hit FROM send_logs WHERE workspace_id = ? AND ok = 1 AND source NOT IN ('wa_sync', 'phone_human') AND at >= ? AND ${wherePhone} LIMIT 1`)
        .get(workspaceId, cutoff72h, ...params.slice(1))
    );

    return { recentIn: inRows, recentOut: outRows, botReplies24h, hasRecentDispatch72h };
  }

  // ---- Canary Tokens (Honeypot API Keys) ----
  function listCanaryTokens() {
    return db.prepare('SELECT * FROM canary_tokens ORDER BY created_at DESC LIMIT 50').all().map((r) => ({
      id: r.id,
      token: r.token,
      label: r.label,
      hits: Number(r.hits || 0),
      lastHitAt: r.last_hit_at || '',
      lastHitIp: r.last_hit_ip || '',
      createdAt: r.created_at,
    }));
  }

  function createCanaryToken(label = 'Chave isca personalizada') {
    const id = 'cnr_' + crypto.randomBytes(6).toString('hex');
    const token = randomToken('dsp_live_', 18);
    const now = new Date().toISOString();
    db.prepare('INSERT INTO canary_tokens (id, token, label, hits, created_at) VALUES (?, ?, ?, 0, ?)')
      .run(id, token, String(label || 'Chave isca').trim().slice(0, 80), now);
    return { id, token, label: String(label || 'Chave isca').trim().slice(0, 80), hits: 0, lastHitAt: '', lastHitIp: '', createdAt: now };
  }

  function deleteCanaryToken(id) {
    db.prepare('DELETE FROM canary_tokens WHERE id = ?').run(String(id || ''));
  }

  function matchCanaryToken(rawKey) {
    const clean = String(rawKey || '').trim();
    if (!clean) return null;
    const row = db.prepare('SELECT * FROM canary_tokens WHERE token = ?').get(clean);
    if (!row) return null;
    return {
      id: row.id,
      token: row.token,
      label: row.label,
      hits: Number(row.hits || 0),
    };
  }

  function recordCanaryHit(id, ip) {
    const now = new Date().toISOString();
    db.prepare('UPDATE canary_tokens SET hits = hits + 1, last_hit_at = ?, last_hit_ip = ? WHERE id = ?')
      .run(now, String(ip || '').slice(0, 64), id);
  }

  // ---- Action Audit Log ----
  function appendAuditLog({ workspaceId = '', actorEmail = '', actorRole = '', action, target = '', detail = '', ip = '' }) {
    const now = new Date().toISOString();
    try {
      db.prepare(`
        INSERT INTO audit_logs (at, workspace_id, actor_email, actor_role, action, target, detail, ip)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        now,
        String(workspaceId || '').slice(0, 64),
        String(actorEmail || '').slice(0, 120),
        String(actorRole || '').slice(0, 24),
        String(action || 'ACTION').slice(0, 64),
        String(target || '').slice(0, 140),
        String(detail || '').slice(0, 500),
        String(ip || '').slice(0, 64)
      );
    } catch {}
  }

  function listAuditLogs({ workspaceId = '', limit = 80 } = {}) {
    const lim = Math.min(250, Math.max(10, Number(limit) || 80));
    const rows = workspaceId
      ? db.prepare('SELECT * FROM audit_logs WHERE workspace_id = ? ORDER BY id DESC LIMIT ?').all(workspaceId, lim)
      : db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?').all(lim);
    return rows.map((r) => ({
      id: r.id,
      at: r.at,
      workspaceId: r.workspace_id,
      actorEmail: r.actor_email,
      actorRole: r.actor_role,
      action: r.action,
      target: r.target,
      detail: r.detail,
      ip: r.ip,
    }));
  }

  // ---- Workspace Overview / ROI Analytics & Schedule ----
  function getWorkspaceOverview(workspaceId, days = 7) {
    const nDays = Math.min(30, Math.max(1, Number(days) || 7));
    const sinceIso = new Date(Date.now() - nDays * 24 * 3600_000).toISOString();
    const todayKey = todayKeyBr();
    const todayStartIso = new Date(`${todayKey}T00:00:00-03:00`).toISOString();

    const todayOk = Number(db.prepare("SELECT COUNT(*) AS n FROM send_logs WHERE workspace_id = ? AND ok = 1 AND source NOT IN ('wa_sync', 'phone_human') AND at >= ?").get(workspaceId, todayStartIso)?.n || 0);
    const todayFail = Number(db.prepare("SELECT COUNT(*) AS n FROM send_logs WHERE workspace_id = ? AND ok = 0 AND source NOT IN ('wa_sync', 'phone_human') AND at >= ?").get(workspaceId, todayStartIso)?.n || 0);

    const periodLogs = db.prepare("SELECT at, ok, mode FROM send_logs WHERE workspace_id = ? AND source NOT IN ('wa_sync', 'phone_human') AND at >= ?").all(workspaceId, sinceIso);
    let periodOk = 0;
    let periodFail = 0;

    // Build daily buckets for chart
    const dayMap = new Map();
    for (let i = nDays - 1; i >= 0; i--) {
      const k = todayKeyBr(new Date(Date.now() - i * 86400_000));
      dayMap.set(k, { date: k, label: k.slice(5).split('-').reverse().join('/'), ok: 0, fail: 0, recovered: 0, revenue: 0 });
    }
    for (const l of periodLogs) {
      if (l.ok) periodOk++;
      else periodFail++;
      const dk = todayKeyBr(new Date(l.at));
      const b = dayMap.get(dk);
      if (b) {
        if (l.ok) b.ok++;
        else b.fail++;
      }
    }

    const paidEvents = db.prepare(`
      SELECT id, phone, name, amount, attributed_revenue, attributed_send_log_id, created_at
      FROM webhook_events
      WHERE workspace_id = ? AND occasion = 'pos_venda' AND created_at >= ?
      ORDER BY created_at DESC
    `).all(workspaceId, sinceIso);

    let recoveredCount = 0;
    let recoveredRevenue = 0;
    const recentRecoveries = [];
    for (const ev of paidEvents) {
      if (ev.attributed_send_log_id > 0 || ev.attributed_revenue > 0) {
        const rev = Number(ev.attributed_revenue || 0) || parseCurrencyNumber(ev.amount);
        recoveredCount++;
        recoveredRevenue += rev;
        const dk = todayKeyBr(new Date(ev.created_at));
        const b = dayMap.get(dk);
        if (b) {
          b.recovered++;
          b.revenue += rev;
        }
        if (recentRecoveries.length < 8) {
          recentRecoveries.push({
            id: ev.id,
            phone: ev.phone,
            name: ev.name || 'Cliente',
            amount: ev.amount || `R$ ${rev.toFixed(2)}`,
            revenue: rev,
            at: ev.created_at,
          });
        }
      }
    }

    const repliesCount = Number(db.prepare('SELECT COUNT(*) AS n FROM incoming_replies WHERE workspace_id = ? AND created_at >= ?').get(workspaceId, sinceIso)?.n || 0);
    const optoutsCount = Number(db.prepare("SELECT COUNT(*) AS n FROM incoming_replies WHERE workspace_id = ? AND action_taken = 'auto_optout' AND created_at >= ?").get(workspaceId, sinceIso)?.n || 0);
    const autoStopsCount = Number(db.prepare("SELECT COUNT(*) AS n FROM webhook_events WHERE workspace_id = ? AND status IN ('canceled_paid', 'canceled_reply', 'canceled_optout') AND created_at >= ?").get(workspaceId, sinceIso)?.n || 0);

    const upcomingWebhooks = db.prepare(`
      SELECT id, phone, name, occasion, step_index, step_total, scheduled_for, source, amount
      FROM webhook_events
      WHERE workspace_id = ? AND status = 'scheduled' AND scheduled_for != ''
      ORDER BY scheduled_for ASC
      LIMIT 15
    `).all(workspaceId).map((r) => ({
      id: r.id,
      phone: r.phone,
      name: r.name,
      occasion: r.occasion,
      stepIndex: Number(r.step_index || 1),
      stepTotal: Number(r.step_total || 1),
      scheduledFor: r.scheduled_for,
      source: r.source,
      amount: r.amount,
    }));

    const upcomingCampaigns = listUpcomingScheduledCampaigns(workspaceId).map((c) => ({
      id: c.id,
      status: c.status,
      total: c.total,
      sent: c.sent,
      failed: c.failed,
      index: c.index,
      scheduledStartAt: c.scheduledStartAt,
      nextSendAt: c.nextSendAt,
      startedAt: c.startedAt,
    }));

    const totalAttempts = periodOk + periodFail;
    const deliveryRate = totalAttempts > 0 ? Math.round((periodOk / totalAttempts) * 100) : 100;

    return {
      days: nDays,
      todayOk,
      todayFail,
      periodOk,
      periodFail,
      deliveryRate,
      recoveredCount,
      recoveredRevenue: Math.round(recoveredRevenue * 100) / 100,
      repliesCount,
      optoutsCount,
      autoStopsCount,
      sendQuota: getSendQuotaState(workspaceId),
      aiQuota: getAiQuotaState(workspaceId),
      dailySeries: [...dayMap.values()],
      recentRecoveries,
      upcomingWebhooks,
      upcomingCampaigns,
    };
  }

  // ---- Forensic IP Dossier & Consistent SQLite Hot Backup ----
  function getForensicDossier(ip = '') {
    const cleanIp = String(ip || '').trim();
    const events = cleanIp
      ? db.prepare('SELECT * FROM security_events WHERE ip = ? ORDER BY id DESC LIMIT 500').all(cleanIp).map(mapSecurityEventRow)
      : db.prepare("SELECT * FROM security_events WHERE category IN ('honeypot','probe','tamper','auth_fail','ban','canary','hijack') ORDER BY id DESC LIMIT 500").all().map(mapSecurityEventRow);
    return {
      exportedAt: new Date().toISOString(),
      targetIp: cleanIp || 'ALL_THREATS',
      ipIntel: cleanIp ? getIpIntelCache(cleanIp) : null,
      banStatus: cleanIp ? getIpBan(cleanIp) : null,
      whitelisted: cleanIp ? isIpWhitelisted(cleanIp) : false,
      totalEvents: events.length,
      events,
    };
  }

  function createConsistentBackup(destFilePath) {
    if (fs.existsSync(destFilePath)) fs.rmSync(destFilePath, { force: true });
    const escaped = String(destFilePath).replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}'`);
    return destFilePath;
  }

  function createScheduledBackup(backupDir, { label = 'auto', keep = 14 } = {}) {
    fs.mkdirSync(backupDir, { recursive: true });
    const safeLabel = String(label || 'auto').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 16) || 'auto';
    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}-${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}`;
    const filename = `dispatch-${stamp}-${safeLabel}.db.gz`;
    const tmpRaw = path.join(backupDir, `.tmp-${Date.now()}-${Math.random().toString(16).slice(2, 8)}.db`);
    const tmpGz = path.join(backupDir, `.tmp-${filename}`);
    const finalPath = path.join(backupDir, filename);
    try {
      createConsistentBackup(tmpRaw);
      const rawBuf = fs.readFileSync(tmpRaw);
      const gzBuf = zlib.gzipSync(rawBuf, { level: 6 });
      fs.writeFileSync(tmpGz, gzBuf);
      fs.renameSync(tmpGz, finalPath);
    } finally {
      try { fs.rmSync(tmpRaw, { force: true }); } catch {}
      try { fs.rmSync(tmpGz, { force: true }); } catch {}
    }

    const maxKeep = Math.max(2, Math.min(90, Number(keep) || 14));
    const all = listBackups(backupDir).backups;
    let pruned = 0;
    for (const old of all.slice(maxKeep)) {
      try {
        fs.rmSync(path.join(backupDir, old.filename), { force: true });
        pruned += 1;
      } catch {}
    }
    const st = fs.statSync(finalPath);
    return {
      filename,
      sizeBytes: st.size,
      createdAt: st.mtime.toISOString(),
      label: safeLabel,
      pruned,
    };
  }

  function listBackups(backupDir) {
    let dbSizeBytes = 0;
    try { dbSizeBytes = fs.statSync(dbPath).size; } catch {}
    if (!fs.existsSync(backupDir)) return { dbSizeBytes, backups: [] };
    const entries = fs.readdirSync(backupDir)
      .filter((f) => /^dispatch-\d{8}-\d{6}-[a-z0-9-]+\.db\.gz$/.test(f))
      .map((filename) => {
        try {
          const st = fs.statSync(path.join(backupDir, filename));
          const m = filename.match(/^dispatch-\d{8}-\d{6}-([a-z0-9-]+)\.db\.gz$/);
          return {
            filename,
            sizeBytes: st.size,
            createdAt: st.mtime.toISOString(),
            label: m ? m[1] : 'auto',
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    return { dbSizeBytes, backups: entries };
  }

  function checkpointAndClose() {
    try { db.exec('PRAGMA wal_checkpoint(TRUNCATE);'); } catch {}
    try { db.close(); } catch {}
  }

  // ---- Split 50/50 Config, Financial Ledger, Tracked Links, Payment Claims & Settlements ----
  function mapSplitConfigRow(r) {
    return {
      workspaceId: r.workspace_id,
      enabled: Boolean(r.enabled),
      partnerName: r.partner_name || 'Parceiro',
      operatorPct: Number(r.operator_pct ?? 50),
      partnerPct: Number(r.partner_pct ?? 50),
      gatewayFeePct: Number(r.gateway_fee_pct || 0),
      gatewayFeeFixed: Number(r.gateway_fee_fixed || 0),
      currency: r.currency || 'BRL',
      attributionHours: Number(r.attribution_hours || 72),
      autoTrackLinks: Boolean(r.auto_track_links),
      autoReconcileNoctra: Boolean(r.auto_reconcile_noctra),
      noctraProjectId: r.noctra_project_id || '',
      alertDivergenceMin: Number(r.alert_divergence_min || 30),
      alertSilenceClicks: Number(r.alert_silence_clicks || 15),
      alertSilenceHours: Number(r.alert_silence_hours || 12),
      shareToken: r.share_token,
      shareEnabled: Boolean(r.share_enabled),
      lastSyncAt: r.last_sync_at || '',
      lastSyncStatus: r.last_sync_status || '',
      updatedAt: r.updated_at || '',
    };
  }

  function getSplitConfig(workspaceId) {
    let row = db.prepare('SELECT * FROM split_configs WHERE workspace_id = ?').get(workspaceId);
    if (!row) {
      const now = new Date().toISOString();
      const shareToken = randomToken('ext_', 16);
      db.prepare(`
        INSERT INTO split_configs (
          workspace_id, enabled, partner_name, operator_pct, partner_pct,
          gateway_fee_pct, gateway_fee_fixed, currency, attribution_hours,
          auto_track_links, auto_reconcile_noctra, noctra_project_id,
          alert_divergence_min, alert_silence_clicks, alert_silence_hours,
          share_token, share_enabled, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?)
      `).run(
        workspaceId,
        DEFAULT_SPLIT_CONFIG.enabled ? 1 : 0,
        DEFAULT_SPLIT_CONFIG.partnerName,
        DEFAULT_SPLIT_CONFIG.operatorPct,
        DEFAULT_SPLIT_CONFIG.partnerPct,
        DEFAULT_SPLIT_CONFIG.gatewayFeePct,
        DEFAULT_SPLIT_CONFIG.gatewayFeeFixed,
        DEFAULT_SPLIT_CONFIG.currency,
        DEFAULT_SPLIT_CONFIG.attributionHours,
        DEFAULT_SPLIT_CONFIG.autoTrackLinks ? 1 : 0,
        DEFAULT_SPLIT_CONFIG.autoReconcileNoctra ? 1 : 0,
        DEFAULT_SPLIT_CONFIG.alertDivergenceMin,
        DEFAULT_SPLIT_CONFIG.alertSilenceClicks,
        DEFAULT_SPLIT_CONFIG.alertSilenceHours,
        shareToken,
        DEFAULT_SPLIT_CONFIG.shareEnabled ? 1 : 0,
        now
      );
      row = db.prepare('SELECT * FROM split_configs WHERE workspace_id = ?').get(workspaceId);
    }
    return mapSplitConfigRow(row);
  }

  function getSplitConfigByShareToken(shareToken) {
    const clean = String(shareToken || '').trim();
    if (!clean) return null;
    const row = db.prepare('SELECT * FROM split_configs WHERE share_token = ? AND share_enabled = 1').get(clean);
    return row ? mapSplitConfigRow(row) : null;
  }

  function updateSplitConfig(workspaceId, patch = {}) {
    const cur = getSplitConfig(workspaceId);
    const now = new Date().toISOString();
    const enabled = patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : (cur.enabled ? 1 : 0);
    const partnerName = patch.partnerName !== undefined
      ? (String(patch.partnerName || '').trim().slice(0, 60) || 'Parceiro')
      : cur.partnerName;
    const opPct = patch.operatorPct !== undefined
      ? Math.max(0, Math.min(100, roundMoney(Number(patch.operatorPct))))
      : cur.operatorPct;
    const partPct = roundMoney(100 - opPct);
    const feePct = patch.gatewayFeePct !== undefined
      ? Math.max(0, Math.min(80, roundMoney(Number(patch.gatewayFeePct) || 0)))
      : cur.gatewayFeePct;
    const feeFixed = patch.gatewayFeeFixed !== undefined
      ? Math.max(0, Math.min(500, roundMoney(Number(patch.gatewayFeeFixed) || 0)))
      : cur.gatewayFeeFixed;
    const currency = patch.currency !== undefined && ['BRL', 'MXN', 'USD', 'EUR'].includes(String(patch.currency).toUpperCase())
      ? String(patch.currency).toUpperCase()
      : cur.currency;
    const attributionHours = patch.attributionHours !== undefined
      ? Math.max(1, Math.min(720, Math.round(Number(patch.attributionHours) || 72)))
      : cur.attributionHours;
    const autoTrackLinks = patch.autoTrackLinks !== undefined ? (patch.autoTrackLinks ? 1 : 0) : (cur.autoTrackLinks ? 1 : 0);
    const autoReconcileNoctra = patch.autoReconcileNoctra !== undefined ? (patch.autoReconcileNoctra ? 1 : 0) : (cur.autoReconcileNoctra ? 1 : 0);
    const noctraProjectId = patch.noctraProjectId !== undefined
      ? String(patch.noctraProjectId || '').trim().slice(0, 100)
      : cur.noctraProjectId;
    const alertDivergenceMin = patch.alertDivergenceMin !== undefined
      ? Math.max(1, Math.min(1440, Math.round(Number(patch.alertDivergenceMin) || 30)))
      : cur.alertDivergenceMin;
    const alertSilenceClicks = patch.alertSilenceClicks !== undefined
      ? Math.max(3, Math.min(500, Math.round(Number(patch.alertSilenceClicks) || 15)))
      : cur.alertSilenceClicks;
    const alertSilenceHours = patch.alertSilenceHours !== undefined
      ? Math.max(1, Math.min(168, Math.round(Number(patch.alertSilenceHours) || 12)))
      : cur.alertSilenceHours;
    const shareEnabled = patch.shareEnabled !== undefined ? (patch.shareEnabled ? 1 : 0) : (cur.shareEnabled ? 1 : 0);

    db.prepare(`
      UPDATE split_configs
      SET enabled = ?, partner_name = ?, operator_pct = ?, partner_pct = ?,
          gateway_fee_pct = ?, gateway_fee_fixed = ?, currency = ?, attribution_hours = ?,
          auto_track_links = ?, auto_reconcile_noctra = ?, noctra_project_id = ?,
          alert_divergence_min = ?, alert_silence_clicks = ?, alert_silence_hours = ?,
          share_enabled = ?, updated_at = ?
      WHERE workspace_id = ?
    `).run(
      enabled, partnerName, opPct, partPct, feePct, feeFixed, currency, attributionHours,
      autoTrackLinks, autoReconcileNoctra, noctraProjectId,
      alertDivergenceMin, alertSilenceClicks, alertSilenceHours,
      shareEnabled, now, workspaceId
    );
    return getSplitConfig(workspaceId);
  }

  function updateSplitSyncStatus(workspaceId, statusText = '') {
    getSplitConfig(workspaceId);
    const now = new Date().toISOString();
    db.prepare('UPDATE split_configs SET last_sync_at = ?, last_sync_status = ? WHERE workspace_id = ?')
      .run(now, String(statusText || '').slice(0, 220), workspaceId);
  }

  function rotateSplitShareToken(workspaceId) {
    getSplitConfig(workspaceId);
    const nextTok = randomToken('ext_', 16);
    const now = new Date().toISOString();
    db.prepare('UPDATE split_configs SET share_token = ?, updated_at = ? WHERE workspace_id = ?')
      .run(nextTok, now, workspaceId);
    return getSplitConfig(workspaceId);
  }

  function listActiveWorkspacesForAutoReconcile() {
    return db.prepare(`
      SELECT w.id FROM workspaces w
      LEFT JOIN split_configs sc ON sc.workspace_id = w.id
      WHERE w.status = 'active'
        AND COALESCE(sc.enabled, 1) = 1
        AND COALESCE(sc.auto_reconcile_noctra, 1) = 1
    `).all().map((r) => r.id);
  }

  // ---- Tracked Recovery Links (/r/:code) ----
  function mapTrackedLinkRow(r) {
    return {
      code: r.code,
      workspaceId: r.workspace_id,
      phone: r.phone,
      leadName: r.lead_name,
      orderRef: r.order_ref,
      offerName: r.offer_name,
      targetUrl: r.target_url,
      sendLogId: Number(r.send_log_id || 0),
      clicks: Number(r.clicks || 0),
      firstClickedAt: r.first_clicked_at || '',
      lastClickedAt: r.last_clicked_at || '',
      lastClickIp: r.last_click_ip || '',
      lastClickUa: r.last_click_ua || '',
      createdAt: r.created_at,
    };
  }

  function createTrackedLink(workspaceId, { phone = '', leadName = '', orderRef = '', offerName = '', targetUrl, sendLogId = 0 }) {
    const cleanUrl = String(targetUrl || '').trim();
    if (!/^https?:\/\//i.test(cleanUrl)) throw new Error('Informe uma URL de destino válida (http:// ou https://).');
    const code = crypto.randomBytes(5).toString('base64url').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || crypto.randomBytes(4).toString('hex');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO tracked_links (code, workspace_id, phone, lead_name, order_ref, offer_name, target_url, send_log_id, clicks, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      code,
      workspaceId,
      String(phone || '').replace(/\D/g, ''),
      String(leadName || '').slice(0, 100),
      String(orderRef || '').slice(0, 80),
      String(offerName || '').slice(0, 80),
      cleanUrl.slice(0, 1500),
      Number(sendLogId || 0),
      now
    );
    return getTrackedLinkByCode(code);
  }

  function getTrackedLinkByCode(code) {
    const clean = String(code || '').trim();
    if (!clean) return null;
    const r = db.prepare('SELECT * FROM tracked_links WHERE code = ?').get(clean);
    return r ? mapTrackedLinkRow(r) : null;
  }

  function recordTrackedLinkClick(code, { ip = '', userAgent = '', skipCount = false } = {}) {
    const cur = getTrackedLinkByCode(code);
    if (!cur) return null;
    if (skipCount) return cur;
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE tracked_links
      SET clicks = clicks + 1,
          first_clicked_at = CASE WHEN first_clicked_at = '' THEN ? ELSE first_clicked_at END,
          last_clicked_at = ?,
          last_click_ip = ?,
          last_click_ua = ?
      WHERE code = ?
    `).run(now, now, String(ip || '').slice(0, 64), String(userAgent || '').slice(0, 260), cur.code);
    return getTrackedLinkByCode(cur.code);
  }

  function hasRecentScheduledWebhookEvent(workspaceId, { source = '', orderRef = '', phone = '', occasion = '', hours = 6 } = {}) {
    const cutoff = new Date(Date.now() - Math.max(1, Number(hours) || 6) * 3600_000).toISOString();
    if (orderRef) {
      const row = db.prepare(`
        SELECT * FROM webhook_events
        WHERE workspace_id = ? AND source = ? AND order_ref = ? AND occasion = ?
          AND status IN ('scheduled', 'sent') AND created_at >= ?
        ORDER BY created_at DESC LIMIT 1
      `).get(workspaceId, String(source || ''), String(orderRef), String(occasion || ''), cutoff);
      return row ? mapWebhookRow(row) : null;
    }
    if (phone) {
      const row = db.prepare(`
        SELECT * FROM webhook_events
        WHERE workspace_id = ? AND source = ? AND phone = ? AND occasion = ?
          AND status = 'scheduled' AND created_at >= ?
        ORDER BY created_at DESC LIMIT 1
      `).get(workspaceId, String(source || ''), String(phone), String(occasion || ''), cutoff);
      return row ? mapWebhookRow(row) : null;
    }
    return null;
  }

  function revokeOtherUserSessions(userId, keepSessionHash = '') {
    if (!userId) return 0;
    const res = keepSessionHash
      ? db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(userId, keepSessionHash)
      : db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    return Number(res?.changes || 0);
  }

  function getCachedJid(channelId, phone, maxAgeMs = 7 * 86400_000) {
    const ch = String(channelId || '').trim();
    const ph = String(phone || '').replace(/\D/g, '');
    if (!ch || !ph) return '';
    try {
      const row = db.prepare('SELECT jid, updated_at FROM jid_cache WHERE channel_id = ? AND phone = ?').get(ch, ph);
      if (!row || !row.jid) return '';
      if (Date.now() - Number(row.updated_at || 0) > maxAgeMs) return '';
      return String(row.jid);
    } catch {
      return '';
    }
  }

  function setCachedJid(channelId, phone, jid) {
    const ch = String(channelId || '').trim();
    const ph = String(phone || '').replace(/\D/g, '');
    const j = String(jid || '').trim();
    if (!ch || !ph || !j || !j.includes('@')) return;
    try {
      db.prepare(`
        INSERT INTO jid_cache (channel_id, phone, jid, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(channel_id, phone) DO UPDATE SET jid = excluded.jid, updated_at = excluded.updated_at
      `).run(ch, ph, j, Date.now());
    } catch {}
  }

  function getLastReplyChannelForPhone(workspaceId, phoneKeys = []) {
    if (!workspaceId || !Array.isArray(phoneKeys) || !phoneKeys.length) return '';
    try {
      const placeholders = phoneKeys.map(() => '?').join(',');
      const row = db.prepare(`
        SELECT channel_id FROM incoming_replies
        WHERE workspace_id = ? AND channel_id != '' AND phone IN (${placeholders})
        ORDER BY id DESC LIMIT 1
      `).get(workspaceId, ...phoneKeys);
      return row?.channel_id ? String(row.channel_id) : '';
    } catch {
      return '';
    }
  }

  function getVoiceCloneQuotaState(workspaceId) {
    const ws = getWorkspaceById(workspaceId);
    const month = currentMonthKey();
    const isAdmin = workspaceId === ADMIN_WORKSPACE_ID;
    if (!ws || isAdmin) {
      return { month, used: 0, limit: 0, remaining: 999999, unlimited: true, exceeded: false };
    }
    const rawPlan = String(ws.planName || '').toLowerCase();
    const limit = (Number(ws.monthlySendLimit || 0) === 0 && ws.status === 'active')
      ? 0
      : (rawPlan.includes('pro') || Number(ws.maxChannels || 0) >= 999 || Number(ws.monthlySendLimit || 0) >= 5000)
        ? 1500
        : (rawPlan.includes('mensal') || Number(ws.monthlySendLimit || 0) >= 800)
          ? 400
          : (rawPlan.includes('semanal') || Number(ws.maxChannels || 0) >= 3 || Number(ws.monthlySendLimit || 0) >= 250)
            ? 150
            : 0;
    const saved = kvGet(workspaceId, 'voice_clone_quota')?.value || {};
    const used = saved.month === month ? Math.max(0, Number(saved.used || 0)) : 0;
    const unlimited = limit === 0 && (Number(ws.monthlySendLimit || 0) === 0 && ws.status === 'active');
    const remaining = unlimited ? 999999 : Math.max(0, limit - used);
    return { month, used, limit, remaining, unlimited, exceeded: !unlimited && limit > 0 && used >= limit };
  }

  function incrementVoiceCloneUsage(workspaceId, delta = 1) {
    if (!workspaceId || workspaceId === ADMIN_WORKSPACE_ID) return;
    const month = currentMonthKey();
    const saved = kvGet(workspaceId, 'voice_clone_quota')?.value || {};
    const cur = saved.month === month ? Math.max(0, Number(saved.used || 0)) : 0;
    kvSet(workspaceId, 'voice_clone_quota', { month, used: cur + Math.max(1, Number(delta) || 1) });
  }

  function listTrackedLinks(workspaceId, limit = 60) {
    return db
      .prepare('SELECT * FROM tracked_links WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(workspaceId, Math.min(150, Math.max(10, Number(limit) || 60)))
      .map(mapTrackedLinkRow);
  }

  function findRecentClickForAttribution(workspaceId, phoneKeys = [], hours = 72, beforeIso = '') {
    if (!phoneKeys.length) return null;
    const refMs = beforeIso ? Date.parse(beforeIso) : Date.now();
    const anchorMs = Number.isFinite(refMs) ? refMs : Date.now();
    const cutoff = new Date(anchorMs - hours * 3600_000).toISOString();
    const upperBound = new Date(anchorMs + 5 * 60_000).toISOString();
    const rows = db
      .prepare(`
        SELECT * FROM tracked_links
        WHERE workspace_id = ? AND clicks > 0 AND last_clicked_at >= ? AND first_clicked_at <= ?
        ORDER BY last_clicked_at DESC
        LIMIT 300
      `)
      .all(workspaceId, cutoff, upperBound);
    const set = new Set(phoneKeys);
    for (const r of rows) {
      const d = String(r.phone || '').replace(/\D/g, '');
      if (set.has(d)) return mapTrackedLinkRow(r);
    }
    return null;
  }

  // ---- Append-Only Financial Ledger ----
  function mapLedgerRow(r) {
    return {
      id: r.id,
      workspaceId: r.workspace_id,
      dedupKey: r.dedup_key,
      source: r.source,
      offerName: r.offer_name,
      phone: r.phone,
      customerName: r.customer_name,
      orderRef: r.order_ref,
      currency: r.currency,
      grossAmount: Number(r.gross_amount || 0),
      feeAmount: Number(r.fee_amount || 0),
      netAmount: Number(r.net_amount || 0),
      operatorPct: Number(r.operator_pct ?? 50),
      operatorShare: Number(r.operator_share || 0),
      partnerShare: Number(r.partner_share || 0),
      status: r.status,
      attributed: Boolean(r.attributed),
      attributedSendLogId: Number(r.attributed_send_log_id || 0),
      attributedSendAt: r.attributed_send_at || '',
      attributedClickId: r.attributed_click_id || '',
      attributedClickAt: r.attributed_click_at || '',
      paidAt: r.paid_at,
      settlementId: r.settlement_id || '',
      proofNote: r.proof_note || '',
      rawAmount: r.raw_amount || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function upsertLedgerEntry(workspaceId, entry) {
    const cfg = getSplitConfig(workspaceId);
    const now = new Date().toISOString();
    const dedupKey = String(entry.dedupKey || '').trim().slice(0, 160);
    if (!dedupKey) throw new Error('dedupKey obrigatório no livro-razão.');

    const existing = db.prepare('SELECT * FROM financial_ledger WHERE workspace_id = ? AND dedup_key = ?').get(workspaceId, dedupKey);
    const calc = calculateSplitAmounts(entry.grossAmount, {
      operatorPct: entry.operatorPct ?? cfg.operatorPct,
      gatewayFeePct: entry.gatewayFeePct ?? cfg.gatewayFeePct,
      gatewayFeeFixed: entry.gatewayFeeFixed ?? cfg.gatewayFeeFixed,
    });
    const desiredStatus = ['confirmed', 'refunded', 'disputed', 'settled'].includes(entry.status) ? entry.status : 'confirmed';

    if (existing) {
      // Protect settled entries from silent mutation, allow confirmed -> refunded transition
      if (existing.status === 'settled') {
        if (desiredStatus === 'refunded') {
          db.prepare("UPDATE financial_ledger SET status = 'refunded', proof_note = ?, updated_at = ? WHERE id = ?")
            .run(`${existing.proof_note} · ESTORNO pós-fechamento`.slice(0, 320), now, existing.id);
        }
        return { entry: mapLedgerRow(db.prepare('SELECT * FROM financial_ledger WHERE id = ?').get(existing.id)), inserted: false };
      }
      const nextStatus = existing.status === 'refunded' ? 'refunded' : desiredStatus;
      const nextAttr = existing.attributed || (entry.attributed ? 1 : 0);
      db.prepare(`
        UPDATE financial_ledger
        SET offer_name = CASE WHEN ? != '' THEN ? ELSE offer_name END,
            customer_name = CASE WHEN ? != '' THEN ? ELSE customer_name END,
            order_ref = CASE WHEN ? != '' THEN ? ELSE order_ref END,
            status = ?,
            attributed = ?,
            attributed_send_log_id = CASE WHEN attributed_send_log_id = 0 THEN ? ELSE attributed_send_log_id END,
            attributed_send_at = CASE WHEN attributed_send_at = '' THEN ? ELSE attributed_send_at END,
            attributed_click_id = CASE WHEN attributed_click_id = '' THEN ? ELSE attributed_click_id END,
            attributed_click_at = CASE WHEN attributed_click_at = '' THEN ? ELSE attributed_click_at END,
            proof_note = CASE WHEN proof_note = '' THEN ? ELSE proof_note END,
            updated_at = ?
        WHERE id = ?
      `).run(
        String(entry.offerName || '').slice(0, 80), String(entry.offerName || '').slice(0, 80),
        String(entry.customerName || '').slice(0, 100), String(entry.customerName || '').slice(0, 100),
        String(entry.orderRef || '').slice(0, 80), String(entry.orderRef || '').slice(0, 80),
        nextStatus,
        nextAttr ? 1 : 0,
        Number(entry.attributedSendLogId || 0),
        String(entry.attributedSendAt || ''),
        String(entry.attributedClickId || ''),
        String(entry.attributedClickAt || ''),
        String(entry.proofNote || '').slice(0, 320),
        now,
        existing.id
      );
      return { entry: mapLedgerRow(db.prepare('SELECT * FROM financial_ledger WHERE id = ?').get(existing.id)), inserted: false };
    }

    const id = 'led_' + crypto.randomBytes(6).toString('hex');
    db.prepare(`
      INSERT INTO financial_ledger (
        id, workspace_id, dedup_key, source, offer_name, phone, customer_name, order_ref,
        currency, gross_amount, fee_amount, net_amount, operator_pct, operator_share, partner_share,
        status, attributed, attributed_send_log_id, attributed_send_at, attributed_click_id, attributed_click_at,
        paid_at, settlement_id, proof_note, raw_amount, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?)
    `).run(
      id,
      workspaceId,
      dedupKey,
      String(entry.source || 'webhook').slice(0, 32),
      String(entry.offerName || '').slice(0, 80),
      String(entry.phone || '').replace(/\D/g, ''),
      String(entry.customerName || '').slice(0, 100),
      String(entry.orderRef || '').slice(0, 80),
      String(entry.currency || cfg.currency || 'BRL').toUpperCase().slice(0, 8),
      calc.gross,
      calc.fee,
      calc.net,
      calc.operatorPct,
      calc.operatorShare,
      calc.partnerShare,
      desiredStatus,
      entry.attributed ? 1 : 0,
      Number(entry.attributedSendLogId || 0),
      String(entry.attributedSendAt || ''),
      String(entry.attributedClickId || ''),
      String(entry.attributedClickAt || ''),
      String(entry.paidAt || now),
      String(entry.proofNote || '').slice(0, 320),
      String(entry.rawAmount || '').slice(0, 48),
      now,
      now
    );
    return { entry: mapLedgerRow(db.prepare('SELECT * FROM financial_ledger WHERE id = ?').get(id)), inserted: true };
  }

  function markLedgerRefunded(workspaceId, { orderRef = '', phoneKeys = [], note = 'Estorno / Reembolso recebido' } = {}) {
    const now = new Date().toISOString();
    const cleanRef = String(orderRef || '').trim();
    if (cleanRef) {
      const hit = db.prepare("SELECT * FROM financial_ledger WHERE workspace_id = ? AND order_ref = ? AND status != 'refunded' ORDER BY created_at DESC LIMIT 1")
        .get(workspaceId, cleanRef);
      if (hit) {
        db.prepare("UPDATE financial_ledger SET status = 'refunded', proof_note = ?, updated_at = ? WHERE id = ?")
          .run(`${hit.proof_note ? hit.proof_note + ' · ' : ''}${note}`.slice(0, 320), now, hit.id);
        return mapLedgerRow(db.prepare('SELECT * FROM financial_ledger WHERE id = ?').get(hit.id));
      }
    }
    if (phoneKeys.length) {
      const set = new Set(phoneKeys);
      const rows = db.prepare("SELECT * FROM financial_ledger WHERE workspace_id = ? AND status IN ('confirmed', 'settled') ORDER BY paid_at DESC LIMIT 120")
        .all(workspaceId);
      for (const r of rows) {
        if (set.has(String(r.phone || '').replace(/\D/g, ''))) {
          db.prepare("UPDATE financial_ledger SET status = 'refunded', proof_note = ?, updated_at = ? WHERE id = ?")
            .run(`${r.proof_note ? r.proof_note + ' · ' : ''}${note}`.slice(0, 320), now, r.id);
          return mapLedgerRow(db.prepare('SELECT * FROM financial_ledger WHERE id = ?').get(r.id));
        }
      }
    }
    return null;
  }

  function updateLedgerEntryStatus(workspaceId, id, { status, proofNote }) {
    const cur = db.prepare('SELECT * FROM financial_ledger WHERE workspace_id = ? AND id = ?').get(workspaceId, id);
    if (!cur) throw new Error('Registro financeiro não encontrado.');
    const valid = ['confirmed', 'refunded', 'disputed'].includes(status) ? status : cur.status;
    const nextNote = proofNote !== undefined ? String(proofNote || '').slice(0, 320) : cur.proof_note;
    db.prepare('UPDATE financial_ledger SET status = ?, proof_note = ?, updated_at = ? WHERE id = ?')
      .run(valid, nextNote, new Date().toISOString(), cur.id);
    return mapLedgerRow(db.prepare('SELECT * FROM financial_ledger WHERE id = ?').get(cur.id));
  }

  function findConfirmedLedgerForPhone(workspaceId, phoneKeys = [], hours = 72) {
    if (!phoneKeys.length) return null;
    const cutoff = new Date(Date.now() - hours * 3600_000).toISOString();
    const rows = db.prepare("SELECT * FROM financial_ledger WHERE workspace_id = ? AND status IN ('confirmed', 'settled') AND paid_at >= ? ORDER BY paid_at DESC LIMIT 300")
      .all(workspaceId, cutoff);
    const set = new Set(phoneKeys);
    for (const r of rows) {
      if (set.has(String(r.phone || '').replace(/\D/g, ''))) return mapLedgerRow(r);
    }
    return null;
  }

  // ---- Settlements (Fechamentos / Repasses) ----
  function mapSettlementRow(r) {
    return {
      id: r.id,
      workspaceId: r.workspace_id,
      label: r.label,
      currency: r.currency,
      entriesCount: Number(r.entries_count || 0),
      grossTotal: Number(r.gross_total || 0),
      feeTotal: Number(r.fee_total || 0),
      netTotal: Number(r.net_total || 0),
      operatorTotal: Number(r.operator_total || 0),
      partnerTotal: Number(r.partner_total || 0),
      receiptNote: r.receipt_note || '',
      paidAt: r.paid_at,
      createdBy: r.created_by || '',
      createdAt: r.created_at,
    };
  }

  function createSplitSettlement(workspaceId, { label = '', receiptNote = '', createdBy = '' } = {}) {
    const cfg = getSplitConfig(workspaceId);
    const openRows = db.prepare(`
      SELECT * FROM financial_ledger
      WHERE workspace_id = ? AND status = 'confirmed' AND attributed = 1 AND settlement_id = ''
      ORDER BY paid_at ASC
    `).all(workspaceId);

    if (!openRows.length) {
      throw new Error('Não há vendas recuperadas confirmadas em aberto para fechar neste momento.');
    }

    const existingCount = Number(db.prepare('SELECT COUNT(*) AS n FROM split_settlements WHERE workspace_id = ?').get(workspaceId)?.n || 0);
    const now = new Date().toISOString();
    const id = 'stl_' + crypto.randomBytes(6).toString('hex');
    const finalLabel = String(label || '').trim().slice(0, 80) || `Fechamento #${String(existingCount + 1).padStart(2, '0')} · ${todayKeyBr()}`;

    let grossTotal = 0;
    let feeTotal = 0;
    let netTotal = 0;
    let operatorTotal = 0;
    let partnerTotal = 0;
    for (const r of openRows) {
      grossTotal += Number(r.gross_amount || 0);
      feeTotal += Number(r.fee_amount || 0);
      netTotal += Number(r.net_amount || 0);
      operatorTotal += Number(r.operator_share || 0);
      partnerTotal += Number(r.partner_share || 0);
    }

    db.prepare(`
      INSERT INTO split_settlements (
        id, workspace_id, label, currency, entries_count,
        gross_total, fee_total, net_total, operator_total, partner_total,
        receipt_note, paid_at, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      workspaceId,
      finalLabel,
      cfg.currency || 'BRL',
      openRows.length,
      roundMoney(grossTotal),
      roundMoney(feeTotal),
      roundMoney(netTotal),
      roundMoney(operatorTotal),
      roundMoney(partnerTotal),
      String(receiptNote || '').slice(0, 260),
      now,
      String(createdBy || '').slice(0, 120),
      now
    );

    const upd = db.prepare("UPDATE financial_ledger SET status = 'settled', settlement_id = ?, updated_at = ? WHERE id = ?");
    for (const r of openRows) {
      upd.run(id, now, r.id);
    }

    return mapSettlementRow(db.prepare('SELECT * FROM split_settlements WHERE id = ?').get(id));
  }

  function listSplitSettlements(workspaceId, limit = 40) {
    return db
      .prepare('SELECT * FROM split_settlements WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(workspaceId, Math.min(100, Math.max(5, Number(limit) || 40)))
      .map(mapSettlementRow);
  }

  // ---- Payment Claims / Financial Divergence Trap ----
  function mapClaimRow(r) {
    return {
      id: r.id,
      workspaceId: r.workspace_id,
      phone: r.phone,
      pushName: r.push_name,
      replyText: r.reply_text,
      mediaType: r.media_type,
      sendLogId: Number(r.send_log_id || 0),
      claimedAt: r.claimed_at,
      status: r.status,
      matchedLedgerId: r.matched_ledger_id || '',
      alertedAt: r.alerted_at || '',
      resolutionNote: r.resolution_note || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function createPaymentClaim(workspaceId, { phone, pushName = '', replyText = '', mediaType = '', sendLogId = 0, claimedAt, status = 'pending', matchedLedgerId = '', resolutionNote = '' }) {
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    const now = new Date().toISOString();
    // Avoid duplicate open claims for the same phone within 2 hours
    const cutoff = new Date(Date.now() - 2 * 3600_000).toISOString();
    const recent = db.prepare("SELECT * FROM payment_claims WHERE workspace_id = ? AND phone = ? AND status IN ('pending', 'divergence') AND claimed_at >= ? ORDER BY claimed_at DESC LIMIT 1")
      .get(workspaceId, cleanPhone, cutoff);
    if (recent) {
      db.prepare('UPDATE payment_claims SET reply_text = ?, media_type = CASE WHEN ? != \'\' THEN ? ELSE media_type END, updated_at = ? WHERE id = ?')
        .run(String(replyText || recent.reply_text).slice(0, 600), String(mediaType || ''), String(mediaType || ''), now, recent.id);
      return mapClaimRow(db.prepare('SELECT * FROM payment_claims WHERE id = ?').get(recent.id));
    }

    const id = 'clm_' + crypto.randomBytes(6).toString('hex');
    db.prepare(`
      INSERT INTO payment_claims (
        id, workspace_id, phone, push_name, reply_text, media_type, send_log_id,
        claimed_at, status, matched_ledger_id, alerted_at, resolution_note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)
    `).run(
      id,
      workspaceId,
      cleanPhone,
      String(pushName || '').slice(0, 80),
      String(replyText || '').slice(0, 600),
      String(mediaType || '').slice(0, 24),
      Number(sendLogId || 0),
      String(claimedAt || now),
      ['pending', 'matched', 'divergence', 'dismissed'].includes(status) ? status : 'pending',
      String(matchedLedgerId || ''),
      String(resolutionNote || '').slice(0, 260),
      now,
      now
    );
    return mapClaimRow(db.prepare('SELECT * FROM payment_claims WHERE id = ?').get(id));
  }

  function listPaymentClaims(workspaceId, limit = 60) {
    return db
      .prepare('SELECT * FROM payment_claims WHERE workspace_id = ? ORDER BY claimed_at DESC LIMIT ?')
      .all(workspaceId, Math.min(150, Math.max(10, Number(limit) || 60)))
      .map(mapClaimRow);
  }

  function listDuePendingClaims(nowMs = Date.now()) {
    const rows = db.prepare(`
      SELECT pc.*, COALESCE(sc.alert_divergence_min, 30) AS wait_min
      FROM payment_claims pc
      LEFT JOIN split_configs sc ON sc.workspace_id = pc.workspace_id
      WHERE pc.status = 'pending'
      ORDER BY pc.claimed_at ASC
      LIMIT 100
    `).all();
    return rows.filter((r) => {
      const ts = Date.parse(r.claimed_at || 0);
      return Number.isFinite(ts) && nowMs - ts >= Math.max(1, Number(r.wait_min || 30)) * 60_000;
    }).map(mapClaimRow);
  }

  function updatePaymentClaim(workspaceId, id, patch = {}) {
    const cur = db.prepare('SELECT * FROM payment_claims WHERE workspace_id = ? AND id = ?').get(workspaceId, id);
    if (!cur) return null;
    const now = new Date().toISOString();
    const nextStatus = patch.status !== undefined ? String(patch.status) : cur.status;
    const nextLedger = patch.matchedLedgerId !== undefined ? String(patch.matchedLedgerId) : cur.matched_ledger_id;
    const nextAlerted = patch.alertedAt !== undefined ? String(patch.alertedAt) : cur.alerted_at;
    const nextNote = patch.resolutionNote !== undefined ? String(patch.resolutionNote).slice(0, 260) : cur.resolution_note;
    db.prepare(`
      UPDATE payment_claims
      SET status = ?, matched_ledger_id = ?, alerted_at = ?, resolution_note = ?, updated_at = ?
      WHERE id = ?
    `).run(nextStatus, nextLedger, nextAlerted, nextNote, now, cur.id);
    return mapClaimRow(db.prepare('SELECT * FROM payment_claims WHERE id = ?').get(cur.id));
  }

  function matchPendingClaimsForPhone(workspaceId, phoneKeys = [], ledgerId = '') {
    if (!phoneKeys.length) return 0;
    const rows = db.prepare("SELECT * FROM payment_claims WHERE workspace_id = ? AND status IN ('pending', 'divergence') ORDER BY claimed_at DESC LIMIT 100")
      .all(workspaceId);
    const set = new Set(phoneKeys);
    const now = new Date().toISOString();
    const upd = db.prepare("UPDATE payment_claims SET status = 'matched', matched_ledger_id = ?, resolution_note = 'Confirmado pela gateway / Noctra', updated_at = ? WHERE id = ?");
    let matched = 0;
    for (const r of rows) {
      if (set.has(String(r.phone || '').replace(/\D/g, ''))) {
        upd.run(String(ledgerId || ''), now, r.id);
        matched++;
      }
    }
    return matched;
  }

  // ---- Complete Split 50/50 Summary (Paid vs Unpaid vs Divergences vs Settlements) ----
  function getSplitSummary(workspaceId, { days = 30, phoneMatchKeysFn } = {}) {
    const cfg = getSplitConfig(workspaceId);
    const nDays = [0, 1, 7, 15, 30, 90].includes(Number(days)) ? Number(days) : 30;
    const sinceIso = nDays > 0 ? new Date(Date.now() - nDays * 86400_000).toISOString() : '1970-01-01T00:00:00.000Z';

    const ledgerRows = db
      .prepare('SELECT * FROM financial_ledger WHERE workspace_id = ? AND paid_at >= ? ORDER BY paid_at DESC LIMIT 500')
      .all(workspaceId, sinceIso)
      .map(mapLedgerRow);

    // All-time open payout balance (never drops off when switching period filter!)
    const openBalanceRow = db.prepare(`
      SELECT COUNT(*) AS cnt,
             COALESCE(SUM(gross_amount), 0) AS gross,
             COALESCE(SUM(net_amount), 0) AS net,
             COALESCE(SUM(operator_share), 0) AS op_share,
             COALESCE(SUM(partner_share), 0) AS part_share
      FROM financial_ledger
      WHERE workspace_id = ? AND status = 'confirmed' AND attributed = 1 AND settlement_id = ''
    `).get(workspaceId);

    const settledAllRow = db.prepare(`
      SELECT COUNT(*) AS cnt, COALESCE(SUM(operator_total), 0) AS op_settled
      FROM split_settlements
      WHERE workspace_id = ?
    `).get(workspaceId);

    let confirmedCount = 0;
    let grossConfirmed = 0;
    let feeConfirmed = 0;
    let netConfirmed = 0;
    let operatorConfirmed = 0;
    let partnerConfirmed = 0;
    let refundedCount = 0;
    let grossRefunded = 0;
    let unattributedCount = 0;
    let grossUnattributed = 0;

    const paidPhoneKeySet = new Set();
    for (const it of ledgerRows) {
      const pKeys = phoneMatchKeysFn ? phoneMatchKeysFn(it.phone) : [String(it.phone || '').replace(/\D/g, '')];
      if (it.status === 'confirmed' || it.status === 'settled') {
        for (const k of pKeys) if (k) paidPhoneKeySet.add(k);
      }
      if (it.status === 'refunded') {
        refundedCount++;
        grossRefunded += it.grossAmount;
        continue;
      }
      if (!it.attributed) {
        unattributedCount++;
        grossUnattributed += it.grossAmount;
        continue;
      }
      if (it.status === 'confirmed' || it.status === 'settled') {
        confirmedCount++;
        grossConfirmed += it.grossAmount;
        feeConfirmed += it.feeAmount;
        netConfirmed += it.netAmount;
        operatorConfirmed += it.operatorShare;
        partnerConfirmed += it.partnerShare;
      }
    }

    // Tracked links + clicks in period
    const links = db
      .prepare('SELECT * FROM tracked_links WHERE workspace_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 120')
      .all(workspaceId, sinceIso)
      .map(mapTrackedLinkRow);
    let trackedClicksTotal = 0;
    const clicksByPhone = new Map();
    for (const ln of links) {
      trackedClicksTotal += ln.clicks;
      if (ln.phone && ln.clicks > 0) {
        const pKeys = phoneMatchKeysFn ? phoneMatchKeysFn(ln.phone) : [ln.phone];
        for (const k of pKeys) {
          const prev = clicksByPhone.get(k) || { clicks: 0, lastClickAt: '' };
          prev.clicks += ln.clicks;
          if (!prev.lastClickAt || ln.lastClickedAt > prev.lastClickAt) prev.lastClickAt = ln.lastClickedAt;
          clicksByPhone.set(k, prev);
        }
      }
    }

    // Replies + payment claims in period
    const claims = listPaymentClaims(workspaceId, 80);
    const openDivergencesCount = claims.filter((c) => c.status === 'divergence').length;
    const pendingClaimsCount = claims.filter((c) => c.status === 'pending').length;
    const claimByPhone = new Map();
    for (const c of claims) {
      if (c.status === 'divergence' || c.status === 'pending') {
        const pKeys = phoneMatchKeysFn ? phoneMatchKeysFn(c.phone) : [c.phone];
        for (const k of pKeys) if (k && !claimByPhone.has(k)) claimByPhone.set(k, c);
      }
    }

    const recentReplies = db
      .prepare('SELECT phone, text, media_type, created_at FROM incoming_replies WHERE workspace_id = ? AND created_at >= ? ORDER BY id DESC LIMIT 300')
      .all(workspaceId, sinceIso);
    const replyByPhone = new Map();
    for (const r of recentReplies) {
      const pKeys = phoneMatchKeysFn ? phoneMatchKeysFn(r.phone) : [r.phone];
      for (const k of pKeys) {
        if (k && !replyByPhone.has(k)) {
          replyByPhone.set(k, { text: r.text || (r.media_type ? `[${r.media_type}]` : ''), at: r.created_at });
        }
      }
    }

    // Open unpaid recoveries: unique phones that received ok=1 send in period and have NOT paid yet
    const sentRows = db
      .prepare('SELECT id, phone, name, occasion, mode, at FROM send_logs WHERE workspace_id = ? AND ok = 1 AND at >= ? ORDER BY id DESC LIMIT 600')
      .all(workspaceId, sinceIso);
    const seenUnpaid = new Set();
    const unpaidItems = [];
    for (const s of sentRows) {
      const digits = String(s.phone || '').replace(/\D/g, '');
      if (!digits) continue;
      const pKeys = phoneMatchKeysFn ? phoneMatchKeysFn(digits) : [digits];
      if (pKeys.some((k) => seenUnpaid.has(k))) continue;
      for (const k of pKeys) seenUnpaid.add(k);
      if (pKeys.some((k) => paidPhoneKeySet.has(k))) continue;

      let clickInfo = null;
      let replyInfo = null;
      let claimInfo = null;
      for (const k of pKeys) {
        if (!clickInfo && clicksByPhone.has(k)) clickInfo = clicksByPhone.get(k);
        if (!replyInfo && replyByPhone.has(k)) replyInfo = replyByPhone.get(k);
        if (!claimInfo && claimByPhone.has(k)) claimInfo = claimByPhone.get(k);
      }
      unpaidItems.push({
        sendLogId: s.id,
        phone: digits,
        name: s.name || '',
        occasion: s.occasion || 'geral',
        mode: s.mode || 'manual',
        sentAt: s.at,
        clicks: clickInfo?.clicks || 0,
        lastClickAt: clickInfo?.lastClickAt || '',
        lastReplyText: replyInfo?.text || '',
        lastReplyAt: replyInfo?.at || '',
        claimStatus: claimInfo?.status || '',
      });
      if (unpaidItems.length >= 150) break;
    }

    // Silence Sentinel calculation (detect possible disabled partner webhook)
    const silSince = new Date(Date.now() - cfg.alertSilenceHours * 3600_000).toISOString();
    const clicksInSil = Number(db.prepare('SELECT COALESCE(SUM(clicks), 0) AS n FROM tracked_links WHERE workspace_id = ? AND last_clicked_at >= ?').get(workspaceId, silSince)?.n || 0);
    const sendsInSil = Number(db.prepare("SELECT COUNT(*) AS n FROM send_logs WHERE workspace_id = ? AND ok = 1 AND source NOT IN ('wa_sync', 'phone_human') AND at >= ?").get(workspaceId, silSince)?.n || 0);
    const paidInSil = Number(db.prepare("SELECT COUNT(*) AS n FROM financial_ledger WHERE workspace_id = ? AND status IN ('confirmed','settled') AND paid_at >= ?").get(workspaceId, silSince)?.n || 0);
    const silenceActive = cfg.enabled && paidInSil === 0 && (clicksInSil >= cfg.alertSilenceClicks || sendsInSil >= cfg.alertSilenceClicks * 2);

    const settlements = listSplitSettlements(workspaceId, 40);

    return {
      days: nDays,
      config: cfg,
      totals: {
        confirmedCount,
        grossConfirmed: roundMoney(grossConfirmed),
        feeConfirmed: roundMoney(feeConfirmed),
        netConfirmed: roundMoney(netConfirmed),
        operatorConfirmed: roundMoney(operatorConfirmed),
        partnerConfirmed: roundMoney(partnerConfirmed),
        refundedCount,
        grossRefunded: roundMoney(grossRefunded),
        unattributedCount,
        grossUnattributed: roundMoney(grossUnattributed),
        openPayoutCount: Number(openBalanceRow?.cnt || 0),
        pendingPayoutOperator: roundMoney(openBalanceRow?.op_share || 0),
        pendingPayoutNet: roundMoney(openBalanceRow?.net || 0),
        settlementsCount: Number(settledAllRow?.cnt || 0),
        operatorSettled: roundMoney(settledAllRow?.op_settled || 0),
        openRecoveriesCount: unpaidItems.length,
        trackedLinksCount: links.length,
        trackedClicksTotal,
        openDivergencesCount,
        pendingClaimsCount,
      },
      silenceSentinel: {
        active: silenceActive,
        hours: cfg.alertSilenceHours,
        thresholdClicks: cfg.alertSilenceClicks,
        clicksInWindow: clicksInSil,
        sendsInWindow: sendsInSil,
        paidInWindow: paidInSil,
        message: silenceActive
          ? `Alerta de silêncio: ${clicksInSil} clique(s) e ${sendsInSil} disparo(s) nas últimas ${cfg.alertSilenceHours}h com 0 pagamentos reportados pela gateway/Noctra.`
          : '',
      },
      paidItems: ledgerRows,
      unpaidItems,
      divergences: claims,
      settlements,
      trackedLinks: links.slice(0, 60),
    };
  }

  // One-time safe seed: share Admin's Voice Spy catalog voices (names with '·' or notes) with clients, keeping private voices (J, YUBA, CHATAO) strictly private
  {
    try {
      const seeded = db.prepare("SELECT key FROM platform_kv WHERE key = 'voice_spy_shared_seeded_v1'").get();
      if (!seeded) {
        db.prepare(`
          UPDATE voice_profiles
          SET is_shared = 1
          WHERE workspace_id = ?
            AND (notes != '' OR name LIKE '%·%')
        `).run(ADMIN_WORKSPACE_ID);
        db.prepare(`
          INSERT OR REPLACE INTO platform_kv (key, value_json, updated_at)
          VALUES ('voice_spy_shared_seeded_v1', '{"done":true}', ?)
        `).run(new Date().toISOString());
      }
    } catch {}
  }

  // ---- Cloned Voice Profiles (AES-256-GCM Encrypted at Rest) ----
  function mapVoiceProfileRow(r, viewerWorkspaceId = '') {
    const isShared = Boolean(r.is_shared);
    const shared = Boolean(viewerWorkspaceId && r.workspace_id !== viewerWorkspaceId);
    return {
      id: r.id,
      voiceId: `clone:${r.id}`,
      workspaceId: r.workspace_id,
      name: r.name,
      gender: r.gender || 'male',
      baseLang: r.base_lang || 'pt-BR',
      defaultStyle: r.default_style || 'natural',
      micProfile: r.mic_profile || 'whatsapp_real',
      notes: r.notes || '',
      mimetype: r.mimetype || 'audio/wav',
      durationSec: Number(r.duration_sec || 0),
      quality: r.quality || 'boa',
      sizeBytes: Number(r.size_bytes || 0),
      audioHash: r.audio_hash || '',
      encrypted: Boolean(r.encrypted),
      isShared,
      shared,
      readOnly: shared,
      externalVoiceId: r.external_voice_id || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function createVoiceProfile(workspaceId, {
    name,
    gender = 'male',
    baseLang = 'pt-BR',
    defaultStyle = 'natural',
    micProfile = 'whatsapp_real',
    notes = '',
    wavBuffer,
    mimetype = 'audio/wav',
    durationSec = 0,
    quality = 'boa',
    externalVoiceId = '',
    isShared = false,
  }) {
    if (!Buffer.isBuffer(wavBuffer) || wavBuffer.length < 512) {
      throw new Error('Amostra de áudio vazia ou muito curta (envie ao menos 3 segundos de voz).');
    }
    if (wavBuffer.length > 18 * 1024 * 1024) {
      throw new Error('Amostra muito grande (máx. 18 MB).');
    }
    const cleanName = String(name || '').trim().slice(0, 60);
    if (!cleanName) throw new Error('Informe um nome para a voz clonada.');

    const id = 'vc_' + crypto.randomBytes(6).toString('hex');
    const now = new Date().toISOString();
    const audioHash = crypto.createHash('sha256').update(wavBuffer).digest('hex').slice(0, 24);
    const encBuf = encryptVoiceBuffer(wavBuffer, dataDir);
    const wsDir = path.join(dataDir, 'voices', workspaceId);
    fs.mkdirSync(wsDir, { recursive: true });
    const relPath = path.join('voices', workspaceId, `${id}.enc`);
    fs.writeFileSync(path.join(dataDir, relPath), encBuf, { mode: 0o600 });

    const cleanGender = ['male', 'female', 'neutral'].includes(String(gender)) ? String(gender) : 'male';
    const sharedFlag = (workspaceId === ADMIN_WORKSPACE_ID && Boolean(isShared)) ? 1 : 0;
    db.prepare(`
      INSERT INTO voice_profiles (
        id, workspace_id, name, gender, base_lang, default_style, mic_profile, notes,
        rel_path, mimetype, duration_sec, quality, size_bytes, audio_hash, encrypted,
        is_shared, external_voice_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    `).run(
      id,
      workspaceId,
      cleanName,
      cleanGender,
      String(baseLang || 'pt-BR').slice(0, 20),
      String(defaultStyle || 'natural').slice(0, 24),
      String(micProfile || 'whatsapp_real').slice(0, 32),
      String(notes || '').trim().slice(0, 220),
      relPath,
      String(mimetype || 'audio/wav').slice(0, 60),
      Number(durationSec || 0),
      String(quality || 'boa').slice(0, 24),
      wavBuffer.length,
      audioHash,
      sharedFlag,
      String(externalVoiceId || '').trim().slice(0, 80),
      now,
      now
    );
    return getVoiceProfile(workspaceId, id, { includeBuffer: false, allowShared: false });
  }

  function listVoiceProfiles(workspaceId, { includeShared = true } = {}) {
    const own = db
      .prepare('SELECT * FROM voice_profiles WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 60')
      .all(workspaceId)
      .map((r) => mapVoiceProfileRow(r, workspaceId));
    if (!includeShared || workspaceId === ADMIN_WORKSPACE_ID) return own;
    const shared = db
      .prepare('SELECT * FROM voice_profiles WHERE workspace_id = ? AND is_shared = 1 ORDER BY created_at DESC LIMIT 60')
      .all(ADMIN_WORKSPACE_ID)
      .map((r) => mapVoiceProfileRow(r, workspaceId));
    return [...own, ...shared];
  }

  function getVoiceProfile(workspaceId, idOrVoiceId, { includeBuffer = false, allowShared = true } = {}) {
    const cleanId = String(idOrVoiceId || '').replace(/^clone:/, '').trim();
    if (!cleanId) return null;
    let row = db
      .prepare('SELECT * FROM voice_profiles WHERE workspace_id = ? AND id = ?')
      .get(workspaceId, cleanId);
    if (!row && allowShared && workspaceId !== ADMIN_WORKSPACE_ID) {
      row = db
        .prepare('SELECT * FROM voice_profiles WHERE workspace_id = ? AND id = ? AND is_shared = 1')
        .get(ADMIN_WORKSPACE_ID, cleanId);
    }
    if (!row) return null;
    const mapped = mapVoiceProfileRow(row, workspaceId);
    if (includeBuffer) {
      const absPath = path.join(dataDir, row.rel_path);
      if (!fs.existsSync(absPath)) return null;
      mapped.buffer = fs.readFileSync(absPath);
    }
    return mapped;
  }

  function updateVoiceProfile(workspaceId, idOrVoiceId, patch = {}) {
    const cleanId = String(idOrVoiceId || '').replace(/^clone:/, '').trim();
    const cur = getVoiceProfile(workspaceId, cleanId, { includeBuffer: false, allowShared: false });
    if (!cur) throw new Error('Voz não encontrada.');
    const now = new Date().toISOString();
    const name = patch.name !== undefined ? (String(patch.name).trim().slice(0, 60) || cur.name) : cur.name;
    const gender = patch.gender !== undefined && ['male', 'female', 'neutral'].includes(String(patch.gender)) ? String(patch.gender) : cur.gender;
    const baseLang = patch.baseLang !== undefined ? String(patch.baseLang).slice(0, 20) : cur.baseLang;
    const defaultStyle = patch.defaultStyle !== undefined ? String(patch.defaultStyle).slice(0, 24) : cur.defaultStyle;
    const micProfile = patch.micProfile !== undefined ? String(patch.micProfile).slice(0, 32) : cur.micProfile;
    const notes = patch.notes !== undefined ? String(patch.notes).trim().slice(0, 220) : cur.notes;
    const externalVoiceId = patch.externalVoiceId !== undefined ? String(patch.externalVoiceId).trim().slice(0, 80) : cur.externalVoiceId;
    const isShared = (workspaceId === ADMIN_WORKSPACE_ID && patch.isShared !== undefined)
      ? (patch.isShared ? 1 : 0)
      : (cur.isShared ? 1 : 0);
    db.prepare(`
      UPDATE voice_profiles
      SET name = ?, gender = ?, base_lang = ?, default_style = ?, mic_profile = ?, notes = ?, external_voice_id = ?, is_shared = ?, updated_at = ?
      WHERE workspace_id = ? AND id = ?
    `).run(name, gender, baseLang, defaultStyle, micProfile, notes, externalVoiceId, isShared, now, workspaceId, cleanId);
    return getVoiceProfile(workspaceId, cleanId, { includeBuffer: false, allowShared: false });
  }

  function replaceVoiceProfileSample(workspaceId, idOrVoiceId, { wavBuffer, mimetype = 'audio/wav', durationSec = 0, quality = 'boa' }) {
    const cleanId = String(idOrVoiceId || '').replace(/^clone:/, '').trim();
    const row = db
      .prepare('SELECT id, rel_path FROM voice_profiles WHERE workspace_id = ? AND id = ?')
      .get(workspaceId, cleanId);
    if (!row) throw new Error('Voz não encontrada ou somente leitura.');
    if (!Buffer.isBuffer(wavBuffer) || wavBuffer.length < 512) {
      throw new Error('Amostra combinada vazia ou muito curta.');
    }
    if (wavBuffer.length > 18 * 1024 * 1024) {
      throw new Error('Amostra combinada acima do limite de 18 MB.');
    }
    const now = new Date().toISOString();
    const audioHash = crypto.createHash('sha256').update(wavBuffer).digest('hex').slice(0, 24);
    const encBuf = encryptVoiceBuffer(wavBuffer, dataDir);
    const absPath = path.join(dataDir, row.rel_path);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, encBuf, { mode: 0o600 });
    db.prepare(`
      UPDATE voice_profiles
      SET mimetype = ?, duration_sec = ?, quality = ?, size_bytes = ?, audio_hash = ?, encrypted = 1, updated_at = ?
      WHERE workspace_id = ? AND id = ?
    `).run(
      String(mimetype || 'audio/wav').slice(0, 60),
      Number(durationSec || 0),
      String(quality || 'boa').slice(0, 24),
      wavBuffer.length,
      audioHash,
      now,
      workspaceId,
      cleanId
    );
    return getVoiceProfile(workspaceId, cleanId, { includeBuffer: false, allowShared: false });
  }

  function deleteVoiceProfile(workspaceId, idOrVoiceId) {
    const cleanId = String(idOrVoiceId || '').replace(/^clone:/, '').trim();
    const row = db
      .prepare('SELECT id, rel_path FROM voice_profiles WHERE workspace_id = ? AND id = ?')
      .get(workspaceId, cleanId);
    if (!row) return false;
    db.prepare('DELETE FROM voice_profiles WHERE workspace_id = ? AND id = ?').run(workspaceId, cleanId);
    try { fs.rmSync(path.join(dataDir, row.rel_path), { force: true }); } catch {}
    return true;
  }

  return {
    db,
    dbPath,
    bootInfo,
    parseCurrencyNumber,
    todayKeyBr,
    checkWorkspacePlanStatus,
    kvGet,
    kvSet,
    kvDelete,
    platformGet,
    platformSet,
    platformDelete,
    createSession,
    getSessionContext,
    setSessionImpersonation,
    revokeSessionByHash,
    deleteSession,
    listActiveSessions,
    revokeSessionByPrefix,
    revokeWorkspaceSessions,
    revokeAllClientSessions,
    revokeOtherAdminSessions,
    getApiKeyContext,
    workspaceOwnerLabel,
    getWorkspaceById,
    getWorkspaceByWebhookToken,
    getUserByEmail,
    getUserByLogin,
    getUserById,
    updateUserPassword,
    claimUserLogin,
    reopenUserLoginClaim,
    setUserTotpSecret,
    enableUserTotp,
    disableUserTotp,
    consumeUserBackupCode,
    rotateWorkspaceApiKey,
    rotateWorkspaceWebhookToken,
    getAiQuotaState,
    incrementAiUsage,
    getSendQuotaState,
    incrementSendUsage,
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
    countChannelSentToday,
    getChannelTelemetry,
    updateChannelSettings,
    recordChannelSendOutcome,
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
    getDueScheduledCampaigns,
    listUpcomingScheduledCampaigns,
    cancelQueuedCampaignItemsForPhone,
    getNextQueuedCampaignItem,
    resetStuckSendingItems,
    updateCampaignItem,
    updateCampaignRow,
    getCompactCampaignItems,
    insertWebhookEvent,
    getWebhookEventById,
    listWebhookEvents,
    cancelPendingRecoveriesForPhone,
    findRecentSendForAttribution,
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
    saveMediaAsset,
    getMediaAsset,
    listMediaAssets,
    deleteMediaAsset,
    insertIncomingReply,
    listIncomingReplies,
    listCanaryTokens,
    createCanaryToken,
    deleteCanaryToken,
    matchCanaryToken,
    recordCanaryHit,
    appendAuditLog,
    listAuditLogs,
    getWorkspaceOverview,
    getForensicDossier,
    createConsistentBackup,
    createScheduledBackup,
    listBackups,
    checkpointAndClose,
    getSplitConfig,
    getSplitConfigByShareToken,
    updateSplitConfig,
    updateSplitSyncStatus,
    rotateSplitShareToken,
    listActiveWorkspacesForAutoReconcile,
    createTrackedLink,
    getTrackedLinkByCode,
    recordTrackedLinkClick,
    listTrackedLinks,
    findRecentClickForAttribution,
    upsertLedgerEntry,
    markLedgerRefunded,
    updateLedgerEntryStatus,
    findConfirmedLedgerForPhone,
    createSplitSettlement,
    listSplitSettlements,
    createPaymentClaim,
    listPaymentClaims,
    listDuePendingClaims,
    updatePaymentClaim,
    matchPendingClaimsForPhone,
    getSplitSummary,
    createVoiceProfile,
    listVoiceProfiles,
    getVoiceProfile,
    updateVoiceProfile,
    replaceVoiceProfileSample,
    deleteVoiceProfile,
    createPasswordReset(userId, workspaceId, email, ttlMinutes = 30) {
      const id = 'pwr_' + crypto.randomBytes(6).toString('hex');
      const code = String(crypto.randomInt(100000, 999999));
      const token = randomToken('rst_', 20);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + Math.max(5, ttlMinutes) * 60_000).toISOString();
      const cleanEmail = String(email || '').trim().toLowerCase();
      db.prepare("DELETE FROM password_resets WHERE user_id = ? AND used_at = ''").run(userId);
      db.prepare(`
        INSERT INTO password_resets (id, user_id, workspace_id, email, code_hash, token_hash, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, userId, workspaceId, cleanEmail, sha256Hex(code), sha256Hex(token), expiresAt, now.toISOString());
      return { id, code, token, expiresAt, email: cleanEmail };
    },
    consumePasswordReset({ email = '', code = '', token = '', newPassword = '' } = {}) {
      const cleanPass = String(newPassword || '');
      if (cleanPass.length < 6) throw new Error('A nova senha precisa ter ao menos 6 caracteres.');
      const nowIso = new Date().toISOString();
      let row = null;
      if (token && String(token).trim()) {
        row = db.prepare("SELECT * FROM password_resets WHERE token_hash = ? AND used_at = ''").get(sha256Hex(String(token).trim()));
      } else {
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanCode = String(code || '').replace(/\D/g, '');
        if (!cleanEmail || cleanCode.length !== 6) throw new Error('Informe seu e-mail e o código de 6 dígitos.');
        row = db.prepare("SELECT * FROM password_resets WHERE email = ? AND code_hash = ? AND used_at = '' ORDER BY created_at DESC LIMIT 1")
          .get(cleanEmail, sha256Hex(cleanCode));
      }
      if (!row) throw new Error('Código ou link de recuperação inválido.');
      if (row.expires_at < nowIso) throw new Error('Código ou link expirado. Peça um novo.');
      updateUserPassword(row.user_id, cleanPass);
      db.prepare('UPDATE users SET login_claimed = 1 WHERE id = ?').run(row.user_id);
      db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(nowIso, row.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
      return { userId: row.user_id, workspaceId: row.workspace_id, email: row.email };
    },
    findWorkspaceByOwnerEmail(email) {
      const u = getUserByEmail(email);
      if (!u) return null;
      return getWorkspaceById(u.workspace_id);
    },
    updateUserEmail(userId, newEmail) {
      const clean = String(newEmail || '').trim().toLowerCase();
      if (!clean || !clean.includes('@') || clean.length > 140) {
        throw new Error('Informe um e-mail válido.');
      }
      const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ? AND id != ?').get(clean, userId);
      if (existing) throw new Error('Este e-mail já está em uso por outra conta.');
      db.prepare('UPDATE users SET email = ? WHERE id = ?').run(clean, userId);
      return clean;
    },
    createBillingOrder(order = {}) {
      const id = 'ord_' + crypto.randomBytes(6).toString('hex');
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO billing_orders (
          id, workspace_id, provider, mp_payment_id, item_key, item_kind,
          plan_name, plan_cycle, days_added, credits_added, send_limit, max_channels, ai_quota,
          amount_cents, status, qr_code, qr_code_base64, ticket_url, expires_at, paid_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)
      `).run(
        id,
        order.workspaceId,
        String(order.provider || 'mercadopago').slice(0, 32),
        String(order.mpPaymentId || '').trim(),
        String(order.itemKey || '').slice(0, 40),
        String(order.itemKind || 'plan').slice(0, 20),
        String(order.planName || '').slice(0, 40),
        String(order.planCycle || '').slice(0, 20),
        Math.max(0, Math.round(Number(order.daysAdded) || 0)),
        Math.max(0, Math.round(Number(order.creditsAdded) || 0)),
        Math.max(0, Math.round(Number(order.sendLimit) || 0)),
        Math.max(0, Math.round(Number(order.maxChannels) || 0)),
        Math.max(0, Math.round(Number(order.aiQuota) || 0)),
        Math.max(0, Math.round(Number(order.amountCents) || 0)),
        String(order.status || 'pending').slice(0, 24),
        String(order.qrCode || ''),
        String(order.qrCodeBase64 || ''),
        String(order.ticketUrl || ''),
        String(order.expiresAt || ''),
        now
      );
      return { id, ...order, createdAt: now };
    },
    getBillingOrderByPaymentId(mpPaymentId) {
      const r = db.prepare('SELECT * FROM billing_orders WHERE mp_payment_id = ?').get(String(mpPaymentId || '').trim());
      if (!r) return null;
      return {
        id: r.id,
        workspaceId: r.workspace_id,
        provider: r.provider,
        mpPaymentId: r.mp_payment_id,
        itemKey: r.item_key,
        itemKind: r.item_kind,
        planName: r.plan_name,
        planCycle: r.plan_cycle,
        daysAdded: Number(r.days_added || 0),
        creditsAdded: Number(r.credits_added || 0),
        sendLimit: Number(r.send_limit || 0),
        maxChannels: Number(r.max_channels || 0),
        aiQuota: Number(r.ai_quota || 0),
        amountCents: Number(r.amount_cents || 0),
        status: r.status,
        qrCode: r.qr_code,
        qrCodeBase64: r.qr_code_base64,
        ticketUrl: r.ticket_url,
        expiresAt: r.expires_at,
        paidAt: r.paid_at,
        createdAt: r.created_at,
      };
    },
    markBillingOrderStatus(mpPaymentId, status, paidAt = '') {
      const st = String(status || 'pending').slice(0, 24);
      db.prepare('UPDATE billing_orders SET status = ?, paid_at = CASE WHEN ? != \'\' THEN ? ELSE paid_at END WHERE mp_payment_id = ?')
        .run(st, String(paidAt || ''), String(paidAt || ''), String(mpPaymentId || '').trim());
    },
    listWorkspaceBillingOrders(workspaceId, limit = 12) {
      const lim = Math.max(1, Math.min(50, Number(limit) || 12));
      return db.prepare(`
        SELECT id, workspace_id, provider, mp_payment_id, item_key, item_kind, plan_name,
               days_added, credits_added, amount_cents, status, expires_at, paid_at, created_at
        FROM billing_orders
        WHERE workspace_id = ?
        ORDER BY created_at DESC
        LIMIT ?
      `).all(workspaceId, lim).map((r) => ({
        id: r.id,
        workspaceId: r.workspace_id,
        provider: r.provider,
        mpPaymentId: r.mp_payment_id,
        itemKey: r.item_key,
        itemKind: r.item_kind,
        planName: r.plan_name,
        daysAdded: Number(r.days_added || 0),
        creditsAdded: Number(r.credits_added || 0),
        amountCents: Number(r.amount_cents || 0),
        status: r.status,
        expiresAt: r.expires_at,
        paidAt: r.paid_at,
        createdAt: r.created_at,
      }));
    },
    applyWorkspaceRenewal({
      workspaceId,
      provider = 'pix',
      externalEventId,
      eventType = 'payment.paid',
      amountCents = 0,
      planName = '',
      planCycle = '',
      daysAdded = 0,
      creditsAdded = 0,
      monthlySendLimit = 0,
      maxChannels = 0,
      aiMonthlyQuota = 0,
      rawJson = '{}',
    }) {
      const extId = String(externalEventId || '').trim() || `evt_${crypto.randomBytes(8).toString('hex')}`;
      const existing = db.prepare('SELECT * FROM billing_events WHERE external_event_id = ?').get(extId);
      if (existing) {
        return { duplicate: true, event: existing, workspace: getWorkspaceById(existing.workspace_id) };
      }
      const ws = getWorkspaceById(workspaceId);
      if (!ws) throw new Error('Conta não encontrada para aplicar renovação.');
      const days = Math.max(0, Math.min(3650, Math.round(Number(daysAdded) || 0)));
      const creds = Math.max(0, Math.min(1000000, Math.round(Number(creditsAdded) || 0)));
      let nextExpires = ws.planExpiresAt || '';
      if (days > 0) {
        const today = todayKeyBr();
        const baseDate = (ws.planExpiresAt && /^\d{4}-\d{2}-\d{2}$/.test(ws.planExpiresAt) && ws.planExpiresAt > today)
          ? ws.planExpiresAt
          : today;
        const dt = new Date(`${baseDate}T12:00:00Z`);
        dt.setUTCDate(dt.getUTCDate() + days);
        nextExpires = dt.toISOString().slice(0, 10);
      }
      const nextCredits = Number(ws.creditBalance || 0) + creds;
      const nextPlanName = String(planName || ws.planName || 'Mensal').trim().slice(0, 40);
      const nextCycle = ['daily', 'weekly', 'monthly'].includes(String(planCycle || '').toLowerCase())
        ? String(planCycle).toLowerCase()
        : (days > 0 ? 'daily' : normalizePlanCycle(ws.planCycle, 'daily'));
      const nextLimit = Number(monthlySendLimit) > 0 ? Math.round(Number(monthlySendLimit)) : Number(ws.monthlySendLimit || 0);
      const nextMaxCh = maxChannels !== undefined && maxChannels !== null && String(maxChannels) !== ''
        ? normalizeMaxChannels(maxChannels, ws.maxChannels)
        : Number(ws.maxChannels || 1);
      const nextAiQuota = Number(aiMonthlyQuota) > 0 ? Math.round(Number(aiMonthlyQuota)) : Number(ws.aiMonthlyQuota || 0);
      // Always reset send_used_count & align period when renewing or upgrading a plan (days > 0)
      const resetUsage = days > 0;
      const nextPeriod = periodKeyForCycle(nextCycle);
      db.prepare(`
        UPDATE workspaces
        SET status = 'active',
            plan_expires_at = ?,
            credit_balance = ?,
            plan_name = ?,
            plan_cycle = ?,
            monthly_send_limit = ?,
            max_channels = ?,
            ai_monthly_quota = ?,
            send_used_month = CASE WHEN ? = 1 THEN ? ELSE send_used_month END,
            send_used_count = CASE WHEN ? = 1 THEN 0 ELSE send_used_count END,
            recovery_notified_at = CASE WHEN ? > 0 THEN '' ELSE recovery_notified_at END
        WHERE id = ?
      `).run(nextExpires, nextCredits, nextPlanName, nextCycle, nextLimit, nextMaxCh, nextAiQuota, resetUsage ? 1 : 0, nextPeriod, resetUsage ? 1 : 0, days, ws.id);

      const id = 'bil_' + crypto.randomBytes(6).toString('hex');
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO billing_events (
          id, external_event_id, workspace_id, provider, event_type, amount_cents,
          plan_name, days_added, credits_added, status, raw_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'applied', ?, ?)
      `).run(
        id,
        extId,
        ws.id,
        String(provider || 'pix').slice(0, 32),
        String(eventType || 'payment.paid').slice(0, 64),
        Math.max(0, Math.round(Number(amountCents) || 0)),
        nextPlanName,
        days,
        creds,
        typeof rawJson === 'string' ? rawJson.slice(0, 8000) : JSON.stringify(rawJson || {}).slice(0, 8000),
        now
      );
      return {
        duplicate: false,
        event: { id, externalEventId: extId, workspaceId: ws.id, provider, amountCents, planName: nextPlanName, daysAdded: days, creditsAdded: creds, createdAt: now },
        workspace: getWorkspaceById(ws.id),
      };
    },
    listBillingEvents(limit = 40) {
      const lim = Math.max(1, Math.min(200, Number(limit) || 40));
      return db.prepare(`
        SELECT b.*, w.name AS workspace_name
        FROM billing_events b
        LEFT JOIN workspaces w ON w.id = b.workspace_id
        ORDER BY b.created_at DESC
        LIMIT ?
      `).all(lim).map((r) => ({
        id: r.id,
        externalEventId: r.external_event_id,
        workspaceId: r.workspace_id,
        workspaceName: r.workspace_name || r.workspace_id,
        provider: r.provider,
        eventType: r.event_type,
        amountCents: Number(r.amount_cents || 0),
        planName: r.plan_name || '',
        daysAdded: Number(r.days_added || 0),
        creditsAdded: Number(r.credits_added || 0),
        status: r.status,
        createdAt: r.created_at,
      }));
    },
    listExpiringWorkspaces(daysAhead = 2) {
      const today = todayKeyBr();
      const dt = new Date(`${today}T12:00:00Z`);
      dt.setUTCDate(dt.getUTCDate() + Math.max(0, Math.min(30, Number(daysAhead) || 2)));
      const limitDate = dt.toISOString().slice(0, 10);
      return db.prepare(`
        SELECT w.*, u.email AS owner_email
        FROM workspaces w
        LEFT JOIN users u ON u.workspace_id = w.id AND u.active = 1
        WHERE w.id != ? AND w.status = 'active'
          AND w.plan_expires_at != ''
          AND w.plan_expires_at >= ?
          AND w.plan_expires_at <= ?
        ORDER BY w.plan_expires_at ASC
      `).all(ADMIN_WORKSPACE_ID, today, limitDate).map((r) => ({
        id: r.id,
        name: r.name,
        ownerEmail: r.owner_email || '',
        planName: r.plan_name || 'Pro',
        planExpiresAt: r.plan_expires_at,
        daysLeft: Math.max(0, Math.round((new Date(`${r.plan_expires_at}T12:00:00Z`) - new Date(`${today}T12:00:00Z`)) / 86400_000)),
      }));
    },
    registerPublicAccount,
    listPendingSignupRecovery,
    markWorkspaceRecoveryNotified,
    cleanupAbandonedPendingWorkspaces,
    listContactTranscriptData,
    hasRecentScheduledWebhookEvent,
    revokeOtherUserSessions,
    getCachedJid,
    setCachedJid,
    getLastReplyChannelForPhone,
    getVoiceCloneQuotaState,
    incrementVoiceCloneUsage,
  };
}
