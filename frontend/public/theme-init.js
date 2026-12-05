/* Applies the saved light/dark theme before first paint to avoid a flash.
   Kept as an external file so the page can use a strict Content-Security-Policy
   (no inline scripts) in production. */
(function () {
  try {
    var saved = localStorage.getItem('tracker-theme');
    var isDark = saved ? saved === 'dark' : window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (isDark) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  } catch (e) {}
})();
