// Commercial Multi-Workspace Controller: Auth/Login, Account Modal, Multi-WhatsApp Chips, Bases & Blacklist, Universal Webhook, Admin Accounts
(() => {
  const $ = (id) => document.getElementById(id);
  const core = () => window.DispatchCore;

  let authState = { authenticated: false, user: null, workspace: null, aiQuota: null };
  let channelsCache = [];
  let maxChannelsCache = 1;
  let whConfigCache = null;
  let whPendingCsv = '';
  let activePlatformGuide = 'kiwify';
  let loginWithKeyMode = false;

  const PLATFORM_GUIDES = {
    kiwify: 'Na <strong>Kiwify</strong>: Apps → Webhooks → Criar Webhook → cole a URL acima e marque <code>pix_created</code>, <code>billet_created</code>, <code>cart_abandoned</code>, <code>order_approved</code> e <code>order_rejected</code>.',
    hotmart: 'Na <strong>Hotmart</strong>: Ferramentas → Webhook (API e Notificações) → cole a URL acima e selecione Abandono de carrinho, Boleto/Pix gerado, Compra aprovada e Expirada.',
    kirvano: 'Na <strong>Kirvano</strong>: Integrações → Webhooks → Nova URL → cole acima e ative <code>ABANDONED_CART</code>, <code>PIX_GENERATED</code>, <code>SALE_APPROVED</code> e <code>SALE_EXPIRED</code>.',
    shopify: 'Na <strong>Shopify</strong>: Configurações → Notificações → Webhooks → adicione <code>checkouts/create</code> e <code>orders/paid</code> apontando para a URL acima.',
    yampi: 'Na <strong>Yampi</strong>: Configurações → Webhooks → adicione a URL acima para <code>cart.reminder</code>, <code>order.created</code>, <code>order.paid</code> e <code>transaction.payment.refused</code>.',
    noctra: 'No <strong>Noctra / Tracking</strong>: envie POST JSON com <code>phone</code>, <code>name</code>, <code>ocasiao</code> (<code>simulou</code>, <code>pendente</code>, <code>expirou</code>, <code>pos_venda</code>), <code>valor_simulado</code> e <code>valor_pedido</code>.',
    generic: '<strong>n8n / Make / API própria</strong>: POST JSON para a URL acima com <code>{"phone":"5511999991111","name":"João","ocasiao":"pendente","valor":"R$ 197","link":"https://..."}</code> (qualquer campo extra vira variável).',
  };

  async function apiFetch(url, opts = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && authState.authenticated) {
      handleLoggedOut();
    }
    return { res, data };
  }

  function toast(msg, kind = '') { core()?.showToast(msg, kind); }
  function esc(s) { return core()?.escapeHtml(s) ?? String(s || ''); }
  function fmtT(iso) { return core()?.fmtTime(iso) ?? (iso || ''); }
  function setSt(el, msg, kind = '') { if (el) core()?.setStatus(el, msg, kind); }

  // ===== AUTH & LOGIN =====
  function handleLoggedOut() {
    authState = { authenticated: false, user: null, workspace: null, aiQuota: null };
    core()?.setAuthed(false);
    document.body.classList.remove('auth-loading');
    document.body.classList.add('auth-locked');
    if ($('btnAccountMenu')) $('btnAccountMenu').style.display = 'none';
    if ($('tab-contas')) $('tab-contas').classList.add('is-hidden');
    if ($('view-contas')) $('view-contas').classList.add('is-admin-hidden');
    $('accountModal')?.classList.remove('open');
  }

  async function handleLoggedIn(meData) {
    authState = {
      authenticated: true,
      user: meData.user,
      workspace: meData.workspace,
      aiQuota: meData.aiQuota || null,
    };
    const isAdmin = meData.user?.role === 'admin';
    core()?.setAuthed(true);
    core()?.setWorkspaceApiKey(meData.workspace?.apiKey || '');

    document.body.classList.remove('auth-loading', 'auth-locked');
    if ($('btnAccountMenu')) {
      $('btnAccountMenu').style.display = '';
      $('userChipName').textContent = meData.workspace?.name || meData.user?.name || 'Conta';
      $('userRoleTag').textContent = isAdmin ? 'ADMIN' : 'CONTA';
      $('userRoleTag').className = 'user-role-tag' + (isAdmin ? '' : ' is-client');
    }

    if ($('tab-contas')) $('tab-contas').classList.toggle('is-hidden', !isAdmin);
    if ($('view-contas')) $('view-contas').classList.toggle('is-admin-hidden', !isAdmin);

    fillAccountModal();
    await core()?.loadServerThemeIfNeeded();
    await core()?.refreshAll();
    await Promise.all([
      loadBases(),
      loadBlacklist(),
      loadWebhookConfig(),
      loadWebhookEvents(),
      isAdmin ? loadAdminWorkspaces() : Promise.resolve(),
      isAdmin ? loadMasterAiConfig() : Promise.resolve(),
    ]);
  }

  window.__onAuthExpired = () => {
    handleLoggedOut();
    toast('Sessão expirada. Faça login novamente.', 'err');
  };

  async function bootAuth() {
    try {
      const { res, data } = await apiFetch('/v1/auth/me');
      if (res.ok && data.authenticated) {
        await handleLoggedIn(data);
        return;
      }
    } catch {}
    handleLoggedOut();
  }

  $('btnToggleLoginMode')?.addEventListener('click', () => {
    loginWithKeyMode = !loginWithKeyMode;
    $('loginEmailFields').style.display = loginWithKeyMode ? 'none' : '';
    $('loginKeyFields').style.display = loginWithKeyMode ? '' : 'none';
    $('btnToggleLoginMode').textContent = loginWithKeyMode ? 'Usar E-mail e Senha' : 'Usar API Key';
    $('loginModeHint').textContent = loginWithKeyMode ? 'Acesso rápido via chave da conta' : 'Sessão protegida por conta';
    setSt($('loginStatus'), '', '');
    if (loginWithKeyMode) $('loginApiKey')?.focus();
    else $('loginEmail')?.focus();
  });

  $('loginForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (loginWithKeyMode) {
      $('btnLoginKeySubmit')?.click();
      return;
    }
    const email = ($('loginEmail')?.value || '').trim();
    const password = $('loginPassword')?.value || '';
    const btn = $('btnLoginSubmit');
    btn.disabled = true;
    btn.textContent = 'Entrando...';
    setSt($('loginStatus'), '', '');
    try {
      const { res, data } = await apiFetch('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok || !data.ok) {
        setSt($('loginStatus'), data.error || 'Falha no login.', 'err');
        return;
      }
      $('loginPassword').value = '';
      const me = await apiFetch('/v1/auth/me');
      if (me.data?.authenticated) await handleLoggedIn(me.data);
      toast('Bem-vindo ao painel.', 'ok');
    } catch {
      setSt($('loginStatus'), 'Sem conexão com o servidor.', 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Entrar no painel';
    }
  });

  $('btnLoginKeySubmit')?.addEventListener('click', async () => {
    const apiKey = ($('loginApiKey')?.value || '').trim();
    if (!apiKey) {
      setSt($('loginStatus'), 'Cole sua API Key.', 'err');
      return;
    }
    const btn = $('btnLoginKeySubmit');
    btn.disabled = true;
    setSt($('loginStatus'), 'Validando chave...', 'warn');
    try {
      const { res, data } = await apiFetch('/v1/auth/login-key', {
        method: 'POST',
        body: JSON.stringify({ apiKey }),
      });
      if (!res.ok || !data.ok) {
        setSt($('loginStatus'), data.error || 'Chave recusada.', 'err');
        return;
      }
      $('loginApiKey').value = '';
      const me = await apiFetch('/v1/auth/me');
      if (me.data?.authenticated) await handleLoggedIn(me.data);
      toast('Acesso liberado.', 'ok');
    } catch {
      setSt($('loginStatus'), 'Erro de rede.', 'err');
    } finally {
      btn.disabled = false;
    }
  });

  // ===== ACCOUNT MODAL =====
  function fillAccountModal() {
    const ws = authState.workspace || {};
    const u = authState.user || {};
    const q = authState.aiQuota || {};
    if ($('accWsName')) $('accWsName').textContent = ws.name || '—';
    if ($('accEmail')) $('accEmail').textContent = u.email || '—';
    if ($('accChannels')) $('accChannels').textContent = `${channelsCache.length || 1} / ${ws.maxChannels || 1} chip(s)`;
    if ($('accAiPlan')) {
      if (ws.aiMode === 'included') {
        $('accAiPlan').textContent = q.unlimited ? 'IA Inclusa (ilimitada)' : `IA Inclusa (${q.used || 0}/${q.quota || 0})`;
      } else if (ws.aiMode === 'byok') {
        $('accAiPlan').textContent = 'API Própria (BYOK)';
      } else {
        $('accAiPlan').textContent = 'Desativada';
      }
    }
  }

  function openAccountModal() {
    fillAccountModal();
    setSt($('changePassStatus'), '', '');
    $('accountModal')?.classList.add('open');
  }
  function closeAccountModal() { $('accountModal')?.classList.remove('open'); }

  $('btnAccountMenu')?.addEventListener('click', openAccountModal);
  $('btnCloseAccountModal')?.addEventListener('click', closeAccountModal);
  $('btnModalClose2')?.addEventListener('click', closeAccountModal);
  $('accountModal')?.addEventListener('click', (e) => {
    if (e.target === $('accountModal')) closeAccountModal();
  });

  $('changePassForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPassword = $('curPass').value;
    const newPassword = $('newPass').value;
    setSt($('changePassStatus'), 'Salvando...', '');
    const { res, data } = await apiFetch('/v1/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (res.ok && data.ok) {
      $('curPass').value = '';
      $('newPass').value = '';
      setSt($('changePassStatus'), 'Senha alterada!', 'ok');
      toast('Senha atualizada com sucesso.', 'ok');
    } else {
      setSt($('changePassStatus'), data.error || 'Erro ao alterar senha.', 'err');
    }
  });

  $('btnSignOut')?.addEventListener('click', async () => {
    await apiFetch('/v1/auth/logout', { method: 'POST' }).catch(() => {});
    handleLoggedOut();
    toast('Você saiu da conta.');
  });

  $('btnCopyWsKey')?.addEventListener('click', async () => {
    const val = $('token')?.value || '';
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      toast('API Key copiada.', 'ok');
    } catch {
      toast('Selecione o campo e copie manualmente.');
    }
  });

  $('btnRotateWsKey')?.addEventListener('click', async () => {
    if (!confirm('Gerar nova API Key? Integrações externas antigas com a chave anterior vão parar de autenticar.')) return;
    const { res, data } = await apiFetch('/v1/workspace/rotate-api-key', { method: 'POST' });
    if (res.ok && data.ok) {
      core()?.setWorkspaceApiKey(data.apiKey);
      toast('Nova API Key gerada.', 'ok');
    } else {
      toast(data.error || 'Erro ao girar chave.', 'err');
    }
  });

  // ===== MULTI-WHATSAPP CHANNELS =====
  function renderChannelSelectors() {
    const list = channelsCache;
    const showMulti = list.length > 1;
    const directRow = $('directChannelRow');
    const campRow = $('campChannelRow');
    if (directRow) directRow.style.display = showMulti ? '' : 'none';
    if (campRow) campRow.style.display = showMulti ? '' : 'none';

    const opts = list.map((c) => {
      const stateTxt = c.ready ? 'online' : c.hasQr ? 'QR' : c.status;
      return `<option value="${esc(c.id)}">${esc(c.label)} (${esc(stateTxt)})</option>`;
    }).join('');

    if ($('directChannelSelect')) {
      const prev = $('directChannelSelect').value;
      $('directChannelSelect').innerHTML = `<option value="">Padrão (automático)</option>` + opts;
      if (prev) $('directChannelSelect').value = prev;
    }
    if ($('campChannelSelect')) {
      const prev = $('campChannelSelect').value;
      $('campChannelSelect').innerHTML =
        `<option value="rotate">Rodízio automático entre chips online</option>` +
        `<option value="">Padrão (1 chip)</option>` + opts;
      if (prev) $('campChannelSelect').value = prev;
    }
  }

  function renderWaChipsBar() {
    const bar = $('waChipsBar');
    if (!bar) return;
    const activeId = core()?.getSelectedChannelId() || channelsCache[0]?.id || '';
    const readyN = channelsCache.filter((c) => c.ready).length;
    if ($('waChipsQuotaLabel')) {
      $('waChipsQuotaLabel').textContent = `Chips WhatsApp (${readyN} online · ${channelsCache.length}/${maxChannelsCache})`;
    }
    const canAdd = channelsCache.length < maxChannelsCache;
    if ($('btnAddChip')) $('btnAddChip').style.display = canAdd ? '' : 'none';
    if ($('newChipLabel')) $('newChipLabel').style.display = canAdd ? '' : 'none';

    bar.innerHTML = channelsCache.map((c) => {
      const dotCls = c.ready ? 'ready' : c.hasQr || c.status === 'qr' ? 'qr' : c.status === 'error' ? 'err' : '';
      const num = c.me?.id ? String(c.me.id).split(':')[0].split('@')[0] : '';
      return `<button class="wa-chip-btn" type="button" role="tab" data-wa-chip="${esc(c.id)}" aria-selected="${String(c.id === activeId)}">
        <span class="wa-chip-dot ${dotCls}"></span>
        <span>${esc(c.label)}${c.isDefault ? ' ★' : ''}${num ? ' · ' + esc(num.slice(-4)) : ''}</span>
      </button>`;
    }).join('');

    const activeCh = channelsCache.find((c) => c.id === activeId);
    if ($('btnSetDefaultChip')) {
      $('btnSetDefaultChip').style.display = activeCh && !activeCh.isDefault && channelsCache.length > 1 ? '' : 'none';
    }
    if ($('btnDeleteChip')) {
      $('btnDeleteChip').style.display = activeCh && channelsCache.length > 1 && activeCh.id !== 'ch_admin_main' ? '' : 'none';
    }
    renderChannelSelectors();
  }

  window.__onWaStatusPayload = (data) => {
    if (Array.isArray(data.channels)) {
      channelsCache = data.channels;
      if (data.maxChannels) maxChannelsCache = data.maxChannels;
      renderWaChipsBar();
    }
  };

  $('waChipsBar')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-wa-chip]');
    if (!btn) return;
    core()?.setSelectedChannelId(btn.dataset.waChip);
    renderWaChipsBar();
    await core()?.refreshWa();
  });

  $('btnAddChip')?.addEventListener('click', async () => {
    const label = ($('newChipLabel')?.value || '').trim() || `Chip ${channelsCache.length + 1}`;
    const btn = $('btnAddChip');
    btn.disabled = true;
    try {
      const { res, data } = await apiFetch('/v1/whatsapp/channels', {
        method: 'POST',
        body: JSON.stringify({ label }),
      });
      if (res.ok && data.ok) {
        if ($('newChipLabel')) $('newChipLabel').value = '';
        channelsCache = data.channels || channelsCache;
        if (data.channel?.id) core()?.setSelectedChannelId(data.channel.id);
        renderWaChipsBar();
        toast(`Chip "${label}" criado. Aguarde o QR Code.`, 'ok');
        await core()?.refreshWa();
      } else {
        toast(data.error || 'Não foi possível criar chip.', 'err');
      }
    } finally {
      btn.disabled = false;
    }
  });

  $('btnSetDefaultChip')?.addEventListener('click', async () => {
    const id = core()?.getSelectedChannelId();
    if (!id) return;
    const { res, data } = await apiFetch(`/v1/whatsapp/channels/${encodeURIComponent(id)}/default`, { method: 'POST' });
    if (res.ok && data.ok) {
      channelsCache = data.channels || channelsCache;
      renderWaChipsBar();
      toast('Chip definido como padrão.', 'ok');
    }
  });

  $('btnDeleteChip')?.addEventListener('click', async () => {
    const id = core()?.getSelectedChannelId();
    if (!id) return;
    if (!confirm('Remover este chip secundário e desconectar sua sessão?')) return;
    const { res, data } = await apiFetch(`/v1/whatsapp/channels/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok && data.ok) {
      channelsCache = data.channels || [];
      core()?.setSelectedChannelId(channelsCache[0]?.id || '');
      renderWaChipsBar();
      toast('Chip removido.', 'ok');
      await core()?.refreshWa();
    } else {
      toast(data.error || 'Erro ao remover chip.', 'err');
    }
  });

  // ===== BASES & BLACKLIST =====
  document.querySelectorAll('[data-bases-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.basesSub;
      document.querySelectorAll('[data-bases-sub]').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
      if ($('basesListsPane')) $('basesListsPane').style.display = target === 'lists' ? '' : 'none';
      if ($('basesBlacklistPane')) $('basesBlacklistPane').style.display = target === 'blacklist' ? '' : 'none';
    });
  });

  $('btnPickBaseQuick')?.addEventListener('click', () => {
    core()?.switchTab('bases');
  });

  $('baseCsvUpload')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      $('baseCsvInput').value = String(reader.result || '').replace(/^\uFEFF/, '').trim();
      if (!$('baseName').value.trim()) {
        $('baseName').value = file.name.replace(/\.(csv|txt)$/i, '');
      }
      toast(`Arquivo ${file.name} carregado. Clique em "Salvar base no DB".`, 'ok');
    };
    reader.readAsText(file, 'UTF-8');
    e.target.value = '';
  });

  async function loadBases() {
    const { res, data } = await apiFetch('/v1/bases');
    if (!res.ok || !data.ok) return;
    const lists = data.lists || [];
    if ($('tabBasesCount')) $('tabBasesCount').textContent = String(lists.length);
    const totalContacts = lists.reduce((s, l) => s + Number(l.contactCount || 0), 0);
    if ($('basesSummaryMeta')) $('basesSummaryMeta').textContent = `${lists.length} base(s) · ${totalContacts} contatos`;

    const box = $('basesListContainer');
    if (!box) return;
    if (!lists.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhuma base salva ainda. Cadastre acima para reutilizar em 1 clique.</div>';
      return;
    }
    box.innerHTML = lists.map((l) => `
      <div class="item-row">
        <div class="item-row-main">
          <div class="item-row-title">
            <span>${esc(l.name)}</span>
            <span class="mini-tag ok">${l.contactCount} contato(s)</span>
            ${l.defaultOccasion ? `<span class="mini-tag">${esc(l.defaultOccasion)}</span>` : ''}
          </div>
          <div class="item-row-meta">
            ${l.tags?.length ? 'Tags: ' + l.tags.map((t) => `#${esc(t)}`).join(' ') : 'Sem tags'} · Atualizado ${esc(fmtT(l.updatedAt))}
          </div>
        </div>
        <div class="item-row-actions">
          <button class="btn btn-primary btn-sm" type="button" data-load-base="${esc(l.id)}" data-load-base-name="${esc(l.name)}">Carregar na Fila</button>
          <button class="btn btn-danger btn-sm" type="button" data-del-base="${esc(l.id)}">Excluir</button>
        </div>
      </div>
    `).join('');
  }

  $('btnSaveBase')?.addEventListener('click', async () => {
    const name = ($('baseName')?.value || '').trim();
    const tags = ($('baseTags')?.value || '').trim();
    const defaultOccasion = ($('baseDefaultOcc')?.value || '').trim();
    const csvText = ($('baseCsvInput')?.value || '').trim();
    if (!name || !csvText) {
      setSt($('baseSaveStatus'), 'Informe o nome da base e ao menos 1 contato.', 'err');
      return;
    }
    const btn = $('btnSaveBase');
    btn.disabled = true;
    setSt($('baseSaveStatus'), 'Salvando base...', 'warn');
    try {
      const { res, data } = await apiFetch('/v1/bases', {
        method: 'POST',
        body: JSON.stringify({ name, tags, defaultOccasion, csvText }),
      });
      if (res.ok && data.ok) {
        $('baseName').value = '';
        $('baseTags').value = '';
        $('baseDefaultOcc').value = '';
        $('baseCsvInput').value = '';
        setSt($('baseSaveStatus'), `Base salva com ${data.list?.imported || 0} contato(s).`, 'ok');
        toast('Base salva no banco.', 'ok');
        await loadBases();
      } else {
        setSt($('baseSaveStatus'), data.error || 'Erro ao salvar base.', 'err');
      }
    } finally {
      btn.disabled = false;
    }
  });

  $('basesListContainer')?.addEventListener('click', async (e) => {
    const loadBtn = e.target.closest('[data-load-base]');
    if (loadBtn) {
      const id = loadBtn.dataset.loadBase;
      const name = loadBtn.dataset.loadBaseName || 'Base';
      loadBtn.disabled = true;
      try {
        const { res, data } = await apiFetch(`/v1/bases/${encodeURIComponent(id)}/contacts`);
        if (res.ok && data.ok && data.csvText) {
          const blkNote = data.blacklistedCount ? ` · ${data.blacklistedCount} da blacklist ignorados` : '';
          core()?.loadCsvIntoQueue(data.csvText, `${name} (${data.total}${blkNote})`);
        } else {
          toast('Nenhum contato válido disponível nesta base (verifique a Blacklist).', 'err');
        }
      } finally {
        loadBtn.disabled = false;
      }
      return;
    }
    const delBtn = e.target.closest('[data-del-base]');
    if (delBtn) {
      if (!confirm('Excluir esta base salva?')) return;
      const { res } = await apiFetch(`/v1/bases/${encodeURIComponent(delBtn.dataset.delBase)}`, { method: 'DELETE' });
      if (res.ok) {
        toast('Base excluída.');
        await loadBases();
      }
    }
  });

  async function loadBlacklist() {
    const { res, data } = await apiFetch('/v1/blacklist');
    if (!res.ok || !data.ok) return;
    const items = data.items || [];
    if ($('blkCountPill')) $('blkCountPill').textContent = String(items.length);
    const box = $('blacklistContainer');
    if (!box) return;
    if (!items.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhum número bloqueado. Quem pedir para sair entra aqui e nunca mais recebe fila ou webhook.</div>';
      return;
    }
    box.innerHTML = items.map((it) => `
      <div class="item-row is-danger">
        <div class="item-row-main">
          <div class="item-row-title">
            <span class="mono">+${esc(it.phone)}</span>
            <span class="mini-tag err">BLOQUEADO</span>
          </div>
          <div class="item-row-meta">${esc(it.reason)} · ${esc(fmtT(it.createdAt))}</div>
        </div>
        <div class="item-row-actions">
          <button class="btn btn-secondary btn-sm" type="button" data-del-blk="${esc(it.id)}">Desbloquear</button>
        </div>
      </div>
    `).join('');
  }

  $('btnAddBlacklist')?.addEventListener('click', async () => {
    const phones = ($('blkPhonesInput')?.value || '').trim();
    const reason = ($('blkReasonInput')?.value || '').trim() || 'opt_out';
    if (!phones) { setSt($('blkStatus'), 'Informe ao menos 1 número.', 'err'); return; }
    const { res, data } = await apiFetch('/v1/blacklist', {
      method: 'POST',
      body: JSON.stringify({ phones, reason }),
    });
    if (res.ok && data.ok) {
      $('blkPhonesInput').value = '';
      setSt($('blkStatus'), `${data.added} número(s) bloqueado(s).`, 'ok');
      toast('Adicionado à Blacklist.', 'ok');
      await loadBlacklist();
    } else {
      setSt($('blkStatus'), data.error || 'Erro ao bloquear.', 'err');
    }
  });

  $('blacklistContainer')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-del-blk]');
    if (!btn) return;
    const { res } = await apiFetch(`/v1/blacklist/${encodeURIComponent(btn.dataset.delBlk)}`, { method: 'DELETE' });
    if (res.ok) {
      toast('Número liberado da Blacklist.', 'ok');
      await loadBlacklist();
    }
  });

  // ===== UNIVERSAL WEBHOOK & AUTO-RECOVERY =====
  function renderPlatformGuides() {
    const bar = $('whPlatformBar');
    const note = $('whPlatformGuide');
    if (!bar || !note) return;
    const platforms = [
      { id: 'kiwify', label: 'Kiwify' },
      { id: 'hotmart', label: 'Hotmart' },
      { id: 'kirvano', label: 'Kirvano' },
      { id: 'shopify', label: 'Shopify' },
      { id: 'yampi', label: 'Yampi' },
      { id: 'noctra', label: 'Noctra' },
      { id: 'generic', label: 'n8n / API' },
    ];
    bar.innerHTML = platforms.map((p) =>
      `<button class="occ-chip" type="button" data-wh-plat="${p.id}" aria-selected="${String(p.id === activePlatformGuide)}">${p.label}</button>`
    ).join('');
    note.innerHTML = PLATFORM_GUIDES[activePlatformGuide] || PLATFORM_GUIDES.generic;
  }

  $('whPlatformBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-wh-plat]');
    if (!btn) return;
    activePlatformGuide = btn.dataset.whPlat;
    renderPlatformGuides();
  });

  async function loadWebhookConfig() {
    const { res, data } = await apiFetch('/v1/webhooks/config');
    if (!res.ok || !data.ok) return;
    whConfigCache = data;
    if ($('whUrlDisplay')) $('whUrlDisplay').textContent = data.webhookUrl || '';
    if ($('whAutoToggle')) $('whAutoToggle').checked = !!data.webhookAutoEnabled;
    if ($('whPosVendaToggle')) $('whPosVendaToggle').checked = !!data.webhookAutoPosVenda;
    if ($('whDelayMin')) $('whDelayMin').value = String(data.webhookDelayMin ?? 15);
    if ($('whWinStart')) $('whWinStart').value = data.webhookWindowStart || '08:00';
    if ($('whWinEnd')) $('whWinEnd').value = data.webhookWindowEnd || '21:00';
    if ($('whAiToggle')) $('whAiToggle').checked = !!data.webhookAiEnabled;
    if ($('whModeSummary')) {
      $('whModeSummary').textContent = data.webhookAutoEnabled
        ? `Automático (${data.webhookDelayMin}min · ${data.webhookWindowStart}–${data.webhookWindowEnd})`
        : 'Bandeja manual';
    }
    if ($('tabAutoDot')) $('tabAutoDot').classList.toggle('show', !!data.webhookAutoEnabled);
    renderPlatformGuides();
  }

  $('btnCopyWhUrl')?.addEventListener('click', async () => {
    const u = whConfigCache?.webhookUrl || $('whUrlDisplay')?.textContent || '';
    if (!u) return;
    try {
      await navigator.clipboard.writeText(u);
      toast('URL do Webhook copiada.', 'ok');
    } catch {
      toast('Copie manualmente da caixa.');
    }
  });

  $('btnRotateWhToken')?.addEventListener('click', async () => {
    if (!confirm('Gerar nova URL secreta de Webhook? Você precisará atualizar a URL nos checkouts conectados.')) return;
    const { res, data } = await apiFetch('/v1/webhooks/rotate-token', { method: 'POST' });
    if (res.ok && data.ok) {
      whConfigCache = data;
      $('whUrlDisplay').textContent = data.webhookUrl;
      toast('Nova URL de Webhook gerada.', 'ok');
    }
  });

  $('btnSaveWhCfg')?.addEventListener('click', async () => {
    setSt($('whCfgStatus'), 'Salvando regras...', 'warn');
    const { res, data } = await apiFetch('/v1/webhooks/config', {
      method: 'POST',
      body: JSON.stringify({
        webhookAutoEnabled: !!$('whAutoToggle')?.checked,
        webhookAutoPosVenda: !!$('whPosVendaToggle')?.checked,
        webhookDelayMin: Number($('whDelayMin')?.value || 15),
        webhookWindowStart: $('whWinStart')?.value || '08:00',
        webhookWindowEnd: $('whWinEnd')?.value || '21:00',
        webhookAiEnabled: !!$('whAiToggle')?.checked,
      }),
    });
    if (res.ok && data.ok) {
      whConfigCache = data;
      setSt($('whCfgStatus'), 'Regras salvas na VPS.', 'ok');
      toast('Automação atualizada.', 'ok');
      await loadWebhookConfig();
    } else {
      setSt($('whCfgStatus'), data.error || 'Erro ao salvar.', 'err');
    }
  });

  async function loadWebhookEvents() {
    const { res, data } = await apiFetch('/v1/webhooks/events');
    if (!res.ok || !data.ok) return;
    whPendingCsv = data.pendingCsv || '';
    const events = data.events || [];
    const box = $('whEventsList');
    if (!box) return;
    if (!events.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhum evento de webhook recebido ainda. Cole a URL acima no seu checkout ou clique em "Testar agora".</div>';
      return;
    }
    const statusMap = {
      inbox: { txt: 'NA BANDEJA', cls: 'warn' },
      scheduled: { txt: 'AGENDADO', cls: 'warn' },
      sent: { txt: 'ENVIADO', cls: 'ok' },
      canceled_paid: { txt: 'CANCELADO (PAGOU)', cls: 'ok' },
      canceled_manual: { txt: 'CANCELADO', cls: '' },
      skipped_blacklist: { txt: 'BLACKLIST', cls: 'err' },
      skipped_cooldown: { txt: 'COOLDOWN', cls: '' },
      failed: { txt: 'FALHA', cls: 'err' },
    };
    box.innerHTML = events.map((ev) => {
      const st = statusMap[ev.status] || { txt: ev.status, cls: '' };
      const canCancel = ev.status === 'inbox' || ev.status === 'scheduled';
      return `
        <div class="item-row${ev.status === 'failed' || ev.status === 'skipped_blacklist' ? ' is-danger' : ''}">
          <div class="item-row-main">
            <div class="item-row-title">
              <span>${esc(ev.name || 'Sem nome')}</span>
              <span class="mono" style="font-size:0.74rem;color:var(--ink-2)">+${esc(ev.phone)}</span>
              <span class="mini-tag">${esc(ev.source)}</span>
              <span class="mini-tag">${esc(ev.occasion)}</span>
              <span class="mini-tag ${st.cls}">${esc(st.txt)}</span>
            </div>
            <div class="item-row-meta">
              ${ev.amount ? esc(ev.amount) + ' · ' : ''}${ev.orderRef ? 'Ref ' + esc(ev.orderRef) + ' · ' : ''}Recebido ${esc(fmtT(ev.createdAt))}
              ${ev.scheduledFor && ev.status === 'scheduled' ? ' · Dispara ' + esc(fmtT(ev.scheduledFor)) : ''}
              ${ev.error ? ' · ' + esc(ev.error) : ''}
            </div>
          </div>
          ${canCancel ? `<div class="item-row-actions"><button class="btn btn-secondary btn-sm" type="button" data-cancel-wh="${esc(ev.id)}">Cancelar</button></div>` : ''}
        </div>
      `;
    }).join('');
  }

  $('btnSimWebhook')?.addEventListener('click', async () => {
    const preset = $('whSimPreset')?.value || 'kiwify_pix';
    const phone = ($('whSimPhone')?.value || '5511999991111').trim();
    const { res, data } = await apiFetch('/v1/webhooks/simulate', {
      method: 'POST',
      body: JSON.stringify({ preset, phone }),
    });
    if (res.ok && data.ok) {
      const canc = data.canceledPreviousRecoveries ? ` (${data.canceledPreviousRecoveries} recuperação pendente cancelada!)` : '';
      toast(`Evento simulado: ${data.event?.source} → ${data.event?.occasion}${canc}`, 'ok');
      await loadWebhookEvents();
    } else {
      toast(data.error || 'Erro ao simular evento.', 'err');
    }
  });

  $('btnWhToQueue')?.addEventListener('click', () => {
    if (!whPendingCsv) {
      toast('Não há leads pendentes na bandeja de webhooks.');
      return;
    }
    core()?.loadCsvIntoQueue(whPendingCsv, 'Webhook pendentes');
  });

  $('btnRefreshWh')?.addEventListener('click', loadWebhookEvents);
  $('btnClearWhEvents')?.addEventListener('click', async () => {
    if (!confirm('Limpar histórico de eventos recebidos por webhook?')) return;
    await apiFetch('/v1/webhooks/events', { method: 'DELETE' });
    await loadWebhookEvents();
    toast('Eventos limpos.');
  });

  $('whEventsList')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-cancel-wh]');
    if (!btn) return;
    const { res } = await apiFetch(`/v1/webhooks/events/${encodeURIComponent(btn.dataset.cancelWh)}/cancel`, { method: 'POST' });
    if (res.ok) {
      toast('Agendamento cancelado.');
      await loadWebhookEvents();
    }
  });

  // ===== ADMIN: MASTER AI & CLIENT ACCOUNTS =====
  $('masterAiProvider')?.addEventListener('change', (e) => {
    const prov = e.target.value;
    const defaults = {
      groq: 'llama-3.3-70b-versatile',
      gemini: 'gemini-2.5-flash',
      openai: 'gpt-4.1-mini',
      openrouter: 'openai/gpt-4o-mini',
      custom: 'llama3.1',
    };
    if ($('masterAiModel')) $('masterAiModel').value = defaults[prov] || '';
    if ($('masterAiBaseUrlWrap')) $('masterAiBaseUrlWrap').style.display = prov === 'custom' ? '' : 'none';
  });

  async function loadMasterAiConfig() {
    const { res, data } = await apiFetch('/v1/admin/master-ai');
    if (!res.ok || !data.ok) return;
    const pill = $('masterAiPill');
    if (pill) {
      pill.className = 'ai-pill ' + (data.configured ? 'ok' : 'warn');
      pill.textContent = data.configured ? `ativa · ${data.provider}` : 'não configurada';
    }
    if ($('masterAiProvider') && data.provider) $('masterAiProvider').value = data.provider;
    if ($('masterAiModel') && data.model) $('masterAiModel').value = data.model;
    if ($('masterAiBaseUrlWrap')) $('masterAiBaseUrlWrap').style.display = data.provider === 'custom' ? '' : 'none';
    if ($('masterAiBaseUrl') && data.baseUrl) $('masterAiBaseUrl').value = data.baseUrl;
    if ($('masterAiHint')) $('masterAiHint').textContent = data.keyHint ? `ativa: ${data.keyHint}` : 'salva na VPS';
    if ($('btnDelMasterAi')) $('btnDelMasterAi').style.display = data.source === 'platform' ? '' : 'none';
  }

  $('btnSaveMasterAi')?.addEventListener('click', async () => {
    setSt($('masterAiStatus'), 'Salvando IA Mestre...', 'warn');
    const { res, data } = await apiFetch('/v1/admin/master-ai', {
      method: 'POST',
      body: JSON.stringify({
        provider: $('masterAiProvider').value,
        model: $('masterAiModel').value.trim(),
        baseUrl: $('masterAiBaseUrl')?.value.trim() || '',
        apiKey: $('masterAiKey').value.trim(),
      }),
    });
    if (res.ok && data.ok) {
      $('masterAiKey').value = '';
      setSt($('masterAiStatus'), `IA Mestre ativa (${data.provider} · ${data.model}).`, 'ok');
      toast('IA Mestre da plataforma salva.', 'ok');
      await loadMasterAiConfig();
      await core()?.loadAiConfig();
    } else {
      setSt($('masterAiStatus'), data.error || 'Erro ao salvar.', 'err');
    }
  });

  $('btnTestMasterAi')?.addEventListener('click', async () => {
    setSt($('masterAiStatus'), 'Testando IA Mestre...', 'warn');
    const { res, data } = await apiFetch('/v1/admin/master-ai/test', {
      method: 'POST',
      body: JSON.stringify({
        provider: $('masterAiProvider').value,
        model: $('masterAiModel').value.trim(),
        baseUrl: $('masterAiBaseUrl')?.value.trim() || '',
        apiKey: $('masterAiKey').value.trim(),
      }),
    });
    if (res.ok && data.ok) {
      setSt($('masterAiStatus'), `OK (${data.latencyMs}ms): "${data.sample}"`, 'ok');
    } else {
      setSt($('masterAiStatus'), data.error || 'Falha no teste.', 'err');
    }
  });

  $('btnDelMasterAi')?.addEventListener('click', async () => {
    await apiFetch('/v1/admin/master-ai', { method: 'DELETE' });
    await loadMasterAiConfig();
    await core()?.loadAiConfig();
    setSt($('masterAiStatus'), 'IA Mestre removida.', '');
  });

  async function loadAdminWorkspaces() {
    const { res, data } = await apiFetch('/v1/admin/workspaces');
    if (!res.ok || !data.ok) return;
    const list = data.workspaces || [];
    const box = $('adminWorkspacesList');
    if (!box) return;
    if (!list.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhuma conta cadastrada.</div>';
      return;
    }
    box.innerHTML = list.map((w) => {
      const isAdminWs = w.id === 'ws_admin';
      const paused = w.status !== 'active';
      const aiTxt = w.aiMode === 'included'
        ? (w.aiMonthlyQuota === 0 ? 'IA inclusa ∞' : `IA ${w.aiUsedCount}/${w.aiMonthlyQuota}`)
        : w.aiMode === 'byok' ? 'BYOK' : 'Sem IA';
      return `
        <div class="item-row${paused ? ' is-paused' : ''}">
          <div class="item-row-main">
            <div class="item-row-title">
              <span>${esc(w.name)}</span>
              ${isAdminWs ? '<span class="mini-tag ok">ADMIN</span>' : paused ? '<span class="mini-tag warn">PAUSADA</span>' : '<span class="mini-tag ok">ATIVA</span>'}
              <span class="mini-tag">${w.waReadyCount}/${w.maxChannels} chip(s)</span>
              <span class="mini-tag">${esc(aiTxt)}</span>
            </div>
            <div class="item-row-meta">
              ${esc(w.ownerEmail)} · ${w.totalSent} envio(s) OK · ${w.totalContacts} contato(s)${w.lastLoginAt ? ' · Último acesso ' + esc(fmtT(w.lastLoginAt)) : ''}
            </div>
          </div>
          ${isAdminWs ? '' : `
          <div class="item-row-actions">
            <button class="btn btn-secondary btn-sm" type="button" data-ws-toggle="${esc(w.id)}" data-ws-next="${paused ? 'active' : 'paused'}">${paused ? 'Ativar' : 'Pausar'}</button>
            <button class="btn btn-secondary btn-sm" type="button" data-ws-reset="${esc(w.id)}" data-ws-email="${esc(w.ownerEmail)}">Reset senha</button>
            <button class="btn btn-danger btn-sm" type="button" data-ws-del="${esc(w.id)}" data-ws-name="${esc(w.name)}">Excluir</button>
          </div>`}
        </div>
      `;
    }).join('');
  }

  $('btnCreateClient')?.addEventListener('click', async () => {
    const workspaceName = ($('newCliWsName')?.value || '').trim();
    const email = ($('newCliEmail')?.value || '').trim();
    const password = ($('newCliPass')?.value || '').trim();
    const aiMode = $('newCliAiMode')?.value || 'included';
    const aiMonthlyQuota = Number($('newCliAiQuota')?.value || 2000);
    const maxChannels = Number($('newCliMaxChips')?.value || 1);
    setSt($('createClientStatus'), 'Criando conta...', 'warn');
    const { res, data } = await apiFetch('/v1/admin/workspaces', {
      method: 'POST',
      body: JSON.stringify({ workspaceName, email, password, aiMode, aiMonthlyQuota, maxChannels }),
    });
    if (res.ok && data.ok) {
      $('newCliWsName').value = '';
      $('newCliEmail').value = '';
      $('newCliPass').value = '';
      setSt($('createClientStatus'), `Conta "${workspaceName}" criada! Login: ${email}`, 'ok');
      toast('Conta de cliente criada.', 'ok');
      await loadAdminWorkspaces();
    } else {
      setSt($('createClientStatus'), data.error || 'Erro ao criar conta.', 'err');
    }
  });

  $('btnReloadWorkspaces')?.addEventListener('click', loadAdminWorkspaces);

  $('adminWorkspacesList')?.addEventListener('click', async (e) => {
    const tog = e.target.closest('[data-ws-toggle]');
    if (tog) {
      const { res } = await apiFetch(`/v1/admin/workspaces/${encodeURIComponent(tog.dataset.wsToggle)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: tog.dataset.wsNext }),
      });
      if (res.ok) {
        toast(tog.dataset.wsNext === 'paused' ? 'Conta pausada.' : 'Conta reativada.', 'ok');
        await loadAdminWorkspaces();
      }
      return;
    }
    const rst = e.target.closest('[data-ws-reset]');
    if (rst) {
      const np = prompt(`Nova senha para ${rst.dataset.wsEmail} (mín. 6 caracteres):`);
      if (!np || np.trim().length < 6) return;
      const { res, data } = await apiFetch(`/v1/admin/workspaces/${encodeURIComponent(rst.dataset.wsReset)}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: np.trim() }),
      });
      if (res.ok && data.ok) toast('Senha redefinida.', 'ok');
      else toast(data.error || 'Erro ao redefinir.', 'err');
      return;
    }
    const del = e.target.closest('[data-ws-del]');
    if (del) {
      if (!confirm(`Excluir permanentemente a conta "${del.dataset.wsName}" e todos os dados/chips dela?`)) return;
      const { res, data } = await apiFetch(`/v1/admin/workspaces/${encodeURIComponent(del.dataset.wsDel)}`, { method: 'DELETE' });
      if (res.ok && data.ok) {
        toast('Conta excluída.');
        await loadAdminWorkspaces();
      } else {
        toast(data.error || 'Erro ao excluir.', 'err');
      }
    }
  });

  // Boot!
  bootAuth();
})();
