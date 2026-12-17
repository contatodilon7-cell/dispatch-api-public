// Open-Source Voice Cloning & Multilingual WhatsApp PTT Humanizer Studio Controller
(() => {
  const $ = (id) => document.getElementById(id);
  const core = () => window.DispatchCore;

  let voiceState = {
    loaded: false,
    profiles: [],
    presets: [],
    languages: [],
    styles: [],
    micProfiles: [],
    engine: {
      engineMode: 'auto_opensource',
      defaultMicProfile: 'celular_limpo',
      defaultStyle: 'natural',
      defaultLang: 'auto',
      defaultDeliveryMode: 'audio_plus_links',
      fallbackToNeural: false,
      ffmpegAvailable: false,
    },
    genderFilter: 'all',
    lastSynth: null,
  };

  let cloneRecStream = null;
  let cloneRecInstance = null;
  let cloneRecChunks = [];
  let cloneRecTimer = null;
  let cloneRecSec = 0;
  let cloneRecMonitor = null;
  let pendingCloneClips = []; // [{ dataBase64, filename, mimetype, sizeKb }]
  let pendingAppendVoiceId = '';
  let pendingAppendVoiceName = '';

  async function refreshMicDevicesList(activeDeviceId = '') {
    const sel = $('vsCloneMicDevice');
    if (!sel || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices.filter((d) => d.kind === 'audioinput');
      if (!inputs.length) return;
      const prev = activeDeviceId || sel.value || '';
      sel.innerHTML = `<option value="">Microfone padrão do sistema</option>${inputs.map((d, i) => {
        const lbl = d.label ? d.label : `Microfone ${i + 1}`;
        return `<option value="${esc(d.deviceId)}"${d.deviceId === prev ? ' selected' : ''}>${esc(lbl)}</option>`;
      }).join('')}`;
      if (inputs.length > 0 && inputs.some((d) => d.label)) {
        sel.style.display = '';
      }
    } catch {}
  }

  async function apiFetch(url, opts = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) window.__onAuthExpired?.();
    return { res, data };
  }

  function toast(msg, kind = '') { core()?.showToast(msg, kind); }
  function esc(s) { return core()?.escapeHtml(s) ?? String(s || ''); }
  function setSt(el, msg, kind = '') { if (el) core()?.setStatus(el, msg, kind); }

  function genderLabel(g) {
    if (g === 'female') return 'Feminina';
    if (g === 'male') return 'Masculina';
    return 'Neutra';
  }

  function qualityBadge(q) {
    if (q === 'otima') return '<span class="mini-tag ok">Qualidade Ótima</span>';
    if (q === 'curta') return '<span class="mini-tag warn">Amostra Curta</span>';
    return '<span class="mini-tag ok">Qualidade Boa</span>';
  }

  function buildVoiceOptionsHtml(selectedId = '', genderFilter = 'all') {
    const profs = (voiceState.profiles || []).filter((p) => {
      if (genderFilter === 'cloned') return true;
      if (genderFilter === 'male' || genderFilter === 'female') return p.gender === genderFilter;
      return true;
    });
    const malePresets = (voiceState.presets || []).filter((v) => v.gender === 'male');
    const femalePresets = (voiceState.presets || []).filter((v) => v.gender === 'female');

    const ownProfs = profs.filter((p) => !p.shared);
    const sharedProfs = profs.filter((p) => p.shared);
    const groups = [];
    if (ownProfs.length) {
      groups.push(`<optgroup label="Minhas Vozes Clonadas">${ownProfs.map((p) =>
        `<option value="${esc(p.voiceId)}"${p.voiceId === selectedId ? ' selected' : ''}>[MINHA VOZ] ${esc(p.name)} · ${genderLabel(p.gender)} (${esc(p.baseLang)})</option>`
      ).join('')}</optgroup>`);
    }
    if (sharedProfs.length) {
      groups.push(`<optgroup label="Vozes Reais BR (Clonadas · Catálogo)">${sharedProfs.map((p) =>
        `<option value="${esc(p.voiceId)}"${p.voiceId === selectedId ? ' selected' : ''}>[VOZ REAL] ${esc(p.name)} · ${genderLabel(p.gender)} (${esc(p.baseLang)})</option>`
      ).join('')}</optgroup>`);
    }
    if (genderFilter !== 'cloned' && genderFilter !== 'female' && malePresets.length) {
      groups.push(`<optgroup label="Vozes Masculinas (Grátis · Instantâneas)">${malePresets.map((v) =>
        `<option value="${esc(v.id)}"${v.id === selectedId ? ' selected' : ''}>[M] ${esc(v.name)} · ${esc(v.tag)}</option>`
      ).join('')}</optgroup>`);
    }
    if (genderFilter !== 'cloned' && genderFilter !== 'male' && femalePresets.length) {
      groups.push(`<optgroup label="Vozes Femininas (Grátis · Instantâneas)">${femalePresets.map((v) =>
        `<option value="${esc(v.id)}"${v.id === selectedId ? ' selected' : ''}>[F] ${esc(v.name)} · ${esc(v.tag)}</option>`
      ).join('')}</optgroup>`);
    }
    if (!groups.length) {
      return '<option value="edge:pt-BR-AntonioNeural">[M] Antônio · BR (Natural)</option>';
    }
    return groups.join('');
  }

  function populateAllVoiceSelects() {
    const selects = [
      { id: 'vsVoiceSelect', filter: voiceState.genderFilter },
      { id: 'directVoiceId', filter: 'all' },
      { id: 'campVoiceId', filter: 'all' },
      { id: 'directLiveVoiceId', filter: 'all' },
      { id: 'campLiveVoiceId', filter: 'all' },
      { id: 'whVoiceId', filter: 'all' },
      { id: 'chatbotVoiceId', filter: 'all' },
      { id: 'liveChatVoiceSelect', filter: 'all' },
    ];
    const preferredClone = (voiceState.profiles || []).find((p) => String(p.voiceId || '').startsWith('clone:'))?.voiceId
      || (voiceState.profiles || [])[0]?.voiceId
      || '';
    for (const item of selects) {
      const el = $(item.id);
      if (!el) continue;
      const prev = String(el.value || '').trim();
      const defaultPick = preferredClone || 'edge:pt-BR-AntonioNeural';
      const selectedHint = prev || defaultPick;
      el.innerHTML = buildVoiceOptionsHtml(selectedHint, item.filter);
      if (selectedHint && [...el.options].some((o) => o.value === selectedHint)) {
        el.value = selectedHint;
      } else if (preferredClone && [...el.options].some((o) => o.value === preferredClone)) {
        el.value = preferredClone;
      } else if (el.options.length) {
        el.selectedIndex = 0;
      }
    }

    // Update badge count on Voz tab (cloned voices count)
    const cnt = $('tabVozCount');
    if (cnt) {
      const n = (voiceState.profiles || []).length;
      cnt.textContent = String(n);
      cnt.style.display = n > 0 ? '' : 'none';
    }
    const pill = $('vsClonedCount');
    if (pill) pill.textContent = String((voiceState.profiles || []).length);

    // Sync engine status badge
    const badge = $('vsEnginePill');
    if (badge) {
      const modeMap = {
        auto_opensource: 'MOTOR CINEMA · AUTO',
        self_hosted: 'MOTOR CINEMA · GPU',
        fish_audio: 'FISH AUDIO S1',
      };
      badge.textContent = modeMap[voiceState.engine?.engineMode] || 'MOTOR CINEMA · GPU';
      badge.className = 'sec-shield-pill ok';
    }

    const ffBadge = $('vsFfmpegBadge');
    if (ffBadge) {
      ffBadge.textContent = voiceState.engine?.ffmpegAvailable
        ? 'ÁUDIO WHATSAPP (PTT)'
        : 'ÁUDIO COMPATÍVEL';
      ffBadge.className = 'mini-tag ' + (voiceState.engine?.ffmpegAvailable ? 'ok' : 'warn');
    }

    updateVoiceSummaryBadges();
    updateActiveVoiceBanner();
  }

  function activeCloneMotorLabel() {
    if (!document.body.classList.contains('is-theme-owner')) {
      return 'Motor Neural de Clonagem';
    }
    const e = voiceState.engine || {};
    if (e.customUrl && (e.engineMode === 'self_hosted' || e.engineMode === 'auto_opensource')) {
      const m = String(e.workerModel || e.customModel || '').toLowerCase();
      if (m.includes('qwen3')) return e.workerOnline ? `Qwen3-TTS 1.7B Cinema · ${e.workerGpu || 'GPU'}` : 'Qwen3-TTS 1.7B Cinema (GPU)';
      return e.workerOnline ? `Motor Cinema · ${e.workerGpu || 'GPU'}` : 'Colab GPU / Servidor Próprio';
    }
    if ((e.engineMode === 'fish_audio' || (e.engineMode === 'auto_opensource' && e.hasFishAudioKey)) && e.hasFishAudioKey) {
      return 'Fish Audio S1';
    }
    return 'Qwen3-TTS 1.7B Cinema (GPU)';
  }

  function updateActiveVoiceBanner() {
    const banner = $('vsActiveVoiceBanner');
    const pill = $('vsActiveVoicePill');
    const txt = $('vsActiveVoiceText');
    const sel = $('vsVoiceSelect');
    const langSel = $('vsLangSelect');
    if (banner && sel) {
      const vid = sel.value || '';
      const isClone = vid.startsWith('clone:');
      const prof = isClone ? (voiceState.profiles || []).find((p) => p.voiceId === vid) : null;
      const preset = !isClone ? (voiceState.presets || []).find((v) => v.id === vid) : null;
      banner.style.display = '';
      banner.className = 'voice-active-banner' + (isClone ? '' : ' is-preset');
      if (isClone && prof) {
        if (pill) { pill.className = 'mini-tag ok'; pill.textContent = 'VOZ CLONADA ATIVA'; }
        if (txt) {
          const langTxt = (langSel?.value && langSel.value !== 'auto') ? langSel.options[langSel.selectedIndex]?.text : 'Mesmo idioma do texto';
          txt.textContent = `"${prof.name}" (${prof.baseLang} · ${prof.durationSec}s) / saída: ${langTxt} · Motor: ${activeCloneMotorLabel()}`;
        }
      } else {
        if (pill) { pill.className = 'mini-tag'; pill.textContent = 'VOZ PRONTA (CATÁLOGO)'; }
        if (txt) {
          txt.textContent = preset
            ? `${preset.name} (${preset.tag}) · para usar sua própria voz clonada, clique ao lado.`
            : 'Selecione uma voz clonada ou crie uma nova ao lado.';
        }
      }
    }
    const hint = $('vsLangTranslateHint');
    if (hint && langSel) {
      const l = langSel.value || 'auto';
      const autoTr = Boolean($('vsAutoTranslate')?.checked);
      if (l !== 'auto') {
        hint.style.display = '';
        hint.textContent = autoTr
          ? `Ativo: escreva em Português ou qualquer idioma — o Dispatch traduz e adapta naturalmente pra ${langSel.options[langSel.selectedIndex]?.text || l} antes de gerar na voz selecionada.`
          : `Aviso: tradução desligada — escreva o roteiro já em ${langSel.options[langSel.selectedIndex]?.text || l} ou marque acima.`;
      } else {
        hint.style.display = 'none';
      }
    }
  }

  function updateVoiceSummaryBadges() {
    const dirOn = Boolean($('directVoiceToggle')?.checked);
    if ($('directVoiceBadge')) {
      $('directVoiceBadge').className = 'ai-pill ' + (dirOn ? 'ok' : '');
      $('directVoiceBadge').textContent = dirOn ? 'PTT ativo' : 'texto normal';
    }
    const campOn = Boolean($('campVoiceToggle')?.checked);
    if ($('campVoiceBadge')) {
      $('campVoiceBadge').className = 'ai-pill ' + (campOn ? 'ok' : '');
      $('campVoiceBadge').textContent = campOn ? '1 áudio / cliente' : 'desligado';
    }
  }

  function renderWaveformBars(container, bars = []) {
    if (!container) return;
    const arr = Array.isArray(bars) && bars.length ? bars : Array.from({ length: 48 }, (_, i) => 18 + ((i * 23) % 68));
    // Downsample to 48 clean bars so it fits both narrow & wide consoles
    const step = arr.length / 48;
    const html = [];
    for (let i = 0; i < 48; i++) {
      const val = Math.max(8, Math.min(100, Number(arr[Math.floor(i * step)] || 15)));
      html.push(`<i style="height:${val}%"></i>`);
    }
    container.innerHTML = html.join('');
  }

  function renderClonedProfilesList() {
    const box = $('vsProfilesList');
    if (!box) return;
    const list = voiceState.profiles || [];
    if (!list.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhuma voz clonada ainda. Suba um áudio de 10s a 30s (pode baixar do próprio WhatsApp) acima para clonar e criptografar sua voz.</div>';
      return;
    }
    const isOwner = document.body.classList.contains('is-theme-owner');
    box.innerHTML = list.map((p) => {
      const badgeHtml = p.shared
        ? '<span class="mini-tag ok">CATÁLOGO REAL BR</span>'
        : (isOwner && p.isShared ? '<span class="mini-tag ok">LIBERADA P/ CLIENTES</span>' : '<span class="mini-tag ok">PRIVADA</span>');
      const appendBtn = p.shared
        ? ''
        : `<button class="btn btn-secondary btn-sm" type="button" data-vs-append="${esc(p.id)}" data-vs-name="${esc(p.name)}" title="Mesclar mais 1 a 4 áudios nesta voz para melhorar fidelidade">+ Áudio</button>`;
      const shareBtn = (isOwner && !p.shared)
        ? `<button class="btn btn-secondary btn-sm" type="button" data-vs-share="${esc(p.id)}" data-vs-next-shared="${p.isShared ? '0' : '1'}" title="Controla se esta voz aparece no catálogo dos clientes">${p.isShared ? 'Tornar privada' : 'Liberar p/ clientes'}</button>`
        : '';
      const delBtn = p.shared
        ? ''
        : `<button class="btn btn-danger btn-sm" type="button" data-vs-del="${esc(p.id)}">Excluir</button>`;
      const sampleVer = encodeURIComponent(p.updatedAt || p.audioHash || '');
      return `
      <div class="item-row">
        <div class="item-row-main">
          <div class="item-row-title">
            <span>${esc(p.name)}</span>
            ${badgeHtml}
            <span class="mini-tag">${esc(genderLabel(p.gender))}</span>
            <span class="mini-tag">${esc(p.baseLang)}</span>
            ${qualityBadge(p.quality)}
          </div>
          <div class="item-row-meta">
            ${p.durationSec ? p.durationSec + 's · ' : ''}Estilo padrão: ${esc(p.defaultStyle)} · Filtro: ${esc(p.micProfile)}${p.notes ? ' · ' + esc(p.notes) : ''}
          </div>
          <audio controls preload="none" src="/v1/voices/${encodeURIComponent(p.id)}/sample?v=${sampleVer}" style="height:28px;width:100%;max-width:290px;margin-top:6px"></audio>
        </div>
        <div class="item-row-actions">
          <button class="btn btn-primary btn-sm" type="button" data-vs-pick="${esc(p.voiceId)}">Usar</button>
          <button class="btn btn-secondary btn-sm" type="button" data-vs-apply-queue="${esc(p.voiceId)}">Na Fila</button>
          ${appendBtn}
          ${shareBtn}
          ${delBtn}
        </div>
      </div>
    `;
    }).join('');
  }

  function renderPresetCatalog() {
    const box = $('vsPresetCatalogList');
    if (!box) return;
    const gFilter = $('vsCatalogGenderFilter')?.value || 'all';
    const lFilter = $('vsCatalogLangFilter')?.value || 'all';
    const items = (voiceState.presets || []).filter((v) => {
      if (gFilter !== 'all' && v.gender !== gFilter) return false;
      if (lFilter !== 'all' && v.lang !== lFilter) return false;
      return true;
    });
    if (!items.length) {
      box.innerHTML = '<div class="stage-feed-empty">Nenhuma voz pronta encontrada para este filtro.</div>';
      return;
    }
    box.innerHTML = items.map((v) => `
      <div class="item-row">
        <div class="item-row-main">
          <div class="item-row-title">
            <span>${esc(v.name)}</span>
            <span class="mini-tag">${esc(v.lang)}</span>
            ${v.multilingual ? '<span class="mini-tag ok">MULTILÍNGUE</span>' : ''}
            <span class="mini-tag">${esc(genderLabel(v.gender))}</span>
          </div>
          <div class="item-row-meta">${esc(v.tag)} · Grátis · ~1,5s</div>
        </div>
        <div class="item-row-actions">
          <button class="btn btn-secondary btn-sm" type="button" data-vs-test-preset="${esc(v.id)}" data-vs-test-lang="${esc(v.lang)}">Ouvir</button>
          <button class="btn btn-primary btn-sm" type="button" data-vs-pick="${esc(v.id)}">Usar</button>
        </div>
      </div>
    `).join('');
  }

  function applyEngineConfigToForm() {
    const e = voiceState.engine || {};
    const modeSel = $('vsCfgMode');
    if (modeSel) {
      const targetMode = e.engineMode || 'auto_opensource';
      const hasOption = [...modeSel.options].some((o) => o.value === targetMode);
      modeSel.value = hasOption ? targetMode : (e.customUrl ? 'self_hosted' : 'auto_opensource');
    }
    if ($('vsCfgCustomUrl')) $('vsCfgCustomUrl').value = e.customUrl || '';
    if ($('vsCfgCustomModel')) $('vsCfgCustomModel').value = e.customModel || 'qwen3-tts-1.7b-cinema-v4';
    if ($('vsCfgFishHint')) $('vsCfgFishHint').textContent = e.hasFishAudioKey ? `ativa: ${e.fishAudioKeyHint}` : 'opcional';
    if ($('vsCfgDefaultMic')) $('vsCfgDefaultMic').value = e.defaultMicProfile || 'whatsapp_real';
    if ($('vsCfgDefaultDelivery')) $('vsCfgDefaultDelivery').value = e.defaultDeliveryMode || 'audio_plus_links';
    if ($('vsCfgFallbackNeural')) $('vsCfgFallbackNeural').checked = e.fallbackToNeural === true;
    const wPill = $('vsWorkerLivePill');
    if (wPill) {
      if (e.workerOnline) {
        const mTag = String(e.workerModel || e.customModel || '').toLowerCase().includes('qwen3') ? 'QWEN3-TTS 1.7B · ' : '';
        wPill.className = 'mini-tag ok';
        wPill.textContent = `CINEMA ONLINE · ${mTag}${(e.workerGpu || 'GPU').toUpperCase()}`;
        wPill.style.display = 'inline-flex';
      } else if (e.customUrl) {
        wPill.className = 'mini-tag warn';
        wPill.textContent = 'ENDPOINT CONFIGURADO';
        wPill.style.display = 'inline-flex';
      } else {
        wPill.style.display = 'none';
      }
    }
    toggleEngineExtraFields();
  }

  function toggleEngineExtraFields() {
    const mode = $('vsCfgMode')?.value || 'auto_opensource';
    if ($('vsCfgSelfHostedBox')) $('vsCfgSelfHostedBox').style.display = (mode === 'self_hosted' || mode === 'auto_opensource') ? '' : 'none';
    if ($('vsCfgFishBox')) $('vsCfgFishBox').style.display = mode === 'fish_audio' ? '' : 'none';
  }

  function setGenderFilter(nextFilter) {
    voiceState.genderFilter = nextFilter || 'all';
    document.querySelectorAll('[data-vs-gender]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.vsGender === voiceState.genderFilter));
    });
  }

  async function loadAll() {
    const { res, data } = await apiFetch('/v1/voices');
    if (!res.ok || !data.ok) return;
    const wasLoaded = voiceState.loaded;
    voiceState.loaded = true;
    voiceState.profiles = data.profiles || [];
    voiceState.presets = data.presets || [];
    voiceState.languages = data.languages || [];
    voiceState.styles = data.styles || [];
    voiceState.micProfiles = data.micProfiles || [];
    voiceState.engine = data.engine || voiceState.engine;
    if (!wasLoaded && (voiceState.profiles || []).length) {
      setGenderFilter('cloned');
    }

    populateAllVoiceSelects();
    renderClonedProfilesList();
    renderPresetCatalog();
    applyEngineConfigToForm();
    updateActiveVoiceBanner();
  }

  // ---- Sub-tabs inside View Voz ----
  function switchVoiceSubTab(sub) {
    document.querySelectorAll('[data-vs-sub]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.vsSub === sub)));
    if ($('vsPaneSynth')) $('vsPaneSynth').style.display = sub === 'synth' ? '' : 'none';
    if ($('vsPaneVoices')) $('vsPaneVoices').style.display = sub === 'voices' ? '' : 'none';
    if ($('vsPaneEngine')) $('vsPaneEngine').style.display = sub === 'engine' ? '' : 'none';
  }

  document.querySelectorAll('[data-vs-sub]').forEach((btn) => {
    btn.addEventListener('click', () => switchVoiceSubTab(btn.dataset.vsSub));
  });

  // ---- Gender filter pills on Studio Synth tab ----
  document.querySelectorAll('[data-vs-gender]').forEach((btn) => {
    btn.addEventListener('click', () => {
      voiceState.genderFilter = btn.dataset.vsGender || 'all';
      document.querySelectorAll('[data-vs-gender]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      populateAllVoiceSelects();
    });
  });

  $('vsVoiceSelect')?.addEventListener('change', updateActiveVoiceBanner);
  $('vsAutoTranslate')?.addEventListener('change', updateActiveVoiceBanner);
  $('vsLangSelect')?.addEventListener('change', () => {
    const l = $('vsLangSelect')?.value || 'auto';
    if ($('vsAutoTranslate')) $('vsAutoTranslate').checked = l !== 'auto';
    updateActiveVoiceBanner();
  });
  $('btnVsQuickGoClone')?.addEventListener('click', () => switchVoiceSubTab('voices'));

  // ---- Variable chips in Studio Script ----
  $('vsVarChips')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-vs-var]');
    if (!chip) return;
    const ta = $('vsScriptInput');
    if (!ta) return;
    const token = chip.dataset.vsVar;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    const before = ta.value.slice(0, start);
    const after = ta.value.slice(end);
    const pad = before && !/\s$/.test(before) ? ' ' : '';
    ta.value = before + pad + token + after;
    const pos = start + pad.length + token.length;
    ta.focus();
    ta.setSelectionRange(pos, pos);
  });

  // Fine-tune slider readouts
  $('vsSpeed')?.addEventListener('input', () => {
    if ($('vsSpeedVal')) $('vsSpeedVal').textContent = `${Number($('vsSpeed').value).toFixed(2)}x`;
  });
  $('vsPitch')?.addEventListener('input', () => {
    const v = Number($('vsPitch').value);
    if ($('vsPitchVal')) $('vsPitchVal').textContent = `${v > 0 ? '+' : ''}${v.toFixed(1)} st`;
  });
  $('vsExag')?.addEventListener('input', () => {
    if ($('vsExagVal')) $('vsExagVal').textContent = `${Math.round(Number($('vsExag').value) * 100)}%`;
  });

  function readStudioSynthPayload(extra = {}) {
    return {
      text: ($('vsScriptInput')?.value || '').trim(),
      voiceId: $('vsVoiceSelect')?.value || 'edge:pt-BR-AntonioNeural',
      targetLang: $('vsLangSelect')?.value || 'auto',
      style: $('vsStyleSelect')?.value || 'natural',
      micProfile: $('vsMicSelect')?.value || 'whatsapp_real',
      autoTranslate: Boolean($('vsAutoTranslate')?.checked),
      speed: Number($('vsSpeed')?.value || 1.0),
      pitchSemitones: Number($('vsPitch')?.value || 0),
      exaggeration: Number($('vsExag')?.value || 0.52),
      deliveryMode: $('vsDeliveryMode')?.value || 'audio_plus_links',
      sampleName: ($('vsSampleName')?.value || '').trim(),
      sampleOccasion: ($('vsSampleOccasion')?.value || '').trim(),
      vars: ($('vsSampleValor')?.value || '').trim() ? { valor: ($('vsSampleValor')?.value || '').trim(), valor_pedido: ($('vsSampleValor')?.value || '').trim() } : {},
      ...extra,
    };
  }

  function renderStudioPlayerResult(data) {
    voiceState.lastSynth = data;
    const card = $('vsPlayerCard');
    if (!card) return;
    card.style.display = '';
    const dataUrl = `data:${data.mimetype || 'audio/ogg'};base64,${data.audioBase64}`;
    const audioEl = $('vsAudioEl');
    if (audioEl) {
      audioEl.src = dataUrl;
      audioEl.load();
    }
    renderWaveformBars($('vsWaveBars'), data.waveform);
    if ($('vsResultTitle')) {
      $('vsResultTitle').textContent = `${data.voiceName} · ${data.langLabel || data.lang} · ${data.seconds || 0}s`;
    }
    const cBadge = $('vsResultCloneBadge');
    if (cBadge) {
      cBadge.style.display = '';
      if (data.isFallback) {
        cBadge.className = 'mini-tag err';
        cBadge.textContent = 'FALLBACK NEURAL (NÃO É SUA VOZ)';
      } else if (data.cloned) {
        cBadge.className = 'mini-tag ok';
        cBadge.textContent = `VOZ CLONADA REAL · ${data.engineLabel || data.engine || ''}`.trim();
      } else {
        cBadge.className = 'mini-tag warn';
        cBadge.textContent = 'VOZ DO CATÁLOGO (não é a amostra enviada)';
      }
    }
    if ($('vsResultMeta')) {
      const bits = [
        data.engineLabel || data.engine,
        data.humanized ? 'DSP Limpo OGG/Opus' : (data.ext || 'audio').toUpperCase(),
        data.translated ? `Traduzido (${data.translator})` : null,
        data.cached ? 'Cache instantâneo' : `${(Number(data.latencyMs || 0) / 1000).toFixed(1)}s`,
        `${Math.max(1, Math.round((data.sizeBytes || 0) / 1024))} KB`,
      ].filter(Boolean);
      $('vsResultMeta').textContent = bits.join(' · ');
    }
    if ($('vsResultSpoken')) {
      $('vsResultSpoken').textContent = `"${data.spokenScript || ''}"`;
    }
    if ($('vsResultFallback')) {
      if (data.fallbackNote) {
        $('vsResultFallback').style.display = '';
        $('vsResultFallback').textContent = `Aviso: ${data.fallbackNote}`;
      } else {
        $('vsResultFallback').style.display = 'none';
      }
    }
    if ($('vsResultCompText')) {
      if (data.companionText) {
        $('vsResultCompText').style.display = '';
        $('vsResultCompText').textContent = `Texto/link enviado logo abaixo do áudio: ${data.companionText}`;
      } else {
        $('vsResultCompText').style.display = 'none';
      }
    }
  }

  async function runStudioSynthesize(extra = {}, statusMsg = 'Sintetizando e humanizando áudio PTT...') {
    const payload = readStudioSynthPayload(extra);
    if (!payload.text) {
      setSt($('vsSynthStatus'), 'Escreva um roteiro de texto primeiro.', 'err');
      return null;
    }
    const isClone = String(payload.voiceId || '').startsWith('clone:');
    const hasClones = (voiceState.profiles || []).length > 0;
    if (!isClone && hasClones && voiceState.genderFilter === 'cloned' && !extra.forcePreset) {
      setSt(
        $('vsSynthStatus'),
        'Selecione sua VOZ CLONADA no seletor (filtro "Clonadas"). Vozes do catálogo NÃO usam o áudio que você subiu.',
        'err',
      );
      toast('Escolha a voz clonada — catálogo não usa sua amostra.', 'err');
      switchVoiceSubTab('synth');
      $('vsVoiceSelect')?.focus();
      return null;
    }
    const isOwner = document.body.classList.contains('is-theme-owner');
    setSt(
      $('vsSynthStatus'),
      isClone
        ? (isOwner
          ? 'Clonando SUA voz real (Qwen3-TTS 1.7B Cinema · ~15–35s na GPU). Não usa voz do catálogo...'
          : 'Gerando áudio na SUA voz clonada (5–25s)...')
        : statusMsg,
      'warn',
    );
    const btns = ['btnVsGenerate', 'btnVsSaveLib', 'btnVsSendNow'].map((id) => $(id)).filter(Boolean);
    btns.forEach((b) => { b.disabled = true; });
    try {
      const { res, data } = await apiFetch('/v1/voices/synthesize', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok || !data.ok) {
        setSt($('vsSynthStatus'), data.error || 'Falha ao gerar áudio.', 'err');
        toast(data.error || 'Falha ao gerar áudio.', 'err');
        return null;
      }
      renderStudioPlayerResult(data);
      if (data.media) {
        await core()?.loadMediaLibrary?.();
        setSt($('vsSynthStatus'), `Áudio gerado (${data.seconds}s) e salvo na Biblioteca de Mídias!`, 'ok');
        toast('Áudio PTT salvo na Biblioteca de Mídias.', 'ok');
      } else if (data.delivery) {
        await core()?.loadLogs?.();
        if (data.delivery.ok) {
          setSt($('vsSynthStatus'), `Áudio PTT (${data.seconds}s) entregue para +${data.delivery.phone}!`, 'ok');
          toast(`Áudio entregue para +${data.delivery.phone}`, 'ok');
        } else {
          setSt($('vsSynthStatus'), `Áudio gerado, mas falha no WhatsApp: ${data.delivery.error}`, 'err');
          toast(data.delivery.error || 'Falha ao enviar no WhatsApp.', 'err');
        }
      } else {
        setSt($('vsSynthStatus'), `Pronto (${data.seconds}s · ${data.engineLabel || data.engine}). Aperte play abaixo!`, 'ok');
      }
      return data;
    } catch {
      setSt($('vsSynthStatus'), 'Erro de rede ao sintetizar áudio.', 'err');
      return null;
    } finally {
      btns.forEach((b) => { b.disabled = false; });
    }
  }

  $('btnVsGenerate')?.addEventListener('click', () => runStudioSynthesize({}));
  $('btnVsSaveLib')?.addEventListener('click', () => runStudioSynthesize({ saveToMedia: true }));
  $('btnVsSendNow')?.addEventListener('click', () => {
    const phone = ($('vsSendPhone')?.value || '').trim() || 'self';
    runStudioSynthesize({ sendToPhone: phone });
  });

  $('btnVsDownloadAudio')?.addEventListener('click', () => {
    const d = voiceState.lastSynth;
    if (!d || !d.audioBase64) return;
    const a = document.createElement('a');
    a.href = `data:${d.mimetype || 'audio/ogg'};base64,${d.audioBase64}`;
    a.download = `dispatch-ptt-${d.lang || 'pt'}.${d.ext || 'ogg'}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  });

  $('btnVsApplyToQueue')?.addEventListener('click', () => {
    const scriptVal = ($('vsScriptInput')?.value || '').trim();
    applyCurrentStudioVoiceToQueue();
    if (scriptVal) {
      core()?.setCampaignCopyText?.(scriptVal);
    }
    toast('Roteiro e Voz Criptografada aplicados na aba Fila (1 áudio por cliente)!', 'ok');
    core()?.switchTab('fila');
  });

  $('btnVsApplyTextToQueue')?.addEventListener('click', () => {
    const scriptVal = ($('vsScriptInput')?.value || '').trim();
    if (!scriptVal) {
      toast('Escreva ou grave um roteiro primeiro.', 'err');
      return;
    }
    if ($('campVoiceToggle')) {
      $('campVoiceToggle').checked = false;
      if ($('campVoiceOptionsBox')) $('campVoiceOptionsBox').style.display = 'none';
      $('campVoiceToggle').dispatchEvent(new Event('change'));
    }
    updateVoiceSummaryBadges();
    core()?.setCampaignCopyText?.(scriptVal);
    toast('Roteiro enviado para a Fila em modo Texto X1!', 'ok');
    core()?.switchTab('fila');
  });

  // Live microphone speech-to-voice inside Voice Studio (btnVsDictateMic)
  let vsDictateRec = null;
  let vsDictateStream = null;
  let vsDictateChunks = [];
  let vsDictateTimerInt = null;
  let vsDictateSpeechRec = null;
  let vsDictateHint = '';

  $('btnVsDictateMic')?.addEventListener('click', async () => {
    const btn = $('btnVsDictateMic');
    const timerEl = $('vsDictateTimer');
    if (vsDictateRec && vsDictateRec.state === 'recording') {
      vsDictateRec.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setSt($('vsSynthStatus'), 'Microfone indisponível neste navegador (use HTTPS).', 'err');
      return;
    }
    try {
      vsDictateStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimes = ['audio/webm; codecs=opus', 'audio/ogg; codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4'];
      const chosen = typeof MediaRecorder.isTypeSupported === 'function'
        ? (mimes.find((m) => MediaRecorder.isTypeSupported(m)) || '')
        : '';
      vsDictateRec = chosen ? new MediaRecorder(vsDictateStream, { mimeType: chosen }) : new MediaRecorder(vsDictateStream);
      vsDictateChunks = [];
      vsDictateHint = '';

      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          vsDictateSpeechRec = new SpeechRec();
          vsDictateSpeechRec.lang = ($('vsLangSelect')?.value && $('vsLangSelect').value !== 'auto') ? $('vsLangSelect').value : 'pt-BR';
          vsDictateSpeechRec.continuous = true;
          vsDictateSpeechRec.interimResults = true;
          vsDictateSpeechRec.onresult = (ev) => {
            let full = '';
            for (let i = 0; i < ev.results.length; i++) {
              full += ev.results[i][0].transcript + ' ';
            }
            vsDictateHint = full.trim();
            if (vsDictateHint && $('vsScriptInput')) $('vsScriptInput').value = vsDictateHint;
          };
          vsDictateSpeechRec.start();
        } catch {}
      }

      let sec = 0;
      vsDictateRec.ondataavailable = (e) => { if (e.data && e.data.size > 0) vsDictateChunks.push(e.data); };
      vsDictateRec.onstop = async () => {
        clearInterval(vsDictateTimerInt);
        try { vsDictateSpeechRec?.stop(); } catch {}
        vsDictateSpeechRec = null;
        vsDictateStream?.getTracks().forEach((t) => t.stop());
        if (timerEl) timerEl.style.display = 'none';
        btn.classList.remove('is-recording');
        btn.innerHTML = '<svg class="ui-ico" viewBox="0 0 24 24" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="21"/></svg>Falar no microfone / Gerar Voz';

        const finalMime = vsDictateRec.mimeType || chosen || 'audio/mp4';
        const finalExt = finalMime.includes('ogg') ? 'ogg' : (finalMime.includes('mp4') || finalMime.includes('m4a') || finalMime.includes('aac')) ? 'm4a' : 'webm';
        const blob = new Blob(vsDictateChunks, { type: finalMime });
        if (blob.size < 250 && !vsDictateHint) {
          setSt($('vsSynthStatus'), 'Gravação muito curta. Fale por ao menos 2 segundos.', 'warn');
          return;
        }
        setSt($('vsSynthStatus'), 'Capturando sua fala e preparando na Voz Criptografada...', 'warn');
        const dataBase64 = await fileToDataUrl(blob);
        const { res, data } = await apiFetch('/v1/voices/live-record', {
          method: 'POST',
          body: JSON.stringify({
            dataBase64,
            mimetype: finalMime.split(';')[0].trim(),
            filename: `studio-speech.${finalExt}`,
            browserTranscriptHint: vsDictateHint,
            addFirstName: true,
            isCampaign: true,
          }),
        });
        if (!res.ok || !data.ok) {
          setSt($('vsSynthStatus'), data.error || 'Não foi possível transcrever a fala.', 'err');
          return;
        }
        if ($('vsScriptInput')) $('vsScriptInput').value = data.spokenTemplate || data.transcript;
        setSt($('vsSynthStatus'), 'Fala capturada! Gerando áudio na voz selecionada...', 'warn');
        await runStudioSynthesize({ forcePreset: !String($('vsVoiceSelect')?.value || '').startsWith('clone:') });
      };

      vsDictateRec.start(250);
      btn.classList.add('is-recording');
      btn.textContent = 'Parar e converter voz';
      if (timerEl) { timerEl.style.display = ''; timerEl.textContent = '00:00'; }
      setSt($('vsSynthStatus'), 'Fale seu recado agora... ao parar, ele já vira texto e áudio na voz escolhida.', 'warn');
      vsDictateTimerInt = setInterval(() => {
        sec++;
        if (timerEl) timerEl.textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
      }, 1000);
    } catch {
      setSt($('vsSynthStatus'), 'Permissão de microfone negada.', 'err');
    }
  });

  function applyCurrentStudioVoiceToQueue(overrideVoiceId = '') {
    const vid = overrideVoiceId || $('vsVoiceSelect')?.value || 'edge:pt-BR-AntonioNeural';
    if ($('campVoiceToggle')) {
      $('campVoiceToggle').checked = true;
      $('campVoiceOptionsBox').style.display = '';
    }
    if ($('campVoiceId')) $('campVoiceId').value = vid;
    if ($('campLiveVoiceId')) $('campLiveVoiceId').value = vid;
    if ($('campVoiceLang') && $('vsLangSelect')) $('campVoiceLang').value = $('vsLangSelect').value;
    if ($('campVoiceStyle') && $('vsStyleSelect')) $('campVoiceStyle').value = $('vsStyleSelect').value;
    if ($('campVoiceMic') && $('vsMicSelect')) $('campVoiceMic').value = $('vsMicSelect').value;
    if ($('campVoiceTranslate') && $('vsAutoTranslate')) $('campVoiceTranslate').checked = $('vsAutoTranslate').checked;
    if ($('campVoiceDelivery') && $('vsDeliveryMode')) $('campVoiceDelivery').value = $('vsDeliveryMode').value;
    updateVoiceSummaryBadges();
  }

  async function processStudioDictationDataUrl(dataBase64, mimetype, filename, browserHint = '') {
    setSt($('vsSynthStatus'), 'Capturando sua fala e preparando na Voz Criptografada...', 'warn');
    const { res, data } = await apiFetch('/v1/voices/live-record', {
      method: 'POST',
      body: JSON.stringify({
        dataBase64,
        mimetype: String(mimetype || 'audio/webm').split(';')[0].trim(),
        filename: filename || 'studio-speech.ogg',
        browserTranscriptHint: browserHint,
        addFirstName: true,
        isCampaign: true,
      }),
    });
    if (!res.ok || !data.ok) {
      setSt($('vsSynthStatus'), data.error || 'Não foi possível transcrever a fala.', 'err');
      return;
    }
    if ($('vsScriptInput')) $('vsScriptInput').value = data.spokenTemplate || data.transcript;
    setSt($('vsSynthStatus'), 'Fala capturada! Gerando áudio na voz selecionada (você pode usar em Áudio ou em Texto na Fila)...', 'warn');
    await runStudioSynthesize({ forcePreset: !String($('vsVoiceSelect')?.value || '').startsWith('clone:') });
  }

  $('vsDictateFile')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 18 * 1024 * 1024) {
      setSt($('vsSynthStatus'), 'Áudio acima de 18 MB.', 'err');
      e.target.value = '';
      return;
    }
    const dataBase64 = await fileToDataUrl(file);
    e.target.value = '';
    await processStudioDictationDataUrl(dataBase64, file.type || 'audio/ogg', file.name || 'fala.ogg', '');
  });
  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function renderPendingCloneClips() {
    const box = $('vsCloneClipsList');
    const preview = $('vsClonePreviewAudio');
    if (!box) return;
    if (!pendingCloneClips.length) {
      box.style.display = 'none';
      box.innerHTML = '';
      if (preview) { preview.style.display = 'none'; preview.src = ''; }
      return;
    }
    box.style.display = '';
    const hint = pendingCloneClips.length === 1
      ? 'Pode subir mais 1 ou 2 áudios para melhorar a fidelidade (até 5)'
      : `${pendingCloneClips.length} áudios prontos · serão limpos e mesclados automaticamente`;
    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap">
        <span class="mini-tag ok">${pendingCloneClips.length}/5 áudios</span>
        <span class="field-meta" style="flex:1">${esc(hint)}</span>
        <button class="link-btn" type="button" data-vs-clip-clear="1">Limpar fila</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:4px">
        ${pendingCloneClips.map((c, idx) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border:1px solid var(--line);border-radius:6px;background:rgba(255,255,255,0.03);font-size:0.78rem">
            <span class="mono" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">#${idx + 1} · ${esc(c.filename)} (${c.sizeKb || 1} KB)</span>
            <span style="display:inline-flex;gap:6px;flex-shrink:0">
              <button class="link-btn is-accent" type="button" data-vs-clip-play="${idx}">Ouvir</button>
              <button class="link-btn" type="button" data-vs-clip-rm="${idx}" title="Remover áudio">&times;</button>
            </span>
          </div>
        `).join('')}
      </div>
    `;
    const last = pendingCloneClips[pendingCloneClips.length - 1];
    if (preview && last?.dataBase64) {
      preview.src = last.dataBase64;
      preview.style.display = '';
    }
  }

  $('vsCloneClipsList')?.addEventListener('click', (e) => {
    const clr = e.target.closest('[data-vs-clip-clear]');
    if (clr) {
      pendingCloneClips = [];
      renderPendingCloneClips();
      setSt($('vsCloneStatus'), 'Fila de amostras limpa.', '');
      return;
    }
    const playBtn = e.target.closest('[data-vs-clip-play]');
    if (playBtn) {
      const idx = Number(playBtn.dataset.vsClipPlay);
      const clip = pendingCloneClips[idx];
      if (clip && $('vsClonePreviewAudio')) {
        $('vsClonePreviewAudio').src = clip.dataBase64;
        $('vsClonePreviewAudio').style.display = '';
        $('vsClonePreviewAudio').play().catch(() => {});
      }
      return;
    }
    const rmBtn = e.target.closest('[data-vs-clip-rm]');
    if (rmBtn) {
      const idx = Number(rmBtn.dataset.vsClipRm);
      if (Number.isInteger(idx) && idx >= 0 && idx < pendingCloneClips.length) {
        pendingCloneClips.splice(idx, 1);
        renderPendingCloneClips();
        setSt($('vsCloneStatus'), pendingCloneClips.length ? `${pendingCloneClips.length}/5 áudio(s) na fila.` : '', '');
      }
    }
  });

  $('vsCloneFile')?.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    let added = 0;
    for (const file of files) {
      if (pendingCloneClips.length >= 5) {
        setSt($('vsCloneStatus'), 'Limite de 5 áudios atingido (remova algum se quiser trocar).', 'warn');
        break;
      }
      if (file.size > 18 * 1024 * 1024) {
        setSt($('vsCloneStatus'), `Arquivo "${file.name}" acima de 18 MB (ignorado).`, 'err');
        continue;
      }
      const dataBase64 = await fileToDataUrl(file);
      pendingCloneClips.push({
        dataBase64,
        filename: file.name,
        mimetype: file.type || 'audio/ogg',
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
      });
      added++;
    }
    e.target.value = '';
    renderPendingCloneClips();
    if (added > 0) {
      setSt(
        $('vsCloneStatus'),
        `${pendingCloneClips.length}/5 áudio(s) prontos. Você pode subir mais áudios ou clicar em "Salvar Minha Voz".`,
        'ok',
      );
    }
  });

  $('btnVsRecSample')?.addEventListener('click', async () => {
    const btn = $('btnVsRecSample');
    const timerEl = $('vsCloneRecTimer');
    const monitorEl = $('vsCloneRecMonitor');
    if (cloneRecInstance && cloneRecInstance.state === 'recording') {
      cloneRecInstance.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setSt($('vsCloneStatus'), 'Microfone bloqueado neste HTTP — suba um áudio gravado no WhatsApp (.ogg/.mp3/.m4a) no botão ao lado!', 'warn');
      return;
    }
    try {
      const chosenDeviceId = ($('vsCloneMicDevice')?.value || '').trim();
      const audioConstraint = chosenDeviceId
        ? { deviceId: { exact: chosenDeviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        : { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
      try {
        cloneRecStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
      } catch {
        cloneRecStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      const activeTrackId = cloneRecStream.getAudioTracks?.()[0]?.getSettings?.()?.deviceId || chosenDeviceId;
      refreshMicDevicesList(activeTrackId);

      const cloneCandidates = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4'];
      const mime = typeof MediaRecorder.isTypeSupported === 'function'
        ? (cloneCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '')
        : '';
      cloneRecChunks = [];
      cloneRecInstance = mime ? new MediaRecorder(cloneRecStream, { mimeType: mime }) : new MediaRecorder(cloneRecStream);
      cloneRecInstance.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) cloneRecChunks.push(ev.data); };
      cloneRecInstance.onstop = async () => {
        clearInterval(cloneRecTimer);
        const summary = cloneRecMonitor ? cloneRecMonitor.stop() : null;
        cloneRecMonitor = null;
        if (timerEl) timerEl.style.display = 'none';
        if (btn) {
          btn.classList.remove('is-recording');
          btn.textContent = 'Gravar amostra';
        }
        try { cloneRecStream?.getTracks()?.forEach((t) => t.stop()); } catch {}
        const effectiveMime = (cloneRecInstance?.mimeType || mime || 'audio/mp4').split(';')[0].trim();
        const ext = effectiveMime.includes('ogg') ? 'ogg' : (effectiveMime.includes('mp4') || effectiveMime.includes('m4a') || effectiveMime.includes('aac')) ? 'm4a' : 'webm';
        const blob = new Blob(cloneRecChunks, { type: effectiveMime });
        if (blob.size < 512) {
          setSt($('vsCloneStatus'), 'Gravação muito curta — fale por pelo menos 5 segundos antes de parar.', 'err');
          return;
        }
        const dataBase64 = await fileToDataUrl(blob);
        if (pendingCloneClips.length >= 5) pendingCloneClips.shift();
        pendingCloneClips.push({
          dataBase64,
          filename: `gravacao-${Math.max(1, cloneRecSec)}s.${ext}`,
          mimetype: effectiveMime,
          sizeKb: Math.max(1, Math.round(blob.size / 1024)),
        });
        renderPendingCloneClips();
        if (summary && !summary.hadSpeech) {
          setSt($('vsCloneStatus'), `Gravado (${cloneRecSec}s), mas quase sem som captado (${summary.peakDb} dB). Teste no player abaixo ou troque o microfone ao lado.`, 'err');
        } else {
          const sigNote = summary ? ` · voz captada (${summary.peakDb} dB)` : '';
          setSt($('vsCloneStatus'), `Gravação adicionada (${pendingCloneClips.length}/5 · ${cloneRecSec}s${sigNote}). Grave/suba mais ou clique em "Salvar Minha Voz".`, 'ok');
        }
      };
      cloneRecInstance.start(250);
      cloneRecSec = 0;
      if (btn) {
        btn.classList.add('is-recording');
        btn.textContent = 'Parar gravação';
      }
      if (timerEl) { timerEl.style.display = ''; timerEl.textContent = '00:00'; }
      cloneRecMonitor = core()?.createMicMonitor ? core().createMicMonitor(monitorEl, cloneRecStream) : null;
      setSt($('vsCloneStatus'), 'Gravando... observe as barras verdes acima e fale por 10 a 25 segundos como no WhatsApp.', 'warn');
      cloneRecTimer = setInterval(() => {
        cloneRecSec++;
        if (timerEl) timerEl.textContent = `${String(Math.floor(cloneRecSec / 60)).padStart(2, '0')}:${String(cloneRecSec % 60).padStart(2, '0')}`;
        if (cloneRecSec >= 30 && cloneRecInstance?.state === 'recording') cloneRecInstance.stop();
      }, 1000);
    } catch {
      setSt($('vsCloneStatus'), 'Sem acesso ao microfone (HTTPS necessário). Suba um áudio baixado do WhatsApp no botão ao lado!', 'warn');
    }
  });

  $('btnVsSaveClone')?.addEventListener('click', async () => {
    const name = ($('vsCloneName')?.value || '').trim();
    if (!name) {
      setSt($('vsCloneStatus'), 'Dê um nome para esta voz (ex.: Minha Voz, Atendente Ana).', 'err');
      $('vsCloneName')?.focus();
      return;
    }
    if (cloneRecInstance && cloneRecInstance.state === 'recording') {
      setSt($('vsCloneStatus'), 'Clique em "Parar gravação" primeiro para finalizar o áudio.', 'warn');
      return;
    }
    if (!pendingCloneClips.length) {
      setSt($('vsCloneStatus'), 'Suba de 1 a 5 áudios de referência (.ogg/.mp3/.wav/.m4a) ou grave uma amostra primeiro.', 'err');
      return;
    }
    const btn = $('btnVsSaveClone');
    btn.disabled = true;
    const nClips = pendingCloneClips.length;
    setSt($('vsCloneStatus'), nClips > 1 ? `Limpando e mesclando ${nClips} áudios em 1 amostra neural...` : 'Preparando e protegendo sua amostra de voz...', 'warn');
    try {
      const { res, data } = await apiFetch('/v1/voices/clone', {
        method: 'POST',
        body: JSON.stringify({
          name,
          gender: $('vsCloneGender')?.value || 'male',
          baseLang: $('vsCloneLang')?.value || 'pt-BR',
          defaultStyle: $('vsCloneStyle')?.value || 'natural',
          micProfile: $('vsCloneMic')?.value || 'whatsapp_real',
          notes: ($('vsCloneNotes')?.value || '').trim(),
          samples: pendingCloneClips.map((c) => ({
            dataBase64: c.dataBase64,
            filename: c.filename,
            mimetype: c.mimetype,
          })),
        }),
      });
      if (!res.ok || !data.ok) {
        setSt($('vsCloneStatus'), data.error || 'Falha ao salvar voz clonada.', 'err');
        return;
      }
      pendingCloneClips = [];
      if ($('vsCloneName')) $('vsCloneName').value = '';
      if ($('vsCloneNotes')) $('vsCloneNotes').value = '';
      if ($('vsCloneFile')) $('vsCloneFile').value = '';
      renderPendingCloneClips();
      voiceState.profiles = data.profiles || [];
      populateAllVoiceSelects();
      renderClonedProfilesList();
      if ($('vsVoiceSelect') && data.profile?.voiceId) {
        voiceState.genderFilter = 'all';
        setGenderFilter('cloned');
        populateAllVoiceSelects();
        $('vsVoiceSelect').value = data.profile.voiceId;
        updateActiveVoiceBanner();
      }
      const mergedNote = Number(data.sampleCount || 1) > 1 ? ` · ${data.sampleCount} áudios mesclados` : '';
      setSt($('vsCloneStatus'), `Voz "${data.profile.name}" pronta (${data.profile.durationSec}s · ${data.profile.quality}${mergedNote})! Vá em "Gerar & Testar" ou clique em "Usar" abaixo.`, 'ok');
      toast(`Voz clonada "${data.profile.name}" salva e selecionada no estúdio!`, 'ok');
    } catch {
      setSt($('vsCloneStatus'), 'Erro de rede ao salvar voz.', 'err');
    } finally {
      btn.disabled = false;
    }
  });

  // Profile list actions (Usar / Na Fila / Excluir)
  $('vsProfilesList')?.addEventListener('click', async (e) => {
    const pick = e.target.closest('[data-vs-pick]');
    if (pick) {
      setGenderFilter('cloned');
      populateAllVoiceSelects();
      if ($('vsVoiceSelect')) $('vsVoiceSelect').value = pick.dataset.vsPick;
      updateActiveVoiceBanner();
      switchVoiceSubTab('synth');
      toast('Voz clonada carregada no estúdio!', 'ok');
      return;
    }
    const qBtn = e.target.closest('[data-vs-apply-queue]');
    if (qBtn) {
      applyCurrentStudioVoiceToQueue(qBtn.dataset.vsApplyQueue);
      toast('Voz clonada ativada na Fila!', 'ok');
      core()?.switchTab('fila');
      return;
    }
    const appBtn = e.target.closest('[data-vs-append]');
    if (appBtn) {
      pendingAppendVoiceId = appBtn.dataset.vsAppend || '';
      pendingAppendVoiceName = appBtn.dataset.vsName || 'Voz';
      const inp = $('vsAppendAudioInput');
      if (inp && pendingAppendVoiceId) {
        inp.value = '';
        inp.click();
      }
      return;
    }
    const sh = e.target.closest('[data-vs-share]');
    if (sh) {
      const nextShared = sh.dataset.vsNextShared === '1';
      const { res, data } = await apiFetch(`/v1/voices/${encodeURIComponent(sh.dataset.vsShare)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isShared: nextShared }),
      });
      if (res.ok && data.ok) {
        voiceState.profiles = data.profiles || [];
        populateAllVoiceSelects();
        renderClonedProfilesList();
        toast(nextShared ? 'Voz liberada no catálogo dos clientes!' : 'Voz marcada como privada (só Admin).', 'ok');
      }
      return;
    }
    const del = e.target.closest('[data-vs-del]');
    if (del) {
      if (!confirm('Excluir permanentemente esta voz clonada?')) return;
      const { res, data } = await apiFetch(`/v1/voices/${encodeURIComponent(del.dataset.vsDel)}`, { method: 'DELETE' });
      if (res.ok && data.ok) {
        voiceState.profiles = data.profiles || [];
        populateAllVoiceSelects();
        renderClonedProfilesList();
        toast('Voz removida.', 'ok');
      }
    }
  });

  $('vsAppendAudioInput')?.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []).slice(0, 4);
    e.target.value = '';
    const targetId = pendingAppendVoiceId;
    const targetName = pendingAppendVoiceName || 'Voz';
    pendingAppendVoiceId = '';
    pendingAppendVoiceName = '';
    if (!files.length || !targetId) return;
    const samples = [];
    for (const file of files) {
      if (file.size > 18 * 1024 * 1024) {
        toast(`"${file.name}" acima de 18 MB (ignorado).`, 'err');
        continue;
      }
      const dataBase64 = await fileToDataUrl(file);
      samples.push({ dataBase64, filename: file.name, mimetype: file.type || 'audio/ogg' });
    }
    if (!samples.length) return;
    toast(`Mesclando +${samples.length} áudio(s) em "${targetName}"...`, 'ok');
    const { res, data } = await apiFetch(`/v1/voices/${encodeURIComponent(targetId)}/append`, {
      method: 'POST',
      body: JSON.stringify({ samples }),
    });
    if (res.ok && data.ok) {
      voiceState.profiles = data.profiles || [];
      populateAllVoiceSelects();
      renderClonedProfilesList();
      toast(`Voz "${targetName}" reforçada (${data.profile?.durationSec || 0}s · ${data.profile?.quality || 'ok'})!`, 'ok');
    } else {
      toast(data.error || 'Falha ao mesclar áudios na voz.', 'err');
    }
  });

  // Preset catalog filter & quick listen
  $('vsCatalogGenderFilter')?.addEventListener('change', renderPresetCatalog);
  $('vsCatalogLangFilter')?.addEventListener('change', renderPresetCatalog);

  $('vsPresetCatalogList')?.addEventListener('click', async (e) => {
    const pick = e.target.closest('[data-vs-pick]');
    if (pick) {
      setGenderFilter('all');
      populateAllVoiceSelects();
      if ($('vsVoiceSelect')) $('vsVoiceSelect').value = pick.dataset.vsPick;
      updateActiveVoiceBanner();
      switchVoiceSubTab('synth');
      toast('Voz selecionada no estúdio!', 'ok');
      return;
    }
    const tst = e.target.closest('[data-vs-test-preset]');
    if (tst) {
      const vid = tst.dataset.vsTestPreset;
      const lang = tst.dataset.vsTestLang || 'pt-BR';
      const samples = {
        'pt-BR': 'Oi! Tudo certo? Vi aqui que o seu pedido ficou em aberto no sistema e te mandei esse áudio rápido pra te ajudar a destravar agora.',
        'es-MX': 'Hola, ¿qué tal? Te mando este audio rapidito porque vi que tu pago quedó pendiente, avísame si te ayudo.',
        'es-ES': 'Hola, ¿qué tal? Te escribo por aquí porque vi que tu pedido quedó pendiente, dime si necesitas ayuda.',
        'es-LATAM': 'Hola, ¿cómo estás? Te dejo este audio corto porque vi que tu pedido quedó abierto.',
        'es-AR': 'Hola, ¿todo bien? Te mando este audio cortito porque vi que tu pedido quedó pendiente.',
        'en-US': 'Hey! Quick voice note just checking in to see if you need any help finishing your order.',
        'fr-FR': 'Salut ! Petit message vocal rapide pour voir si tu as besoin d aide pour finaliser ta commande.',
        'it-IT': 'Ciao! Ti mando un vocale veloce per sapere se ti serve aiuto per completare l ordine.',
        'de-DE': 'Hallo! Kurze Sprachnachricht, um zu fragen, ob ich dir bei deiner Bestellung helfen kann.',
      };
      tst.disabled = true;
      tst.textContent = '...';
      try {
        const { res, data } = await apiFetch('/v1/voices/synthesize', {
          method: 'POST',
          body: JSON.stringify({
            text: samples[lang] || samples['pt-BR'],
            voiceId: vid,
            targetLang: lang,
            style: 'natural',
            micProfile: 'whatsapp_real',
          }),
        });
        if (res.ok && data.ok) {
          const aud = new Audio(`data:${data.mimetype || 'audio/ogg'};base64,${data.audioBase64}`);
          aud.play().catch(() => {});
          toast(`Tocando ${data.voiceName} (${data.seconds}s)`, 'ok');
        } else {
          toast(data.error || 'Erro ao testar voz.', 'err');
        }
      } finally {
        tst.disabled = false;
        tst.textContent = 'Ouvir';
      }
    }
  });

  // ---- Voice Spy (Extract & Studio-Clean Voice from Video / URL / Audio) ----
  let pendingSpyFile = null; // { dataBase64, filename, mimetype }
  let lastSpyExtracted = null; // { wavBase64, sourceTitle, sourcePlatform, durationSec }

  $('vsSpyMediaFile')?.addEventListener('change', (ev) => {
    const file = ev.target?.files?.[0];
    if (!file) return;
    if (file.size > 35 * 1024 * 1024) {
      toast('Vídeo/áudio acima de 35 MB.', 'err');
      ev.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      pendingSpyFile = {
        dataBase64: String(reader.result || ''),
        filename: file.name || 'video.mp4',
        mimetype: file.type || 'video/mp4',
      };
      if ($('vsSpyUrl')) $('vsSpyUrl').value = '';
      if ($('vsSpyName') && !$('vsSpyName').value.trim()) {
        $('vsSpyName').value = file.name.replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 48);
      }
      setSt($('vsSpyStatus'), `Arquivo carregado: ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB). Clique em "Extrair & Limpar Voz".`, 'ok');
    };
    reader.readAsDataURL(file);
  });

  $('btnVsSpyExtract')?.addEventListener('click', async () => {
    const url = ($('vsSpyUrl')?.value || '').trim();
    if (!url && !pendingSpyFile) {
      setSt($('vsSpyStatus'), 'Cole um link (YouTube, Reels, TikTok, X) ou selecione um vídeo .MP4/áudio.', 'err');
      return;
    }
    const btn = $('btnVsSpyExtract');
    if (btn) btn.disabled = true;
    setSt($('vsSpyStatus'), url ? 'Baixando faixa de áudio e limpando ruídos (5–15s)...' : 'Extraindo e limpando voz em qualidade de estúdio...', 'warn');
    try {
      const payload = {
        url: url || undefined,
        dataBase64: !url && pendingSpyFile ? pendingSpyFile.dataBase64 : undefined,
        filename: pendingSpyFile?.filename || undefined,
        mimetype: pendingSpyFile?.mimetype || undefined,
        startSec: $('vsSpyStart')?.value !== '' ? Number($('vsSpyStart').value) : undefined,
        endSec: $('vsSpyEnd')?.value !== '' ? Number($('vsSpyEnd').value) : undefined,
        denoise: $('vsSpyDenoise') ? $('vsSpyDenoise').checked : true,
        saveAsProfile: false,
      };
      const { res, data } = await apiFetch('/v1/voices/spy-extract', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok || !data.ok) {
        setSt($('vsSpyStatus'), data.error || 'Falha ao extrair voz.', 'err');
        return;
      }
      lastSpyExtracted = data;
      if ($('vsSpyName') && !$('vsSpyName').value.trim() && data.sourceTitle) {
        $('vsSpyName').value = data.sourceTitle.slice(0, 48);
      }
      const aud = $('vsSpyPreviewAudio');
      if (aud && data.wavBase64) {
        aud.src = `data:audio/wav;base64,${data.wavBase64}`;
      }
      if ($('vsSpyMeta')) {
        $('vsSpyMeta').textContent = `${data.sourcePlatform || 'Mídia'} · ${data.durationSec}s limpos (trecho a partir de ${data.startSecUsed}s de ${data.totalSourceSec}s) · qualidade ${data.quality}`;
      }
      if ($('vsSpyResultWrap')) $('vsSpyResultWrap').style.display = '';
      if ($('btnVsSpySave')) $('btnVsSpySave').style.display = '';
      setSt($('vsSpyStatus'), 'Voz extraída e limpa! Ouça abaixo e clique em "Salvar Voz Clonada".', 'ok');
      toast('Voz extraída com sucesso! Ouça a prévia.', 'ok');
    } catch {
      setSt($('vsSpyStatus'), 'Erro de conexão ao extrair voz.', 'err');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $('btnVsSpySave')?.addEventListener('click', async () => {
    if (!lastSpyExtracted?.wavBase64) {
      setSt($('vsSpyStatus'), 'Extraia uma voz primeiro.', 'err');
      return;
    }
    const name = ($('vsSpyName')?.value || lastSpyExtracted.sourceTitle || 'Voz Extraída').trim().slice(0, 60);
    const btn = $('btnVsSpySave');
    if (btn) btn.disabled = true;
    setSt($('vsSpyStatus'), 'Criptografando e salvando no Cofre de Vozes (AES-256)...', 'warn');
    try {
      const { res, data } = await apiFetch('/v1/voices/clone', {
        method: 'POST',
        body: JSON.stringify({
          name,
          gender: $('vsSpyGender')?.value || 'male',
          baseLang: $('vsCloneLang')?.value || 'pt-BR',
          defaultStyle: 'natural',
          micProfile: 'whatsapp_real',
          notes: `Extraída via Voice Spy (${lastSpyExtracted.sourcePlatform || 'Mídia'})`,
          dataBase64: `data:audio/wav;base64,${lastSpyExtracted.wavBase64}`,
          filename: 'spy_clean.wav',
          mimetype: 'audio/wav',
        }),
      });
      if (!res.ok || !data.ok) {
        setSt($('vsSpyStatus'), data.error || 'Erro ao salvar voz clonada.', 'err');
        return;
      }
      voiceState.profiles = data.profiles || voiceState.profiles;
      lastSpyExtracted = null;
      pendingSpyFile = null;
      if ($('vsSpyUrl')) $('vsSpyUrl').value = '';
      if ($('vsSpyName')) $('vsSpyName').value = '';
      if ($('vsSpyMediaFile')) $('vsSpyMediaFile').value = '';
      if ($('vsSpyResultWrap')) $('vsSpyResultWrap').style.display = 'none';
      if ($('btnVsSpySave')) $('btnVsSpySave').style.display = 'none';
      setGenderFilter('cloned');
      renderClonedProfilesList();
      populateAllVoiceSelects();
      if ($('vsVoiceSelect') && data.profile?.voiceId) $('vsVoiceSelect').value = data.profile.voiceId;
      updateActiveVoiceBanner();
      setSt($('vsSpyStatus'), `Voz "${name}" salva no Cofre e pronta para uso!`, 'ok');
      toast(`Voz "${name}" clonada e pronta!`, 'ok');
    } catch {
      setSt($('vsSpyStatus'), 'Falha de conexão ao salvar voz.', 'err');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // ---- Engine Config Form ----
  $('vsCfgMode')?.addEventListener('change', toggleEngineExtraFields);
  $('btnVsDownloadKaggle')?.addEventListener('click', () => {
    window.location.href = '/v1/voices/kaggle-notebook';
  });
  $('btnVsDownloadColab')?.addEventListener('click', () => {
    window.location.href = '/v1/voices/colab-notebook';
  });

  $('btnVsSaveEngineCfg')?.addEventListener('click', async () => {
    setSt($('vsEngineCfgStatus'), 'Salvando configuração do motor...', 'warn');
    const { res, data } = await apiFetch('/v1/voices/config', {
      method: 'POST',
      body: JSON.stringify({
        engineMode: $('vsCfgMode')?.value || 'auto_opensource',
        customUrl: ($('vsCfgCustomUrl')?.value || '').trim(),
        customModel: ($('vsCfgCustomModel')?.value || '').trim(),
        customApiKey: ($('vsCfgCustomKey')?.value || '').trim() || undefined,
        fishAudioKey: ($('vsCfgFishKey')?.value || '').trim() || undefined,
        defaultMicProfile: $('vsCfgDefaultMic')?.value || 'whatsapp_real',
        defaultDeliveryMode: $('vsCfgDefaultDelivery')?.value || 'audio_plus_links',
        fallbackToNeural: Boolean($('vsCfgFallbackNeural')?.checked),
      }),
    });
    if (res.ok && data.ok) {
      voiceState.engine = data.engine;
      if ($('vsCfgCustomKey')) $('vsCfgCustomKey').value = '';
      if ($('vsCfgFishKey')) $('vsCfgFishKey').value = '';
      applyEngineConfigToForm();
      populateAllVoiceSelects();
      setSt($('vsEngineCfgStatus'), 'Configuração do motor salva.', 'ok');
      toast('Motor de voz atualizado.', 'ok');
    } else {
      setSt($('vsEngineCfgStatus'), data.error || 'Falha ao salvar.', 'err');
    }
  });

  // Auto-enable translation when user picks a specific foreign language in Direct / Queue / Webhook
  for (const [langId, trId] of [
    ['directVoiceLang', 'directVoiceTranslate'],
    ['campVoiceLang', 'campVoiceTranslate'],
    ['whVoiceLang', 'whVoiceTranslate'],
  ]) {
    $(langId)?.addEventListener('change', () => {
      if ($(trId)) $(trId).checked = ($(langId)?.value || 'auto') !== 'auto';
    });
  }

  function revealInConsole(el) {
    const body = document.querySelector('.console-body');
    const pane = document.querySelector('.console-pane');
    if (pane && pane.scrollTop) pane.scrollTop = 0;
    if (!body || !el) return;
    requestAnimationFrame(() => {
      if (pane && pane.scrollTop) pane.scrollTop = 0;
      const br = body.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      if (er.bottom > br.bottom - 12) {
        body.scrollTop += (er.bottom - br.bottom) + 18;
      } else if (er.top < br.top + 8) {
        body.scrollTop -= (br.top - er.top) + 12;
      }
    });
  }

  // ---- Direct Dispatch Voice Controls ----
  $('directVoiceToggle')?.addEventListener('change', () => {
    const on = Boolean($('directVoiceToggle').checked);
    if ($('directVoiceOptionsBox')) $('directVoiceOptionsBox').style.display = on ? '' : 'none';
    updateVoiceSummaryBadges();
    if (on) revealInConsole($('directVoiceOptionsBox'));
  });

  $('btnDirectVoicePreview')?.addEventListener('click', async () => {
    const text = ($('message')?.value || '').trim();
    if (!text) { toast('Escreva a mensagem acima primeiro.', 'err'); return; }
    const btn = $('btnDirectVoicePreview');
    btn.disabled = true;
    btn.textContent = 'Gerando...';
    try {
      const opts = getDirectVoiceOptions();
      const { res, data } = await apiFetch('/v1/voices/synthesize', {
        method: 'POST',
        body: JSON.stringify({ text, ...opts }),
      });
      if (res.ok && data.ok) {
        const player = $('directVoicePreviewAudio');
        if (player) {
          player.src = `data:${data.mimetype || 'audio/ogg'};base64,${data.audioBase64}`;
          player.style.display = '';
          player.play().catch(() => {});
        }
        toast(`Prévia pronta (${data.seconds}s · ${data.voiceName} · ${data.lang})`, 'ok');
      } else {
        toast(data.error || 'Erro ao gerar prévia de áudio.', 'err');
      }
    } finally {
      btn.disabled = false;
      btn.textContent = 'Ouvir antes de enviar';
    }
  });

  // ---- Campaign / Queue Voice Controls ----
  $('campVoiceToggle')?.addEventListener('change', () => {
    const on = Boolean($('campVoiceToggle').checked);
    if ($('campVoiceOptionsBox')) $('campVoiceOptionsBox').style.display = on ? '' : 'none';
    updateVoiceSummaryBadges();
    if (on) revealInConsole($('campVoiceOptionsBox'));
  });

  $('btnOpenVoiceFromQueue')?.addEventListener('click', () => core()?.switchTab('voz'));
  $('btnOpenVoiceFromDirect')?.addEventListener('click', () => core()?.switchTab('voz'));
  $('btnOpenVoiceFromWh')?.addEventListener('click', () => core()?.switchTab('voz'));

  // ---- Webhook Automation Voice Controls ----
  $('whVoiceToggle')?.addEventListener('change', () => {
    const on = Boolean($('whVoiceToggle').checked);
    if ($('whVoiceOptionsBox')) $('whVoiceOptionsBox').style.display = on ? '' : 'none';
  });

  $('tab-voz')?.addEventListener('click', () => {
    if (!voiceState.loaded) loadAll();
  });

  // ---- Exposed Helpers for app.js & workspace.js ----
  function getDirectVoiceOptions() {
    if (!$('directVoiceToggle')?.checked) return { enabled: false };
    return {
      enabled: true,
      voiceId: $('directVoiceId')?.value || 'edge:pt-BR-AntonioNeural',
      targetLang: $('directVoiceLang')?.value || 'auto',
      style: $('directVoiceStyle')?.value || 'natural',
      micProfile: $('directVoiceMic')?.value || 'whatsapp_real',
      autoTranslate: Boolean($('directVoiceTranslate')?.checked),
      deliveryMode: $('directVoiceDelivery')?.value || 'audio_plus_links',
    };
  }

  function getCampVoiceOptions() {
    if (!$('campVoiceToggle')?.checked) return { enabled: false };
    return {
      enabled: true,
      voiceId: $('campVoiceId')?.value || 'edge:pt-BR-AntonioNeural',
      targetLang: $('campVoiceLang')?.value || 'auto',
      style: $('campVoiceStyle')?.value || 'natural',
      micProfile: $('campVoiceMic')?.value || 'whatsapp_real',
      autoTranslate: Boolean($('campVoiceTranslate')?.checked),
      deliveryMode: $('campVoiceDelivery')?.value || 'audio_plus_links',
    };
  }

  function getWebhookVoiceOptions() {
    if (!$('whVoiceToggle')?.checked) return { enabled: false };
    return {
      enabled: true,
      voiceId: $('whVoiceId')?.value || 'edge:pt-BR-AntonioNeural',
      targetLang: $('whVoiceLang')?.value || 'auto',
      style: $('whVoiceStyle')?.value || 'natural',
      micProfile: $('whVoiceMic')?.value || 'whatsapp_real',
      autoTranslate: Boolean($('whVoiceTranslate')?.checked),
      deliveryMode: $('whVoiceDelivery')?.value || 'audio_plus_links',
    };
  }

  function applyWebhookVoiceConfig(v) {
    if (!v || typeof v !== 'object') return;
    if ($('whVoiceToggle')) $('whVoiceToggle').checked = Boolean(v.enabled);
    if ($('whVoiceOptionsBox')) $('whVoiceOptionsBox').style.display = v.enabled ? '' : 'none';
    if ($('whVoiceId') && v.voiceId) $('whVoiceId').value = v.voiceId;
    if ($('whVoiceLang') && v.targetLang) $('whVoiceLang').value = v.targetLang;
    if ($('whVoiceStyle') && v.style) $('whVoiceStyle').value = v.style;
    if ($('whVoiceMic') && v.micProfile) $('whVoiceMic').value = v.micProfile;
    if ($('whVoiceTranslate')) $('whVoiceTranslate').checked = Boolean(v.autoTranslate);
    if ($('whVoiceDelivery') && v.deliveryMode) $('whVoiceDelivery').value = v.deliveryMode;
  }

  async function previewQueueItemAudio(text, btnEl) {
    const clean = String(text || '').trim();
    if (!clean) { toast('Texto vazio neste cliente.', 'err'); return; }
    const opts = getCampVoiceOptions();
    if (!opts.enabled) {
      opts.enabled = true;
      opts.voiceId = $('campVoiceId')?.value || $('vsVoiceSelect')?.value || 'edge:pt-BR-AntonioNeural';
      opts.targetLang = $('campVoiceLang')?.value || 'auto';
      opts.style = $('campVoiceStyle')?.value || 'natural';
      opts.micProfile = $('campVoiceMic')?.value || 'whatsapp_real';
      opts.autoTranslate = Boolean($('campVoiceTranslate')?.checked);
    }
    const prevTxt = btnEl ? btnEl.textContent : '';
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = '…'; }
    try {
      const { res, data } = await apiFetch('/v1/voices/synthesize', {
        method: 'POST',
        body: JSON.stringify({ text: clean, ...opts }),
      });
      if (res.ok && data.ok) {
        const aud = new Audio(`data:${data.mimetype || 'audio/ogg'};base64,${data.audioBase64}`);
        aud.play().catch(() => {});
        toast(`Ouvindo prévia (${data.seconds}s · ${data.voiceName} · ${data.lang})`, 'ok');
      } else {
        toast(data.error || 'Erro ao sintetizar prévia.', 'err');
      }
    } finally {
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = prevTxt || 'Ouvir'; }
    }
  }

  // Keep live voice recorder selectors synced with main voice selectors
  $('campLiveVoiceId')?.addEventListener('change', () => {
    if ($('campVoiceId') && $('campLiveVoiceId').value) $('campVoiceId').value = $('campLiveVoiceId').value;
  });
  $('campVoiceId')?.addEventListener('change', () => {
    if ($('campLiveVoiceId') && $('campVoiceId').value) $('campLiveVoiceId').value = $('campVoiceId').value;
  });
  $('directLiveVoiceId')?.addEventListener('change', () => {
    if ($('directVoiceId') && $('directLiveVoiceId').value) $('directVoiceId').value = $('directLiveVoiceId').value;
  });
  $('directVoiceId')?.addEventListener('change', () => {
    if ($('directLiveVoiceId') && $('directVoiceId').value) $('directLiveVoiceId').value = $('directVoiceId').value;
  });

  window.DispatchVoice = {
    reset() {
      voiceState.profiles = [];
      voiceState.loaded = false;
      pendingCloneClips = [];
      pendingAppendVoiceId = '';
      pendingAppendVoiceName = '';
      try { renderPendingCloneClips(); } catch {}
      try { renderClonedProfilesList(); } catch {}
      try { populateAllVoiceSelects(); } catch {}
    },
    loadAll,
    getDirectVoiceOptions,
    getCampVoiceOptions,
    getWebhookVoiceOptions,
    applyWebhookVoiceConfig,
    previewQueueItemAudio,
    updateVoiceSummaryBadges,
    getSelectedVoiceLabel(target = 'camp') {
      const sel = $(target === 'direct' ? 'directVoiceId' : 'campVoiceId') || $('vsVoiceSelect');
      return sel && sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text.replace(/^\[MINHA VOZ\]\s*/, '') : 'Voz Gerada';
    },
  };
})();
