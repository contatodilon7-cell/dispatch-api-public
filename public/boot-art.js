(function () {
  var OFFICIAL = '/assets/dispatch-art-oficial.webp';
  var dead = {
    '/assets/yuba-dispatch.webp': 1,
    '/assets/yuba-dispatch.jpg': 1,
    '/assets/anon-hood.jpg': 1,
    '/assets/mask-br.jpg': 1,
  };
  function pick(bg) {
    bg = String(bg || '').trim().replace(/\/assets\/dispatch-art-(?:[pqr])?(\d{2})\.webp(?:\?[^#]*)?$/, (_, n) => `/assets/dispatch-art-${n === '05' || n === '06' || n === '07' || n === '08' || n === '09' || n === '10' ? 'r' : 'q'}${n}.webp`);
    if (!bg || bg === 'none' || dead[bg]) return '';
    return bg;
  }
  if (!window.__bootArt) {
    var src = OFFICIAL;
    var localTs = 0;
    try {
      var raw = localStorage.getItem('dispatch_panel_theme_v6') || localStorage.getItem('dispatch_panel_theme_v5');
      var cfg = raw ? JSON.parse(raw) : null;
      if (cfg) {
        localTs = Number(cfg.updatedAt || 0);
        var chosen = pick(cfg.bgSrc);
        if (chosen) src = chosen;
      }
    } catch (e) {}
    window.__bootArt = src;
    window.__bootArtTs = localTs;
    fetch('/v1/panel-config', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var c = data && data.config;
        if (!c) return;
        var next = pick(c.bgSrc) || OFFICIAL;
        var srvTs = Number(c.updatedAt || 0);
        if (!window.__bootArtTs || srvTs >= window.__bootArtTs) {
          window.__bootArt = next;
          window.__paintBootArt(next);
        }
      })
      .catch(function () {});
  }
  window.__paintBootArt = function (next) {
    if (!next) return;
    window.__bootArt = next;
    ['globalBgImg', 'stageImg', 'artLivePreview'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el.getAttribute('src') !== next) el.src = next;
    });
  };
  window.__paintBootArt(window.__bootArt);
})();
