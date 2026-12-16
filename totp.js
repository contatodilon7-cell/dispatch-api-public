// language: Node 22+ ESM | Zero-dependency RFC 6238 TOTP (Google Authenticator / Authy / 1Password)
import crypto from 'crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(str) {
  const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpSecret(bytes = 20) {
  return base32Encode(crypto.randomBytes(bytes));
}

export function generateTotpCode(secretBase32, { timeMs = Date.now(), stepSec = 30, digits = 6, counterOffset = 0 } = {}) {
  const key = base32Decode(secretBase32);
  if (!key.length) return '';
  const counter = Math.floor(timeMs / 1000 / stepSec) + counterOffset;
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    10 ** digits;
  return String(code).padStart(digits, '0');
}

export function verifyTotpCodeWithStep(secretBase32, token, { window = 1, timeMs = Date.now(), stepSec = 30, lastUsedStep = -1 } = {}) {
  const clean = String(token || '').replace(/\D/g, '');
  if (clean.length !== 6) return { valid: false, step: -1 };
  const cleanBuf = Buffer.from(clean, 'utf8');
  const baseCounter = Math.floor(timeMs / 1000 / stepSec);
  for (let offset = -window; offset <= window; offset++) {
    const step = baseCounter + offset;
    if (Number.isFinite(lastUsedStep) && lastUsedStep >= 0 && step <= lastUsedStep) continue;
    const expected = generateTotpCode(secretBase32, { timeMs, stepSec, counterOffset: offset });
    if (expected.length === clean.length && crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), cleanBuf)) {
      return { valid: true, step };
    }
  }
  return { valid: false, step: -1 };
}

export function verifyTotpCode(secretBase32, token, opts = {}) {
  return verifyTotpCodeWithStep(secretBase32, token, opts).valid;
}

export function buildOtpAuthUri({ secret, accountName, issuer = 'Dispatch' }) {
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  const iss = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${iss}&algorithm=SHA1&digits=6&period=30`;
}

export function generateBackupCodes(count = 6) {
  const codes = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}
