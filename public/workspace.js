// Commercial Multi-Workspace Controller: Auth/Login, Account Modal, Multi-WhatsApp Chips, Bases & Blacklist, Universal Webhook, Admin Accounts
(() => {
  const $ = (id) => document.getElementById(id);
  const core = () => window.DispatchCore;

  let authState = { authenticated: false, user: null, workspace: null, aiQuota: null, allowWebKeyLogin: true, publicSignupEnabled: true, accessLocked: false, lockReason: '', lockMessage: '' };
  let channelsCache = [];
  let maxChannelsCache = 1;
  let whConfigCache = null;
  let whPendingCsv = '';
  let activePlatformGuide = '';
  let loginWithKeyMode = false;
  let registerMode = false;
  let signupPlanHint = '';
  let adminWorkspacesCache = [];
  let adminWsFilter = 'all';
  let secCategoryFilter = 'all';
  let secOverviewCache = null;
  let secPollTimer = null;
  let overviewDays = 7;
  let splitDays = 30;
  let splitFilter = 'attributed';
  let splitCache = null;

  const PLATFORM_GUIDES = {
    kiwify: 'Na <strong>Kiwify</strong>: Apps → Webhooks → Criar Webhook → cole a URL acima e marque <code>pix_created</code>, <code>billet_created</code>, <code>cart_abandoned</code>, <code>order_approved</code>, <code>order_rejected</code> e <code>order_refunded</code>.',
    hotmart: 'Na <strong>Hotmart</strong>: Ferramentas → Webhook (API e Notificações) → cole a URL acima e marque Abandono de carrinho, Boleto/Pix gerado, Compra aprovada, Expirada e Reembolsada.',
    kirvano: 'Na <strong>Kirvano</strong>: Integrações → Webhooks → Nova URL → cole acima e ative <code>ABANDONED_CART</code>, <code>PIX_GENERATED</code>, <code>SALE_APPROVED</code>, <code>SALE_EXPIRED</code> e <code>SALE_REFUNDED</code>.',
    cakto: 'Na <strong>Cakto</strong>: Integrações → Webhooks → Adicionar Webhook → cole a URL acima e ative <code>pix_gerado</code>, <code>checkout_abandonment</code>, <code>purchase_approved</code> e <code>refund</code>.',
    cartpanda: 'Na <strong>Cartpanda</strong>: Configurações → Webhooks → Novo Webhook → cole a URL acima para <code>abandoned_cart</code>, <code>order.created</code>, <code>order.paid</code> e <code>order.refunded</code>.',
    perfectpay: 'Na <strong>PerfectPay</strong>: Ferramentas → Postback / Webhook → cole a URL acima para vendas pendentes, aprovadas, canceladas e reembolsadas.',
    vega: 'Na <strong>Vega Checkout</strong>: Integrações → Webhooks → adicione a URL acima (detecta Pix, cartão, boleto, aprovado e estorno automaticamente).',
    appmax: 'Na <strong>Appmax</strong>: Integrações → Webhooks → cole a URL acima e marque <code>OrderPixCreated</code>, <code>OrderAbandoned</code>, <code>OrderPaid</code> e <code>OrderRefunded</code>.',
    ticto: 'Na <strong>Ticto</strong>: Integrações → Webhooks → Nova URL → cole acima (lê DDI+DDD+número, valor em centavos e Pix automaticamente).',
    eduzz: 'Na <strong>Eduzz / Braip / Greenn / Monetizze / Pepper / Payt / Lastlink</strong>: basta colar a URL acima no campo de Webhook/Postback da plataforma — o Dispatch reconhece todas nativamente.',
    shopify: 'Na <strong>Shopify / WooCommerce / Nuvemshop / Yampi</strong>: em Configurações → Webhooks, cole a URL acima para carrinho abandonado, pedido criado e pedido pago.',
    asaas: 'No <strong>Asaas / Pagar.me / Mercado Pago / Stripe / PodPay / PushinPay</strong>: cole a URL acima em Webhooks de pagamento (Pix criado, pago, vencido e estornado).',
    utmify: 'Na <strong>UTMify</strong>: <strong>1)</strong> Para enviar vendas recuperadas do Dispatch → UTMify, abra <em>Tracking &amp; Postback de Saída</em> abaixo e cole o seu Token de API da UTMify (<code>Integrações → Webhooks → Credenciais de API</code>). <strong>2)</strong> Para receber eventos da UTMify ou de qualquer gateway com UTMs, cole a URL acima no seu checkout/n8n.',
    noctra: 'No <strong>Noctra / Tracking</strong>: envie POST JSON com <code>phone</code>, <code>name</code>, <code>ocasiao</code> (<code>simulou</code>, <code>pendente</code>, <code>expirou</code>, <code>pos_venda</code>), <code>valor_simulado</code> e <code>valor_pedido</code>.',
    generic: '<strong>Qualquer Gateway / Tracking / n8n / Make / Zapier / Formulário</strong>: envie <code>POST</code> (JSON ou Form) ou <code>GET</code> com query params para a URL acima. O leitor inteligente encontra sozinho telefone, nome, valor, link, código Pix (<code>000201...</code>) e UTMs — ou ajuste os caminhos em <em>Mapeamento Avançado</em> abaixo.',
  };

  let authExpireCheckPromise = null;
  async function confirmAuthExpired(showNotice = false) {
    if (!authState.authenticated) return;
    if (authExpireCheckPromise) return authExpireCheckPromise;
    authExpireCheckPromise = (async () => {
      try {
        const res = await fetch('/v1/auth/me', {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.authenticated === false) {
          handleLoggedOut(data?.allowWebKeyLogin !== false, data?.publicSignupEnabled !== false);
          if (showNotice) toast('Sessão expirada. Faça login novamente.', 'err');
        }
      } catch {
        // Transient network hiccup — keep session active until server confirms expiry
      } finally {
        authExpireCheckPromise = null;
      }
    })();
    return authExpireCheckPromise;
  }

  async function apiFetch(url, opts = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && authState.authenticated && !String(url || '').includes('/v1/auth/')) {
      confirmAuthExpired(false);
    }
    return { res, data };
  }

  function toast(msg, kind = '') { core()?.showToast(msg, kind); }
  function esc(s) { return core()?.escapeHtml(s) ?? String(s || ''); }
  function fmtT(iso) { return core()?.fmtTime(iso) ?? (iso || ''); }
  function setSt(el, msg, kind = '') { if (el) core()?.setStatus(el, msg, kind); }

  // ===== AUTH & LOGIN =====
  function syncWebKeyLoginPolicy(allowed, publicSignup = true) {
    authState.allowWebKeyLogin = allowed !== false;
    authState.publicSignupEnabled = publicSignup !== false;
    if ($('btnToggleLoginMode')) $('btnToggleLoginMode').style.display = authState.allowWebKeyLogin ? '' : 'none';
    if ($('btnLoginKeyToggle')) $('btnLoginKeyToggle').style.display = authState.allowWebKeyLogin ? '' : 'none';
    if ($('btnToggleRegisterMode')) $('btnToggleRegisterMode').style.display = authState.publicSignupEnabled ? '' : 'none';
    if (!authState.allowWebKeyLogin && loginWithKeyMode) {
      setLoginMode(false, false);
    }
    if (!authState.publicSignupEnabled && registerMode) {
      setRegisterMode(false, false);
    }
  }

  function setRegisterMode(on, focusInput = true) {
    registerMode = Boolean(on);
    if (registerMode) loginWithKeyMode = false;
    if ($('loginEmailFields')) $('loginEmailFields').style.display = (!registerMode && !loginWithKeyMode) ? '' : 'none';
    if ($('loginKeyFields')) $('loginKeyFields').style.display = (!registerMode && loginWithKeyMode) ? '' : 'none';
    if ($('registerFields')) $('registerFields').style.display = registerMode ? '' : 'none';
    if ($('signupProcessing')) $('signupProcessing').style.display = 'none';
    if ($('loginModeTabs')) $('loginModeTabs').style.display = '';
    if ($('login2faWrap')) $('login2faWrap').style.display = 'none';
    if ($('btnToggleRegisterMode')) $('btnToggleRegisterMode').textContent = registerMode ? 'Já tenho conta (Entrar)' : 'Criar conta';
    if ($('btnLoginKeyToggle')) $('btnLoginKeyToggle').textContent = 'Entrar com chave';
    setSt($('loginStatus'), '', '');
    if (focusInput) {
      if (registerMode) $('regUsername')?.focus();
      else $('loginEmail')?.focus();
    }
  }

  function showSignupProcessing(kind) {
    registerMode = false;
    loginWithKeyMode = false;
    if ($('loginEmailFields')) $('loginEmailFields').style.display = 'none';
    if ($('loginKeyFields')) $('loginKeyFields').style.display = 'none';
    if ($('registerFields')) $('registerFields').style.display = 'none';
    if ($('login2faWrap')) $('login2faWrap').style.display = 'none';
    if ($('signupProcessing')) $('signupProcessing').style.display = '';
    if ($('loginModeTabs')) $('loginModeTabs').style.display = '';
    if ($('btnToggleRegisterMode')) $('btnToggleRegisterMode').textContent = 'Já tenho conta (Entrar)';
    if (kind === 'refused') {
      if ($('signupProcessingTitle')) $('signupProcessingTitle').textContent = 'Cadastro recusado';
      if ($('signupProcessingDesc')) $('signupProcessingDesc').textContent = 'O administrador recusou esta solicitação.';
      setSt($('loginStatus'), 'Cadastro recusado.', 'err');
    } else {
      if ($('signupProcessingTitle')) $('signupProcessingTitle').textContent = 'Cadastro em processamento';
      if ($('signupProcessingDesc')) $('signupProcessingDesc').textContent = 'A solicitação chegou. A entrada abre quando o administrador aceitar.';
      setSt($('loginStatus'), 'Cadastro em processamento.', 'warn');
    }
  }

  function setLoginMode(useKey, focusInput = true) {
    registerMode = false;
    loginWithKeyMode = Boolean(useKey);
    if ($('registerFields')) $('registerFields').style.display = 'none';
    if ($('signupProcessing')) $('signupProcessing').style.display = 'none';
    if ($('loginModeTabs')) $('loginModeTabs').style.display = '';
    if ($('loginEmailFields')) $('loginEmailFields').style.display = loginWithKeyMode ? 'none' : '';
    if ($('loginKeyFields')) $('loginKeyFields').style.display = loginWithKeyMode ? '' : 'none';
    if ($('tabLoginEmail')) $('tabLoginEmail').setAttribute('aria-selected', String(!loginWithKeyMode));
    if ($('tabLoginKey')) $('tabLoginKey').setAttribute('aria-selected', String(loginWithKeyMode));
    if ($('btnToggleRegisterMode')) $('btnToggleRegisterMode').textContent = 'Criar conta';
    if ($('btnLoginKeyToggle')) $('btnLoginKeyToggle').textContent = loginWithKeyMode ? 'Entrar com e-mail' : 'Entrar com chave';
    if ($('loginModeHint')) $('loginModeHint').textContent = loginWithKeyMode ? 'Acesso via chave da conta' : 'Sessão protegida por conta';
    setSt($('loginStatus'), '', '');
    if (focusInput) {
      if (loginWithKeyMode) $('loginApiKey')?.focus();
      else $('loginEmail')?.focus();
    }
  }

  function paywallCopy(lockReason = '', lockMessage = '') {
    if (lockReason === 'plan_expired') {
      return {
        title: 'Plano vencido',
        desc: lockMessage || 'Renove o plano ou compre um pacote de créditos para voltar a disparar.',
      };
    }
    if (lockReason === 'no_balance') {
      return {
        title: 'Sem cota e sem créditos',
        desc: lockMessage || 'Escolha um plano ou um pacote de créditos para liberar o disparo.',
      };
    }
    if (lockReason === 'paused') {
      return {
        title: 'Conta pausada',
        desc: lockMessage || 'Esta conta está pausada. Fale com o administrador.',
      };
    }
    return {
      title: 'Escolha um plano ou um pacote',
      desc: lockMessage || 'O disparo só sai com plano ativo ou créditos. Os dois estão abaixo.',
    };
  }

  function applyAccountLockUI(locked, lockReason = '', lockMessage = '') {
    document.body.classList.toggle('account-locked', Boolean(locked));
    const bar = $('paywallBar');
    if (bar) {
      bar.style.display = locked ? '' : 'none';
      if (locked) {
        const copy = paywallCopy(lockReason, lockMessage);
        if ($('paywallBarTitle')) $('paywallBarTitle').textContent = copy.title;
        if ($('paywallBarDesc')) $('paywallBarDesc').textContent = copy.desc;
      }
    }
    document.querySelectorAll('[data-plano-sub="guia"]').forEach((btn) => {
      btn.style.display = locked ? 'none' : '';
    });
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const tab = btn.dataset.tab || '';
      btn.classList.toggle('is-locked', Boolean(locked && tab !== 'plano'));
    });
    if (locked) {
      core()?.switchTab?.('plano');
      switchPlanoSub('ambos');
    }
  }

  function resetWorkspaceUIState() {
    stopLiveChatPolling();
    if (activeChatAudio) { try { activeChatAudio.pause(); } catch {} activeChatAudio = null; activeChatAudioBtn = null; activeChatAudioUrl = ''; }
    liveChatThreads = [];
    selectedLivePhone = '';
    lastLiveChatListSig = '';
    lastLiveChatMsgsSig = '';
    channelsCache = [];
    whConfigCache = null;
    whPendingCsv = '';
    try { renderLiveChat(); } catch {}
    if ($('tabChatCount')) { $('tabChatCount').textContent = '0'; $('tabChatCount').style.display = 'none'; $('tabChatCount').classList.remove('is-waiting'); }
    if ($('chatbotLiveBadge')) { $('chatbotLiveBadge').textContent = '0'; $('chatbotLiveBadge').style.display = 'none'; }
    if ($('liveChatStatusPill')) { $('liveChatStatusPill').className = 'mini-tag warn'; $('liveChatStatusPill').textContent = 'BOT OFF · 0'; }
    if ($('tabBasesCount')) $('tabBasesCount').textContent = '0';
    if ($('basesSummaryMeta')) $('basesSummaryMeta').textContent = '0 base(s) · 0 contatos';
    if ($('basesListContainer')) $('basesListContainer').innerHTML = '<div class="stage-feed-empty">Nenhuma base salva ainda. Cadastre acima para reutilizar em 1 clique.</div>';
    if ($('whEventsList')) $('whEventsList').innerHTML = '<div class="stage-feed-empty">Nenhum evento de webhook recebido ainda. Cole a URL acima no seu checkout ou clique em "Testar agora".</div>';
    if ($('blacklistContainer')) $('blacklistContainer').innerHTML = '<div class="stage-feed-empty">Nenhum número bloqueado. Quem pedir para sair entra aqui e nunca mais recebe disparos.</div>';
    if ($('waChannelsList')) $('waChannelsList').innerHTML = '';
    if ($('repliesList')) $('repliesList').innerHTML = '';
    window.DispatchVoice?.reset?.();
    core()?.resetSessionUI?.();
  }

  function handleLoggedOut(allowWebKeyLogin = authState.allowWebKeyLogin, publicSignupEnabled = authState.publicSignupEnabled) {
    authState = {
      authenticated: false,
      user: null,
      workspace: null,
      aiQuota: null,
      allowWebKeyLogin: allowWebKeyLogin !== false,
      publicSignupEnabled: publicSignupEnabled !== false,
      accessLocked: false,
      lockReason: '',
      lockMessage: '',
    };
    if (secPollTimer) { clearInterval(secPollTimer); secPollTimer = null; }
    window.__dispatchActiveWsId = '';
    window.__dispatchIsImpersonating = false;
    window.__dispatchSessionTag = '';
    resetWorkspaceUIState();
    core()?.setAuthed(false);
    applyAccountLockUI(false);
    document.body.classList.remove('auth-loading');
    document.body.classList.add('auth-locked');
    if ($('btnAccountMenu')) $('btnAccountMenu').style.display = 'none';
    if ($('topbarGrowthDock')) $('topbarGrowthDock').style.display = 'none';
    if ($('tab-acerto')) $('tab-acerto').classList.add('is-hidden');
    if ($('view-acerto')) $('view-acerto').classList.add('is-admin-hidden');
    if ($('tab-contas')) $('tab-contas').classList.add('is-hidden');
    if ($('view-contas')) $('view-contas').classList.add('is-admin-hidden');
    if ($('tab-seguranca')) $('tab-seguranca').classList.add('is-hidden');
    if ($('view-seguranca')) $('view-seguranca').classList.add('is-admin-hidden');
    $('accountModal')?.classList.remove('open');
    $('claimLoginModal')?.classList.remove('open');
    $('planModal')?.classList.remove('open');
    $('mpPixModal')?.classList.remove('open');
    $('forgotPwModal')?.classList.remove('open');
    $('focusEditorModal')?.classList.remove('open');
    $('focusPhonesModal')?.classList.remove('open');
    stopMpPixPolling();
    syncImpersonationBanner(null);
    if ($('welcomeStrip')) $('welcomeStrip').style.display = 'none';
    syncWebKeyLoginPolicy(authState.allowWebKeyLogin, authState.publicSignupEnabled);
  }

  function ymdPlusDays(days) {
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const [y, m, d] = fmt.split('-').map(Number);
    const u = new Date(Date.UTC(y, m - 1, d));
    u.setUTCDate(u.getUTCDate() + days);
    return u.toISOString().slice(0, 10);
  }

  const isUnlimitedChips = (n) => Number(n) === 0 || Number(n) >= 999;

  const PLAN_PRESETS = {
    teste: { planName: 'Teste', planCycle: 'daily', days: 3, monthlySendLimit: 150, maxChannels: 1, aiMonthlyQuota: 30 },
    semanal: { planName: 'Semanal', planCycle: 'daily', days: 7, monthlySendLimit: 500, maxChannels: 3, aiMonthlyQuota: 100 },
    mensal: { planName: 'Mensal', planCycle: 'daily', days: 30, monthlySendLimit: 2500, maxChannels: 5, aiMonthlyQuota: 350 },
    pro: { planName: 'Pro', planCycle: 'daily', days: 30, monthlySendLimit: 10000, maxChannels: 999, aiMonthlyQuota: 1000 },
  };

  function cycleLabelShort(c) {
    if (c === 'daily') return 'diário';
    if (c === 'weekly') return 'semanal';
    return 'mensal';
  }

  function quotaLine(sq, ws) {
    const plano = sq?.planName || ws?.planName || 'Plano';
    const ciclo = cycleLabelShort(sq?.cycle || ws?.planCycle);
    const cred = Number(sq?.credits ?? ws?.creditBalance ?? 0);
    if (!sq || sq.unlimited) return `${plano} · envios sem limite`;
    return `${plano} · ${ciclo} ${sq.used || 0}/${sq.limit || 0} · crédito ${cred}`;
  }

  function syncWelcomeStrip(meData) {
    const strip = $('welcomeStrip');
    if (!strip) return;
    const isClient = meData?.user?.role !== 'admin' || meData?.impersonating?.active;
    let hidden = false;
    try { hidden = localStorage.getItem('dispatch_welcome_v1') === '1'; } catch {}
    if (!isClient || hidden) {
      strip.style.display = 'none';
      return;
    }
    if ($('welcomePlanLine')) $('welcomePlanLine').textContent = quotaLine(meData.sendQuota, meData.workspace);
    strip.style.display = 'flex';
  }

  function applyPresetFields(level, prefix) {
    const preset = PLAN_PRESETS[level];
    if (!preset) return;
    const limit = $(prefix + 'Limit') || $(prefix === 'new' ? 'newCliSendLimit' : 'editPlanLimit');
    const chips = $(prefix === 'new' ? 'newCliMaxChips' : 'editPlanChips');
    const cycle = $(prefix === 'new' ? 'newCliPlanCycle' : 'editPlanCycle');
    const exp = $(prefix === 'new' ? 'newCliPlanExpires' : 'editPlanExpires');
    const ai = prefix === 'new' ? $('newCliAiQuota') : null;
    if (limit) limit.value = String(preset.monthlySendLimit);
    if (chips) chips.value = isUnlimitedChips(preset.maxChannels) ? '0' : String(preset.maxChannels);
    if (cycle) cycle.value = preset.planCycle;
    if (exp) exp.value = ymdPlusDays(preset.days);
    if (ai) ai.value = String(preset.aiMonthlyQuota);
  }

  function applyNewClientPreset(level) {
    if ($('newCliPlan')) $('newCliPlan').value = PLAN_PRESETS[level] ? level : 'manual';
    if (!PLAN_PRESETS[level]) return;
    applyPresetFields(level, 'new');
  }

  let planEditId = '';
  let planEditName = '';

  function openPlanModal(btn) {
    planEditId = btn.dataset.wsEdit || '';
    planEditName = btn.dataset.wsPlan || 'Manual';
    if ($('planModalAccount')) $('planModalAccount').textContent = btn.dataset.wsName || 'Conta';
    if ($('editPlanLimit')) $('editPlanLimit').value = btn.dataset.wsLimit || '0';
    const rawWsChips = Number(btn.dataset.wsChips || 1);
    if ($('editPlanChips')) $('editPlanChips').value = isUnlimitedChips(rawWsChips) ? '0' : String(rawWsChips);
    if ($('editPlanExpires')) $('editPlanExpires').value = btn.dataset.wsExp || '';
    if ($('editPlanCycle')) {
      const cycVal = btn.dataset.wsCycle;
      $('editPlanCycle').value = ['daily', 'weekly', 'monthly'].includes(cycVal) ? cycVal : 'daily';
    }
    if ($('editPlanCredit')) $('editPlanCredit').value = '0';
    if ($('editPlanCreditNow')) $('editPlanCreditNow').textContent = String(btn.dataset.wsCredits || '0');
    const name = String(btn.dataset.wsPlan || '').toLowerCase();
    const level = name.includes('teste') ? 'teste' : name.includes('seman') ? 'semanal' : name.includes('mensal') ? 'mensal' : name === 'pro' ? 'pro' : 'manual';
    if ($('editPlanLevel')) $('editPlanLevel').value = level;
    setSt($('planModalStatus'), '', '');
    $('planModal')?.classList.add('open');
  }

  function closePlanModal() {
    planEditId = '';
    $('planModal')?.classList.remove('open');
  }

  function syncImpersonationBanner(impersonating) {
    const bar = $('impersonateBar');
    if (!bar) return;
    if (impersonating && impersonating.active) {
      bar.style.display = 'flex';
      if ($('impersonateText')) {
        $('impersonateText').textContent = `Modo suporte · visualizando: ${impersonating.workspaceName}`;
      }
    } else {
      bar.style.display = 'none';
    }
  }

  function sessionBrandLabel(meData) {
    const u = meData?.user || {};
    const own = String(u.username || '').trim();
    const owner = String(meData?.workspace?.ownerUsername || '').trim();
    const imp = Boolean(meData?.impersonating?.active);
    return (imp ? (owner || own) : (own || owner)) || String(u.name || '').trim();
  }

  function paintSessionBrand(meData, keepTheme) {
    const el = $('brandTagEl');
    const inStealth = document.documentElement.getAttribute('data-stealth') === '1';
    if (inStealth) {
      if (el) {
        el.textContent = 'CRM';
        el.style.display = '';
      }
      return;
    }
    if (keepTheme) {
      window.__dispatchSessionTag = '';
      const tag = String($('cfgTag')?.value || '').trim();
      if (el) {
        el.textContent = tag;
        el.style.display = tag ? '' : 'none';
      }
      return;
    }
    const label = sessionBrandLabel(meData);
    window.__dispatchSessionTag = label;
    if (el && label) {
      el.textContent = label;
      el.style.display = '';
    }
    if ($('stageSigilTag')) $('stageSigilTag').textContent = label || 'DISPATCH';
    if ($('stageRibbonTag')) $('stageRibbonTag').textContent = label || 'DISPATCH';
  }

  function openPlansAndPackages() {
    core()?.switchTab?.('plano');
    switchPlanoSub('ambos');
  }

  async function handleLoggedIn(meData) {
    const prevWsId = String(window.__dispatchActiveWsId || '');
    const nextWsId = String(meData?.workspace?.id || '');
    if (prevWsId !== nextWsId) {
      resetWorkspaceUIState();
    }
    window.__dispatchActiveWsId = nextWsId;
    window.__dispatchIsImpersonating = Boolean(meData?.impersonating?.active);
    const plansReady = loadClientBillingCatalog();
    armPlansWatchdog();
    const isAdmin = meData.user?.role === 'admin';
    const isAdminOwner = isAdmin && !meData.impersonating?.active;
    const accessLocked = Boolean((meData.accessLocked || meData.workspace?.accessLocked) && !isAdmin);
    authState = {
      authenticated: true,
      user: meData.user,
      workspace: meData.workspace,
      aiQuota: meData.aiQuota || null,
      sendQuota: meData.sendQuota || null,
      impersonating: meData.impersonating || null,
      allowWebKeyLogin: meData.allowWebKeyLogin !== false,
      publicSignupEnabled: meData.publicSignupEnabled !== false,
      accessLocked,
      lockReason: accessLocked ? (meData.lockReason || meData.workspace?.lockReason || 'pending_payment') : '',
      lockMessage: accessLocked ? (meData.lockMessage || meData.workspace?.lockMessage || '') : '',
    };
    paintSessionBrand(meData, isAdminOwner);
    core()?.setThemeOwner(isAdmin && !meData.impersonating?.active);
    core()?.setAuthed(true);
    core()?.setWorkspaceApiKey(meData.workspace?.apiKey || '');

    document.body.classList.remove('auth-loading', 'auth-locked');
    if ($('login2faWrap')) $('login2faWrap').style.display = 'none';
    if ($('loginTotpCode')) $('loginTotpCode').value = '';
    syncImpersonationBanner(meData.impersonating);
    syncWelcomeStrip(accessLocked ? null : meData);

    if ($('btnAccountMenu')) {
      $('btnAccountMenu').style.display = '';
      $('userChipName').textContent = (!isAdminOwner && sessionBrandLabel(meData)) || meData.workspace?.name || meData.user?.name || 'Conta';
      $('userRoleTag').textContent = meData.impersonating?.active ? 'SUPORTE' : isAdmin ? 'ADMIN' : accessLocked ? 'PENDENTE' : 'CONTA';
      $('userRoleTag').className = 'user-role-tag' + (isAdmin && !meData.impersonating?.active ? '' : ' is-client');
    }
    syncTopbarGrowthDock(meData.workspace, meData.sendQuota, isAdmin && !meData.impersonating?.active);

    if ($('tab-acerto')) $('tab-acerto').classList.toggle('is-hidden', !isAdmin);
    if ($('view-acerto')) $('view-acerto').classList.toggle('is-admin-hidden', !isAdmin);
    if (!isAdmin && $('view-acerto')?.classList.contains('active')) core()?.switchTab?.('disparo');
    if ($('tab-contas')) $('tab-contas').classList.toggle('is-hidden', !isAdmin);
    if ($('view-contas')) $('view-contas').classList.toggle('is-admin-hidden', !isAdmin);
    if ($('tab-seguranca')) $('tab-seguranca').classList.toggle('is-hidden', !isAdmin);
    if ($('view-seguranca')) $('view-seguranca').classList.toggle('is-admin-hidden', !isAdmin);
    // Internal / admin-only tools stay hidden from standard client workspaces
    if ($('visaoSimReplyRow')) $('visaoSimReplyRow').style.display = isAdminOwner ? '' : 'none';
    if ($('btnToggleTracking')) $('btnToggleTracking').style.display = isAdminOwner ? '' : 'none';
    if (!isAdminOwner && $('trackingPullBox')) $('trackingPullBox').style.display = 'none';
    renderPlatformGuides();

    fillAccountModal();
    await core()?.loadServerThemeIfNeeded();
    paintSessionBrand(meData, isAdminOwner);

    if (accessLocked) {
      applyAccountLockUI(true, authState.lockReason, authState.lockMessage);
      await plansReady;
      openPlansAndPackages();
      maybeOpenClaimLogin(meData);
      return;
    }

    applyAccountLockUI(false);
    await Promise.race([
      core()?.refreshAll() || Promise.resolve(),
      new Promise((resolve) => setTimeout(resolve, 8000)),
    ]);
    await Promise.all([
      plansReady,
      loadOverview(),
      isAdmin ? loadSplitSummary() : Promise.resolve(),
      window.DispatchVoice?.loadAll?.() || Promise.resolve(),
      loadReplies(),
      loadAuditLogs(),
      loadBases(),
      loadBlacklist(),
      loadWebhookConfig(),
      loadWebhookEvents(),
      loadChatbotConfig(),
      loadChatbotConversations(),
      isAdmin ? loadAdminWorkspaces() : Promise.resolve(),
      isAdmin ? loadAdminBackups() : Promise.resolve(),
      isAdmin ? loadOpsAlerts() : Promise.resolve(),
      isAdmin ? loadAdminBilling() : Promise.resolve(),
      isAdmin ? loadMasterAiConfig() : Promise.resolve(),
      isAdmin ? loadSecurityAll() : Promise.resolve(),
    ]).catch(() => {});

    maybeOpenClaimLogin(meData);

    if (secPollTimer) clearInterval(secPollTimer);
    if (isAdmin) {
      secPollTimer = setInterval(() => {
        if (document.visibilityState === 'visible' && authState.authenticated && authState.user?.role === 'admin') {
          loadSecurityOverviewAndEvents(true).catch(() => {});
        }
      }, 15000);
    }
  }

  window.__onAuthExpired = () => {
    confirmAuthExpired(true);
  };

  async function fetchAuthMeWithRetry(attempts = 2) {
    let lastErr = null;
    for (let i = 0; i < attempts; i++) {
      try {
        const out = await apiFetch('/v1/auth/me');
        if (out.res.ok || (out.res.status >= 400 && out.res.status < 500)) {
          return out;
        }
        lastErr = new Error(`HTTP ${out.res.status}`);
      } catch (err) {
        lastErr = err;
      }
      if (i + 1 < attempts) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
    throw lastErr || new Error('auth_me_failed');
  }

  async function bootAuth() {
    let meOut = null;
    try {
      meOut = await fetchAuthMeWithRetry(2);
    } catch {
      handleLoggedOut(true, true);
      return;
    }
    const { res, data } = meOut || {};
    if (res?.ok && data?.authenticated) {
      try {
        await handleLoggedIn(data);
      } catch (err) {
        console.error('[bootAuth] handleLoggedIn error:', err);
        document.body.classList.remove('auth-loading', 'auth-locked');
      }
      return;
    }
    handleLoggedOut(data?.allowWebKeyLogin !== false, data?.publicSignupEnabled !== false);
    try {
      const params = new URLSearchParams(location.search);
      const cad = (params.get('cadastro') || '').trim().toLowerCase();
      if (cad && data?.publicSignupEnabled !== false) {
        if (['teste', 'semanal', 'mensal', 'pro'].includes(cad)) signupPlanHint = cad;
        setRegisterMode(true, false);
      }
    } catch {}
  }

  $('btnToggleRegisterMode')?.addEventListener('click', () => setRegisterMode(!registerMode));
  $('btnToggleLoginMode')?.addEventListener('click', () => setLoginMode(!loginWithKeyMode));
  $('btnLoginKeyToggle')?.addEventListener('click', () => setLoginMode(!loginWithKeyMode));
  $('tabLoginEmail')?.addEventListener('click', () => setLoginMode(false));
  $('tabLoginKey')?.addEventListener('click', () => setLoginMode(true));

  // ===== FORGOT PASSWORD FLOW =====
  let activeResetToken = '';
  function openForgotModal(step = 'request', token = '') {
    activeResetToken = token || '';
    $('forgotPwModal')?.classList.add('open');
    if ($('forgotStepRequest')) $('forgotStepRequest').style.display = step === 'confirm' ? 'none' : '';
    if ($('forgotStepConfirm')) $('forgotStepConfirm').style.display = step === 'confirm' ? '' : 'none';
    if ($('forgotConfirmEmailWrap')) $('forgotConfirmEmailWrap').style.display = activeResetToken ? 'none' : '';
    if ($('forgotConfirmCodeWrap')) $('forgotConfirmCodeWrap').style.display = activeResetToken ? 'none' : '';
    setSt($('forgotPwStatus'), activeResetToken ? 'Link validado. Defina sua nova senha abaixo.' : '', activeResetToken ? 'ok' : '');
    if (step === 'request' && $('loginEmail')?.value && $('forgotEmail')) {
      $('forgotEmail').value = $('loginEmail').value.trim();
    }
    if (step === 'confirm' && $('forgotEmail')?.value && $('resetEmailInput') && !$('resetEmailInput').value) {
      $('resetEmailInput').value = $('forgotEmail').value.trim();
    }
  }
  function closeForgotModal() {
    activeResetToken = '';
    $('forgotPwModal')?.classList.remove('open');
  }
  $('btnOpenForgotPw')?.addEventListener('click', () => openForgotModal('request'));
  $('btnCloseForgotPw')?.addEventListener('click', closeForgotModal);
  $('btnGoResetStep')?.addEventListener('click', () => openForgotModal('confirm'));
  $('btnBackForgotStep')?.addEventListener('click', () => openForgotModal('request'));

  $('btnSendForgotCode')?.addEventListener('click', async () => {
    const email = ($('forgotEmail')?.value || '').trim();
    if (!email || !email.includes('@')) {
      setSt($('forgotPwStatus'), 'Informe um e-mail válido.', 'err');
      return;
    }
    setSt($('forgotPwStatus'), 'Enviando código...', 'warn');
    const { res, data } = await apiFetch('/v1/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    if (res.ok && data.ok) {
      if ($('resetEmailInput')) $('resetEmailInput').value = email;
      openForgotModal('confirm');
      setSt($('forgotPwStatus'), data.message || 'Código enviado.', 'ok');
    } else {
      setSt($('forgotPwStatus'), data.error || 'Falha ao solicitar código.', 'err');
    }
  });

  $('btnConfirmResetPw')?.addEventListener('click', async () => {
    const newPassword = ($('resetNewPassInput')?.value || '').trim();
    const email = ($('resetEmailInput')?.value || '').trim();
    const code = ($('resetCodeInput')?.value || '').trim();
    if (newPassword.length < 6) {
      setSt($('forgotPwStatus'), 'A nova senha precisa ter ao menos 6 caracteres.', 'err');
      return;
    }
    setSt($('forgotPwStatus'), 'Salvando nova senha...', 'warn');
    const { res, data } = await apiFetch('/v1/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(activeResetToken ? { token: activeResetToken, newPassword } : { email, code, newPassword }),
    });
    if (res.ok && data.ok) {
      toast('Senha redefinida! Já pode fazer login.', 'ok');
      if ($('loginEmail') && data.email) $('loginEmail').value = data.email;
      if ($('resetNewPassInput')) $('resetNewPassInput').value = '';
      if ($('resetCodeInput')) $('resetCodeInput').value = '';
      closeForgotModal();
      try { history.replaceState({}, '', location.pathname); } catch {}
    } else {
      setSt($('forgotPwStatus'), data.error || 'Código ou link inválido.', 'err');
    }
  });

  // Auto-open reset modal if user arrived via ?resetToken=...
  try {
    const urlParams = new URLSearchParams(location.search);
    const rt = urlParams.get('resetToken');
    if (rt && rt.startsWith('rst_')) {
      setTimeout(() => openForgotModal('confirm', rt), 200);
    }
  } catch {}

  $('btnToggleLoginPass')?.addEventListener('click', () => {
    const inp = $('loginPassword');
    const btn = $('btnToggleLoginPass');
    if (!inp) return;
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    btn?.classList.toggle('is-shown', show);
    inp.focus();
  });
  $('btnToggleLoginKeyVis')?.addEventListener('click', () => {
    const inp = $('loginApiKey');
    const btn = $('btnToggleLoginKeyVis');
    if (!inp) return;
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    btn?.classList.toggle('is-shown', show);
    inp.focus();
  });

  function setBtnLabel(btn, text) {
    if (!btn) return;
    const sp = btn.querySelector('span');
    if (sp) sp.textContent = text;
    else btn.textContent = text;
  }

  $('loginForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (registerMode) {
      $('btnRegisterSubmit')?.click();
      return;
    }
    if (loginWithKeyMode) {
      $('btnLoginKeySubmit')?.click();
      return;
    }
    const email = ($('loginEmail')?.value || '').trim();
    const password = $('loginPassword')?.value || '';
    const company_code = ($('loginCompanyCode')?.value || '').trim();
    const totpCode = ($('loginTotpCode')?.value || '').trim();
    if (!email || !password) {
      setSt($('loginStatus'), 'Preencha usuário e senha.', 'err');
      return;
    }
    const btn = $('btnLoginSubmit');
    const fields = $('loginEmailFields');
    btn.disabled = true;
    setBtnLabel(btn, 'Entrando...');
    fields?.classList.remove('is-bad');
    setSt($('loginStatus'), '', '');
    try {
      const { res, data } = await apiFetch('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, company_code, totpCode }),
      });
      if (data.requires2fa) {
        if ($('login2faWrap')) $('login2faWrap').style.display = '';
        setSt($('loginStatus'), data.error || 'Digite o código de 6 dígitos do seu autenticador.', res.ok ? 'warn' : 'err');
        $('loginTotpCode')?.focus();
        return;
      }
      if (!res.ok || !data.ok) {
        if (data.signupState === 'processing' || data.signupState === 'refused') {
          showSignupProcessing(data.signupState === 'refused' ? 'refused' : 'processing');
          return;
        }
        const wrong = res.status === 401;
        fields?.classList.toggle('is-bad', wrong);
        setSt($('loginStatus'), wrong ? 'Usuário ou senha incorretos.' : (data.error || 'Falha no login.'), 'err');
        $('loginPassword')?.focus();
        return;
      }
      $('loginPassword').value = '';
      if ($('loginTotpCode')) $('loginTotpCode').value = '';
      const me = await apiFetch('/v1/auth/me');
      if (me.data?.authenticated) {
        await handleLoggedIn(me.data);
        toast('Bem-vindo ao painel.', 'ok');
      } else {
        setSt($('loginStatus'), 'Login validado, mas o navegador bloqueou o cookie de sessão. Libere cookies para este site e tente de novo.', 'err');
      }
    } catch {
      setSt($('loginStatus'), 'Sem conexão com o servidor.', 'err');
    } finally {
      btn.disabled = false;
      setBtnLabel(btn, 'ENTRAR');
    }
  });

  $('btnRegisterSubmit')?.addEventListener('click', async () => {
    const username = ($('regUsername')?.value || '').trim();
    const phone = ($('regPhone')?.value || '').trim();
    const email = ($('regEmail')?.value || '').trim();
    const password = $('regPassword')?.value || '';
    const company_code = ($('loginCompanyCode')?.value || '').trim();
    if (!/^[a-zA-Z0-9._-]{3,24}$/.test(username)) {
      setSt($('loginStatus'), 'Usuário: 3 a 24 letras ou números, sem espaço.', 'err');
      $('regUsername')?.focus();
      return;
    }
    if (!email || !email.includes('@')) {
      setSt($('loginStatus'), 'Informe um e-mail válido.', 'err');
      $('regEmail')?.focus();
      return;
    }
    if (password.length < 6) {
      setSt($('loginStatus'), 'A senha precisa ter ao menos 6 caracteres.', 'err');
      $('regPassword')?.focus();
      return;
    }
    if (phone.replace(/\D/g, '').length < 10) {
      setSt($('loginStatus'), 'Informe um WhatsApp válido com DDD.', 'err');
      $('regPhone')?.focus();
      return;
    }
    const btn = $('btnRegisterSubmit');
    btn.disabled = true;
    setBtnLabel(btn, 'Enviando...');
    setSt($('loginStatus'), 'Enviando solicitação...', 'warn');
    try {
      const { res, data } = await apiFetch('/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({ username, phone, email, password, company_code, planHint: signupPlanHint }),
      });
      if (!res.ok || !data.ok) {
        setSt($('loginStatus'), data.error || 'Não foi possível criar a conta.', 'err');
        return;
      }
      if ($('regPassword')) $('regPassword').value = '';
      if (data.authenticated || data.signupState === 'ready_for_pix') {
        setSt($('loginStatus'), data.message || 'Conta criada! Abrindo planos Pix...', 'ok');
        const me = await apiFetch('/v1/auth/me');
        if (me.res.ok && me.data?.authenticated) {
          setRegisterMode(false, false);
          await handleLoggedIn(me.data);
          toast('Conta criada! Escolha seu plano e pague no Pix para liberar na hora.', 'ok');
          return;
        }
      }
      showSignupProcessing('processing');
    } catch {
      setSt($('loginStatus'), 'Sem conexão com o servidor.', 'err');
    } finally {
      btn.disabled = false;
      setBtnLabel(btn, 'CRIAR CONTA');
    }
  });

  $('btnLoginKeySubmit')?.addEventListener('click', async () => {
    const apiKey = ($('loginApiKey')?.value || '').trim();
    const totpCode = ($('loginTotpCode')?.value || '').trim();
    if (!apiKey) {
      setSt($('loginStatus'), 'Cole sua API Key.', 'err');
      return;
    }
    const btn = $('btnLoginKeySubmit');
    btn.disabled = true;
    setBtnLabel(btn, 'Validando...');
    setSt($('loginStatus'), 'Validando chave...', 'warn');
    try {
      const { res, data } = await apiFetch('/v1/auth/login-key', {
        method: 'POST',
        body: JSON.stringify({ apiKey, totpCode }),
      });
      if (data.requires2fa) {
        if ($('login2faWrap')) $('login2faWrap').style.display = '';
        setSt($('loginStatus'), data.error || 'Digite o código 2FA para concluir.', res.ok ? 'warn' : 'err');
        $('loginTotpCode')?.focus();
        return;
      }
      if (!res.ok || !data.ok) {
        setSt($('loginStatus'), data.error || 'Chave recusada.', 'err');
        return;
      }
      $('loginApiKey').value = '';
      if ($('loginTotpCode')) $('loginTotpCode').value = '';
      const me = await apiFetch('/v1/auth/me');
      if (me.data?.authenticated) {
        await handleLoggedIn(me.data);
        if (!me.data?.user?.needsLoginSetup && !me.data?.accessLocked) toast('Acesso liberado.', 'ok');
      } else {
        setSt($('loginStatus'), 'Chave validada, mas o navegador bloqueou o cookie de sessão. Libere cookies para este site e tente de novo.', 'err');
      }
    } catch {
      setSt($('loginStatus'), 'Erro de rede.', 'err');
    } finally {
      btn.disabled = false;
      setBtnLabel(btn, 'ENTRAR');
    }
  });

  $('btnExitImpersonate')?.addEventListener('click', async () => {
    const { res } = await apiFetch('/v1/admin/impersonate/exit', { method: 'POST', body: '{}' });
    if (res.ok) {
      const me = await apiFetch('/v1/auth/me');
      if (me.data?.authenticated) await handleLoggedIn(me.data);
      toast('Você voltou para o workspace Admin.', 'ok');
    }
  });

  // ===== ACCOUNT MODAL =====
  function fillAccountModal() {
    const ws = authState.workspace || {};
    const u = authState.user || {};
    const q = authState.aiQuota || {};
    if ($('accPlanLine')) $('accPlanLine').textContent = quotaLine(authState.sendQuota, ws);
    if ($('accWsName')) $('accWsName').textContent = ws.name || '—';
    if ($('accEmail')) $('accEmail').textContent = u.email || '—';
    if ($('newEmailInput') && !$('newEmailInput').matches(':focus')) $('newEmailInput').value = u.email || '';
    if ($('accChannels')) {
      $('accChannels').textContent = isUnlimitedChips(ws.maxChannels)
        ? `${channelsCache.length || 1} / Ilimitado`
        : `${channelsCache.length || 1} / ${ws.maxChannels || 1} chip(s)`;
    }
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

  async function refresh2faModalUI() {
    const { res, data } = await apiFetch('/v1/auth/2fa/status');
    if (!res.ok || !data.ok) return;
    const on = Boolean(data.enabled);
    if ($('acc2faPill')) {
      $('acc2faPill').className = 'ai-pill ' + (on ? 'ok' : 'warn');
      $('acc2faPill').textContent = on ? `ativo (${data.backupRemaining || 0} backup)` : 'desativado';
    }
    if ($('btn2faStartSetup')) $('btn2faStartSetup').style.display = on ? 'none' : '';
    if ($('btn2faDisable')) $('btn2faDisable').style.display = on ? '' : 'none';
    if ($('acc2faSetupArea')) $('acc2faSetupArea').style.display = 'none';
  }

  function maybeOpenClaimLogin(meData) {
    const need = Boolean(meData?.user?.needsLoginSetup) && !meData?.impersonating?.active;
    if (!need) {
      $('claimLoginModal')?.classList.remove('open');
      return;
    }
    setSt($('claimLoginStatus'), '', '');
    $('claimLoginModal')?.classList.add('open');
    $('claimEmail')?.focus();
  }

  $('changeEmailForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = ($('newEmailInput')?.value || '').trim();
    if (!email || !email.includes('@')) {
      setSt($('changeEmailStatus'), 'Informe um e-mail válido.', 'err');
      return;
    }
    setSt($('changeEmailStatus'), 'Salvando...', 'warn');
    const { res, data } = await apiFetch('/v1/auth/update-email', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    if (res.ok && data.ok) {
      if (authState.user) authState.user.email = data.email;
      if ($('accEmail')) $('accEmail').textContent = data.email;
      setSt($('changeEmailStatus'), 'E-mail atualizado!', 'ok');
      toast('E-mail de login atualizado.', 'ok');
    } else {
      setSt($('changeEmailStatus'), data.error || 'Erro ao atualizar e-mail.', 'err');
    }
  });

  $('claimLoginForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = ($('claimEmail')?.value || '').trim();
    const password = $('claimPassword')?.value || '';
    const password2 = $('claimPassword2')?.value || '';
    if (!email || !password) {
      setSt($('claimLoginStatus'), 'Preencha usuário e senha.', 'err');
      return;
    }
    if (password.length < 6) {
      setSt($('claimLoginStatus'), 'A senha precisa ter ao menos 6 caracteres.', 'err');
      return;
    }
    if (password !== password2) {
      setSt($('claimLoginStatus'), 'As senhas não batem.', 'err');
      return;
    }
    const btn = $('btnClaimLogin');
    if (btn) btn.disabled = true;
    setSt($('claimLoginStatus'), 'Salvando...', 'warn');
    try {
      const { res, data } = await apiFetch('/v1/auth/claim-login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok || !data.ok) {
        setSt($('claimLoginStatus'), data.error || 'Não foi possível gravar.', 'err');
        return;
      }
      if ($('claimPassword')) $('claimPassword').value = '';
      if ($('claimPassword2')) $('claimPassword2').value = '';
      $('claimLoginModal')?.classList.remove('open');
      if (authState.user) {
        authState.user.email = data.user?.email || email;
        authState.user.needsLoginSetup = false;
        authState.user.loginClaimed = true;
      }
      fillAccountModal();
      if (authState.accessLocked) {
        switchPlanoSub('ambos');
        toast('Usuário gravado. Escolha um plano ou um pacote para liberar o disparo.', 'ok');
      } else {
        toast('Usuário gravado. Da próxima vez entre com usuário e senha.', 'ok');
      }
    } catch {
      setSt($('claimLoginStatus'), 'Sem conexão com o servidor.', 'err');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  function openAccountModal() {
    fillAccountModal();
    setSt($('changePassStatus'), '', '');
    setSt($('acc2faStatus'), '', '');
    if ($('acc2faBackupArea')) $('acc2faBackupArea').style.display = 'none';
    refresh2faModalUI();
    $('accountModal')?.classList.add('open');
  }
  function closeAccountModal() { $('accountModal')?.classList.remove('open'); }

  $('btn2faStartSetup')?.addEventListener('click', async () => {
    setSt($('acc2faStatus'), 'Gerando QR Code 2FA...', 'warn');
    const { res, data } = await apiFetch('/v1/auth/2fa/setup', { method: 'POST', body: '{}' });
    if (res.ok && data.ok) {
      if ($('acc2faQrImg')) $('acc2faQrImg').src = data.qrDataUrl;
      if ($('acc2faSecretText')) $('acc2faSecretText').textContent = data.secret;
      if ($('acc2faSetupArea')) $('acc2faSetupArea').style.display = '';
      if ($('acc2faVerifyCode')) { $('acc2faVerifyCode').value = ''; $('acc2faVerifyCode').focus(); }
      setSt($('acc2faStatus'), '', '');
    } else {
      setSt($('acc2faStatus'), data.error || 'Erro ao gerar 2FA.', 'err');
    }
  });

  $('btn2faCancelSetup')?.addEventListener('click', () => {
    if ($('acc2faSetupArea')) $('acc2faSetupArea').style.display = 'none';
  });

  $('btn2faConfirm')?.addEventListener('click', async () => {
    const code = ($('acc2faVerifyCode')?.value || '').trim();
    setSt($('acc2faStatus'), 'Validando código...', 'warn');
    const { res, data } = await apiFetch('/v1/auth/2fa/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    if (res.ok && data.ok) {
      if ($('acc2faSetupArea')) $('acc2faSetupArea').style.display = 'none';
      if ($('acc2faBackupArea')) $('acc2faBackupArea').style.display = '';
      if ($('acc2faBackupCodes')) $('acc2faBackupCodes').textContent = (data.backupCodes || []).join('   ');
      setSt($('acc2faStatus'), '2FA ativado com sucesso!', 'ok');
      toast('2FA TOTP ativado na sua conta.', 'ok');
      await refresh2faModalUI();
    } else {
      setSt($('acc2faStatus'), data.error || 'Código inválido.', 'err');
    }
  });

  $('btn2faDisable')?.addEventListener('click', async () => {
    const password = prompt('Confirme sua senha atual para desativar o 2FA:');
    if (!password) return;
    const code = prompt('Digite o código atual do autenticador (ou código de recuperação):');
    if (code === null || !String(code).trim()) {
      setSt($('acc2faStatus'), 'Cancelado — informe o código 2FA para desativar.', 'warn');
      return;
    }
    const { res, data } = await apiFetch('/v1/auth/2fa/disable', {
      method: 'POST',
      body: JSON.stringify({ password, code: String(code).trim() }),
    });
    if (res.ok && data.ok) {
      setSt($('acc2faStatus'), '2FA desativado.', '');
      toast('Autenticação 2FA desativada.');
      await refresh2faModalUI();
    } else {
      setSt($('acc2faStatus'), data.error || 'Falha ao desativar 2FA.', 'err');
    }
  });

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
  const CAMP_ROT_LS = 'dispatch_camp_rot_v1';
  let campRotState = { mode: 'alternate_1', batchSize: 10, jitter: true, excludedIds: [] };
  try {
    const savedRot = JSON.parse(localStorage.getItem(CAMP_ROT_LS) || 'null');
    if (savedRot && typeof savedRot === 'object') {
      if (['single', 'alternate_1', 'batch'].includes(savedRot.mode)) campRotState.mode = savedRot.mode;
      const bs = Math.round(Number(savedRot.batchSize || 10));
      if (Number.isFinite(bs) && bs >= 2 && bs <= 100) campRotState.batchSize = bs;
      if (typeof savedRot.jitter === 'boolean') campRotState.jitter = savedRot.jitter;
      if (Array.isArray(savedRot.excludedIds)) campRotState.excludedIds = savedRot.excludedIds.map(String);
    }
  } catch {}

  function persistCampRotState() {
    try { localStorage.setItem(CAMP_ROT_LS, JSON.stringify(campRotState)); } catch {}
  }

  function getSelectedRotationPoolIds() {
    const excluded = new Set(campRotState.excludedIds || []);
    return channelsCache
      .filter((c) => !excluded.has(c.id))
      .map((c) => c.id);
  }

  function syncCampRotationUI() {
    const mode = campRotState.mode;
    document.querySelectorAll('[data-rot-mode]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.rotMode === mode));
    });
    if ($('campSingleWrap')) $('campSingleWrap').style.display = mode === 'single' ? '' : 'none';
    if ($('campBatchWrap')) $('campBatchWrap').style.display = mode === 'batch' ? '' : 'none';
    if ($('campPoolWrap')) $('campPoolWrap').style.display = mode === 'single' ? 'none' : '';

    if ($('campBatchSize') && !$('campBatchSize').matches(':focus')) {
      $('campBatchSize').value = String(campRotState.batchSize);
    }
    if ($('campBatchJitter')) {
      $('campBatchJitter').checked = Boolean(campRotState.jitter);
    }
    document.querySelectorAll('[data-batch-preset]').forEach((b) => {
      b.classList.toggle('is-on', Number(b.dataset.batchPreset) === Number(campRotState.batchSize));
    });

    const poolIds = getSelectedRotationPoolIds();
    const summaryEl = $('campRotationSummary');
    if (summaryEl) {
      if (mode === 'single') {
        const selId = $('campChannelSelect')?.value || '';
        const ch = channelsCache.find((c) => c.id === selId);
        summaryEl.textContent = ch ? `Fixo: ${ch.label}` : '1 chip fixo';
      } else if (mode === 'batch') {
        const jTxt = campRotState.jitter ? ' (±2)' : '';
        summaryEl.textContent = `Bloco ${campRotState.batchSize}${jTxt} · ${poolIds.length} chip${poolIds.length === 1 ? '' : 's'}`;
      } else {
        summaryEl.textContent = `1 em 1 · ${poolIds.length} chip${poolIds.length === 1 ? '' : 's'}`;
      }
    }
  }

  function renderCampPoolList() {
    const box = $('campPoolList');
    if (!box) return;
    const excluded = new Set(campRotState.excludedIds || []);
    box.innerHTML = channelsCache.map((c) => {
      const checked = !excluded.has(c.id);
      const dotCls = c.ready ? 'ready' : c.hasQr || c.status === 'qr' || c.status === 'connecting' ? 'qr' : '';
      const num = c.me?.id ? String(c.me.id).split(':')[0].split('@')[0] : '';
      const stateTxt = c.ready ? 'online' : c.hasQr ? 'QR' : (c.status || 'off');
      return `<label class="camp-pool-chip${checked ? ' is-checked' : ''}${c.ready ? '' : ' is-offline'}">
        <input type="checkbox" data-pool-chip="${esc(c.id)}" ${checked ? 'checked' : ''} />
        <span class="wa-chip-dot ${dotCls}"></span>
        <span class="camp-pool-name">${esc(c.label)}</span>
        <span class="camp-pool-meta">${esc(num ? '···' + num.slice(-4) : stateTxt)}</span>
      </label>`;
    }).join('');
    box.querySelectorAll('[data-pool-chip]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const id = chk.dataset.poolChip;
        const ex = new Set(campRotState.excludedIds || []);
        if (chk.checked) ex.delete(id);
        else ex.add(id);
        // Prevent unchecking every single chip: keep at least 1 selected
        if (channelsCache.length > 0 && channelsCache.every((c) => ex.has(c.id))) {
          ex.delete(id);
          chk.checked = true;
          toast('Deixe ao menos 1 chip marcado no rodízio.', 'warn');
        }
        campRotState.excludedIds = Array.from(ex);
        chk.closest('.camp-pool-chip')?.classList.toggle('is-checked', chk.checked);
        persistCampRotState();
        syncCampRotationUI();
      });
    });
  }

  document.querySelectorAll('[data-rot-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      campRotState.mode = btn.dataset.rotMode || 'alternate_1';
      persistCampRotState();
      syncCampRotationUI();
    });
  });
  document.querySelectorAll('[data-batch-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const n = Math.max(2, Math.min(100, Math.round(Number(btn.dataset.batchPreset) || 10)));
      campRotState.batchSize = n;
      if ($('campBatchSize')) $('campBatchSize').value = String(n);
      persistCampRotState();
      syncCampRotationUI();
    });
  });
  $('campBatchSize')?.addEventListener('input', (e) => {
    const n = Math.max(2, Math.min(100, Math.round(Number(e.target.value) || 10)));
    campRotState.batchSize = n;
    persistCampRotState();
    syncCampRotationUI();
  });
  $('campBatchJitter')?.addEventListener('change', (e) => {
    campRotState.jitter = Boolean(e.target.checked);
    persistCampRotState();
    syncCampRotationUI();
  });
  $('campChannelSelect')?.addEventListener('change', () => {
    syncCampRotationUI();
  });
  $('btnSelectOnlinePool')?.addEventListener('click', () => {
    const onlineIds = new Set(channelsCache.filter((c) => c.ready).map((c) => c.id));
    if (!onlineIds.size) {
      campRotState.excludedIds = [];
      toast('Nenhum chip online agora — todos mantidos marcados.', 'warn');
    } else {
      campRotState.excludedIds = channelsCache.filter((c) => !onlineIds.has(c.id)).map((c) => c.id);
    }
    persistCampRotState();
    renderCampPoolList();
    syncCampRotationUI();
  });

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
      $('campChannelSelect').innerHTML = `<option value="">Padrão (chip principal)</option>` + opts;
      if (prev && prev !== 'rotate') $('campChannelSelect').value = prev;
    }
    if (showMulti) {
      renderCampPoolList();
      syncCampRotationUI();
    }
  }

  function renderWaChipsBar() {
    const bar = $('waChipsBar');
    if (!bar) return;
    const activeId = core()?.getSelectedChannelId() || channelsCache[0]?.id || '';
    const readyN = channelsCache.filter((c) => c.ready).length;
    const unlimitedChips = isUnlimitedChips(maxChannelsCache);
    if ($('waChipsQuotaLabel')) {
      $('waChipsQuotaLabel').textContent = unlimitedChips
        ? `Chips WhatsApp (${readyN} online · ${channelsCache.length} · ilimitado)`
        : `Chips WhatsApp (${readyN} online · ${channelsCache.length}/${maxChannelsCache})`;
    }
    const canAdd = unlimitedChips || channelsCache.length < maxChannelsCache;
    if ($('btnAddChip')) $('btnAddChip').style.display = canAdd ? '' : 'none';
    if ($('newChipLabel')) $('newChipLabel').style.display = canAdd ? '' : 'none';

    bar.innerHTML = channelsCache.map((c) => {
      const dotCls = c.ready ? 'ready' : c.hasQr || c.status === 'qr' || c.status === 'reconnecting' || c.status === 'connecting' ? 'qr' : c.status === 'error' ? 'err' : '';
      const num = c.me?.id ? String(c.me.id).split(':')[0].split('@')[0] : '';
      return `<button class="wa-chip-btn" type="button" role="tab" data-wa-chip="${esc(c.id)}" aria-selected="${String(c.id === activeId)}">
        <span class="wa-chip-dot ${dotCls}"></span>
        <span>${esc(c.label)}${c.isDefault ? ' ' : ''}${num ? ' · ' + esc(num.slice(-4)) : ''}</span>
      </button>`;
    }).join('');

    const activeCh = channelsCache.find((c) => c.id === activeId);
    if ($('btnSetDefaultChip')) {
      $('btnSetDefaultChip').style.display = activeCh && !activeCh.isDefault && channelsCache.length > 1 ? '' : 'none';
    }
    if ($('btnDeleteChip')) {
      $('btnDeleteChip').style.display = activeCh && channelsCache.length > 1 && activeCh.id !== 'ch_admin_main' ? '' : 'none';
    }
    if (activeCh) {
      if ($('chipDailyLimit') && !$('chipDailyLimit').matches(':focus')) $('chipDailyLimit').value = String(activeCh.dailyLimit || 0);
      if ($('chipBreakerMax') && !$('chipBreakerMax').matches(':focus')) $('chipBreakerMax').value = String(activeCh.circuitBreakerMax || 5);
      if ($('chipWarmupToggle')) $('chipWarmupToggle').checked = Boolean(activeCh.warmupEnabled);
      if ($('chipWarmupPill')) {
        $('chipWarmupPill').style.display = activeCh.warmupEnabled ? '' : 'none';
        $('chipWarmupPill').textContent = activeCh.warmupEnabled ? `Dia ${activeCh.warmupDay || 1} · teto ${activeCh.warmupDailyCap || 20}/dia` : '';
      }
      if ($('chipProxyPill')) {
        $('chipProxyPill').style.display = activeCh.proxyActive ? '' : 'none';
        $('chipProxyPill').textContent = activeCh.proxyActive ? `PROXY: ${activeCh.proxyMasked || 'ATIVO'}` : '';
      }
      if ($('chipProxyUrl') && !$('chipProxyUrl').matches(':focus') && !$('chipProxyUrl').dataset.dirty) {
        $('chipProxyUrl').value = '';
        $('chipProxyUrl').placeholder = activeCh.proxyActive
          ? `Ativo (${activeCh.proxyMasked}) · digite novo ou "limpar"`
          : 'Ex.: socks5://usuario:senha@ip:porta (vazio = IP direto)';
      }
      if ($('chipUsageSummary')) {
        const effLim = activeCh.effectiveDailyLimit > 0 ? activeCh.effectiveDailyLimit : activeCh.dailyLimit;
        const limTxt = effLim > 0 ? String(effLim) : '∞';
        $('chipUsageSummary').textContent = `${activeCh.sentToday || 0} / ${limTxt} · ${activeCh.consecutiveFails || 0} falha(s)`;
      }
      if ($('chipHealthPill')) {
        const hs = activeCh.healthState || 'healthy';
        $('chipHealthPill').className = 'ai-pill ' + (hs === 'healthy' ? 'ok' : 'warn');
        $('chipHealthPill').textContent = hs === 'circuit_open' ? 'pausa proteção' : hs === 'daily_cap' ? 'teto atingido' : 'saudável';
      }
      if ($('btnResetChipHealth')) {
        $('btnResetChipHealth').style.display = (activeCh.circuitOpen || activeCh.consecutiveFails > 0) ? '' : 'none';
      }
      renderChipThermometer(activeCh);
    }
    renderChannelSelectors();
  }

  function renderChipThermometer(ch) {
    const th = ch?.thermometer;
    if (!th || !$('chipThermoBadge')) return;
    const tier = th.tier || 'frio';
    $('chipThermoBadge').className = `thermo-tier is-${tier}`;
    $('chipThermoBadge').textContent = th.analyzed ? th.tierLabel : `${th.tierLabel} (prévia)`;
    if ($('chipThermoScore')) $('chipThermoScore').textContent = `${th.score}/100`;
    if ($('chipThermoFill')) {
      $('chipThermoFill').style.width = `${Math.max(6, Math.min(100, th.score))}%`;
      $('chipThermoFill').style.background =
        tier === 'quente' ? '#22c55e' : tier === 'morno' ? '#f59e0b' : tier === 'em_risco' ? '#ef4444' : '#38bdf8';
    }
    if ($('chipThermoMeta')) {
      $('chipThermoMeta').textContent = th.analyzed && th.analyzedAt
        ? `Lido em ${fmtT(th.analyzedAt)} · precisão estimada 75%-85%`
        : 'Estimativa inicial · clique em Analisar chip com o QR conectado';
    }
    if ($('thStatAge')) {
      $('thStatAge').textContent = th.apparentAgeDays >= 30
        ? `${Math.round(th.apparentAgeDays / 30)} mês(es)`
        : `${th.apparentAgeDays || 0} dia(s)`;
    }
    if ($('thStatGroups')) {
      $('thStatGroups').textContent = th.groupsCount !== null && th.groupsCount !== undefined ? String(th.groupsCount) : '--';
    }
    if ($('thStatProfile')) {
      if (th.hasAvatar === null || th.hasAvatar === undefined) {
        $('thStatProfile').textContent = '--';
      } else {
        const parts = [];
        parts.push(th.hasAvatar ? 'Foto OK' : 'Sem foto');
        if (th.isBusiness) parts.push('Business');
        $('thStatProfile').textContent = parts.join(' · ');
      }
    }
    if ($('thStatReplies')) {
      $('thStatReplies').textContent = `${th.replies7d || 0} (${th.replyRate7d || 0}%)`;
    }
    if ($('chipThermoReasons')) {
      const items = [
        ...(th.reasons || []).map((r) => `<li>+ ${esc(r)}</li>`),
        ...(th.warnings || []).map((w) => `<li class="is-warn">! ${esc(w)}</li>`),
      ];
      $('chipThermoReasons').innerHTML = items.slice(0, 6).join('');
    }
    if ($('chipThermoRecLine') && th.recommended) {
      const r = th.recommended;
      $('chipThermoRecLine').textContent =
        `Ritmo seguro sugerido: até ${r.dailyLimit}/dia · intervalo mín. ${r.minIntervalSec}s · pausa de ${r.batchRestSec}s a cada ${r.batchEvery} envios.`;
    }
  }

  async function runChipAnalysis(applyRecommended = false) {
    const id = core()?.getSelectedChannelId() || channelsCache[0]?.id;
    if (!id) return;
    const btn = applyRecommended ? $('btnApplyChipRec') : $('btnAnalyzeChip');
    if (btn) btn.disabled = true;
    setSt($('chipLimitsStatus'), applyRecommended ? 'Analisando chip e aplicando ritmo seguro...' : 'Lendo sinais reais do chip...', 'warn');
    try {
      const { res, data } = await apiFetch(`/v1/whatsapp/channels/${encodeURIComponent(id)}/analyze`, {
        method: 'POST',
        body: JSON.stringify({ applyRecommended }),
      });
      if (res.ok && data.ok) {
        channelsCache = data.channels || channelsCache;
        renderWaChipsBar();
        const th = data.channel?.thermometer;
        const msg = applyRecommended
          ? `Chip ${th?.tierLabel || ''} (${th?.score || 0}/100) — teto seguro aplicado (${th?.recommended?.dailyLimit || 0}/dia).`
          : `Leitura concluída: ${th?.tierLabel || ''} (${th?.score || 0}/100).`;
        setSt($('chipLimitsStatus'), msg, 'ok');
        toast(msg, 'ok');
      } else {
        setSt($('chipLimitsStatus'), data.error || 'Não foi possível analisar o chip agora.', 'err');
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  $('btnAnalyzeChip')?.addEventListener('click', () => runChipAnalysis(false));
  $('btnApplyChipRec')?.addEventListener('click', () => runChipAnalysis(true));

  $('chipProxyUrl')?.addEventListener('input', () => {
    if ($('chipProxyUrl')) $('chipProxyUrl').dataset.dirty = '1';
  });

  $('btnSendSelfTest')?.addEventListener('click', async () => {
    const id = core()?.getSelectedChannelId() || channelsCache[0]?.id || '';
    const btn = $('btnSendSelfTest');
    if (btn) btn.disabled = true;
    setSt($('selfTestStatus'), 'Enviando 1 mensagem de teste pro seu WhatsApp...', 'warn');
    try {
      const { res, data } = await apiFetch('/v1/whatsapp/test-self', {
        method: 'POST',
        body: JSON.stringify({ channelId: id }),
      });
      if (res.ok && data.ok) {
        setSt($('selfTestStatus'), data.message || 'Teste enviado!', 'ok');
        toast('Teste enviado para seu WhatsApp!', 'ok');
      } else {
        setSt($('selfTestStatus'), data.error || 'Não foi possível enviar o teste.', 'err');
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $('btnSaveChipLimits')?.addEventListener('click', async () => {
    const id = core()?.getSelectedChannelId() || channelsCache[0]?.id;
    if (!id) return;
    setSt($('chipLimitsStatus'), 'Salvando...', 'warn');
    const proxyInp = $('chipProxyUrl');
    const rawProxy = (proxyInp?.value || '').trim();
    const proxyPayload = proxyInp?.dataset.dirty
      ? (/^(limpar|remover|off|none|direto)$/i.test(rawProxy) ? '' : rawProxy)
      : '__KEEP__';
    const { res, data } = await apiFetch(`/v1/whatsapp/channels/${encodeURIComponent(id)}/settings`, {
      method: 'PATCH',
      body: JSON.stringify({
        dailyLimit: Number($('chipDailyLimit')?.value || 0),
        circuitBreakerMax: Number($('chipBreakerMax')?.value || 5),
        warmupEnabled: Boolean($('chipWarmupToggle')?.checked),
        proxyUrl: proxyPayload,
      }),
    });
    if (res.ok && data.ok) {
      if (proxyInp) { delete proxyInp.dataset.dirty; proxyInp.value = ''; }
      channelsCache = data.channels || channelsCache;
      renderWaChipsBar();
      setSt($('chipLimitsStatus'), data.proxyRestarted ? 'Salvo e chip reconectando via proxy.' : 'Proteção salva.', 'ok');
      toast(data.proxyRestarted ? 'Proxy aplicado — chip reiniciado.' : 'Proteção do chip atualizada.', 'ok');
    } else {
      setSt($('chipLimitsStatus'), data.error || 'Erro ao salvar.', 'err');
    }
  });

  $('btnResetChipHealth')?.addEventListener('click', async () => {
    const id = core()?.getSelectedChannelId() || channelsCache[0]?.id;
    if (!id) return;
    const { res, data } = await apiFetch(`/v1/whatsapp/channels/${encodeURIComponent(id)}/settings`, {
      method: 'PATCH',
      body: JSON.stringify({ resetHealth: true }),
    });
    if (res.ok && data.ok) {
      channelsCache = data.channels || channelsCache;
      renderWaChipsBar();
      toast('Chip reativado e contador zerado.', 'ok');
    }
  });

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

  // ===== OVERVIEW / PLANEJAMENTO, ROI, REPLIES & AUDIT =====
  function fmtBrl(n) {
    try {
      return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(Number(n || 0));
    } catch {
      return `R$ ${Number(n || 0).toFixed(0)}`;
    }
  }

  async function loadOverview() {
    const { res, data } = await apiFetch(`/v1/overview?days=${overviewDays}`);
    if (!res.ok || !data.ok) return;
    if ($('ovKpiSent')) $('ovKpiSent').textContent = String(data.periodOk || 0);
    if ($('ovKpiRate')) $('ovKpiRate').textContent = `${data.deliveryRate ?? 100}% entrega (${data.periodFail || 0} falha)`;
    if ($('ovKpiRev')) $('ovKpiRev').textContent = fmtBrl(data.recoveredRevenue || 0);
    if ($('ovKpiRecCount')) $('ovKpiRecCount').textContent = `${data.recoveredCount || 0} venda(s) atribuída(s)`;
    if ($('ovKpiReplies')) $('ovKpiReplies').textContent = `${data.repliesCount || 0} / ${data.autoStopsCount || 0}`;
    if ($('ovKpiOptouts')) $('ovKpiOptouts').textContent = `${data.optoutsCount || 0} auto opt-out`;
    if ($('ovKpiQuota')) {
      const sq = data.sendQuota || {};
      const ciclo = sq.cycle === 'daily' ? 'hoje' : (sq.cycle === 'weekly' ? 'na semana' : 'no mês');
      if ($('ovKpiQuotaLabel')) $('ovKpiQuotaLabel').textContent = sq.unlimited ? 'Plano' : `Restam ${ciclo}`;
      $('ovKpiQuota').textContent = sq.unlimited ? '∞' : String(sq.totalRemaining ?? sq.remaining ?? 0);
      if ($('ovKpiToday')) {
        $('ovKpiToday').textContent = sq.unlimited
          ? `${data.todayOk || 0} OK hoje`
          : `${sq.used || 0}/${sq.limit || 0} · crédito ${sq.credits || 0}`;
      }
    } else if ($('ovKpiToday')) {
      $('ovKpiToday').textContent = `${data.todayOk || 0} OK hoje`;
    }
    if ($('ovChartLegend')) $('ovChartLegend').textContent = overviewDays === 1 ? 'hoje' : `últimos ${overviewDays} dias`;

    const chart = $('ovDailyChart');
    if (chart && Array.isArray(data.dailySeries)) {
      const series = data.dailySeries.slice(-14);
      const maxVal = Math.max(1, ...series.map((d) => (d.ok || 0) + (d.fail || 0)));
      chart.innerHTML = series.map((d) => {
        const tot = (d.ok || 0) + (d.fail || 0);
        const okPct = Math.round(((d.ok || 0) / maxVal) * 100);
        const failPct = Math.round(((d.fail || 0) / maxVal) * 100);
        return `
          <div class="ov-bar-col" title="${esc(d.label)}: ${d.ok} OK · ${d.fail} falhas · ${d.recovered} recuperações (${fmtBrl(d.revenue)})">
            <span class="ov-bar-val">${tot > 0 ? tot : ''}</span>
            <div class="ov-bar-stack">
              ${d.fail > 0 ? `<div class="ov-bar-fail" style="height:${Math.max(4, failPct)}%"></div>` : ''}
              <div class="ov-bar-ok" style="height:${d.ok > 0 ? Math.max(6, okPct) : 2}%"></div>
            </div>
            <span class="ov-bar-lbl">${esc(d.label)}</span>
          </div>`;
      }).join('');
    }

    const chipsBox = $('ovChipsHealth');
    if (chipsBox && Array.isArray(data.channels)) {
      if (!data.channels.length) {
        chipsBox.innerHTML = '<div class="stage-feed-empty">Nenhum chip WhatsApp cadastrado.</div>';
      } else {
        chipsBox.innerHTML = data.channels.map((c) => {
          const lim = Number(c.dailyLimit || 0);
          const pct = lim > 0 ? Math.min(100, Math.round(((c.sentToday || 0) / lim) * 100)) : 0;
          const barCls = c.circuitOpen || pct >= 100 ? 'err' : pct >= 80 ? 'warn' : '';
          const tagCls = c.circuitOpen ? 'err' : c.capReached ? 'warn' : c.ready ? 'ok' : '';
          const tagTxt = c.circuitOpen ? 'PAUSA PROTEÇÃO' : c.capReached ? 'TETO DIÁRIO' : c.ready ? 'ONLINE' : String(c.status || 'OFFLINE').toUpperCase();
          return `
            <div class="item-row${c.circuitOpen ? ' is-danger' : ''}">
              <div class="item-row-main">
                <div class="item-row-title">
                  <span>${esc(c.label)}</span>
                  <span class="mini-tag ${tagCls}">${esc(tagTxt)}</span>
                  <span class="mini-tag">Hoje: ${c.sentToday || 0}/${lim > 0 ? lim : '∞'}</span>
                  ${c.consecutiveFails > 0 ? `<span class="mini-tag warn">${c.consecutiveFails} falha(s) seg.</span>` : ''}
                </div>
                ${lim > 0 ? `<div class="chip-meter-track"><div class="chip-meter-fill ${barCls}" style="width:${pct}%"></div></div>` : ''}
              </div>
            </div>`;
        }).join('');
      }
    }

    const upBox = $('ovUpcomingList');
    const upCamps = data.upcomingCampaigns || [];
    const upWhs = data.upcomingWebhooks || [];
    const totalSched = upCamps.length + upWhs.length;
    if ($('ovSchedCount')) $('ovSchedCount').textContent = `${totalSched} ativo(s)/agendado(s)`;
    if (upBox) {
      if (!totalSched) {
        upBox.innerHTML = '<div class="stage-feed-empty">Nenhuma campanha ou cadência agendada no momento.</div>';
      } else {
        const rows = [];
        upCamps.forEach((c) => {
          rows.push(`
            <div class="item-row">
              <div class="item-row-main">
                <div class="item-row-title">
                  <span>Campanha Fila (${c.index}/${c.total})</span>
                  <span class="mini-tag warn">${esc(c.status.toUpperCase())}</span>
                </div>
                <div class="item-row-meta">${c.scheduledStartAt && c.status === 'scheduled' ? 'Inicia em ' + esc(fmtT(c.scheduledStartAt)) : 'Iniciada ' + esc(fmtT(c.startedAt))} · OK ${c.sent} / Falha ${c.failed}</div>
              </div>
            </div>`);
        });
        upWhs.forEach((w) => {
          rows.push(`
            <div class="item-row">
              <div class="item-row-main">
                <div class="item-row-title">
                  <span>${esc(w.name || 'Lead')}</span>
                  <span class="mono" style="font-size:0.72rem;color:var(--ink-2)">+${esc(w.phone)}</span>
                  <span class="mini-tag">${esc(w.occasion)}</span>
                  ${w.stepTotal > 1 ? `<span class="mini-tag warn">Etapa ${w.stepIndex}/${w.stepTotal}</span>` : ''}
                </div>
                <div class="item-row-meta">${esc(w.source)}${w.amount ? ' · ' + esc(w.amount) : ''} · Dispara ${esc(fmtT(w.scheduledFor))}</div>
              </div>
            </div>`);
        });
        upBox.innerHTML = rows.join('');
      }
    }
  }

  async function loadReplies() {
    const { res, data } = await apiFetch('/v1/replies?limit=30');
    if (!res.ok || !data.ok) return;
    const box = $('ovRepliesList');
    if (!box) return;
    const items = data.items || [];
    if (!items.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhuma resposta capturada ainda. Quem responder pausa a cadência; quem escrever SAIR/PARAR vai pra Blacklist.</div>';
      return;
    }
    const actMap = {
      auto_optout: { txt: 'AUTO OPT-OUT', cls: 'err' },
      stopped_cadence: { txt: 'AUTO-STOP CADÊNCIA', cls: 'ok' },
      chatbot_scheduled: { txt: 'CHATBOT IA', cls: 'ok' },
      payment_claim: { txt: 'ALEGOU PAGO', cls: 'warn' },
      payment_confirmed: { txt: 'PAGO CONFIRMADO', cls: 'ok' },
      replied: { txt: 'RESPONDEU', cls: '' },
    };
    box.innerHTML = items.map((r) => {
      const a = actMap[r.actionTaken] || { txt: r.actionTaken, cls: '' };
      return `
        <div class="item-row${r.actionTaken === 'auto_optout' ? ' is-danger' : ''}">
          <div class="item-row-main">
            <div class="item-row-title">
              <span>${esc(r.pushName || 'Lead')}</span>
              <span class="mono" style="font-size:0.72rem;color:var(--ink-2)">+${esc(r.phone)}</span>
              <span class="mini-tag ${a.cls}">${esc(a.txt)}</span>
            </div>
            <div class="item-row-meta">"${esc(r.text)}" · ${esc(fmtT(r.createdAt))}</div>
          </div>
        </div>`;
    }).join('');
  }

  async function loadAuditLogs() {
    const { res, data } = await apiFetch('/v1/audit?limit=40');
    if (!res.ok || !data.ok) return;
    const items = data.items || [];
    if ($('ovAuditCount')) $('ovAuditCount').textContent = String(items.length);
    const box = $('ovAuditList');
    if (!box) return;
    if (!items.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhuma ação auditada ainda.</div>';
      return;
    }
    box.innerHTML = items.map((a) => `
      <div class="item-row">
        <div class="item-row-main">
          <div class="item-row-title">
            <span class="mini-tag">${esc(a.action)}</span>
            <span>${esc(a.target || '—')}</span>
          </div>
          <div class="item-row-meta">${esc(a.actorEmail || 'sistema')} · ${esc(a.detail)} · ${esc(fmtT(a.at))}</div>
        </div>
      </div>`).join('');
  }

  document.querySelectorAll('[data-ov-days]').forEach((btn) => {
    btn.addEventListener('click', () => {
      overviewDays = Number(btn.dataset.ovDays || 7);
      document.querySelectorAll('[data-ov-days]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      loadOverview();
    });
  });

  $('btnReloadOverview')?.addEventListener('click', () => {
    Promise.all([loadOverview(), loadReplies(), loadAuditLogs()]);
    toast('Visão geral atualizada.', 'ok');
  });
  $('btnOvOpenCanal')?.addEventListener('click', () => core()?.switchTab('canal'));
  $('tab-visao')?.addEventListener('click', () => {
    loadOverview();
    loadReplies();
    loadAuditLogs();
  });

  $('btnSimReply')?.addEventListener('click', async () => {
    const phone = ($('simReplyPhone')?.value || '').trim();
    const text = ($('simReplyText')?.value || '').trim();
    if (!phone || !text) { toast('Informe número e texto.', 'err'); return; }
    const { res, data } = await apiFetch('/v1/whatsapp/simulate-reply', {
      method: 'POST',
      body: JSON.stringify({ phone, text }),
    });
    if (res.ok && data.ok) {
      toast(`Resposta processada: ${data.actionTaken} (${data.canceled || 0} agendamento(s) cancelado(s)).`, 'ok');
      await Promise.all([loadOverview(), loadReplies(), loadBlacklist(), loadWebhookEvents()]);
    } else {
      toast(data.error || 'Erro ao simular resposta.', 'err');
    }
  });

  // ===== UNIVERSAL WEBHOOK & AUTO-RECOVERY =====
  function renderPlatformGuides() {
    const bar = $('whPlatformBar');
    const note = $('whPlatformGuide');
    if (!bar || !note) return;
    const isAdminOwner = authState.user?.role === 'admin' && !authState.impersonating?.active;
    const platforms = [
      { id: 'kiwify', label: 'Kiwify' },
      { id: 'hotmart', label: 'Hotmart' },
      { id: 'kirvano', label: 'Kirvano' },
      { id: 'cakto', label: 'Cakto' },
      { id: 'cartpanda', label: 'Cartpanda' },
      { id: 'perfectpay', label: 'PerfectPay' },
      { id: 'vega', label: 'Vega' },
      { id: 'appmax', label: 'Appmax' },
      { id: 'ticto', label: 'Ticto' },
      { id: 'eduzz', label: 'Eduzz / Braip / +5' },
      { id: 'shopify', label: 'Shopify / Yampi / Woo' },
      { id: 'asaas', label: 'Asaas / Pagar.me / Pix' },
      { id: 'utmify', label: 'UTMify' },
      ...(isAdminOwner ? [{ id: 'noctra', label: 'Noctra' }] : []),
      { id: 'generic', label: 'Qualquer Gateway / n8n' },
    ];
    if (!isAdminOwner && activePlatformGuide === 'noctra') activePlatformGuide = '';
    bar.innerHTML = platforms.map((p) =>
      `<button class="occ-chip" type="button" data-wh-plat="${p.id}" aria-selected="${String(p.id === activePlatformGuide)}">${p.label}</button>`
    ).join('');
    note.innerHTML = activePlatformGuide
      ? (PLATFORM_GUIDES[activePlatformGuide] || PLATFORM_GUIDES.generic)
      : 'Nenhuma plataforma escolhida. Escolha onde vai plugar. A URL acima recebe o lead.';
  }

  $('whPlatformBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-wh-plat]');
    if (!btn) return;
    activePlatformGuide = btn.dataset.whPlat;
    renderPlatformGuides();
  });

  $('whCadenceToggle')?.addEventListener('change', () => {
    if ($('whCadenceStepsBox')) $('whCadenceStepsBox').style.display = $('whCadenceToggle').checked ? '' : 'none';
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
    if ($('whStopOnReplyToggle')) $('whStopOnReplyToggle').checked = data.webhookStopOnReply !== false;
    if ($('whAutoOptoutToggle')) $('whAutoOptoutToggle').checked = data.autoOptoutEnabled !== false;
    if ($('whOptoutKeywords') && data.autoOptoutKeywords !== undefined) $('whOptoutKeywords').value = data.autoOptoutKeywords;

    const cad = data.cadence || { enabled: false, steps: [] };
    if ($('whCadenceToggle')) $('whCadenceToggle').checked = Boolean(cad.enabled);
    if ($('whCadenceStepsBox')) $('whCadenceStepsBox').style.display = cad.enabled ? '' : 'none';
    (cad.steps || []).slice(0, 3).forEach((s, i) => {
      if ($(`cadDelay${i}`)) $(`cadDelay${i}`).value = String(s.delayMin || (i === 0 ? 15 : i === 1 ? 360 : 1440));
      if ($(`cadMsg${i}`)) $(`cadMsg${i}`).value = s.message || '';
      if ($(`cadEn${i}`)) $(`cadEn${i}`).checked = Boolean(s.enabled);
      if ($(`cadMedia${i}`)) $(`cadMedia${i}`).value = s.mediaId || '';
    });

    if ($('whModeSummary')) {
      const cadTag = cad.enabled ? ` · Cadência ${(cad.steps || []).filter((x) => x.enabled).length}x` : '';
      const voiceTag = data.voice?.enabled ? ' · Áudio PTT' : '';
      const utmTag = data.trackingOutbound?.utmifyEnabled ? ' · UTMify' : '';
      $('whModeSummary').textContent = data.webhookAutoEnabled
        ? `Automático (${data.webhookDelayMin}min · ${data.webhookWindowStart}–${data.webhookWindowEnd}${cadTag}${voiceTag}${utmTag})`
        : `Bandeja manual${utmTag}`;
    }

    // Tracking Outbound (UTMify + Custom Postback)
    const trk = data.trackingOutbound || {};
    if ($('whUtmifyToggle')) $('whUtmifyToggle').checked = Boolean(trk.utmifyEnabled);
    if ($('whUtmifyToken')) $('whUtmifyToken').value = '';
    if ($('whUtmifyTokenHint')) {
      $('whUtmifyTokenHint').textContent = trk.utmifyTokenSet ? `salvo (${trk.utmifyTokenMasked || '****'})` : 'sem token';
    }
    if ($('whUtmifyPlatform')) $('whUtmifyPlatform').value = trk.utmifyPlatform || 'Dispatch';
    if ($('whPostbackToggle')) $('whPostbackToggle').checked = Boolean(trk.postbackEnabled);
    if ($('whPostbackUrl')) $('whPostbackUrl').value = trk.postbackUrl || '';
    if ($('whPostbackSecret')) $('whPostbackSecret').value = '';
    if ($('whOutPaid')) $('whOutPaid').checked = trk.sendOnPaid !== false;
    if ($('whOutPending')) $('whOutPending').checked = Boolean(trk.sendOnPending);
    if ($('whOutRefund')) $('whOutRefund').checked = trk.sendOnRefund !== false;
    if ($('whOutRecovery')) $('whOutRecovery').checked = trk.sendOnRecoverySent !== false;
    if ($('whOutStatus') && trk.stats?.lastAt) {
      const stTxt = `${trk.stats.lastTarget || 'tracking'}: ${trk.stats.lastOk ? `OK (${trk.stats.lastStatus})` : `Erro (${trk.stats.lastError || trk.stats.lastStatus})`} · ${trk.stats.sentCount || 0} enviados`;
      setSt($('whOutStatus'), stTxt, trk.stats.lastOk ? 'ok' : 'err');
    }

    // Advanced FieldMap
    const fm = data.fieldMap || {};
    if ($('whMapPhone')) $('whMapPhone').value = fm.phonePath || '';
    if ($('whMapName')) $('whMapName').value = fm.namePath || '';
    if ($('whMapEvent')) $('whMapEvent').value = fm.eventPath || '';
    if ($('whMapAmount')) $('whMapAmount').value = fm.amountPath || '';
    if ($('whMapProduct')) $('whMapProduct').value = fm.productPath || '';
    if ($('whMapLink')) $('whMapLink').value = fm.linkPath || '';
    if ($('whMapPix')) $('whMapPix').value = fm.pixPath || '';
    if ($('whMapCents')) $('whMapCents').checked = Boolean(fm.amountInCents);

    window.DispatchVoice?.applyWebhookVoiceConfig?.(data.voice);
    if ($('tabWebhookDot')) $('tabWebhookDot').classList.toggle('show', !!data.webhookAutoEnabled);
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
    const cadence = {
      enabled: Boolean($('whCadenceToggle')?.checked),
      steps: [0, 1, 2].map((i) => ({
        enabled: i === 0 ? true : Boolean($(`cadEn${i}`)?.checked),
        delayMin: Number($(`cadDelay${i}`)?.value || (i === 0 ? 15 : i === 1 ? 360 : 1440)),
        message: $(`cadMsg${i}`)?.value || '',
        mediaId: $(`cadMedia${i}`)?.value || '',
      })),
    };
    const trackingOutbound = {
      utmifyEnabled: Boolean($('whUtmifyToggle')?.checked),
      utmifyToken: ($('whUtmifyToken')?.value || '').trim(),
      utmifyPlatform: ($('whUtmifyPlatform')?.value || 'Dispatch').trim(),
      postbackEnabled: Boolean($('whPostbackToggle')?.checked),
      postbackUrl: ($('whPostbackUrl')?.value || '').trim(),
      postbackSecret: ($('whPostbackSecret')?.value || '').trim(),
      sendOnPaid: Boolean($('whOutPaid')?.checked),
      sendOnPending: Boolean($('whOutPending')?.checked),
      sendOnRefund: Boolean($('whOutRefund')?.checked),
      sendOnRecoverySent: Boolean($('whOutRecovery')?.checked),
    };
    const fieldMap = {
      phonePath: ($('whMapPhone')?.value || '').trim(),
      namePath: ($('whMapName')?.value || '').trim(),
      eventPath: ($('whMapEvent')?.value || '').trim(),
      amountPath: ($('whMapAmount')?.value || '').trim(),
      productPath: ($('whMapProduct')?.value || '').trim(),
      linkPath: ($('whMapLink')?.value || '').trim(),
      pixPath: ($('whMapPix')?.value || '').trim(),
      amountInCents: Boolean($('whMapCents')?.checked),
    };
    const { res, data } = await apiFetch('/v1/webhooks/config', {
      method: 'POST',
      body: JSON.stringify({
        webhookAutoEnabled: !!$('whAutoToggle')?.checked,
        webhookAutoPosVenda: !!$('whPosVendaToggle')?.checked,
        webhookDelayMin: Number($('whDelayMin')?.value || 15),
        webhookWindowStart: $('whWinStart')?.value || '08:00',
        webhookWindowEnd: $('whWinEnd')?.value || '21:00',
        webhookAiEnabled: !!$('whAiToggle')?.checked,
        webhookStopOnReply: !!$('whStopOnReplyToggle')?.checked,
        autoOptoutEnabled: !!$('whAutoOptoutToggle')?.checked,
        autoOptoutKeywords: ($('whOptoutKeywords')?.value || '').trim(),
        cadence,
        voice: window.DispatchVoice?.getWebhookVoiceOptions?.() || { enabled: false },
        trackingOutbound,
        fieldMap,
      }),
    });
    if (res.ok && data.ok) {
      whConfigCache = data;
      setSt($('whCfgStatus'), 'Regras e cadência salvas na VPS.', 'ok');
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
      canceled_reply: { txt: 'AUTO-STOP (RESPONDEU)', cls: 'ok' },
      canceled_optout: { txt: 'AUTO OPT-OUT', cls: 'err' },
      canceled_manual: { txt: 'CANCELADO', cls: '' },
      skipped_blacklist: { txt: 'BLACKLIST', cls: 'err' },
      skipped_cooldown: { txt: 'COOLDOWN', cls: '' },
      failed: { txt: 'FALHA', cls: 'err' },
    };
    box.innerHTML = events.map((ev) => {
      const st = statusMap[ev.status] || { txt: ev.status, cls: '' };
      const canCancel = ev.status === 'inbox' || ev.status === 'scheduled';
      const stepTag = ev.stepTotal > 1 ? `<span class="mini-tag warn">Etapa ${ev.stepIndex}/${ev.stepTotal}</span>` : '';
      const roiTag = ev.attributedRevenue > 0 ? `<span class="mini-tag ok">ROI ${esc(fmtBrl(ev.attributedRevenue))}</span>` : '';
      return `
        <div class="item-row${ev.status === 'failed' || ev.status === 'skipped_blacklist' || ev.status === 'canceled_optout' ? ' is-danger' : ''}">
          <div class="item-row-main">
            <div class="item-row-title">
              <span>${esc(ev.name || 'Sem nome')}</span>
              <span class="mono" style="font-size:0.74rem;color:var(--ink-2)">+${esc(ev.phone)}</span>
              <span class="mini-tag">${esc(ev.source)}</span>
              <span class="mini-tag">${esc(ev.occasion)}</span>
              ${stepTag}
              ${roiTag}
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

  $('btnTestTrackingOut')?.addEventListener('click', async () => {
    setSt($('whOutStatus'), 'Enviando teste (isTest: true)...', 'warn');
    const { res, data } = await apiFetch('/v1/webhooks/tracking-outbound/test', { method: 'POST', body: '{}' });
    if (res.ok && data.ok) {
      const summary = (data.results || []).map((r) => `${r.target}: ${r.ok ? `OK (${r.status})` : `ERRO (${r.error || r.status})`}`).join(' · ');
      setSt($('whOutStatus'), summary || 'Teste enviado com sucesso!', 'ok');
      toast('Teste de Tracking enviado!', 'ok');
    } else {
      const summary = (data.results || []).map((r) => `${r.target}: ${r.error || `HTTP ${r.status}`}`).join(' · ');
      setSt($('whOutStatus'), data.error || summary || 'Falha no teste.', 'err');
    }
  });

  $('btnTestWhJson')?.addEventListener('click', async () => {
    const raw = ($('whTestJsonInput')?.value || '').trim();
    if (!raw) {
      setSt($('whTestJsonResult'), 'Cole um JSON de exemplo acima primeiro.', 'err');
      return;
    }
    setSt($('whTestJsonResult'), 'Analisando JSON...', 'warn');
    const fieldMap = {
      phonePath: ($('whMapPhone')?.value || '').trim(),
      namePath: ($('whMapName')?.value || '').trim(),
      eventPath: ($('whMapEvent')?.value || '').trim(),
      amountPath: ($('whMapAmount')?.value || '').trim(),
      productPath: ($('whMapProduct')?.value || '').trim(),
      linkPath: ($('whMapLink')?.value || '').trim(),
      pixPath: ($('whMapPix')?.value || '').trim(),
      amountInCents: Boolean($('whMapCents')?.checked),
    };
    const { res, data } = await apiFetch('/v1/webhooks/test-payload', {
      method: 'POST',
      body: JSON.stringify({ payload: raw, fieldMap }),
    });
    if (!res.ok || !data.ok) {
      setSt($('whTestJsonResult'), data.error || 'Erro ao analisar JSON.', 'err');
      return;
    }
    const p = data.parsed || {};
    if (!data.recognized) {
      setSt($('whTestJsonResult'), `Telefone não encontrado (fonte=${p.source}). Preencha "Caminho do Telefone" acima.`, 'err');
      return;
    }
    const utms = Object.entries(p.tracking || {}).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(', ');
    setSt(
      $('whTestJsonResult'),
      `OK [${p.source}] tel=+${p.phone} · nome=${p.name || '—'} · ocasião=${p.occasion} · valor=${p.amount || '—'}${p.pixCode ? ' · Pix OK' : ''}${utms ? ` · UTMs(${utms})` : ''}`,
      'ok'
    );
  });

  $('btnSimWebhook')?.addEventListener('click', async () => {
    const preset = $('whSimPreset')?.value || 'kiwify_pix';
    const phone = ($('whSimPhone')?.value || '5511999991111').trim();
    const { res, data } = await apiFetch('/v1/webhooks/simulate', {
      method: 'POST',
      body: JSON.stringify({ preset, phone }),
    });
    if (res.ok && data.ok) {
      const canc = data.canceledPreviousRecoveries ? ` (${data.canceledPreviousRecoveries} recuperação pendente cancelada!)` : '';
      toast(`Evento simulado: ${data.event?.source} / ${data.event?.occasion}${canc}`, 'ok');
      await Promise.all([loadWebhookEvents(), loadSplitSummary(), loadOverview()]);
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
    const { res, data } = await apiFetch('/v1/webhooks/events', { method: 'DELETE' });
    if (res.ok && data.ok) {
      await loadWebhookEvents();
      toast('Eventos limpos.', 'ok');
    } else {
      toast(data?.error || 'Sem permissão para limpar eventos.', 'err');
    }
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
  const MASTER_AI_MODELS = {
    free_auto: ['auto-free-pool', 'pollinations/gpt-6-luna', 'apiaifree/free-ai'],
    groq: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'meta-llama/llama-4-maverick-17b-128e-instruct'],
    gemini: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon'],
    sambanova: ['gpt-oss-120b', 'gemma-4-31B-it', 'GLM-5.3-Flash', 'MiniMax-M3.1-Flash'],
    mistral: ['mistral-small-latest', 'mistral-medium-latest', 'open-mistral-nemo'],
    openrouter: ['openrouter/free', 'google/gemma-4-31b-it:free', 'nvidia/nemotron-3-ultra:free', 'meta/muse-ember-1.1:free', 'anthropic/claude-sonnet-5-5', 'google/gemini-3.8-flash', 'openai/gpt-5.4-mini'],
    pollinations: ['openai-fast', 'openai', 'mistral', 'deepseek'],
    anthropic: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'],
    openai: ['gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-5.4', 'gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra'],
    custom: ['llama4'],
  };

  function detectMasterProviderByKey(key) {
    const k = String(key || '').trim();
    if (!k) return null;
    if (/^gsk_[A-Za-z0-9_-]{12,}/.test(k)) return 'groq';
    if (/^AIza[A-Za-z0-9_-]{20,}/.test(k)) return 'gemini';
    if (/^sk-or-/.test(k)) return 'openrouter';
    if (/^sk-ant-/.test(k)) return 'anthropic';
    if (/^plln_/.test(k)) return 'pollinations';
    if (/^sk-(?:proj-)?[A-Za-z0-9_-]{20,}/.test(k)) return 'openai';
    return null;
  }

  function fillMasterAiHints(prov, setDefault = false) {
    const list = MASTER_AI_MODELS[prov] || [];
    const dl = $('masterAiModelHints');
    if (dl) dl.innerHTML = list.map((m) => `<option value="${esc(m)}"></option>`).join('');
    if (setDefault && $('masterAiModel')) $('masterAiModel').value = list[0] || '';
    const isFree = prov === 'free_auto';
    if ($('masterAiBaseUrlWrap')) $('masterAiBaseUrlWrap').style.display = prov === 'custom' ? '' : 'none';
    if ($('masterAiKeyWrap')) $('masterAiKeyWrap').style.display = isFree ? 'none' : '';
    if ($('masterAiFreeHint')) $('masterAiFreeHint').style.display = isFree ? '' : 'none';
  }

  $('masterAiProvider')?.addEventListener('change', (e) => {
    fillMasterAiHints(e.target.value, true);
  });

  $('masterAiKey')?.addEventListener('input', (e) => {
    const det = detectMasterProviderByKey(e.target.value);
    const sel = $('masterAiProvider');
    if (det && sel && sel.value !== det && sel.value !== 'custom') {
      sel.value = det;
      fillMasterAiHints(det, true);
      setSt($('masterAiStatus'), `Provedor detectado automaticamente pela chave: ${det}.`, 'ok');
    }
  });

  async function loadMasterAiConfig() {
    const { res, data } = await apiFetch('/v1/admin/master-ai');
    if (!res.ok || !data.ok) return;
    const pill = $('masterAiPill');
    if (pill) {
      pill.className = 'ai-pill ' + (data.configured ? 'ok' : 'warn');
      pill.textContent = data.source === 'free_builtin'
        ? 'grátis embutida · ativa'
        : (data.configured ? `ativa · ${data.provider}` : 'não configurada');
    }
    const prov = data.provider || 'free_auto';
    if ($('masterAiProvider')) $('masterAiProvider').value = prov;
    fillMasterAiHints(prov, false);
    if ($('masterAiModel') && data.model) $('masterAiModel').value = data.model;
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

  function renderAdminWorkspacesList() {
    const box = $('adminWorkspacesList');
    if (!box) return;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const list = adminWorkspacesCache.filter((w) => {
      if (adminWsFilter === 'review') return w.status === 'pending_review';
      if (adminWsFilter === 'pending') return w.status === 'pending_payment';
      if (adminWsFilter === 'active') return w.status === 'active' && (!w.planExpiresAt || w.planExpiresAt >= today);
      if (adminWsFilter === 'expired') return Boolean(w.planExpiresAt && w.planExpiresAt < today);
      return true;
    });
    if (!list.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhuma conta neste filtro.</div>';
      return;
    }
    box.innerHTML = list.map((w) => {
      const isAdminWs = w.id === 'ws_admin';
      const isReview = w.status === 'pending_review';
      const isRefused = w.status === 'refused';
      const isPending = w.status === 'pending_payment';
      const isExpired = Boolean(!isAdminWs && w.planExpiresAt && w.planExpiresAt < today);
      const paused = w.status !== 'active';
      const aiTxt = w.aiMode === 'included'
        ? (w.aiMonthlyQuota === 0 ? 'IA inclusa ∞' : `IA ${w.aiUsedCount}/${w.aiMonthlyQuota}`)
        : w.aiMode === 'byok' ? 'BYOK' : 'Sem IA';
      const ciclo = w.planCycle === 'daily' ? 'Hoje' : (w.planCycle === 'weekly' ? 'Semana' : 'Mês');
      const sendTxt = isReview
        ? 'Aguardando decisão'
        : isRefused
          ? 'Recusada'
          : isPending
            ? 'Aguardando Pix'
            : (w.monthlySendLimit > 0 ? `${ciclo} ${w.sendUsedCount || 0}/${w.monthlySendLimit}` : 'Sem cota de plano');
      const cred = Number(w.creditBalance || 0);
      const expTag = w.planExpiresAt ? `<span class="mini-tag ${isExpired ? 'err' : 'warn'}">${isExpired ? 'Venceu' : 'Vence'} ${esc(w.planExpiresAt)}</span>` : '';
      const planTag = `<span class="mini-tag">${esc(w.planName || 'Plano')}</span>`;
      const credTag = `<span class="mini-tag">crédito ${cred}</span>`;
      const statusBadge = isAdminWs
        ? '<span class="mini-tag ok">ADMIN</span>'
        : isReview
          ? '<span class="mini-tag warn">SOLICITAÇÃO</span>'
          : isRefused
            ? '<span class="mini-tag err">RECUSADA</span>'
            : isPending
          ? '<span class="mini-tag warn">AGUARDANDO PIX</span>'
          : isExpired
            ? '<span class="mini-tag err">VENCIDA</span>'
            : paused
              ? '<span class="mini-tag warn">PAUSADA</span>'
              : '<span class="mini-tag ok">ATIVA</span>';
      const accessTag = isAdminWs || isPending
        ? ''
        : w.ownerLoginClaimed
          ? '<span class="mini-tag ok">login próprio</span>'
          : '<span class="mini-tag warn">1º acesso chave</span>';
      return `
        <div class="item-row${paused ? ' is-paused' : ''}">
          <div class="item-row-main">
            <div class="item-row-title">
              <span>${esc(w.name)}</span>
              ${statusBadge}
              ${accessTag}
              <span class="mini-tag">${w.waReadyCount}/${isUnlimitedChips(w.maxChannels) ? '∞' : w.maxChannels} chip(s)</span>
              ${planTag}
              <span class="mini-tag">${esc(aiTxt)}</span>
              <span class="mini-tag">${esc(sendTxt)}</span>
              ${credTag}
              ${expTag}
            </div>
            <div class="item-row-meta">
              ${w.ownerUsername ? 'usuário ' + esc(w.ownerUsername) + ' · ' : ''}${esc(w.ownerEmail)}${w.ownerPhone ? ' · WA ' + esc(w.ownerPhone) : ''} · ${w.totalSent} envio(s) OK · ${w.totalContacts} contato(s)${w.lastLoginAt ? ' · Último acesso ' + esc(fmtT(w.lastLoginAt)) : ''}
            </div>
          </div>
          ${isAdminWs ? '' : `
          <div class="item-row-actions">
            ${isReview ? `<button class="btn btn-primary btn-sm" type="button" data-ws-review="accept" data-ws-id="${esc(w.id)}">Aceitar</button><button class="btn btn-danger btn-sm" type="button" data-ws-review="refuse" data-ws-id="${esc(w.id)}">Recusar</button>` : ''}
            <button class="btn btn-primary btn-sm" type="button" data-ws-impersonate="${esc(w.id)}" data-ws-name="${esc(w.name)}">Ver como</button>
            <button class="btn btn-secondary btn-sm" type="button" data-ws-edit="${esc(w.id)}" data-ws-name="${esc(w.name)}" data-ws-limit="${w.monthlySendLimit || 0}" data-ws-exp="${esc(w.planExpiresAt || '')}" data-ws-chips="${w.maxChannels || 1}" data-ws-cycle="${esc(w.planCycle || 'monthly')}" data-ws-credits="${cred}" data-ws-plan="${esc(w.planName || '')}">Plano</button>
            <button class="btn btn-secondary btn-sm" type="button" data-ws-toggle="${esc(w.id)}" data-ws-next="${paused ? 'active' : 'paused'}">${paused ? 'Ativar' : 'Pausar'}</button>
            <button class="btn btn-secondary btn-sm" type="button" data-ws-reset="${esc(w.id)}" data-ws-email="${esc(w.ownerEmail)}">Reset senha</button>
            <button class="btn btn-secondary btn-sm" type="button" data-ws-reset-link="${esc(w.id)}" data-ws-name="${esc(w.name)}" title="Gerar link temporário (30 min) para o cliente trocar a senha sozinho">Link reset</button>
            <button class="btn btn-secondary btn-sm" type="button" data-ws-checkout="${esc(w.id)}" data-ws-name="${esc(w.name)}" title="Gerar QR Code Pix Mercado Pago">Cobrar</button>
            ${w.ownerLoginClaimed ? `<button class="btn btn-secondary btn-sm" type="button" data-ws-reopen-key="${esc(w.id)}" data-ws-name="${esc(w.name)}" title="Permitir que o cliente entre uma vez pela chave para recriar e-mail e senha">Liberar chave</button>` : ''}
            <button class="btn btn-danger btn-sm" type="button" data-ws-del="${esc(w.id)}" data-ws-name="${esc(w.name)}">Excluir</button>
          </div>`}
        </div>
      `;
    }).join('');
  }

  document.querySelectorAll('[data-ws-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      adminWsFilter = btn.dataset.wsFilter || 'all';
      document.querySelectorAll('[data-ws-filter]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      renderAdminWorkspacesList();
    });
  });

  async function loadAdminWorkspaces() {
    const { res, data } = await apiFetch('/v1/admin/workspaces');
    if (!res.ok || !data.ok) return;
    adminWorkspacesCache = data.workspaces || [];
    renderAdminWorkspacesList();
  }

  $('btnHideWelcome')?.addEventListener('click', () => {
    try { localStorage.setItem('dispatch_welcome_v1', '1'); } catch {}
    if ($('welcomeStrip')) $('welcomeStrip').style.display = 'none';
  });

  $('newCliPlan')?.addEventListener('change', () => applyNewClientPreset($('newCliPlan').value));
  applyNewClientPreset($('newCliPlan')?.value || 'teste');

  $('editPlanLevel')?.addEventListener('change', () => applyPresetFields($('editPlanLevel').value, 'edit'));
  document.querySelectorAll('[data-quick-credit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const add = Number(btn.dataset.quickCredit || 0);
      const inp = $('editPlanCredit');
      if (!inp) return;
      if (add === 0) {
        inp.value = '0';
      } else {
        inp.value = String((Number(inp.value || 0) || 0) + add);
      }
    });
  });
  $('btnClosePlanModal')?.addEventListener('click', closePlanModal);
  $('btnCancelPlan')?.addEventListener('click', closePlanModal);
  $('btnSavePlan')?.addEventListener('click', async () => {
    if (!planEditId) return;
    const level = $('editPlanLevel')?.value || 'manual';
    const preset = PLAN_PRESETS[level];
    const addCredits = Math.round(Number($('editPlanCredit')?.value || 0));
    setSt($('planModalStatus'), 'Salvando...', 'warn');
    const { res, data } = await apiFetch(`/v1/admin/workspaces/${encodeURIComponent(planEditId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: 'active',
        planName: level === 'manual' ? 'Manual' : (preset?.planName || planEditName || 'Manual'),
        planCycle: ['daily', 'weekly', 'monthly'].includes($('editPlanCycle')?.value) ? $('editPlanCycle').value : 'daily',
        monthlySendLimit: Number($('editPlanLimit')?.value || 0),
        aiMonthlyQuota: preset ? preset.aiMonthlyQuota : undefined,
        maxChannels: (() => {
          const v = String($('editPlanChips')?.value ?? '').trim();
          return v === '' ? 1 : Number(v);
        })(),
        planExpiresAt: ($('editPlanExpires')?.value || '').trim(),
        addCredits,
      }),
    });
    if (res.ok && data.ok) {
      toast('Plano da conta atualizado.', 'ok');
      closePlanModal();
      await loadAdminWorkspaces();
    } else {
      setSt($('planModalStatus'), data.error || 'Erro ao atualizar plano.', 'err');
    }
  });

  $('btnCreateClient')?.addEventListener('click', async () => {
    const workspaceName = ($('newCliWsName')?.value || '').trim();
    const email = ($('newCliEmail')?.value || '').trim();
    const password = ($('newCliPass')?.value || '').trim();
    const aiMode = $('newCliAiMode')?.value || 'included';
    const aiMonthlyQuota = Number($('newCliAiQuota')?.value || 2000);
    const rawNewChips = String($('newCliMaxChips')?.value ?? '').trim();
    const maxChannels = rawNewChips === '' ? 1 : Number(rawNewChips);
    const monthlySendLimit = Number($('newCliSendLimit')?.value || 0);
    const planExpiresAt = ($('newCliPlanExpires')?.value || '').trim();
    const planLevel = $('newCliPlan')?.value || 'teste';
    const preset = PLAN_PRESETS[planLevel];
    const planName = preset?.planName || 'Manual';
    const planCycle = ['daily', 'weekly', 'monthly'].includes($('newCliPlanCycle')?.value) ? $('newCliPlanCycle').value : 'daily';
    const creditBalance = Math.max(0, Number($('newCliCredit')?.value || 0));
    setSt($('createClientStatus'), 'Criando conta...', 'warn');
    const { res, data } = await apiFetch('/v1/admin/workspaces', {
      method: 'POST',
      body: JSON.stringify({
        workspaceName, email, password, aiMode, aiMonthlyQuota, maxChannels,
        monthlySendLimit, planExpiresAt, planName, planCycle, creditBalance,
      }),
    });
    if (res.ok && data.ok) {
      $('newCliWsName').value = '';
      $('newCliEmail').value = '';
      $('newCliPass').value = '';
      if ($('newCliCredit')) $('newCliCredit').value = '0';
      applyNewClientPreset('teste');
      setSt($('createClientStatus'), `Conta "${workspaceName}" criada! Login: ${email}`, 'ok');
      toast('Conta de cliente criada.', 'ok');
      await loadAdminWorkspaces();
    } else {
      setSt($('createClientStatus'), data.error || 'Erro ao criar conta.', 'err');
    }
  });

  $('btnReloadWorkspaces')?.addEventListener('click', loadAdminWorkspaces);

  $('adminWorkspacesList')?.addEventListener('click', async (e) => {
    const review = e.target.closest('[data-ws-review]');
    if (review) {
      const accept = review.dataset.wsReview === 'accept';
      const { res, data } = await apiFetch(`/v1/admin/workspaces/${encodeURIComponent(review.dataset.wsId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: accept ? 'pending_payment' : 'refused' }),
      });
      if (res.ok) {
        toast(accept ? 'Solicitação aceita. A pessoa já pode entrar.' : 'Solicitação recusada.', 'ok');
        await loadAdminWorkspaces();
      } else {
        toast(data.error || 'Não foi possível decidir a solicitação.', 'err');
      }
      return;
    }
    const imp = e.target.closest('[data-ws-impersonate]');
    if (imp) {
      const { res, data } = await apiFetch(`/v1/admin/impersonate/${encodeURIComponent(imp.dataset.wsImpersonate)}`, {
        method: 'POST',
        body: '{}',
      });
      if (res.ok && data.ok) {
        const me = await apiFetch('/v1/auth/me');
        if (me.data?.authenticated) await handleLoggedIn(me.data);
        toast(`Visualizando workspace "${imp.dataset.wsName}".`, 'ok');
      } else {
        toast(data.error || 'Não foi possível entrar como cliente.', 'err');
      }
      return;
    }
    const edt = e.target.closest('[data-ws-edit]');
    if (edt) {
      openPlanModal(edt);
      return;
    }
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
    const rstLink = e.target.closest('[data-ws-reset-link]');
    if (rstLink) {
      const { res, data } = await apiFetch(`/v1/admin/workspaces/${encodeURIComponent(rstLink.dataset.wsResetLink)}/reset-link`, {
        method: 'POST',
        body: '{}',
      });
      if (res.ok && data.ok) {
        const msg = `Link (30 min): ${data.url}\nCódigo: ${data.code}`;
        try { await navigator.clipboard.writeText(data.url); toast(`Link copiado! Código: ${data.code}`, 'ok'); }
        catch { prompt(`Copie o link de recuperação para ${rstLink.dataset.wsName}:`, msg); }
      } else {
        toast(data.error || 'Erro ao gerar link de reset.', 'err');
      }
      return;
    }
    const chkBtn = e.target.closest('[data-ws-checkout]');
    if (chkBtn) {
      const wsId = chkBtn.dataset.wsCheckout;
      const wsName = chkBtn.dataset.wsName || 'Conta';
      const choice = prompt(
        `Gerar Pix QR Code Mercado Pago para "${wsName}":\n` +
        `1 = Mensal (30d · 2.500/dia · 75k/mês · R$ 497)\n` +
        `2 = Semanal (7d · 500/dia · 3.500/sem · R$ 147)\n` +
        `3 = Pro (30d · 10.000/dia · 300k/mês · R$ 997)\n` +
        `4 = Teste (3d · 150/dia · 450/3d · R$ 67)\n` +
        `5 = Start (+1.000 créditos · R$ 147)\n` +
        `6 = Turbo (+3.000 créditos · R$ 297)\n` +
        `7 = Escala (+7.500 créditos · R$ 597)\n` +
        `(Ou digite S1/S2/S3 para link Stripe)`,
        '1'
      );
      if (!choice) return;
      const c = choice.trim().toLowerCase();
      if (c.startsWith('s')) {
        const kind = c === 's2' ? 'weekly' : c === 's3' ? 'credits' : 'monthly';
        const { res, data } = await apiFetch('/v1/admin/billing/checkout-link', {
          method: 'POST',
          body: JSON.stringify({ workspaceId: wsId, kind }),
        });
        if (res.ok && data.ok && data.url) {
          try { await navigator.clipboard.writeText(data.url); toast('Link Stripe copiado!', 'ok'); }
          catch { prompt('Link Stripe:', data.url); }
        } else {
          toast(data.error || 'Configure a Stripe Secret Key em Cobrança Automática.', 'err');
        }
        return;
      }
      const keyMap = { '1': 'mensal', '2': 'semanal', '3': 'pro', '4': 'teste', '5': 'credits_1', '6': 'credits_2', '7': 'credits_3' };
      const itemKey = keyMap[c] || 'mensal';
      await openMpPixCheckout(itemKey, wsId, wsName);
      return;
    }
    const reop = e.target.closest('[data-ws-reopen-key]');
    if (reop) {
      if (!confirm(`Liberar 1º acesso por chave novamente para "${reop.dataset.wsName}"?`)) return;
      const { res, data } = await apiFetch(`/v1/admin/workspaces/${encodeURIComponent(reop.dataset.wsReopenKey)}/reopen-key-login`, {
        method: 'POST',
        body: '{}',
      });
      if (res.ok && data.ok) {
        toast('Chave liberada para 1º acesso.', 'ok');
        await loadAdminWorkspaces();
      } else {
        toast(data.error || 'Erro ao liberar chave.', 'err');
      }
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

  // ===== ADMIN: SCHEDULED BACKUPS =====
  function fmtBytes(n) {
    const v = Number(n || 0);
    if (v >= 1024 * 1024) return `${(v / (1024 * 1024)).toFixed(2)} MB`;
    if (v >= 1024) return `${Math.max(1, Math.round(v / 1024))} KB`;
    return `${v} B`;
  }

  function renderAdminBackups(data) {
    const pill = $('adminBackupsPill');
    const box = $('adminBackupsList');
    const list = data?.backups || [];
    if (pill) {
      pill.className = 'ai-pill ' + (list.length ? 'ok' : 'warn');
      pill.textContent = list.length
        ? `${list.length}/${data.keepCount || 14} · banco ${fmtBytes(data.dbSizeBytes)}`
        : `0/${data?.keepCount || 14}`;
    }
    if (data?.cloud) {
      const c = data.cloud;
      const last = data.cloudLastSync;
      if ($('cloudBackupPill')) {
        $('cloudBackupPill').textContent = c.configured && c.enabled
          ? (last?.ok ? `ativo · último sync ${fmtT(last.at)}` : last?.error ? 'erro no último sync' : 'ativo')
          : 'não configurado';
      }
      if ($('cloudBackupEnabled')) $('cloudBackupEnabled').checked = Boolean(c.enabled);
      if ($('cloudS3Endpoint') && !$('cloudS3Endpoint').matches(':focus')) $('cloudS3Endpoint').value = c.endpoint || '';
      if ($('cloudS3Bucket') && !$('cloudS3Bucket').matches(':focus')) $('cloudS3Bucket').value = c.bucket || '';
      if ($('cloudS3Region') && !$('cloudS3Region').matches(':focus')) $('cloudS3Region').value = c.region || 'auto';
      if ($('cloudS3Prefix') && !$('cloudS3Prefix').matches(':focus')) $('cloudS3Prefix').value = c.prefix || 'dispatch-backups';
      if ($('cloudS3AccessKey') && !$('cloudS3AccessKey').matches(':focus')) {
        $('cloudS3AccessKey').placeholder = c.accessKeyIdMasked ? `Atual: ${c.accessKeyIdMasked}` : 'Chave de acesso';
      }
    }
    if (!box) return;
    if (!list.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhum snapshot salvo ainda. Clique em "Gerar backup agora".</div>';
      return;
    }
    box.innerHTML = list.slice(0, 8).map((b) => `
      <div class="item-row">
        <div class="item-row-main">
          <div class="item-row-title">
            <span class="mono">${esc(b.filename)}</span>
            <span class="mini-tag">${b.kind === 'full_vault' ? 'COFRE TOTAL' : 'SÓ SQLITE'}</span>
            <span class="mini-tag">${esc(b.label)}</span>
            <span class="mini-tag">${fmtBytes(b.sizeBytes)}</span>
          </div>
          <div class="item-row-meta">${esc(fmtT(b.createdAt))}</div>
        </div>
        <div class="item-row-actions">
          <button class="btn btn-secondary btn-sm" type="button" data-restore-snap="${esc(b.filename)}">Restaurar</button>
          <a class="btn btn-secondary btn-sm" href="/v1/admin/backups/${encodeURIComponent(b.filename)}/download" download>Baixar</a>
        </div>
      </div>
    `).join('');
  }

  async function loadAdminBackups() {
    const { res, data } = await apiFetch('/v1/admin/backups');
    if (res.ok && data.ok) renderAdminBackups(data);
  }

  $('btnReloadBackups')?.addEventListener('click', loadAdminBackups);

  $('adminBackupsList')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-restore-snap]');
    if (!btn) return;
    const filename = btn.dataset.restoreSnap;
    if (!filename) return;
    if (!window.confirm(`Restaurar o cofre "${filename}" agora? O sistema salvará um backup automático do estado atual antes de substituir e reiniciará em 3 segundos.`)) return;
    btn.disabled = true;
    setSt($('adminBackupsStatus'), `Restaurando ${filename}...`, 'warn');
    try {
      const { res, data } = await apiFetch('/v1/admin/backups/restore', {
        method: 'POST',
        body: JSON.stringify({ filename }),
      });
      if (res.ok && data.ok) {
        setSt($('adminBackupsStatus'), data.message || 'Restaurado! Reconectando...', 'ok');
        toast('Backup restaurado. Recarregando painel...', 'ok');
        setTimeout(() => location.reload(), 3500);
      } else {
        setSt($('adminBackupsStatus'), data.error || 'Falha ao restaurar.', 'err');
      }
    } finally {
      btn.disabled = false;
    }
  });

  $('backupRestoreUpload')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!window.confirm(`Importar e restaurar o arquivo "${file.name}" (${fmtBytes(file.size)})? Um snapshot do estado atual será salvo antes da troca.`)) return;
    setSt($('adminBackupsStatus'), `Enviando e restaurando ${file.name}...`, 'warn');
    try {
      const buf = await file.arrayBuffer();
      const res = await fetch(`/v1/admin/backups/restore?filename=${encodeURIComponent(file.name)}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Backup-Filename': file.name },
        body: buf,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setSt($('adminBackupsStatus'), data.message || 'Restaurado! Reiniciando...', 'ok');
        toast('Cofre importado com sucesso. Recarregando...', 'ok');
        setTimeout(() => location.reload(), 3500);
      } else {
        setSt($('adminBackupsStatus'), data.error || 'Erro ao restaurar arquivo.', 'err');
      }
    } catch (err) {
      setSt($('adminBackupsStatus'), err?.message || 'Falha de rede na restauração.', 'err');
    }
  });
  $('btnRunBackupNow')?.addEventListener('click', async () => {
    setSt($('adminBackupsStatus'), 'Gerando snapshot...', 'warn');
    const { res, data } = await apiFetch('/v1/admin/backups/run', { method: 'POST', body: '{}' });
    if (res.ok && data.ok) {
      renderAdminBackups(data);
      const cloudTxt = data.cloudSync?.ok ? ' + enviado pra nuvem!' : data.cloudSync?.error ? ` (nuvem erro: ${data.cloudSync.error})` : '';
      setSt($('adminBackupsStatus'), `Salvo: ${data.created?.filename || 'OK'}${cloudTxt}`, data.cloudSync?.error ? 'warn' : 'ok');
      toast('Backup gerado com sucesso.', 'ok');
    } else {
      setSt($('adminBackupsStatus'), data.error || 'Erro ao gerar backup.', 'err');
    }
  });

  $('btnSaveCloudBackup')?.addEventListener('click', async () => {
    setSt($('cloudBackupStatus'), 'Salvando...', 'warn');
    const ak = ($('cloudS3AccessKey')?.value || '').trim();
    const sk = ($('cloudS3SecretKey')?.value || '').trim();
    const { res, data } = await apiFetch('/v1/admin/backups/cloud-config', {
      method: 'POST',
      body: JSON.stringify({
        enabled: Boolean($('cloudBackupEnabled')?.checked),
        endpoint: ($('cloudS3Endpoint')?.value || '').trim(),
        bucket: ($('cloudS3Bucket')?.value || '').trim(),
        region: ($('cloudS3Region')?.value || 'auto').trim(),
        prefix: ($('cloudS3Prefix')?.value || 'dispatch-backups').trim(),
        accessKeyId: ak || '__KEEP__',
        secretAccessKey: sk || '__KEEP__',
      }),
    });
    if (res.ok && data.ok) {
      if ($('cloudS3AccessKey')) $('cloudS3AccessKey').value = '';
      if ($('cloudS3SecretKey')) $('cloudS3SecretKey').value = '';
      setSt($('cloudBackupStatus'), 'Configuração de nuvem salva.', 'ok');
      await loadAdminBackups();
    } else {
      setSt($('cloudBackupStatus'), data.error || 'Erro ao salvar nuvem.', 'err');
    }
  });

  $('btnTestCloudBackup')?.addEventListener('click', async () => {
    setSt($('cloudBackupStatus'), 'Testando envio pra nuvem...', 'warn');
    const { res, data } = await apiFetch('/v1/admin/backups/cloud-test', { method: 'POST', body: '{}' });
    if (res.ok && data.ok) {
      setSt($('cloudBackupStatus'), data.message || 'Envio de teste OK!', 'ok');
      toast('Backup em nuvem validado!', 'ok');
    } else {
      setSt($('cloudBackupStatus'), data.error || 'Falha na conexão.', 'err');
    }
  });

  // ===== ADMIN: OPS ALERTS (TELEGRAM / WEBHOOK / WHATSAPP) =====
  async function loadOpsAlerts() {
    const { res, data } = await apiFetch('/v1/admin/ops-alerts');
    if (!res.ok || !data.ok || !data.config) return;
    const c = data.config;
    const configured = Boolean(c.hasTelegramToken && c.telegramChatId) || Boolean(c.webhookUrl) || Boolean(c.whatsappPhone);
    if ($('opsAlertsPill')) {
      $('opsAlertsPill').className = 'ai-pill ' + (configured ? 'ok' : 'warn');
      $('opsAlertsPill').textContent = configured ? 'ativo' : 'configurar';
    }
    if ($('opsTgToken') && !$('opsTgToken').matches(':focus')) {
      $('opsTgToken').value = '';
      $('opsTgToken').placeholder = c.hasTelegramToken ? `Ativo (${c.telegramBotToken}) · vazio mantém` : '123456:ABC... (opcional)';
    }
    if ($('opsTgChatId') && !$('opsTgChatId').matches(':focus')) $('opsTgChatId').value = c.telegramChatId || '';
    if ($('opsWebhookUrl') && !$('opsWebhookUrl').matches(':focus')) $('opsWebhookUrl').value = c.webhookUrl || '';
    if ($('opsWaPhone') && !$('opsWaPhone').matches(':focus')) $('opsWaPhone').value = c.whatsappPhone || '';
    if ($('opsOnDisconnect')) $('opsOnDisconnect').checked = c.onChipDisconnect !== false;
    if ($('opsOnBreaker')) $('opsOnBreaker').checked = c.onCircuitBreaker !== false;
    if ($('opsOnExpiring')) $('opsOnExpiring').checked = c.onPlanExpiring !== false;
  }

  $('btnSaveOpsAlerts')?.addEventListener('click', async () => {
    setSt($('opsAlertsStatus'), 'Salvando...', 'warn');
    const tok = ($('opsTgToken')?.value || '').trim();
    const { res, data } = await apiFetch('/v1/admin/ops-alerts', {
      method: 'POST',
      body: JSON.stringify({
        telegramBotToken: tok || '__KEEP__',
        telegramChatId: ($('opsTgChatId')?.value || '').trim(),
        webhookUrl: ($('opsWebhookUrl')?.value || '').trim(),
        whatsappPhone: ($('opsWaPhone')?.value || '').trim(),
        onChipDisconnect: Boolean($('opsOnDisconnect')?.checked),
        onCircuitBreaker: Boolean($('opsOnBreaker')?.checked),
        onPlanExpiring: Boolean($('opsOnExpiring')?.checked),
      }),
    });
    if (res.ok && data.ok) {
      setSt($('opsAlertsStatus'), 'Alertas salvos.', 'ok');
      toast('Alertas operacionais atualizados.', 'ok');
      await loadOpsAlerts();
    } else {
      setSt($('opsAlertsStatus'), data.error || 'Erro ao salvar alertas.', 'err');
    }
  });

  $('btnTestOpsAlert')?.addEventListener('click', async () => {
    setSt($('opsAlertsStatus'), 'Enviando teste...', 'warn');
    const { res, data } = await apiFetch('/v1/admin/ops-alerts/test', { method: 'POST', body: '{}' });
    if (res.ok && data.ok) {
      if (!data.delivery?.sent) {
        setSt($('opsAlertsStatus'), 'Preencha Telegram, Webhook ou WhatsApp Admin antes de testar.', 'warn');
      } else {
        const r = data.delivery.results || {};
        const summary = [
          r.telegram ? `Telegram:${r.telegram.ok ? 'OK' : 'ERRO'}` : '',
          r.webhook ? `Webhook:${r.webhook.ok ? 'OK' : 'ERRO'}` : '',
          r.whatsapp ? `WA:${r.whatsapp.ok ? 'OK' : 'ERRO'}` : '',
        ].filter(Boolean).join(' · ');
        setSt($('opsAlertsStatus'), summary || 'Enviado!', 'ok');
      }
    } else {
      setSt($('opsAlertsStatus'), data.error || 'Erro no teste.', 'err');
    }
  });

  // ===== CLIENT: PLANO, CRÉDITOS PIX (MERCADO PAGO) & GUIA =====
  let clientCatalogCache = null;
  let activeMpPaymentId = '';
  let mpPollTimer = null;

  function fmtBrlCents(cents) {
    const num = Number(cents || 0) / 100;
    try {
      return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    } catch {
      return `R$ ${num.toFixed(2).replace('.', ',')}`;
    }
  }

  function fmtCentLead(centsPerLead) {
    const val = Number(centsPerLead || 0);
    return `${val.toFixed(1).replace('.', ',')} centavos/lead`;
  }

  function resolveAccountTier(ws = {}, sq = {}, isAdminOwner = false) {
    if (isAdminOwner || sq?.unlimited) {
      return { level: 5, key: 'admin', badge: 'Admin · Ilimitado', cls: 'is-active' };
    }
    if (ws?.accessLocked || sq?.locked) {
      return { level: 0, key: 'pending', badge: 'Ativar plano', cls: 'is-pending' };
    }
    const raw = String(ws.planName || sq.planName || '').toLowerCase();
    const limit = Number(sq.limit ?? ws.monthlySendLimit ?? 0);
    if (raw.includes('pro') || isUnlimitedChips(ws.maxChannels) || limit >= 2500) {
      return { level: 4, key: 'pro', badge: 'Nível 4 · Pro', cls: 'is-active' };
    }
    if (raw.includes('mensal') || limit >= 800) {
      return { level: 3, key: 'mensal', badge: 'Nível 3 · Mensal', cls: 'is-active' };
    }
    if (raw.includes('seman') || limit >= 250) {
      return { level: 2, key: 'semanal', badge: 'Nível 2 · Semanal', cls: 'is-active' };
    }
    if (raw.includes('teste') || raw.includes('test')) {
      return { level: 1, key: 'teste', badge: 'Nível 1 · Teste', cls: 'is-base' };
    }
    return { level: 1, key: 'teste', badge: ws.planName || 'Básico', cls: 'is-base' };
  }

  function syncPlanFeatureGates(tier) {
    const botGate = $('chatbotPlanGate');
    if (botGate) {
      botGate.style.display = tier.level === 1 ? 'flex' : 'none';
    }
    const voiceGate = $('voicePlanGate');
    if (voiceGate) {
      voiceGate.style.display = (tier.level === 1) ? 'flex' : 'none';
    }
    const whGate = $('webhookPlanGate');
    if (whGate) {
      whGate.style.display = (tier.level === 1) ? 'flex' : 'none';
    }
  }

  function syncTopbarGrowthDock(ws = {}, sq = {}, isAdminOwner = false) {
    const dock = $('topbarGrowthDock');
    if (!dock) return;
    dock.style.display = '';
    const tier = resolveAccountTier(ws, sq, isAdminOwner);
    syncPlanFeatureGates(tier);
    const lvlBtn = $('btnTopLevel');
    if (lvlBtn) {
      lvlBtn.className = `top-tier-pill ${tier.cls}`;
    }
    if ($('topLevelLabel')) $('topLevelLabel').textContent = tier.badge;

    const credBal = Number(sq?.credits ?? ws?.creditBalance ?? 0);
    const planRem = Number(sq?.planRemaining ?? sq?.remaining ?? 0);
    const totalAvail = sq?.unlimited ? null : (planRem + credBal);
    const credEl = $('topCreditsVal');
    if (credEl) {
      credEl.textContent = totalAvail === null
        ? (credBal > 0 ? `+${credBal.toLocaleString('pt-BR')}` : '∞')
        : totalAvail.toLocaleString('pt-BR');
    }
  }

  function stopMpPixPolling() {
    if (mpPollTimer) {
      clearInterval(mpPollTimer);
      mpPollTimer = null;
    }
  }

  function closeMpPixModal() {
    stopMpPixPolling();
    activeMpPaymentId = '';
    $('mpPixModal')?.classList.remove('open');
  }

  $('btnCloseMpPix')?.addEventListener('click', closeMpPixModal);
  $('mpPixModal')?.addEventListener('click', (e) => {
    if (e.target === $('mpPixModal')) closeMpPixModal();
  });

  $('btnCopyMpPix')?.addEventListener('click', async () => {
    const code = $('mpPixCodeInput')?.value || '';
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      toast('Código Pix Copia e Cola copiado!', 'ok');
    } catch {
      $('mpPixCodeInput')?.select();
      toast('Selecione e copie o código Pix.', 'warn');
    }
  });

  async function checkMpPixPaymentNow(silent = false) {
    if (!activeMpPaymentId) return;
    const { res, data } = await apiFetch(`/v1/billing/pix/${encodeURIComponent(activeMpPaymentId)}/status`);
    if (!res.ok || !data.ok) {
      if (!silent) toast(data?.error || 'Não foi possível verificar agora.', 'err');
      return;
    }
    if (data.paid || data.status === 'approved') {
      stopMpPixPolling();
      if ($('mpPixStatusPill')) {
        $('mpPixStatusPill').className = 'ai-pill ok';
        $('mpPixStatusPill').textContent = 'Pagamento aprovado! Liberado na hora.';
      }
      toast('Pix aprovado! Plano liberado automaticamente.', 'ok');
      const wasLocked = Boolean(authState.accessLocked);
      const me = await apiFetch('/v1/auth/me');
      if (me.res.ok && me.data?.authenticated) {
        if (wasLocked && !me.data.accessLocked) {
          closeMpPixModal();
          await handleLoggedIn(me.data);
          core()?.switchTab?.('canal');
          return;
        }
        authState.workspace = me.data.workspace;
        authState.sendQuota = me.data.sendQuota;
        authState.aiQuota = me.data.aiQuota;
        fillAccountModal();
        syncWelcomeStrip(me.data);
      }
      await loadClientBillingCatalog();
      if (authState.user?.role === 'admin') {
        await Promise.all([loadAdminWorkspaces(), loadAdminBilling()]);
      }
    } else if (['rejected', 'cancelled', 'canceled', 'expired', 'refunded', 'charged_back'].includes(String(data.status || '').toLowerCase())) {
      stopMpPixPolling();
      if ($('mpPixStatusPill')) {
        $('mpPixStatusPill').className = 'ai-pill err';
        $('mpPixStatusPill').textContent = `Pix ${data.status} — gere um novo código para pagar.`;
      }
      toast(`Pagamento Pix encerrado (${data.status}). Gere um novo código.`, 'err');
    } else if (!silent) {
      toast(`Status atual: ${data.status || 'aguardando pagamento'}.`, 'warn');
    }
  }

  async function openMpPixCheckout(itemKey, targetWorkspaceId = '', targetWorkspaceName = '') {
    toast('Gerando QR Code Pix no Mercado Pago...', 'ok');
    const body = { itemKey };
    if (targetWorkspaceId) body.workspaceId = targetWorkspaceId;
    const { res, data } = await apiFetch('/v1/billing/pix/create', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    if (!res.ok || !data.ok) {
      if (data?.downgradeGuard || res.status === 400 || res.status === 409) {
        toast(data?.error || 'Não foi possível gerar este Pix.', 'err');
        return;
      }
      const wa = clientCatalogCache?.supportWhatsapp || '';
      if (wa && !targetWorkspaceId && data?.code === 'PIX_UNAVAILABLE') {
        const msg = encodeURIComponent(`Olá! Quero ativar/recarregar "${itemKey}" na minha conta Dispatch (${authState.workspace?.name || ''}).`);
        window.open(`https://wa.me/${wa}?text=${msg}`, '_blank', 'noopener');
        toast('Abrindo WhatsApp comercial para concluir o Pix.', 'warn');
        return;
      }
      const isAdminOwner = authState.user?.role === 'admin' && !authState.impersonating?.active;
      const fallbackMsg = isAdminOwner
        ? 'Configure o Access Token do Mercado Pago em Contas / Cobrança.'
        : 'Pagamento Pix automático indisponível no momento. Fale com o suporte para ativar agora.';
      toast(data?.error || fallbackMsg, 'err');
      return;
    }
    activeMpPaymentId = data.paymentId;
    if ($('mpPixItemLabel')) {
      const label = data.item?.kind === 'credits'
        ? `Recarga ${data.item.name}`
        : `Plano ${data.item?.name || itemKey} · ${data.item?.days || 30} dias`;
      $('mpPixItemLabel').textContent = targetWorkspaceName ? `${label} (${targetWorkspaceName})` : label;
    }
    if ($('mpPixAmountLabel')) $('mpPixAmountLabel').textContent = fmtBrlCents(data.amountCents);
    if ($('mpPixCodeInput')) $('mpPixCodeInput').value = data.qrCode || '';
    if ($('mpPixQrFrame') && $('mpPixQrImg')) {
      if (data.qrCodeBase64) {
        $('mpPixQrImg').src = `data:image/png;base64,${data.qrCodeBase64}`;
        $('mpPixQrFrame').style.display = 'inline-flex';
      } else {
        $('mpPixQrFrame').style.display = 'none';
      }
    }
    if ($('mpPixStatusPill')) {
      $('mpPixStatusPill').className = 'ai-pill warn';
      $('mpPixStatusPill').textContent = 'Aguardando pagamento Pix... (checagem automática 5s)';
    }
    $('mpPixModal')?.classList.add('open');
    stopMpPixPolling();
    mpPollTimer = setInterval(() => {
      if (activeMpPaymentId) checkMpPixPaymentNow(true).catch(() => {});
    }, 5000);
    await loadClientBillingCatalog();
  }

  function switchPlanoSub(sub) {
    const both = sub === 'ambos';
    document.querySelectorAll('[data-plano-sub]').forEach((b) => {
      const on = both
        ? (b.dataset.planoSub === 'planos' || b.dataset.planoSub === 'pacotes')
        : b.dataset.planoSub === sub;
      b.setAttribute('aria-selected', String(on));
    });
    if ($('planoPanePlanos')) $('planoPanePlanos').style.display = (both || sub === 'planos') ? '' : 'none';
    if ($('planoPanePacotes')) $('planoPanePacotes').style.display = (both || sub === 'pacotes') ? '' : 'none';
    if ($('planoPaneGuia')) $('planoPaneGuia').style.display = (!both && sub === 'guia') ? '' : 'none';
  }

  document.querySelectorAll('[data-plano-sub]').forEach((btn) => {
    btn.addEventListener('click', () => switchPlanoSub(btn.dataset.planoSub || 'planos'));
  });
  document.querySelectorAll('[data-plano-jump]').forEach((btn) => {
    btn.addEventListener('click', () => switchPlanoSub(btn.dataset.planoJump || 'planos'));
  });
  document.querySelectorAll('[data-jump-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.jumpTab;
      if (target === 'pacotes') {
        core()?.switchTab?.('plano');
        switchPlanoSub('pacotes');
      } else {
        core()?.switchTab?.(target);
      }
    });
  });

  function renderClientBillingCatalog(data) {
    clientCatalogCache = data;
    const ws = data.workspace || authState.workspace || {};
    const sq = data.sendQuota || authState.sendQuota || {};
    const aq = data.aiQuota || authState.aiQuota || {};

    const credBal = Number(sq.credits ?? ws.creditBalance ?? 0);
    const planRem = Number(sq.planRemaining ?? sq.remaining ?? 0);
    const cycRaw = sq.cycle || ws.planCycle;
    const cyc = cycRaw === 'daily' ? 'Diário' : (cycRaw === 'weekly' ? 'Semanal' : 'Mensal');
    const isAdminOwner = authState.user?.role === 'admin' && !authState.impersonating?.active;
    const tier = resolveAccountTier(ws, sq, isAdminOwner);
    syncPlanFeatureGates(tier);
    syncTopbarGrowthDock(ws, sq, isAdminOwner);

    const mpPillText = data.mpEnabled
      ? 'Pix instantâneo · liberação automática'
      : (data.supportWhatsapp ? 'Pix direto · liberação rápida' : 'Pix QR Code · liberação automática');

    if ($('cliPlanName')) $('cliPlanName').textContent = ws.planName || sq.planName || 'Ativo';
    if ($('cliPlanExp')) {
      $('cliPlanExp').textContent = ws.status === 'pending_payment'
        ? 'Aguardando ativação'
        : (ws.planExpiresAt ? `Vence em ${ws.planExpiresAt}` : 'Sem vencimento fixo');
    }
    if ($('cliPlanCycleLeft')) {
      $('cliPlanCycleLeft').textContent = sq.unlimited ? 'Ilimitado' : planRem.toLocaleString('pt-BR');
    }
    if ($('cliPlanCycleMeta')) {
      $('cliPlanCycleMeta').textContent = sq.locked
        ? 'Escolha um plano ou um pacote'
        : sq.unlimited
          ? 'Conta sem trava de cota'
          : `${cyc} · usado ${Number(sq.used || 0).toLocaleString('pt-BR')} / ${Number(sq.limit || 0).toLocaleString('pt-BR')}`;
    }
    if ($('cliCreditsBal')) $('cliCreditsBal').textContent = credBal.toLocaleString('pt-BR');
    if ($('cliMaxChips')) {
      $('cliMaxChips').textContent = isUnlimitedChips(ws.maxChannels)
        ? `${channelsCache.length || 1} / ∞`
        : `${channelsCache.length || 1} / ${ws.maxChannels || 1}`;
    }
    if ($('cliAiQuotaMeta')) {
      $('cliAiQuotaMeta').textContent = 'IA Copywriter Grátis inclusa';
    }
    if ($('cliMpPill')) {
      $('cliMpPill').textContent = mpPillText;
    }

    // Pacotes view KPIs
    if ($('pkgCreditsBal')) $('pkgCreditsBal').textContent = credBal.toLocaleString('pt-BR');
    if ($('pkgCycleLeft')) $('pkgCycleLeft').textContent = sq.unlimited ? 'Ilimitado' : planRem.toLocaleString('pt-BR');
    if ($('pkgCycleMeta')) {
      $('pkgCycleMeta').textContent = sq.unlimited ? 'Sem trava de ciclo' : `${ws.planName || 'Plano'} (${cyc})`;
    }
    if ($('pkgTotalAvail')) {
      $('pkgTotalAvail').textContent = sq.unlimited ? 'Ilimitado' : (planRem + credBal).toLocaleString('pt-BR');
    }
    if ($('pkgMpPill')) {
      $('pkgMpPill').textContent = mpPillText;
    }

    const plans = data.catalog?.plans || [];
    const hintKey = ws.signupPlanHint || signupPlanHint || '';
    const levelsBar = $('planLevelsBar');
    if (levelsBar) {
      levelsBar.innerHTML = plans.map((p) => {
        const isCurrent = tier.key === p.key;
        const isDone = tier.level > Number(p.tierLevel || 0);
        return `
          <div class="level-step${isCurrent ? ' is-current' : ''}${isDone ? ' is-done' : ''}">
            <span class="level-step-num">${p.tierLevel}</span>
            <span class="level-step-name">${esc(p.name)}</span>
          </div>
        `;
      }).join('');
    }

    const plansGrid = $('clientPlansGrid');
    if (plansGrid) {
      plansGrid.innerHTML = plans.map((p) => {
        const isCurrent = tier.key === p.key;
        const isHighlighted = hintKey ? (p.key === hintKey) : Boolean(p.featured);
        const ctaLabel = isCurrent
          ? `Renovar ${p.name}`
          : (p.ctaLabel || `Ativar ${p.name}`);
        const anchorHtml = p.anchorPriceCents > p.priceCents
          ? `<div class="plan-anchor-row">
              <span class="plan-anchor-old">${esc(fmtBrlCents(p.anchorPriceCents))}</span>
              ${p.savingsCents > 0 ? `<span class="plan-save-text">Economize ${esc(fmtBrlCents(p.savingsCents))}</span>` : ''}
            </div>`
          : '';
        return `
          <div class="plan-card${isHighlighted ? ' is-featured' : ''}${isCurrent ? ' is-current-tier' : ''}">
            <div class="plan-card-head">
              <span class="plan-card-name">${esc(p.name)}</span>
              ${isHighlighted ? `<span class="plan-card-badge">${esc(hintKey === p.key ? 'Selecionado' : 'Mais escolhido')}</span>` : `<span class="plan-card-level">Nível ${p.tierLevel || 1}</span>`}
            </div>
            ${anchorHtml}
            <div class="plan-card-price">${esc(fmtBrlCents(p.priceCents))} <span>/ ${p.days} dias</span></div>
            <div class="plan-unit-line">${esc(fmtBrlCents(p.dailyCents || Math.round(p.priceCents / Math.max(1, p.days))))} por dia</div>
            <p class="plan-card-desc">${esc(p.desc || '')}</p>
            <ul class="plan-card-specs">
              ${Array.isArray(p.features) && p.features.length
                ? p.features.map((f) => `<li class="${f.included === false ? 'spec-locked' : ''}">${f.text}</li>`).join('')
                : `<li><strong>${Number(p.sendLimit || 0).toLocaleString('pt-BR')}</strong> disparos/${p.cycle === 'daily' ? 'dia' : 'ciclo'}${p.cycle === 'daily' && p.days > 1 ? ` (até <strong>${(Number(p.sendLimit || 0) * Number(p.days || 1)).toLocaleString('pt-BR')}</strong> em ${p.days} dias)` : ''}</li>
                   ${(p.unlimitedChannels || isUnlimitedChips(p.maxChannels))
                     ? '<li><strong>Chips ilimitados</strong> WhatsApp</li>'
                     : `<li>Até <strong>${p.maxChannels}</strong> chip${p.maxChannels > 1 ? 's' : ''} WhatsApp</li>`}
                   <li>Validação WA e Modo Chip Novo</li>
                   <li><strong>IA Copywriter Grátis</strong> inclusa (leitor de oferta)</li>`}
            </ul>
            <div class="plan-card-cta">
              <button class="btn ${isHighlighted ? 'btn-primary' : 'btn-secondary'} btn-sm" type="button" data-buy-pix="${esc(p.key)}">${esc(ctaLabel)}</button>
            </div>
          </div>
        `;
      }).join('');
    }

    const creditsGrid = $('clientCreditsGrid');
    if (creditsGrid) {
      const planLockedForCredits = !isAdminOwner && (ws.accessLocked || sq.locked) && (sq.lockReason === 'pending_payment' || sq.lockReason === 'plan_expired' || sq.lockReason === 'paused');
      if (planLockedForCredits) {
        creditsGrid.innerHTML = '<div class="stage-feed-empty" style="grid-column:1/-1;padding:18px;text-align:center">Ative ou renove um plano na aba <strong>Planos</strong> acima para liberar pacotes de créditos extras. Seus créditos existentes ficam guardados e voltam assim que o plano for reativado.</div>';
      } else {
      const packs = data.catalog?.creditPacks || [];
      creditsGrid.innerHTML = packs.map((k) => {
        const base = Number(k.baseCredits || k.credits || 0);
        const bonus = Number(k.bonusCredits || 0);
        const total = Number(k.credits || (base + bonus));
        const centsPerLead = k.centsPerLead || Number((k.priceCents / Math.max(1, total)).toFixed(1));
        const anchorHtml = k.anchorPriceCents > k.priceCents
          ? `<div class="plan-anchor-row">
              <span class="plan-anchor-old">${esc(fmtBrlCents(k.anchorPriceCents))}</span>
              ${k.savingsPct > 0 ? `<span class="plan-save-text">${k.savingsPct}% OFF</span>` : ''}
            </div>`
          : `<div class="plan-anchor-row"></div>`;
        const deliveryHtml = bonus > 0
          ? `<div class="pack-delivery-line"><strong>${total.toLocaleString('pt-BR')} disparos</strong> <span>(${base.toLocaleString('pt-BR')} + ${bonus.toLocaleString('pt-BR')} bônus)</span></div>`
          : `<div class="pack-delivery-line"><strong>${total.toLocaleString('pt-BR')} disparos</strong></div>`;
        return `
          <div class="plan-card pack-card${k.featured ? ' is-featured' : ''}">
            <div class="plan-card-head">
              <span class="plan-card-name">${esc(k.tierName || k.name)}</span>
              ${k.featured ? '<span class="plan-card-badge">Mais escolhido</span>' : (k.savingsPct >= 40 ? '<span class="plan-card-level">Melhor custo</span>' : '')}
            </div>
            ${deliveryHtml}
            ${anchorHtml}
            <div class="plan-card-price">${esc(fmtBrlCents(k.priceCents))}</div>
            <div class="plan-unit-line is-lead">${esc(fmtCentLead(centsPerLead))}</div>
            <p class="plan-card-desc">${esc(k.desc || '')}</p>
            <div class="plan-card-cta">
              <button class="btn ${k.featured ? 'btn-primary' : 'btn-secondary'} btn-sm" type="button" data-buy-pix="${esc(k.key)}">${esc(k.ctaLabel || `Garantir ${total.toLocaleString('pt-BR')} disparos`)}</button>
            </div>
          </div>
        `;
      }).join('');
      }
    }

    const renderOrdersInto = (box, orders, emptyText) => {
      if (!box) return;
      if (!orders.length) {
        box.innerHTML = `<div class="stage-feed-empty">${esc(emptyText)}</div>`;
        return;
      }
      box.innerHTML = orders.map((o) => {
        const stClass = o.status === 'approved' ? 'ok' : (o.status === 'pending' ? 'warn' : 'err');
        const stLabel = o.status === 'approved' ? 'APROVADO' : (o.status === 'pending' ? 'PENDENTE' : String(o.status || '').toUpperCase());
        const desc = o.itemKind === 'credits'
          ? `+${Number(o.creditsAdded || 0).toLocaleString('pt-BR')} créditos`
          : `Plano ${o.planName || o.itemKey} (+${o.daysAdded}d)`;
        return `
          <div class="item-row">
            <div class="item-row-main">
              <div class="item-row-title">
                <strong>${esc(desc)}</strong>
                <span class="mini-tag ${stClass}">${esc(stLabel)}</span>
                <span class="mini-tag">${esc(fmtBrlCents(o.amountCents))}</span>
              </div>
              <div class="item-row-meta">${esc(fmtT(o.createdAt))} · MP #${esc(o.mpPaymentId)}</div>
            </div>
            ${o.status === 'pending' ? `<div class="item-row-actions"><button class="btn btn-secondary btn-sm" type="button" data-check-order="${esc(o.mpPaymentId)}">Verificar</button></div>` : ''}
          </div>
        `;
      }).join('');
    };
    const allOrders = data.recentOrders || [];
    renderOrdersInto($('clientOrdersList'), allOrders.filter((o) => o.itemKind !== 'credits'), 'Nenhum pedido de plano gerado ainda.');
    renderOrdersInto($('clientPkgOrdersList'), allOrders.filter((o) => o.itemKind === 'credits'), 'Nenhuma recarga de pacote gerada ainda.');
  }

  function showCatalogLoadError(msg) {
    if (clientCatalogCache) return;
    const grid = $('clientPlansGrid');
    if (!grid) return;
    grid.innerHTML = `<div class="stage-feed-empty">Não carregou os planos. ${esc(msg)} <button class="btn btn-secondary btn-sm" type="button" data-retry-catalog>Tentar de novo</button></div>`;
  }

  let plansWatchTimer = null;

  function armPlansWatchdog() {
    if (plansWatchTimer) return;
    let tries = 0;
    plansWatchTimer = setInterval(() => {
      const grid = $('clientPlansGrid');
      const pending = grid && /Carregando planos/i.test(grid.textContent || '');
      if (!authState.authenticated || !pending) {
        if (!pending && plansWatchTimer) {
          clearInterval(plansWatchTimer);
          plansWatchTimer = null;
        }
        return;
      }
      tries += 1;
      if (tries >= 4) {
        clearInterval(plansWatchTimer);
        plansWatchTimer = null;
        showCatalogLoadError('Demorou demais.');
        return;
      }
      loadClientBillingCatalog();
    }, 2000);
  }

  let catalogFlight = null;
  async function loadClientBillingCatalog() {
    if (catalogFlight) return catalogFlight;
    catalogFlight = loadClientBillingCatalogNow();
    try {
      return await catalogFlight;
    } finally {
      catalogFlight = null;
    }
  }

  async function loadClientBillingCatalogNow() {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const { res, data } = await apiFetch('/v1/billing/catalog', { signal: ctrl.signal });
      if (res.ok && data?.ok) {
        renderClientBillingCatalog(data);
        return true;
      }
      showCatalogLoadError(data?.error || 'Resposta inválida do servidor.');
      return false;
    } catch {
      showCatalogLoadError('A rede demorou ou caiu.');
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  $('btnReloadPlano')?.addEventListener('click', () => {
    loadClientBillingCatalog();
    toast('Planos atualizados.', 'ok');
  });
  $('btnReloadPacotes')?.addEventListener('click', () => {
    loadClientBillingCatalog();
    toast('Pacotes e saldo atualizados.', 'ok');
  });

  async function handleBillingContainerClick(e) {
    if (e.target.closest('[data-retry-catalog]')) {
      const grid = $('clientPlansGrid');
      if (grid) grid.innerHTML = '<div class="stage-feed-empty">Carregando planos...</div>';
      loadClientBillingCatalog();
      return;
    }
    const buyBtn = e.target.closest('[data-buy-pix]');
    if (buyBtn) {
      buyBtn.disabled = true;
      try {
        await openMpPixCheckout(buyBtn.dataset.buyPix);
      } finally {
        buyBtn.disabled = false;
      }
      return;
    }
    const chkBtn = e.target.closest('[data-check-order]');
    if (chkBtn) {
      activeMpPaymentId = chkBtn.dataset.checkOrder;
      await checkMpPixPaymentNow(false);
    }
  }
  $('view-plano')?.addEventListener('click', handleBillingContainerClick);
  $('view-pacotes')?.addEventListener('click', handleBillingContainerClick);

  // ===== ADMIN: AUTOMATIC BILLING (MERCADO PAGO PIX + STRIPE) =====
  function renderAdminBilling(data) {
    const c = data?.config;
    if (c) {
      if ($('billingMpUrl')) $('billingMpUrl').textContent = c.mpWebhookUrl || '/v1/billing/webhook/mercadopago';
      if ($('billingPixUrl')) $('billingPixUrl').textContent = c.pixWebhookUrl || '/v1/billing/webhook/pix';
      if ($('billingPixSecret')) $('billingPixSecret').textContent = c.webhookSecret || '';
      if ($('billingStripeUrl')) $('billingStripeUrl').textContent = c.stripeWebhookUrl || '/v1/billing/webhook/stripe';
      if ($('billMpToken') && !$('billMpToken').matches(':focus')) {
        $('billMpToken').value = '';
        $('billMpToken').placeholder = c.hasMpAccessToken ? `Ativo (${c.mpAccessTokenMasked}) · vazio mantém` : 'APP_USR-...';
      }
      if ($('billSupportWa') && !$('billSupportWa').matches(':focus')) $('billSupportWa').value = c.supportWhatsapp || '';
      if ($('billPublicSignup')) $('billPublicSignup').checked = c.publicSignupEnabled !== false;
      if ($('billSignupRecovery')) $('billSignupRecovery').checked = c.signupRecoveryEnabled !== false;
      if ($('billTestPrice') && !$('billTestPrice').matches(':focus')) $('billTestPrice').value = ((c.testPriceCents || 9700) / 100).toFixed(2);
      if ($('billWeeklyPrice') && !$('billWeeklyPrice').matches(':focus')) $('billWeeklyPrice').value = ((c.weeklyPriceCents || 29700) / 100).toFixed(2);
      if ($('billMonthlyPrice') && !$('billMonthlyPrice').matches(':focus')) $('billMonthlyPrice').value = ((c.monthlyPriceCents || 69700) / 100).toFixed(2);
      if ($('billProPrice') && !$('billProPrice').matches(':focus')) $('billProPrice').value = ((c.proPriceCents || 149700) / 100).toFixed(2);
      if ($('billCredit1Amt') && !$('billCredit1Amt').matches(':focus')) $('billCredit1Amt').value = String(c.creditPack1Amount || c.creditPackAmount || 500);
      if ($('billCredit1Bonus') && !$('billCredit1Bonus').matches(':focus')) $('billCredit1Bonus').value = String(c.creditPack1Bonus ?? 0);
      if ($('billCreditPrice') && !$('billCreditPrice').matches(':focus')) $('billCreditPrice').value = ((c.creditPack1PriceCents || c.creditPackPriceCents || 19700) / 100).toFixed(2);
      if ($('billCredit2Amt') && !$('billCredit2Amt').matches(':focus')) $('billCredit2Amt').value = String(c.creditPack2Amount || 1000);
      if ($('billCredit2Bonus') && !$('billCredit2Bonus').matches(':focus')) $('billCredit2Bonus').value = String(c.creditPack2Bonus ?? 300);
      if ($('billCredit2Price') && !$('billCredit2Price').matches(':focus')) $('billCredit2Price').value = ((c.creditPack2PriceCents || 39700) / 100).toFixed(2);
      if ($('billCredit3Amt') && !$('billCredit3Amt').matches(':focus')) $('billCredit3Amt').value = String(c.creditPack3Amount || 2500);
      if ($('billCredit3Bonus') && !$('billCredit3Bonus').matches(':focus')) $('billCredit3Bonus').value = String(c.creditPack3Bonus ?? 800);
      if ($('billCredit3Price') && !$('billCredit3Price').matches(':focus')) $('billCredit3Price').value = ((c.creditPack3PriceCents || 79700) / 100).toFixed(2);
      if ($('billStripeKey') && !$('billStripeKey').matches(':focus')) {
        $('billStripeKey').value = '';
        $('billStripeKey').placeholder = c.hasStripeSecretKey ? `Ativa (${c.stripeSecretKeyMasked || 'env'}) · vazio mantém` : 'sk_live_...';
      }
      if ($('billStripeWhSec') && !$('billStripeWhSec').matches(':focus')) {
        $('billStripeWhSec').value = '';
        $('billStripeWhSec').placeholder = c.hasStripeWebhookSecret ? `Ativo (${c.stripeWebhookSecretMasked}) · vazio mantém` : 'whsec_...';
      }
      if ($('adminBillingPill')) {
        $('adminBillingPill').className = 'ai-pill ' + (c.hasMpAccessToken ? 'ok' : 'warn');
        $('adminBillingPill').textContent = c.hasMpAccessToken
          ? (c.hasStripeSecretKey ? 'MP Pix + Stripe' : 'Mercado Pago Ativo')
          : 'Cole Token MP';
      }
    }
    const list = data?.events || [];
    const box = $('adminBillingEventsList');
    if (!box) return;
    if (!list.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhuma renovação automática registrada ainda.</div>';
      return;
    }
    box.innerHTML = list.slice(0, 10).map((ev) => `
      <div class="item-row">
        <div class="item-row-main">
          <div class="item-row-title">
            <strong>${esc(ev.workspaceName)}</strong>
            <span class="mini-tag">${esc(ev.provider)}</span>
            ${ev.daysAdded ? `<span class="mini-tag">+${ev.daysAdded}d</span>` : ''}
            ${ev.creditsAdded ? `<span class="mini-tag">+${ev.creditsAdded} créd.</span>` : ''}
            ${ev.amountCents ? `<span class="mini-tag">R$ ${(ev.amountCents / 100).toFixed(2)}</span>` : ''}
          </div>
          <div class="item-row-meta">${esc(fmtT(ev.createdAt))} · ${esc(ev.externalEventId)}</div>
        </div>
      </div>
    `).join('');
  }

  async function loadAdminBilling() {
    const { res, data } = await apiFetch('/v1/admin/billing');
    if (res.ok && data.ok) renderAdminBilling(data);
  }

  $('btnSaveBilling')?.addEventListener('click', async () => {
    setSt($('adminBillingStatus'), 'Salvando...', 'warn');
    const mpTok = ($('billMpToken')?.value || '').trim();
    const sk = ($('billStripeKey')?.value || '').trim();
    const wh = ($('billStripeWhSec')?.value || '').trim();
    const { res, data } = await apiFetch('/v1/admin/billing/config', {
      method: 'POST',
      body: JSON.stringify({
        mpAccessToken: mpTok || '__KEEP__',
        supportWhatsapp: ($('billSupportWa')?.value || '').trim(),
        publicSignupEnabled: Boolean($('billPublicSignup')?.checked),
        signupRecoveryEnabled: Boolean($('billSignupRecovery')?.checked),
        testPriceCents: Math.round((Number($('billTestPrice')?.value || 97) || 97) * 100),
        weeklyPriceCents: Math.round((Number($('billWeeklyPrice')?.value || 297) || 297) * 100),
        monthlyPriceCents: Math.round((Number($('billMonthlyPrice')?.value || 697) || 697) * 100),
        proPriceCents: Math.round((Number($('billProPrice')?.value || 1497) || 1497) * 100),
        creditPack1Amount: Math.max(50, Math.round(Number($('billCredit1Amt')?.value || 500) || 500)),
        creditPack1Bonus: Math.max(0, Math.round(Number($('billCredit1Bonus')?.value || 0) || 0)),
        creditPack1PriceCents: Math.round((Number($('billCreditPrice')?.value || 197) || 197) * 100),
        creditPack2Amount: Math.max(50, Math.round(Number($('billCredit2Amt')?.value || 1000) || 1000)),
        creditPack2Bonus: Math.max(0, Math.round(Number($('billCredit2Bonus')?.value || 0) || 0)),
        creditPack2PriceCents: Math.round((Number($('billCredit2Price')?.value || 397) || 397) * 100),
        creditPack3Amount: Math.max(50, Math.round(Number($('billCredit3Amt')?.value || 2500) || 2500)),
        creditPack3Bonus: Math.max(0, Math.round(Number($('billCredit3Bonus')?.value || 0) || 0)),
        creditPack3PriceCents: Math.round((Number($('billCredit3Price')?.value || 797) || 797) * 100),
        stripeSecretKey: sk || '__KEEP__',
        stripeWebhookSecret: wh || '__KEEP__',
      }),
    });
    if (res.ok && data.ok) {
      renderAdminBilling(data);
      await loadClientBillingCatalog();
      setSt($('adminBillingStatus'), 'Preços & Mercado Pago salvos!', 'ok');
      toast('Cobrança e tabela de preços atualizadas.', 'ok');
    } else {
      setSt($('adminBillingStatus'), data.error || 'Erro ao salvar.', 'err');
    }
  });

  $('btnRotateBillingSecret')?.addEventListener('click', async () => {
    if (!confirm('Girar o secret do webhook Pix? Você precisará atualizar o secret no seu gateway.')) return;
    const { res, data } = await apiFetch('/v1/admin/billing/config', {
      method: 'POST',
      body: JSON.stringify({ rotateSecret: true }),
    });
    if (res.ok && data.ok) {
      renderAdminBilling(data);
      toast('Secret Pix girado.', 'ok');
    }
  });

  // ===== ADMIN: SECURITY, HONEYPOT, ACCESS CONTROL & ALERTS =====
  function renderSecuritySummary(summary, cfg) {
    if (!summary) return;
    if ($('secKpiEvents')) $('secKpiEvents').textContent = String(summary.events24h || 0);
    if ($('secKpiTraps')) $('secKpiTraps').textContent = String(summary.honeypot24h || 0);
    if ($('secKpiBans')) $('secKpiBans').textContent = String(summary.activeBans || 0);
    if ($('secKpiSessions')) $('secKpiSessions').textContent = String(summary.activeSessions || 0);
    if ($('secSessPill')) $('secSessPill').textContent = String(summary.activeSessions || 0);
    if ($('secBanPill')) $('secBanPill').textContent = String(summary.activeBans || 0);

    const unread = Number(summary.unreadAlerts || 0);
    const tabCnt = $('tabSecCount');
    if (tabCnt) {
      tabCnt.textContent = String(unread);
      tabCnt.style.display = unread > 0 ? '' : 'none';
    }
    const bar = $('secUnreadBar');
    if (bar) {
      bar.style.display = unread > 0 ? '' : 'none';
      if ($('secUnreadText')) $('secUnreadText').textContent = `${unread} alerta(s) crítico(s) não lido(s)`;
    }

    if (cfg && $('secShieldBadge')) {
      const locked = Boolean(cfg.lockdownMode);
      $('secShieldBadge').className = 'sec-shield-pill ' + (locked ? 'lockdown' : 'ok');
      $('secShieldBadge').textContent = locked ? 'LOCKDOWN ATIVO' : 'ESCUDO ATIVO';
    }
  }

  function fillSecurityRulesForm(cfg, traps) {
    if (cfg) {
      if ($('secLockdownToggle')) $('secLockdownToggle').checked = Boolean(cfg.lockdownMode);
      if ($('secAllowWebKeyToggle')) $('secAllowWebKeyToggle').checked = Boolean(cfg.allowWebKeyLogin);
      if ($('secHoneypotToggle')) $('secHoneypotToggle').checked = Boolean(cfg.honeypotEnabled);
      if ($('secInteractiveTrapToggle')) $('secInteractiveTrapToggle').checked = cfg.interactiveTrapEnabled !== false;
      if ($('secAntiHijackToggle')) $('secAntiHijackToggle').checked = cfg.antiHijackEnabled !== false;
      if ($('secAutoBanToggle')) $('secAutoBanToggle').checked = Boolean(cfg.honeypotAutoBan);
      if ($('secAdminWlOnlyToggle')) $('secAdminWlOnlyToggle').checked = Boolean(cfg.adminWhitelistOnly);
      if ($('secAdminCountries')) $('secAdminCountries').value = cfg.adminAllowedCountries || '';
      if ($('secMaxFailsInput')) $('secMaxFailsInput').value = String(cfg.bruteForceMaxFails ?? 5);
      if ($('secTrapBanHours')) $('secTrapBanHours').value = String(cfg.honeypotBanHours ?? 168);
      if ($('secTarpitMs')) $('secTarpitMs').value = String(cfg.honeypotTarpitMs ?? 950);
      if ($('secAlertWaPhone')) $('secAlertWaPhone').value = cfg.alertWhatsappPhone || '';
      if ($('secAlertWebhookUrl')) $('secAlertWebhookUrl').value = cfg.alertWebhookUrl || '';
      if ($('secAlertMinSev')) $('secAlertMinSev').value = cfg.alertMinSeverity || 'high';
    }
    if (Array.isArray(traps) && $('secTrapsList')) {
      $('secTrapsList').innerHTML = traps.map((t) => `<li>${esc(t)}</li>`).join('');
    }
  }

  async function loadSecurityCanaries() {
    const { res, data } = await apiFetch('/v1/admin/security/canaries');
    if (!res.ok || !data.ok) return;
    const box = $('secCanariesList');
    if (!box) return;
    const list = data.canaries || [];
    if (!list.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhuma chave isca cadastrada.</div>';
      return;
    }
    box.innerHTML = list.map((c) => `
      <div class="item-row${c.hits > 0 ? ' is-danger' : ''}">
        <div class="item-row-main">
          <div class="item-row-title">
            <span>${esc(c.label)}</span>
            <span class="mini-tag ${c.hits > 0 ? 'err' : 'ok'}">${c.hits} acionamento(s)</span>
          </div>
          <div class="item-row-meta mono">${esc(c.token)}${c.lastHitIp ? ` · Último IP: ${esc(c.lastHitIp)}` : ''}</div>
        </div>
        <div class="item-row-actions">
          <button class="btn btn-secondary btn-sm" type="button" data-copy-canary="${esc(c.token)}">Copiar</button>
          <button class="btn btn-danger btn-sm" type="button" data-del-canary="${esc(c.id)}">Excluir</button>
        </div>
      </div>`).join('');
  }

  function renderSecurityEvents(events) {
    const box = $('secEventsList');
    if (!box) return;
    if (!events || !events.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhum evento capturado neste filtro ainda.</div>';
      return;
    }
    const sevClass = (s) => (s === 'critical' || s === 'high' ? 'err' : s === 'medium' ? 'warn' : 'ok');
    const actLabels = {
      auto_banned: 'AUTO-BAN',
      tarpit: 'TARPIT',
      blocked: 'BLOQUEADO',
      revoked: 'REVOGADO',
      whitelisted_warn: 'WHITELIST',
      logged: 'REGISTRADO',
    };
    box.innerHTML = events.map((ev) => {
      const geoParts = [ev.country, ev.city, ev.isp].filter(Boolean);
      const geoTxt = geoParts.length ? geoParts.join(' · ') : 'Rede local / resolvendo';
      const proxyTag = ev.isProxy ? '<span class="mini-tag err">VPN/PROXY</span>' : '';
      const actLabel = actLabels[ev.actionTaken] || ev.actionTaken;
      const actCls = ev.actionTaken === 'auto_banned' || ev.actionTaken === 'blocked' ? 'err' : ev.actionTaken === 'tarpit' ? 'warn' : '';
      const canBan = ev.ip && ev.ip !== '127.0.0.1' && ev.ip !== secOverviewCache?.myIp;
      const fpDump = JSON.stringify({
        ip: ev.ip,
        forwardedFor: ev.forwardedFor || undefined,
        geo: geoParts.length ? { country: ev.country, region: ev.region, city: ev.city, isp: ev.isp, asn: ev.asn, proxy: ev.isProxy } : 'local',
        userAgent: ev.userAgent,
        referer: ev.referer || undefined,
        acceptLang: ev.acceptLang || undefined,
        headers: ev.headers,
      }, null, 2);
      return `
        <div class="sec-event-card sev-${esc(ev.severity)}">
          <div class="sec-ev-top">
            <div class="sec-ev-badges">
              <span class="mini-tag ${sevClass(ev.severity)}">${esc(String(ev.severity || '').toUpperCase())}</span>
              <span class="mini-tag">${esc(ev.ruleId)}</span>
              <span class="mini-tag ${actCls}">${esc(actLabel)}</span>
              ${proxyTag}
            </div>
            <span class="td-time">${esc(fmtT(ev.at))}</span>
          </div>
          <div class="sec-ev-top">
            <span class="sec-ev-ip">${esc(ev.ip)}</span>
            <span class="sec-ev-geo">${esc(geoTxt)}${ev.asn ? ' · ' + esc(ev.asn) : ''}</span>
          </div>
          <div class="sec-ev-path">${esc(ev.method || 'GET')} ${esc(ev.path || '/')}${ev.userEmail ? ' · ' + esc(ev.userEmail) : ''}</div>
          ${ev.payloadSnippet ? `<div class="sec-ev-snippet">${esc(ev.payloadSnippet)}</div>` : ''}
          <div class="sec-ev-foot">
            <details class="sec-ev-details" style="flex:1 1 200px">
              <summary>Fingerprint &amp; headers (${esc((ev.userAgent || 'sem UA').slice(0, 48))})</summary>
              <pre>${esc(fpDump)}</pre>
            </details>
            ${canBan ? `
            <div class="item-row-actions">
              <a class="btn btn-secondary btn-sm" href="/v1/admin/security/export?ip=${encodeURIComponent(ev.ip)}&format=json" download>Dossiê</a>
              <button class="btn btn-danger btn-sm" type="button" data-sec-ban-ip="${esc(ev.ip)}" data-sec-ban-rule="${esc(ev.ruleId)}">Banir IP</button>
              <button class="btn btn-secondary btn-sm" type="button" data-sec-wl-ip="${esc(ev.ip)}">Whitelist</button>
            </div>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  function renderSecuritySessions(sessions) {
    const box = $('secSessionsList');
    if (!box) return;
    if (!sessions || !sessions.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhuma sessão ativa encontrada.</div>';
      return;
    }
    box.innerHTML = sessions.map((s) => `
      <div class="item-row">
        <div class="item-row-main">
          <div class="item-row-title">
            <span>${esc(s.workspaceName)}</span>
            <span class="mini-tag ${s.role === 'admin' ? 'ok' : 'warn'}">${s.role === 'admin' ? 'ADMIN' : 'CLIENTE'}</span>
            <span class="mini-tag">${esc(s.authMethod === 'apikey' ? 'API KEY' : 'E-MAIL')}</span>
            ${s.isCurrent ? '<span class="mini-tag ok">ESTA SESSÃO</span>' : ''}
          </div>
          <div class="item-row-meta">
            ${esc(s.email)} · IP <strong>${esc(s.ip || '—')}</strong> · ${esc(s.deviceLabel)}<br/>
            Login: ${esc(fmtT(s.createdAt))} · Última atividade: ${esc(fmtT(s.lastSeenAt))}
          </div>
        </div>
        ${s.isCurrent ? '' : `
        <div class="item-row-actions">
          <button class="btn btn-danger btn-sm" type="button" data-sec-kill-sess="${esc(s.id)}">Derrubar</button>
        </div>`}
      </div>
    `).join('');
  }

  function renderSecurityBansAndWhitelist(bans, whitelist, myIp) {
    if ($('secMyIpVal') && myIp) $('secMyIpVal').textContent = myIp;
    const bansBox = $('secBansList');
    if (bansBox) {
      if (!bans || !bans.length) {
        bansBox.innerHTML = '<div class="stage-feed-empty">Nenhum IP banido no momento.</div>';
      } else {
        bansBox.innerHTML = bans.map((b) => `
          <div class="item-row is-danger">
            <div class="item-row-main">
              <div class="item-row-title">
                <span class="mono">${esc(b.ip)}</span>
                <span class="mini-tag err">${esc(b.source === 'manual' ? 'MANUAL' : 'AUTO')}</span>
                <span class="mini-tag">${esc(b.ruleId)}</span>
                <span class="mini-tag">${b.hits} hit(s)</span>
              </div>
              <div class="item-row-meta">
                ${esc(b.reason)}${b.geoSummary ? ' · ' + esc(b.geoSummary) : ''}<br/>
                Expira: ${b.expiresAt ? esc(fmtT(b.expiresAt)) : 'Permanente'}
              </div>
            </div>
            <div class="item-row-actions">
              <button class="btn btn-secondary btn-sm" type="button" data-sec-unban="${esc(b.ip)}">Desbanir</button>
            </div>
          </div>
        `).join('');
      }
    }

    const wlBox = $('secWhitelistList');
    if (wlBox) {
      if (!whitelist || !whitelist.length) {
        wlBox.innerHTML = '<div class="stage-feed-empty">Nenhum IP cadastrado na whitelist ainda.</div>';
      } else {
        wlBox.innerHTML = whitelist.map((w) => `
          <div class="item-row">
            <div class="item-row-main">
              <div class="item-row-title">
                <span class="mono">${esc(w.ip)}</span>
                <span class="mini-tag ok">PROTEGIDO</span>
              </div>
              <div class="item-row-meta">${esc(w.label || 'IP confiável')} · Adicionado ${esc(fmtT(w.createdAt))}</div>
            </div>
            <div class="item-row-actions">
              <button class="btn btn-danger btn-sm" type="button" data-sec-del-wl="${esc(w.ip)}">Remover</button>
            </div>
          </div>
        `).join('');
      }
    }
  }

  async function loadSecurityOverviewAndEvents(silent = false) {
    const ipQ = encodeURIComponent(($('secIpSearch')?.value || '').trim());
    const catQ = encodeURIComponent(secCategoryFilter);
    const [ov, ev] = await Promise.all([
      apiFetch('/v1/admin/security/overview'),
      apiFetch(`/v1/admin/security/events?category=${catQ}&ip=${ipQ}&limit=100`),
    ]);
    if (ov.res.ok && ov.data.ok) {
      secOverviewCache = ov.data;
      renderSecuritySummary(ov.data.summary, ov.data.config);
      if (!silent) fillSecurityRulesForm(ov.data.config, ov.data.traps);
      if ($('secMyIpVal')) $('secMyIpVal').textContent = ov.data.myIp || '—';
    }
    if (ev.res.ok && ev.data.ok) {
      renderSecurityEvents(ev.data.events || []);
      if (ev.data.summary) renderSecuritySummary(ev.data.summary, secOverviewCache?.config);
    }
  }

  async function loadSecuritySessions() {
    const { res, data } = await apiFetch('/v1/admin/security/sessions');
    if (res.ok && data.ok) {
      renderSecuritySessions(data.sessions || []);
      if ($('secSessPill')) $('secSessPill').textContent = String((data.sessions || []).length);
      if ($('secKpiSessions')) $('secKpiSessions').textContent = String((data.sessions || []).length);
    }
  }

  async function loadSecurityBans() {
    const { res, data } = await apiFetch('/v1/admin/security/bans');
    if (res.ok && data.ok) {
      renderSecurityBansAndWhitelist(data.bans || [], data.whitelist || [], data.myIp || '');
      if ($('secBanPill')) $('secBanPill').textContent = String((data.bans || []).length);
      if ($('secKpiBans')) $('secKpiBans').textContent = String((data.bans || []).length);
    }
  }

  async function loadSecurityAll() {
    await Promise.all([
      loadSecurityOverviewAndEvents(false),
      loadSecuritySessions(),
      loadSecurityBans(),
      loadSecurityCanaries(),
    ]);
  }

  document.querySelectorAll('[data-sec-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sub = btn.dataset.secSub;
      document.querySelectorAll('[data-sec-sub]').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
      if ($('secPaneRadar')) $('secPaneRadar').style.display = sub === 'radar' ? '' : 'none';
      if ($('secPaneSessions')) $('secPaneSessions').style.display = sub === 'sessions' ? '' : 'none';
      if ($('secPaneBans')) $('secPaneBans').style.display = sub === 'bans' ? '' : 'none';
      if ($('secPaneRules')) $('secPaneRules').style.display = sub === 'rules' ? '' : 'none';
      if (sub === 'sessions') loadSecuritySessions();
      if (sub === 'bans') loadSecurityBans();
      if (sub === 'radar') loadSecurityOverviewAndEvents(true);
    });
  });

  document.querySelectorAll('[data-sec-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      secCategoryFilter = btn.dataset.secCat || 'all';
      document.querySelectorAll('[data-sec-cat]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      loadSecurityOverviewAndEvents(true);
    });
  });

  let secSearchDebounce = null;
  $('secIpSearch')?.addEventListener('input', () => {
    clearTimeout(secSearchDebounce);
    secSearchDebounce = setTimeout(() => loadSecurityOverviewAndEvents(true), 240);
  });

  $('btnReloadSecurity')?.addEventListener('click', () => {
    loadSecurityAll();
    toast('Telemetria de defesa atualizada.', 'ok');
  });

  $('btnSecAckAll')?.addEventListener('click', async () => {
    const { res, data } = await apiFetch('/v1/admin/security/ack', { method: 'POST', body: '{}' });
    if (res.ok && data.ok) {
      renderSecuritySummary(data.summary, secOverviewCache?.config);
      toast('Alertas marcados como lidos.', 'ok');
    }
  });

  $('btnSecClearEvents')?.addEventListener('click', async () => {
    if (!confirm('Limpar todo o histórico de eventos de segurança?')) return;
    const { res, data } = await apiFetch('/v1/admin/security/events', { method: 'DELETE' });
    if (res.ok && data.ok) {
      renderSecuritySummary(data.summary, secOverviewCache?.config);
      renderSecurityEvents([]);
      toast('Log de segurança limpo.');
    }
  });

  $('secEventsList')?.addEventListener('click', async (e) => {
    const banBtn = e.target.closest('[data-sec-ban-ip]');
    if (banBtn) {
      const ip = banBtn.dataset.secBanIp;
      const rule = banBtn.dataset.secBanRule || 'MANUAL';
      const { res, data } = await apiFetch('/v1/admin/security/bans', {
        method: 'POST',
        body: JSON.stringify({ ip, reason: `Banido pelo radar (${rule})`, durationHours: 168 }),
      });
      if (res.ok && data.ok) {
        toast(`IP ${ip} banido por 7 dias.`, 'ok');
        await Promise.all([loadSecurityBans(), loadSecurityOverviewAndEvents(true)]);
      } else {
        toast(data.error || 'Erro ao banir IP.', 'err');
      }
      return;
    }
    const wlBtn = e.target.closest('[data-sec-wl-ip]');
    if (wlBtn) {
      const ip = wlBtn.dataset.secWlIp;
      const { res } = await apiFetch('/v1/admin/security/whitelist', {
        method: 'POST',
        body: JSON.stringify({ ip, label: 'Liberado via Radar' }),
      });
      if (res.ok) {
        toast(`IP ${ip} adicionado à Whitelist.`, 'ok');
        await loadSecurityBans();
      }
    }
  });

  $('secSessionsList')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-sec-kill-sess]');
    if (!btn) return;
    const { res, data } = await apiFetch(`/v1/admin/security/sessions/${encodeURIComponent(btn.dataset.secKillSess)}`, { method: 'DELETE' });
    if (res.ok && data.ok) {
      renderSecuritySessions(data.sessions || []);
      toast('Sessão encerrada na hora.', 'ok');
      await loadSecurityOverviewAndEvents(true);
    }
  });

  $('btnSecRevokeClients')?.addEventListener('click', async () => {
    if (!confirm('Encerrar TODAS as sessões ativas de clientes agora?')) return;
    const { res, data } = await apiFetch('/v1/admin/security/sessions/revoke-clients', { method: 'POST', body: '{}' });
    if (res.ok && data.ok) {
      renderSecuritySessions(data.sessions || []);
      toast(`${data.removed || 0} sessão(ões) de cliente encerrada(s).`, 'ok');
      await loadSecurityOverviewAndEvents(true);
    }
  });

  $('btnSecWhitelistMe')?.addEventListener('click', async () => {
    const { res, data } = await apiFetch('/v1/admin/security/whitelist', {
      method: 'POST',
      body: JSON.stringify({ label: 'IP Admin principal' }),
    });
    if (res.ok && data.ok) {
      toast(`Seu IP (${data.item?.ip}) foi protegido na Whitelist.`, 'ok');
      await loadSecurityBans();
    }
  });

  $('btnSecAddBan')?.addEventListener('click', async () => {
    const ip = ($('secBanIpInput')?.value || '').trim();
    const durationHours = Number($('secBanDurSelect')?.value ?? 168);
    const reason = ($('secBanReasonInput')?.value || 'Banido manualmente').trim();
    setSt($('secBanStatus'), 'Banindo IP...', 'warn');
    const { res, data } = await apiFetch('/v1/admin/security/bans', {
      method: 'POST',
      body: JSON.stringify({ ip, durationHours, reason }),
    });
    if (res.ok && data.ok) {
      $('secBanIpInput').value = '';
      setSt($('secBanStatus'), `IP ${ip} banido.`, 'ok');
      toast(`IP ${ip} bloqueado no perímetro.`, 'ok');
      await Promise.all([loadSecurityBans(), loadSecurityOverviewAndEvents(true)]);
    } else {
      setSt($('secBanStatus'), data.error || 'Erro ao banir IP.', 'err');
    }
  });

  $('secBansList')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-sec-unban]');
    if (!btn) return;
    const { res } = await apiFetch(`/v1/admin/security/bans/${encodeURIComponent(btn.dataset.secUnban)}`, { method: 'DELETE' });
    if (res.ok) {
      toast(`IP ${btn.dataset.secUnban} desbanido.`, 'ok');
      await Promise.all([loadSecurityBans(), loadSecurityOverviewAndEvents(true)]);
    }
  });

  $('secWhitelistList')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-sec-del-wl]');
    if (!btn) return;
    const { res } = await apiFetch(`/v1/admin/security/whitelist/${encodeURIComponent(btn.dataset.secDelWl)}`, { method: 'DELETE' });
    if (res.ok) {
      toast('IP removido da Whitelist.');
      await loadSecurityBans();
    }
  });

  $('btnSecExportJson')?.addEventListener('click', () => {
    const ip = encodeURIComponent(($('secIpSearch')?.value || '').trim());
    window.location.href = `/v1/admin/security/export?ip=${ip}&format=json`;
  });
  $('btnSecExportCsv')?.addEventListener('click', () => {
    const ip = encodeURIComponent(($('secIpSearch')?.value || '').trim());
    window.location.href = `/v1/admin/security/export?ip=${ip}&format=csv`;
  });

  $('btnAddCanary')?.addEventListener('click', async () => {
    const label = ($('newCanaryLabel')?.value || '').trim() || 'Chave isca personalizada';
    const { res, data } = await apiFetch('/v1/admin/security/canaries', {
      method: 'POST',
      body: JSON.stringify({ label }),
    });
    if (res.ok && data.ok) {
      if ($('newCanaryLabel')) $('newCanaryLabel').value = '';
      toast('Nova chave isca criada.', 'ok');
      await loadSecurityCanaries();
    }
  });

  $('secCanariesList')?.addEventListener('click', async (e) => {
    const cp = e.target.closest('[data-copy-canary]');
    if (cp) {
      try {
        await navigator.clipboard.writeText(cp.dataset.copyCanary);
        toast('Chave isca copiada.', 'ok');
      } catch { toast('Copie manualmente.'); }
      return;
    }
    const del = e.target.closest('[data-del-canary]');
    if (del) {
      const { res } = await apiFetch(`/v1/admin/security/canaries/${encodeURIComponent(del.dataset.delCanary)}`, { method: 'DELETE' });
      if (res.ok) {
        toast('Chave isca removida.');
        await loadSecurityCanaries();
      }
    }
  });

  $('btnSecSaveCfg')?.addEventListener('click', async () => {
    setSt($('secCfgStatus'), 'Salvando políticas...', 'warn');
    const payload = {
      lockdownMode: Boolean($('secLockdownToggle')?.checked),
      allowWebKeyLogin: Boolean($('secAllowWebKeyToggle')?.checked),
      honeypotEnabled: Boolean($('secHoneypotToggle')?.checked),
      interactiveTrapEnabled: Boolean($('secInteractiveTrapToggle')?.checked),
      antiHijackEnabled: Boolean($('secAntiHijackToggle')?.checked),
      honeypotAutoBan: Boolean($('secAutoBanToggle')?.checked),
      adminWhitelistOnly: Boolean($('secAdminWlOnlyToggle')?.checked),
      adminAllowedCountries: ($('secAdminCountries')?.value || '').trim(),
      bruteForceMaxFails: Number($('secMaxFailsInput')?.value || 5),
      honeypotBanHours: Number($('secTrapBanHours')?.value ?? 168),
      honeypotTarpitMs: Number($('secTarpitMs')?.value ?? 950),
      alertWhatsappPhone: ($('secAlertWaPhone')?.value || '').trim(),
      alertWebhookUrl: ($('secAlertWebhookUrl')?.value || '').trim(),
      alertMinSeverity: $('secAlertMinSev')?.value || 'high',
    };
    const { res, data } = await apiFetch('/v1/admin/security/config', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.ok && data.ok) {
      setSt($('secCfgStatus'), 'Políticas de defesa salvas na VPS.', 'ok');
      toast('Políticas de segurança atualizadas.', 'ok');
      await loadSecurityAll();
    } else {
      setSt($('secCfgStatus'), data.error || 'Erro ao salvar.', 'err');
    }
  });

  $('btnSecTestAlert')?.addEventListener('click', async () => {
    setSt($('secCfgStatus'), 'Disparando teste de ratoeira e alerta...', 'warn');
    const { res, data } = await apiFetch('/v1/admin/security/test-alert', {
      method: 'POST',
      body: JSON.stringify({ sampleIp: '198.51.100.42' }),
    });
    if (res.ok && data.ok) {
      const waOk = data.delivery?.results?.whatsapp?.ok;
      const whOk = data.delivery?.results?.webhook?.ok;
      const extras = [waOk ? 'WhatsApp OK' : null, whOk ? 'Webhook OK' : null].filter(Boolean).join(' · ');
      setSt($('secCfgStatus'), `Teste registrado no Radar!${extras ? ' (' + extras + ')' : ''}`, 'ok');
      toast('Evento de teste capturado no Radar.', 'ok');
      await loadSecurityOverviewAndEvents(true);
    } else {
      setSt($('secCfgStatus'), data.error || 'Erro no teste.', 'err');
    }
  });

  // ===== ACERTO & SPLIT 50/50 · RECONCILIAÇÃO NOCTRA & RATOEIRA FINANCEIRA =====
  function fmtMoneyCur(val, cur = 'BRL') {
    const c = String(cur || splitCache?.config?.currency || 'BRL').toUpperCase();
    const loc = c === 'MXN' ? 'es-MX' : c === 'USD' ? 'en-US' : 'pt-BR';
    try {
      return new Intl.NumberFormat(loc, { style: 'currency', currency: c }).format(Number(val || 0));
    } catch {
      return `${c} ${Number(val || 0).toFixed(2)}`;
    }
  }

  function switchSplitSub(sub) {
    document.querySelectorAll('[data-sp-sub]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.spSub === sub)));
    if ($('spPanePaid')) $('spPanePaid').style.display = sub === 'paid' ? '' : 'none';
    if ($('spPaneUnpaid')) $('spPaneUnpaid').style.display = sub === 'unpaid' ? '' : 'none';
    if ($('spPaneTrap')) $('spPaneTrap').style.display = sub === 'trap' ? '' : 'none';
    if ($('spPaneRules')) $('spPaneRules').style.display = sub === 'rules' ? '' : 'none';
  }

  function renderSplitPaidList() {
    const box = $('spPaidList');
    if (!box || !splitCache) return;
    const isAdmin = Boolean(splitCache.isAdmin);
    const q = ($('spSearchInput')?.value || '').trim().toLowerCase();
    const cur = splitCache.config?.currency || 'BRL';

    let items = (splitCache.paidItems || []).slice();
    if (splitFilter === 'attributed') items = items.filter((i) => i.attributed && i.status !== 'refunded');
    else if (splitFilter === 'refunded') items = items.filter((i) => i.status === 'refunded');
    else if (splitFilter === 'settled') items = items.filter((i) => i.status === 'settled');

    if (q) {
      items = items.filter((i) =>
        `${i.phone} ${i.customerName} ${i.offerName} ${i.orderRef} ${i.source} ${i.proofNote}`.toLowerCase().includes(q)
      );
    }

    if (!items.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhuma venda neste filtro ainda. Use "Sincronizar Noctra", conecte seu webhook de checkout ou clique em "+ Lançar manual".</div>';
      return;
    }

    const stTag = (st, attr) => {
      if (st === 'refunded') return '<span class="mini-tag err">ESTORNADO</span>';
      if (st === 'settled') return '<span class="mini-tag ok">FECHADO</span>';
      if (st === 'disputed') return '<span class="mini-tag warn">DISPUTA</span>';
      return attr ? '<span class="mini-tag ok">PAGO · ABERTO</span>' : '<span class="mini-tag">ORGÂNICO</span>';
    };

    box.innerHTML = items.map((it) => {
      const c = it.currency || cur;
      const canAct = isAdmin && it.status !== 'settled';
      return `
        <div class="item-row${it.status === 'refunded' ? ' is-danger' : it.status === 'disputed' ? ' is-warn-card' : ''}">
          <div class="item-row-main">
            <div class="item-row-title">
              <span>${esc(it.customerName || 'Cliente')}</span>
              <span class="mono" style="font-size:0.73rem;color:var(--ink-2)">+${esc(it.phone)}</span>
              <span class="mini-tag">${esc(String(it.source || '').toUpperCase())}</span>
              ${it.offerName ? `<span class="mini-tag">${esc(it.offerName)}</span>` : ''}
              ${stTag(it.status, it.attributed)}
            </div>
            <div class="split-money-strip">
              <span>Bruto <strong>${esc(fmtMoneyCur(it.grossAmount, c))}</strong></span>
              ${it.feeAmount > 0 ? `<span>Taxa ${esc(fmtMoneyCur(it.feeAmount, c))}</span>` : ''}
              <span>Líq. <strong>${esc(fmtMoneyCur(it.netAmount, c))}</strong></span>
              <span class="is-op">Você (${it.operatorPct}%): ${esc(fmtMoneyCur(it.operatorShare, c))}</span>
              <span>Parceiro: ${esc(fmtMoneyCur(it.partnerShare, c))}</span>
            </div>
            <div class="split-proof-line">
              ${esc(fmtT(it.paidAt))}${it.orderRef ? ' · Ref ' + esc(it.orderRef) : ''} · ${esc(it.proofNote || 'Confirmado')}
            </div>
          </div>
          ${canAct ? `
          <div class="item-row-actions">
            ${it.status !== 'refunded' ? `<button class="btn btn-danger btn-sm" type="button" data-sp-status="${esc(it.id)}" data-sp-next="refunded">Estornar</button>` : `<button class="btn btn-secondary btn-sm" type="button" data-sp-status="${esc(it.id)}" data-sp-next="confirmed">Restaurar</button>`}
          </div>` : ''}
        </div>
      `;
    }).join('');
  }

  function renderSplitSummary(data) {
    splitCache = data;
    const cfg = data.config || {};
    const t = data.totals || {};
    const cur = cfg.currency || 'BRL';

    if ($('splitRuleBadge')) $('splitRuleBadge').textContent = `${cfg.operatorPct ?? 50}% / ${cfg.partnerPct ?? 50}% · ${cur}`;
    if ($('spKpiNet')) $('spKpiNet').textContent = fmtMoneyCur(t.netConfirmed || 0, cur);
    if ($('spKpiGrossMeta')) $('spKpiGrossMeta').textContent = `Bruto ${fmtMoneyCur(t.grossConfirmed || 0, cur)} · ${t.confirmedCount || 0} venda(s)${t.refundedCount ? ' · ' + t.refundedCount + ' est.' : ''}`;
    if ($('spKpiOpLabel')) $('spKpiOpLabel').textContent = `Sua Parte (${cfg.operatorPct ?? 50}%)`;
    if ($('spKpiOpShare')) $('spKpiOpShare').textContent = fmtMoneyCur(t.operatorConfirmed || 0, cur);
    if ($('spKpiPartMeta')) $('spKpiPartMeta').textContent = `${cfg.partnerName || 'Parceiro'}: ${fmtMoneyCur(t.partnerConfirmed || 0, cur)}`;
    if ($('spKpiPending')) $('spKpiPending').textContent = fmtMoneyCur(t.pendingPayoutOperator || 0, cur);
    if ($('spKpiSettledMeta')) $('spKpiSettledMeta').textContent = `Já repassado: ${fmtMoneyCur(t.operatorSettled || 0, cur)} (${t.openPayoutCount || 0} abertas)`;
    if ($('spKpiDiv')) $('spKpiDiv').textContent = String(t.openDivergencesCount || 0);
    if ($('spKpiClicksMeta')) $('spKpiClicksMeta').textContent = `${t.trackedClicksTotal || 0} clique(s) · ${t.openRecoveriesCount || 0} não pago(s)`;

    if ($('spPaidPill')) $('spPaidPill').textContent = String(t.confirmedCount || 0);
    if ($('spUnpaidPill')) $('spUnpaidPill').textContent = String(t.openRecoveriesCount || 0);
    if ($('spTrapPill')) $('spTrapPill').textContent = String(t.openDivergencesCount || 0);

    const tabCnt = $('tabSplitCount');
    if (tabCnt) {
      const alerts = Number(t.openDivergencesCount || 0);
      tabCnt.textContent = String(alerts);
      tabCnt.style.display = alerts > 0 ? '' : 'none';
    }

    const alertBar = $('spAlertBanner');
    if (alertBar) {
      const alerts = Number(t.openDivergencesCount || 0);
      alertBar.style.display = alerts > 0 ? '' : 'none';
      if ($('spAlertText')) $('spAlertText').textContent = `${alerts} lead(s) afirmaram pagamento/comprovante no WA sem confirmação na gateway.`;
    }

    const silBar = $('spSilenceBanner');
    if (silBar) {
      const sil = data.silenceSentinel;
      silBar.style.display = sil?.active ? 'flex' : 'none';
      if ($('spSilenceText') && sil?.message) $('spSilenceText').textContent = sil.message;
    }

    if ($('spSyncStatus')) {
      $('spSyncStatus').textContent = cfg.lastSyncStatus
        ? `${cfg.lastSyncStatus}${cfg.lastSyncAt ? ' (' + fmtT(cfg.lastSyncAt) + ')' : ''}`
        : (data.trackingConfigured
            ? 'Noctra conectado: clique em "Sincronizar Noctra" para puxar vendas confirmadas (pos_venda) e cruzar automaticamente.'
            : 'Conecte o Noctra na aba Fila ou configure o webhook da gateway na aba Automação para reconciliar automaticamente.');
    }

    // Share statement URL
    if ($('spShareUrlDisplay')) $('spShareUrlDisplay').textContent = data.shareUrl || 'Link indisponível';
    if ($('btnSpOpenShare') && data.shareUrl) $('btnSpOpenShare').href = data.shareUrl;

    // Fill Rules form
    if ($('spCfgPartner')) $('spCfgPartner').value = cfg.partnerName || 'Parceiro';
    if ($('spCfgOpPct')) $('spCfgOpPct').value = String(cfg.operatorPct ?? 50);
    if ($('spCfgCurrency')) $('spCfgCurrency').value = cfg.currency || 'BRL';
    if ($('spCfgFeePct')) $('spCfgFeePct').value = String(cfg.gatewayFeePct ?? 0);
    if ($('spCfgFeeFixed')) $('spCfgFeeFixed').value = String(cfg.gatewayFeeFixed ?? 0);
    if ($('spCfgAttrHours')) $('spCfgAttrHours').value = String(cfg.attributionHours ?? 72);
    if ($('spCfgDivMin')) $('spCfgDivMin').value = String(cfg.alertDivergenceMin ?? 30);
    if ($('spCfgSilClicks')) $('spCfgSilClicks').value = String(cfg.alertSilenceClicks ?? 15);
    if ($('spCfgSilHours')) $('spCfgSilHours').value = String(cfg.alertSilenceHours ?? 12);
    if ($('spCfgAutoTrack')) $('spCfgAutoTrack').checked = Boolean(cfg.autoTrackLinks);
    if ($('spCfgAutoNoctra')) $('spCfgAutoNoctra').checked = Boolean(cfg.autoReconcileNoctra);
    if ($('spCfgShareEn')) $('spCfgShareEn').checked = Boolean(cfg.shareEnabled);

    // Restrict admin-only controls for partner accounts
    const isAdmin = Boolean(data.isAdmin);
    if ($('btnSpSaveCfg')) $('btnSpSaveCfg').disabled = !isAdmin;
    if ($('btnSpOpenSettle')) $('btnSpOpenSettle').style.display = isAdmin ? '' : 'none';
    if ($('btnSpCreateSettle2')) $('btnSpCreateSettle2').style.display = isAdmin ? '' : 'none';
    if ($('btnSpToggleManual')) $('btnSpToggleManual').style.display = isAdmin ? '' : 'none';
    if ($('btnSpRotateShare')) $('btnSpRotateShare').style.display = isAdmin ? '' : 'none';

    renderSplitPaidList();

    // Render Unpaid Open Recoveries
    const unpaidBox = $('spUnpaidList');
    if (unpaidBox) {
      const list = data.unpaidItems || [];
      if (!list.length) {
        unpaidBox.innerHTML = '<div class="stage-feed-empty">Nenhum lead disparado em aberto neste período.</div>';
      } else {
        unpaidBox.innerHTML = list.map((u) => `
          <div class="item-row${u.claimStatus === 'divergence' ? ' is-danger' : u.clicks > 0 ? ' is-warn-card' : ''}">
            <div class="item-row-main">
              <div class="item-row-title">
                <span>${esc(u.name || 'Sem nome')}</span>
                <span class="mono" style="font-size:0.73rem;color:var(--ink-2)">+${esc(u.phone)}</span>
                <span class="mini-tag">${esc(u.occasion || 'geral')}</span>
                ${u.clicks > 0 ? `<span class="mini-tag ok">CLICOU ${u.clicks}x</span>` : '<span class="mini-tag">SEM CLIQUE</span>'}
                ${u.claimStatus === 'divergence' ? '<span class="mini-tag err">DIVERGÊNCIA</span>' : u.claimStatus === 'pending' ? '<span class="mini-tag warn">DISSE PAGO</span>' : ''}
              </div>
              <div class="item-row-meta">
                Enviado ${esc(fmtT(u.sentAt))}${u.lastClickAt ? ' · Último clique ' + esc(fmtT(u.lastClickAt)) : ''}${u.lastReplyText ? ' · Respondeu: "' + esc(u.lastReplyText.slice(0, 70)) + '"' : ''}
              </div>
            </div>
          </div>`).join('');
      }
    }

    // Render Divergences / Payment Claims
    const divBox = $('spDivergenceList');
    if (divBox) {
      const claims = data.divergences || [];
      if (!claims.length) {
        divBox.innerHTML = '<div class="stage-feed-empty">Nenhuma alegação de pagamento ou divergência registrada ainda.</div>';
      } else {
        divBox.innerHTML = claims.map((c) => {
          const isDiv = c.status === 'divergence';
          const isPend = c.status === 'pending';
          const tag = isDiv
            ? '<span class="mini-tag err">DIVERGÊNCIA</span>'
            : isPend
              ? '<span class="mini-tag warn">AGUARDANDO GATEWAY</span>'
              : c.status === 'matched'
                ? '<span class="mini-tag ok">CONFIRMADO</span>'
                : '<span class="mini-tag">DISPENSADO</span>';
          const canResolve = isAdmin && (isDiv || isPend);
          return `
            <div class="item-row${isDiv ? ' is-danger' : isPend ? ' is-warn-card' : ''}">
              <div class="item-row-main">
                <div class="item-row-title">
                  <span>${esc(c.pushName || 'Lead')}</span>
                  <span class="mono" style="font-size:0.73rem;color:var(--ink-2)">+${esc(c.phone)}</span>
                  ${c.mediaType ? `<span class="mini-tag">${esc(c.mediaType.toUpperCase())}</span>` : ''}
                  ${tag}
                </div>
                <div class="item-row-meta">
                  "${esc((c.replyText || '').slice(0, 140))}" · ${esc(fmtT(c.claimedAt))}<br/>
                  ${esc(c.resolutionNote || '')}
                </div>
              </div>
              ${canResolve ? `
              <div class="item-row-actions">
                <button class="btn btn-primary btn-sm" type="button" data-sp-claim-confirm="${esc(c.id)}" data-sp-claim-phone="${esc(c.phone)}">Lançar no caixa</button>
                <button class="btn btn-secondary btn-sm" type="button" data-sp-claim-dismiss="${esc(c.id)}">Dispensar</button>
              </div>` : ''}
            </div>`;
        }).join('');
      }
    }

    // Render Tracked Links
    const lnBox = $('spLinksList');
    if (lnBox) {
      const links = data.trackedLinks || [];
      const base = data.baseUrl || location.origin;
      if (!links.length) {
        lnBox.innerHTML = '<div class="stage-feed-empty">Nenhum link rastreado gerado ainda.</div>';
      } else {
        lnBox.innerHTML = links.slice(0, 25).map((ln) => {
          const shortUrl = `${base}/r/${ln.code}`;
          return `
            <div class="item-row">
              <div class="item-row-main">
                <div class="item-row-title">
                  <span class="mono" style="color:var(--accent)">/r/${esc(ln.code)}</span>
                  <span class="mini-tag ${ln.clicks > 0 ? 'ok' : ''}">${ln.clicks} clique(s)</span>
                  ${ln.phone ? `<span class="mono" style="font-size:0.72rem;color:var(--ink-2)">+${esc(ln.phone)}</span>` : ''}
                </div>
                <div class="item-row-meta">
                  / ${esc(ln.targetUrl.slice(0, 80))}${ln.lastClickedAt ? ' · Último clique ' + esc(fmtT(ln.lastClickedAt)) + (ln.lastClickIp ? ' (' + esc(ln.lastClickIp) + ')' : '') : ''}
                </div>
              </div>
              <div class="item-row-actions">
                <button class="btn btn-secondary btn-sm" type="button" data-sp-copy-link="${esc(shortUrl)}">Copiar</button>
              </div>
            </div>`;
        }).join('');
      }
    }

    // Render Settlements
    const stBox = $('spSettlementsList');
    if (stBox) {
      const list = data.settlements || [];
      if (!list.length) {
        stBox.innerHTML = '<div class="stage-feed-empty">Nenhum fechamento liquidado ainda.</div>';
      } else {
        stBox.innerHTML = list.map((s) => `
          <div class="item-row">
            <div class="item-row-main">
              <div class="item-row-title">
                <span>${esc(s.label)}</span>
                <span class="mini-tag ok">LIQUIDADO</span>
                <span class="mini-tag">${s.entriesCount} venda(s)</span>
              </div>
              <div class="split-money-strip">
                <span>Líquido <strong>${esc(fmtMoneyCur(s.netTotal, s.currency))}</strong></span>
                <span class="is-op">Operação: ${esc(fmtMoneyCur(s.operatorTotal, s.currency))}</span>
                <span>Parceiro: ${esc(fmtMoneyCur(s.partnerTotal, s.currency))}</span>
              </div>
              <div class="split-proof-line">${esc(fmtT(s.paidAt))}${s.receiptNote ? ' · ' + esc(s.receiptNote) : ''}</div>
            </div>
          </div>`).join('');
      }
    }
  }

  async function loadSplitSummary() {
    if (authState.user?.role !== 'admin') return;
    const { res, data } = await apiFetch(`/v1/split/summary?days=${splitDays}`);
    if (res.ok && data.ok) renderSplitSummary(data);
  }

  $('tab-acerto')?.addEventListener('click', () => loadSplitSummary());
  $('btnReloadSplit')?.addEventListener('click', () => {
    loadSplitSummary();
    toast('Acerto 50/50 atualizado.', 'ok');
  });

  document.querySelectorAll('[data-sp-days]').forEach((btn) => {
    btn.addEventListener('click', () => {
      splitDays = Number(btn.dataset.spDays ?? 30);
      document.querySelectorAll('[data-sp-days]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      loadSplitSummary();
    });
  });

  document.querySelectorAll('[data-sp-sub]').forEach((btn) => {
    btn.addEventListener('click', () => switchSplitSub(btn.dataset.spSub));
  });

  $('btnSpJumpTrap')?.addEventListener('click', () => switchSplitSub('trap'));

  document.querySelectorAll('[data-sp-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      splitFilter = btn.dataset.spFilter || 'attributed';
      document.querySelectorAll('[data-sp-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      renderSplitPaidList();
    });
  });

  $('spSearchInput')?.addEventListener('input', () => renderSplitPaidList());

  async function triggerNoctraSync() {
    const btn = $('btnSpSyncNoctra');
    if (btn) { btn.disabled = true; btn.textContent = 'Sincronizando...'; }
    try {
      const { res, data } = await apiFetch('/v1/split/reconcile/noctra', {
        method: 'POST',
        body: JSON.stringify({ days: splitDays || 30 }),
      });
      if (res.ok && data.ok) {
        toast(data.message || 'Noctra sincronizado.', 'ok');
        await Promise.all([loadSplitSummary(), loadOverview()]);
      } else {
        toast(data.error || 'Falha ao sincronizar com Noctra.', 'err');
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Sincronizar Noctra'; }
    }
  }
  $('btnSpSyncNoctra')?.addEventListener('click', triggerNoctraSync);
  $('btnSpSyncFromSilence')?.addEventListener('click', triggerNoctraSync);

  async function runCreateSettlement() {
    const t = splitCache?.totals || {};
    const cur = splitCache?.config?.currency || 'BRL';
    if (!t.openPayoutCount) {
      toast('Não há vendas recuperadas em aberto para fechar agora.');
      return;
    }
    const label = prompt(
      `Fechar ${t.openPayoutCount} venda(s) em aberto (Sua parte: ${fmtMoneyCur(t.pendingPayoutOperator, cur)}).\nNome do fechamento:`,
      `Fechamento #${String((t.settlementsCount || 0) + 1).padStart(2, '0')}`
    );
    if (label === null) return;
    const receiptNote = prompt('Observação / comprovante Pix do repasse (opcional):', '') ?? '';
    const { res, data } = await apiFetch('/v1/split/settlements', {
      method: 'POST',
      body: JSON.stringify({ label: label.trim(), receiptNote: receiptNote.trim() }),
    });
    if (res.ok && data.ok) {
      toast(`Fechamento "${data.settlement?.label}" selado!`, 'ok');
      await loadSplitSummary();
    } else {
      toast(data.error || 'Erro ao fechar repasse.', 'err');
    }
  }
  $('btnSpOpenSettle')?.addEventListener('click', runCreateSettlement);
  $('btnSpCreateSettle2')?.addEventListener('click', runCreateSettlement);

  async function copyShareStatementUrl() {
    const u = splitCache?.shareUrl || $('spShareUrlDisplay')?.textContent || '';
    if (!u || !u.startsWith('http')) {
      toast('Link do extrato ainda não carregado.');
      return;
    }
    try {
      await navigator.clipboard.writeText(u);
      toast('Link de extrato somente-leitura copiado para mandar ao sócio.', 'ok');
    } catch {
      toast('Selecione e copie o link na aba Regras & Repasses.');
    }
  }
  $('btnSpCopyShare')?.addEventListener('click', copyShareStatementUrl);
  $('btnSpCopyShare2')?.addEventListener('click', copyShareStatementUrl);

  $('btnSpRotateShare')?.addEventListener('click', async () => {
    if (!confirm('Gerar novo link secreto de extrato? O link antigo enviado ao sócio deixará de abrir.')) return;
    const { res, data } = await apiFetch('/v1/split/share/rotate', { method: 'POST', body: '{}' });
    if (res.ok && data.ok) {
      toast('Novo link de extrato gerado.', 'ok');
      await loadSplitSummary();
    }
  });

  $('btnSpExportCsv')?.addEventListener('click', () => {
    window.location.href = `/v1/split/export?days=${splitDays}`;
  });

  $('btnSpToggleManual')?.addEventListener('click', () => {
    const box = $('spManualBox');
    if (box) box.style.display = box.style.display === 'none' ? '' : 'none';
  });
  $('btnSpCancelManual')?.addEventListener('click', () => {
    if ($('spManualBox')) $('spManualBox').style.display = 'none';
  });

  $('btnSpSaveManual')?.addEventListener('click', async () => {
    const phone = ($('spManPhone')?.value || '').trim();
    const customerName = ($('spManName')?.value || '').trim();
    const amount = ($('spManAmount')?.value || '').trim();
    const offerName = ($('spManOffer')?.value || '').trim();
    const orderRef = ($('spManRef')?.value || '').trim();
    setSt($('spManualStatus'), 'Registrando...', 'warn');
    const { res, data } = await apiFetch('/v1/split/manual', {
      method: 'POST',
      body: JSON.stringify({ phone, customerName, amount, offerName, orderRef }),
    });
    if (res.ok && data.ok) {
      if ($('spManPhone')) $('spManPhone').value = '';
      if ($('spManName')) $('spManName').value = '';
      if ($('spManAmount')) $('spManAmount').value = '';
      if ($('spManRef')) $('spManRef').value = '';
      if ($('spManualBox')) $('spManualBox').style.display = 'none';
      setSt($('spManualStatus'), '', '');
      toast('Venda registrada no livro-razão 50/50.', 'ok');
      await loadSplitSummary();
    } else {
      setSt($('spManualStatus'), data.error || 'Erro ao lançar venda.', 'err');
    }
  });

  $('spPaidList')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-sp-status]');
    if (!btn) return;
    const next = btn.dataset.spNext;
    if (next === 'refunded' && !confirm('Marcar esta venda como estornada/reembolsada e descontar do caixa?')) return;
    const { res, data } = await apiFetch(`/v1/split/ledger/${encodeURIComponent(btn.dataset.spStatus)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: next }),
    });
    if (res.ok && data.ok) {
      toast(next === 'refunded' ? 'Estorno contabilizado.' : 'Venda restaurada.', 'ok');
      await loadSplitSummary();
    } else {
      toast(data.error || 'Erro ao atualizar registro.', 'err');
    }
  });

  $('btnSpUnpaidToQueue')?.addEventListener('click', () => {
    const list = splitCache?.unpaidItems || [];
    if (!list.length) {
      toast('Não há leads em aberto para jogar na fila.');
      return;
    }
    const lines = ['numero;nome;ocasiao;obs', ...list.map((u) => `${u.phone};${u.name || ''};${u.occasion || 'pendente'};${u.clicks > 0 ? 'clicou_link' : 're_disparo'}`)];
    core()?.loadCsvIntoQueue(lines.join('\n'), 'Não pagos (Acerto)');
  });

  $('btnSpCheckClaims')?.addEventListener('click', async () => {
    const { res, data } = await apiFetch('/v1/split/claims/check-now', {
      method: 'POST',
      body: JSON.stringify({ forceImmediate: true }),
    });
    if (res.ok && data.ok) {
      toast(`Auditoria concluída: ${data.checked || 0} checado(s) · ${data.divergences || 0} divergência(s) · ${data.matched || 0} batido(s).`, data.divergences > 0 ? 'err' : 'ok');
      await loadSplitSummary();
    }
  });

  $('btnSpSimClaim')?.addEventListener('click', async () => {
    const phone = ($('spSimClaimPhone')?.value || '5511988880001').trim();
    const text = ($('spSimClaimText')?.value || 'Já paguei o Pix, segue comprovante!').trim();
    const mediaType = $('spSimClaimMedia')?.value || '';
    const sim = await apiFetch('/v1/whatsapp/simulate-reply', {
      method: 'POST',
      body: JSON.stringify({ phone, text, mediaType, name: 'Lead Teste' }),
    });
    if (!sim.res.ok) {
      toast(sim.data?.error || 'Falha ao simular comprovante.', 'err');
      return;
    }
    await apiFetch('/v1/split/claims/check-now', {
      method: 'POST',
      body: JSON.stringify({ forceImmediate: true }),
    });
    toast('Ratoeira financeira testada: divergência capturada!', 'ok');
    await Promise.all([loadSplitSummary(), loadReplies()]);
  });

  $('spDivergenceList')?.addEventListener('click', async (e) => {
    const conf = e.target.closest('[data-sp-claim-confirm]');
    if (conf) {
      const amt = prompt(`Confirmar pagamento do lead +${conf.dataset.spClaimPhone} no livro-razão 50/50.\nDigite o valor pago (ex.: 197.00):`, '197.00');
      if (!amt) return;
      const { res, data } = await apiFetch(`/v1/split/claims/${encodeURIComponent(conf.dataset.spClaimConfirm)}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ action: 'confirm_sale', amount: amt }),
      });
      if (res.ok && data.ok) {
        toast('Pagamento confirmado e lançado no caixa 50/50.', 'ok');
        await loadSplitSummary();
      } else {
        toast(data.error || 'Erro ao confirmar.', 'err');
      }
      return;
    }
    const dism = e.target.closest('[data-sp-claim-dismiss]');
    if (dism) {
      const { res } = await apiFetch(`/v1/split/claims/${encodeURIComponent(dism.dataset.spClaimDismiss)}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ action: 'dismiss' }),
      });
      if (res.ok) {
        toast('Alerta dispensado.');
        await loadSplitSummary();
      }
    }
  });

  $('btnSpCreateLink')?.addEventListener('click', async () => {
    const targetUrl = ($('spLinkUrl')?.value || '').trim();
    const phone = ($('spLinkPhone')?.value || '').trim();
    setSt($('spLinkStatus'), 'Gerando link...', 'warn');
    const { res, data } = await apiFetch('/v1/split/links', {
      method: 'POST',
      body: JSON.stringify({ targetUrl, phone }),
    });
    if (res.ok && data.ok) {
      if ($('spLinkUrl')) $('spLinkUrl').value = '';
      try { await navigator.clipboard.writeText(data.shortUrl); } catch {}
      setSt($('spLinkStatus'), `Gerado e copiado: ${data.shortUrl}`, 'ok');
      toast('Link rastreado /r/ gerado e copiado.', 'ok');
      await loadSplitSummary();
    } else {
      setSt($('spLinkStatus'), data.error || 'Erro ao gerar link.', 'err');
    }
  });

  $('spLinksList')?.addEventListener('click', async (e) => {
    const cp = e.target.closest('[data-sp-copy-link]');
    if (!cp) return;
    try {
      await navigator.clipboard.writeText(cp.dataset.spCopyLink);
      toast('Link rastreado copiado.', 'ok');
    } catch {
      toast('Copie manualmente.');
    }
  });

  $('btnSpSaveCfg')?.addEventListener('click', async () => {
    setSt($('spCfgStatus'), 'Salvando regras...', 'warn');
    const payload = {
      partnerName: ($('spCfgPartner')?.value || 'Parceiro').trim(),
      operatorPct: Number($('spCfgOpPct')?.value ?? 50),
      currency: $('spCfgCurrency')?.value || 'BRL',
      gatewayFeePct: Number($('spCfgFeePct')?.value ?? 0),
      gatewayFeeFixed: Number($('spCfgFeeFixed')?.value ?? 0),
      attributionHours: Number($('spCfgAttrHours')?.value ?? 72),
      alertDivergenceMin: Number($('spCfgDivMin')?.value ?? 30),
      alertSilenceClicks: Number($('spCfgSilClicks')?.value ?? 15),
      alertSilenceHours: Number($('spCfgSilHours')?.value ?? 12),
      autoTrackLinks: Boolean($('spCfgAutoTrack')?.checked),
      autoReconcileNoctra: Boolean($('spCfgAutoNoctra')?.checked),
      shareEnabled: Boolean($('spCfgShareEn')?.checked),
    };
    const { res, data } = await apiFetch('/v1/split/config', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.ok && data.ok) {
      setSt($('spCfgStatus'), 'Regras 50/50 salvas na VPS.', 'ok');
      toast('Configuração do acerto atualizada.', 'ok');
      await loadSplitSummary();
    } else {
      setSt($('spCfgStatus'), data.error || 'Erro ao salvar regras.', 'err');
    }
  });

  // ===== CHATBOT IA (AUTO-REPLY POR NICHO + URL DA PÁGINA + CONVERSAS AO VIVO) =====
  let activeAutoPane = 'chatbot';
  let liveChatThreads = [];
  let selectedLivePhone = '';
  let liveChatFilter = 'all'; // 'all' | 'waiting' | 'bot' | 'paused'
  let liveChatPollTimer = null;
  let lastChatbotCfg = null;

  const QUICK_GUIDE_LS = 'dispatch_quick_guide_hidden_v1';
  const QUICK_REPLIES_LS = 'dispatch_livechat_quick_replies_v1';
  const DEFAULT_QUICK_REPLIES = [
    { id: 'def_oi', label: 'Oi, posso ajudar?', text: 'Opa, tudo bem? Me conta rapidinho o que ficou de dúvida que já te ajudo agora', builtin: true },
    { id: 'def_link', label: 'Mandar link', text: '__AUTO_LINK__', builtin: true },
    { id: 'def_pix', label: 'Comprovante Pix', text: 'Assim que fizer o Pix, pode me mandar o comprovante aqui mesmo que já libero seu acesso na hora', builtin: true },
    { id: 'def_ocupado', label: 'Não pude atender', text: 'Opa, tô no meio de um atendimento agora e não consegui atender a ligação, pode mandar um áudio aqui rapidinho que já ouço e te respondo', builtin: true },
  ];

  function getQuickReplies() {
    try {
      const saved = JSON.parse(localStorage.getItem(QUICK_REPLIES_LS) || 'null');
      if (Array.isArray(saved) && saved.length) return saved;
    } catch {}
    return DEFAULT_QUICK_REPLIES.slice();
  }
  function saveQuickReplies(list) {
    try { localStorage.setItem(QUICK_REPLIES_LS, JSON.stringify(list)); } catch {}
  }
  function resolveQuickReplyText(rawText) {
    if (rawText === '__AUTO_LINK__') {
      const url = (lastChatbotCfg?.destinationUrl || lastChatbotCfg?.pageUrl || $('chatbotDestUrl')?.value || $('chatbotPageUrl')?.value || '').trim();
      return url
        ? `Segue o link direto pra você acessar rapidinho: ${url}`
        : 'Segue o link direto aqui pra você finalizar rapidinho: ';
    }
    return String(rawText || '');
  }
  function updateQuickBarNavState() {
    const bar = $('liveChatQuickBar');
    const prevBtn = $('btnQuickBarPrev');
    const nextBtn = $('btnQuickBarNext');
    if (!bar || !prevBtn || !nextBtn) return;
    const maxScroll = Math.max(0, bar.scrollWidth - bar.clientWidth);
    prevBtn.disabled = bar.scrollLeft <= 2;
    nextBtn.disabled = maxScroll <= 2 || bar.scrollLeft >= maxScroll - 2;
  }
  function enableDragScroll(el, onScroll) {
    if (!el || el.dataset.dragScrollBound === '1') return;
    el.dataset.dragScrollBound = '1';
    let isDown = false;
    let startX = 0;
    let startLeft = 0;
    let dragged = false;
    let suppressClickUntil = 0;

    el.addEventListener('mousedown', (ev) => {
      if (ev.button !== 0) return;
      isDown = true;
      dragged = false;
      startX = ev.pageX;
      startLeft = el.scrollLeft;
      el.classList.add('is-dragging');
    });
    window.addEventListener('mousemove', (ev) => {
      if (!isDown) return;
      const dx = ev.pageX - startX;
      if (Math.abs(dx) > 4) dragged = true;
      if (dragged) {
        ev.preventDefault();
        el.scrollLeft = startLeft - dx;
      }
    });
    const endDrag = () => {
      if (!isDown) return;
      isDown = false;
      el.classList.remove('is-dragging');
      if (dragged) suppressClickUntil = Date.now() + 180;
    };
    window.addEventListener('mouseup', endDrag);
    el.addEventListener('mouseleave', () => {
      if (isDown) endDrag();
    });
    el.addEventListener('click', (ev) => {
      if (Date.now() < suppressClickUntil) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    }, true);
    el.addEventListener('wheel', (ev) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(ev.deltaY) > Math.abs(ev.deltaX)) {
        ev.preventDefault();
        el.scrollLeft += ev.deltaY;
      }
    }, { passive: false });
    if (typeof onScroll === 'function') {
      el.addEventListener('scroll', onScroll, { passive: true });
    }
  }
  enableDragScroll($('liveChatQuickBar'), updateQuickBarNavState);
  enableDragScroll(document.querySelector('.quick-guide-steps'));
  enableDragScroll($('varChipsBar'));
  enableDragScroll(document.querySelector('.tab-bar'));

  // Physical iOS/Android virtual keyboard viewport height sync
  (function initVisualViewportSync() {
    const vv = window.visualViewport;
    if (!vv) return;
    const syncVv = () => {
      document.documentElement.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
    };
    syncVv();
    vv.addEventListener('resize', syncVv);
    vv.addEventListener('scroll', syncVv);
  })();

  function setLiveChatMobPane(pane) {
    const shell = document.querySelector('#autoLiveChatPane .livechat-shell');
    if (shell) shell.dataset.mobPane = pane === 'chat' ? 'chat' : 'list';
  }
  $('btnLiveChatBack')?.addEventListener('click', () => {
    setLiveChatMobPane('list');
  });
  $('btnQuickBarPrev')?.addEventListener('click', () => {
    const bar = $('liveChatQuickBar');
    if (bar) bar.scrollBy({ left: -160, behavior: 'smooth' });
  });
  $('btnQuickBarNext')?.addEventListener('click', () => {
    const bar = $('liveChatQuickBar');
    if (bar) bar.scrollBy({ left: 160, behavior: 'smooth' });
  });
  window.addEventListener('resize', updateQuickBarNavState);

  function renderLiveChatQuickReplies() {
    const bar = $('liveChatQuickBar');
    if (!bar) return;
    const list = getQuickReplies();
    const chips = list.map((item) => {
      const del = item.builtin ? '' : `<span class="ip18-qchip-del" data-qr-del="${esc(item.id)}" title="Remover atalho">&times;</span>`;
      return `<button class="ip18-qchip" type="button" data-qr-id="${esc(item.id)}" title="${esc(resolveQuickReplyText(item.text))}"><span>${esc(item.label)}</span>${del}</button>`;
    }).join('');
    bar.innerHTML = `${chips}<button class="ip18-qchip is-add" type="button" id="btnLcQuickAddOpen" title="Criar novo atalho de resposta rápida">+ Atalho</button>`;
    requestAnimationFrame(updateQuickBarNavState);
  }

  function applyQuickGuidePref() {
    const bar = $('quickGuideBar');
    const btn = $('btnToggleGuide');
    if (!bar) return;
    let hidden = false;
    try { hidden = localStorage.getItem(QUICK_GUIDE_LS) === '1'; } catch {}
    bar.style.display = hidden ? 'none' : '';
    if (btn) btn.setAttribute('aria-pressed', String(!hidden));
  }
  applyQuickGuidePref();
  $('btnHideQuickGuide')?.addEventListener('click', () => {
    try { localStorage.setItem(QUICK_GUIDE_LS, '1'); } catch {}
    applyQuickGuidePref();
  });
  $('btnToggleGuide')?.addEventListener('click', () => {
    let hidden = false;
    try { hidden = localStorage.getItem(QUICK_GUIDE_LS) === '1'; } catch {}
    try { localStorage.setItem(QUICK_GUIDE_LS, hidden ? '0' : '1'); } catch {}
    applyQuickGuidePref();
  });

  function switchAutoPane(pane) {
    activeAutoPane = pane || 'chatbot';
    document.querySelectorAll('[data-auto-pane]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.autoPane === activeAutoPane));
    });
    if ($('autoChatbotPane')) $('autoChatbotPane').style.display = activeAutoPane === 'chatbot' ? '' : 'none';
    if ($('autoLiveChatPane')) $('autoLiveChatPane').style.display = activeAutoPane === 'livechat' ? '' : 'none';
    if ($('autoWebhookPane')) $('autoWebhookPane').style.display = activeAutoPane === 'webhook' ? '' : 'none';
    if (activeAutoPane === 'livechat') {
      renderLiveChatQuickReplies();
      loadChatbotConversations();
      loadLiveChatVoices();
      startLiveChatPolling();
    } else {
      document.body.classList.remove('livechat-focus-mode');
      if ($('btnLiveChatFocus')) $('btnLiveChatFocus').textContent = 'Tela cheia';
      stopLiveChatPolling();
    }
  }

  function startLiveChatPolling() {
    if (liveChatPollTimer) return;
    liveChatPollTimer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const viewEl = $('view-automacao');
      if (!viewEl || !viewEl.classList.contains('active') || activeAutoPane !== 'livechat') return;
      loadChatbotConversations({ silent: true });
    }, 3000);
  }

  function stopLiveChatPolling() {
    if (liveChatPollTimer) {
      clearInterval(liveChatPollTimer);
      liveChatPollTimer = null;
    }
  }

  document.querySelectorAll('[data-auto-pane]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.autoPane;
      if (p === 'livechat') {
        core()?.switchTab?.('chat');
      } else if (p === 'webhook') {
        core()?.switchTab?.('webhook');
      } else {
        core()?.switchTab?.('automacao');
        switchAutoPane('chatbot');
      }
    });
  });
  $('btnOpenLiveChatShortcut')?.addEventListener('click', () => core()?.switchTab?.('chat'));
  $('btnLiveChatGoBot')?.addEventListener('click', () => {
    document.body.classList.remove('livechat-focus-mode');
    if ($('btnLiveChatFocus')) $('btnLiveChatFocus').textContent = 'Tela cheia';
    core()?.switchTab?.('automacao');
    switchAutoPane('chatbot');
  });
  $('btnLiveChatFocus')?.addEventListener('click', () => {
    const on = document.body.classList.toggle('livechat-focus-mode');
    const btn = $('btnLiveChatFocus');
    if (btn) btn.textContent = on ? 'Sair da tela cheia' : 'Tela cheia';
  });

  window.DispatchWorkspace = {
    openLiveChat() {
      const shell = document.querySelector('#autoLiveChatPane .livechat-shell');
      if (shell && !shell.dataset.mobPane) shell.dataset.mobPane = 'list';
      switchAutoPane('livechat');
    },
    openWebhook() {
      switchAutoPane('webhook');
      loadWebhookConfig().catch(() => {});
      loadWebhookEvents().catch(() => {});
    },
    openAutomationDefault() {
      if (activeAutoPane !== 'chatbot') switchAutoPane('chatbot');
    },
    getCampaignRotationConfig() {
      if (channelsCache.length <= 1) {
        return { channelId: '', rotation: { mode: 'single', batchSize: 10, jitter: true, channelIds: [] } };
      }
      const mode = campRotState.mode || 'alternate_1';
      if (mode === 'single') {
        const chosen = $('campChannelSelect')?.value || '';
        return {
          channelId: chosen === 'rotate' ? '' : chosen,
          rotation: { mode: 'single', batchSize: 10, jitter: true, channelIds: chosen ? [chosen] : [] },
        };
      }
      const poolIds = getSelectedRotationPoolIds();
      return {
        channelId: 'rotate',
        rotation: {
          mode,
          batchSize: Math.max(2, Math.min(100, Math.round(Number(campRotState.batchSize) || 10))),
          jitter: Boolean(campRotState.jitter),
          channelIds: poolIds,
        },
      };
    },
  };

  function getIosClockStr() {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }

  function syncIosClocks() {
    const t = getIosClockStr();
    if ($('liveChatIosClock')) $('liveChatIosClock').textContent = t;
    if ($('focusIosClock')) $('focusIosClock').textContent = t;
  }
  syncIosClocks();
  setInterval(syncIosClocks, 20000);

  function getPeerInitials(name, phone) {
    const clean = String(name || '').trim();
    if (clean && clean.toLowerCase() !== 'lead') {
      const parts = clean.split(/\s+/).filter(Boolean);
      if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
      return clean.slice(0, 2).toUpperCase();
    }
    const digits = String(phone || '').replace(/\D/g, '');
    return digits.slice(-2) || 'WA';
  }

  function getPeerHue(seed) {
    const s = String(seed || '0');
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
  }

  function fmtWaClock(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function fmtWaListTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    const sameDay = (a, b) =>
      a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (sameDay(d, now)) return fmtWaClock(iso);
    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    if (sameDay(d, yest)) return 'Ontem';
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function fmtWaDayLabel(iso) {
    if (!iso) return 'Hoje';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Hoje';
    const now = new Date();
    const sameDay = (a, b) =>
      a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (sameDay(d, now)) return 'Hoje';
    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    if (sameDay(d, yest)) return 'Ontem';
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  }

  function fmtWaDayKey(iso) {
    if (!iso) return 'today';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'today';
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  }

  function formatWaRichText(rawText) {
    let s = esc(String(rawText || ''));
    // Extract URLs into inert placeholders first so _italic_ / *bold* / ~strike~ never corrupt hrefs (e.g. ?utm_source=...&utm_medium=...)
    const links = [];
    s = s.replace(/(https?:\/\/[^\s<]+)/gi, (u) => {
      const idx = links.length;
      links.push(`<a class="lc-wa-link" href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
      return `\u0000L${idx}\u0000`;
    });
    // Formatação WhatsApp: *negrito*, _itálico_, ~tachado~
    s = s.replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>');
    s = s.replace(/_([^_\n]+)_/g, '<em>$1</em>');
    s = s.replace(/~([^~\n]+)~/g, '<del>$1</del>');
    if (links.length) {
      s = s.replace(/\u0000L(\d+)\u0000/g, (_m, i) => links[Number(i)] || '');
    }
    return s;
  }

  if (!window.__waAvListenerBound) {
    window.__waAvListenerBound = true;
    document.addEventListener('load', (e) => {
      if (e.target && e.target.classList && e.target.classList.contains('wa-av-img')) {
        e.target.classList.add('is-loaded');
      }
    }, true);
    document.addEventListener('error', (e) => {
      if (e.target && e.target.classList && e.target.classList.contains('wa-av-img')) {
        e.target.remove();
      }
    }, true);
  }

  function renderAvatarHtml(initials, hue, avatarUrl, extraCls = '') {
    const imgTag = avatarUrl
      ? `<img class="wa-av-img" src="${esc(avatarUrl)}" alt="" loading="lazy" />`
      : '';
    return `<span class="wa-av-box ${extraCls}" style="--av-h:${hue}"><span class="wa-av-fallback">${esc(initials)}</span>${imgTag}</span>`;
  }

  function openWaLightbox(src, caption = '') {
    const box = $('waMediaLightbox');
    const img = $('waLightboxImg');
    const cap = $('waLightboxCaption');
    if (!box || !img || !src) return;
    img.src = src;
    if (cap) cap.textContent = caption || '';
    box.style.display = 'flex';
  }
  function closeWaLightbox() {
    const box = $('waMediaLightbox');
    if (box) box.style.display = 'none';
  }
  $('btnCloseWaLightbox')?.addEventListener('click', closeWaLightbox);
  $('waMediaLightbox')?.addEventListener('click', (ev) => {
    if (ev.target === $('waMediaLightbox')) closeWaLightbox();
  });

  let activeChatAudio = null;
  let activeChatAudioBtn = null;
  let activeChatAudioUrl = '';
  let lastLiveChatListSig = '';
  let lastLiveChatMsgsSig = '';

  function renderWaBubbleInner(m, activeThread, timeStr, roleBadge, checksHtml) {
    const rawText = String(m.text || '').trim();
    const isOut = m.dir !== 'in';
    const mediaType = String(m.mediaType || '').toLowerCase();
    const mediaUrl = String(m.mediaUrl || '').trim();
    const footHtml = `<span class="lc-bubble-foot">${roleBadge ? `<span class="lc-role-pill">${esc(roleBadge)}</span>` : ''}<span class="lc-foot-time">${esc(timeStr)}</span>${checksHtml}</span>`;

    // 1. Figurinha (Sticker) sem fundo de bolha
    if (mediaType === 'sticker' && mediaUrl) {
      return `<div class="lc-sticker-wrap"><img class="lc-sticker-img" src="${esc(mediaUrl)}" alt="Figurinha" loading="lazy" data-wa-zoom="${esc(mediaUrl)}" /><div class="lc-media-pill-foot">${footHtml}</div></div>`;
    }

    // 2. Imagem / Foto recebida estilo WhatsApp iOS (foto com borda 3px, timestamp sobreposto ou legenda embaixo)
    if (mediaType === 'image' && mediaUrl) {
      const caption = rawText && rawText !== '[image]' ? rawText : '';
      return `<div class="lc-photo-frame"><img class="lc-photo-img" src="${esc(mediaUrl)}" alt="Foto" loading="lazy" data-wa-zoom="${esc(mediaUrl)}" data-wa-cap="${esc(caption)}" />${!caption ? `<div class="lc-photo-overlay-foot">${footHtml}</div>` : ''}</div>${caption ? `<div class="lc-photo-caption"><span class="lc-bubble-text">${formatWaRichText(caption)}</span><span class="lc-inline-spacer" aria-hidden="true"></span>${footHtml}</div>` : ''}`;
    }

    // 2b. Foto/vídeo/documento antigo (recebido antes da captura de mídia em disco) — bloco visual limpo em vez de "[image]"
    if (
      (mediaType === 'image' || rawText === '[image]' || mediaType === 'video' || rawText === '[video]' || mediaType === 'document' || rawText === '[document]') &&
      !mediaUrl
    ) {
      const isVid = mediaType === 'video' || rawText === '[video]';
      const isDoc = mediaType === 'document' || rawText === '[document]';
      const label = isVid ? 'Vídeo' : isDoc ? 'Documento' : 'Foto';
      const caption = rawText && !/^\[(image|video|document)\]$/i.test(rawText) ? rawText : '';
      const ico = isVid
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2.5"/></svg>'
        : isDoc
          ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>'
          : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5L5 20"/></svg>';
      return `<div class="lc-media-stub"><span class="lc-media-stub-ico" aria-hidden="true">${ico}</span><span class="lc-media-stub-lbl">${label}</span><span class="lc-inline-spacer" aria-hidden="true"></span>${footHtml}</div>${caption ? `<div class="lc-photo-caption"><span class="lc-bubble-text">${formatWaRichText(caption)}</span></div>` : ''}`;
    }

    // 3. Áudio / Nota de voz estilo WhatsApp iOS real (com play funcional + avatar do remetente + microfone + transcrição colada)
    const audioMatch = rawText.match(/^\[Áudio(?:\s+([^\]]+))?\]\s*(.*)$/is);
    if (audioMatch || mediaType === 'audio') {
      const rawDur = (audioMatch && audioMatch[1]) ? audioMatch[1].trim() : '0:08';
      const dur = /^\d+s$/i.test(rawDur)
        ? (() => {
            const total = Math.max(0, parseInt(rawDur, 10) || 0);
            const mins = Math.floor(total / 60);
            const secs = total % 60;
            return `${mins}:${String(secs).padStart(2, '0')}`;
          })()
        : rawDur;
      const transcript = audioMatch
        ? (audioMatch[2] || '').trim()
        : (rawText && rawText !== '[audio]' ? rawText : '');
      const bars = [28, 62, 46, 88, 70, 38, 92, 78, 54, 42, 84, 66, 94, 48, 72, 58, 80, 44, 64, 36, 52, 30]
        .map((h) => `<i style="height:${h}%"></i>`)
        .join('');
      const peerInit = getPeerInitials(activeThread?.name, activeThread?.phone);
      const peerHue = getPeerHue(activeThread?.phone || activeThread?.name);
      const pttAv = !isOut
        ? `<div class="lc-ptt-av-wrap">${renderAvatarHtml(peerInit, peerHue, activeThread?.avatarUrl || '', 'lc-ptt-av')}<span class="lc-ptt-mic-badge" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg></span></div>`
        : '';
      const playAttrs = mediaUrl
        ? `data-wa-audio="${esc(mediaUrl)}" title="Ouvir áudio"`
        : 'disabled title="Áudio já transcrito"';
      const cloneChatBtn = mediaUrl && mediaUrl.includes('/v1/chatbot/media/')
        ? `<button class="link-btn" type="button" data-wa-clone-audio="${esc(mediaUrl)}" data-wa-clone-name="${esc(activeThread?.name || activeThread?.phone || 'Voz WA')}" style="font-size:0.65rem;padding:1px 5px;margin-left:4px;opacity:0.85" title="Extrair e clonar esta voz pro Estúdio">Clonar</button>`
        : '';
      return `<div class="lc-ptt-ios"><button class="lc-ptt-play-btn" type="button" ${playAttrs} aria-label="Reproduzir áudio"></button><div class="lc-ptt-mid"><div class="lc-ptt-wave" aria-hidden="true">${bars}</div><div class="lc-ptt-subrow"><span class="lc-ptt-dur mono">${esc(dur)}</span>${cloneChatBtn}${footHtml}</div></div>${pttAv}</div>${transcript ? `<div class="lc-ptt-transcript">${esc(transcript)}</div>` : ''}`;
    }

    // 4. Mensagem de texto padrão WhatsApp iOS — sem quebras de linha no HTML para não inflar o balão
    return `<div class="lc-text-flow"><span class="lc-bubble-text">${formatWaRichText(rawText)}</span><span class="lc-inline-spacer" aria-hidden="true"></span>${footHtml}</div>`;
  }

  function renderLiveChat({ forceScrollBottom = false } = {}) {
    syncIosClocks();
    const listEl = $('liveChatThreadList');
    const msgsEl = $('liveChatMessages');
    const headEl = $('liveChatHeader');
    const compEl = $('liveChatComposer');
    const islandEl = $('liveChatIsland');
    if (!listEl || !msgsEl) return;

    const cntAll = liveChatThreads.length;
    const cntWait = liveChatThreads.filter((t) => t.lastDirection === 'in').length;
    const cntBot = liveChatThreads.filter((t) => !t.paused && (t.botReplies24h > 0 || t.pending)).length;
    const cntPaused = liveChatThreads.filter((t) => t.paused).length;
    if ($('lcCntAll')) $('lcCntAll').textContent = String(cntAll);
    if ($('lcCntWait')) $('lcCntWait').textContent = String(cntWait);
    if ($('lcCntBot')) $('lcCntBot').textContent = String(cntBot);
    if ($('lcCntPaused')) $('lcCntPaused').textContent = String(cntPaused);

    const q = ($('liveChatSearch')?.value || '').trim().toLowerCase();
    const filtered = liveChatThreads.filter((t) => {
      if (liveChatFilter === 'waiting' && t.lastDirection !== 'in') return false;
      if (liveChatFilter === 'bot' && (t.paused || !(t.botReplies24h > 0 || t.pending))) return false;
      if (liveChatFilter === 'paused' && !t.paused) return false;
      if (!q) return true;
      return (
        String(t.name || '').toLowerCase().includes(q) ||
        String(t.phone || '').includes(q) ||
        String(t.lastPreview || '').toLowerCase().includes(q)
      );
    });

    if (!filtered.length) {
      const emptySig = liveChatThreads.length ? 'empty:filtered' : 'empty:none';
      if (lastLiveChatListSig !== emptySig) {
        lastLiveChatListSig = emptySig;
        listEl.innerHTML = liveChatThreads.length
          ? '<div class="stage-feed-empty">Nenhum contato encontrado para esse filtro.</div>'
          : '<div class="stage-feed-empty">Nenhuma conversa registrada ainda. Assim que um cliente responder no WhatsApp, o bate-papo aparece aqui ao vivo.</div>';
      }
    } else {
      if (!selectedLivePhone || !liveChatThreads.some((t) => t.phone === selectedLivePhone)) {
        selectedLivePhone = filtered[0].phone;
        forceScrollBottom = true;
      }
      const listSig = `${selectedLivePhone}|` + filtered.map((t) => `${t.phone}:${t.lastAt}:${t.lastDirection}:${t.lastPreview}:${t.paused}:${t.pending}:${t.queuePos}:${t.etaSec}:${t.botReplies24h}`).join('\u0001');
      if (lastLiveChatListSig !== listSig) {
        lastLiveChatListSig = listSig;
        listEl.innerHTML = filtered.map((t) => {
          const isSelected = t.phone === selectedLivePhone;
          const activeCls = isSelected ? ' is-active' : '';
          const initials = getPeerInitials(t.name, t.phone);
          const hue = getPeerHue(t.phone || t.name);
          const isLastOut = t.lastDirection && t.lastDirection !== 'in';
          const previewPrefix = isLastOut ? '<span class="lc-wa-checks is-mini" aria-hidden="true"></span> ' : '';
          const showUnread = t.lastDirection === 'in' && !isSelected;
          const fmtEta = (sec) => {
            if (!Number.isFinite(sec) || sec <= 0) return '';
            if (sec < 60) return `${Math.round(sec)}s`;
            const m = Math.floor(sec / 60);
            const s = Math.round(sec % 60);
            return s >= 10 ? `${m}m${s}s` : `${m}m`;
          };
          const statusDot = t.queuePos === 0
            ? '<span class="lc-side-pill is-typing">respondendo...</span>'
            : t.queuePos > 0
              ? `<span class="lc-side-pill is-queue" title="Na fila anti-ban do Chatbot (1 chat por vez)">Fila #${t.queuePos}${t.etaSec > 0 ? ` · ~${fmtEta(t.etaSec)}` : ''}</span>`
              : t.pending
                ? '<span class="lc-side-pill is-typing">digitando...</span>'
                : showUnread
                  ? '<span class="lc-unread-dot" title="Cliente aguardando">1</span>'
                  : t.paused
                    ? '<span class="lc-side-pill is-paused">Pausado</span>'
                    : t.botReplies24h > 0
                      ? `<span class="lc-side-pill is-bot">IA · ${t.botReplies24h}</span>`
                      : '';
          return `
            <button class="livechat-thread${activeCls}" type="button" data-lc-phone="${esc(t.phone)}">
              ${renderAvatarHtml(initials, hue, t.avatarUrl || '', 'lc-thread-av')}
              <span class="lc-thread-body">
                <span class="livechat-thread-top">
                  <span class="livechat-thread-name">${esc(t.name || 'Lead')}</span>
                  <span class="livechat-thread-time${showUnread ? ' is-fresh' : ''}">${esc(fmtWaListTime(t.lastAt))}</span>
                </span>
                <span class="livechat-thread-mid">
                  <span class="livechat-thread-preview">${previewPrefix}${esc(t.lastPreview || '💬 Mensagem')}</span>
                  ${statusDot}
                </span>
              </span>
            </button>`;
        }).join('');
      }
    }

    const active = liveChatThreads.find((t) => t.phone === selectedLivePhone);
    const quickWrap = $('liveChatQuickWrap');
    const quickBar = $('liveChatQuickBar');
    if (!active) {
      if (headEl) headEl.style.display = 'none';
      if (compEl) compEl.style.display = 'none';
      if (quickWrap) quickWrap.style.display = 'none';
      if (islandEl) islandEl.classList.remove('is-typing', 'is-live');
      msgsEl.innerHTML = `
        <div class="ip18-wa-empty">
          <div class="ip18-wa-empty-ico" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
          </div>
          <strong>WhatsApp ao vivo</strong>
          <span>Selecione um cliente à esquerda para acompanhar as mensagens, fotos e áudios em tempo real.</span>
        </div>`;
      return;
    }

    if (headEl) headEl.style.display = '';
    if (compEl) compEl.style.display = '';
    if (quickWrap) quickWrap.style.display = '';
    if (quickBar) {
      if (!quickBar.childElementCount) renderLiveChatQuickReplies();
      else requestAnimationFrame(updateQuickBarNavState);
    }
    if (islandEl) {
      islandEl.classList.add('is-live');
      islandEl.classList.toggle('is-typing', Boolean(active.pending));
    }

    const peerAv = $('liveChatPeerAvatar');
    if (peerAv) {
      const peerInit = getPeerInitials(active.name, active.phone);
      const peerHue = getPeerHue(active.phone || active.name);
      const avKey = `${active.phone}|${active.avatarUrl || ''}`;
      if (peerAv.dataset.avKey !== avKey) {
        peerAv.dataset.avKey = avKey;
        peerAv.style.setProperty('--av-h', String(peerHue));
        peerAv.innerHTML = `<span class="wa-av-fallback">${esc(peerInit)}</span>${
          active.avatarUrl
            ? `<img class="wa-av-img" src="${esc(active.avatarUrl)}" alt="" loading="lazy" data-wa-zoom="${esc(active.avatarUrl)}" data-wa-cap="${esc(active.name || active.phone)}" />`
            : ''
        }`;
      }
    }
    if ($('liveChatPeerName')) $('liveChatPeerName').textContent = active.name || 'Lead';
    const metaEl = $('liveChatPeerMeta');
    if (metaEl) {
      metaEl.textContent = active.pending
        ? 'digitando...'
        : `+${active.phone}`;
      metaEl.classList.toggle('is-typing-sub', Boolean(active.pending));
    }

    const stateEl = $('liveChatPeerState');
    const toggleBtn = $('btnToggleContactBot');
    if (stateEl) {
      if (active.pending) {
        stateEl.className = 'mini-tag ok';
        stateEl.textContent = 'IA DIGITANDO...';
      } else if (active.paused) {
        stateEl.className = 'mini-tag warn';
        stateEl.textContent = 'PAUSADO (VOCÊ)';
      } else {
        stateEl.className = 'mini-tag ok';
        stateEl.textContent = 'BOT ATIVO';
      }
    }
    if (toggleBtn) {
      toggleBtn.textContent = active.paused ? 'Reativar bot' : 'Pausar bot';
    }

    const wasNearBottom = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 90;
    const roleShort = {
      bot: 'IA',
      manual: 'Você',
      campaign: 'Disparo',
    };
    const e2eBanner = `
      <div class="ip18-e2e-banner">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17 9h-1V7a4 4 0 0 0-8 0v2H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2zm-7-2a2 2 0 0 1 4 0v2h-4V7z"/></svg>
        <span>As mensagens são protegidas com criptografia de ponta a ponta.</span>
      </div>`;

    const msgs = active.messages || [];
    const msgsSig = `${active.phone}|${active.pending ? 1 : 0}|` + msgs.map((m) => `${m.id}:${m.at}:${m.mediaUrl || ''}:${m.text || ''}`).join('\u0001');
    if (lastLiveChatMsgsSig !== msgsSig) {
      lastLiveChatMsgsSig = msgsSig;
      let lastDayKey = '';
      let prevSide = '';
      const htmlParts = [e2eBanner];

      for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        const dayKey = fmtWaDayKey(m.at);
        if (dayKey !== lastDayKey) {
          lastDayKey = dayKey;
          prevSide = '';
          htmlParts.push(`<div class="ip18-date-chip"><span>${esc(fmtWaDayLabel(m.at))}</span></div>`);
        }

        const isOut = m.dir !== 'in';
        const side = isOut ? 'out' : 'in';
        const isGroupStart = side !== prevSide;
        const nextMsg = msgs[i + 1];
        const nextSide = nextMsg && fmtWaDayKey(nextMsg.at) === dayKey ? (nextMsg.dir !== 'in' ? 'out' : 'in') : '';
        const isGroupEnd = side !== nextSide;
        prevSide = side;

        const mediaType = String(m.mediaType || '').toLowerCase();
        const isSticker = mediaType === 'sticker' && Boolean(m.mediaUrl);
        const isPhoto = mediaType === 'image' && Boolean(m.mediaUrl);
        const sideCls = isOut ? 'is-out' : 'is-in';
        const dirCls = m.dir === 'bot' ? 'is-bot' : m.dir === 'manual' ? 'is-manual' : m.dir === 'campaign' ? 'is-campaign' : '';
        const groupCls = `${isGroupStart ? 'is-group-start' : 'is-group-cont'}${isGroupEnd ? ' is-group-end' : ''}`;
        const kindCls = isSticker ? 'is-sticker' : isPhoto ? 'is-photo' : '';
        // Authentic iOS WhatsApp tail sits at the bottom corner of the last bubble in a consecutive group
        const tailSvg = isGroupEnd && !isSticker
          ? (isOut
              ? '<svg class="lc-tail lc-tail-ios-out" viewBox="0 0 11 16" width="11" height="16" aria-hidden="true"><path fill="currentColor" d="M0 0v16h11c-4.5 0-8.2-3.4-9.2-8.2C1.2 4.8 0 0 0 0z"/></svg>'
              : '<svg class="lc-tail lc-tail-ios-in" viewBox="0 0 11 16" width="11" height="16" aria-hidden="true"><path fill="currentColor" d="M11 0v16H0c4.5 0 8.2-3.4 9.2-8.2C9.8 4.8 11 0 11 0z"/></svg>')
          : '';
        const checksHtml = isOut ? '<span class="lc-wa-checks" aria-hidden="true"></span>' : '';
        const roleBadge = isOut ? (roleShort[m.dir] || '') : '';
        const inner = renderWaBubbleInner(m, active, fmtWaClock(m.at), roleBadge, checksHtml);

        htmlParts.push(`<div class="lc-bubble ${sideCls} ${dirCls} ${groupCls} ${kindCls}">${inner}${tailSvg}</div>`);
      }

      if (active.pending) {
        htmlParts.push(`
          <div class="lc-typing-note">
            <span class="lc-typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>
          </div>`);
      }

      msgsEl.innerHTML = htmlParts.join('');
      // Preserve active audio play button state across DOM updates when a new message arrives mid-playback
      if (activeChatAudio && !activeChatAudio.paused && activeChatAudioUrl) {
        const matchBtn = [...msgsEl.querySelectorAll('[data-wa-audio]')].find((b) => b.dataset.waAudio === activeChatAudioUrl);
        if (matchBtn) {
          activeChatAudioBtn = matchBtn;
          matchBtn.classList.add('is-playing');
        }
      }
      if (forceScrollBottom || wasNearBottom) {
        msgsEl.scrollTop = msgsEl.scrollHeight;
      }
    } else if (forceScrollBottom) {
      msgsEl.scrollTop = msgsEl.scrollHeight;
    }
  }

  // Click delegation inside WhatsApp screen: zoom photos/avatars + play voice notes + 1-click clone voice
  $('liveChatMessages')?.addEventListener('click', async (ev) => {
    const cloneBtn = ev.target?.closest?.('[data-wa-clone-audio]');
    if (cloneBtn) {
      ev.stopPropagation();
      const rawUrl = String(cloneBtn.dataset.waCloneAudio || '');
      const fileName = rawUrl.split('/').pop()?.split('?')[0] || '';
      if (!fileName) return;
      const defaultName = `Voz ${String(cloneBtn.dataset.waCloneName || 'WhatsApp').trim().slice(0, 32)}`;
      const chosen = window.prompt('Nome para salvar esta voz clonada no Estúdio:', defaultName);
      if (chosen === null) return;
      cloneBtn.disabled = true;
      const prevTxt = cloneBtn.textContent;
      cloneBtn.textContent = '…';
      try {
        const r = await fetch('/v1/voices/clone-from-chat', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mediaFile: fileName, name: chosen.trim() || defaultName }),
        });
        const data = await r.json().catch(() => ({}));
        if (!r.ok || !data.ok) {
          toast(data.error || 'Não foi possível clonar este áudio.', 'err');
        } else {
          toast(`Voz "${data.profile?.name || chosen}" salva no Estúdio de Voz!`, 'ok');
          window.DispatchVoice?.loadAll?.();
        }
      } catch {
        toast('Erro de conexão ao clonar áudio do chat.', 'err');
      } finally {
        cloneBtn.disabled = false;
        cloneBtn.textContent = prevTxt;
      }
      return;
    }
    const zoomImg = ev.target?.closest?.('[data-wa-zoom]');
    if (zoomImg) {
      openWaLightbox(zoomImg.dataset.waZoom, zoomImg.dataset.waCap || '');
      return;
    }
    const playBtn = ev.target?.closest?.('[data-wa-audio]');
    if (playBtn) {
      const url = playBtn.dataset.waAudio;
      if (!url) return;
      if (activeChatAudio && (activeChatAudioBtn === playBtn || activeChatAudioUrl === url)) {
        activeChatAudioBtn = playBtn;
        if (activeChatAudio.paused) {
          activeChatAudio.play().catch(() => {});
          playBtn.classList.add('is-playing');
        } else {
          activeChatAudio.pause();
          playBtn.classList.remove('is-playing');
        }
        return;
      }
      if (activeChatAudio) {
        try { activeChatAudio.pause(); } catch {}
        if (activeChatAudioBtn) activeChatAudioBtn.classList.remove('is-playing');
      }
      const audio = new Audio(url);
      activeChatAudio = audio;
      activeChatAudioBtn = playBtn;
      activeChatAudioUrl = url;
      playBtn.classList.add('is-playing');
      audio.addEventListener('ended', () => {
        if (activeChatAudioBtn) activeChatAudioBtn.classList.remove('is-playing');
        if (activeChatAudio === audio) { activeChatAudioUrl = ''; }
      });
      audio.addEventListener('error', () => {
        if (activeChatAudioBtn) activeChatAudioBtn.classList.remove('is-playing');
        if (activeChatAudio === audio) { activeChatAudioUrl = ''; }
        toast('Não foi possível reproduzir este áudio.', 'err');
      });
      audio.play().catch(() => {
        playBtn.classList.remove('is-playing');
        if (activeChatAudio === audio) { activeChatAudioUrl = ''; }
      });
    }
  });
  $('liveChatPeerAvatar')?.addEventListener('click', (ev) => {
    const img = ev.target?.closest?.('[data-wa-zoom]');
    if (img) openWaLightbox(img.dataset.waZoom, img.dataset.waCap || '');
  });

  async function loadChatbotConversations({ silent = false } = {}) {
    try {
      const { res, data } = await apiFetch('/v1/chatbot/conversations?limit=50');
      if (!res.ok || !data.ok) return;
      liveChatThreads = Array.isArray(data.threads) ? data.threads : [];
      const total = Number(data.stats?.totalThreads || liveChatThreads.length || 0);
      const waiting = liveChatThreads.filter((t) => t.lastDirection === 'in').length;
      const badge = $('chatbotLiveBadge');
      if (badge) {
        badge.textContent = String(total);
        badge.style.display = total > 0 ? '' : 'none';
      }
      const tabChatCount = $('tabChatCount');
      if (tabChatCount) {
        const showVal = waiting > 0 ? waiting : total;
        tabChatCount.textContent = String(showVal);
        tabChatCount.style.display = showVal > 0 ? '' : 'none';
        tabChatCount.classList.toggle('is-waiting', waiting > 0);
      }
      if ($('qgChatSub')) {
        $('qgChatSub').textContent = waiting > 0
          ? `${waiting} aguardando`
          : total > 0
            ? `${total} conversa(s)`
            : 'Conversas ao vivo';
      }
      if ($('qgStepChat')) {
        $('qgStepChat').classList.toggle('is-done', total > 0);
      }
      const statusPill = $('liveChatStatusPill');
      if (statusPill) {
        statusPill.className = data.enabled ? 'mini-tag ok' : 'mini-tag warn';
        statusPill.textContent = data.enabled ? `AO VIVO · ${total}` : `BOT OFF · ${total}`;
      }
      const metaNote = $('liveChatMetaNote');
      const qInfo = data.stats?.queue || null;
      if (metaNote) {
        if (qInfo?.running) {
          const waitTxt = qInfo.waitingCount > 0 ? ` · +${qInfo.waitingCount} na fila` : '';
          metaNote.textContent = `Bot respondendo 1/1${waitTxt}`;
        } else if (qInfo?.waitingCount > 0) {
          const m = Math.floor((qInfo.nextInSec || 0) / 60);
          const s = (qInfo.nextInSec || 0) % 60;
          const eta = qInfo.nextInSec > 0 ? (m > 0 ? `${m}m${String(s).padStart(2, '0')}s` : `${s}s`) : 'agora';
          metaNote.textContent = `Fila ${qInfo.waitingCount} · próx. ${eta}`;
        } else {
          metaNote.textContent = 'Atualiza 3s';
        }
      }
      renderLiveChat();
    } catch {
      if (!silent) toast('Falha ao atualizar conversas do Chatbot.', 'err');
    }
  }

  $('liveChatThreadList')?.addEventListener('click', (ev) => {
    const btn = ev.target?.closest?.('[data-lc-phone]');
    if (!btn) return;
    selectedLivePhone = btn.dataset.lcPhone || '';
    setLiveChatMobPane('chat');
    renderLiveChat({ forceScrollBottom: true });
  });
  $('liveChatSearch')?.addEventListener('input', () => renderLiveChat());
  $('liveChatFilterBar')?.addEventListener('click', (ev) => {
    const btn = ev.target?.closest?.('[data-lc-filter]');
    if (!btn) return;
    liveChatFilter = btn.dataset.lcFilter || 'all';
    document.querySelectorAll('#liveChatFilterBar [data-lc-filter]').forEach((b) => {
      b.classList.toggle('is-active', b === btn);
    });
    renderLiveChat();
  });
  $('liveChatQuickBar')?.addEventListener('click', (ev) => {
    const delBtn = ev.target?.closest?.('[data-qr-del]');
    if (delBtn) {
      ev.stopPropagation();
      const id = delBtn.dataset.qrDel;
      const next = getQuickReplies().filter((x) => x.id !== id);
      saveQuickReplies(next);
      renderLiveChatQuickReplies();
      return;
    }
    if (ev.target?.closest?.('#btnLcQuickAddOpen')) {
      const tray = $('liveChatQuickAddTray');
      if (tray) {
        const show = tray.style.display === 'none';
        tray.style.display = show ? '' : 'none';
        if (show) $('lcQuickLabelInput')?.focus();
      }
      return;
    }
    const chip = ev.target?.closest?.('[data-qr-id]');
    if (!chip) return;
    const item = getQuickReplies().find((x) => x.id === chip.dataset.qrId);
    if (!item) return;
    const inp = $('liveChatReplyInput');
    if (inp) {
      inp.value = resolveQuickReplyText(item.text);
      inp.focus();
      syncLiveChatComposerButtons();
    }
  });
  $('btnLcQuickCancel')?.addEventListener('click', () => {
    if ($('liveChatQuickAddTray')) $('liveChatQuickAddTray').style.display = 'none';
  });
  $('btnLcQuickSave')?.addEventListener('click', () => {
    const label = ($('lcQuickLabelInput')?.value || '').trim();
    const text = ($('lcQuickTextInput')?.value || '').trim();
    if (!label || !text) {
      toast('Informe um nome curto e o texto do atalho.', 'warn');
      return;
    }
    const list = getQuickReplies();
    list.push({ id: `usr_${Date.now()}`, label: label.slice(0, 22), text: text.slice(0, 320), builtin: false });
    saveQuickReplies(list);
    if ($('lcQuickLabelInput')) $('lcQuickLabelInput').value = '';
    if ($('lcQuickTextInput')) $('lcQuickTextInput').value = '';
    if ($('liveChatQuickAddTray')) $('liveChatQuickAddTray').style.display = 'none';
    renderLiveChatQuickReplies();
    toast('Atalho rápido salvo.', 'ok');
  });
  $('btnRefreshLiveChat')?.addEventListener('click', () => loadChatbotConversations());

  $('btnToggleContactBot')?.addEventListener('click', async () => {
    const active = liveChatThreads.find((t) => t.phone === selectedLivePhone);
    if (!active) return;
    const nextPaused = !active.paused;
    const btn = $('btnToggleContactBot');
    if (btn) btn.disabled = true;
    try {
      const { res, data } = await apiFetch(`/v1/chatbot/conversations/${encodeURIComponent(active.phone)}/pause`, {
        method: 'POST',
        body: JSON.stringify({ paused: nextPaused, hours: 24 }),
      });
      if (res.ok && data.ok) {
        toast(nextPaused ? 'Chatbot pausado 24h neste contato. Você está no comando.' : 'Chatbot reativado neste contato.', 'ok');
        await loadChatbotConversations({ silent: true });
      } else {
        toast(data.error || 'Erro ao alterar estado do bot.', 'err');
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  let liveChatPendingMedia = null; // { base64, mimetype, filename, previewUrl }
  let liveChatVoiceMode = 'voice_clone'; // 'voice_clone' | 'voice_direct'
  let liveChatRecInstance = null;
  let liveChatRecStream = null;
  let liveChatRecChunks = [];
  let liveChatRecTimerInt = null;
  let liveChatRecStartMs = 0;
  let liveChatRecordedBlob = null; // { base64, mimetype }
  let liveChatRecDiscardOnStop = false;
  let liveChatVoicesLoaded = false;

  async function loadLiveChatVoices(force = false) {
    const sel = $('liveChatVoiceSelect');
    const botSel = $('chatbotVoiceId');
    if (!sel && !botSel) return;
    if (liveChatVoicesLoaded && !force && Date.now() - (window.__lcVoicesTs || 0) < 12000 && sel && sel.options.length > 0) return;
    window.__lcVoicesTs = Date.now();
    try {
      const { res, data } = await apiFetch('/v1/voices');
      if (!res.ok || !data.ok) return;
      const clones = Array.isArray(data.profiles) ? data.profiles : [];
      const presets = Array.isArray(data.presets) ? data.presets : [];
      const opts = [];
      if (clones.length) {
        opts.push(`<optgroup label="Suas Vozes Clonadas">${clones.map((c) => {
          const vid = c.voiceId || (String(c.id || '').startsWith('clone:') ? c.id : `clone:${c.id}`);
          return `<option value="${esc(vid)}">🎙 ${esc(c.name || c.id)} (Clonada)</option>`;
        }).join('')}</optgroup>`);
      }
      if (presets.length) {
        opts.push(`<optgroup label="Vozes Prontas (Grátis)">${presets.map((p) => `<option value="${esc(p.id)}">${esc(p.label || p.name || p.id)}</option>`).join('')}</optgroup>`);
      }
      if (!opts.length) {
        opts.push('<option value="edge:pt-BR-AntonioNeural">Voz padrão do painel</option>');
      }
      const html = opts.join('');
      for (const target of [sel, botSel]) {
        if (!target) continue;
        const prev = target.value;
        target.innerHTML = html;
        if (prev && [...target.options].some((o) => o.value === prev)) {
          target.value = prev;
        } else if (target === botSel && lastChatbotCfg?.voiceId && [...target.options].some((o) => o.value === lastChatbotCfg.voiceId)) {
          target.value = lastChatbotCfg.voiceId;
        }
      }
      liveChatVoicesLoaded = true;
    } catch {}
  }

  function syncLiveChatComposerButtons() {
    const hasText = Boolean(($('liveChatReplyInput')?.value || '').trim());
    const hasMedia = Boolean(liveChatPendingMedia);
    const showSend = hasText || hasMedia;
    if ($('btnSendLiveChatReply')) $('btnSendLiveChatReply').style.display = showSend ? '' : 'none';
    if ($('btnLiveChatVoiceToggle')) $('btnLiveChatVoiceToggle').style.display = showSend ? 'none' : '';
  }

  // Native WhatsApp Emoji Picker inside iPhone composer
  $('btnLiveChatEmoji')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const tray = $('liveChatEmojiTray');
    if (!tray) return;
    const isOpen = tray.style.display !== 'none';
    tray.style.display = isOpen ? 'none' : '';
  });
  $('liveChatEmojiGrid')?.addEventListener('click', (ev) => {
    const btn = ev.target?.closest?.('[data-lc-emoji]');
    if (!btn) return;
    const emoji = btn.dataset.lcEmoji || '';
    const inp = $('liveChatReplyInput');
    if (!inp || !emoji) return;
    const start = inp.selectionStart ?? inp.value.length;
    const end = inp.selectionEnd ?? inp.value.length;
    inp.value = inp.value.slice(0, start) + emoji + inp.value.slice(end);
    const nextPos = start + emoji.length;
    inp.focus();
    try { inp.setSelectionRange(nextPos, nextPos); } catch {}
    syncLiveChatComposerButtons();
  });
  document.addEventListener('click', (ev) => {
    const tray = $('liveChatEmojiTray');
    if (!tray || tray.style.display === 'none') return;
    if (!ev.target?.closest?.('#liveChatEmojiTray') && !ev.target?.closest?.('#btnLiveChatEmoji')) {
      tray.style.display = 'none';
    }
  });

  function clearLiveChatMedia() {
    if (liveChatPendingMedia?.previewUrl) {
      try { URL.revokeObjectURL(liveChatPendingMedia.previewUrl); } catch {}
    }
    liveChatPendingMedia = null;
    if ($('liveChatMediaInput')) $('liveChatMediaInput').value = '';
    if ($('liveChatMediaPreviewBar')) $('liveChatMediaPreviewBar').style.display = 'none';
    if ($('liveChatMediaThumb')) $('liveChatMediaThumb').style.display = 'none';
    syncLiveChatComposerButtons();
  }

  function stopLiveChatRecorder({ discard = false } = {}) {
    liveChatRecDiscardOnStop = Boolean(discard);
    if (liveChatRecTimerInt) {
      clearInterval(liveChatRecTimerInt);
      liveChatRecTimerInt = null;
    }
    const recBtn = $('btnLiveChatRecToggle');
    if (recBtn) recBtn.classList.remove('is-recording');
    if ($('liveChatRecLabel')) $('liveChatRecLabel').textContent = 'Gravar áudio';
    if (liveChatRecInstance && liveChatRecInstance.state !== 'inactive') {
      try { liveChatRecInstance.stop(); } catch {}
    }
    liveChatRecInstance = null;
    if (liveChatRecStream) {
      liveChatRecStream.getTracks().forEach((tr) => { try { tr.stop(); } catch {} });
      liveChatRecStream = null;
    }
    if (discard) {
      liveChatRecordedBlob = null;
      if ($('liveChatRecTimer')) $('liveChatRecTimer').style.display = 'none';
      if ($('btnLiveChatSendVoiceNow')) $('btnLiveChatSendVoiceNow').style.display = 'none';
    }
  }

  let liveChatActTimerInt = null;
  let liveChatActHideInt = null;
  let liveChatActStartMs = 0;

  function hideLiveChatActivity() {
    if (liveChatActTimerInt) {
      clearInterval(liveChatActTimerInt);
      liveChatActTimerInt = null;
    }
    if (liveChatActHideInt) {
      clearTimeout(liveChatActHideInt);
      liveChatActHideInt = null;
    }
    const bar = $('liveChatActivityBar');
    if (bar) {
      bar.style.display = 'none';
      bar.className = 'ip18-activity-bar';
    }
    const island = $('liveChatIsland');
    if (island) island.classList.remove('is-typing');
  }

  function setLiveChatActivity(kind, text, { autoHideMs = 0, showTimer = false } = {}) {
    const bar = $('liveChatActivityBar');
    const ico = $('liveChatActivityIcon');
    const txt = $('liveChatActivityText');
    const tmr = $('liveChatActivityTimer');
    const island = $('liveChatIsland');
    if (!bar) return;

    if (liveChatActTimerInt) {
      clearInterval(liveChatActTimerInt);
      liveChatActTimerInt = null;
    }
    if (liveChatActHideInt) {
      clearTimeout(liveChatActHideInt);
      liveChatActHideInt = null;
    }

    bar.className = `ip18-activity-bar is-${kind}`;
    bar.style.display = 'flex';
    if (txt) {
      txt.textContent = text;
      txt.title = text;
    }
    if (ico) {
      ico.textContent = kind === 'ok' ? '✓' : kind === 'warn' ? '!' : kind === 'err' ? '✕' : '';
    }
    if (island) {
      island.classList.toggle('is-typing', kind === 'busy');
    }
    if (tmr) {
      if (showTimer && kind === 'busy') {
        liveChatActStartMs = Date.now();
        tmr.textContent = '0s';
        tmr.style.display = '';
        liveChatActTimerInt = setInterval(() => {
          const sec = Math.floor((Date.now() - liveChatActStartMs) / 1000);
          tmr.textContent = `${sec}s`;
        }, 500);
      } else {
        tmr.style.display = 'none';
        tmr.textContent = '';
      }
    }
    if (autoHideMs > 0) {
      liveChatActHideInt = setTimeout(() => hideLiveChatActivity(), autoHideMs);
    }
  }
  $('btnCloseLiveChatActivity')?.addEventListener('click', hideLiveChatActivity);

  function setLiveChatVoiceStatus(msg, isErr = false) {
    const el = $('liveChatVoiceStatus');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('is-err', Boolean(isErr));
  }

  function setLiveChatVoiceMode(mode) {
    liveChatVoiceMode = mode === 'voice_direct' ? 'voice_direct' : 'voice_clone';
    document.querySelectorAll('[data-lc-vmode]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.lcVmode === liveChatVoiceMode);
    });
    if ($('liveChatVoiceSelectRow')) {
      $('liveChatVoiceSelectRow').style.display = liveChatVoiceMode === 'voice_clone' ? '' : 'none';
    }
    if ($('btnLiveChatTtsFromInput')) {
      $('btnLiveChatTtsFromInput').style.display = liveChatVoiceMode === 'voice_clone' ? '' : 'none';
    }
    setLiveChatVoiceStatus(
      liveChatVoiceMode === 'voice_clone'
        ? 'Grave sua fala ou digite uma mensagem para enviar na Voz Clonada / Escolhida (PTT).'
        : 'Grave sua própria voz — será recodificada e blindada em OGG/Opus PTT sem metadados.'
    );
  }

  document.querySelectorAll('[data-lc-vmode]').forEach((b) => {
    b.addEventListener('click', () => setLiveChatVoiceMode(b.dataset.lcVmode));
  });

  $('btnLiveChatVoiceToggle')?.addEventListener('click', () => {
    const tray = $('liveChatVoiceTray');
    if (!tray) return;
    const opening = tray.style.display === 'none';
    tray.style.display = opening ? '' : 'none';
    if (opening) {
      loadLiveChatVoices();
      setLiveChatVoiceMode(liveChatVoiceMode);
    } else {
      stopLiveChatRecorder({ discard: true });
    }
  });

  $('btnCloseLiveChatVoiceTray')?.addEventListener('click', () => {
    stopLiveChatRecorder({ discard: true });
    if ($('liveChatVoiceTray')) $('liveChatVoiceTray').style.display = 'none';
  });

  $('btnLiveChatRecToggle')?.addEventListener('click', async () => {
    if (liveChatRecInstance && liveChatRecInstance.state === 'recording') {
      stopLiveChatRecorder({ discard: false });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setLiveChatVoiceStatus('Microfone indisponível neste navegador (use HTTPS ou digite o texto).', true);
      return;
    }
    try {
      liveChatRecordedBlob = null;
      if ($('btnLiveChatSendVoiceNow')) $('btnLiveChatSendVoiceNow').style.display = 'none';
      liveChatRecStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimes = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
      const chosen = mimes.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      liveChatRecChunks = [];
      const rec = chosen ? new MediaRecorder(liveChatRecStream, { mimeType: chosen }) : new MediaRecorder(liveChatRecStream);
      liveChatRecInstance = rec;
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) liveChatRecChunks.push(e.data);
      };
      liveChatRecDiscardOnStop = false;
      rec.onstop = () => {
        if (liveChatRecDiscardOnStop) {
          liveChatRecDiscardOnStop = false;
          liveChatRecChunks = [];
          liveChatRecordedBlob = null;
          return;
        }
        const mime = rec.mimeType || chosen || 'audio/webm';
        const blob = new Blob(liveChatRecChunks, { type: mime });
        if (blob.size < 250) {
          setLiveChatVoiceStatus('Áudio muito curto. Tente gravar novamente.', true);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          liveChatRecordedBlob = { base64: b64, mimetype: mime.split(';')[0] };
          if ($('btnLiveChatSendVoiceNow')) $('btnLiveChatSendVoiceNow').style.display = '';
          setLiveChatVoiceStatus('Áudio capturado! Clique em "Enviar PTT" para mandar criptografado no WhatsApp.');
        };
        reader.readAsDataURL(blob);
      };
      rec.start();
      liveChatRecStartMs = Date.now();
      const recBtn = $('btnLiveChatRecToggle');
      if (recBtn) recBtn.classList.add('is-recording');
      if ($('liveChatRecLabel')) $('liveChatRecLabel').textContent = 'Parar';
      const timerEl = $('liveChatRecTimer');
      if (timerEl) {
        timerEl.style.display = '';
        timerEl.textContent = '00:00';
      }
      setLiveChatVoiceStatus('Gravando... fale normalmente e clique em Parar quando terminar.');
      liveChatRecTimerInt = setInterval(() => {
        const sec = Math.floor((Date.now() - liveChatRecStartMs) / 1000);
        if (timerEl) {
          timerEl.textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
        }
        if (sec >= 120) stopLiveChatRecorder({ discard: false });
      }, 300);
    } catch (err) {
      setLiveChatVoiceStatus(`Sem acesso ao microfone: ${err?.message || 'permissão negada'}`, true);
    }
  });

  async function sendLiveChatVoice({ fromText = false } = {}) {
    const active = liveChatThreads.find((t) => t.phone === selectedLivePhone);
    if (!active) return;
    const textVal = ($('liveChatReplyInput')?.value || '').trim();
    const voiceId = ($('liveChatVoiceSelect')?.value || '').trim();
    const sendBtn = fromText ? $('btnLiveChatTtsFromInput') : $('btnLiveChatSendVoiceNow');

    if (fromText && !textVal) {
      setLiveChatVoiceStatus('Digite uma mensagem no campo abaixo (ou clique na varinha IA) para enviar em áudio.', true);
      $('liveChatReplyInput')?.focus();
      return;
    }
    if (!fromText && !liveChatRecordedBlob?.base64) {
      setLiveChatVoiceStatus('Grave um áudio no botão vermelho antes de enviar.', true);
      return;
    }

    const mode = fromText ? 'voice_clone' : liveChatVoiceMode;
    const selEl = $('liveChatVoiceSelect');
    const pickedVoiceName = selEl && selEl.options[selEl.selectedIndex]
      ? selEl.options[selEl.selectedIndex].text.replace(/^🎙\s*/, '').replace(/\s*\(Clonada\)$/, '').trim()
      : 'voz escolhida';
    if (sendBtn) sendBtn.disabled = true;
    const busyMsg = mode === 'voice_clone'
      ? (!fromText && voiceId.startsWith('clone:')
          ? `Convertendo sua fala direto para o timbre de "${pickedVoiceName}" (Voz-para-Voz)...`
          : `Gerando áudio na voz "${pickedVoiceName}" e enviando...`)
      : 'Processando sua voz e enviando áudio PTT...';
    setLiveChatVoiceStatus(busyMsg);
    setLiveChatActivity('busy', busyMsg, { showTimer: true });
    try {
      const payload = {
        replyType: mode,
        voiceId,
        text: fromText ? textVal : '',
        audioBase64: !fromText ? liveChatRecordedBlob.base64 : '',
        audioMimetype: !fromText ? liveChatRecordedBlob.mimetype : '',
        name: active.name || '',
        channelId: active.channelId || '',
        autoPause: true,
      };
      const { res, data } = await apiFetch(`/v1/chatbot/conversations/${encodeURIComponent(active.phone)}/reply`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.ok && data.ok) {
        if (fromText && $('liveChatReplyInput')) $('liveChatReplyInput').value = '';
        stopLiveChatRecorder({ discard: true });
        if ($('liveChatVoiceTray')) $('liveChatVoiceTray').style.display = 'none';
        syncLiveChatComposerButtons();
        const vm = data.voiceMeta || null;
        if (mode === 'voice_clone' && vm?.isFallback) {
          const warnMsg = `Motor de clonagem falhou (${vm.fallbackNote || 'indisponível'}) — enviado com voz reserva.`;
          toast(`Aviso: ${warnMsg}`, 'warn');
          setLiveChatActivity('warn', warnMsg, { autoHideMs: 7500 });
        } else if (mode === 'voice_clone' && vm?.voiceName) {
          const okMsg = `Áudio enviado na voz "${vm.voiceName}" (${vm.engineLabel || 'Clonada'})`;
          toast(`${okMsg}!`, 'ok');
          setLiveChatActivity('ok', okMsg, { autoHideMs: 5000 });
        } else {
          const okMsg = mode === 'voice_clone' ? 'Áudio PTT enviado na voz escolhida' : 'Áudio PTT blindado enviado no WhatsApp';
          toast(`${okMsg}!`, 'ok');
          setLiveChatActivity('ok', okMsg, { autoHideMs: 4500 });
        }
        await loadChatbotConversations({ silent: true });
        renderLiveChat({ forceScrollBottom: true });
      } else {
        const errMsg = data.error || 'Falha ao enviar áudio PTT.';
        setLiveChatVoiceStatus(errMsg, true);
        setLiveChatActivity('err', errMsg, { autoHideMs: 7500 });
        toast(errMsg, 'err');
      }
    } catch (err) {
      const errMsg = err?.message || 'Erro de conexão ao gerar/enviar áudio.';
      setLiveChatVoiceStatus(errMsg, true);
      setLiveChatActivity('err', errMsg, { autoHideMs: 7500 });
    } finally {
      if (sendBtn) sendBtn.disabled = false;
    }
  }

  $('btnLiveChatSendVoiceNow')?.addEventListener('click', () => sendLiveChatVoice({ fromText: false }));
  $('btnLiveChatTtsFromInput')?.addEventListener('click', () => sendLiveChatVoice({ fromText: true }));

  $('btnLiveChatAttach')?.addEventListener('click', () => $('liveChatMediaInput')?.click());
  $('btnClearLiveChatMedia')?.addEventListener('click', clearLiveChatMedia);
  $('liveChatMediaInput')?.addEventListener('change', (ev) => {
    const file = ev.target?.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast('Arquivo maior que 8 MB. Escolha uma imagem ou arquivo menor.', 'err');
      ev.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : '';
      clearLiveChatMedia();
      liveChatPendingMedia = {
        base64: b64,
        mimetype: file.type || 'application/octet-stream',
        filename: file.name || 'arquivo',
        previewUrl,
      };
      if ($('liveChatMediaName')) $('liveChatMediaName').textContent = file.name;
      if ($('liveChatMediaMeta')) $('liveChatMediaMeta').textContent = `${Math.max(1, Math.round(file.size / 1024))} KB · pronto para enviar`;
      const thumb = $('liveChatMediaThumb');
      if (thumb) {
        if (previewUrl) {
          thumb.src = previewUrl;
          thumb.style.display = '';
        } else {
          thumb.style.display = 'none';
        }
      }
      if ($('liveChatMediaPreviewBar')) $('liveChatMediaPreviewBar').style.display = 'flex';
      syncLiveChatComposerButtons();
      $('liveChatReplyInput')?.focus();
    };
    reader.readAsDataURL(file);
  });

  $('btnLiveChatAiSuggest')?.addEventListener('click', async () => {
    const active = liveChatThreads.find((t) => t.phone === selectedLivePhone);
    const btn = $('btnLiveChatAiSuggest');
    const input = $('liveChatReplyInput');
    if (!active || !btn) return;
    btn.disabled = true;
    btn.classList.add('is-busy');
    setLiveChatActivity('busy', 'Gerando sugestão de resposta com IA...', { showTimer: true });
    try {
      const { res, data } = await apiFetch(`/v1/chatbot/conversations/${encodeURIComponent(active.phone)}/suggest`, {
        method: 'POST',
        body: JSON.stringify({ name: active.name || '' }),
      });
      if (res.ok && data.ok && data.reply) {
        if (input) {
          input.value = data.reply;
          input.focus();
        }
        syncLiveChatComposerButtons();
        setLiveChatActivity('ok', 'Sugestão da IA pronta! Envie em texto ou no microfone.', { autoHideMs: 4500 });
        toast('Sugestão da IA pronta! Envie em texto ou abra o microfone para mandar em áudio clonado.', 'ok');
      } else {
        const errMsg = data.error || 'Não foi possível sugerir resposta agora.';
        setLiveChatActivity('err', errMsg, { autoHideMs: 6000 });
        toast(errMsg, 'err');
      }
    } catch (err) {
      setLiveChatActivity('err', err?.message || 'Erro ao gerar sugestão com IA.', { autoHideMs: 6000 });
    } finally {
      btn.disabled = false;
      btn.classList.remove('is-busy');
    }
  });

  async function sendManualLiveChatReply() {
    const active = liveChatThreads.find((t) => t.phone === selectedLivePhone);
    const input = $('liveChatReplyInput');
    const btn = $('btnSendLiveChatReply');
    const text = (input?.value || '').trim();
    if (!active || (!text && !liveChatPendingMedia)) return;
    if (btn) btn.disabled = true;
    const isMedia = Boolean(liveChatPendingMedia);
    setLiveChatActivity(
      'busy',
      isMedia ? `Enviando ${liveChatPendingMedia.filename || 'mídia'} no WhatsApp...` : 'Enviando mensagem no WhatsApp...',
      { showTimer: isMedia }
    );
    try {
      const payload = liveChatPendingMedia
        ? {
            replyType: 'media',
            text,
            mediaBase64: liveChatPendingMedia.base64,
            mimetype: liveChatPendingMedia.mimetype,
            filename: liveChatPendingMedia.filename,
            name: active.name || '',
            channelId: active.channelId || '',
            autoPause: true,
          }
        : {
            replyType: 'text',
            text,
            name: active.name || '',
            channelId: active.channelId || '',
            autoPause: true,
          };
      const { res, data } = await apiFetch(`/v1/chatbot/conversations/${encodeURIComponent(active.phone)}/reply`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.ok && data.ok) {
        if (input) input.value = '';
        clearLiveChatMedia();
        syncLiveChatComposerButtons();
        const okMsg = payload.replyType === 'media' ? 'Mídia enviada no WhatsApp' : 'Mensagem enviada no WhatsApp';
        setLiveChatActivity('ok', okMsg, { autoHideMs: 3500 });
        toast(`${okMsg}!`, 'ok');
        await loadChatbotConversations({ silent: true });
        renderLiveChat({ forceScrollBottom: true });
      } else {
        const errMsg = data.error || 'Falha ao enviar resposta manual.';
        setLiveChatActivity('err', errMsg, { autoHideMs: 6500 });
        toast(errMsg, 'err');
      }
    } catch (err) {
      const errMsg = err?.message || 'Erro de conexão ao enviar.';
      setLiveChatActivity('err', errMsg, { autoHideMs: 6500 });
      toast(errMsg, 'err');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  $('btnSendLiveChatReply')?.addEventListener('click', sendManualLiveChatReply);
  $('liveChatReplyInput')?.addEventListener('input', syncLiveChatComposerButtons);
  $('liveChatReplyInput')?.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      sendManualLiveChatReply();
    }
  });

  function collectChatbotDraft() {
    const minMin = Math.max(0.25, Math.min(15, Number($('chatbotIntervalMin')?.value || 2) || 2));
    const maxMin = Math.max(minMin, Math.min(20, Number($('chatbotIntervalMax')?.value || 3) || 3));
    return {
      enabled: Boolean($('chatbotEnabled')?.checked),
      pageUrl: ($('chatbotPageUrl')?.value || '').trim(),
      niche: $('chatbotNiche')?.value || 'auto',
      scope: $('chatbotScope')?.value || 'recent_leads',
      replyMode: $('chatbotReplyMode')?.value || 'text_bubbles',
      agentName: ($('chatbotAgentName')?.value || '').trim(),
      maxRepliesPerContact24h: Number($('chatbotMaxReplies')?.value || 4),
      destinationUrl: ($('chatbotDestUrl')?.value || '').trim(),
      instructions: ($('chatbotInstructions')?.value || '').trim(),
      voiceId: $('chatbotVoiceId')?.value || $('vsVoiceSelect')?.value || '',
      queueSerial: $('chatbotQueueSerial') ? Boolean($('chatbotQueueSerial').checked) : true,
      chatIntervalMinSec: Math.round(minMin * 60),
      chatIntervalMaxSec: Math.round(maxMin * 60),
    };
  }

  function renderChatbotConfig(cfg, stats) {
    if (!cfg) return;
    lastChatbotCfg = cfg;
    if ($('chatbotEnabled')) $('chatbotEnabled').checked = Boolean(cfg.enabled);
    if ($('qgStepBot')) {
      $('qgStepBot').classList.toggle('is-done', Boolean(cfg.enabled));
      if ($('qgBotSub')) $('qgBotSub').textContent = cfg.enabled ? 'Ativo 24h' : 'Colar URL e nicho';
    }
    if ($('chatbotPageUrl') && !$('chatbotPageUrl').matches(':focus')) $('chatbotPageUrl').value = cfg.pageUrl || '';
    if ($('chatbotNiche')) $('chatbotNiche').value = cfg.niche || 'auto';
    if ($('chatbotScope')) $('chatbotScope').value = cfg.scope || 'recent_leads';
    if ($('chatbotReplyMode')) $('chatbotReplyMode').value = cfg.replyMode || 'text_bubbles';
    if ($('chatbotVoiceId') && cfg.voiceId && [...$('chatbotVoiceId').options].some((o) => o.value === cfg.voiceId)) {
      $('chatbotVoiceId').value = cfg.voiceId;
    } else if ($('chatbotVoiceId') && $('chatbotVoiceId').options.length <= 1) {
      loadLiveChatVoices(true);
    }
    if ($('chatbotQueueSerial')) $('chatbotQueueSerial').checked = cfg.queueSerial !== false;
    if ($('chatbotIntervalMin') && !$('chatbotIntervalMin').matches(':focus')) {
      const vMin = Math.round(((Number(cfg.chatIntervalMinSec) || 120) / 60) * 100) / 100;
      $('chatbotIntervalMin').value = String(vMin);
    }
    if ($('chatbotIntervalMax') && !$('chatbotIntervalMax').matches(':focus')) {
      const vMax = Math.round(((Number(cfg.chatIntervalMaxSec) || 180) / 60) * 100) / 100;
      $('chatbotIntervalMax').value = String(vMax);
    }
    const qBadge = $('chatbotQueueBadge');
    const qSt = stats?.queue || null;
    if (qBadge) {
      if (qSt?.running) {
        qBadge.className = 'mini-tag ok';
        qBadge.textContent = qSt.waitingCount > 0 ? `Respondendo 1 · ${qSt.waitingCount} na fila` : 'Respondendo agora';
      } else if (qSt?.waitingCount > 0) {
        const m = Math.floor((qSt.nextInSec || 0) / 60);
        const s = (qSt.nextInSec || 0) % 60;
        const eta = m > 0 ? `${m}m${String(s).padStart(2, '0')}s` : `${s}s`;
        qBadge.className = 'mini-tag warn';
        qBadge.textContent = `${qSt.waitingCount} na fila · próx. em ${eta}`;
      } else {
        qBadge.className = 'mini-tag';
        qBadge.textContent = cfg.queueSerial !== false ? 'Fila 1x1 ativa' : 'Paralelo';
      }
    }
    if ($('chatbotAgentName') && !$('chatbotAgentName').matches(':focus')) $('chatbotAgentName').value = cfg.agentName || '';
    if ($('chatbotMaxReplies') && !$('chatbotMaxReplies').matches(':focus')) $('chatbotMaxReplies').value = String(cfg.maxRepliesPerContact24h || 4);
    if ($('chatbotDestUrl') && !$('chatbotDestUrl').matches(':focus')) $('chatbotDestUrl').value = cfg.destinationUrl || '';
    if ($('chatbotInstructions') && !$('chatbotInstructions').matches(':focus')) $('chatbotInstructions').value = cfg.instructions || '';
    if ($('chatbotStatsPill')) {
      const qNote = qSt?.queuedCount > 0 ? ` · ${qSt.queuedCount} na fila` : '';
      $('chatbotStatsPill').textContent = `${stats?.sent24h || 0} auto-resposta(s) 24h${qNote}`;
    }
    const sumEl = $('chatbotPageSummary');
    if (sumEl) {
      if (cfg.pageBrief?.ok) {
        const prices = cfg.pageBrief.prices?.length ? ` · Preços: ${cfg.pageBrief.prices.slice(0, 3).join(', ')}` : '';
        sumEl.style.display = '';
        sumEl.textContent = `Página lida: ${cfg.pageBrief.title || cfg.pageBrief.url}${prices}`;
      } else {
        sumEl.style.display = 'none';
        sumEl.textContent = '';
      }
    }
  }

  async function loadChatbotConfig() {
    const { res, data } = await apiFetch('/v1/chatbot/config');
    if (res.ok && data.ok) renderChatbotConfig(data.config, data.stats);
  }

  async function saveChatbotNow(refreshUrl = false) {
    const btn = refreshUrl ? $('btnChatbotReadUrl') : $('btnSaveChatbot');
    if (btn) btn.disabled = true;
    setSt($('chatbotSaveStatus'), refreshUrl ? 'Lendo conteúdo da página...' : 'Salvando Chatbot...', 'warn');
    try {
      const { res, data } = await apiFetch('/v1/chatbot/config', {
        method: 'POST',
        body: JSON.stringify({ config: collectChatbotDraft(), refreshUrl }),
      });
      if (res.ok && data.ok) {
        renderChatbotConfig(data.config, data.stats);
        if (data.urlWarning) {
          setSt($('chatbotSaveStatus'), `Salvo (aviso na URL: ${data.urlWarning})`, 'warn');
        } else {
          setSt($('chatbotSaveStatus'), refreshUrl ? 'Página lida e memorizada no Chatbot.' : 'Chatbot salvo na VPS.', 'ok');
          toast(refreshUrl ? 'Página estudada com sucesso.' : 'Chatbot atualizado.', 'ok');
        }
      } else {
        if ($('chatbotEnabled') && lastChatbotCfg) {
          $('chatbotEnabled').checked = Boolean(lastChatbotCfg.enabled);
        }
        setSt($('chatbotSaveStatus'), data.error || 'Erro ao salvar Chatbot.', 'err');
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  $('btnSaveChatbot')?.addEventListener('click', () => saveChatbotNow(false));
  $('btnChatbotReadUrl')?.addEventListener('click', () => saveChatbotNow(true));
  $('chatbotEnabled')?.addEventListener('change', () => saveChatbotNow(false));

  $('btnSimChatbot')?.addEventListener('click', async () => {
    const q = ($('chatbotSimQuestion')?.value || '').trim();
    const outBox = $('chatbotSimOutput');
    if (!q) {
      toast('Digite uma pergunta de teste primeiro.', 'warn');
      return;
    }
    const btn = $('btnSimChatbot');
    if (btn) btn.disabled = true;
    if (outBox) {
      outBox.style.display = '';
      outBox.textContent = 'Gerando resposta com base no nicho e na URL...';
    }
    try {
      const { res, data } = await apiFetch('/v1/chatbot/test', {
        method: 'POST',
        body: JSON.stringify({ sampleMessage: q, config: collectChatbotDraft() }),
      });
      if (res.ok && data.ok) {
        if (outBox) outBox.textContent = data.reply;
      } else if (outBox) {
        outBox.textContent = `Erro: ${data.error || 'não foi possível simular agora.'}`;
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $('chatbotSimAudioFile')?.addEventListener('change', async (ev) => {
    const file = ev.target?.files?.[0];
    if (!file) return;
    ev.target.value = '';
    if (file.size > 12 * 1024 * 1024) {
      toast('Envie um áudio de até 12 MB.', 'warn');
      return;
    }
    const outBox = $('chatbotSimOutput');
    if (outBox) {
      outBox.style.display = '';
      outBox.textContent = 'Ouvindo áudio do cliente e gerando resposta...';
    }
    try {
      const dataBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo de áudio.'));
        reader.readAsDataURL(file);
      });
      const { res, data } = await apiFetch('/v1/chatbot/test-audio', {
        method: 'POST',
        body: JSON.stringify({
          dataBase64,
          filename: file.name,
          mimetype: file.type || 'audio/ogg',
          config: collectChatbotDraft(),
        }),
      });
      if (res.ok && data.ok) {
        if ($('chatbotSimQuestion') && data.transcript) {
          $('chatbotSimQuestion').value = data.transcript;
        }
        if (outBox) {
          outBox.textContent = `Áudio ouvido: "${data.transcript}"\n\nResposta enviada:\n${data.reply}`;
        }
      } else if (outBox) {
        outBox.textContent = `Erro: ${data.error || 'não foi possível ouvir o áudio agora.'}`;
      }
    } catch (err) {
      if (outBox) outBox.textContent = `Erro: ${err.message || 'falha ao processar áudio.'}`;
    }
  });

  // Boot!
  bootAuth();
})();
