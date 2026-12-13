// language: Node 22+ ESM | Zero-dependency AWS SigV4 S3-compatible off-site backup uploader (Cloudflare R2, Backblaze B2, AWS S3, MinIO)
import crypto from 'crypto';
import fs from 'fs';

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key, msg) {
  return crypto.createHmac('sha256', key).update(msg, 'utf8').digest();
}

function encodeUriPath(p) {
  return p
    .split('/')
    .map((seg) => encodeURIComponent(seg).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()))
    .join('/');
}

export function normalizeCloudBackupConfig(raw = {}) {
  const endpoint = String(raw.endpoint || process.env.S3_ENDPOINT || '').trim().replace(/\/+$/, '');
  const bucket = String(raw.bucket || process.env.S3_BUCKET || '').trim();
  const region = String(raw.region || process.env.S3_REGION || 'auto').trim() || 'auto';
  const accessKeyId = String(raw.accessKeyId || process.env.S3_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = String(raw.secretAccessKey || process.env.S3_SECRET_ACCESS_KEY || '').trim();
  const prefix = String(raw.prefix || process.env.S3_PREFIX || 'dispatch-backups').trim().replace(/^\/+|\/+$/g, '');
  const enabled = raw.enabled !== undefined ? Boolean(raw.enabled) : Boolean(endpoint && bucket && accessKeyId && secretAccessKey);
  return {
    enabled,
    endpoint,
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    prefix: prefix || 'dispatch-backups',
    configured: Boolean(endpoint && bucket && accessKeyId && secretAccessKey),
  };
}

export function publicCloudBackupConfig(cfg) {
  const c = normalizeCloudBackupConfig(cfg);
  return {
    enabled: c.enabled,
    configured: c.configured,
    endpoint: c.endpoint,
    bucket: c.bucket,
    region: c.region,
    prefix: c.prefix,
    accessKeyIdMasked: c.accessKeyId ? `${c.accessKeyId.slice(0, 4)}••••${c.accessKeyId.slice(-4)}` : '',
    hasSecret: Boolean(c.secretAccessKey),
  };
}

export async function s3PutObject(config, objectKey, bodyBuffer, contentType = 'application/gzip') {
  const cfg = normalizeCloudBackupConfig(config);
  if (!cfg.configured) {
    throw new Error('Backup em nuvem (S3/R2/B2) não configurado.');
  }

  const endpointUrl = new URL(cfg.endpoint);
  const host = endpointUrl.host;
  const cleanKey = String(objectKey || '').replace(/^\/+/, '');
  const canonicalPath = encodeUriPath(`/${cfg.bucket}/${cleanKey}`);
  const fullUrl = `${endpointUrl.origin}${canonicalPath}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(bodyBuffer);

  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'PUT',
    canonicalPath,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmac(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, cfg.region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(fullUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      Authorization: authorization,
    },
    body: bodyBuffer,
    signal: AbortSignal.timeout(45_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Upload nuvem falhou (HTTP ${res.status}): ${errText.slice(0, 180)}`);
  }

  return {
    ok: true,
    status: res.status,
    key: cleanKey,
    url: fullUrl,
    sizeBytes: bodyBuffer.length,
    uploadedAt: now.toISOString(),
  };
}

export async function uploadBackupFileToCloud(config, filePath, filename) {
  const cfg = normalizeCloudBackupConfig(config);
  if (!cfg.enabled || !cfg.configured) return { skipped: true };
  const buf = fs.readFileSync(filePath);
  const key = `${cfg.prefix}/${filename}`;
  return s3PutObject(cfg, key, buf, 'application/gzip');
}
