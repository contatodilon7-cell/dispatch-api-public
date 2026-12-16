// language: Node 22+ ESM | Anti-Regression Unit & Contract Test Suite (Onda 0)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { createDatabase, ADMIN_WORKSPACE_ID } from '../db.js';
import { parseUniversalWebhook, computeScheduledTime } from '../webhooks.js';
import { createFullVaultBackup, stageAndRestoreVault } from '../backup-vault.js';
import { generateTotpSecret, generateTotpCode, verifyTotpCodeWithStep } from '../totp.js';
import { detectAttackPayload } from '../security.js';
import { verifyStripeWebhookSignature } from '../ops-billing.js';
import { encryptVoiceBuffer, decryptVoiceBuffer } from '../voice-engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTempDir(prefix = 'dispatch-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Webhooks: Kiwify charge_amount cents (< 500 and >= 500) + Cakto + Refund detection', () => {
  // Kiwify R$ 4,90 (490 cents) must NOT become R$ 490,00
  const kwLow = parseUniversalWebhook({
    body: {
      webhook_event_type: 'pix_created',
      order_status: 'waiting_payment',
      order_ref: 'KW-LOW-1',
      Customer: { full_name: 'Maria', mobile: '5511999990001' },
      Product: { product_name: 'Tripwire' },
      Commissions: { charge_amount: 490, currency: 'BRL' },
    },
  });
  assert.equal(kwLow.ok, true);
  assert.equal(kwLow.source, 'kiwify');
  assert.match(kwLow.amount, /4,90/);

  // Cakto pix_gerado
  const caktoPix = parseUniversalWebhook({
    body: {
      event: 'pix_gerado',
      secret: 'sec_123',
      data: {
        id: 'ck_991',
        amount: 197,
        customer: { name: 'João', phone: '5511988887777', email: 'joao@test.com' },
        product: { name: 'Curso Escala' },
        pix: { qrCode: '00020126...' },
      },
    },
  });
  assert.equal(caktoPix.ok, true);
  assert.equal(caktoPix.source, 'cakto');
  assert.equal(caktoPix.occasion, 'pendente');
  assert.equal(caktoPix.orderRef, 'ck_991');
  assert.match(caktoPix.amount, /197,00/);

  // Cakto refund
  const caktoRef = parseUniversalWebhook({
    body: {
      event: 'refund',
      data: { id: 'ck_991', customer: { name: 'João', phone: '5511988887777' } },
    },
  });
  assert.equal(caktoRef.isRefund, true);
  assert.equal(caktoRef.occasion, 'reembolso');

  // Night abandonment applies morning jitter (not all stuck at 08:00:00)
  const nightDate = new Date('2026-12-16T01:30:00Z'); // 22:30 BRT
  const sched = new Date(computeScheduledTime({ delayMin: 15, windowStart: '08:00', windowEnd: '21:00', now: nightDate }));
  assert.ok(sched.getTime() > nightDate.getTime() + 8 * 3600_000, 'Should shift to next morning');
});

test('DB & Billing: rejects CHANGE_ME, Admin unlimited chips, 0=unlimited sends, renewal resets usage, Decision 3A credits', () => {
  const dir = makeTempDir('dsp-db-');
  const store = createDatabase({ dataDir: dir, legacyConfig: { apiKeys: ['CHANGE_ME'] } });
  try {
    const admin = store.getWorkspaceById(ADMIN_WORKSPACE_ID);
    assert.ok(admin, 'Admin workspace must exist');
    assert.notEqual(admin.apiKey, 'CHANGE_ME', 'CHANGE_ME placeholder must never be accepted');
    assert.equal(admin.maxChannels, 999, 'Admin must start with unlimited chips');

    // Public signup defaults to pending_payment (self-serve Pix)
    const reg = store.registerPublicAccount({
      username: 'cliente_teste',
      email: 'cli1@example.com',
      phone: '11999887766',
      password: 'password123',
      planHint: 'teste',
    });
    assert.equal(reg.workspace.status, 'pending_payment');

    // Apply Mensal renewal -> active with 800 sends
    const r1 = store.applyWorkspaceRenewal({
      workspaceId: reg.workspace.id,
      provider: 'pix',
      externalEventId: 'ev_1',
      planName: 'Mensal',
      planCycle: 'monthly',
      daysAdded: 30,
      monthlySendLimit: 800,
      maxChannels: 5,
      aiMonthlyQuota: 350,
    });
    assert.equal(r1.workspace.status, 'active');
    assert.equal(r1.workspace.monthlySendLimit, 800);
    assert.equal(r1.workspace.maxChannels, 5);

    // Exhaust 800/800 sends
    store.incrementSendUsage(reg.workspace.id, 800);
    assert.equal(store.getSendQuotaState(reg.workspace.id).exceeded, true);

    // Renew again while active -> MUST reset send_used_count to 0!
    store.applyWorkspaceRenewal({
      workspaceId: reg.workspace.id,
      provider: 'pix',
      externalEventId: 'ev_2',
      planName: 'Mensal',
      planCycle: 'monthly',
      daysAdded: 30,
      monthlySendLimit: 800,
      maxChannels: 5,
      aiMonthlyQuota: 350,
    });
    const qAfterRenew = store.getSendQuotaState(reg.workspace.id);
    assert.equal(qAfterRenew.used, 0, 'Renewal MUST reset send_used_count to 0');
    assert.equal(qAfterRenew.exceeded, false);

    // Setting monthlySendLimit = 0 on active account MUST mean unlimited (0 = ∞)
    store.updateWorkspaceAdmin(reg.workspace.id, { monthlySendLimit: 0, maxChannels: 0 });
    const qUnlim = store.getSendQuotaState(reg.workspace.id);
    assert.equal(qUnlim.unlimited, true, '0 send limit on active workspace must be unlimited');
    assert.equal(qUnlim.exceeded, false);
    assert.equal(store.getWorkspaceById(reg.workspace.id).maxChannels, 999, '0 max_channels must read as 999 unlimited');

    // Decision 3A: expired workspace with stored credits stays locked until renewed
    store.updateWorkspaceAdmin(reg.workspace.id, {
      monthlySendLimit: 800,
      creditBalance: 500,
      planExpiresAt: '2020-01-01',
      autoPauseExpired: true,
    });
    const qExpired = store.getSendQuotaState(reg.workspace.id);
    assert.equal(qExpired.exceeded, true, 'Expired plan must stay locked even with credits');
    assert.equal(qExpired.credits, 500, 'Credits stay preserved for when plan renews');

    // Preview bot skipCount on tracked link
    const link = store.createTrackedLink(reg.workspace.id, {
      phone: '5511999991111',
      targetUrl: 'https://checkout.example.com/pay',
    });
    store.recordTrackedLinkClick(link.code, { ip: '1.2.3.4', userAgent: 'WhatsApp/2.24', skipCount: true });
    assert.equal(store.getTrackedLinkByCode(link.code).clicks, 0);
    store.recordTrackedLinkClick(link.code, { ip: '1.2.3.4', userAgent: 'Mozilla/5.0', skipCount: false });
    assert.equal(store.getTrackedLinkByCode(link.code).clicks, 1);
  } finally {
    store.checkpointAndClose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Backup Vault: includes .voice.key + voices + media and decrypts after clean restore', () => {
  const srcDir = makeTempDir('dsp-bk-src-');
  const dstDir = makeTempDir('dsp-bk-dst-');
  const bkDir = path.join(srcDir, 'backups');
  const store = createDatabase({ dataDir: srcDir });
  try {
    // Encrypt a voice sample (auto-creates srcDir/.voice.key)
    const samplePlain = Buffer.from('RIFF_FAKE_WAV_VOICE_SAMPLE_1234567890');
    const enc = encryptVoiceBuffer(samplePlain, srcDir);
    fs.mkdirSync(path.join(srcDir, 'voices', 'ws_admin'), { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'voices', 'ws_admin', 'v1.enc'), enc);
    fs.mkdirSync(path.join(srcDir, 'media', 'ws_admin'), { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'media', 'ws_admin', 'img.png'), Buffer.from('PNGDATA'));

    const created = createFullVaultBackup({ dataDir: srcDir, backupDir: bkDir, store, label: 'test' });
    const gzBuf = fs.readFileSync(path.join(bkDir, created.filename));

    const dstDbPath = path.join(dstDir, 'dispatch.db');
    const restored = stageAndRestoreVault({
      archiveBuffer: gzBuf,
      filename: created.filename,
      dataDir: dstDir,
      dbPath: dstDbPath,
    });
    assert.equal(restored.ok, true);
    assert.ok(fs.existsSync(path.join(dstDir, '.voice.key')), '.voice.key MUST be restored');
    assert.ok(fs.existsSync(path.join(dstDir, 'media', 'ws_admin', 'img.png')), 'media/ MUST be restored');

    // Decrypt restored voice using restored .voice.key
    const restoredEnc = fs.readFileSync(path.join(dstDir, 'voices', 'ws_admin', 'v1.enc'));
    const decrypted = decryptVoiceBuffer(restoredEnc, dstDir);
    assert.deepEqual(decrypted, samplePlain, 'Decrypted restored voice MUST match original');
  } finally {
    store.checkpointAndClose();
    fs.rmSync(srcDir, { recursive: true, force: true });
    fs.rmSync(dstDir, { recursive: true, force: true });
  }
});

test('Security: TOTP anti-replay, WAF backticks safe, Stripe multi-v1 HMAC', () => {
  const secret = generateTotpSecret(20);
  const now = Date.now();
  const code = generateTotpCode(secret, { timeMs: now });
  const r1 = verifyTotpCodeWithStep(secret, code, { timeMs: now, lastUsedStep: -1 });
  assert.equal(r1.valid, true);
  assert.ok(r1.step > 0);
  const r2 = verifyTotpCodeWithStep(secret, code, { timeMs: now, lastUsedStep: r1.step });
  assert.equal(r2.valid, false, 'Replaying same TOTP step must be rejected');

  // Backticks in body must NOT trigger CMDI_PROBE
  const backtickHit = detectAttackPayload({ originalUrl: '/v1/chatbot/config', body: { instructions: 'Use `pix` e `boleto` aqui' } });
  assert.equal(backtickHit, null, 'Backticks in free text must not trigger CMDI_PROBE');

  // Real SQLi in URL must still be caught
  const sqliHit = detectAttackPayload({ originalUrl: "/v1/logs?q=' OR 1=1 UNION SELECT * FROM sqlite_master", body: {} });
  assert.equal(sqliHit?.id, 'SQLI_PROBE');

  // Stripe signature with multiple v1 entries
  const raw = JSON.stringify({ id: 'evt_1' });
  const whSec = 'whsec_test_secret';
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', whSec).update(`${ts}.${raw}`, 'utf8').digest('hex');
  const header = `t=${ts},v1=deadbeef00000000000000000000000000000000000000000000000000000000,v1=${sig}`;
  assert.equal(verifyStripeWebhookSignature(raw, header, whSec).ok, true);
});

test('Frontend Static Contracts: no esc() in app.js, single fmtBrl (Reais) in workspace.js, CSS stealth/z-index guards', () => {
  const appJs = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  assert.equal(/\besc\s*\(/.test(appJs), false, 'app.js must use escapeHtml(), never undefined esc()');

  const wsJs = fs.readFileSync(path.join(ROOT, 'public', 'workspace.js'), 'utf8');
  const fmtBrlDefs = wsJs.match(/function\s+fmtBrl\s*\(/g) || [];
  assert.equal(fmtBrlDefs.length, 1, 'workspace.js must have ONLY ONE fmtBrl (Reais) so ROI is never divided by 100');
  assert.match(wsJs, /function\s+fmtBrlCents\s*\(/, 'workspace.js must separate fmtBrlCents for billing');

  const hybridCss = fs.readFileSync(path.join(ROOT, 'public', 'hybrid.css'), 'utf8');
  assert.equal(hybridCss.includes('#view-direct.view.active'), false, 'hybrid.css must target #view-disparo, not #view-direct');
  assert.ok(hybridCss.includes('#view-disparo.view.active'));
  assert.ok(hybridCss.includes('.sec-kpi-card'));
  assert.match(hybridCss, /\.auth-overlay\s*\{[^}]*z-index:\s*1400/);

  const stylesCss = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
  assert.match(stylesCss, /\.toast\s*\{[^}]*z-index:\s*1600/);
});
