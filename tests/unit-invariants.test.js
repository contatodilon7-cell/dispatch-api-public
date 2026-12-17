// language: Node 22+ ESM | Anti-Regression Unit & Contract Test Suite (Onda 0)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { createDatabase, ADMIN_WORKSPACE_ID } from '../db.js';
import { parseUniversalWebhook, computeScheduledTime, buildUtmifyOrderPayload } from '../webhooks.js';
import { createFullVaultBackup, stageAndRestoreVault } from '../backup-vault.js';
import { generateTotpSecret, generateTotpCode, verifyTotpCodeWithStep } from '../totp.js';
import { detectAttackPayload } from '../security.js';
import { verifyStripeWebhookSignature } from '../ops-billing.js';
import { encryptVoiceBuffer, decryptVoiceBuffer, splitGreetingAndBody, humanizeScriptForSpeech, buildCinemaGpuNotebookJson } from '../voice-engine.js';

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

  // v4.7.0 HTML invariants: #chatbotPlanGate inside #autoChatbotPane, #webhookPlanGate inside #autoWebhookPane, Pairing Code & Quiet Hours present
  const indexHtml = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const idxAutoChat = indexHtml.indexOf('id="autoChatbotPane"');
  const idxChatGate = indexHtml.indexOf('id="chatbotPlanGate"');
  const idxAutoWh = indexHtml.indexOf('id="autoWebhookPane"');
  const idxWhGate = indexHtml.indexOf('id="webhookPlanGate"');
  assert.ok(idxAutoChat > 0 && idxChatGate > idxAutoChat && idxChatGate < idxAutoWh, '#chatbotPlanGate must sit inside #autoChatbotPane');
  assert.ok(idxAutoWh > 0 && idxWhGate > idxAutoWh, '#webhookPlanGate must sit inside #autoWebhookPane');
  assert.ok(indexHtml.includes('id="waPairingBox"') && indexHtml.includes('id="btnWaPairCode"'), 'Pairing Code UI must exist in Canal');
  assert.ok(indexHtml.includes('id="campQuietHours"'), 'Quiet Hours toggle must exist in Fila');
  assert.ok(indexHtml.includes('id="vsSpyBox"') && indexHtml.includes('id="btnVsSpyExtract"'), 'Voice Spy UI must exist in Voz');
  assert.ok(indexHtml.includes('id="btnVsDownloadKaggle"'), 'Kaggle 2xT4 button must exist in Voz Engine Config');
  assert.ok(wsJs.includes('data-wa-clone-audio'), 'Chat ao Vivo audio bubbles must include 1-click clone button');
  assert.ok(appJs.includes('activeThemeStorageKey'), 'Theme localStorage must be scoped per workspace/impersonation');

  // v4.8.0 Cinema Voice Engine invariants
  const humanized = humanizeScriptForSpeech('Opa vc viu pq hj tá blz!!! Obs: manda tbm pfv', 'pt-BR');
  assert.match(humanized, /você/);
  assert.match(humanized, /porque/);
  assert.match(humanized, /beleza!/);
  assert.match(humanized, /também/);
  assert.match(humanized, /por favor/);
  assert.equal(humanized.includes('!!!'), false);

  const kaggleNb = JSON.parse(buildCinemaGpuNotebookJson({ platform: 'kaggle', panelUrl: 'https://dispatchbrazil.sbs' }));
  assert.equal(kaggleNb.nbformat, 4);
  const nbJoined = kaggleNb.cells.map((c) => c.source.join('')).join('\n');
  assert.ok(nbJoined.includes('ChatterboxMultilingualTTS'));
  assert.ok(nbJoined.includes('/isolate-vocals'));
  assert.ok(nbJoined.includes('/v1/voices/worker-register'));

  // Deleted orphan background assets must stay gone
  for (const orphan of ['bg-source.png', 'bg.jpg', 'bg-wide.jpg', 'bg-alt-purple.jpg']) {
    assert.equal(fs.existsSync(path.join(ROOT, 'public', orphan)), false, `Orphan asset ${orphan} must remain deleted`);
  }
});

test('v4.7.0 Core: JID/LID 7d cache, Lead-Chip affinity, Voice Clone Quota, Session Revocation & Split-Segment Caching', () => {
  // Split-Segment Caching parser
  const s1 = splitGreetingAndBody('Oi Maria, tudo bem? Passando pra avisar que o seu pedido já foi liberado com desconto especial hoje!');
  assert.ok(s1, 'Personalized greeting + long body must split cleanly');
  assert.equal(s1.greeting, 'Oi Maria,');
  assert.match(s1.body, /^tudo bem\? Passando pra avisar/);

  assert.equal(splitGreetingAndBody('Oi Maria, tudo bem?'), null, 'Short text must not split');
  assert.equal(splitGreetingAndBody('Por R$ 10,00 você garante acesso completo hoje mesmo para toda a plataforma sem mensalidade!'), null, 'Decimal comma must never split currency');

  // DB v4.7.0 features
  const dir = makeTempDir('dsp-v47-');
  const store = createDatabase({ dataDir: dir });
  try {
    // 1) JID/LID persistent cache
    store.setCachedJid('ch_1', '5511999990000', '5511999990000@s.whatsapp.net');
    assert.equal(store.getCachedJid('ch_1', '5511999990000'), '5511999990000@s.whatsapp.net');
    assert.equal(store.getCachedJid('ch_2', '5511999990000'), '', 'JID cache must be scoped per channel');

    // 2) Voice clone quota per plan (Mensal=400, Pro=1500, Admin=unlimited)
    const adminQ = store.getVoiceCloneQuotaState(ADMIN_WORKSPACE_ID);
    assert.equal(adminQ.unlimited, true);
    assert.equal(adminQ.exceeded, false);

    const reg = store.registerPublicAccount({
      username: 'voz_quota_cli',
      email: 'vozq@example.com',
      phone: '11988887777',
      password: 'Password#123',
      planHint: 'mensal',
    });
    store.applyWorkspaceRenewal({
      workspaceId: reg.workspace.id,
      provider: 'pix',
      externalEventId: 'ev_vq_sem',
      planName: 'Semanal',
      planCycle: 'weekly',
      daysAdded: 7,
      monthlySendLimit: 500,
      maxChannels: 3,
      aiMonthlyQuota: 100,
    });
    const sQ0 = store.getVoiceCloneQuotaState(reg.workspace.id);
    assert.equal(sQ0.limit, 150, 'Semanal plan must unlock 150 cloned voices');

    store.applyWorkspaceRenewal({
      workspaceId: reg.workspace.id,
      provider: 'pix',
      externalEventId: 'ev_vq_1',
      planName: 'Mensal',
      planCycle: 'monthly',
      daysAdded: 30,
      monthlySendLimit: 2500,
      maxChannels: 5,
      aiMonthlyQuota: 350,
    });
    const mQ0 = store.getVoiceCloneQuotaState(reg.workspace.id);
    assert.equal(mQ0.limit, 400);
    assert.equal(mQ0.used, 0);
    store.incrementVoiceCloneUsage(reg.workspace.id, 400);
    assert.equal(store.getVoiceCloneQuotaState(reg.workspace.id).exceeded, true);

    // 3) Lead-Chip affinity lookup
    store.insertIncomingReply(reg.workspace.id, {
      channelId: 'ch_affinity_9',
      phone: '5511977771234',
      text: 'Oi, quero comprar',
    });
    assert.equal(store.getLastReplyChannelForPhone(reg.workspace.id, ['5511977771234']), 'ch_affinity_9');

    // 4) revokeOtherUserSessions keeps current session and revokes siblings
    const sessA = store.createSession(reg.user, { ip: '1.1.1.1', userAgent: 'A' });
    const sessB = store.createSession(reg.user, { ip: '2.2.2.2', userAgent: 'B' });
    assert.ok(store.getSessionContext(sessA.token));
    assert.ok(store.getSessionContext(sessB.token));
    const hashA = crypto.createHash('sha256').update(sessA.token).digest('hex');
    store.revokeOtherUserSessions(reg.user.id, hashA);
    assert.ok(store.getSessionContext(sessA.token), 'Current session must stay alive');
    assert.equal(store.getSessionContext(sessB.token), null, 'Other sessions must be revoked');

    // 5) Shared Voice Spy catalog: Admin shared voices visible/usable by clients (read-only), Admin private voices hidden
    const wavFake = Buffer.alloc(1200, 7);
    const sharedVoice = store.createVoiceProfile(ADMIN_WORKSPACE_ID, {
      name: 'Samir · Suporte Calmo BR',
      gender: 'male',
      notes: 'Voz Spy BR',
      wavBuffer: wavFake,
      isShared: true,
    });
    const privVoice = store.createVoiceProfile(ADMIN_WORKSPACE_ID, {
      name: 'J',
      gender: 'male',
      notes: '',
      wavBuffer: wavFake,
      isShared: false,
    });
    const cliVoices = store.listVoiceProfiles(reg.workspace.id);
    assert.equal(cliVoices.some((v) => v.id === sharedVoice.id && v.shared === true && v.readOnly === true), true, 'Shared Voice Spy voice must appear to clients as readOnly');
    assert.equal(cliVoices.some((v) => v.id === privVoice.id), false, 'Admin private voice must NEVER leak to clients');
    const fetchedShared = store.getVoiceProfile(reg.workspace.id, sharedVoice.voiceId, { includeBuffer: true });
    assert.ok(fetchedShared && Buffer.isBuffer(fetchedShared.buffer), 'Client must be able to synthesize using shared catalog voice');
    assert.equal(store.getVoiceProfile(reg.workspace.id, privVoice.voiceId), null, 'Client must NOT fetch Admin private voice');
    assert.equal(store.deleteVoiceProfile(reg.workspace.id, sharedVoice.id), false, 'Client must NOT delete shared catalog voice');
    assert.throws(() => store.updateVoiceProfile(reg.workspace.id, sharedVoice.id, { name: 'Hacked' }), 'Client must NOT edit shared catalog voice');
  } finally {
    store.checkpointAndClose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Universal Gateways + UTMify + Smart Deep JSON Auto-Extractor + FieldMap', () => {
  // 1) UTMify native parser + trackingParameters preservation
  const utm = parseUniversalWebhook({
    body: {
      orderId: 'UTM-555',
      platform: 'Kiwify',
      paymentMethod: 'pix',
      status: 'waiting_payment',
      customer: { name: 'Rafael Lima', email: 'rafa@test.com', phone: '5511999990101' },
      products: [{ id: 'p1', name: 'Protocolo Pro', priceInCents: 29700 }],
      trackingParameters: { utm_source: 'FB', utm_campaign: 'cbo_01', src: 'ad99' },
      commission: { totalPriceInCents: 29700 },
    },
  });
  assert.equal(utm.ok, true);
  assert.equal(utm.source, 'utmify');
  assert.equal(utm.occasion, 'pendente');
  assert.match(utm.amount, /297,00/);
  assert.equal(utm.tracking.utm_source, 'FB');
  assert.equal(utm.vars.src, 'ad99');

  // 2) UTMify S2S Order Payload builder
  const outUtm = buildUtmifyOrderPayload({
    orderId: 'ORD-77',
    status: 'paid',
    amount: 'R$ 1.297,50',
    customer: { name: 'Ana', phone: '5511988887777' },
    tracking: { utm_source: 'IG', utm_campaign: 'ret' },
    isTest: true,
  });
  assert.equal(outUtm.orderId, 'ORD-77');
  assert.equal(outUtm.status, 'paid');
  assert.equal(outUtm.commission.totalPriceInCents, 129750);
  assert.equal(outUtm.trackingParameters.utm_source, 'IG');
  assert.equal(outUtm.isTest, true);

  // 3) PerfectPay (phone_area_code + phone_number)
  const pp = parseUniversalWebhook({
    body: {
      code: 'PP-10',
      sale_status_enum: 1,
      sale_status_detail: 'pending',
      sale_amount: 147,
      customer: { full_name: 'Marcos', phone_area_code: '21', phone_number: '999887766' },
      product: { name: 'Desafio' },
    },
  });
  assert.equal(pp.source, 'perfectpay');
  assert.equal(pp.phone, '21999887766');
  assert.equal(pp.occasion, 'pendente');

  // 4) Ticto ({ddi, ddd, number} + cents)
  const tc = parseUniversalWebhook({
    body: {
      status: 'authorized',
      order: { hash: 'TIC-1', paid_amount: 39700 },
      item: { product_name: 'Mentoria' },
      customer: { name: 'Carla', phone: { ddi: '55', ddd: '31', number: '988776655' } },
    },
  });
  assert.equal(tc.source, 'ticto');
  assert.equal(tc.phone, '5531988776655');
  assert.equal(tc.occasion, 'pos_venda');
  assert.match(tc.amount, /397,00/);

  // 5) Pagar.me v5 (nested phones.mobile_phone + cents)
  const pm = parseUniversalWebhook({
    body: {
      type: 'order.paid',
      data: {
        id: 'or_99',
        amount: 9990,
        charges: [{ status: 'paid', payment_method: 'pix', last_transaction: { qr_code: '00020126580014BR.GOV.BCB.PIX0136chave-teste-pagarme-123456' } }],
        items: [{ description: 'Combo VIP' }],
        customer: { name: 'Bruno', phones: { mobile_phone: { country_code: '55', area_code: '11', number: '977776666' } } },
      },
    },
  });
  assert.equal(pm.source, 'pagarme');
  assert.equal(pm.phone, '5511977776666');
  assert.equal(pm.occasion, 'pos_venda');
  assert.match(pm.amount, /99,90/);

  // 6) Unknown exotic gateway — Smart Deep Auto-Extractor finds nested phone, EMV Pix 000201..., and UTMs
  const exotic = parseUniversalWebhook({
    body: {
      envelope: {
        meta: { event: 'pix_waiting', utm_source: 'tiktok' },
        payload: {
          comprador: { nome_completo: 'Beatriz Alves', zap_cliente: '+55 (41) 99911-2233' },
          cobranca: { total_cents: 19900, campo_estranho_emv: '00020126580014BR.GOV.BCB.PIX0136exotic-gateway-pix-0000123456' },
        },
      },
    },
  });
  assert.equal(exotic.ok, true);
  assert.equal(exotic.phone, '5541999112233');
  assert.equal(exotic.name, 'Beatriz Alves');
  assert.equal(exotic.occasion, 'pendente');
  assert.match(exotic.amount, /199,00/);
  assert.ok(exotic.pixCode.startsWith('00020126'), 'Must auto-detect EMV Pix string anywhere in JSON');
  assert.equal(exotic.tracking.utm_source, 'tiktok');

  // 7) Custom fieldMap override
  const mapped = parseUniversalWebhook({
    body: { x1: '5511955554444', x2: 'Diego', x3: 5000, x4: 'abandoned' },
    fieldMap: { phonePath: 'x1', namePath: 'x2', amountPath: 'x3', amountInCents: true, eventPath: 'x4' },
  });
  assert.equal(mapped.ok, true);
  assert.equal(mapped.phone, '5511955554444');
  assert.equal(mapped.name, 'Diego');
  assert.match(mapped.amount, /50,00/);
  assert.equal(mapped.occasion, 'simulou');
});
