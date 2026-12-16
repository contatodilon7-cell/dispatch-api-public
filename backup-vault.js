// language: Node 22+ ESM | Full Disaster-Recovery Vault (SQLite + WhatsApp QR Sessions + Encrypted Voices) in standard .tar.gz with atomic restore
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const SQLITE_MAGIC = 'SQLite format 3\0';

function writeOctal(buf, offset, length, value) {
  const str = Math.max(0, Number(value) || 0).toString(8).padStart(length - 1, '0');
  buf.write(str.slice(-(length - 1)), offset, length - 1, 'ascii');
  buf[offset + length - 1] = 0;
}

function buildTarHeader(relPath, size, mtimeSec) {
  const header = Buffer.alloc(512, 0);
  const clean = String(relPath).replace(/\\/g, '/').replace(/^\/+/, '');
  let name = clean;
  let prefix = '';
  if (Buffer.byteLength(clean, 'utf8') > 100) {
    const idx = clean.lastIndexOf('/');
    if (idx > 0) {
      prefix = clean.slice(0, idx);
      name = clean.slice(idx + 1);
    }
  }
  header.write(name.slice(0, 100), 0, 100, 'utf8');
  writeOctal(header, 100, 8, 0o644);
  writeOctal(header, 108, 8, 0);
  writeOctal(header, 116, 8, 0);
  writeOctal(header, 124, 12, size);
  writeOctal(header, 136, 12, mtimeSec);
  header.fill(0x20, 148, 156); // checksum placeholder spaces
  header[156] = '0'.charCodeAt(0);
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  if (prefix) header.write(prefix.slice(0, 155), 345, 155, 'utf8');

  let sum = 0;
  for (let i = 0; i < 512; i++) sum += header[i];
  const chk = sum.toString(8).padStart(6, '0');
  header.write(chk, 148, 6, 'ascii');
  header[154] = 0;
  header[155] = 0x20;
  return header;
}

export function packTarGz(entries) {
  const chunks = [];
  const nowSec = Math.floor(Date.now() / 1000);
  for (const entry of entries) {
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const hdr = buildTarHeader(entry.path, data.length, entry.mtimeSec || nowSec);
    chunks.push(hdr, data);
    const rem = data.length % 512;
    if (rem > 0) chunks.push(Buffer.alloc(512 - rem, 0));
  }
  chunks.push(Buffer.alloc(1024, 0)); // EOF blocks
  return zlib.gzipSync(Buffer.concat(chunks), { level: 6 });
}

export function unpackTarGz(gzBuffer) {
  const tar = zlib.gunzipSync(gzBuffer);
  const files = [];
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const hdr = tar.subarray(offset, offset + 512);
    offset += 512;
    let allZero = true;
    for (let i = 0; i < 512; i++) {
      if (hdr[i] !== 0) { allZero = false; break; }
    }
    if (allZero) break;
    const name = hdr.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = hdr.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const fullRel = (prefix ? `${prefix}/${name}` : name).replace(/\\/g, '/').replace(/^\/+/, '');
    const sizeOct = hdr.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim();
    const size = parseInt(sizeOct || '0', 8) || 0;
    const typeFlag = String.fromCharCode(hdr[156] || 48);
    if (size < 0 || offset + size > tar.length) {
      throw new Error('Arquivo tar.gz truncado ou inválido.');
    }
    const data = Buffer.from(tar.subarray(offset, offset + size));
    if ((typeFlag === '0' || typeFlag === '\0') && fullRel && !fullRel.includes('..')) {
      files.push({ path: fullRel, data });
    }
    offset += Math.ceil(size / 512) * 512;
  }
  return files;
}

function collectDirFiles(baseDir, relDir, out = [], maxFileBytes = 25 * 1024 * 1024) {
  const target = path.join(baseDir, relDir);
  if (!fs.existsSync(target)) return out;
  let items = [];
  try { items = fs.readdirSync(target, { withFileTypes: true }); } catch { return out; }
  for (const it of items) {
    const childRel = `${relDir}/${it.name}`.replace(/\\/g, '/');
    const childAbs = path.join(target, it.name);
    if (it.isDirectory()) {
      collectDirFiles(baseDir, childRel, out, maxFileBytes);
    } else if (it.isFile()) {
      if (it.name.endsWith('.owner.json') || it.name === 'wa-owner.json') continue;
      try {
        const st = fs.statSync(childAbs);
        if (st.size <= maxFileBytes) {
          out.push({
            path: childRel,
            data: fs.readFileSync(childAbs),
            mtimeSec: Math.floor(st.mtimeMs / 1000),
          });
        }
      } catch {}
    }
  }
  return out;
}

export function createFullVaultBackup({ dataDir, backupDir, store, label = 'auto', keep = 14 }) {
  fs.mkdirSync(backupDir, { recursive: true });
  const safeLabel = String(label || 'auto').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 16) || 'auto';
  const now = new Date();
  const pad2 = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}-${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}`;
  const filename = `dispatch-full-${stamp}-${safeLabel}.tar.gz`;
  const tmpDb = path.join(backupDir, `.tmp-vault-${Date.now()}-${Math.random().toString(16).slice(2, 8)}.sqlite`);
  const tmpTar = path.join(backupDir, `.tmp-${filename}`);
  const finalPath = path.join(backupDir, filename);

  let includedSessions = 0;
  let includedVoices = 0;
  try {
    store.createConsistentBackup(tmpDb);
    const dbBuf = fs.readFileSync(tmpDb);
    const entries = [{ path: 'dispatch.sqlite', data: dbBuf }];

    const waFiles = [
      ...collectDirFiles(dataDir, 'wa-auth'),
      ...collectDirFiles(dataDir, 'wa-channels'),
    ];
    includedSessions = waFiles.filter((f) => f.path.endsWith('/creds.json')).length;
    entries.push(...waFiles);

    const voiceFiles = collectDirFiles(dataDir, 'voices');
    includedVoices = voiceFiles.length;
    entries.push(...voiceFiles);

    const mediaFiles = [
      ...collectDirFiles(dataDir, 'media'),
      ...collectDirFiles(dataDir, 'chat-media'),
    ];
    entries.push(...mediaFiles);

    for (const cfgFile of ['.voice.key', 'config.json', 'templates.json', 'ai-config.json', 'tracking-config.json']) {
      const p = path.join(dataDir, cfgFile);
      if (fs.existsSync(p)) {
        try { entries.push({ path: cfgFile, data: fs.readFileSync(p) }); } catch {}
      }
    }

    const manifest = {
      version: '4.6.0',
      createdAt: now.toISOString(),
      label: safeLabel,
      dbBytes: dbBuf.length,
      totalFiles: entries.length,
      includedSessions,
      includedVoices,
      includedMedia: mediaFiles.length,
      hasVoiceKey: entries.some((e) => e.path === '.voice.key'),
    };
    entries.unshift({ path: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') });

    const gz = packTarGz(entries);
    fs.writeFileSync(tmpTar, gz);
    fs.renameSync(tmpTar, finalPath);
  } finally {
    try { fs.rmSync(tmpDb, { force: true }); } catch {}
    try { fs.rmSync(tmpTar, { force: true }); } catch {}
  }

  const maxKeep = Math.max(2, Math.min(90, Number(keep) || 14));
  const all = listVaultBackups(backupDir, store.dbPath).backups;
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
    kind: 'full_vault',
    sizeBytes: st.size,
    createdAt: st.mtime.toISOString(),
    label: safeLabel,
    includedSessions,
    includedVoices,
    pruned,
  };
}

export function listVaultBackups(backupDir, dbPath = '') {
  let dbSizeBytes = 0;
  if (dbPath) {
    try { dbSizeBytes = fs.statSync(dbPath).size; } catch {}
  }
  if (!fs.existsSync(backupDir)) return { dbSizeBytes, backups: [] };
  const rxFull = /^dispatch-full-\d{8}-\d{6}-([a-z0-9-]+)\.tar\.gz$/;
  const rxLegacy = /^dispatch-\d{8}-\d{6}-([a-z0-9-]+)\.db\.gz$/;
  const entries = fs.readdirSync(backupDir)
    .filter((f) => rxFull.test(f) || rxLegacy.test(f))
    .map((filename) => {
      try {
        const st = fs.statSync(path.join(backupDir, filename));
        const mFull = filename.match(rxFull);
        const mLeg = filename.match(rxLegacy);
        return {
          filename,
          kind: mFull ? 'full_vault' : 'db_only',
          sizeBytes: st.size,
          createdAt: st.mtime.toISOString(),
          label: (mFull ? mFull[1] : mLeg?.[1]) || 'auto',
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return { dbSizeBytes, backups: entries };
}

function assertValidSqliteBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 1024) {
    throw new Error('Banco SQLite do backup está vazio ou corrompido.');
  }
  const head = buf.subarray(0, 16).toString('ascii');
  if (head !== SQLITE_MAGIC) {
    throw new Error('Cabeçalho SQLite inválido no arquivo enviado.');
  }
}

export function stageAndRestoreVault({ archiveBuffer, filename = '', dataDir, dbPath, shutdownBeforeWrite }) {
  if (!Buffer.isBuffer(archiveBuffer) || archiveBuffer.length < 128) {
    throw new Error('Arquivo de backup vazio ou inválido.');
  }
  const lower = String(filename || '').toLowerCase();
  let dbBuf = null;
  let extraFiles = [];

  if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) {
    const unpacked = unpackTarGz(archiveBuffer);
    const dbEntry = unpacked.find((f) => f.path === 'dispatch.sqlite' || f.path.endsWith('.sqlite') || f.path.endsWith('.db'));
    if (!dbEntry) throw new Error('O pacote .tar.gz não contém dispatch.sqlite.');
    assertValidSqliteBuffer(dbEntry.data);
    dbBuf = dbEntry.data;
    extraFiles = unpacked.filter((f) => f !== dbEntry && f.path !== 'manifest.json');
  } else if (lower.endsWith('.db.gz') || (archiveBuffer[0] === 0x1f && archiveBuffer[1] === 0x8b)) {
    // Could be tar.gz without extension or db.gz
    const gunzipped = zlib.gunzipSync(archiveBuffer);
    if (gunzipped.subarray(0, 16).toString('ascii') === SQLITE_MAGIC) {
      dbBuf = gunzipped;
    } else {
      const unpacked = unpackTarGz(archiveBuffer);
      const dbEntry = unpacked.find((f) => f.path === 'dispatch.sqlite' || f.path.endsWith('.sqlite') || f.path.endsWith('.db'));
      if (!dbEntry) throw new Error('Backup compactado não contém um banco SQLite válido.');
      assertValidSqliteBuffer(dbEntry.data);
      dbBuf = dbEntry.data;
      extraFiles = unpacked.filter((f) => f !== dbEntry && f.path !== 'manifest.json');
    }
  } else {
    assertValidSqliteBuffer(archiveBuffer);
    dbBuf = archiveBuffer;
  }

  // Write staged DB first before closing live handle
  const stagedDb = `${dbPath}.restore-staged`;
  fs.writeFileSync(stagedDb, dbBuf);

  if (typeof shutdownBeforeWrite === 'function') {
    shutdownBeforeWrite();
  }

  for (const walExt of ['-wal', '-shm']) {
    try { fs.rmSync(`${dbPath}${walExt}`, { force: true }); } catch {}
  }
  fs.renameSync(stagedDb, dbPath);

  const allowedRoots = new Set(['wa-auth', 'wa-channels', 'voices', 'media', 'chat-media', '.voice.key', 'config.json', 'templates.json', 'ai-config.json', 'tracking-config.json']);
  // Clean stale session/voice directories before extracting when archive includes replacements
  const dirsInArchive = new Set(extraFiles.map((f) => f.path.replace(/\\/g, '/').replace(/^\/+/, '').split('/')[0]));
  for (const cleanDir of ['wa-auth', 'wa-channels', 'voices']) {
    if (dirsInArchive.has(cleanDir)) {
      try { fs.rmSync(path.join(dataDir, cleanDir), { recursive: true, force: true }); } catch {}
    }
  }
  let restoredFiles = 1;
  for (const f of extraFiles) {
    const cleanRel = f.path.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanRel || cleanRel.includes('..')) continue;
    const top = cleanRel.split('/')[0];
    if (!allowedRoots.has(top)) continue;
    const dest = path.join(dataDir, cleanRel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, f.data);
    restoredFiles += 1;
  }

  return {
    ok: true,
    dbBytes: dbBuf.length,
    restoredFiles,
    restoredSessions: extraFiles.filter((f) => f.path.endsWith('/creds.json')).length,
  };
}
