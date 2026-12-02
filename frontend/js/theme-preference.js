(function () {
  'use strict';
  var systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  var root = document.documentElement;
  var preference = 'system';

  function apply(value) {
    preference = value === 'light' || value === 'dark' ? value : 'system';
    var dark = preference === 'dark' || (preference === 'system' && systemTheme.matches);
    if (dark) root.setAttribute('data-theme', 'dark');
    else root.removeAttribute('data-theme');
    root.style.colorScheme = dark ? 'dark' : 'light';
    window.dispatchEvent(new Event('campuswall:theme'));
  }

  try { preference = localStorage.getItem('theme'); } catch (_) {}
  apply(preference);
  systemTheme.addEventListener('change', function () {
    if (preference === 'system') apply(preference);
  });
  window.addEventListener('storage', function (event) {
    if (event.key === 'theme' || event.key === null) apply(event.newValue);
  });
  window.CampusWallTheme = {
    get: function () { return preference; },
    set: function (value) {
      try { localStorage.setItem('theme', value); } catch (_) {}
      apply(value);
    }
  };
})();
