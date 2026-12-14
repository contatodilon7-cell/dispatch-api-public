(function () {
  var OFFICIAL = '/assets/dispatch-art-oficial.webp';
  var STEALTH_FAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40' fill='none'%3E%3Crect width='40' height='40' rx='10' fill='%232563EB'/%3E%3Crect x='10' y='11' width='8' height='8' rx='2' fill='%23FFFFFF'/%3E%3Crect x='22' y='11' width='8' height='8' rx='2' fill='%23FFFFFF' fill-opacity='.78'/%3E%3Crect x='10' y='22' width='8' height='7' rx='2' fill='%23FFFFFF' fill-opacity='.78'/%3E%3Crect x='22' y='22' width='8' height='7' rx='2' fill='%23FFFFFF'/%3E%3C/svg%3E";
  var dead = {
    '/assets/yuba-dispatch.webp': 1,
    '/assets/yuba-dispatch.jpg': 1,
    '/assets/anon-hood.jpg': 1,
    '/assets/mask-br.jpg': 1,
  };
  var LEGACY_MAP = {
    '01': '05', '02': '06', '03': '07', '04': '08',
    '05': '09', '06': '10', '07': '01', '08': '02',
    '09': '03', '10': '04', '11': '11', '12': '12',
    '13': '13', '14': '14', '15': '15', '16': '16',
    '17': '17', '18': '18',
  };
  function pick(bg) {
    bg = String(bg || '').trim().replace(/\/assets\/dispatch-art-([pqrs])?(\d{2})\.webp(?:\?[^#]*)?$/, function (_, pfx, n) {
      var num = pfx === 's' ? n : (LEGACY_MAP[n] || n);
      return '/assets/dispatch-art-s' + num + '.webp';
    });
    if (!bg || bg === 'none' || dead[bg]) return '';
    return bg;
  }
  function applyBootStealth(on) {
    var root = document.documentElement;
    if (on) {
      root.setAttribute('data-stealth', '1');
      document.title = 'Workspace · Atendimento';
      var fav = document.getElementById('dynFavicon');
      if (fav) {
        fav.type = 'image/svg+xml';
        fav.href = STEALTH_FAVICON;
      }
      ['globalBgImg', 'stageImg', 'artLivePreview'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) {
          el.setAttribute('data-empty', '1');
          el.removeAttribute('src');
        }
      });
    } else {
      root.removeAttribute('data-stealth');
    }
  }
  if (!window.__bootArtInit) {
    window.__bootArtInit = true;
    var src = OFFICIAL;
    var localTs = 0;
    var isStealth = false;
    try {
      var directStealth = localStorage.getItem('dispatch_stealth_v1');
      var raw = localStorage.getItem('dispatch_panel_theme_v6') || localStorage.getItem('dispatch_panel_theme_v5');
      var cfg = raw ? JSON.parse(raw) : null;
      if (cfg) {
        localTs = Number(cfg.updatedAt || 0);
        var chosen = pick(cfg.bgSrc);
        if (chosen) src = chosen;
        if (cfg.stealthMode === true) isStealth = true;
      }
      if (directStealth === '1') isStealth = true;
      else if (directStealth === '0') isStealth = false;
    } catch (e) {}
    window.__bootStealth = isStealth;
    window.__bootArt = src;
    window.__bootArtTs = localTs;
    applyBootStealth(isStealth);
    fetch('/v1/panel-config', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var c = data && data.config;
        if (!c) return;
        var next = pick(c.bgSrc) || OFFICIAL;
        var srvTs = Number(c.updatedAt || 0);
        if (!window.__bootArtTs || srvTs >= window.__bootArtTs) {
          window.__bootArt = next;
          window.__bootStealth = c.stealthMode === true;
          applyBootStealth(window.__bootStealth);
          if (!window.__bootStealth) window.__paintBootArt(next);
        }
      })
      .catch(function () {});
  }
  window.__paintBootArt = function (next) {
    if (window.__bootStealth || document.documentElement.getAttribute('data-stealth') === '1') {
      applyBootStealth(true);
      return;
    }
    if (!next) return;
    window.__bootArt = next;
    ['globalBgImg', 'stageImg', 'artLivePreview'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el.getAttribute('src') !== next) {
        el.setAttribute('data-empty', '0');
        el.src = next;
      }
    });
  };
  if (window.__bootStealth) applyBootStealth(true);
  else window.__paintBootArt(window.__bootArt);
})();
