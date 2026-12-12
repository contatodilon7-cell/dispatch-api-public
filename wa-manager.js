// language: Node 22+ ESM | Multi-WhatsApp channel manager per workspace (with chip rotation)
import fs from 'fs';
import path from 'path';
import { createWhatsAppChannel } from './whatsapp.js';
import { ADMIN_CHANNEL_ID } from './db.js';

export function createWhatsAppManager({ dataDir, store }) {
  const instances = new Map(); // channelId -> wa instance
  const rotateCursor = new Map(); // workspaceId -> int index

  function resolveChannelPaths(ch) {
    const authDir = path.join(dataDir, ch.authRelDir);
    const ownerFile =
      ch.id === ADMIN_CHANNEL_ID
        ? path.join(dataDir, 'wa-owner.json')
        : path.join(dataDir, 'wa-channels', `${ch.id}.owner.json`);
    return { authDir, ownerFile };
  }

  function hasSavedCreds(ch) {
    const { authDir } = resolveChannelPaths(ch);
    return fs.existsSync(path.join(authDir, 'creds.json'));
  }

  function getOrCreateInstance(ch) {
    if (!ch) return null;
    let inst = instances.get(ch.id);
    if (!inst) {
      const { authDir, ownerFile } = resolveChannelPaths(ch);
      fs.mkdirSync(path.dirname(ownerFile), { recursive: true });
      inst = createWhatsAppChannel({ authDir, ownerFile });
      instances.set(ch.id, inst);
    }
    return inst;
  }

  async function bootPairedChannels() {
    const all = store.listAllChannels();
    for (const ch of all) {
      if (ch.id === ADMIN_CHANNEL_ID || hasSavedCreds(ch)) {
        const inst = getOrCreateInstance(ch);
        inst.start().catch(() => {});
      }
    }
  }

  async function ensureChannelStarted(workspaceId, channelId) {
    const ch = channelId
      ? store.getChannelById(workspaceId, channelId)
      : store.getDefaultChannel(workspaceId);
    if (!ch) return null;
    const inst = getOrCreateInstance(ch);
    await inst.ensureStarted();
    return { ch, inst };
  }

  function getChannelStatus(ch) {
    const inst = instances.get(ch.id);
    if (!inst) {
      const paired = hasSavedCreds(ch);
      return {
        id: ch.id,
        label: ch.label,
        isDefault: ch.isDefault,
        createdAt: ch.createdAt,
        status: paired ? 'starting' : 'idle',
        ready: false,
        hasQr: false,
        qrDataUrl: null,
        me: null,
        lastError: '',
      };
    }
    return {
      id: ch.id,
      label: ch.label,
      isDefault: ch.isDefault,
      createdAt: ch.createdAt,
      ...inst.getStatus(),
    };
  }

  function listWorkspaceChannelsStatus(workspaceId) {
    return store.listChannels(workspaceId).map((ch) => getChannelStatus(ch));
  }

  function pickChannelForSend(workspaceId, requestedChannelId = '') {
    const chs = store.listChannels(workspaceId);
    if (!chs.length) return null;

    if (requestedChannelId === 'rotate') {
      const readyChs = chs.filter((c) => instances.get(c.id)?.getStatus()?.ready);
      const pool = readyChs.length ? readyChs : chs;
      const cur = rotateCursor.get(workspaceId) || 0;
      const picked = pool[cur % pool.length];
      rotateCursor.set(workspaceId, (cur + 1) % pool.length);
      return { ch: picked, inst: getOrCreateInstance(picked) };
    }

    if (requestedChannelId) {
      const found = chs.find((c) => c.id === requestedChannelId);
      if (found) return { ch: found, inst: getOrCreateInstance(found) };
    }

    // Default: prefer default channel if ready, else any ready channel, else default channel
    const def = chs.find((c) => c.isDefault) || chs[0];
    if (instances.get(def.id)?.getStatus()?.ready) {
      return { ch: def, inst: getOrCreateInstance(def) };
    }
    const anyReady = chs.find((c) => instances.get(c.id)?.getStatus()?.ready);
    if (anyReady) return { ch: anyReady, inst: getOrCreateInstance(anyReady) };
    return { ch: def, inst: getOrCreateInstance(def) };
  }

  async function sendText(workspaceId, phoneDigits, text, requestedChannelId = '') {
    const picked = pickChannelForSend(workspaceId, requestedChannelId);
    if (!picked) {
      return { ok: false, status: 503, response: 'Nenhum canal WhatsApp configurado nesta conta.', provider: 'whatsapp', channelId: '' };
    }
    const result = await picked.inst.sendText(phoneDigits, text);
    return { ...result, channelId: picked.ch.id, channelLabel: picked.ch.label };
  }

  async function logoutChannel(workspaceId, channelId) {
    const ch = channelId
      ? store.getChannelById(workspaceId, channelId)
      : store.getDefaultChannel(workspaceId);
    if (!ch) throw new Error('Canal não encontrado.');
    const inst = getOrCreateInstance(ch);
    await inst.logout();
    return getChannelStatus(ch);
  }

  function destroyChannelFiles(ch) {
    const inst = instances.get(ch.id);
    if (inst) {
      try { inst.shutdown(); } catch {}
      instances.delete(ch.id);
    }
    if (ch.id === ADMIN_CHANNEL_ID) return;
    const { authDir, ownerFile } = resolveChannelPaths(ch);
    try { fs.rmSync(authDir, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(ownerFile, { force: true }); } catch {}
  }

  function shutdownAll() {
    for (const inst of instances.values()) {
      try { inst.shutdown(); } catch {}
    }
    instances.clear();
  }

  return {
    bootPairedChannels,
    ensureChannelStarted,
    getChannelStatus,
    listWorkspaceChannelsStatus,
    pickChannelForSend,
    sendText,
    logoutChannel,
    destroyChannelFiles,
    shutdownAll,
  };
}
