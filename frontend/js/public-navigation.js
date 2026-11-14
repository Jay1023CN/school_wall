(function () {
  'use strict';
  var sprite = '/images/home-icons.svg?v=42b9996fd8e0#';
  function icon(name) {
    return '<svg class="home-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="' + sprite + name + '"></use></svg>';
  }
  function notificationHref(notification) {
    var id = Number(notification.related_id);
    if (notification.related_type === 'post' && Number.isSafeInteger(id) && id > 0) {
      return '/post/' + id + (/comment|reply|mention/.test(notification.type || '') ? '#comments' : '');
    }
    if (notification.related_type === 'song') return '/profile?tab=songs';
    if (notification.related_type === 'feedback') return '/profile?feedback=1';
    return '/profile?tab=notifications';
  }
  window.CampusWallNavigation = { notificationHref: notificationHref };

  var themeTransitionRunning = false;
  var activeThemeTransition = null;
  function createThemePreview() {
    var root = document.documentElement;
    var lastProgress = null;
    function colors(element) {
      var styles = getComputedStyle(element);
      var values = {};
      for (var i = 0; i < styles.length; i++) {
        var name = styles[i];
        if (name.indexOf('--') !== 0) continue;
        var value = styles.getPropertyValue(name).trim();
        if (CSS.supports('color', value)) values[name] = value;
      }
      return values;
    }
    function capturePalette() {
      var original = root.getAttribute('data-theme');
      root.classList.add('theme-scrubbing');
      root.removeAttribute('data-theme');
      var light = [colors(root), colors(document.body)];
      root.setAttribute('data-theme', 'dark');
      var dark = [colors(root), colors(document.body)];
      if (original === null) root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', original);
      // Resolve the restored theme before enabling transitions again.
      void getComputedStyle(document.body).backgroundColor;
      root.classList.remove('theme-scrubbing');
      var paletteStyle = document.createElement('style');
      paletteStyle.textContent = ['html.theme-scrubbing', 'html.theme-scrubbing body'].map(function (selector, index) {
        var properties = Object.keys(light[index]).filter(function (name) {
          return dark[index][name] && dark[index][name] !== light[index][name];
        }).map(function (name) {
          var foreground = /^--text-|^--ui-(ink|body|muted|faint)$/.test(name);
          var progress = foreground ? '--theme-ink-progress' : '--theme-progress';
          return name + ':color-mix(in oklab,' + light[index][name] + ' calc((1 - var(' + progress + '))*100%),' + dark[index][name] + ')!important';
        });
        return selector + '{' + properties.join(';') + '}';
      }).join('\n');
      document.head.appendChild(paletteStyle);
    }
    requestAnimationFrame(capturePalette);
    return function (progress, active) {
      if (active) {
        var value = progress.toFixed(4);
        if (value === lastProgress) return;
        lastProgress = value;
        root.style.setProperty('--theme-progress', value);
        root.style.setProperty('--theme-ink-progress', progress >= .5 ? '1' : '0');
        root.classList.add('theme-scrubbing');
      } else if (root.classList.contains('theme-scrubbing')) {
        lastProgress = null;
        root.classList.remove('theme-scrubbing');
        root.style.removeProperty('--theme-progress');
        root.style.removeProperty('--theme-ink-progress');
      }
    };
  }
  function updateThemeButton(button) {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    var label = dark ? '切换为浅色模式' : '切换为深色模式';
    button.setAttribute('aria-label', '校园夜间模式');
    button.setAttribute('aria-pressed', String(dark));
    button.title = label;
  }
  async function toggleTheme(button, requestedTheme) {
    var root = document.documentElement;
    var explicit = requestedTheme === 'dark' || requestedTheme === 'light';
    if (themeTransitionRunning && !explicit) return;
    var next = explicit ? requestedTheme : root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    function applyTheme() {
      if (next === 'dark') root.setAttribute('data-theme', 'dark');
      else root.removeAttribute('data-theme');
      try { localStorage.setItem('theme', next); } catch (_) {}
      updateThemeButton(button);
      if (typeof window.updateThemeColor === 'function') window.updateThemeColor();
    }
    // A drag already supplies its own continuous reveal. Avoid a page snapshot at
    // release; explicit keyboard selections can also interrupt a click's reveal.
    if (explicit) {
      if (activeThemeTransition) {
        activeThemeTransition.skipTransition();
        await activeThemeTransition.updateCallbackDone.catch(function () {});
      }
      applyTheme();
      return;
    }
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!document.startViewTransition || reducedMotion.matches) {
      applyTheme();
      return;
    }
    var rect = button.getBoundingClientRect();
    var x = rect.left + rect.width / 2;
    var y = rect.top + rect.height / 2;
    var radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))) + 2;
    themeTransitionRunning = true;
    root.classList.add('theme-revealing');
    var transition;
    var reveal;
    function finishReveal() {
      if (transition) transition.skipTransition();
      if (reveal) reveal.cancel();
    }
    function onVisibilityChange() { if (document.hidden) finishReveal(); }
    function onMotionChange(event) { if (event.matches) finishReveal(); }
    window.addEventListener('resize', finishReveal);
    window.addEventListener('pagehide', finishReveal);
    document.addEventListener('visibilitychange', onVisibilityChange);
    reducedMotion.addEventListener('change', onMotionChange);
    try {
      transition = document.startViewTransition(applyTheme);
      activeThemeTransition = transition;
      await transition.ready;
      reveal = root.animate({
        clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + radius + 'px at ' + x + 'px ' + y + 'px)']
      }, {
        duration: 640,
        easing: 'cubic-bezier(.4,0,.2,1)',
        pseudoElement: '::view-transition-new(root)'
      });
      await reveal.finished;
      await transition.finished;
    } catch (_) {
      // 页面进入后台、浏览器跳过快照时，主题仍应完成切换。
      if (transition) {
        transition.skipTransition();
        await transition.updateCallbackDone.catch(applyTheme);
      } else applyTheme();
    } finally {
      window.removeEventListener('resize', finishReveal);
      window.removeEventListener('pagehide', finishReveal);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotion.removeEventListener('change', onMotionChange);
      root.classList.remove('theme-revealing');
      themeTransitionRunning = false;
      if (activeThemeTransition === transition) activeThemeTransition = null;
    }
  }
  window.CampusWallNavigation.toggleTheme = toggleTheme;

  function refreshIcons() {
    var logo = document.querySelector('.navbar .nav-logo');
    if (logo && !logo.querySelector('svg')) {
      var name = logo.textContent.replace(/^\s*🏠\s*/, '').trim();
      logo.innerHTML = icon('wall') + '<span></span>';
      logo.querySelector('span').textContent = name;
    }
    document.querySelectorAll('.navbar .nav-link').forEach(function (link) {
      if (link.querySelector('svg')) return;
      var kind = link.dataset.page || (link.id === 'navAdminLink' ? 'admin' : '');
      var names = { home: 'wall', radio: 'music', profile: 'person', admin: 'settings' };
      if (!names[kind]) return;
      var label = link.textContent.replace(/^\s*\S+\s*/, '').trim();
      if (!label) label = { home: '首页', radio: '点歌', profile: '我的', admin: '管理后台' }[kind];
      link.innerHTML = icon(names[kind]) + '<span></span>';
      link.querySelector('span').textContent = label;
    });
    var theme = document.getElementById('themeSwitch');
    if (theme && !theme.classList.contains('glass-theme-switch') && !theme.querySelector('svg')) {
      theme.innerHTML = '<svg class="home-icon theme-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 15a8 8 0 0 1-11-11A8.5 8.5 0 1 0 20 15Z"></path></svg>' + icon('sun').replace('class="home-icon"', 'class="home-icon theme-sun"');
    }
  }

  function init() {
    refreshIcons();
    var theme = document.getElementById('themeSwitch');
    if (theme) {
      theme.type = 'button';
      updateThemeButton(theme);
      theme.addEventListener('click', function () { toggleTheme(theme); });
      if (window.CampusWallGlassTheme) window.CampusWallGlassTheme(theme, function (value) { return toggleTheme(theme, value === 0 ? 'dark' : 'light'); }, createThemePreview());
    }
    var navbar = document.querySelector('.navbar');
    if (navbar) new MutationObserver(refreshIcons).observe(navbar, { childList: true, subtree: true });
    var trigger = document.getElementById('navNotification');
    if (!trigger) return;
    if (document.body.classList.contains('profile-page')) {
      trigger.addEventListener('click', function () {
        var tab = document.querySelector('.profile-tabs [data-tab="notifications"]');
        if (tab) { tab.click(); tab.scrollIntoView({ block: 'start', behavior: getMotionSafeScrollBehavior() }); }
      });
      return;
    }
    var badge = document.getElementById('notificationBadge');
    var drawer;
    function setBadge(count) {
      if (!badge) return;
      badge.hidden = !count;
      badge.style.display = count > 0 ? 'inline-flex' : 'none';
      badge.textContent = count > 99 ? '99+' : String(count || 0);
    }
    window.updateNotificationBadge = setBadge;
    async function refreshCount() {
      if (!getToken()) return;
      try {
        var result = await authFetch('/api/notifications/unread-count');
        if (result.code === 200) setBadge(Number(result.data.count) || 0);
      } catch (_) { /* 下次打开通知时重新核对未读数。 */ }
    }
    function close() { if (drawer && drawer.open) drawer.close(); }
    function build() {
      if (drawer) return;
      drawer = document.createElement('dialog');
      drawer.id = 'notificationSidebar';
      drawer.className = 'wall-notification-drawer';
      drawer.setAttribute('aria-labelledby', 'notificationDrawerTitle');
      drawer.innerHTML = '<header><h2 id="notificationDrawerTitle">通知</h2><button type="button" class="drawer-close" aria-label="关闭通知">×</button></header>' +
        '<div class="drawer-toolbar"><button type="button" id="drawerReadAll">全部已读</button><a href="/profile?tab=notifications">查看全部</a></div><div id="notificationList" class="drawer-list" aria-live="polite"></div>';
      document.body.appendChild(drawer);
      drawer.querySelector('.drawer-close').addEventListener('click', close);
      drawer.addEventListener('click', function (event) {
        var rect = drawer.getBoundingClientRect();
        if (event.target === drawer && (event.clientX < rect.left || event.clientX > rect.right)) close();
      });
      drawer.addEventListener('close', function () {
        document.documentElement.classList.remove('notification-sidebar-open');
        trigger.focus({ preventScroll: true });
      });
      drawer.querySelector('#drawerReadAll').addEventListener('click', async function (event) {
        var button = event.currentTarget;
        button.disabled = true;
        try {
          var result = await authFetch('/api/notifications/read-all', { method: 'PUT' });
          if (result.code !== 200) throw new Error();
          setBadge(0);
          await load();
        } catch (_) { showToast('暂时无法标记已读，请重试', 'error'); }
        finally { button.disabled = false; }
      });
    }
    async function load() {
      var list = drawer.querySelector('#notificationList');
      list.textContent = '正在加载通知…';
      try {
        var result = await authFetch('/api/notifications');
        if (result.code !== 200 || !result.data || !Array.isArray(result.data.notifications)) throw new Error();
        setBadge(Number(result.data.unread) || 0);
        list.replaceChildren();
        if (!result.data.notifications.length) { list.textContent = '暂无通知'; return; }
        result.data.notifications.forEach(function (notification) {
          var link = document.createElement('a');
          link.className = 'drawer-notification' + (Number(notification.is_read) === 0 ? ' unread' : '');
          link.href = notificationHref(notification);
          var title = document.createElement('strong');
          title.textContent = notification.title || '通知';
          var content = document.createElement('span');
          content.textContent = notification.content || '';
          var time = document.createElement('small');
          time.textContent = notification.time_ago || formatTime(notification.created_at);
          link.append(title, content, time);
          link.addEventListener('click', function () {
            if (Number(notification.is_read) === 0) {
              fetch('/api/notifications/' + encodeURIComponent(notification.id) + '/read', {
                method: 'PUT', keepalive: true, headers: { Authorization: 'Bearer ' + getToken() }
              }).catch(function () {});
              link.classList.remove('unread');
            }
          });
          list.appendChild(link);
        });
      } catch (_) {
        list.textContent = '通知暂时无法加载。';
        var retry = document.createElement('button');
        retry.type = 'button'; retry.textContent = '重新加载';
        retry.addEventListener('click', load); list.appendChild(retry);
      }
    }
    trigger.addEventListener('click', function () {
      if (!getToken()) {
        window.location.href = '/login?redirect=' + encodeURIComponent(location.pathname + location.search);
        return;
      }
      build(); drawer.showModal();
      document.documentElement.classList.add('notification-sidebar-open');
      load();
    });
    window.openNotificationSidebar = function () { trigger.click(); };
    window.closeNotificationSidebar = close;
    refreshCount();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
