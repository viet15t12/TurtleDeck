// public/theme-init.js — Áp dụng theme ngay khi nạp trang (tránh nháy màu, tuân thủ CSP script-src 'self').
// Danh sách id phải khớp src/styles/themes/index.ts (có test kiểm tra).
(function () {
  var DARK = ['dark', 'obsidian-hc', 'amber-terminal', 'signal-yellow', 'nord-mist', 'forest-night', 'ocean-dusk', 'mocha', 'slate-dim'];
  var LIGHT = ['light', 'paper-hc', 'sepia-paper', 'sakura-dawn', 'lavender-haze', 'mint-paper', 'eink-gray'];

  function read(key, fallback) {
    try {
      return localStorage.getItem(key) || fallback;
    } catch (_) {
      return fallback;
    }
  }
  function isKnown(id) {
    return DARK.indexOf(id) >= 0 || LIGHT.indexOf(id) >= 0;
  }
  function prefersDark() {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function resolve(mode) {
    if (mode === 'system') {
      var pick = prefersDark() ? read('studyapp_theme_dark', 'dark') : read('studyapp_theme_light', 'light');
      return isKnown(pick) ? pick : prefersDark() ? 'dark' : 'light';
    }
    return isKnown(mode) ? mode : 'dark';
  }
  function apply() {
    var id = resolve(read('studyapp_theme', 'dark'));
    var root = document.documentElement;
    root.setAttribute('data-theme', id);
    root.classList.toggle('dark', DARK.indexOf(id) >= 0);
  }

  try {
    apply();
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
        if (read('studyapp_theme', 'dark') === 'system') apply();
      });
    }
  } catch (_) {}
})();
