
var API_BASE = '/api';

(function initPageTransitions() {
  function start() {
    var body = document.body;
    if (!body || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    body.classList.add('page-transition-enabled');
    window.addEventListener('pageshow', function() { body.classList.remove('page-leaving'); });

    document.addEventListener('click', function(event) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var link = event.target.closest && event.target.closest('a[href]');
      if (!link || link.target === '_blank' || link.hasAttribute('download') || link.hasAttribute('data-no-transition')) return;
      var url;
      try { url = new URL(link.href, window.location.href); } catch (e) { return; }
      var sameDocument = url.origin === window.location.origin && url.pathname === window.location.pathname && url.search === window.location.search;
      if (url.origin !== window.location.origin || sameDocument) return;
      event.preventDefault();
      body.classList.add('page-leaving');
      body.setAttribute('aria-busy', 'true');
      window.setTimeout(function() { window.location.assign(url.href); }, 150);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}());

function getMotionSafeScrollBehavior() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

(function() {
  var saved = localStorage.getItem('theme');
  if (saved === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
})();

function updateThemeColor() {
  var meta = document.getElementById('themeColorMeta');
  if (!meta) return;
  var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  var is520 = document.body.classList.contains('mode-festival-520');
  var isTeacherFestival = document.body.classList.contains('mode-teacher') || document.body.classList.contains('mode-back-to-school');
  if (is520) {
    meta.setAttribute('content', isDark ? '#2D2438' : '#FF7A9A');
  } else if (isTeacherFestival) {
    meta.setAttribute('content', isDark ? '#1d2928' : '#f7f1e6');
  } else {
    meta.setAttribute('content', isDark ? '#0F1218' : '#FAFBFE');
  }
}

function escapeHtml(text) {
  if (text == null) return '';
  var d = document.createElement('div');
  d.textContent = String(text);
  return d.innerHTML;
}

function getToken() {
  return localStorage.getItem('token') || sessionStorage.getItem('token');
}

function getCurrentUser() {
  try {
    var user = localStorage.getItem('user') || sessionStorage.getItem('user');
    return JSON.parse(user || 'null');
  } catch (e) {
    return null;
  }
}

function saveAuth(token, user, remember) {
  var storage = remember ? localStorage : sessionStorage;
  storage.setItem('token', token);
  storage.setItem('user', JSON.stringify(user));
  updateNavbar();
}

function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  sessionStorage.removeItem('token');
  sessionStorage.removeItem('user');
}

function isLoggedIn() {
  return !!getToken();
}

function requireLogin() {
  if (!isLoggedIn()) {
    return false;
  }
  return true;
}

function hasHeader(headers, name) {
  if (!headers) return false;
  var target = name.toLowerCase();
  return Object.keys(headers).some(function(key) { return key.toLowerCase() === target; });
}

var pendingWriteRequests = {};

async function prepareWriteRequest(url, options) {
  try {
  var method = String(options.method || 'GET').toUpperCase();
  var path;
  try { path = new URL(url, window.location.origin).pathname; } catch (_) { return null; }
  var supported = method === 'POST' && (/^\/api\/(songs|feedback|posts)\/?$/.test(path) || /^\/api\/posts\/\d+\/comments$/.test(path));
  if (!supported || typeof options.body !== 'string' || hasHeader(options.headers, 'Idempotency-Key')) return null;
  if (!window.crypto || !window.crypto.subtle || typeof TextEncoder === 'undefined') return null;
  var input = method + ':' + path + ':' + (getToken() || '') + ':' + options.body;
  var digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  var fingerprint = Array.from(new Uint8Array(digest)).map(function(byte) { return byte.toString(16).padStart(2, '0'); }).join('');
  try {
    var stored = JSON.parse(sessionStorage.getItem('pending-write-requests') || '{}');
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) pendingWriteRequests = stored;
  } catch (_) {}
  var now = Date.now();
  Object.keys(pendingWriteRequests).forEach(function(key) {
    if (!pendingWriteRequests[key] || !/^[a-f0-9]{32}$/.test(pendingWriteRequests[key].key || '') || !Number.isFinite(pendingWriteRequests[key].expiresAt) || pendingWriteRequests[key].expiresAt <= now) delete pendingWriteRequests[key];
  });
  if (!pendingWriteRequests[fingerprint]) {
    var random = new Uint8Array(16);
    window.crypto.getRandomValues(random);
    pendingWriteRequests[fingerprint] = { key: Array.from(random).map(function(byte) { return byte.toString(16).padStart(2, '0'); }).join(''), expiresAt: now + 24 * 60 * 60 * 1000 };
  }
  while (Object.keys(pendingWriteRequests).length > 100) delete pendingWriteRequests[Object.keys(pendingWriteRequests)[0]];
  options.headers = options.headers || {};
  options.headers['Idempotency-Key'] = pendingWriteRequests[fingerprint].key;
  try { sessionStorage.setItem('pending-write-requests', JSON.stringify(pendingWriteRequests)); } catch (_) {}
  return fingerprint;
  } catch (_) {
    return null;
  }
}

function finishWriteRequest(fingerprint, data) {
  if (!fingerprint || !data || Number(data.code) >= 500 || Number(data.code) === 429) return;
  delete pendingWriteRequests[fingerprint];
  try { sessionStorage.setItem('pending-write-requests', JSON.stringify(pendingWriteRequests)); } catch (_) {}
}

async function requestJson(url, options, withAuth) {
  options = options || {};
  options.headers = options.headers || {};
  if (withAuth) {
    var token = getToken();
    if (token) options.headers['Authorization'] = 'Bearer ' + token;
  }
  if (!hasHeader(options.headers, 'Content-Type') && !(options.body instanceof FormData)) {
    options.headers['Content-Type'] = 'application/json';
  }
  if (!hasHeader(options.headers, 'Accept')) {
    options.headers.Accept = 'application/json';
  }
  var writeFingerprint = await prepareWriteRequest(url, options);
  var requestOptions = Object.assign({}, options);
  var timeoutMs = Number.parseInt(options.timeoutMs, 10);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) timeoutMs = 15000;
  delete requestOptions.timeoutMs;
  var controller = typeof AbortController === 'function' && !requestOptions.signal ? new AbortController() : null;
  var timeoutId = controller ? window.setTimeout(function() { controller.abort(); }, timeoutMs) : null;
  if (controller) requestOptions.signal = controller.signal;
  try {
    var res = await fetch(url, requestOptions);
    if (res.status === 401) {
      logout();
      window.location.href = '/login?redirect=' + encodeURIComponent(location.pathname + location.search + location.hash);
      return { code: 401, message: '请先登录' };
    }

    var contentType = res.headers.get('content-type') || '';
    var data;
    if (contentType.includes('application/json')) {
      data = await res.json();
    } else {
      var text = await res.text();
      data = { code: res.status, message: text || ('请求失败（HTTP ' + res.status + '）') };
    }
    if (!res.ok && (data.code == null || data.code === 200)) data.code = res.status;
    finishWriteRequest(writeFingerprint, data);
    return data;
  } catch (e) {
    return { code: 500, message: e && e.name === 'AbortError' ? '请求超时，请稍后重试' : '网络错误，请稍后重试' };
  } finally {
    if (timeoutId) window.clearTimeout(timeoutId);
  }
}

function authFetch(url, options) {
  return requestJson(url, options, true);
}

function apiFetch(url, options) {
  return requestJson(url, options, false);
}

var toastCount = 0;
function showToast(message, type) {
  type = type || 'success';
  toastCount++;
  var toast = document.createElement('div');
  toast.className = 'toast toast-' + type;
  toast.textContent = message;
  toast.style.top = (20 + (toastCount - 1) * 52) + 'px';
  document.body.appendChild(toast);
  setTimeout(function() { toast.classList.add('show'); }, 10);
  setTimeout(function() {
    toast.classList.remove('show');
    toastCount = Math.max(0, toastCount - 1);
    setTimeout(function() { toast.remove(); }, 300);
  }, 3000);
}

function formatTime(dateStr) {
  if (!dateStr) return '';
  var now = new Date();
  var date = new Date(dateStr);
  var diff = Math.floor((now - date) / 1000);
  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
  if (diff < 604800) return Math.floor(diff / 86400) + '天前';
  return date.toLocaleDateString('zh-CN');
}

function convertContentWithLinks(content, currentHost) {
  if (!content) return '';
  if (window.CampusLinks) return CampusLinks.render(content, { markdown: true, host: currentHost || window.location.hostname });
  return escapeHtml(content).replace(/\n/g, '<br>');
}

(function () {
  var overlay = null, returnFocus = null;

  function closeLinkGuard() {
    if (!overlay) return;
    document.removeEventListener('keydown', overlay._onKey, true);
    overlay.remove();
    overlay = null;
    if (returnFocus && returnFocus.focus) returnFocus.focus();
    returnFocus = null;
  }

  window.showExternalLinkWarning = function (url) {
    var target;
    try { target = new URL(url, window.location.href); } catch (error) { return; }
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return;
    closeLinkGuard();
    returnFocus = document.activeElement;
    overlay = document.createElement('div');
    overlay.className = 'link-guard-overlay';
    overlay.innerHTML =
      '<div class="link-guard" role="dialog" aria-modal="true" aria-labelledby="linkGuardTitle">' +
        '<div class="link-guard-icon" aria-hidden="true"></div>' +
        '<h2 class="link-guard-title" id="linkGuardTitle">即将离开校园墙</h2>' +
        '<div class="link-guard-host"></div>' +
        '<div class="link-guard-url"></div>' +
        '<p class="link-guard-tip">这是外部网站，请确认来源可信，不要在其中输入密码或支付信息。</p>' +
        '<div class="link-guard-actions">' +
          '<button type="button" class="link-guard-btn" data-guard="cancel">取消</button>' +
          '<button type="button" class="link-guard-btn" data-guard="copy">复制链接</button>' +
          '<button type="button" class="link-guard-btn link-guard-primary" data-guard="go">继续访问</button>' +
        '</div>' +
      '</div>';
    overlay.querySelector('.link-guard-host').textContent = target.hostname;
    overlay.querySelector('.link-guard-url').textContent = target.href;
    overlay._onKey = function (event) {
      if (event.key === 'Escape') { event.preventDefault(); closeLinkGuard(); return; }
      if (event.key !== 'Tab') return;
      var buttons = overlay.querySelectorAll('button');
      var first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    overlay.addEventListener('click', function (event) {
      if (event.target === overlay) { closeLinkGuard(); return; }
      var button = event.target.closest ? event.target.closest('[data-guard]') : null;
      if (!button) return;
      var action = button.getAttribute('data-guard');
      if (action === 'go') { window.open(target.href, '_blank', 'noopener,noreferrer'); closeLinkGuard(); }
      else if (action === 'cancel') closeLinkGuard();
      else if (action === 'copy') {
        var done = function () { showToast('链接已复制'); closeLinkGuard(); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(target.href).then(done, function () { showToast('复制失败，请手动复制', 'error'); });
        else showToast('复制失败，请手动复制', 'error');
      }
    });
    document.addEventListener('keydown', overlay._onKey, true);
    document.body.appendChild(overlay);
    overlay.querySelector('[data-guard="cancel"]').focus();
  };

  // 捕获阶段先于卡片自身的点击处理：点链接只打开链接，不会连带跳进帖子详情。
  document.addEventListener('click', function (event) {
    var link = event.target && event.target.closest ? event.target.closest('a.post-link') : null;
    if (!link) return;
    event.stopPropagation();
    if (link.getAttribute('data-link-kind') === 'external') {
      event.preventDefault();
      window.showExternalLinkWarning(link.href);
    }
  }, true);
})();

var LIKE_CACHE_PREFIX = 'like_status_';
var LIKE_CACHE_EXPIRY = 7 * 24 * 60 * 60 * 1000;

function cacheLikeStatus(postId, liked) {
  try {
    var key = LIKE_CACHE_PREFIX + postId;
    var data = { liked: liked, timestamp: Date.now() };
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {}
}

function getCachedLikeStatus(postId) {
  try {
    var key = LIKE_CACHE_PREFIX + postId;
    var data = localStorage.getItem(key);
    if (!data) return null;
    var parsed = JSON.parse(data);
    if (Date.now() - parsed.timestamp > LIKE_CACHE_EXPIRY) {
      localStorage.removeItem(key);
      return null;
    }
    return parsed.liked;
  } catch (e) {
    return null;
  }
}

function updateNavbar() {
  var user = getCurrentUser();
  var navAuth = document.getElementById('navAuth');
  var navUser = document.getElementById('navUser');
  var navAvatar = document.getElementById('navAvatar');
  var navNickname = document.getElementById('navNickname');
  if (!navAuth || !navUser) return;
  if (user) {
    navAuth.style.display = 'none';
    navUser.style.display = 'flex';
    if (navAvatar) navAvatar.querySelector('img').src = user.avatar || '/uploads/avatars/default.png';
    if (navNickname) navNickname.textContent = user.nickname || user.username;

    updateAdminLink(user.role);
  } else {
    navAuth.style.display = 'flex';
    navUser.style.display = 'none';
    var adminLink = document.getElementById('navAdminLink');
    if (adminLink) adminLink.remove();
  }
}

(function() {
  var user = getCurrentUser();
  var navAuth = document.getElementById('navAuth');
  var navUser = document.getElementById('navUser');
  if (navAuth && navUser) {
    if (user) {
      navAuth.style.display = 'none';
      navUser.style.display = 'flex';
      var navAvatar = document.getElementById('navAvatar');
      var navNickname = document.getElementById('navNickname');
      if (navAvatar) navAvatar.querySelector('img').src = user.avatar || '/uploads/avatars/default.png';
      if (navNickname) navNickname.textContent = user.nickname || user.username;
    } else {
      navAuth.style.display = 'flex';
      navUser.style.display = 'none';
    }
  }
})();

function updateAdminLink(role) {
  var navLinks = document.getElementById('navLinks');
  if (!navLinks) return;

  var existing = document.getElementById('navAdminLink');
  if (existing) existing.remove();

  var adminRoles = ['reviewer', 'radio_admin', 'admin', 'super_admin'];
  if (!role || adminRoles.indexOf(role) === -1) return;

  var roleLabels = {
    reviewer: '审核管理',
    radio_admin: '广播管理',
    admin: '管理后台',
    super_admin: '管理后台'
  };

  var link = document.createElement('a');
  link.id = 'navAdminLink';
  link.href = '/admin/index.html?rev=3ce1f91';
  link.className = 'nav-link nav-admin-link';
  var adminIcon = document.body.classList.contains('home-page')
    ? '<svg class="home-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/></svg>'
    : '⚙️';
  link.innerHTML = '<span>' + adminIcon + '</span> ' + (roleLabels[role] || '管理后台');

  navLinks.appendChild(link);
}

function initMobileMenu() {
  var toggle = document.getElementById('navToggle');
  var links = document.getElementById('navLinks');
  if (toggle && links) {
    toggle.setAttribute('aria-expanded', 'false');
    toggle.addEventListener('click', function() {
      var isOpen = links.classList.toggle('show');
      toggle.setAttribute('aria-expanded', String(isOpen));
    });
    document.addEventListener('click', function(e) {
      if (!toggle.contains(e.target) && !links.contains(e.target)) {
        links.classList.remove('show');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') {
        links.classList.remove('show');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }
}

function initNavbarScroll() {
  var navbar = document.getElementById('navbar');
  if (navbar) {
    window.addEventListener('scroll', function() {
      if (window.scrollY > 10) {
        navbar.classList.add('scrolled');
      } else {
        navbar.classList.remove('scrolled');
      }
    }, { passive: true });
  }
}

function initBottomTabs() {
  var tabs = document.querySelectorAll('.bottom-tab-bar .tab-item');
  if (!tabs.length) return;
  var path = window.location.pathname.replace(/\/$/, '') || '/';
  if (path.endsWith('.html')) path = path.slice(0, -5);
  if (path === '/index') path = '/';
  tabs.forEach(function(tab) {
    var href = tab.getAttribute('href') || '';
    var tabPath = href.split('#')[0].split('?')[0].replace(/\/$/, '') || '/';
    var isHomeLike = tab.getAttribute('data-tab') === 'home' && (path === '/' || path === '/post-detail' || path.indexOf('/post/') === 0);
    var isPostLike = tab.getAttribute('data-tab') === 'post' && path === '/edit-post';
    var isActive = isHomeLike || isPostLike || path === tabPath || (tab.getAttribute('data-tab') === 'profile' && ['/feedback', '/edit-profile'].indexOf(path) !== -1);
    tab.classList.toggle('active', isActive);
    if (isActive) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
    if (tab.getAttribute('data-tab') === 'post') tab.setAttribute('aria-label', '投稿');
  });
}

document.addEventListener('DOMContentLoaded', function() {
  updateNavbar();
  initMobileMenu();
  initNavbarScroll();
  initBottomTabs();
  
  var navLogout = document.getElementById('navLogout');
  if (navLogout) {
    navLogout.addEventListener('click', function() {
      var overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.4);z-index:100000;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px);';
      overlay.innerHTML = '<div class="logout-confirm-modal">' +
        '<div class="logout-modal-stars">✦ ✧ ★ ✦ ✧</div>' +
        '<div class="logout-modal-icon">👋</div>' +
        '<div class="logout-modal-title">确定要退出登录吗？</div>' +
        '<div class="logout-modal-desc">退出后将返回首页哦～</div>' +
        '<div class="logout-modal-btns">' +
        '<button class="logout-btn-cancel">再想想</button>' +
        '<button class="logout-btn-confirm">确定退出</button>' +
        '</div></div>';
      overlay.className = 'logout-overlay';
      document.body.appendChild(overlay);

      overlay.querySelector('.logout-btn-cancel').addEventListener('click', function() { overlay.remove(); });
      overlay.querySelector('.logout-btn-confirm').addEventListener('click', function() {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        sessionStorage.removeItem('token');
        sessionStorage.removeItem('user');
        overlay.remove();
        window.location.href = '/';
      });
      overlay.addEventListener('click', function(e) { if (e.target === overlay) overlay.remove(); });
    });
  }
});


(function() {
  if (window.innerWidth > 768) return;
  
  document.addEventListener('focusin', function(e) {
    var target = e.target;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') {
      setTimeout(function() {
        target.scrollIntoView({ behavior: getMotionSafeScrollBehavior(), block: 'center' });
      }, 300);
    }
  });
})();
var lightboxImages = [];
var lightboxIndex = 0;
var touchStartX = 0;
var touchStartY = 0;

function previewImage(src, images, index) {
  var existing = document.getElementById('lightbox-overlay');
  if (existing) closeLightbox(true);

  if (images) {
    var parsed = typeof images === 'string' ? JSON.parse(images) : images;
    if (Array.isArray(parsed) && parsed.length > 0) {
      lightboxImages = parsed;
      lightboxIndex = index !== undefined ? index : parsed.indexOf(src);
      if (lightboxIndex < 0) lightboxIndex = 0;
    } else {
      lightboxImages = [src];
      lightboxIndex = 0;
    }
  } else {
    lightboxImages = [src];
    lightboxIndex = 0;
  }

  var overlay = document.createElement('div');
  overlay.id = 'lightbox-overlay';
  overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.97);z-index:9999;opacity:0;transition:opacity 0.25s;';

  var header = document.createElement('div');
  header.style.cssText = 'position:absolute;top:0;left:0;right:0;padding:max(16px, env(safe-area-inset-top)) 16px 12px;display:flex;align-items:center;justify-content:space-between;z-index:10;background:linear-gradient(to bottom,rgba(0,0,0,0.6),transparent);';

  var counter = document.createElement('div');
  counter.id = 'lightbox-counter';
  counter.style.cssText = 'font-size:0.9rem;color:rgba(255,255,255,0.9);font-weight:500;';

  var closeBtn = document.createElement('div');
  closeBtn.style.cssText = 'width:36px;height:36px;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.15);border-radius:50%;color:white;font-size:1.2rem;cursor:pointer;';
  closeBtn.innerHTML = '✕';
  closeBtn.onclick = function(e) { e.stopPropagation(); closeLightbox(); };

  header.appendChild(counter);
  header.appendChild(closeBtn);

  var imgContainer = document.createElement('div');
  imgContainer.id = 'lightbox-container';
  imgContainer.style.cssText = 'position:absolute;top:0;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;';

  var img = document.createElement('img');
  img.id = 'lightbox-img';
  img.style.cssText = 'max-width:100%;max-height:100%;object-fit:contain;transition:opacity 0.2s;';
  img.src = lightboxImages[lightboxIndex];

  var loading = document.createElement('div');
  loading.id = 'lightbox-loading';
  loading.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:40px;height:40px;border:3px solid rgba(255,255,255,0.2);border-top-color:white;border-radius:50%;animation:lbSpin 0.8s linear infinite;';

  imgContainer.appendChild(img);
  imgContainer.appendChild(loading);
  overlay.appendChild(header);
  overlay.appendChild(imgContainer);

  var footer = document.createElement('div');
  footer.style.cssText = 'position:absolute;bottom:0;left:0;right:0;padding:12px 16px max(20px, env(safe-area-inset-bottom));display:flex;align-items:center;justify-content:center;gap:24px;background:linear-gradient(to top,rgba(0,0,0,0.6),transparent);';

  var prevBtn = document.createElement('div');
  prevBtn.id = 'lightbox-prev';
  prevBtn.style.cssText = 'width:48px;height:48px;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.15);border-radius:50%;color:white;font-size:1.5rem;cursor:pointer;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);';
  prevBtn.innerHTML = '‹';
  prevBtn.onclick = function(e) { e.stopPropagation(); lightboxGo(-1); };

  var nextBtn = document.createElement('div');
  nextBtn.id = 'lightbox-next';
  nextBtn.style.cssText = 'width:48px;height:48px;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.15);border-radius:50%;color:white;font-size:1.5rem;cursor:pointer;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);';
  nextBtn.innerHTML = '›';
  nextBtn.onclick = function(e) { e.stopPropagation(); lightboxGo(1); };

  var saveBtn = document.createElement('div');
  saveBtn.id = 'lightbox-save';
  saveBtn.style.cssText = 'width:48px;height:48px;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.15);border-radius:50%;color:white;font-size:1.2rem;cursor:pointer;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);';
  saveBtn.innerHTML = '↓';
  saveBtn.onclick = function(e) { e.stopPropagation(); saveImage(); };

  footer.appendChild(prevBtn);
  footer.appendChild(nextBtn);
  footer.appendChild(saveBtn);
  overlay.appendChild(footer);

  var sp = document.createElement('style');
  sp.textContent = '@keyframes lbSpin{to{transform:translate(-50%,-50%) rotate(360deg)}}';
  overlay.appendChild(sp);

  document.body.appendChild(overlay);

  img.onload = function() { loading.style.display = 'none'; };
  img.onerror = function() { loading.style.display = 'none'; };

  overlay.onclick = function(e) {
    if (e.target === overlay || e.target === imgContainer) closeLightbox();
  };

  overlay.addEventListener('touchstart', function(e) {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  overlay.addEventListener('touchend', function(e) {
    var dx = e.changedTouches[0].clientX - touchStartX;
    var dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 60) {
      lightboxGo(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  requestAnimationFrame(function() { overlay.style.opacity = '1'; });

  document.body.style.overflow = 'hidden';
  updateLightboxUI();
}

function lightboxGo(dir) {
  if (lightboxImages.length <= 1) return;
  lightboxIndex = (lightboxIndex + dir + lightboxImages.length) % lightboxImages.length;
  var img = document.getElementById('lightbox-img');
  var loading = document.getElementById('lightbox-loading');
  if (img) {
    img.style.opacity = '0';
    if (loading) loading.style.display = 'block';
    setTimeout(function() {
      img.src = lightboxImages[lightboxIndex];
      img.onload = function() {
        if (loading) loading.style.display = 'none';
        img.style.opacity = '1';
      };
    }, 150);
  }
  updateLightboxUI();
}

function updateLightboxUI() {
  var prevBtn = document.getElementById('lightbox-prev');
  var nextBtn = document.getElementById('lightbox-next');
  var counter = document.getElementById('lightbox-counter');
  if (prevBtn) prevBtn.style.opacity = lightboxImages.length > 1 ? '1' : '0.3';
  if (nextBtn) nextBtn.style.opacity = lightboxImages.length > 1 ? '1' : '0.3';
  if (counter) counter.textContent = (lightboxIndex + 1) + ' / ' + lightboxImages.length;
}

function saveImage() {
  var img = document.getElementById('lightbox-img');
  if (!img || !img.src) return;
  var a = document.createElement('a');
  a.href = img.src;
  a.download = 'image_' + lightboxIndex + '.jpg';
  a.target = '_blank';
  a.click();
}

function closeLightbox(immediate) {
  var overlay = document.getElementById('lightbox-overlay');
  if (!overlay) return;
  if (immediate) { overlay.remove(); }
  else {
    overlay.style.opacity = '0';
    setTimeout(function() { overlay.remove(); }, 200);
  }
  document.body.style.overflow = '';
  lightboxImages = [];
  lightboxIndex = 0;
}

function restoreScrollIfNoBlockingLayer() {
  if (!document.body || document.body.style.overflow !== 'hidden') return;
  var selectors = ['#lightbox-overlay', '#userProfileModal', '.notification-sidebar', '.modal-overlay', '.password-panel', '.admin-modal-overlay'];
  var blocking = selectors.some(function(selector) {
    return Array.prototype.some.call(document.querySelectorAll(selector), function(element) {
      var style = window.getComputedStyle(element);
      return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
    });
  });
  if (!blocking) {
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
  }
}

window.addEventListener('wheel', restoreScrollIfNoBlockingLayer, { capture: true, passive: true });
window.addEventListener('touchstart', restoreScrollIfNoBlockingLayer, { capture: true, passive: true });

document.addEventListener('keydown', function(e) {
  var overlay = document.getElementById('lightbox-overlay');
  if (!overlay) return;
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowLeft') lightboxGo(-1);
  if (e.key === 'ArrowRight') lightboxGo(1);
});
