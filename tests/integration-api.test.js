// language: Node 22+ ESM | End-to-End HTTP Integration Anti-Regression Suite (Onda 0)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generateTotpCode } from '../totp.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 18461 + Math.floor(Math.random() * 400);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dsp-e2e-'));
const ADMIN_EMAIL = 'admin-e2e@dispatch.local';
const ADMIN_PASS = 'AdminTest#2026!';
const ADMIN_KEY = 'dsp_e2e_admin_master_key_999';

let child = null;

async function waitForHealth(timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Test server did not start in time');
}

async function httpJson(urlPath, { method = 'GET', body, cookie = '', headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (cookie) h.Cookie = cookie;
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const setCookie = res.headers.get('set-cookie') || '';
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data, setCookie, headers: res.headers };
}

function extractSid(setCookie) {
  const m = /dispatch_sid=([^;]+)/.exec(String(setCookie || ''));
  return m ? `dispatch_sid=${m[1]}` : '';
}

test.before(async () => {
  fs.writeFileSync(path.join(DATA_DIR, 'config.json'), JSON.stringify({ transport: 'log', port: PORT, apiKeys: [ADMIN_KEY] }));
  child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(PORT),
      DATA_DIR,
      TRANSPORT: 'log',
      DISPATCH_API_KEY: ADMIN_KEY,
      ADMIN_EMAIL,
      ADMIN_PASSWORD: ADMIN_PASS,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await waitForHealth();
});

test.after(() => {
  if (child && !child.killed) {
    try { child.kill('SIGTERM'); } catch {}
  }
  setTimeout(() => {
    try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch {}
  }, 400);
});

test('E2E HTTP: Auth, Plan Gates (Teste/Semanal/Mensal/Pro/Manual), 2FA, Webhooks, WAF & Frontend Assets', async () => {
  // 1. Public /health leaks zero internals
  const pubH = await httpJson('/health');
  assert.equal(pubH.status, 200);
  assert.deepEqual(pubH.data, { ok: true });

  // 2. Static frontend bundle served cleanly
  for (const asset of ['/', '/app.js', '/workspace.js', '/voice-studio.js', '/boot-art.js', '/styles.css', '/hybrid.css']) {
    const r = await fetch(`${BASE}${asset}`);
    assert.equal(r.status, 200, `Asset ${asset} must return 200`);
  }

  // 3. Admin login
  const loginAdmin = await httpJson('/v1/auth/login', {
    method: 'POST',
    body: { email: ADMIN_EMAIL, password: ADMIN_PASS },
  });
  assert.equal(loginAdmin.status, 200, `Admin login failed: ${JSON.stringify(loginAdmin.data)}`);
  const adminCookie = extractSid(loginAdmin.setCookie);
  assert.ok(adminCookie, 'Admin cookie must be set');

  const adminMe = await httpJson('/v1/auth/me', { cookie: adminCookie });
  assert.equal(adminMe.data.workspace.maxChannels, 999);

  // 4. Create Teste, Mensal, Pro, and Unknown-Manual client accounts
  async function createClient(name, email, planName, sendLimit, maxCh) {
    const c = await httpJson('/v1/admin/workspaces', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        workspaceName: name,
        email,
        password: 'ClientPass#123',
        planName,
        monthlySendLimit: sendLimit,
        maxChannels: maxCh,
        planExpiresAt: '2027-12-31',
      },
    });
    assert.equal(c.status, 201, `Create ${name} failed: ${JSON.stringify(c.data)}`);
    const l = await httpJson('/v1/auth/login', {
      method: 'POST',
      body: { email, password: 'ClientPass#123' },
    });
    assert.equal(l.status, 200);
    const cookie = extractSid(l.setCookie);
    const me = await httpJson('/v1/auth/me', { cookie });
    return { cookie, ws: me.data.workspace, apiKey: me.data.workspace.apiKey };
  }

  const cliTeste = await createClient('Cliente Teste', 'teste@cli.local', 'Teste', 100, 1);
  const cliMensal = await createClient('Cliente Mensal', 'mensal@cli.local', 'Mensal', 800, 5);
  const cliPro = await createClient('Cliente Pro', 'pro@cli.local', 'Pro', 2500, 999);
  const cliCustom = await createClient('Cliente Custom', 'custom@cli.local', 'Plano Basico XYZ', 120, 1);

  // 5. Non-admin /v1/health must sanitize tracking.baseUrl and ai.provider
  const cliHealth = await httpJson('/v1/health', { cookie: cliTeste.cookie });
  assert.equal(cliHealth.data.tracking.baseUrl, '');
  assert.equal(cliHealth.data.ai.provider, null);

  // 6. Teste plan gates
  const tBot = await httpJson('/v1/chatbot/config', { method: 'POST', cookie: cliTeste.cookie, body: { enabled: true } });
  assert.equal(tBot.status, 403);
  const tClone = await httpJson('/v1/voices/clone', { method: 'POST', cookie: cliTeste.cookie, body: { dataBase64: 'AAAA' } });
  assert.equal(tClone.status, 403);
  const tWh = await httpJson('/v1/webhooks/config', { method: 'POST', cookie: cliTeste.cookie, body: { webhookAutoEnabled: true } });
  assert.equal(tWh.status, 403);
  // Auto-Opt-Out MUST work even on Teste!
  const tOptOut = await httpJson('/v1/webhooks/config', { method: 'POST', cookie: cliTeste.cookie, body: { autoOptoutEnabled: true, autoOptoutKeywords: 'sair,parar' } });
  assert.equal(tOptOut.status, 200, `Auto-Opt-Out must work on Teste: ${JSON.stringify(tOptOut.data)}`);

  // Proxy per chip & API HTTP/n8n blocked on Teste, Custom, and Mensal; allowed on Pro!
  const testeChs = await httpJson('/v1/whatsapp/channels', { cookie: cliTeste.cookie });
  const tChId = testeChs.data.channels[0].id;
  const tProxy = await httpJson(`/v1/whatsapp/channels/${tChId}/settings`, {
    method: 'PATCH',
    cookie: cliTeste.cookie,
    body: { proxyUrl: 'http://1.2.3.4:8080' },
  });
  assert.equal(tProxy.status, 403, 'Proxy must be blocked on Teste');

  const tApi = await httpJson('/v1/auth/me', { headers: { 'x-api-key': cliTeste.apiKey } });
  assert.equal(tApi.status, 403, 'x-api-key must be blocked on Teste');
  const cApi = await httpJson('/v1/auth/me', { headers: { 'x-api-key': cliCustom.apiKey } });
  assert.equal(cApi.status, 403, 'Unknown custom plan must NOT escalate to Pro');
  const mApi = await httpJson('/v1/auth/me', { headers: { 'x-api-key': cliMensal.apiKey } });
  assert.equal(mApi.status, 403, 'x-api-key must be blocked on Mensal');

  const pApi = await httpJson('/v1/auth/me', { headers: { 'x-api-key': cliPro.apiKey } });
  assert.equal(pApi.status, 200, 'x-api-key must work on Pro');
  const proChs = await httpJson('/v1/whatsapp/channels', { cookie: cliPro.cookie });
  const pProxy = await httpJson(`/v1/whatsapp/channels/${proChs.data.channels[0].id}/settings`, {
    method: 'PATCH',
    cookie: cliPro.cookie,
    body: { proxyUrl: 'http://1.2.3.4:8080' },
  });
  assert.equal(pProxy.status, 200, 'Proxy must work on Pro');

  // Pro downgrade guard (clicking Teste while Pro active returns 409)
  const pDown = await httpJson('/v1/billing/pix/create', {
    method: 'POST',
    cookie: cliPro.cookie,
    body: { itemKey: 'teste' },
  });
  assert.equal(pDown.status, 409, 'Pro clicking Teste must hit downgrade guard');

  // 7. Mensal Webhooks: Cakto pix_gerado + Deduplication + Refund never schedules recovery
  const mWhCfg = await httpJson('/v1/webhooks/config', {
    method: 'POST',
    cookie: cliMensal.cookie,
    body: { webhookAutoEnabled: true, webhookDelayMin: 10 },
  });
  assert.equal(mWhCfg.status, 200);
  const whToken = mWhCfg.data.webhookToken;

  const ck1 = await httpJson(`/v1/webhooks/in/${whToken}`, {
    method: 'POST',
    body: {
      event: 'pix_gerado',
      data: { id: 'CK-ORDER-1', amount: 297, customer: { name: 'Ana', phone: '5511977776666' }, product: { name: 'Oferta X' } },
    },
  });
  assert.equal(ck1.status, 200);
  assert.equal(ck1.data.status, 'scheduled');

  const ckDup = await httpJson(`/v1/webhooks/in/${whToken}`, {
    method: 'POST',
    body: {
      event: 'pix_gerado',
      data: { id: 'CK-ORDER-1', amount: 297, customer: { name: 'Ana', phone: '5511977776666' }, product: { name: 'Oferta X' } },
    },
  });
  assert.equal(ckDup.data.deduplicated, true, 'Duplicate gateway retry must be deduplicated');

  const refEv = await httpJson(`/v1/webhooks/in/${whToken}`, {
    method: 'POST',
    body: {
      webhook_event_type: 'order_refunded',
      order_status: 'refunded',
      order_ref: 'CK-ORDER-1',
      Customer: { full_name: 'Ana', mobile: '5511977776666' },
      Commissions: { charge_amount: 29700 },
    },
  });
  assert.equal(refEv.status, 200);
  assert.equal(refEv.data.refunded, true);
  assert.equal(refEv.data.status, 'refunded', 'Refund must NEVER schedule recovery');
  assert.ok(refEv.data.canceledPreviousRecoveries >= 1, 'Refund must cancel previous pending recoveries');

  // 8. WAF backtick safety in Chatbot config
  const botBacktick = await httpJson('/v1/chatbot/config', {
    method: 'POST',
    cookie: cliMensal.cookie,
    body: { enabled: true, instructions: 'Sempre mencione `pix` e `garantia` sem medo.' },
  });
  assert.equal(botBacktick.status, 200, `Backticks in chatbot instructions must NOT be blocked: ${JSON.stringify(botBacktick.data)}`);

  // 9. 2FA security: disable MUST require valid code (reject empty code!)
  const setup2fa = await httpJson('/v1/auth/2fa/setup', { method: 'POST', cookie: cliMensal.cookie });
  assert.equal(setup2fa.status, 200);
  const totpSecret = setup2fa.data.secret;
  const code1 = generateTotpCode(totpSecret);
  const ver2fa = await httpJson('/v1/auth/2fa/verify', { method: 'POST', cookie: cliMensal.cookie, body: { code: code1 } });
  assert.equal(ver2fa.status, 200);
  const backupCode = ver2fa.data.backupCodes[0];

  const disEmpty = await httpJson('/v1/auth/2fa/disable', {
    method: 'POST',
    cookie: cliMensal.cookie,
    body: { password: 'ClientPass#123', code: '' },
  });
  assert.equal(disEmpty.status, 400, 'Disabling 2FA with empty code MUST be rejected');

  const disOk = await httpJson('/v1/auth/2fa/disable', {
    method: 'POST',
    cookie: cliMensal.cookie,
    body: { password: 'ClientPass#123', code: backupCode },
  });
  assert.equal(disOk.status, 200, 'Disabling 2FA with valid backup code must succeed');

  // 10. Public self-serve signup creates pending_payment ready for Pix
  const pubReg = await httpJson('/v1/auth/register', {
    method: 'POST',
    body: { username: 'novo_pix', email: 'novopix@cli.local', phone: '11988881111', password: 'Password#123', planHint: 'teste' },
  });
  assert.equal(pubReg.status, 201, `Public register failed: ${JSON.stringify(pubReg.data)}`);
  assert.equal(pubReg.data.workspace?.status || 'pending_payment', 'pending_payment');

  // 11. v4.7.0: GET /v1/voices returns voiceQuota; pairing-code validates short phone; change-password revokes other sessions
  const voicesRes = await httpJson('/v1/voices', { cookie: cliMensal.cookie });
  assert.equal(voicesRes.status, 200);
  assert.ok(voicesRes.data.voiceQuota && voicesRes.data.voiceQuota.limit === 400, `Expected Mensal voiceQuota=400, got ${JSON.stringify(voicesRes.data.voiceQuota)}`);

  const pairBad = await httpJson(`/v1/whatsapp/channels/${proChs.data.channels[0].id}/pairing-code`, {
    method: 'POST',
    cookie: cliPro.cookie,
    body: { phone: '123' },
  });
  assert.equal(pairBad.status, 400, 'Pairing code with invalid short phone must return 400');

  // Login a second session for Mensal, then change password on session 1 -> session 2 must become 401
  const mensalLogin2 = await httpJson('/v1/auth/login', {
    method: 'POST',
    body: { email: 'mensal@cli.local', password: 'ClientPass#123' },
  });
  const mensalCookie2 = extractSid(mensalLogin2.setCookie);
  assert.ok(mensalCookie2);
  const chgPass = await httpJson('/v1/auth/change-password', {
    method: 'POST',
    cookie: cliMensal.cookie,
    body: { currentPassword: 'ClientPass#123', newPassword: 'NewClientPass#456' },
  });
  assert.equal(chgPass.status, 200, `change-password failed: ${JSON.stringify(chgPass.data)}`);
  const meAfter1 = await httpJson('/v1/auth/me', { cookie: cliMensal.cookie });
  assert.equal(meAfter1.data.authenticated, true, 'Current session must remain valid after change-password');
  const meAfter2 = await httpJson('/v1/auth/me', { cookie: mensalCookie2 });
  assert.equal(meAfter2.data.authenticated, false, 'Other session must be unauthenticated after change-password');
  const voicesAfter2 = await httpJson('/v1/voices', { cookie: mensalCookie2 });
  assert.equal(voicesAfter2.status, 401, 'Other session must receive 401 on protected routes after change-password');

  // 12. v4.8.0: Voice Spy plan gate + Kaggle notebook + Cinema GPU Worker auto-registration
  const spyTeste = await httpJson('/v1/voices/spy-extract', {
    method: 'POST',
    cookie: cliTeste.cookie,
    body: { url: 'https://example.com/a.mp4' },
  });
  assert.equal(spyTeste.status, 403, 'Voice Spy must be gated to Mensal+');

  const spyEmpty = await httpJson('/v1/voices/spy-extract', {
    method: 'POST',
    cookie: cliMensal.cookie,
    body: {},
  });
  assert.equal(spyEmpty.status, 400, 'Voice Spy with empty input must return 400');

  const nbRes = await fetch(`${BASE}/v1/voices/kaggle-notebook`, { headers: { Cookie: adminCookie } });
  assert.equal(nbRes.status, 200);
  const nbJson = await nbRes.json();
  assert.equal(nbJson.nbformat, 4);

  const wReg = await httpJson('/v1/voices/worker-register', {
    method: 'POST',
    cookie: adminCookie,
    body: { url: 'https://cinema-test.trycloudflare.com/tts', apiKey: 'sec_123', model: 'chatterbox-cinema', gpu: 'Tesla T4 x2' },
  });
  assert.equal(wReg.status, 200);
  assert.equal(wReg.data.registered, true);

  const adminVoicesAfter = await httpJson('/v1/voices', { cookie: adminCookie });
  assert.equal(adminVoicesAfter.data.engine.workerOnline, true);
  assert.equal(adminVoicesAfter.data.engine.customUrl, 'https://cinema-test.trycloudflare.com/tts');
});
