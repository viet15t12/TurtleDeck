// public/theme-init.js — Áp dụng theme ngay khi nạp trang (tránh nháy màu, tuân thủ CSP script-src 'self').
(function () {
  try {
    var stored = localStorage.getItem('studyapp_theme') || 'dark';
    function applyTheme(mode) {
      var isDark =
        mode === 'dark' ||
        (mode === 'system' &&
          window.matchMedia &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      var resolved = isDark ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', resolved);
      document.documentElement.classList.toggle('dark', isDark);
    }
    applyTheme(stored);
    if (window.matchMedia) {
      window
        .matchMedia('(prefers-color-scheme: dark)')
        .addEventListener('change', function () {
          var cur = localStorage.getItem('studyapp_theme') || 'dark';
          if (cur === 'system') applyTheme('system');
        });
    }
  } catch (_) {}
})();

