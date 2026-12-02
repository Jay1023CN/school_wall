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
    if (notification.related_type === 'user' && Number.isSafeInteger(id) && id > 0) return '/profile?user_id=' + id;
    if (notification.related_type === 'song') return '/profile?tab=songs';
    if (notification.related_type === 'feedback') return '/feedback#myFeedback';
    return '';
  }

  function setNotificationCount(scope, count) {
    var badge = document.getElementById('notificationBadge');
    if (badge) {
      badge.hidden = !count;
      badge.style.display = count ? 'inline-flex' : 'none';
      badge.textContent = count > 99 ? '99+' : String(count);
    }
    var toolbar = scope.querySelector('.notification-toolbar');
    if (!toolbar) return;
    toolbar.querySelector('.btn-mark-all').hidden = !count;
    var status = toolbar.querySelector('.notification-status');
    status.textContent = count ? count + ' 条未读' : '通知已全部读完';
  }

  function notificationToolbar(scope, action, toastRoot) {
    var toolbar = document.createElement('div');
    toolbar.className = 'notification-toolbar';
    toolbar.innerHTML = '<span class="notification-status" tabindex="-1"></span>' +
      '<button type="button" class="notification-action btn-mark-all" hidden>全部标为已读</button>';
    toolbar.appendChild(action);
    var button = toolbar.querySelector('.btn-mark-all');
    var resultToast;
    button.addEventListener('click', async function () {
      resultToast?.remove();
      button.disabled = true;
      button.textContent = '正在标记…';
      try {
        var result = await authFetch('/api/notifications/read-all', { method: 'PUT' });
        if (result.code !== 200) throw new Error(result.message || '标记失败，请重试');
        scope.querySelectorAll('.notification-item.unread').forEach(setNotificationRead);
        setNotificationCount(scope, 0);
        resultToast = showToast(result.data.updated ? '已将 ' + result.data.updated + ' 条通知标为已读' : '通知已全部读完', 'success', toastRoot);
        toolbar.querySelector('.notification-status').focus({ preventScroll: true });
      } catch (error) {
        resultToast = showToast(error.message || '标记失败，请重试', 'error', toastRoot);
      } finally {
        button.disabled = false;
        button.textContent = '全部标为已读';
      }
    });
    return toolbar;
  }

  function setNotificationRead(item) {
    item.classList.remove('unread');
    item.querySelector('.notification-content').removeAttribute('aria-description');
    var button = item.querySelector('.btn-read');
    if (button) button.remove();
  }

  function appendNotifications(list, notifications, options) {
    notifications.forEach(function (notification) {
      var item = document.createElement('div');
      item.className = 'notification-item' + (Number(notification.is_read) === 0 ? ' unread' : '');
      var href = notificationHref(notification);
      var content = document.createElement(href ? 'a' : 'div');
      content.className = 'notification-content';
      if (item.classList.contains('unread')) content.setAttribute('aria-description', '未读');
      content.innerHTML = '<strong class="notification-title"></strong><span class="notification-text"></span><small class="notification-time"></small>';
      content.children[0].textContent = notification.title || '通知';
      content.children[1].textContent = notification.content || '';
      content.children[2].textContent = notification.time_ago || formatTime(notification.created_at);
      item.appendChild(content);

      var readUrl = '/api/notifications/' + encodeURIComponent(notification.id) + '/read';
      if (href) {
        content.href = href;
        content.addEventListener('click', function (event) {
          if (item.classList.contains('unread')) {
            fetch(readUrl, {
              method: 'PUT', keepalive: true, headers: { Authorization: 'Bearer ' + getToken() }
            }).catch(function () {});
          }
          if (notification.related_type === 'song' && options.openSongs && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
            event.preventDefault();
            options.openSongs();
          }
        });
      }

      if (item.classList.contains('unread') && (options.openSongs || !href)) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'notification-action btn-read';
        button.textContent = '标为已读';
        button.addEventListener('click', async function () {
          button.disabled = true;
          try {
            var result = await authFetch(readUrl, { method: 'PUT' });
            if (result.code !== 200) throw new Error(result.message || '标记失败，请重试');
            setNotificationRead(item);
            await options.refreshCount();
          } catch (error) {
            showToast(error.message || '标记失败，请重试', 'error', options.toastRoot);
            button.disabled = false;
          }
        });
        item.appendChild(button);
      }
      list.appendChild(item);
    });
  }

  window.CampusWallNavigation = {
    notificationToolbar: notificationToolbar, appendNotifications: appendNotifications, setNotificationCount: setNotificationCount
  };

  function initThemeModes() {
    var control = document.getElementById('themeSwitch');
    if (!control) return;
    var theme = window.CampusWallTheme;
    var moon = '<svg class="home-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 13.1A9 9 0 0 1 10.9 3a9 9 0 1 0 10.1 10.1Z"></path></svg>';
    control.innerHTML = '<button type="button" class="theme-mode-button" value="light" aria-label="浅色">' + icon('sun') + '</button>' +
      '<button type="button" class="theme-mode-button" value="dark" aria-label="深色">' + moon + '</button>';
    var buttons = control.querySelectorAll('button');
    function update() {
      var preference = theme.get();
      var current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      control.dataset.current = current;
      control.toggleAttribute('data-manual', preference !== 'system');
      buttons.forEach(function (button) {
        var fixed = preference === button.value;
        var label = button.getAttribute('aria-label');
        button.setAttribute('aria-pressed', String(fixed));
        button.title = fixed ? label + '，再按一次跟随系统' : '切换为' + label;
        button.setAttribute('aria-description', fixed ? '再按一次跟随系统' : (preference === 'system' && current === button.value ? '当前跟随系统' : ''));
      });
      if (typeof window.updateThemeColor === 'function') window.updateThemeColor();
    }
    buttons.forEach(function (button) {
      button.addEventListener('click', function (event) {
        control.toggleAttribute('data-motion', event.detail > 0);
        theme.set(theme.get() === button.value ? 'system' : button.value);
      });
    });
    window.addEventListener('campuswall:theme', update);
    update();
  }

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
  }

  function init() {
    refreshIcons();
    initThemeModes();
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
    var drawer, list;
    var loading = false;
    async function refreshCount() {
      if (!getToken()) return;
      var scope = drawer || document;
      var result = await authFetch('/api/notifications/unread-count');
      if (result.code === 200 && scope === (drawer || document)) setNotificationCount(scope, Number(result.data.count));
    }
    function close() { if (drawer && drawer.open) drawer.close(); }
    function build() {
      if (drawer) return;
      drawer = document.createElement('dialog');
      drawer.id = 'notificationSidebar';
      drawer.className = 'wall-notification-drawer';
      drawer.setAttribute('aria-labelledby', 'notificationDrawerTitle');
      drawer.innerHTML = '<header><h2 id="notificationDrawerTitle">通知</h2><button type="button" class="drawer-close" aria-label="关闭通知" autofocus>×</button></header>' +
        '<div id="notificationList" class="notification-list" aria-live="polite"></div>';
      list = drawer.querySelector('#notificationList');
      var all = document.createElement('a');
      all.className = 'notification-action';
      all.href = '/profile?tab=notifications';
      all.textContent = '查看全部';
      drawer.insertBefore(notificationToolbar(drawer, all, drawer), list);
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
    }

    async function load() {
      if (loading || drawer.querySelector('.btn-mark-all').disabled) return;
      loading = true;
      drawer.querySelector('.btn-mark-all').hidden = true;
      drawer.querySelector('.notification-status').textContent = '';
      list.textContent = '正在加载通知…';
      try {
        var result = await authFetch('/api/notifications');
        if (result.code !== 200 || !Array.isArray(result.data?.notifications)) throw new Error();
        list.replaceChildren();
        if (result.data.notifications.length) {
          setNotificationCount(drawer, Number(result.data.unread));
          appendNotifications(list, result.data.notifications, { refreshCount: refreshCount, toastRoot: drawer });
        } else {
          setNotificationCount(drawer, 0);
          drawer.querySelector('.notification-status').textContent = '';
          list.textContent = '暂无通知';
        }
      } catch (error) {
        list.textContent = '通知暂时无法加载。';
        var retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'notification-action';
        retry.textContent = '重新加载';
        retry.addEventListener('click', load);
        list.appendChild(retry);
      } finally {
        loading = false;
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
