(function () {
  var OFFICIAL = '/assets/dispatch-art-oficial.webp';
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
  if (!window.__bootArt) {
    var src = OFFICIAL;
    var localTs = 0;
    var isStealthBoot = false;
    try {
      var raw = localStorage.getItem('dispatch_panel_theme_v6') || localStorage.getItem('dispatch_panel_theme_v5');
      var cfg = raw ? JSON.parse(raw) : null;
      if (cfg) {
        localTs = Number(cfg.updatedAt || 0);
        isStealthBoot = Boolean(cfg.stealthMode);
        if (isStealthBoot && document.body) {
          document.body.classList.add('theme-stealth');
        }
        var chosen = pick(cfg.bgSrc);
        if (chosen) src = chosen;
      }
    } catch (e) {}
    window.__bootArt = src;
    window.__bootArtTs = localTs;
    window.__bootStealth = isStealthBoot;
    if (!isStealthBoot) {
      fetch('/v1/panel-config', { credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          var c = data && data.config;
          if (!c || window.__bootStealth) return;
          var next = pick(c.bgSrc) || OFFICIAL;
          var srvTs = Number(c.updatedAt || 0);
          if (!window.__bootArtTs || srvTs >= window.__bootArtTs) {
            window.__bootArt = next;
            window.__paintBootArt(next);
          }
        })
        .catch(function () {});
    }
  }
  function artBust(u) {
    if (!u || typeof u !== 'string') return u;
    return u.indexOf('/assets/dispatch-art-') === 0 && u.indexOf('?') === -1 ? u + '?v=2' : u;
  }
  window.__paintBootArt = function (next) {
    if (!next || window.__bootStealth) return;
    window.__bootArt = next;
    var disp = artBust(next);
    ['globalBgImg', 'stageImg', 'artLivePreview'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el.getAttribute('src') !== disp) el.src = disp;
    });
  };
  if (!window.__bootStealth) window.__paintBootArt(window.__bootArt);
})();
