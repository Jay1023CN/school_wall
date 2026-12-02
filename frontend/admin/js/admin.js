
    (function() {
      'use strict';

      var _errLog = [];
      var _errCount = 0;
      function reportError(msg, source, line, col, error) {
        _errCount++;
        if (_errLog.length < 5) {
          _errLog.push({ msg: msg, source: source, line: line, col: col, time: Date.now() });
        }
      }
      window.addEventListener('error', function(e) {
        reportError(e.message, e.filename, e.lineno, e.colno, e.error);
      });
      window.addEventListener('unhandledrejection', function(e) {
        reportError('Unhandled Promise: ' + (e.reason && e.reason.message || e.reason), '', 0, 0, e.reason);
      });
      window.getJsErrorCount = function() { return _errCount; };
      window.getJsErrors = function() { return _errLog; };


      function getToken() {
        try {
          return localStorage.getItem('token') || sessionStorage.getItem('token');
        } catch (e) { return ''; }
      }

      window.addEventListener('DOMContentLoaded', function() {
        try {
          initAdminApp();
        } catch (e) {
          reportError('initAdminApp 失败: ' + e.message, '', 0, 0, e);
          if (typeof showLoginRequired === 'function') showLoginRequired();
        }
      });

      function initAdminApp() {

        (function initAdminTheme() {
            var root = document.documentElement;
            var savedMode = localStorage.getItem('admin-theme');
            var savedVariant = localStorage.getItem('admin-theme-variant') || 'default';
            if (savedMode === 'dark') root.setAttribute('data-theme', 'dark');
            if (savedVariant !== 'default') root.setAttribute('data-admin-theme', savedVariant);

            window.setAdminThemeVariant = function setAdminThemeVariant(variant) {
                var next = String(variant || 'default');
                if (next === 'default') root.removeAttribute('data-admin-theme');
                else root.setAttribute('data-admin-theme', next);
                localStorage.setItem('admin-theme-variant', next);
            };

            var btn = document.getElementById('themeToggle');
            if (!btn) return;
            function updateIcon() {
                var isDark = root.getAttribute('data-theme') === 'dark';
                btn.textContent = isDark ? '☀️' : '🌙';
                btn.title = isDark ? '切换浅色模式' : '切换深色模式';
                btn.setAttribute('aria-label', btn.title);
            }
            updateIcon();
            btn.addEventListener('click', function() {
                var isDark = root.getAttribute('data-theme') === 'dark';
                if (isDark) {
                    root.removeAttribute('data-theme');
                    localStorage.setItem('admin-theme', 'light');
                } else {
                    root.setAttribute('data-theme', 'dark');
                    localStorage.setItem('admin-theme', 'dark');
                }
                updateIcon();
            });
        })();

        function getCurrentUser() {
            const user = localStorage.getItem('user') || sessionStorage.getItem('user');
            return JSON.parse(user || 'null');
        }

        function getStorage(remember) {
            return remember ? localStorage : sessionStorage;
        }

        const adminReadCache = typeof window.createAdminRequestCache === 'function'
            ? window.createAdminRequestCache()
            : { request: function(url, settings, send) { return send(); }, clear: function() {} };

        async function authFetch(url, options = {}) {
            const token = getToken();
            const headers = {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                ...options.headers
            };
            if (token) {
                headers['Authorization'] = 'Bearer ' + token;
            }
            const requestOptions = { ...options, headers };
            const timeoutValue = Number.parseInt(options.timeoutMs, 10);
            const timeoutMs = Number.isFinite(timeoutValue) && timeoutValue > 0 ? timeoutValue : 15000;
            delete requestOptions.timeoutMs;
            const controller = typeof AbortController === 'function' && !requestOptions.signal ? new AbortController() : null;
            const timeoutId = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
            if (controller) requestOptions.signal = controller.signal;
            try {
                const res = await adminReadCache.request(url, {
                    scope: token, method: options.method, skipCache: Boolean(options.signal)
                }, function() { return fetch(url, requestOptions); });
                if (getToken() !== token) return null;
                if (res.status === 401) {
                    adminReadCache.clear();
                    showToast('登录已过期，请重新登录', 'error');
                    localStorage.removeItem('token');
                    localStorage.removeItem('user');
                    sessionStorage.removeItem('token');
                    sessionStorage.removeItem('user');
                    document.getElementById('adminLogin').style.display = 'flex';
                    document.getElementById('adminApp').style.display = 'none';
                    return null;
                }
                if (res.status === 403) {
                    showToast('无操作权限', 'error');
                    return null;
                }
                const contentType = res.headers.get('content-type') || '';
                if (contentType.toLowerCase().includes('application/json')) return res;

                let message = '接口返回格式错误，请刷新重试';
                try {
                    const body = await res.clone().text();
                    if (/^\s*</.test(body)) message = '接口返回了网页校验内容，请刷新重试';
                } catch (_) {}
                return new Response(JSON.stringify({
                    code: res.status || 502,
                    message: message
                }), {
                    status: res.status || 502,
                    headers: { 'Content-Type': 'application/json' }
                });
            } catch (err) {
                showToast(err && err.name === 'AbortError' ? '请求超时，请重试' : '网络错误，请重试', 'error');
                return null;
            } finally {
                if (timeoutId) window.clearTimeout(timeoutId);
            }
        }

        const listVersions = Object.create(null);
        async function loadAdminList(name, url, columns, render) {
            const tbody = document.getElementById(name + '-tbody');
            if (!tbody) return;
            const version = (listVersions[name] || 0) + 1;
            listVersions[name] = version;
            const wrapper = tbody.closest('.admin-table-wrapper');
            let status = document.getElementById(name + '-load-status');
            if (!status) {
                status = document.createElement('div');
                status.id = name + '-load-status';
                status.className = 'admin-list-status';
                status.setAttribute('role', 'status');
                status.setAttribute('aria-live', 'polite');
                status.innerHTML = '<span></span><button type="button" class="btn btn-sm btn-ghost">刷新</button>';
                (wrapper || tbody.closest('table')).before(status);
                status.addEventListener('click', function(event) {
                    const button = event.target.closest('button');
                    if (!button || button.getAttribute('aria-disabled') === 'true') return;
                    adminReadCache.clear();
                    ({ posts: loadPosts, users: loadUsers, songs: loadSongs })[name]();
                });
            }
            const statusText = status.querySelector('span');
            const refreshButton = status.querySelector('button');
            statusText.textContent = '正在加载…';
            refreshButton.setAttribute('aria-disabled', 'true');
            status.classList.remove('is-error');
            tbody.setAttribute('aria-busy', 'true');
            if (tbody.dataset.loadedUrl !== url) {
                delete tbody.dataset.loadedUrl;
                tbody.innerHTML = '<tr><td colspan="' + columns + '"><div class="admin-list-placeholder"><span class="loading-spinner" aria-hidden="true"></span>正在加载列表…</div></td></tr>';
            }
            try {
                const response = await authFetch(url);
                if (!response) throw new Error('请求未完成');
                const json = await response.json();
                if (listVersions[name] !== version) return;
                if (json.code !== 200 || !json.data) throw new Error(json.message || '请稍后重试');
                render(json.data);
                tbody.dataset.loadedUrl = url;
                statusText.textContent = '列表已载入';
                refreshButton.textContent = '刷新';
            } catch (error) {
                if (listVersions[name] !== version) return;
                status.classList.add('is-error');
                statusText.textContent = '加载失败，请重试';
                refreshButton.textContent = '重试';
                if (!tbody.dataset.loadedUrl) tbody.innerHTML = '<tr><td colspan="' + columns + '"><div class="admin-list-placeholder">暂时无法加载列表，请点击上方重试。</div></td></tr>';
            } finally {
                if (listVersions[name] === version) {
                    tbody.setAttribute('aria-busy', 'false');
                    refreshButton.removeAttribute('aria-disabled');
                }
            }
        }


        const adminOperationsPanel = window.createAdminOperationsPanel({
            authFetch,
            showToast
        });
        const { loadDeploymentStatus, loadAdminReleaseNotes } = adminOperationsPanel;
        window.loadDeploymentStatus = loadDeploymentStatus;
        window.loadAdminReleaseNotes = loadAdminReleaseNotes;

        window.withLoading = async function(btn, fn) {
            if (btn.classList.contains('btn-loading')) return;
            var orig = btn.innerHTML;
            btn.classList.add('btn-loading');
            btn.disabled = true;
            try {
                await fn();
            } catch(e) {
                showToast(e.message || '操作失败', 'error');
            } finally {
                btn.classList.remove('btn-loading');
                btn.disabled = false;
            }
        };

        window.showConfirmModal = function(message, onConfirm, onCancel) {
            const existing = document.getElementById('custom-confirm-modal');
            if (existing) existing.remove();

            const overlay = document.createElement('div');
            overlay.id = 'custom-confirm-modal';
            overlay.className = 'admin-runtime-overlay admin-confirm-overlay';
            overlay.innerHTML = `
                <div class="admin-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-message">
                    <div class="admin-confirm-dialog__icon" aria-hidden="true">⚠️</div>
                    <div class="admin-confirm-dialog__message" id="confirm-message">${escapeHtml(message)}</div>
                    <div class="admin-dialog-actions">
                        <button id="confirm-cancel-btn" class="btn btn-secondary">取消</button>
                        <button id="confirm-ok-btn" class="btn btn-primary">确定</button>
                    </div>
                </div>
            `;

            document.body.appendChild(overlay);

            document.getElementById('confirm-cancel-btn').onclick = function() {
                overlay.remove();
                if (onCancel) onCancel();
            };
            document.getElementById('confirm-ok-btn').onclick = function() {
                overlay.remove();
                if (onConfirm) onConfirm();
            };
            overlay.onclick = function(e) {
                if (e.target === overlay) {
                    overlay.remove();
                    if (onCancel) onCancel();
                }
            };
        };

        var _saveSettingsTimer = null;
        var _settingsLoaded = false;
        var _themeSavePending = false;
        var festivalThemeNames = { teachers_day: '教师节 / 黑板主题', '520': '520 告白季' };
        function getSelectedFestivalTheme() {
            var selected = document.querySelector('input[name="festival_theme"]:checked');
            return selected ? selected.value : 'teachers_day';
        }
        function updateFestivalThemeSummary(value) {
            var current = document.getElementById('festival-theme-current');
            if (current) current.textContent = festivalThemeNames[value] || '教师节 / 黑板主题';
        }
        function setFestivalTheme(value) {
            var safeValue = festivalThemeNames[value] ? value : 'teachers_day';
            document.querySelectorAll('input[name="festival_theme"]').forEach(function(input) {
                input.checked = input.value === safeValue;
            });
            updateFestivalThemeSummary(safeValue);
        }
        window.autoSaveSettings = async function() {
            if (!_settingsLoaded) return;
            clearTimeout(_saveSettingsTimer);
            _saveSettingsTimer = setTimeout(async function() {
                var body = {
                    site_name: document.getElementById('setting-site-name').value.trim(),
                    allow_register: document.getElementById('setting-register-switch').classList.contains('active') ? 1 : 0,
                    post_review: document.getElementById('setting-review-switch').classList.contains('active') ? 1 : 0,
                    song_enabled: document.getElementById('setting-song-switch').classList.contains('active') ? 1 : 0,
                    daily_song_limit: parseInt(document.getElementById('setting-daily-song-limit').value) || 3,
                    anon_post: document.getElementById('setting-anon-post-switch').classList.contains('active') ? 1 : 0,
                    anon_comment: document.getElementById('setting-anon-comment-switch').classList.contains('active') ? 1 : 0,
                    anon_song: document.getElementById('setting-anon-song-switch').classList.contains('active') ? 1 : 0,
                    email_enabled: document.getElementById('setting-email-switch').classList.contains('active') ? 1 : 0,
                    register_email_verify_enabled: document.getElementById('setting-register-email-switch').classList.contains('active') ? 1 : 0,
                    song_pending_admin_notify: document.getElementById('setting-song-pending-admin-switch').classList.contains('active') ? 1 : 0,
                    smtp_host: document.getElementById('setting-smtp-host').value.trim(),
                    smtp_port: document.getElementById('setting-smtp-port').value.trim() || '587',
                    smtp_user: document.getElementById('setting-smtp-user').value.trim(),
                    smtp_from: document.getElementById('setting-smtp-from').value.trim(),
                    festival_enabled: document.getElementById('setting-festival-switch').classList.contains('active') ? 1 : 0,
                    festival_theme: getSelectedFestivalTheme()
                };
                var smtpPass = document.getElementById('setting-smtp-pass').value.trim();
                if (smtpPass) body.smtp_pass = smtpPass;
                try {
                    var res = await authFetch('/api/admin/settings', { method: 'PUT', body: JSON.stringify(body) });
                    if (!res) return;
                    var json = await res.json();
                    if (json.code === 200) {
                        var hint = document.getElementById('settings-save-hint');
                        if (hint) { hint.style.opacity = '1'; setTimeout(function() { hint.style.opacity = '0'; }, 2000); }
                        if (_themeSavePending) {
                            showToast('主题已保存，打开前台页面即可生效', 'success');
                            _themeSavePending = false;
                        }
                        recordLog('saveSettings', 0, null);
                    } else {
                        showToast(json.message || '保存失败', 'error');
                    }
                } catch (err) {
                    showToast('保存失败', 'error');
                }
            }, 500);
        };

        function formatTime(dateStr) {
            if (!dateStr) return '-';
            try {
                const d = new Date(dateStr);
                if (isNaN(d.getTime())) return '-';
                const pad = n => String(n).padStart(2, '0');
                return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
                       ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
            } catch (e) {
                return '-';
            }
        }

        function statusBadge(status) {
            const map = {
                pending:   { text: '待审核', cls: 'status-pending' },
                approved:  { text: '已发布', cls: 'status-approved' },
                published: { text: '已发布', cls: 'status-published' },
                rejected:  { text: '已拒绝', cls: 'status-rejected' },
                played:    { text: '已播放', cls: 'status-played' },
                active:    { text: '已启用', cls: 'status-active' },
                disabled:  { text: '已禁用', cls: 'status-disabled' },
                hidden:    { text: '已隐藏', cls: 'status-hidden' }
            };
            const info = Object.prototype.hasOwnProperty.call(map, status) ? map[status] : { text: status, cls: '' };
            return `<span class="status-badge ${info.cls}"><span class="status-dot"></span>${escapeHtml(info.text)}</span>`;
        }

        function categoryName(cat) {
            const map = {
                daily: '日常', confession: '表白', help: '求助',
                secondhand: '二手', club: '社团', lost_found: '失物招领', poll: '投票', lost: '寻物', other: '其他'
            };
            return Object.prototype.hasOwnProperty.call(map, cat) ? map[cat] : escapeHtml(cat || '-');
        }

        function weekdaysText(weekdays) {
            if (!weekdays) return '每天';
            const names = { '0': '周日', '1': '周一', '2': '周二', '3': '周三', '4': '周四', '5': '周五', '6': '周六' };
            return weekdays.split(',').map(d => names[d.trim()] || '').filter(Boolean).join('、');
        }


        const STAFF_ROLES = ['reviewer', 'radio_admin', 'admin', 'super_admin'];

        const ROLE_NAMES = {
            user: '普通用户',
            reviewer: '审核员',
            radio_admin: '广播管理员',
            admin: '管理员',
            super_admin: '超级管理员'
        };

        const ROLE_TAG_CLASSES = {
            user: 'tag-default',
            reviewer: 'tag-green',
            radio_admin: 'tag-blue',
            admin: 'tag-purple',
            super_admin: 'tag-red'
        };

        const ROLE_PERMISSIONS = {
            reviewer:    ['posts:review'],
            radio_admin: ['songs:review', 'songs:delete', 'slots:manage', 'stats:view'],
            admin:       ['posts:review', 'posts:delete', 'songs:review', 'songs:delete', 'slots:manage', 'users:view', 'users:status', 'notices:manage', 'feedbacks:manage'],
            super_admin: ['stats:view', 'posts:review', 'posts:delete', 'songs:review', 'songs:delete', 'slots:manage', 'users:view', 'users:status', 'users:role', 'admin:manage', 'logs:view', 'notices:manage', 'settings:view', 'feedbacks:manage', 'stories:review', 'post-views:view', 'wechat:review']
        };

        const ROLE_DEFAULT_PANELS = {
            reviewer:    'posts',
            radio_admin: 'songs',
            admin:       'posts',
            super_admin: 'overview'
        };

        let currentUser = null;

        function hasPermission(permission) {
            if (!currentUser) return false;
            const perms = ROLE_PERMISSIONS[currentUser.role] || [];
            return perms.includes(permission);
        }

        function checkAuth() {
            const user = getCurrentUser();
            const token = getToken();
            if (!token || !user || !STAFF_ROLES.includes(user.role)) {
                localStorage.removeItem('token');
                localStorage.removeItem('user');
                sessionStorage.removeItem('token');
                sessionStorage.removeItem('user');
                document.getElementById('adminLogin').style.display = 'flex';
                document.getElementById('adminApp').style.display = 'none';
                return false;
            }

            document.getElementById('adminLogin').style.display = 'none';
            document.getElementById('adminApp').style.display = 'flex';

            currentUser = user;

            document.getElementById('sidebar-avatar').src = user.avatar || '/images/default-avatar.png';
            document.getElementById('sidebar-nickname').textContent = user.nickname || user.username;
            document.getElementById('sidebar-role').textContent = user.roleName || ROLE_NAMES[user.role] || '管理员';

            document.getElementById('topbar-avatar').src = user.avatar || '/images/default-avatar.png';
            document.getElementById('topbar-username').textContent = user.nickname || user.username;
            document.getElementById('overview-welcome').textContent = '欢迎回来，' + (user.nickname || user.username) + '！今天也把校园里的小事照顾好。';
            document.getElementById('dropdown-avatar').src = user.avatar || '/images/default-avatar.png';
            document.getElementById('dropdown-name').textContent = user.nickname || user.username;
            document.getElementById('dropdown-role').textContent = user.roleName || ROLE_NAMES[user.role] || '管理员';

            applyMenuPermissions();

            return true;
        }

        function applyMenuPermissions() {
            const menuSections = Array.from(document.querySelectorAll('#sidebar-nav .nav-section'));
            menuSections.forEach(section => { section.hidden = false; });
            const menuLinks = document.querySelectorAll('.sidebar-link[data-permission], .sidebar-link[data-super-admin-only], #panel-overview [data-permission]');
            menuLinks.forEach(link => {
                const perm = link.dataset.permission;
                const superAdminOnly = link.dataset.superAdminOnly === 'true';
                const allowed = superAdminOnly
                    ? Boolean(currentUser && currentUser.role === 'super_admin')
                    : (!perm || hasPermission(perm));
                if (allowed) {
                    link.style.display = '';
                } else {
                    link.style.display = 'none';
                }
            });
            menuSections.reverse().forEach(section => {
                section.hidden = !Array.from(section.querySelectorAll('.sidebar-link')).some(link => link.style.display !== 'none');
            });
        }

        const sidebarLinks = document.querySelectorAll('.sidebar-link[data-panel]');
        const panels = document.querySelectorAll('.admin-panel');
        const panelTitle = document.getElementById('panel-title');
        const panelTitles = {
            overview: '数据概览',
            posts: '帖子管理',
            users: '用户管理',
            songs: '点歌管理',
            'daily-songs': '推歌候选曲库',
            slots: '时段设置',
            logs: '操作日志',
            notices: '公告管理',
            feedbacks: '反馈管理',
            postviews: '浏览记录',
            settings: '系统设置',
            wechattest: '微信测试',
            stories: '连载小说',
            trash: '回收站',
            email: '邮件群发'
        };

        function switchPanel(panelName) {
            const menuLink = document.querySelector(`.sidebar-link[data-panel="${panelName}"]`);
            if (menuLink && menuLink.dataset.superAdminOnly === 'true' && (!currentUser || currentUser.role !== 'super_admin')) {
                showToast('仅超级管理员可使用推歌功能', 'warning');
                return;
            }
            if (menuLink && menuLink.dataset.permission && !hasPermission(menuLink.dataset.permission)) {
                showToast('无操作权限', 'warning');
                return;
            }

            sidebarLinks.forEach(link => link.classList.remove('active'));
            panels.forEach(panel => panel.classList.remove('active'));

            if (menuLink) menuLink.classList.add('active');
            const activePanel = document.getElementById('panel-' + panelName);
            if (activePanel) activePanel.classList.add('active');
            panelTitle.textContent = panelTitles[panelName] || '';
            document.getElementById('overview-welcome').hidden = panelName !== 'overview';

            closeSidebar();

            try {
                localStorage.setItem('admin_last_panel', panelName);
            } catch (e) {}

            loadPanelData(panelName);

            try {
                document.dispatchEvent(new CustomEvent('panelChange', { detail: { panel: panelName } }));
            } catch(e) {}
        }

        sidebarLinks.forEach(link => {
            link.addEventListener('click', function(e) {
                e.preventDefault();
                switchPanel(this.dataset.panel);
            });
        });

        const sidebar = document.getElementById('admin-sidebar');
        const sidebarOverlay = document.getElementById('sidebar-overlay');
        const mobileToggle = document.getElementById('admin-mobile-toggle');
        const sidebarClose = document.getElementById('sidebar-close-btn');
        const drawerMain = document.querySelector('.admin-main');

        function isMobileDrawerViewport() {
            return window.matchMedia('(max-width: 768px)').matches;
        }

        function openSidebar() {
            if (!isMobileDrawerViewport()) return;
            sidebar.inert = false;
            sidebar.classList.add('sidebar-open');
            sidebarOverlay.classList.add('show');
            mobileToggle.setAttribute('aria-expanded', 'true');
            document.body.classList.add('admin-drawer-open');
            drawerMain.inert = true;
            sidebarClose.focus();
        }

        function closeSidebar() {
            const wasOpen = sidebar.classList.contains('sidebar-open');
            sidebar.classList.remove('sidebar-open');
            sidebarOverlay.classList.remove('show');
            mobileToggle.setAttribute('aria-expanded', 'false');
            document.body.classList.remove('admin-drawer-open');
            drawerMain.inert = false;
            if (wasOpen) {
                const focusTarget = isMobileDrawerViewport() ? mobileToggle : document.getElementById('sidebar-collapse-btn');
                focusTarget.focus();
            }
            sidebar.inert = isMobileDrawerViewport();
        }

        mobileToggle.addEventListener('click', openSidebar);
        sidebarOverlay.addEventListener('click', closeSidebar);
        sidebarClose.addEventListener('click', closeSidebar);
        sidebar.inert = isMobileDrawerViewport();
        window.addEventListener('resize', function() {
            if (!isMobileDrawerViewport()) closeSidebar();
            else sidebar.inert = !sidebar.classList.contains('sidebar-open');
        });
        document.addEventListener('keydown', function(event) {
            if (event.key === 'Escape') closeSidebar();
            if (event.key === 'Tab' && sidebar.classList.contains('sidebar-open') && isMobileDrawerViewport()) {
                const stops = Array.from(sidebar.querySelectorAll('a[href],button:not([disabled])')).filter(el => el.getClientRects().length);
                const first = stops[0];
                const last = stops[stops.length - 1];
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
            }
        });

        const sidebarCollapseBtn = document.getElementById('sidebar-collapse-btn');
        const adminSidebar = document.getElementById('admin-sidebar');
        const adminMain = document.querySelector('.admin-main');
        let sidebarCollapsed = false;

        sidebarCollapseBtn.addEventListener('click', function() {
            if (isMobileDrawerViewport()) return;
            sidebarCollapsed = !sidebarCollapsed;
            adminSidebar.classList.toggle('sidebar-collapsed', sidebarCollapsed);
            adminMain.classList.toggle('main-expanded', sidebarCollapsed);
            this.setAttribute('aria-expanded', String(!sidebarCollapsed));
            this.title = sidebarCollapsed ? '展开菜单' : '收起菜单';
            this.setAttribute('aria-label', this.title);
        });
        document.querySelectorAll('.sidebar-link').forEach(link => {
            const label = link.querySelector('.link-text');
            if (label) link.title = label.textContent.trim();
        });

        const topbarUser = document.getElementById('topbar-user');
        const userDropdown = document.getElementById('user-dropdown');

        topbarUser.addEventListener('click', function(e) {
            e.stopPropagation();
            userDropdown.classList.toggle('show');
        });

        document.addEventListener('click', function(e) {
            if (!topbarUser.contains(e.target)) {
                userDropdown.classList.remove('show');
            }
        });

        document.getElementById('dropdown-logout').addEventListener('click', function() {
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            sessionStorage.removeItem('token');
            sessionStorage.removeItem('user');
            window.location.href = '/login';
        });

        document.getElementById('topbar-logout-btn').addEventListener('click', function() {
            if (confirm('确定要退出登录吗？')) {
                localStorage.removeItem('token');
                localStorage.removeItem('user');
                sessionStorage.removeItem('token');
                sessionStorage.removeItem('user');
                window.location.href = '/login';
            }
        });

        const searchInput = document.getElementById('topbar-search-input');
        const searchPopup = document.getElementById('topbar-search-popup');
        const searchResults = document.getElementById('topbar-search-results');
        const searchEmpty = document.getElementById('topbar-search-empty');
        let searchMatches = [];
        let searchActive = -1;
        function closeFunctionSearch() {
            searchPopup.hidden = true;
            searchInput.setAttribute('aria-expanded', 'false');
            searchInput.removeAttribute('aria-activedescendant');
            searchActive = -1;
        }
        function selectSearchResult(index) {
            searchActive = index;
            Array.from(searchResults.children).forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
            const option = searchResults.children[index];
            if (option) {
                searchInput.setAttribute('aria-activedescendant', option.id);
                option.scrollIntoView({ block: 'nearest' });
            }
        }
        function openSearchResult(index) {
            const link = searchMatches[index];
            if (!link) return;
            closeFunctionSearch();
            searchInput.value = '';
            searchInput.blur();
            link.click();
        }
        function renderFunctionSearch() {
            const query = searchInput.value.trim().toLowerCase();
            if (!query) { closeFunctionSearch(); return; }
            searchMatches = Array.from(document.querySelectorAll('#sidebar-nav .sidebar-link')).filter(link => {
                if (!currentUser || link.style.display === 'none') return false;
                if (link.dataset.superAdminOnly === 'true' && currentUser.role !== 'super_admin') return false;
                if (link.dataset.permission && !hasPermission(link.dataset.permission)) return false;
                const label = link.querySelector('.link-text')?.textContent.toLowerCase() || '';
                return query.split(/\s+/).every(word => label.includes(word));
            });
            searchResults.replaceChildren();
            searchMatches.forEach((link, index) => {
                const option = document.createElement('button');
                option.type = 'button';
                option.tabIndex = -1;
                option.id = 'function-search-option-' + index;
                option.setAttribute('role', 'option');
                option.textContent = link.querySelector('.link-text').textContent;
                option.addEventListener('click', () => openSearchResult(index));
                searchResults.appendChild(option);
            });
            searchEmpty.hidden = searchMatches.length > 0;
            searchPopup.hidden = false;
            searchInput.setAttribute('aria-expanded', 'true');
            searchInput.removeAttribute('aria-activedescendant');
            searchActive = -1;
            if (searchMatches.length) selectSearchResult(0);
        }
        searchInput.addEventListener('input', renderFunctionSearch);
        searchInput.addEventListener('focus', renderFunctionSearch);
        searchInput.addEventListener('keydown', function(e) {
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Escape') { closeFunctionSearch(); return; }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (searchPopup.hidden) renderFunctionSearch();
                if (searchMatches.length) selectSearchResult((searchActive + (e.key === 'ArrowDown' ? 1 : -1) + searchMatches.length) % searchMatches.length);
            } else if (e.key === 'Enter') {
                e.preventDefault();
                if (searchPopup.hidden) renderFunctionSearch();
                openSearchResult(searchActive);
            }
        });
        searchInput.closest('.topbar-search').addEventListener('focusout', function(e) {
            if (!this.contains(e.relatedTarget)) closeFunctionSearch();
        });
        document.addEventListener('pointerdown', function(e) {
            if (!searchInput.closest('.topbar-search').contains(e.target)) closeFunctionSearch();
        });

        function updateBellBadge() {
            const postsBadge = document.getElementById('badge-pending-posts');
            const songsBadge = document.getElementById('badge-pending-songs');
            const feedbacksBadge = document.getElementById('badge-pending-feedbacks');
            const bellBadge = document.getElementById('bell-badge');
            if (!bellBadge) return;
            let total = 0;
            [postsBadge, songsBadge, feedbacksBadge].forEach((badge) => {
                if (badge && badge.style.display !== 'none') {
                    total += Number(badge.dataset.count || badge.textContent) || 0;
                }
            });
            if (total > 0) {
                bellBadge.style.display = 'flex';
                bellBadge.textContent = total > 99 ? '99+' : total;
            } else {
                bellBadge.style.display = 'none';
            }
        }

        const bellBtn = document.getElementById('topbar-bell');
        if (bellBtn) {
            bellBtn.addEventListener('click', function() {
                const postsBadge = document.getElementById('badge-pending-posts');
                const songsBadge = document.getElementById('badge-pending-songs');
                const feedbacksBadge = document.getElementById('badge-pending-feedbacks');

                const hasPendingPosts = postsBadge && postsBadge.style.display !== 'none' && parseInt(postsBadge.textContent) > 0;
                const hasPendingSongs = songsBadge && songsBadge.style.display !== 'none' && parseInt(songsBadge.textContent) > 0;

                const hasPendingFeedbacks = feedbacksBadge && Number(feedbacksBadge.dataset.count || feedbacksBadge.textContent) > 0 && hasPermission('feedbacks:manage');
                if (hasPendingPosts) {
                    switchPanel('posts');
                    setTimeout(() => {
                        const pendingBtn = document.querySelector('#panel-posts .filter-btn[data-status="pending"]');
                        if (pendingBtn) {
                            pendingBtn.click();
                        } else {
                            console.error('❌ 找不到待审核按钮');
                        }
                    }, 300);
                } else if (hasPendingSongs) {
                    switchPanel('songs');
                    setTimeout(() => {
                        const pendingBtn = document.querySelector('#panel-songs .filter-btn[data-status="pending"]');
                        if (pendingBtn) {
                            pendingBtn.click();
                        } else {
                            console.error('❌ 找不到待审核按钮');
                        }
                    }, 300);
                } else if (hasPendingFeedbacks) {
                    switchPanel('feedbacks');
                    const pendingFilter = document.querySelector('#panel-feedbacks [data-status="pending"]');
                    if (pendingFilter) pendingFilter.click();
                } else {
                    showToast('暂无新通知', 'info');
                }
            });
        } else {
            console.error('❌ 找不到铃声按钮元素 #topbar-bell');
        }

        document.getElementById('btn-logout').addEventListener('click', function() {
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            sessionStorage.removeItem('token');
            sessionStorage.removeItem('user');
            window.location.href = '/login';
        });


        let currentPanel = 'overview';
        window.currentPanel = currentPanel;
        let postsPage = 1;
        let postsStatus = 'all';
        let postsKeyword = '';
        let usersPage = 1;
        let songsPage = 1;
        let songsStatus = 'all';
        let songsKeyword = '';
        let songsSort = 'default';
        const DEFAULT_SONG_REJECT_REASONS = [
            '当前播放时段名额已满，请选择其他时段再点歌。',
            '本周暂未开放点歌，请下周再来。',
            '歌曲内容不适合校园广播，请更换其他歌曲。',
            '歌曲信息不完整，请补充歌名或歌手后重新提交。',
            '该歌曲已重复点歌，请选择其他歌曲。',
            '当前歌曲暂时无法播放，请更换其他歌曲。'
        ];
        let songRejectReasons = DEFAULT_SONG_REJECT_REASONS.slice();
        const songDetailCache = Object.create(null);
        const songDetailRequests = Object.create(null);

        function loadPanelData(panel) {
            currentPanel = panel;
            window.currentPanel = panel;
            switch (panel) {
                case 'overview': loadOverview(); break;
                case 'posts': loadPosts(); break;
                case 'users': loadUsers(); break;
                case 'songs':
                    loadSongs();
                    loadSongRejectReasonTemplates();
                    break;
                case 'daily-songs': loadDailySongs(); break;
                case 'slots': loadSlots(); break;
                case 'logs': loadLogs(); break;
                case 'notices': loadNotices(); break;
                case 'trash': loadTrash(); break;
                case 'feedbacks': loadFeedbacks(); break;
                case 'postviews': loadPostViews(); loadViewRetention(); break;
                case 'settings': loadSettings(); break;
                case 'email': loadEmailPanel(); break;
                case 'wechattest': loadWechatTest(); break;
                case 'stories': loadStories().then(function() { loadPromptConfig(); }); break;
            }
        }

        async function loadOverview() {
            const statsRequest = authFetch('/api/admin/stats').then(res => res.json()).then(json => {
                if (json.code !== 200) throw new Error('stats unavailable');
                const d = json.data;
                document.getElementById('stat-total-users').textContent = d.totalUsers;
                document.getElementById('stat-total-posts').textContent = d.totalPosts;
                document.getElementById('stat-today-posts').textContent = d.todayPosts;
                document.getElementById('stat-pending-songs').textContent = d.pendingSongs;
                document.getElementById('stat-today-views').textContent = d.todayPostViews || 0;

                updateBadge('badge-pending-posts', d.pendingPosts);
                updateBadge('badge-pending-songs', d.pendingSongs);
                updateBellBadge();
            }).catch(() => {
                document.querySelectorAll('#panel-overview .stat-value').forEach(el => { el.textContent = '—'; });
                showToast('加载统计数据失败', 'error');
            });

            const mpPostsSection = document.getElementById('overview-mp-posts-section');
            const mpPostsContainer = document.getElementById('overview-mp-posts');
            const canOpenMpDraft = currentUser && currentUser.role === 'super_admin';
            if (mpPostsSection) mpPostsSection.hidden = !canOpenMpDraft;
            const mpPostsRequest = canOpenMpDraft
                ? authFetch('/api/mp/hot-posts?hours=24&limit=5&excludeSynced=1').then(res => res.json()).then(json => {
                    if (!mpPostsContainer) return;
                    if (!json || json.code !== 200 || !Array.isArray(json.data)) {
                        throw new Error(json && json.message ? json.message : '获取公众号候选帖子失败');
                    }
                    if (json.data.length > 0) {
                        mpPostsContainer.innerHTML = json.data.map((p, i) => {
                            const postId = Number(p.id);
                            const postTitle = escapeHtml(p.title || '无标题');
                            return `
                        <div class="overview-list-item">
                            <span class="item-index">${i + 1}</span>
                            <div class="item-content">
                                <div class="item-title">${postTitle}</div>
                                <div class="item-meta">${escapeHtml(p.author || '匿名同学')} · ${formatTime(p.created_at)}</div>
                            </div>
                            <div class="item-actions">
                                <a class="btn btn-sm btn-primary" href="/admin/mp-draft.html?postIds=${encodeURIComponent(postId)}" aria-label="将帖子：${postTitle}，带入公众号推送">带入推送</a>
                            </div>
                        </div>
                    `;
                        }).join('');
                    } else {
                        mpPostsContainer.innerHTML = AdminOverview.empty('mp-posts');
                    }
                }).catch(() => {
                    if (mpPostsContainer) {
                        mpPostsContainer.innerHTML = '<div class="admin-empty"><span class="empty-emoji">⚠️</span><span>公众号候选帖子暂时无法加载</span></div>';
                    }
                })
                : Promise.resolve(null);

            const songsRequest = (hasPermission('songs:review') ? authFetch('/api/admin/songs?status=pending&limit=5') : Promise.resolve(null)).then(res => res ? res.json() : null).then(json => {
                if (!json) return;
                if (json.code !== 200) throw new Error('pending unavailable');
                const container = document.getElementById('overview-pending-songs');
                const songs = Array.isArray(json.data && json.data.songs) ? json.data.songs.slice(0, 5) : [];
                const total = Math.max(songs.length, Number(json.data && json.data.total) || 0);
                if (songs.length > 0) {
                    container.innerHTML = songs.map((s, i) => `
                        <div class="overview-list-item">
                            <span class="item-index">${i + 1}</span>
                            <div class="item-content">
                                <div class="item-title">🎵 ${escapeHtml(s.song_name)} - ${escapeHtml(s.artist)}</div>
                                <div class="item-meta">点歌人：${escapeHtml(s.nickname || s.username || '匿名')} · ${formatTime(s.created_at)}</div>
                            </div>
                            <div class="item-actions">
                                <button class="btn btn-sm btn-primary" data-admin-action="admin-action" data-action-name="approveSong" data-id="${s.id}">通过</button>
                                <button class="btn btn-sm btn-ghost" style="color: #DC2626;" data-admin-action="admin-action" data-action-name="rejectSong" data-id="${s.id}">拒绝</button>
                            </div>
                        </div>
                    `).join('');
                    if (total > songs.length) {
                        container.insertAdjacentHTML('beforeend', '<div class="overview-list-more">仅显示前 ' + songs.length + ' 首，剩余 ' + (total - songs.length) + ' 首请点击“查看更多”</div>');
                    }
                } else {
                    container.innerHTML = AdminOverview.empty('songs');
                }
            }).catch(() => { document.getElementById('overview-pending-songs').innerHTML = AdminOverview.error('songs'); });

            const trendsRequest = authFetch('/api/admin/stats/trends').then(res => res.json()).then(json => {
                if (json.code !== 200) throw new Error('trends unavailable');
                AdminOverview.renderTrends(json.data);
            }).catch(() => AdminOverview.trendsError());
            await Promise.allSettled([statsRequest, mpPostsRequest, songsRequest, trendsRequest]);
        }

        function updateBadge(id, count) {
            const badge = document.getElementById(id);
            if (!badge) return;
            const normalizedCount = Math.max(0, Number(count) || 0);
            badge.dataset.count = String(normalizedCount);
            if (normalizedCount > 0) {
                badge.textContent = normalizedCount > 99 ? '99+' : normalizedCount;
                badge.style.display = 'inline';
            } else {
                badge.textContent = '0';
                badge.style.display = 'none';
            }
            updateBellBadge();
        }

        async function loadSidebarBadges() {
            if (!currentUser) return;
            try {
                const res = await authFetch('/api/admin/badges');
                if (!res) return;
                const json = await res.json();
                if (json.code === 200 && json.data) {
                    const d = json.data;
                    updateBadge('badge-pending-posts', d.pendingPosts || 0);
                    updateBadge('badge-pending-songs', d.pendingSongs || 0);
                    updateBadge('badge-pending-feedbacks', d.pendingFeedbacks || 0);
                }
                updateDailySongsBadge();
            } catch (err) {
            }
        }
        window.loadSidebarBadges = function() {
            if (window._sidebarBadgeTimer) clearTimeout(window._sidebarBadgeTimer);
            window._sidebarBadgeTimer = setTimeout(loadSidebarBadges, 3000);
        };
        window.refreshSidebarBadgesNow = function() {
            if (window._sidebarBadgeTimer) {
                clearTimeout(window._sidebarBadgeTimer);
                window._sidebarBadgeTimer = null;
            }
            return loadSidebarBadges();
        };

        document.addEventListener('visibilitychange', function() {
            if (!document.hidden) loadSidebarBadges();
        });
        if (document.readyState === 'complete') {
            loadSidebarBadges();
        } else {
            window.addEventListener('load', function() { loadSidebarBadges(); });
        }

        async function loadPosts() {
            const page = postsPage;
            const params = new URLSearchParams({ page, limit: 15 });
            if (postsStatus !== 'all') params.set('status', postsStatus);
            const keyword = postsKeyword;
            if (keyword) params.set('keyword', keyword);
            return loadAdminList('posts', '/api/admin/posts?' + params, 8, function(data) {
                document.getElementById('posts-count').textContent = '共 ' + data.total + ' 条' + (keyword ? '（搜索结果）' : '');
                renderPostsTable(data.posts);
                renderPagination('posts-pagination', page, data.totalPages, function(nextPage) {
                    postsPage = nextPage;
                    loadPosts();
                });
            });
        }

        function searchPosts(clear) {
            const input = document.getElementById('posts-search-input');
            if (clear) input.value = '';
            postsKeyword = input.value.trim();
            postsPage = 1;
            loadPosts();
        }

        function renderPostsTable(posts) {
            const tbody = document.getElementById('posts-tbody');
            if (!posts || posts.length === 0) {
                tbody.innerHTML = '<tr><td colspan="8"><div class="admin-empty"><span class="empty-emoji">📭</span><span>暂无数据</span></div></td></tr>';
                return;
            }
            tbody.innerHTML = posts.map((p, i) => `
                <tr>
                    <td><input type="checkbox" class="post-checkbox" value="${p.id}" data-admin-action="update-post-batch" style="accent-color:#FF6B9D;cursor:pointer;"></td>
                    <td data-label="ID">${Number(p.id) || ''}</td>
                    <td data-label="标题" style="max-width: 200px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(p.title || '无标题')}</td>
                    <td data-label="作者"><span class="post-author-name">${escapeHtml(p.nickname || p.username || '匿名')}</span></td>
                    <td data-label="分类"><span class="tag tag-default">${categoryName(p.category)}</span></td>
                    <td data-label="状态">${statusBadge(p.status)}</td>
                    <td data-label="时间" style="white-space: nowrap; font-size: 0.8rem; color: var(--text-light);">${formatTime(p.created_at)}${p.ip_region ? '<br><span style="color:var(--text-secondary);font-size:0.75rem;">📍 ' + escapeHtml(p.ip_region) + '</span>' : ''}</td>
                    <td data-label="操作">
                        <div class="table-actions">
                            <button class="action-btn action-btn-text" title="查看" data-admin-action="view-post" data-id="${p.id}">👁 查看</button>
                            ${p.status === 'pending' ? `
                                <button class="action-btn action-btn-text btn-approve" title="通过" data-admin-action="admin-action" data-action-name="approvePost" data-id="${p.id}">✓ 通过</button>
                                <button class="action-btn action-btn-text btn-reject" title="拒绝" data-admin-action="admin-action" data-action-name="rejectPost" data-id="${p.id}">✕ 拒绝</button>
                            ` : ''}
                            <button class="action-btn action-btn-text" data-admin-action="toggle-pin" data-id="${p.id}" data-pinned="${p.is_pinned || 0}" title="${p.is_pinned ? '取消置顶' : '置顶'}">${p.is_pinned ? '📌' : '📍'}</button>
                            <button class="action-btn action-btn-text btn-delete" title="删除" data-admin-action="admin-action" data-action-name="deletePost" data-id="${p.id}">🗑 删除</button>
                        </div>
                    </td>
                </tr>
            `).join('');
        }

        function toggleAllPosts(checked) {
            document.querySelectorAll('.post-checkbox').forEach(cb => cb.checked = checked);
            updatePostBatchBtn();
        }

        function updatePostBatchBtn() {
            var ids = Array.from(document.querySelectorAll('.post-checkbox:checked')).map(cb => parseInt(cb.value));
            var btn = document.getElementById('post-batch-approve-btn');
            var count = document.getElementById('post-batch-count');
            var rejectBtn = document.getElementById('post-batch-reject-btn');
            if (ids.length > 0) {
                btn.style.display = 'inline-block';
                rejectBtn.style.display = 'inline-block';
                count.style.display = 'inline-block';
                count.textContent = '已选 ' + ids.length + ' 条';
            } else {
                btn.style.display = 'none';
                rejectBtn.style.display = 'none';
                count.style.display = 'none';
            }
        }

        async function batchPostAction(status) {
            var ids = Array.from(document.querySelectorAll('.post-checkbox:checked')).map(cb => parseInt(cb.value));
            if (ids.length === 0) { showToast('请先选择帖子', 'warning'); return; }
            if (!confirm('确定' + (status === 'approved' ? '通过' : '拒绝') + '选中的 ' + ids.length + ' 条帖子？')) return;
            var reason = '';
            if (status === 'rejected') {
                reason = prompt('请说明这批帖子未通过的原因：');
                if (reason === null) return;
                reason = reason.trim().slice(0, 500);
                if (!reason) { showToast('请填写未通过原因', 'warning'); return; }
            }
            var btn = document.getElementById(status === 'approved' ? 'post-batch-approve-btn' : 'post-batch-reject-btn');
            if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
            try {
                var token = localStorage.getItem("token") || sessionStorage.getItem("token");
                var res = await fetch('/api/admin/posts/batch-status', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
                    body: JSON.stringify({ ids, status, reason })
                });
                var json = await res.json();
                if (json.code === 200) {
                    showToast(json.message, 'success');
                    loadPosts();
                    window.refreshSidebarBadgesNow();
                } else {
                    showToast('操作失败: ' + json.message, 'error');
                }
            } catch(e) {
                showToast('操作失败', 'error');
            } finally {
                if (btn) { btn.disabled = false; btn.style.opacity = '1'; }
            }
        }

        document.querySelectorAll('#panel-posts .filter-btn').forEach(btn => {
            btn.addEventListener('click', function() {
                document.querySelectorAll('#panel-posts .filter-btn').forEach(b => b.classList.remove('active'));
                this.classList.add('active');
                postsStatus = this.dataset.status;
                postsPage = 1;
                loadPosts();
            });
        });

        window.viewPostDetail = async function(postId) {
            try {
                const res = await authFetch('/api/admin/posts/' + postId);
                const json = await res.json();
                if (json.code === 200) {
                    const p = json.data;
                    const images = p.images ? (typeof p.images === 'string' ? JSON.parse(p.images) : p.images) : [];
                    var catColors = { daily:'#10B981', confession:'#F43F5E', help:'#F59E0B', secondhand:'#8B5CF6', club:'#3B82F6', lost_found:'#F97316', poll:'#EC4899', other:'#6B7280' };
                    var catBg = { daily:'#ECFDF5', confession:'#FFF1F2', help:'#FFFBEB', secondhand:'#F5F3FF', club:'#EFF6FF', lost_found:'#FFF7ED', poll:'#FDF2F8', other:'#F3F4F6' };
                    var catName = p.category;
                    var cc = catColors[catName] || '#6B7280';
                    var cb = catBg[catName] || '#F3F4F6';

                    const modalHtml = `
                        <div class="modal-overlay show" id="post-detail-overlay" data-admin-action="close-modal-overlay" data-modal-id="post-detail-modal" style="display:flex;align-items:center;justify-content:center;">
                            <div class="modal admin-post-detail-modal" id="post-detail-modal" style="display:flex;max-width:820px;width:94vw;margin:20px;border:none;border-radius:20px;overflow:hidden;box-shadow:0 25px 60px rgba(0,0,0,0.25);">

                                <!-- 顶部渐变区 -->
                                <div style="background:linear-gradient(135deg,#667eea 0%,#764ba2 100%);padding:32px 36px 26px;position:relative;">
                                    <button class="modal-close" data-admin-action="close-modal" data-modal-id="post-detail-modal" style="position:absolute;top:16px;right:20px;color:rgba(255,255,255,0.7);background:rgba(255,255,255,0.15);border:none;width:32px;height:32px;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:20px;line-height:1;">&times;</button>
                                    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;">
                                        <div style="flex:1;min-width:0;">
                                            <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                                                <span style="background:rgba(255,255,255,0.2);padding:3px 10px;border-radius:12px;font-size:11px;color:rgba(255,255,255,0.9);font-weight:500;"># ${p.id}</span>
                                                ${statusBadge(p.status).replace(/style="/, 'style="background:rgba(255,255,255,0.2);color:#fff;padding:3px 10px;border-radius:12px;font-size:11px;')}
                                            </div>
                                            <h2 style="margin:0;color:#fff;font-size:20px;font-weight:700;line-height:1.4;word-break:break-word;">${escapeHtml(p.title || '无标题')}</h2>
                                        </div>
                                    </div>
                                </div>

                                <div class="modal-body" style="padding:0;max-height:68vh;overflow-y:auto;background:#fff;">

                                    <!-- 元数据行 -->
                                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:1px;background:#f0f0f0;border-bottom:1px solid #f0f0f0;">
                                        <div style="padding:16px 22px;background:#fff;">
                                            <div style="font-size:11px;color:#999;margin-bottom:3px;">👤 作者</div>
                                            <div style="font-size:14px;font-weight:600;color:#333;">${escapeHtml(p.nickname || p.username || '匿名')}</div>
                                        </div>
                                        <div style="padding:14px 18px;background:#fff;">
                                            <div style="font-size:11px;color:#999;margin-bottom:3px;">🏷️ 分类</div>
                                            <span style="display:inline-block;padding:2px 10px;border-radius:10px;font-size:12px;font-weight:600;color:${cc};background:${cb};">${categoryName(p.category)}</span>
                                        </div>
                                        <div style="padding:14px 18px;background:#fff;">
                                            <div style="font-size:11px;color:#999;margin-bottom:3px;">🕒 发布时间</div>
                                            <div style="font-size:13px;color:#555;font-weight:500;">${formatTime(p.created_at)}</div>
                                        </div>
                                        ${p.ip_region ? `
                                        <div style="padding:14px 18px;background:#fff;">
                                            <div style="font-size:11px;color:#999;margin-bottom:3px;">📍 IP归属</div>
                                            <div style="font-size:13px;color:#555;font-weight:500;">${escapeHtml(p.ip_region)}</div>
                                        </div>` : ''}
                                    </div>

                                    <!-- 统计卡片 -->
                                    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px;padding:22px 26px;background:#F9FAFB;border-bottom:1px solid #f0f0f0;">
                                        <div style="text-align:center;background:#fff;padding:12px;border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,0.04);">
                                            <div style="font-size:22px;font-weight:800;color:#F43F5E;">${p.likes_count || 0}</div>
                                            <div style="font-size:11px;color:#999;margin-top:2px;">❤️ 点赞</div>
                                        </div>
                                        <div style="text-align:center;background:#fff;padding:12px;border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,0.04);">
                                            <div style="font-size:22px;font-weight:800;color:#3B82F6;">${p.views || 0}</div>
                                            <div style="font-size:11px;color:#999;margin-top:2px;">👁️ 浏览</div>
                                        </div>
                                        <div style="text-align:center;background:#fff;padding:12px;border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,0.04);">
                                            <div style="font-size:22px;font-weight:800;color:#10B981;">${p.comments_count || 0}</div>
                                            <div style="font-size:11px;color:#999;margin-top:2px;">💬 评论</div>
                                        </div>
                                    </div>

                                    <!-- 内容区 -->
                                    <div style="padding:24px 28px;border-bottom:1px solid #f0f0f0;">
                                        <div style="font-size:13px;font-weight:600;color:#666;margin-bottom:10px;">📄 正文内容</div>
                                        <div style="padding:16px 18px;background:#FAF9FE;border-left:3px solid #667eea;border-radius:8px;font-size:14px;color:#444;line-height:1.8;white-space:pre-wrap;word-break:break-word;">${escapeHtml(p.content || '（无内容）')}</div>
                                    </div>

                                    <!-- 图片区 -->
                                    ${images.length > 0 ? `
                                    <div style="padding:24px 28px;border-bottom:1px solid #f0f0f0;">
                                        <div style="font-size:13px;font-weight:600;color:#666;margin-bottom:10px;">🖼️ 图片（${images.length}张）</div>
                                        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px;">
                                            ${images.map(function(img,idx) { var safeImg = escapeHtml(img); return '<div class="admin-detail-image-tile" data-admin-action="open-image" data-url="' + safeImg + '" style="border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);cursor:pointer;transition:transform 0.2s,box-shadow 0.2s;position:relative;"><img src="' + safeImg + '" style="width:100%;height:200px;object-fit:cover;display:block;" alt="图片' + (idx+1) + '"><div style="position:absolute;bottom:0;left:0;right:0;background:linear-gradient(transparent,rgba(0,0,0,0.5));padding:6px 10px;text-align:right;font-size:11px;color:rgba(255,255,255,0.8);">🔍</div></div>'; }).join('')}
                                        </div>
                                    </div>` : ''}

                                    <!-- 操作按钮 -->
                                    <div style="padding:22px 26px;display:flex;gap:12px;flex-wrap:wrap;${p.status === 'pending' ? '' : 'justify-content:flex-end;'}">
                                        ${p.status === 'pending' ? `
                                            <button class="admin-detail-approve-btn" style="flex:1;min-width:100px;padding:10px 20px;border-radius:12px;font-weight:600;border:none;cursor:pointer;background:linear-gradient(135deg,#10B981,#059669);color:#fff;font-size:14px;transition:transform 0.15s,box-shadow 0.15s;" data-admin-action="admin-action-close-modal" data-action-name="approvePost" data-id="${p.id}" data-modal-id="post-detail-modal">✓ 通过审核</button>
                                            <button class="admin-detail-reject-btn" style="flex:1;min-width:100px;padding:10px 20px;border-radius:12px;font-weight:600;border:1.5px solid #FCA5A5;cursor:pointer;background:#fff;color:#DC2626;font-size:14px;transition:all 0.15s;" data-admin-action="admin-action-close-modal" data-action-name="rejectPost" data-id="${p.id}" data-modal-id="post-detail-modal">✕ 拒绝</button>
                                        ` : ''}
                                        <button class="admin-detail-close-btn" style="padding:10px 22px;border-radius:12px;font-weight:500;border:1px solid #e0e0e0;cursor:pointer;background:#fff;color:#666;font-size:13px;transition:all 0.15s;" data-admin-action="close-modal" data-modal-id="post-detail-modal">关闭</button>
                                    </div>

                                </div>
                            </div>
                        </div>
                    `;

                    document.body.insertAdjacentHTML('beforeend', modalHtml);
                } else {
                    showToast(json.message || '加载帖子详情失败', 'error');
                }
            } catch (err) {
                showToast('加载帖子详情失败', 'error');
            }
        }

        function renderSongDetailModalFast(song, state) {
            const s = song || {};
            const songId = s.id || '';
            let bodyHtml = '';

            if (state === 'loading') {
                bodyHtml = '<div style="display:flex;align-items:center;gap:12px;padding:28px 4px;color:var(--text-secondary);"><span class="loading"></span><span>正在加载点歌详情…</span></div>';
            } else if (state === 'error') {
                bodyHtml = '<div style="padding:28px 4px;color:var(--text-secondary);">暂时无法加载详情，请稍后重试。</div>';
            } else {
                bodyHtml = `
                    <div style="margin-bottom: 16px;"><strong>歌曲：</strong>${escapeHtml(s.song_name || '-')}</div>
                    <div style="margin-bottom: 16px;"><strong>歌手：</strong>${escapeHtml(s.artist || '-')}</div>
                    <div style="margin-bottom: 16px;"><strong>状态：</strong>${statusBadge(s.status)}</div>
                    <div style="margin-bottom: 16px;"><strong>点歌人：</strong>${escapeHtml(s.nickname || s.username || '匿名')}</div>
                    <div style="margin-bottom: 16px;"><strong>预约播放：</strong><span class="tag tag-purple">${escapeHtml(formatSongSchedule(s))}</span></div>
                    <div style="margin-bottom: 16px;"><strong>播放时段：</strong>${escapeHtml(s.slot_name || '-')}</div>
                    <div style="margin-bottom: 16px;"><strong>点歌时间：</strong>${formatTime(s.created_at)}</div>
                    <div style="margin-bottom: 16px;"><strong>当前排队（待审／待播）：</strong>${renderSongQueueBadge(s) || '—'}</div>
                    ${s.message ? `<div style="margin-bottom: 16px;"><strong>留言：</strong><div style="margin-top: 8px; padding: 12px; background: var(--bg-section); border-radius: 8px;">${escapeHtml(s.message)}</div></div>` : ''}
                    ${s.status === 'rejected' && s.reject_reason ? `<div style="margin-bottom: 16px;"><strong>拒绝理由：</strong><div style="margin-top: 8px; padding: 12px; background: #FEF3C7; color: #92400E; border-radius: 8px;">${escapeHtml(s.reject_reason)}</div></div>` : ''}
                    ${s.status === 'pending' ? `<div style="margin-top: 20px; display: flex; gap: 12px;"><button class="btn btn-primary" data-admin-action="open-song-approval" data-id="${s.id}">✓ 选择时段并通过</button><button class="btn btn-ghost" style="color: #DC2626;" data-admin-action="admin-action-close-modal" data-action-name="rejectSong" data-id="${s.id}" data-modal-id="song-detail-modal">✕ 拒绝</button></div>` : ''}
                    ${s.status === 'approved' ? `<div style="margin-top: 20px; display: flex; flex-wrap: wrap; gap: 10px;"><button class="btn btn-ghost" style="color: #DC2626;" data-admin-action="admin-action-close-modal" data-action-name="rejectSong" data-id="${s.id}" data-modal-id="song-detail-modal">打回并通知</button><button class="btn btn-ghost" data-admin-action="admin-action-close-modal" data-action-name="playSong" data-id="${s.id}" data-modal-id="song-detail-modal">标记已播放</button></div>` : ''}
                `;
            }

            let overlay = document.getElementById('song-detail-overlay');
            if (!overlay) {
                document.body.insertAdjacentHTML('beforeend', `
                    <div class="modal-overlay show" id="song-detail-overlay" data-admin-action="close-modal-overlay" data-modal-id="song-detail-modal">
                        <div class="modal" id="song-detail-modal" style="display: flex; max-width: 600px;">
                            <div class="modal-header"><h3 id="song-detail-title"></h3><button class="modal-close" data-admin-action="close-modal" data-modal-id="song-detail-modal">&times;</button></div>
                            <div class="modal-body" id="song-detail-body" style="max-height: 70vh; overflow-y: auto;"></div>
                        </div>
                    </div>
                `);
                overlay = document.getElementById('song-detail-overlay');
            }
            overlay.dataset.songId = String(songId);
            document.getElementById('song-detail-title').textContent = '🎵 点歌详情 #' + songId;
            document.getElementById('song-detail-body').innerHTML = bodyHtml;
        }

        window.viewSongDetail = async function(songId) {
            const key = String(songId);
            const cached = songDetailCache[key];
            renderSongDetailModalFast(cached || { id: songId }, cached ? 'ready' : 'loading');

            if (songDetailRequests[key]) return songDetailRequests[key];
            songDetailRequests[key] = (async function() {
                try {
                    const res = await authFetch('/api/admin/songs/' + encodeURIComponent(songId));
                    if (!res) return;
                    const json = await res.json();
                    if (json.code !== 200 || !json.data) {
                        if (!cached && document.getElementById('song-detail-overlay')?.dataset.songId === key) {
                            renderSongDetailModalFast({ id: songId }, 'error');
                        }
                        showToast(json.message || '加载点歌详情失败', 'error');
                        return;
                    }
                    songDetailCache[key] = Object.assign({}, songDetailCache[key] || {}, json.data);
                    const currentOverlay = document.getElementById('song-detail-overlay');
                    if (currentOverlay && currentOverlay.dataset.songId === key) {
                        renderSongDetailModalFast(songDetailCache[key], 'ready');
                    }
                } catch (err) {
                    if (!cached && document.getElementById('song-detail-overlay')?.dataset.songId === key) {
                        renderSongDetailModalFast({ id: songId }, 'error');
                    }
                    showToast('加载点歌详情失败', 'error');
                } finally {
                    delete songDetailRequests[key];
                }
            })();
            return songDetailRequests[key];
        };

        window.togglePin = async function(postId, isPinned) {
          if (!confirm(isPinned ? '确定取消置顶？' : '确定置顶该帖子？')) return;
          try {
            const res = await authFetch('/api/admin/posts/' + postId + '/pin', { method: 'PUT' });
            if (!res) return;
            const data = await res.json();
            if (data.code === 200) {
              showToast(data.message, 'success');
              loadPosts();
            } else {
              showToast(data.message || '操作失败', 'error');
            }
          } catch (e) {
            console.error('置顶操作失败:', e);
            showToast('操作失败', 'error');
          }
        }

        let usersPageSize = 50;
        let usersSearchKeyword = '';
        let usersRoleFilter = 'all';

        async function loadUsers() {
            const page = usersPage;
            const keyword = usersSearchKeyword;
            const role = usersRoleFilter;
            const params = new URLSearchParams({ page, limit: usersPageSize });
            if (keyword) params.set('search', keyword);
            if (role !== 'all') params.set('role', role);
            return loadAdminList('users', '/api/admin/users?' + params, 9, function(data) {
                const filterLabels = [];
                if (keyword) filterLabels.push('搜索结果');
                if (role !== 'all') filterLabels.push(ROLE_NAMES[role] || '身份筛选');
                document.getElementById('users-count').textContent = filterLabels.length
                    ? `共 ${data.total} 人（${filterLabels.join(' · ')}）` : '共 ' + data.total + ' 人';
                renderUsersTable(data.users);
                renderPagination('users-pagination', page, data.totalPages, function(nextPage) {
                    usersPage = nextPage;
                    loadUsers();
                });
            });
        }

        function searchUsers() {
            const keyword = document.getElementById('users-search-input').value.trim();
            usersSearchKeyword = keyword;
            usersPage = 1;
            loadUsers();
        }
        window.searchUsers = searchUsers;

        function changeUsersRoleFilter(role) {
            usersRoleFilter = Object.prototype.hasOwnProperty.call(ROLE_NAMES, role) ? role : 'all';
            usersPage = 1;
            loadUsers();
        }
        window.changeUsersRoleFilter = changeUsersRoleFilter;

        function changeUsersPageSize(size) {
            usersPageSize = parseInt(size);
            usersPage = 1;
            loadUsers();
        }

        function renderUsersTable(users) {
            const tbody = document.getElementById('users-tbody');
            if (!users || users.length === 0) {
                tbody.innerHTML = '<tr><td colspan="9"><div class="admin-empty"><span class="empty-emoji">📭</span><span>暂无数据</span></div></td></tr>';
                return;
            }
            const isSuperAdmin = currentUser && currentUser.role === 'super_admin';
            tbody.innerHTML = users.map(u => {
                const isActive = u.status === 1 || u.status === 'active';
                const roleText = ROLE_NAMES[u.role] || '普通用户';
                const roleTag = ROLE_TAG_CLASSES[u.role] || 'tag-default';
                function fmtLogin(t) {
                    if (!t) return '<span style="color:var(--text-light);font-size:0.78rem;">—</span>';
                    return '<span style="font-size:0.78rem;white-space:nowrap;">' + formatTime(t) + '</span>';
                }
                let roleSelectHtml = '';
                if (isSuperAdmin && u.id !== currentUser.id) {
                    const roleOptions = ['user', 'reviewer', 'radio_admin', 'admin', 'super_admin'].map(r =>
                        `<option value="${r}" ${u.role === r ? 'selected' : ''}>${ROLE_NAMES[r]}</option>`
                    ).join('');
                    roleSelectHtml = `
                        <select class="role-select" data-admin-action="change-role" data-id="${u.id}" title="修改角色">
                            ${roleOptions}
                        </select>
                    `;
                }
                return `
                <tr>
                    <td>${u.id}</td>
                    <td>${escapeHtml(u.username)}</td>
                    <td>${escapeHtml(u.nickname || '-')}</td>
                    <td style="font-size:0.8rem;color:var(--text-light);">${u.has_email ? '已绑定' : '未绑定'}</td>
                    <td><span class="tag ${roleTag}">${roleText}</span></td>
                    <td>${isActive ? statusBadge('active') : statusBadge('disabled')}</td>
                    <td style="white-space: nowrap; font-size: 0.8rem; color: var(--text-light);">
                      <div>${formatTime(u.created_at)}</div>
                      <span>${escapeHtml(u.last_login_region || '')}</span>
                    </td>
                    <td style="white-space: nowrap;">${fmtLogin(u.last_login_at)}</td>
                    <td>
                        <div class="table-actions">
                            ${isActive ?
                                `<button class="action-btn action-btn-text btn-disable" title="封禁" data-admin-action="ban-user" data-id="${u.id}" data-name="${escapeHtml(u.nickname || u.username)}">🔒 封禁</button>` :
                                `<button class="action-btn action-btn-text btn-enable" title="启用" data-admin-action="admin-action" data-action-name="enableUser" data-id="${u.id}">🔓 解封</button>`
                            }
                            ${isSuperAdmin && u.id !== currentUser.id ? `
                                <button class="action-btn action-btn-text" title="一键登录" data-admin-action="login-as-user" data-id="${u.id}" data-name="${escapeHtml(u.nickname || u.username)}">🔑 登录</button>
                                <button class="action-btn action-btn-text btn-play" title="重置密码" data-admin-action="reset-user-password" data-id="${u.id}" data-name="${escapeHtml(u.username)}">🔑 改密</button>
                                <button class="action-btn action-btn-text btn-delete" title="删除用户" data-admin-action="delete-user" data-id="${u.id}" data-name="${escapeHtml(u.username)}">🗑 删除</button>
                            ` : ''}
                            ${isSuperAdmin ? `
                                <button class="action-btn action-btn-text" data-admin-action="viewer-profile" data-id="${u.id}">详情</button>
                                <button class="action-btn action-btn-text btn-primary" title="设置头衔" data-admin-action="user-title" data-id="${u.id}" data-name="${escapeHtml(u.nickname || u.username)}">🏷 头衔</button>
                            ` : ''}
                            ${roleSelectHtml}
                        </div>
                    </td>
                </tr>
            `}).join('');
        }

        window.loginAsUser = async function(userId, userName) {
            if (!confirm('确定要登录到「' + userName + '」的账号吗？')) return;
            var res = await authFetch('/api/admin/login-as-user', {
                method: 'POST',
                body: JSON.stringify({ user_id: userId })
            });
            if (!res) return;
            var data = await res.json();
            if (data.code === 200) {
                localStorage.setItem('token', data.data.token);
                localStorage.setItem('user', JSON.stringify(data.data.user));
                showToast('✅ 已登录到 ' + userName + ' 的账号，即将跳转...', 'success');
                setTimeout(function() { window.location.href = '/'; }, 1000);
            } else {
                showToast('❌ ' + (data.message || '登录失败'), 'error');
            }
        };

        window.deleteUser = function(userId, username) {
            if (!confirm('确定要删除用户「' + username + '」吗？\n该用户的所有帖子和点歌记录也将被删除，此操作不可撤销！')) return;
            authFetch('/api/admin/users/' + userId, { method: 'DELETE' })
                .then(r => r.json())
                .then(json => {
                    if (json.code === 200) {
                        showToast('用户已删除', 'success');
                        recordLog('deleteUser', userId, '删除用户: ' + username);
                        loadUsers();
                    } else {
                        showToast(json.message || '删除失败', 'error');
                    }
                })
                .catch(() => showToast('删除失败', 'error'));
        };

        window.resetUserPassword = function(userId, username) {
            const newPwd = prompt('请为用户「' + username + '」设置新密码（至少15个字符）：');
            if (!newPwd) return;
            if ([...newPwd].length < 15) {
                showToast('密码至少需要15个字符', 'warning');
                return;
            }
            authFetch('/api/admin/users/' + userId + '/password', {
                method: 'PUT',
                body: JSON.stringify({ new_password: newPwd })
            })
                .then(r => r.json())
                .then(json => {
                    if (json.code === 200) {
                        showToast('密码已重置', 'success');
                        recordLog('resetPassword', userId, '重置用户密码: ' + username);
                    } else {
                        showToast(json.message || '重置失败', 'error');
                    }
                })
                .catch(() => showToast('重置失败', 'error'));
        };

        async function loadSongs() {
            if (songsStatus === 'trash') return loadSongTrash();
            const page = songsPage;
            const pageSize = document.getElementById('songs-page-size')?.value || 50;
            const params = new URLSearchParams({ page, limit: pageSize });
            if (songsStatus !== 'all') params.set('status', songsStatus);
            if (songsKeyword) params.set('keyword', songsKeyword);
            if (songsSort && songsSort !== 'default') params.set('sort', songsSort);
            return loadAdminList('songs', '/api/admin/songs?' + params, 7, function(data) {
                document.getElementById('songs-count').textContent = '共 ' + data.total + ' 条';
                renderSongsTable(data.songs);
                renderPagination('songs-pagination', page, data.totalPages, function(nextPage) {
                    songsPage = nextPage;
                    loadSongs();
                });
            });
        }

        function searchSongs() {
            songsKeyword = document.getElementById('songs-search-input')?.value.trim() || '';
            songsPage = 1;
            loadSongs();
        }

        function filterSongsBtn(btn) {
            const nextStatus = btn && btn.dataset ? btn.dataset.status : 'all';
            if (!btn || (songsStatus === nextStatus && btn.classList.contains('active'))) return;
            document.querySelectorAll('#panel-songs .filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            songsStatus = nextStatus;
            document.getElementById('panel-songs')?.classList.toggle('song-trash-mode', songsStatus === 'trash');
            songsPage = 1;
            loadSongs();
        }
        window.filterSongsBtn = filterSongsBtn;

        function getSongRejectReasonTemplates() {
            return songRejectReasons.length > 0 ? songRejectReasons.slice(0, 20) : DEFAULT_SONG_REJECT_REASONS.slice();
        }

        async function saveSongRejectReasonTemplates(reasons, message) {
            var normalized = reasons.map(function(reason) { return String(reason || '').trim(); }).filter(Boolean).slice(0, 20);
            if (normalized.length === 0) {
                showToast('至少保留一个拒绝理由预设', 'error');
                return false;
            }
            try {
                var res = await authFetch('/api/admin/song-reject-reasons', {
                    method: 'PUT',
                    body: JSON.stringify({ reasons: normalized })
                });
                if (!res) return false;
                var json = await res.json();
                if (json.code !== 200) {
                    showToast(json.message || '保存拒绝理由失败', 'error');
                    return false;
                }
                songRejectReasons = (json.data && json.data.song_reject_reasons) || normalized;
                renderSongRejectReasonEditor();
                showToast(message || '拒绝理由预设已保存', 'success');
                return true;
            } catch (err) {
                showToast('保存拒绝理由失败', 'error');
                return false;
            }
        }

        function formatSongSchedule(song) {
            const date = song && song.play_date ? String(song.play_date).split('T')[0] : '';
            const start = song && song.start_time ? String(song.start_time).slice(0, 5) : '';
            const end = song && song.end_time ? String(song.end_time).slice(0, 5) : '';
            const range = start && end ? start + '–' + end : (start || end);
            if (date && range) return date + ' ' + range;
            return date || range || '未选择播放时间';
        }

        function formatSongRequestTime(value) {
            const time = formatTime(value);
            return time === '-' ? time : time.slice(5);
        }

        function renderSongQueueBadge(song) {
            if (!song.queue_position) return '';
            return `<span class="song-queue-badge" title="待审和待播点歌按提交先后排序">第 ${song.queue_position} 首 / 共 ${song.queue_total} 首</span>`;
        }

        function renderSongRejectReasonEditor() {
            var container = document.getElementById('song-reject-reason-list');
            if (!container) return;
            container.innerHTML = '';
            getSongRejectReasonTemplates().forEach(function(reason, index) {
                var item = document.createElement('div');
                item.className = 'song-reject-reason-item';

                var head = document.createElement('div');
                head.className = 'song-reject-reason-head';

                var label = document.createElement('div');
                label.className = 'song-reject-reason-label';

                var number = document.createElement('span');
                number.className = 'song-reject-reason-index';
                number.textContent = String(index + 1).padStart(2, '0');

                var labelText = document.createElement('div');
                var title = document.createElement('strong');
                title.textContent = '预设 ' + (index + 1);
                var note = document.createElement('span');
                note.textContent = '审核时可直接选择';
                labelText.append(title, note);
                label.append(number, labelText);

                var actions = document.createElement('div');
                actions.className = 'song-reject-reason-actions';

                var input = document.createElement('textarea');
                input.className = 'song-reject-reason-input';
                input.rows = 2;
                input.maxLength = 500;
                input.value = reason;
                input.setAttribute('aria-label', '第' + (index + 1) + '条打回理由');

                var save = document.createElement('button');
                save.type = 'button';
                save.className = 'song-reject-reason-action';
                save.textContent = '保存修改';
                save.onclick = async function() {
                    var nextReason = input.value.trim();
                    if (!nextReason) { showToast('理由不能为空', 'error'); return; }
                    var next = getSongRejectReasonTemplates();
                    next[index] = nextReason;
                    await saveSongRejectReasonTemplates(next, '第' + (index + 1) + '条预设已保存');
                };

                var remove = document.createElement('button');
                remove.type = 'button';
                remove.className = 'song-reject-reason-action delete';
                remove.textContent = '删除预设';
                remove.onclick = async function() {
                    var next = getSongRejectReasonTemplates();
                    if (next.length <= 1) { showToast('至少保留一条打回理由', 'error'); return; }
                    next.splice(index, 1);
                    await saveSongRejectReasonTemplates(next, '已删除该预设');
                };
                actions.append(save, remove);
                head.append(label, actions);
                item.append(head, input);
                container.appendChild(item);
            });
        }

        async function loadSongRejectReasonTemplates() {
            try {
                var res = await authFetch('/api/admin/song-reject-reasons');
                if (!res) return;
                var json = await res.json();
                if (json.code === 200 && json.data && Array.isArray(json.data.song_reject_reasons)) {
                    songRejectReasons = json.data.song_reject_reasons.slice(0, 20);
                }
            } catch (err) {
            }
            renderSongRejectReasonEditor();
        }

        async function addSongRejectReasonTemplate() {
            var input = document.getElementById('song-reject-reason-new');
            var reason = input && input.value.trim();
            if (!reason) { showToast('请先写一条打回理由', 'error'); return; }
            var next = getSongRejectReasonTemplates();
            if (next.some(function(item) { return item === reason; })) { showToast('这条理由已经在预设里了', 'info'); return; }
            if (next.length >= 20) { showToast('最多保存 20 条预设', 'error'); return; }
            next.push(reason);
            if (await saveSongRejectReasonTemplates(next, '已新增打回理由预设')) input.value = '';
        }
        window.addSongRejectReasonTemplate = addSongRejectReasonTemplate;

        function chooseSongRejectReason() {
            var reasons = getSongRejectReasonTemplates();
            return new Promise(function(resolve) {
                var old = document.getElementById('song-reject-reason-modal');
                if (old) old.remove();

                var overlay = document.createElement('div');
                overlay.className = 'modal-overlay show';
                overlay.id = 'song-reject-reason-modal';
                overlay.style.zIndex = '100001';
                overlay.innerHTML = `
                    <div class="modal song-reject-modal" style="display:flex;width:100%;">
                        <div class="modal-header song-reject-modal-header">
                            <div>
                                <span class="song-reject-modal-kicker">点歌审核</span>
                                <h3>拒绝点歌</h3>
                            </div>
                            <button type="button" class="modal-close song-reject-modal-close" id="song-reject-cancel" aria-label="关闭拒绝点歌弹窗" title="关闭">&times;</button>
                        </div>
                        <div class="modal-body song-reject-modal-body">
                            <p class="song-reject-modal-intro">选择常用理由后仍可直接修改；确认后会把最终内容发送到同学的邮箱。</p>
                            <div class="song-reject-modal-field">
                                <div class="song-reject-modal-label-row">
                                    <label for="song-reject-preset">常用理由预设</label>
                                    <span class="song-reject-modal-label-note">选择后可继续编辑</span>
                                </div>
                                <select id="song-reject-preset" class="song-reject-preset-select"><option value="">不使用预设，手动填写</option></select>
                            </div>
                            <div class="song-reject-modal-field">
                                <div class="song-reject-modal-label-row">
                                    <label for="song-reject-reason-input">发送给同学的理由</label>
                                    <span class="song-reject-modal-label-note">最多 500 字</span>
                                </div>
                                <textarea id="song-reject-reason-input" class="song-reject-reason-textarea" maxlength="500" rows="4" placeholder="请清楚说明本次无法通过的原因"></textarea>
                            </div>
                            <div class="song-reject-preset-actions">
                                <button type="button" class="btn song-reject-preset-action" id="song-reject-update-preset">保存到当前预设</button>
                                <button type="button" class="btn song-reject-preset-action primary" id="song-reject-save-preset">另存为新预设</button>
                            </div>
                            <p class="song-reject-preset-footnote">保存预设不会拒绝当前点歌；点击下方“确认拒绝并通知”后才会执行审核。</p>
                        </div>
                        <div class="modal-footer song-reject-modal-footer" style="display:flex;gap:8px;justify-content:flex-end;">
                            <button type="button" class="btn btn-ghost" id="song-reject-cancel-footer">取消</button>
                            <button type="button" class="btn btn-danger" id="song-reject-confirm">确认拒绝并通知</button>
                        </div>
                    </div>`;
                document.body.appendChild(overlay);

                var select = document.getElementById('song-reject-preset');
                var textarea = document.getElementById('song-reject-reason-input');
                var updateBtn = document.getElementById('song-reject-update-preset');
                var selectedIndex = reasons.length > 0 ? 0 : -1;
                reasons.forEach(function(reason, index) {
                    var option = document.createElement('option');
                    option.value = String(index);
                    option.textContent = reason;
                    select.appendChild(option);
                });
                if (selectedIndex >= 0) {
                    select.value = String(selectedIndex);
                    textarea.value = reasons[selectedIndex];
                }

                function updatePresetButton() {
                    updateBtn.disabled = selectedIndex < 0;
                    updateBtn.style.opacity = selectedIndex < 0 ? '0.5' : '1';
                }
                function close(value) {
                    overlay.remove();
                    resolve(value);
                }
                select.addEventListener('change', function() {
                    selectedIndex = this.value === '' ? -1 : parseInt(this.value, 10);
                    textarea.value = selectedIndex >= 0 ? reasons[selectedIndex] : '';
                    updatePresetButton();
                });
                document.getElementById('song-reject-cancel').onclick = function() { close(null); };
                document.getElementById('song-reject-cancel-footer').onclick = function() { close(null); };
                overlay.addEventListener('click', function(event) { if (event.target === overlay) close(null); });
                updatePresetButton();

                document.getElementById('song-reject-save-preset').onclick = async function() {
                    var reason = textarea.value.trim();
                    if (!reason) { showToast('请先填写理由', 'error'); return; }
                    var next = reasons.slice();
                    if (next.some(function(item) { return item === reason; })) { showToast('该理由已经存在', 'info'); return; }
                    next.push(reason);
                    var saved = await saveSongRejectReasonTemplates(next, '已保存为新的拒绝理由预设');
                    if (saved) {
                        reasons = songRejectReasons.slice();
                        select.innerHTML = '<option value="">自定义理由</option>';
                        reasons.forEach(function(item, index) {
                            var option = document.createElement('option');
                            option.value = String(index);
                            option.textContent = item;
                            select.appendChild(option);
                        });
                        selectedIndex = reasons.length - 1;
                        select.value = String(selectedIndex);
                        textarea.value = reason;
                        updatePresetButton();
                    }
                };
                updateBtn.onclick = async function() {
                    if (selectedIndex < 0) return;
                    var reason = textarea.value.trim();
                    if (!reason) { showToast('请先填写理由', 'error'); return; }
                    var next = reasons.slice();
                    next[selectedIndex] = reason;
                    var saved = await saveSongRejectReasonTemplates(next, '当前拒绝理由预设已更新');
                    if (saved) {
                        reasons = songRejectReasons.slice();
                        select.options[selectedIndex].textContent = reason;
                    }
                };
                document.getElementById('song-reject-confirm').onclick = function() {
                    var reason = textarea.value.trim();
                    if (!reason) { showToast('请填写或选择拒绝理由', 'error'); return; }
                    close(reason);
                };
                textarea.focus();
            });
        }

        var dailySongsPage = 1;
        var dailySongsStatus = '';
        var dailySongsCandidateState = 'active';
        var dailySongsPageSize = 20;
        var dailySongsTotal = 0;
        var dailySongsTotalPages = 1;

        async function loadDailySongs(page) {
            if (page) dailySongsPage = page;
            const tbody = document.getElementById('daily-songs-tbody');
            if (!tbody) return;
            tbody.innerHTML = '<tr><td colspan="3"><div class="loading-text"><span class="loading-spinner"></span>加载中...</div></td></tr>';

            const keyword = document.getElementById('dailySongsKeyword')?.value || '';
            const status = dailySongsStatus;
            const pageSizeInput = document.getElementById('dailySongsPageSize');
            dailySongsPageSize = Math.min(100, Math.max(10, parseInt(pageSizeInput?.value, 10) || 20));
            const candidateQuery = dailySongsCandidateState === 'hidden'
                ? '&candidate_state=hidden'
                : '&candidate=1';

            try {
                const res = await authFetch('/api/admin/daily-songs?page=' + dailySongsPage + '&limit=' + dailySongsPageSize + '&status=' + status + candidateQuery + '&keyword=' + encodeURIComponent(keyword));
                if (!res) return;
                const json = await res.json();
                if (json.code === 200) {
                    const songs = json.data.songs || [];
                    dailySongsTotal = Number(json.data.total) || 0;
                    dailySongsTotalPages = json.data.totalPages || 1;
                    renderDailySongsTable(songs, dailySongsTotal);
                    renderPagination('daily-songs-pagination', dailySongsPage, dailySongsTotalPages, loadDailySongs);
                } else {
                    tbody.innerHTML = '<tr><td colspan="3" class="admin-empty"><span>加载失败</span></td></tr>';
                }
            } catch (e) {
                console.error('[每日推歌] 加载失败:', e);
                tbody.innerHTML = '<tr><td colspan="3" class="admin-empty"><span>网络错误</span></td></tr>';
            }
        }
        window.loadDailySongs = loadDailySongs;

        function openAddDailySongModal() {
            document.getElementById('addSongName').value = '';
            document.getElementById('addSongArtist').value = '';
            document.getElementById('addSongToWhom').value = '';
            document.getElementById('addSongMessage').value = '';
            document.getElementById('addDailySongModal').style.display = 'flex';
        }
        window.openAddDailySongModal = openAddDailySongModal;

        function closeAddDailySongModal() {
            document.getElementById('addDailySongModal').style.display = 'none';
        }
        window.closeAddDailySongModal = closeAddDailySongModal;

        async function saveDailySong() {
            var songName = document.getElementById('addSongName').value.trim();
            var artist = document.getElementById('addSongArtist').value.trim();
            var toWhom = document.getElementById('addSongToWhom').value.trim();
            var message = document.getElementById('addSongMessage').value.trim();

            if (!songName) {
                showToast('请填写歌曲名', 'error');
                return;
            }
            if (!artist) {
                showToast('请填写歌手', 'error');
                return;
            }

            try {
                var res = await authFetch('/api/admin/daily-songs', {
                    method: 'POST',
                    body: JSON.stringify({ song_name: songName, artist: artist, to_whom: toWhom, message: message })
                });
                var json = await res.json();
                if (json.code === 200) {
                    showToast('添加成功', 'success');
                    closeAddDailySongModal();
                    loadDailySongs(1);
                } else {
                    showToast(json.message || '添加失败', 'error');
                }
            } catch (e) {
                showToast('网络错误', 'error');
            }
        }
        window.saveDailySong = saveDailySong;

        function filterDailySongs(btn) {
            document.querySelectorAll('#panel-daily-songs .filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            dailySongsStatus = btn.dataset.status || '';
            dailySongsCandidateState = btn.dataset.candidateState || 'active';
            dailySongsPage = 1;
            loadDailySongs();
        }
        window.filterDailySongs = filterDailySongs;

        function renderDailySongsTable(songs, total) {
            const tbody = document.getElementById('daily-songs-tbody');
            if (!tbody) return;
            renderDailySongsSummary(total, songs ? songs.length : 0);
            if (!songs || songs.length === 0) {
                tbody.innerHTML = '<tr><td colspan="3" class="admin-empty"><div class="admin-empty"><span class="empty-emoji">🎵</span><span>暂无数据</span></div></td></tr>';
                return;
            }
            tbody.innerHTML = songs.map(s => {
                var sourceTag = s.source === 'wechat' ? '<span class="song-tag-wechat">📱 微信</span>' : '<span class="song-tag-manual">✏️ 手动</span>';
                var statusTag = s.status === 'published' ? '<span class="song-tag-published">已发布</span>' : '<span class="song-tag-pending">未发布</span>';
                var hiddenTag = s.candidate_hidden_at ? '<span class="song-tag-hidden">已移出候选</span>' : '';
                var publishBtn = s.status === 'published'
                    ? '<span class="song-status-note song-published-hint">已同步，无需再次推送 · 三天内可在公众号页复用</span>'
                    : '<span class="song-status-note song-pending-hint">待在公众号页统一推送</span>';
                var actionClass = 'song-cell-actions' + (s.status === 'published' || s.status === 'pending' ? ' has-status-note' : '');
                var introText = s.intro || '';
                if (introText.startsWith('{')) {
                    try { var p = JSON.parse(introText); introText = p.intro || ''; } catch(e) {}
                }
                introText = introText.replace(/【介绍】/g, '').replace(/【歌词】/g, '').trim();
                var introLine = introText ? escapeHtml(introText.substring(0, 60)) + (introText.length > 60 ? '...' : '') : '';
                var tagsHtml = sourceTag + statusTag + hiddenTag;
                if (s.lyrics) tagsHtml += '<span class="song-tag-lyrics">📝 歌词</span>';
                if (s.song_info) tagsHtml += '<span class="song-tag-info">ℹ️ 信息</span>';

                return `<tr class="song-row" data-song-id="${s.id}" data-song-status="${s.status}" data-admin-action="toggle-song-checkbox" data-id="${s.id}" style="cursor:pointer;">
                    <td data-admin-action="stop-propagation"><input type="checkbox" class="daily-song-checkbox" value="${s.id}" data-admin-action="update-daily-song-batch"></td>
                    <td>
                        <div class="song-cell-main">
                            <div class="song-cell-name">${escapeHtml(s.song_name || '')}</div>
                            <div class="song-cell-artist">${escapeHtml(s.artist || '未知歌手')}</div>
                            <div class="song-cell-meta">👤 ${escapeHtml(s.submitter || '匿名')}</div>
                            ${introLine ? '<div class="song-cell-intro">' + introLine + '</div>' : ''}
                            <div class="song-cell-tags">${tagsHtml}</div>
                        </div>
                    </td>
                    <td data-admin-action="stop-propagation">
                        <div class="${actionClass}">
                            ${publishBtn}
                            <button class="song-action-btn song-action-edit" data-admin-action="open-song-intro-editor" data-id="${s.id}">编辑全部</button>
                            <button class="song-action-btn song-action-delete" data-admin-action="delete-daily-song" data-id="${s.id}">删除</button>
                        </div>
                    </td>
                </tr>`;
            }).join('');
        }

        function renderDailySongsSummary(total, shown) {
            const summary = document.getElementById('daily-song-list-summary');
            if (!summary) return;
            const label = dailySongsCandidateState === 'hidden' ? '已移出候选' : '公众号候选';
            summary.textContent = label + '共 ' + (Number(total) || 0) + ' 首，本页显示 ' + (Number(shown) || 0) + ' 首';
        }

        function changeDailySongsPageSize(size) {
            dailySongsPageSize = Math.min(100, Math.max(10, parseInt(size, 10) || 20));
            dailySongsPage = 1;
            loadDailySongs();
        }
        window.changeDailySongsPageSize = changeDailySongsPageSize;

        async function updateDailySongsBadge() {
            if (!currentUser || currentUser.role !== 'super_admin') return;
            try {
                const res = await authFetch('/api/admin/daily-songs?status=pending&candidate=1&limit=1');
                const json = await res.json();
                const badge = document.getElementById('badge-daily-songs');
                if (badge && json.code === 200 && json.data?.total > 0) {
                    badge.textContent = json.data.total;
                    badge.style.display = 'inline-flex';
                } else if (badge) {
                    badge.style.display = 'none';
                }
            } catch (e) {}
        }
        window.updateDailySongsBadge = updateDailySongsBadge;

        function toggleAllDailySongs(checked) {
            document.querySelectorAll('.daily-song-checkbox').forEach(cb => cb.checked = checked);
            updateDailySongBatchBtn();
        }
        window.toggleAllDailySongs = toggleAllDailySongs;

        function toggleSongCheckbox(songId, event) {
            var row = event.target && event.target.closest ? event.target.closest('.song-row') : null;
            var cb = row ? row.querySelector('.daily-song-checkbox') : document.querySelector('.song-row[data-song-id="' + songId + '"] .daily-song-checkbox');
            if (cb) {
                cb.checked = !cb.checked;
                updateDailySongBatchBtn();
            }
        }
        window.toggleSongCheckbox = toggleSongCheckbox;

        function updateDailySongBatchBtn() {
            var ids = Array.from(document.querySelectorAll('.daily-song-checkbox:checked')).map(cb => parseInt(cb.value));
            var batchBar = document.getElementById('dailySongBatchBar');
            var countEl = document.getElementById('daily-song-batch-count');
            var candidateToggle = document.getElementById('daily-song-candidate-toggle');
            if (ids.length > 0) {
                if (batchBar) batchBar.style.display = 'flex';
                if (countEl) countEl.textContent = '已选 ' + ids.length + ' 首';
                if (candidateToggle) candidateToggle.textContent = dailySongsCandidateState === 'hidden' ? '取消移出' : '移出候选';
            } else {
                if (batchBar) batchBar.style.display = 'none';
            }
            var selectAllCb = document.getElementById('dailySongSelectAll');
            if (selectAllCb) {
                var allCbs = document.querySelectorAll('.daily-song-checkbox');
                selectAllCb.checked = allCbs.length > 0 && Array.from(allCbs).every(cb => cb.checked);
            }
        }
        window.updateDailySongBatchBtn = updateDailySongBatchBtn;

        function goToMpDraft() {
            window.location.href = '/admin/mp-draft.html#daily';
        }
        window.goToMpDraft = goToMpDraft;

        function getSelectedDailySongIds() {
            return Array.from(document.querySelectorAll('.daily-song-checkbox:checked'))
                .map(cb => parseInt(cb.value, 10))
                .filter(Number.isSafeInteger);
        }

        function updateDailySongsBadgeAfterRemoval(pendingRemoved) {
            const badge = document.getElementById('badge-daily-songs');
            if (!badge || !pendingRemoved) return;
            const current = parseInt(badge.textContent, 10);
            if (!Number.isFinite(current)) return;
            const next = Math.max(0, current - pendingRemoved);
            badge.textContent = next;
            badge.style.display = next > 0 ? 'inline-flex' : 'none';
        }

        function removeDailySongsFromCurrentView(ids) {
            const idSet = new Set(ids.map(Number));
            const rows = Array.from(document.querySelectorAll('#daily-songs-tbody tr[data-song-id]'));
            let removed = 0;
            let pendingRemoved = 0;
            rows.forEach(row => {
                if (!idSet.has(Number(row.dataset.songId))) return;
                if (row.dataset.songStatus === 'pending') pendingRemoved++;
                row.remove();
                removed++;
            });
            if (!removed) return { removed: 0, pendingRemoved: 0 };

            dailySongsTotal = Math.max(0, dailySongsTotal - removed);
            dailySongsTotalPages = Math.max(1, Math.ceil(dailySongsTotal / dailySongsPageSize));
            const remainingRows = document.querySelectorAll('#daily-songs-tbody tr[data-song-id]').length;
            renderDailySongsSummary(dailySongsTotal, remainingRows);
            updateDailySongsBadgeAfterRemoval(pendingRemoved);
            document.getElementById('dailySongSelectAll').checked = false;
            updateDailySongBatchBtn();

            if (remainingRows === 0) {
                const tbody = document.getElementById('daily-songs-tbody');
                tbody.innerHTML = '<tr><td colspan="3" class="admin-empty"><div class="admin-empty"><span class="empty-emoji">🎵</span><span>暂无数据</span></div></td></tr>';
            }
            renderPagination('daily-songs-pagination', Math.min(dailySongsPage, dailySongsTotalPages), dailySongsTotalPages, loadDailySongs);
            return { removed, pendingRemoved };
        }

        async function requestDailySongDeletion(ids, confirmationText) {
            if (ids.length === 0) return;
            if (!confirm(confirmationText)) return;
            try {
                const res = await authFetch('/api/admin/daily-songs', {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ids: ids })
                });
                if (!res) return;
                const json = await res.json();
                if (json.code !== 200) {
                    showToast(json.message || '删除失败', 'error');
                    return;
                }
                const result = removeDailySongsFromCurrentView(ids);
                showToast('已删除 ' + (json.data?.deleted ?? result.removed) + ' 首，列表已即时更新', 'success');
                updateDailySongsBadge();
            } catch (e) {
                showToast('删除失败，请稍后重试', 'error');
            }
        }

        async function batchDeleteDailySongs() {
            var ids = getSelectedDailySongIds();
            await requestDailySongDeletion(ids, '确定要删除这 ' + ids.length + ' 首歌曲吗？此操作不可恢复！');
        }
        window.batchDeleteDailySongs = batchDeleteDailySongs;

        async function deleteDailySong(id) {
            await requestDailySongDeletion([id], '确定要删除这条推歌吗？此操作不可恢复！');
        }
        window.deleteDailySong = deleteDailySong;

        async function batchToggleDailySongCandidate() {
            var ids = getSelectedDailySongIds();
            if (ids.length === 0) return;
            var hidden = dailySongsCandidateState !== 'hidden';
            var verb = hidden ? '移出公众号候选' : '取消移出标记';
            if (!confirm('确定要将这 ' + ids.length + ' 首歌曲' + verb + '吗？这不会修改它们的发布状态。')) return;
            try {
                const res = await authFetch('/api/admin/daily-songs/candidate-visibility', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ids: ids, hidden: hidden })
                });
                if (!res) return;
                const json = await res.json();
                if (json.code !== 200) {
                    showToast(json.message || '操作失败', 'error');
                    return;
                }
                const result = removeDailySongsFromCurrentView(ids);
                showToast((hidden ? '已移出候选 ' : '已取消移出标记 ') + (json.data?.updated ?? result.removed) + ' 首；发布状态未改变', 'success');
                updateDailySongsBadge();
            } catch (e) {
                showToast('更新候选状态失败，请稍后重试', 'error');
            }
        }
        window.batchToggleDailySongCandidate = batchToggleDailySongCandidate;

        async function batchClearDailySongs() {
            var ids = Array.from(document.querySelectorAll('.daily-song-checkbox:checked')).map(cb => parseInt(cb.value));
            if (ids.length === 0) return;
            if (!confirm('确定要清空这 ' + ids.length + ' 首歌曲的介绍词、歌词和歌曲信息吗？')) return;
            try {
                for (var i = 0; i < ids.length; i++) {
                    await authFetch('/api/admin/daily-songs/' + ids[i] + '/intro', {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ intro: '', lyrics: '', song_info: null })
                    });
                }
                showToast('清空成功', 'success');
                loadDailySongs(dailySongsPage);
            } catch (e) {
                showToast('操作失败', 'error');
            }
        }
        window.batchClearDailySongs = batchClearDailySongs;

        async function batchAiGenerateIntros() {
            var btn = document.getElementById('daily-song-batch-ai-btn');
            btn.disabled = true;
            btn.innerHTML = '<span>⏳</span> 生成中...';
            try {
                var res = await authFetch('/api/admin/daily-songs?status=&limit=100');
                var json = await res.json();
                if (json.code !== 200 || !json.data.songs || json.data.songs.length === 0) {
                    showToast('暂无推歌', 'info');
                    btn.disabled = false;
                    btn.innerHTML = '<span>🤖</span> 一键AI填充';
                    return;
                }
                var songs = json.data.songs;
                var total = songs.length;
                var done = 0;
                var failed = 0;
                var failedNames = [];
                for (var i = 0; i < songs.length; i++) {
                    var s = songs[i];
                    var hasInfo = s.song_info;
                    if (s.intro && s.intro.trim() && s.lyrics && s.lyrics.trim() && hasInfo) {
                        done++;
                        continue;
                    }
                    btn.innerHTML = '<span>⏳</span> (' + (done+failed+1) + '/' + total + ') ' + (s.song_name || '');
                    var introData = null;
                    var songInfoData = null;
                    for (var retry = 0; retry < 3; retry++) {
                        try {
                            if (retry > 0) {
                                btn.innerHTML = '<span>⏳</span> 重试(' + retry + '/2) ' + (s.song_name || '');
                                await new Promise(r => setTimeout(r, 3000 * retry));
                            }
                            var genRes = await authFetch('/api/admin/generate-song-intro', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ song_name: s.song_name, artist: s.artist || '' })
                            });
                            var genJson = await genRes.json();
                            if (genJson.code === 200 && (genJson.data.intro || genJson.data.lyrics)) {
                                introData = genJson.data;
                                break;
                            }
                        } catch(e) {}
                    }
                    for (var retry = 0; retry < 3; retry++) {
                        try {
                            if (retry > 0) await new Promise(r => setTimeout(r, 2000 * retry));
                            var infoRes = await authFetch('/api/admin/search-song-info', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ song_name: s.song_name, artist: s.artist || '' })
                            });
                            var infoJson = await infoRes.json();
                            if (infoJson.code === 200 && infoJson.data) {
                                songInfoData = infoJson.data;
                                break;
                            }
                        } catch(e) {}
                    }
                    var lyricsData = s.lyrics || '';
                    if (!lyricsData) {
                        for (var retry = 0; retry < 3; retry++) {
                            try {
                                if (retry > 0) await new Promise(r => setTimeout(r, 2000 * retry));
                                var lyricsRes = await authFetch('/api/admin/search-song-lyrics', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ song_name: s.song_name, artist: s.artist || '' })
                                });
                                var lyricsJson = await lyricsRes.json();
                                if (lyricsJson.code === 200 && lyricsJson.data && lyricsJson.data.lyrics) {
                                    lyricsData = lyricsJson.data.lyrics;
                                    break;
                                }
                            } catch(e) {}
                        }
                    }
                    if (introData || songInfoData) {
                        try {
                            var cleanIntro = '';
                            var cleanLyrics = '';
                            if (introData) {
                                if (typeof introData === 'string') {
                                    try { introData = JSON.parse(introData); } catch(e) {}
                                }
                                if (typeof introData === 'object' && introData.intro) {
                                    cleanIntro = String(introData.intro).replace(/【介绍】/g,'').replace(/【歌词】/g,'').trim();
                                    cleanLyrics = String(introData.lyrics || '').replace(/【歌词】/g,'').trim();
                                } else if (typeof introData === 'string') {
                                    cleanIntro = introData.replace(/【介绍】/g,'').trim();
                                }
                            }
                            if (!cleanIntro && s.intro) {
                                var oldIntro = s.intro;
                                if (typeof oldIntro === 'string' && oldIntro.startsWith('{')) {
                                    try { var oi = JSON.parse(oldIntro); cleanIntro = oi.intro || ''; cleanLyrics = oi.lyrics || ''; } catch(e) { cleanIntro = oldIntro; }
                                } else {
                                    cleanIntro = oldIntro;
                                }
                            }
                            await authFetch('/api/admin/daily-songs/' + s.id + '/intro', {
                                method: 'PUT',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    intro: cleanIntro,
                                    lyrics: lyricsData || cleanLyrics || s.lyrics || '',
                                    song_info: songInfoData || s.song_info || null
                                })
                            });
                            done++;
                        } catch(e) {
                            failed++;
                            failedNames.push(s.song_name || '未知');
                        }
                    } else {
                        failed++;
                        failedNames.push(s.song_name || '未知');
                    }
                    if (i < songs.length - 1) await new Promise(r => setTimeout(r, 2000));
                }
                var msg = '批量填充完成：' + done + '首成功';
                if (failed > 0) msg += '，' + failed + '首失败（' + failedNames.join('、') + '）';
                showToast(msg, failed > 0 ? 'warning' : 'success');
                loadDailySongs(dailySongsPage);
            } catch(e) {
                showToast('操作失败', 'error');
            }
            btn.disabled = false;
            btn.innerHTML = '<span>🤖</span> 一键AI填充';
        }
        window.batchAiGenerateIntros = batchAiGenerateIntros;

        function changeSongsPageSize(size) {
            songsPage = 1;
            loadSongs();
        }

        var currentIntroEditorSongId = null;
        var currentEditorSongInfo = null;
        var currentEditorSong = null;

        function setEditorInfoField(id, value) {
            var el = document.getElementById(id);
            if (el) el.value = value == null ? '' : String(value);
        }

        function getEditorInfo() {
            var info = (currentEditorSongInfo && typeof currentEditorSongInfo === 'object') ? Object.assign({}, currentEditorSongInfo) : {};
            var album = (document.getElementById('editorInfoAlbum')?.value || '').trim();
            var year = (document.getElementById('editorInfoYear')?.value || '').trim();
            var duration = (document.getElementById('editorInfoDuration')?.value || '').trim();
            if (album) info.album = album; else delete info.album;
            if (year) info.year = year; else delete info.year;
            if (duration) info.duration = duration; else delete info.duration;
            return Object.keys(info).length ? info : null;
        }

        function updateIntroEditorHeading() {
            var name = (document.getElementById('editorSongName')?.value || '').trim() || '未命名歌曲';
            var artist = (document.getElementById('editorArtist')?.value || '').trim();
            var title = document.getElementById('introEditorTitle');
            if (title) title.textContent = '🎵 编辑推歌 · ' + name + (artist ? ' — ' + artist : '');
        }

        function openSongIntroEditor(songId, songName, artist) {
            currentIntroEditorSongId = songId;
            currentEditorSongInfo = null;
            currentEditorSong = null;
            setEditorInfoField('editorSongName', songName || '');
            setEditorInfoField('editorArtist', artist || '');
            setEditorInfoField('editorToWhom', '');
            setEditorInfoField('editorMessage', '');
            ['editorInfoAlbum', 'editorInfoYear', 'editorInfoDuration'].forEach(function(id) { setEditorInfoField(id, ''); });
            document.getElementById('editorIntroText').value = '';
            document.getElementById('editorLyricsText').value = '';
            updateIntroEditorHeading();
            ['editorSongName', 'editorArtist'].forEach(function(id) {
                var field = document.getElementById(id);
                if (field) field.oninput = updateIntroEditorHeading;
            });
            document.getElementById('songIntroEditorModal').style.display = 'flex';
            loadSongIntroData(songId);
        }
        window.openSongIntroEditor = openSongIntroEditor;

        async function loadSongIntroData(songId) {
            try {
                var res = await authFetch('/api/admin/daily-songs?status=&limit=100');
                var json = await res.json();
                if (json.code === 200) {
                    var song = (json.data.songs || []).find(s => s.id == songId);
                    if (song) {
                        currentEditorSong = song;
                        setEditorInfoField('editorSongName', song.song_name || '');
                        setEditorInfoField('editorArtist', song.artist || '');
                        setEditorInfoField('editorToWhom', song.to_whom || '');
                        setEditorInfoField('editorMessage', song.message || '');
                        updateIntroEditorHeading();
                        document.getElementById('editorIntroText').value = song.intro || '';
                        document.getElementById('editorLyricsText').value = song.lyrics || '';
                        var info = null;
                        if (song.song_info) {
                            try { info = typeof song.song_info === 'string' ? JSON.parse(song.song_info) : song.song_info; } catch(e) {}
                        }
                        if (info) {
                            currentEditorSongInfo = info;
                            setEditorInfoField('editorInfoAlbum', info.album || '');
                            setEditorInfoField('editorInfoYear', info.year || '');
                            setEditorInfoField('editorInfoDuration', info.duration || '');
                        }
                    }
                }
            } catch(e) {}
        }

        async function aiGenerateIntroInEditor() {
            if (!currentIntroEditorSongId) return;
            var introTextarea = document.getElementById('editorIntroText');
            var lyricsTextarea = document.getElementById('editorLyricsText');
            var btn = document.getElementById('introAiBtn');
            btn.textContent = '生成中...';
            btn.disabled = true;
            var oldBox = document.getElementById('aiPromptFallbackBox');
            if (oldBox) oldBox.remove();
            try {
                var songName = (document.getElementById('editorSongName')?.value || '').trim();
                var artist = (document.getElementById('editorArtist')?.value || '').trim();
                if (!songName || !artist) {
                    showToast('请先填写歌曲名和歌手，再生成介绍', 'error');
                    btn.textContent = '🤖 AI生成';
                    btn.disabled = false;
                    return;
                }
                var res = await authFetch('/api/admin/generate-song-intro', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ song_name: songName, artist: artist })
                });
                var json = await res.json();
                if (json.code === 200 && (json.data.intro || json.data.lyrics)) {
                    if (json.data.intro) {
                        var cleanIntro = json.data.intro.replace(/【介绍】/g, '').replace(/【歌词】/g, '').replace(/---LYRICS---/g, '').replace(/---END---/g, '').trim();
                        introTextarea.value = cleanIntro;
                    }
                    if (json.data.lyrics) {
                        var cleanLyrics = json.data.lyrics.replace(/【歌词】/g, '').replace(/---LYRICS---/g, '').replace(/---END---/g, '').trim();
                        lyricsTextarea.value = cleanLyrics;
                    }
                    showToast('AI生成成功', 'success');
                    } else if (json.data && json.data.prompt) {
                        var promptBox = document.createElement('div');
                        promptBox.id = 'aiPromptFallbackBox';
                    promptBox.className = 'admin-ai-prompt';
                    promptBox.innerHTML = '<b>AI 不可用</b>，请复制提示词到 <a href="https://chat.deepseek.com" target="_blank" rel="noopener">DeepSeek</a>：<br>';
                    var promptTextarea = document.createElement('textarea');
                    promptTextarea.readOnly = true;
                    promptTextarea.value = json.data.prompt;
                    var copyPromptBtn = document.createElement('button');
                    copyPromptBtn.textContent = '复制';
                    copyPromptBtn.onclick = function() { navigator.clipboard.writeText(promptTextarea.value); showToast('已复制', 'success'); };
                    promptBox.appendChild(promptTextarea);
                    promptBox.appendChild(copyPromptBtn);
                    btn.parentNode.appendChild(promptBox);
                    showToast(json.message || '请复制提示词手动生成', 'info');
                } else {
                    showToast(json.message || '生成失败', 'error');
                }
            } catch(e) {
                showToast('网络错误', 'error');
            }
            btn.textContent = '🤖 AI生成';
            btn.disabled = false;
        }
        window.aiGenerateIntroInEditor = aiGenerateIntroInEditor;

        async function searchSongInfoInEditor() {
            if (!currentIntroEditorSongId) return;
            var oldBox = document.getElementById('aiPromptFallbackBox');
            if (oldBox) oldBox.remove();
            var btn = document.getElementById('searchSongInfoBtn');
            btn.textContent = '搜索中...';
            btn.disabled = true;
            ['editorInfoAlbum','editorInfoYear','editorInfoDuration'].forEach(function(id) {
                setEditorInfoField(id, '搜索中…');
            });
            var songName = (document.getElementById('editorSongName')?.value || '').trim();
            var artist = (document.getElementById('editorArtist')?.value || '').trim();
            if (!songName || !artist) {
                showToast('请先填写歌曲名和歌手', 'error');
                btn.textContent = '🔍 搜索资料';
                btn.disabled = false;
                return;
            }
            try {
                var res = await authFetch('/api/admin/search-song-info', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ song_name: songName, artist: artist })
                });
                var json = await res.json();
                if (json.code === 200 && json.data) {
                    currentEditorSongInfo = json.data;
                    setEditorInfoField('editorInfoAlbum', json.data.album || '');
                    setEditorInfoField('editorInfoYear', json.data.year || '');
                    setEditorInfoField('editorInfoDuration', json.data.duration || '');
                    showToast('歌曲信息搜索成功', 'success');
                } else {
                    showToast('搜索失败', 'error');
                }
            } catch(e) {
                showToast('网络错误', 'error');
            }
            btn.textContent = '🔍 搜索资料';
            btn.disabled = false;
        }
        window.searchSongInfoInEditor = searchSongInfoInEditor;

        async function searchLyricsInEditor() {
            if (!currentIntroEditorSongId) return;
            var lyricsTextarea = document.getElementById('editorLyricsText');
            var btn = document.getElementById('searchLyricsBtn');
            btn.textContent = '搜索中...';
            btn.disabled = true;
            var songName = (document.getElementById('editorSongName')?.value || '').trim();
            var artist = (document.getElementById('editorArtist')?.value || '').trim();
            if (!songName || !artist) {
                showToast('请先填写歌曲名和歌手', 'error');
                btn.textContent = '🔍 搜索歌词';
                btn.disabled = false;
                return;
            }
            try {
                var res = await authFetch('/api/admin/search-song-lyrics', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ song_name: songName, artist: artist })
                });
                var json = await res.json();
                if (json.code === 200 && json.data.lyrics && json.data.lyrics !== '暂无歌词') {
                    lyricsTextarea.value = json.data.lyrics;
                    showToast('歌词搜索成功', 'success');
                } else {
                    showToast('未找到歌词，请手动输入', 'info');
                }
            } catch(e) {
                showToast('网络错误', 'error');
            }
            btn.textContent = '🔍 搜索歌词';
            btn.disabled = false;
        }
        window.searchLyricsInEditor = searchLyricsInEditor;

        async function saveSongIntroFromEditor() {
            if (!currentIntroEditorSongId) return;
            var songName = (document.getElementById('editorSongName')?.value || '').trim();
            var artist = (document.getElementById('editorArtist')?.value || '').trim();
            if (!songName) {
                showToast('请填写歌曲名', 'error');
                document.getElementById('editorSongName')?.focus();
                return;
            }
            if (!artist) {
                showToast('请填写歌手', 'error');
                document.getElementById('editorArtist')?.focus();
                return;
            }
            var saveBtn = document.querySelector('#songIntroEditorModal .modal-footer .btn-primary');
            if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '保存中…'; }
            try {
                var res = await authFetch('/api/admin/daily-songs/' + currentIntroEditorSongId, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        song_name: songName,
                        artist: artist,
                        to_whom: (document.getElementById('editorToWhom')?.value || '').trim(),
                        message: (document.getElementById('editorMessage')?.value || '').trim(),
                        intro: document.getElementById('editorIntroText').value,
                        lyrics: document.getElementById('editorLyricsText').value,
                        song_info: getEditorInfo()
                    })
                });
                var json = await res.json();
                if (json.code === 200) {
                    showToast('保存成功', 'success');
                    closeSongIntroEditor();
                    loadDailySongs(dailySongsPage);
                } else {
                    showToast(json.message || '保存失败', 'error');
                }
            } catch(e) {
                showToast('网络错误', 'error');
            } finally {
                if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '保存'; }
            }
        }
        window.saveSongIntroFromEditor = saveSongIntroFromEditor;

        function closeSongIntroEditor() {
            document.getElementById('songIntroEditorModal').style.display = 'none';
            currentIntroEditorSongId = null;
            currentEditorSong = null;
            currentEditorSongInfo = null;
        }
        window.closeSongIntroEditor = closeSongIntroEditor;

        async function loadSongTrash() {
            return loadAdminList('songs', '/api/admin/trash/songs', 8, function(data) {
                const songs = data.songs || [];
                document.getElementById('songs-count').textContent = '回收站 ' + songs.length + ' 条';
                renderSongTrashTable(songs);
                document.getElementById('songs-pagination').innerHTML = '';
            });
        }

        function renderSongTrashTable(songs) {
            const tbody = document.getElementById('songs-tbody');
            if (!songs || songs.length === 0) {
                tbody.innerHTML = '<tr><td colspan="8"><div class="admin-empty"><span class="empty-emoji">📭</span><span>回收站为空</span></div></td></tr>';
                return;
            }
            tbody.innerHTML = songs.map((s, i) => `
                <tr style="opacity:0.7;">
                    <td data-label="序号">${i + 1}</td>
                    <td data-label="歌曲名">${escapeHtml(s.song_name || '-')}</td>
                    <td data-label="歌手">${escapeHtml(s.artist || '-')}</td>
                    <td data-label="点歌人">${escapeHtml(s.nickname || s.username || '匿名')}</td>
                    <td data-label="删除时间"><span class="tag tag-red">${s.deleted_at ? new Date(s.deleted_at).toLocaleString('zh-CN') : '-'}</span></td>
                    <td data-label="播放时段">${escapeHtml(s.slot_name || '-')}</td>
                    <td data-label="状态"><span class="tag tag-red">已删除</span></td>
                    <td data-label="操作">
                        <div class="table-actions">
                            <button class="action-btn action-btn-text" style="color:#10B981;" data-admin-action="restore-song-trash" data-id="${s.id}">🔄 恢复</button>
                            <button class="action-btn action-btn-text" style="color:#DC2626;" data-admin-action="perm-delete-song" data-id="${s.id}">🗑 永久删除</button>
                        </div>
                    </td>
                </tr>
            `).join('');
        }

        window.restoreSongFromTrash = async function(songId) {
            if (!confirm('确定要恢复这条点歌记录吗？')) return;
            try {
                const res = await authFetch('/api/admin/trash/songs/' + songId + '/restore', { method: 'PUT' });
                const json = await res.json();
                if (json.code === 200) {
                    showToast('✅ 已恢复', 'success');
                    loadSongs();
                } else {
                    showToast(json.message || '恢复失败', 'error');
                }
            } catch (err) {
                showToast('恢复失败', 'error');
            }
        };

        window.permDeleteSong = async function(songId) {
            if (!confirm('确定要永久删除这条点歌记录吗？此操作不可恢复！')) return;
            try {
                const res = await authFetch('/api/admin/trash/songs/' + songId, { method: 'DELETE' });
                const json = await res.json();
                if (json.code === 200) {
                    showToast('✅ 已永久删除', 'success');
                    loadSongs();
                } else {
                    showToast(json.message || '删除失败', 'error');
                }
            } catch (err) {
                showToast('删除失败', 'error');
            }
        };

        function renderSongsTable(songs) {
            const tbody = document.getElementById('songs-tbody');
            if (!songs || songs.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7"><div class="admin-empty"><span class="empty-emoji">📭</span><span>暂无数据</span></div></td></tr>';
                return;
            }
            songs.forEach((s) => {
                if (s && s.id != null) songDetailCache[String(s.id)] = s;
            });
            tbody.innerHTML = songs.map((s, i) => {
                const hotScore = s.hot_score || 0;
                const hotColor = hotScore > 50 ? '#EF4444' : hotScore > 20 ? '#F59E0B' : hotScore > 0 ? '#10B981' : '#9CA3AF';
                const hotBg = hotScore > 50 ? 'rgba(239,68,68,0.1)' : hotScore > 20 ? 'rgba(245,158,11,0.1)' : hotScore > 0 ? 'rgba(16,185,129,0.08)' : 'rgba(156,163,175,0.05)';
                var actionBtns = '';
                if (s.status === 'pending') {
                    actionBtns = '<button class="action-btn action-btn-sm action-approve" title="通过" data-admin-action="admin-action" data-action-name="approveSong" data-id="' + s.id + '">通过</button>' +
                                 '<button class="action-btn action-btn-sm action-reject" title="暂不安排" data-admin-action="admin-action" data-action-name="rejectSong" data-id="' + s.id + '">暂不安排</button>';
                } else if (s.status === 'approved') {
                    actionBtns = '' +
                                 '<button class="action-btn action-btn-sm action-reject-approved" title="打回并通知" data-admin-action="admin-action" data-action-name="rejectSong" data-id="' + s.id + '">打回</button>' +
                                 '<button class="action-btn action-btn-sm action-play" title="标记已播放" data-admin-action="admin-action" data-action-name="playSong" data-id="' + s.id + '">已播</button>';
                } else if (s.status === 'rejected') {
                    actionBtns = '<button class="action-btn action-btn-sm action-restore" title="恢复" data-admin-action="restore-song" data-id="' + s.id + '">恢复</button>';
                }
                return `
                <tr class="song-row">
                    <td class="song-cell-check"><input type="checkbox" class="song-checkbox" value="${s.id}" data-admin-action="update-song-batch"></td>
                    <td class="song-cell-id">${i + 1}</td>
                    <td class="song-cell-name">
                        <div class="song-name-wrap" data-admin-action="view-song" data-id="${s.id}">
                            <strong class="song-name-text">${escapeHtml(s.song_name)}</strong>
                            ${s.artist ? '<span class="song-artist">— ' + escapeHtml(s.artist) + '</span>' : ''}
                        </div>
                        <div class="song-meta">
                            <span>${escapeHtml(s.nickname || s.username || '匿名')}</span>
                            <span class="song-meta-dot">·</span>
                            <span>点歌 ${escapeHtml(formatSongRequestTime(s.created_at))}</span>
                            ${s.queue_position ? '<span class="song-meta-dot">·</span>' + renderSongQueueBadge(s) : ''}
                            <span class="song-meta-dot">·</span>
                            <span>预约 ${escapeHtml(formatSongSchedule(s))}</span>
                            <span class="song-meta-dot">·</span>
                            <span>${escapeHtml(s.slot_name || '未命名时段')}</span>
                        </div>
                    </td>
                    <td class="song-cell-msg">${s.message ? '<span class="song-msg-preview" title="' + escapeHtml(s.message) + '">' + escapeHtml(s.message).substring(0, 30) + (s.message.length > 30 ? '…' : '') + '</span>' : '<span style="color:#ccc">-</span>'}</td>
                    <td class="song-cell-hot">
                        <span class="song-hot-badge" style="background:${hotBg};color:${hotColor};" data-admin-action="edit-song-hot" data-id="${s.id}" data-score="${hotScore}">🔥 ${hotScore}</span>
                    </td>
                    <td class="song-cell-status">${statusBadge(s.status)}</td>
                    <td class="song-cell-actions">
                        <div class="table-actions-compact">
                            <button class="action-btn action-btn-sm action-view" title="查看" data-admin-action="view-song" data-id="${s.id}">查看</button>
                            ${actionBtns}
                            <button class="action-btn action-btn-sm action-delete" title="删除" data-admin-action="admin-action" data-action-name="deleteSong" data-id="${s.id}">删除</button>
                        </div>
                    </td>
                </tr>
            `;
            }).join('');
        }

        function toggleAllSongs(checked) {
            document.querySelectorAll('.song-checkbox').forEach(cb => cb.checked = checked);
            updateSongBatchBtn();
        }

        function updateSongBatchBtn() {
            var ids = Array.from(document.querySelectorAll('.song-checkbox:checked')).map(cb => parseInt(cb.value));
            var btn = document.getElementById('song-batch-approve-btn');
            var rejectBtn = document.getElementById('song-batch-reject-btn');
            var count = document.getElementById('song-batch-count');
            if (ids.length > 0) {
                btn.style.display = 'inline-block';
                rejectBtn.style.display = 'inline-block';
                count.style.display = 'inline-block';
                count.textContent = '已选 ' + ids.length + ' 条';
            } else {
                btn.style.display = 'none';
                rejectBtn.style.display = 'none';
                count.style.display = 'none';
            }
        }

        async function batchSongAction(status) {
            var ids = Array.from(document.querySelectorAll('.song-checkbox:checked')).map(cb => parseInt(cb.value));
            if (ids.length === 0) { showToast('请先选择点歌', 'warning'); return; }
            var reason = status === 'rejected' ? await chooseSongRejectReason() : '';
            if (status === 'rejected' && reason === null) return;
            if (!confirm('确定' + (status === 'approved' ? '通过' : '拒绝') + '选中的 ' + ids.length + ' 条点歌？')) return;
            var btn = document.getElementById(status === 'approved' ? 'song-batch-approve-btn' : 'song-batch-reject-btn');
            if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
            try {
                var token = localStorage.getItem("token") || sessionStorage.getItem("token");
                var res = await fetch('/api/admin/songs/batch-status', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
                    body: JSON.stringify({ ids, status, reason, expected_statuses: Object.fromEntries(ids.map(id => [id, songDetailCache[String(id)]?.status || 'pending'])) })
                });
                var json = await res.json();
                if (json.code === 200) {
                    showToast(json.message, 'success');
                    loadSongs();
                } else {
                    showToast('操作失败: ' + json.message, 'error');
                }
            } catch(e) {
                showToast('操作失败', 'error');
            } finally {
                if (btn) { btn.disabled = false; btn.style.opacity = '1'; }
            }
        }

        document.querySelectorAll('#panel-songs .filter-btn').forEach(btn => {
            btn.addEventListener('click', function() {
                filterSongsBtn(this);
            });
        });

        async function loadSlots() {
            try {
                const res = await authFetch('/api/admin/slots');
                const json = await res.json();
                if (json.code === 200) {
                    renderSlotsGrid(json.data);
                }
            } catch (err) {
                showToast('加载时段列表失败', 'error');
            }
        }

        function renderSlotsGrid(slots) {
            const grid = document.getElementById('slots-grid');
            if (!slots || slots.length === 0) {
                grid.innerHTML = '<div class="admin-empty" style="grid-column: 1 / -1;"><span class="empty-emoji">📭</span><span>暂无时段，点击上方按钮添加</span></div>';
                return;
            }
            grid.innerHTML = slots.map(s => {
                const isActive = s.is_active === 1 || s.is_active === true;
                const dates = s.dates || [];
                const openDates = dates.filter(d => Number(d.is_active) === 1);
                const datesHtml = openDates.length > 0
                    ? openDates.map(d => {
                        let dateStr = d.play_date;
                        if (dateStr instanceof Date) {
                            const y = dateStr.getFullYear();
                            const m = String(dateStr.getMonth() + 1).padStart(2, '0');
                            const day = String(dateStr.getDate()).padStart(2, '0');
                            dateStr = `${y}-${m}-${day}`;
                        } else if (typeof dateStr === 'string') {
                            dateStr = dateStr.split('T')[0];
                        }
                        const weekDays = ['周日','周一','周二','周三','周四','周五','周六'];
                        const parts = dateStr.split('-').map(Number);
                        const week = weekDays[new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay()];
                        return `<span class="tag tag-blue" style="margin:2px;">${dateStr}(${week})</span>`;
                    }).join('')
                    : '<span style="color:var(--text-light);font-size:0.8rem;">暂无开放日期</span>';

                return `
                <div class="slot-admin-card">
                    <div class="slot-card-header">
                        <div class="slot-card-name">
                            <span>⏰</span>
                            <span>${escapeHtml(s.name)}</span>
                        </div>
                        ${isActive ? statusBadge('active') : statusBadge('disabled')}
                    </div>
                    <div class="slot-card-info">
                        <div class="info-row">
                            <span class="info-icon">🎵</span>
                            <span>播放时间：${escapeHtml(s.start_time || '-')} ~ ${escapeHtml(s.end_time || '-')}</span>
                        </div>
                        <div class="info-row">
                            <span class="info-icon">📅</span>
                            <span>未来 ${dates.filter(d => Number(d.is_active) === 1).length} 个开放日 / ${dates.filter(d => Number(d.is_active) !== 1).length} 个已关闭</span>
                        </div>
                        ${s.weekdays ? `<div class="info-row"><span class="info-icon">🔄</span><span>周期：${formatWeekdays(s.weekdays)}</span></div>` : ''}
                        <div class="info-row"><span class="info-icon">▶️</span><span>生效：${s.effective_start_date ? String(s.effective_start_date).split('T')[0] + ' 起' : '立即'}</span></div>
                        <div class="info-row" style="flex-wrap:wrap;">
                            <span class="info-icon">📆</span>
                            <span>${datesHtml}</span>
                        </div>
                    </div>
                    <div class="slot-card-actions">
                        <button class="btn btn-sm btn-accent" data-admin-action="edit-slot" data-id="${s.id}" data-name="${escapeHtml(s.name)}" data-start="${escapeHtml(s.start_time || '')}" data-end="${escapeHtml(s.end_time || '')}" data-active="${isActive ? 1 : 0}" data-weekdays="${escapeHtml(s.weekdays || '')}" data-effective-start="${escapeHtml(s.effective_start_date ? String(s.effective_start_date).split('T')[0] : '')}" data-max-songs="${s.max_songs || 10}">✏️ 编辑</button>
                        <button class="btn btn-sm btn-ghost" style="color: #DC2626;" data-admin-action="admin-action" data-action-name="deleteSlot" data-id="${s.id}">🗑 删除</button>
                    </div>
                </div>
            `}).join('');
        }

        function renderPagination(containerId, currentPage, totalPages, onPageChange) {
            const container = document.getElementById(containerId);
            if (totalPages <= 1) {
                container.innerHTML = '';
                return;
            }

            let html = '';
            html += `<button class="page-btn ${currentPage <= 1 ? 'disabled' : ''}" ${currentPage <= 1 ? 'disabled' : ''} data-page="${currentPage - 1}">‹</button>`;

            const maxVisible = 5;
            let start = Math.max(1, currentPage - Math.floor(maxVisible / 2));
            let end = Math.min(totalPages, start + maxVisible - 1);
            if (end - start + 1 < maxVisible) {
                start = Math.max(1, end - maxVisible + 1);
            }

            if (start > 1) {
                html += `<button class="page-btn" data-page="1">1</button>`;
                if (start > 2) html += `<span style="padding: 0 4px; color: var(--text-light);">...</span>`;
            }

            for (let i = start; i <= end; i++) {
                html += `<button class="page-btn ${i === currentPage ? 'active' : ''}" data-page="${i}">${i}</button>`;
            }

            if (end < totalPages) {
                if (end < totalPages - 1) html += `<span style="padding: 0 4px; color: var(--text-light);">...</span>`;
                html += `<button class="page-btn" data-page="${totalPages}">${totalPages}</button>`;
            }

            html += `<button class="page-btn ${currentPage >= totalPages ? 'disabled' : ''}" ${currentPage >= totalPages ? 'disabled' : ''} data-page="${currentPage + 1}">›</button>`;

            container.innerHTML = html;

            container.querySelectorAll('.page-btn:not(.disabled)').forEach(btn => {
                btn.addEventListener('click', function() {
                    const page = parseInt(this.dataset.page);
                    if (page >= 1 && page <= totalPages) {
                        onPageChange(page);
                    }
                });
            });
        }

        window.closeModal = function(modalId) {
            const modal = document.getElementById(modalId);
            if (modal) {
                modal.remove();
            }
            const overlay = document.getElementById(modalId.replace('-modal', '-overlay'));
            if (overlay) {
                overlay.remove();
            }
        };

        const BAN_TEMPLATES = [
            { label: '📧 邮箱乱填', reason: '邮箱乱填 — 注册邮箱无效或无法联系' },
            { label: '💬 不当言论', reason: '发布不当言论 — 帖子内容违反社区规范' },
            { label: '🗨 不当评论', reason: '发布不当评论 — 评论内容违规' },
            { label: '📢 恶意刷屏', reason: '恶意刷屏 — 频繁发布相似内容' },
            { label: '👤 冒充他人', reason: '冒充他人 — 冒用他人身份信息' },
            { label: '⚠️ 账号异常', reason: '账号异常 — 检测到异常登录或操作行为' },
        ];

        window.banUser = function(userId, username) {
            document.getElementById('ban-user-id').value = userId;
            document.getElementById('ban-username').textContent = username;
            document.getElementById('ban-custom-reason').value = '';
            var container = document.getElementById('ban-reason-templates');
            container.innerHTML = BAN_TEMPLATES.map(function(t, i) {
                return '<button class="ban-reason-btn" data-reason="' + escapeHtml(t.reason) + '" data-admin-action="select-ban-reason" style="padding:10px 12px;border:1px solid var(--border-color);border-radius:8px;background:var(--bg-section);color:var(--text-primary);cursor:pointer;font-size:0.82rem;text-align:left;transition:all 0.15s;">' + t.label + '</button>';
            }).join('');
            document.getElementById('ban-modal').classList.add('show');
            document.getElementById('ban-modal').style.display = 'flex';
        };

        window.selectBanReason = function(btn) {
            document.querySelectorAll('.ban-reason-btn').forEach(function(b) { b.style.borderColor = 'var(--border-color)'; b.style.background = 'var(--bg-section)'; });
            btn.style.borderColor = '#EF4444';
            btn.style.background = '#fef2f2';
            document.getElementById('ban-custom-reason').value = btn.dataset.reason;
        };

        window.closeBanModal = function() {
            document.getElementById('ban-modal').classList.remove('show');
            document.getElementById('ban-modal').style.display = 'none';
        };

        window.confirmBan = function() {
            var userId = document.getElementById('ban-user-id').value;
            var reason = document.getElementById('ban-custom-reason').value.trim();
            if (!reason) { showToast('请选择或输入封禁理由', 'error'); return; }
            authFetch('/api/admin/users/' + userId + '/status', {
                method: 'PUT',
                body: JSON.stringify({ status: 0, ban_reason: reason })
            }).then(function(r) {
                if (!r) return;
                r.json().then(function(d) {
                    if (d.code === 200) {
                        showToast('已封禁', 'success');
                        closeBanModal();
                        loadUsers();
                    } else {
                        showToast('❌ ' + (d.message || '操作失败'), 'error');
                    }
                });
            });
        };

        window.adminAction = async function(action, id, extra) {
            let url, options;

            if (action === 'rejectPost') {
                extra = prompt('请说明未通过的原因，方便作者修改：');
                if (extra === null) return;
                extra = extra.trim().slice(0, 500);
                if (!extra) { showToast('请填写未通过原因', 'warning'); return; }
            }

            if (action === 'rejectSong') {
                extra = await chooseSongRejectReason();
                if (extra === null) return;
            }

            switch (action) {
                case 'approvePost':
                    url = '/api/admin/posts/' + id + '/status';
                    options = { method: 'PUT', body: JSON.stringify({ status: 'approved' }) };
                    break;
                case 'rejectPost':
                    url = '/api/admin/posts/' + id + '/status';
                    options = { method: 'PUT', body: JSON.stringify({ status: 'rejected', reason: extra }) };
                    break;
                case 'deletePost':
                    url = '/api/admin/posts/' + id;
                    options = { method: 'DELETE' };
                    showConfirmModal('确定要删除这条帖子吗？删除后将移入回收站。', async () => {
                        try {
                            const res = await authFetch(url, options);
                            if (!res) return;
                            const json = await res.json();
                            if (json.code === 200) {
                                showToast('✅ 删除成功', 'success');
                                recordLog(action, id, extra);
                                if (currentPanel === 'trash') {
                                    loadTrashPosts();
                                } else {
                                    loadPosts();
                                }
                                window.refreshSidebarBadgesNow();
                                const detailModal = document.getElementById('post-detail-modal');
                                if (detailModal && detailModal.closest('.modal-overlay.show')) {
                                    window.closeModal('post-detail-modal');
                                }
                            } else {
                                showToast(json.message || '删除失败', 'error');
                            }
                        } catch (err) {
                            showToast('网络错误，请重试', 'error');
                            console.error('删除失败:', err);
                        }
                    });
                    return;
                case 'enableUser':
                    url = '/api/admin/users/' + id + '/status';
                    options = { method: 'PUT', body: JSON.stringify({ status: 1 }) };
                    break;
                case 'disableUser':
                    url = '/api/admin/users/' + id + '/status';
                    options = { method: 'PUT', body: JSON.stringify({ status: 0 }) };
                    break;
                case 'changeRole':
                    const newRole = extra;
                    if (!newRole || !ROLE_NAMES[newRole]) {
                        showToast('无效的角色', 'error');
                        return;
                    }
                    if (!confirm('确定要将该用户角色修改为「' + ROLE_NAMES[newRole] + '」吗？')) return;
                    url = '/api/admin/users/' + id + '/role';
                    options = { method: 'PUT', body: JSON.stringify({ role: newRole }) };
                    break;
                case 'approveSong':
                    url = '/api/admin/songs/' + id + '/status';
                    options = { method: 'PUT', body: JSON.stringify({ status: 'approved' }) };
                    break;
                case 'rejectSong':
                    url = '/api/admin/songs/' + id + '/status';
                    options = { method: 'PUT', body: JSON.stringify({ status: 'rejected', reason: extra, expected_status: songDetailCache[String(id)]?.status || 'pending' }) };
                    break;
                case 'playSong':
                    url = '/api/admin/songs/' + id + '/status';
                    options = { method: 'PUT', body: JSON.stringify({ status: 'played', expected_status: 'approved' }) };
                    break;
                case 'deleteSong':
                    if (!confirm('确定要删除这条点歌吗？')) return;
                    url = '/api/admin/songs/' + id;
                    options = { method: 'DELETE' };
                    break;
                case 'publishDailySong':
                    goToMpDraft();
                    return;
                case 'unpublishDailySong':
                    goToMpDraft();
                    return;
                case 'deleteDailySong':
                    if (!confirm('确定要删除这条推歌吗？')) return;
                    url = '/api/admin/daily-songs/' + id;
                    options = { method: 'DELETE' };
                    break;
                case 'deleteSlot':
                    if (!confirm('确定要删除这个时段吗？删除后不可恢复。')) return;
                    url = '/api/admin/slots/' + id;
                    options = { method: 'DELETE' };
                    break;
                case 'deleteNotice':
                    if (!confirm('确定要删除这条公告吗？')) return;
                    url = '/api/admin/notices/' + id;
                    options = { method: 'DELETE' };
                    break;
                default:
                    return;
            }

            try {
                const res = await authFetch(url, options);
                if (!res) return;

                const json = await res.json();
                if (json.code === 200) {
                    showToast(json.message || '操作成功', 'success');
                    recordLog(action, id, extra);
                    loadPanelData(currentPanel);
                    if (action === 'approvePost' || action === 'rejectPost' || action === 'deletePost') {
                        window.refreshSidebarBadgesNow();
                        loadPosts();
                    }
                    if (action === 'approveSong' || action === 'rejectSong' || action === 'deleteSong') {
                        window.refreshSidebarBadgesNow();
                        loadSongs();
                    }
                } else {
                    showToast(json.message || '操作失败', 'error');
                }
            } catch (err) {
                console.error('操作失败:', err);
                showToast('网络错误，请重试', 'error');
            }
        };

        window.restoreSong = async function(songId) {
            if (!confirm('确定要恢复这条点歌吗？恢复后将回到待审核状态。')) return;
            try {
                const res = await authFetch('/api/admin/songs/' + songId + '/status', {
                    method: 'PUT',
                    body: JSON.stringify({ status: 'pending', expected_status: 'rejected' })
                });
                if (!res) {
                    showToast('请求失败，请重新登录后再试', 'error');
                    return;
                }
                const json = await res.json();
                if (json.code === 200) {
                    showToast('✅ 已恢复', 'success');
                    loadSongs();
                } else {
                    showToast(json.message || '恢复失败', 'error');
                }
            } catch (err) {
                showToast('恢复失败', 'error');
            }
        };

        let editingSongId = null;

        window.editSongHot = function(songId, currentHot) {
            if (currentUser.role !== 'super_admin') {
                showToast('只有超级管理员才能修改热度', 'error');
                return;
            }
            editingSongId = songId;

            var isMobile = window.innerWidth <= 768;

            if (isMobile) {
                document.getElementById('hotEditCurrent').textContent = currentHot;
                document.getElementById('hotEditInput').value = currentHot;
                document.getElementById('hotEditModal').style.display = 'flex';
                document.getElementById('hotEditInput').focus();
            } else {
                var newVal = prompt('请输入新热度值（0-99999）：', String(currentHot));
                if (newVal === null) return;
                var val = parseInt(newVal);
                if (isNaN(val) || val < 0 || val > 99999) {
                    showToast('请输入 0-99999 之间的有效数字', 'error');
                    return;
                }
                confirmHotEditDirect(val);
            }
        };

        window.closeHotEditModal = function() {
            document.getElementById('hotEditModal').style.display = 'none';
            editingSongId = null;
        };

        window.confirmHotEdit = async function() {
            if (!editingSongId) return;
            var input = document.getElementById('hotEditInput');
            var val = parseInt(input.value);
            await confirmHotEditDirect(val);
        };

        async function confirmHotEditDirect(val) {
            if (isNaN(val) || val < 0 || val > 99999) {
                showToast('请输入 0-99999 之间的有效数字', 'error');
                return;
            }
            try {
                var res = await authFetch('/api/songs/admin/update-score', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ song_request_id: editingSongId, score: val })
                });
                var json = await res.json();
                if (json.code === 200) {
                    showToast('✅ 热度已修改为 ' + val, 'success');
                    closeHotEditModal();
                    loadSongs();
                } else {
                    showToast(json.message || '修改失败', 'error');
                }
            } catch (err) {
                showToast('修改失败', 'error');
            }
        }

        const slotModal = document.getElementById('slot-modal');
        const slotActiveSwitch = document.getElementById('slot-active-switch');
        const slotActiveLabel = document.getElementById('slot-active-label');
        let slotStartDateCalendarOffset = 0;
        let slotEditCalendarDates = [];
        let slotEditCalendarSlotId = null;
        let slotEditCalendarDirty = new Map();

        function slotStartDateToString(date) {
            return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
        }

        function selectedSlotWeekdays() {
            return Array.from(document.querySelectorAll('.weekday-btn.selected'))
                .map(btn => Number(btn.dataset.day))
                .filter(day => Number.isInteger(day) && day >= 0 && day <= 6);
        }

        function renderSlotStartDateCalendar() {
            const calendar = document.getElementById('slot-start-date-calendar');
            const input = document.getElementById('slot-effective-start-date');
            if (!calendar || !input) return;

            const today = new Date();
            today.setHours(0, 0, 0, 0);
            const start = new Date(today);
            start.setDate(today.getDate() + slotStartDateCalendarOffset);
            const allowedDays = selectedSlotWeekdays();
            const dateMap = new Map(slotEditCalendarDates.map(item => [String(item.play_date || '').split('T')[0], item]));
            const headers = ['日', '一', '二', '三', '四', '五', '六'];
            const cells = headers.map(day => '<span class="slot-start-weekday">' + day + '</span>');
            for (let i = 0; i < start.getDay(); i++) cells.push('<span></span>');
            for (let i = 0; i < 28; i++) {
                const date = new Date(start);
                date.setDate(start.getDate() + i);
                const dateStr = slotStartDateToString(date);
                const record = dateMap.get(dateStr);
                const isCycleDay = (!input.value || dateStr >= input.value) && (allowedDays.length === 0 || allowedDays.includes(date.getDay()));
                const isPlaying = record ? (Number(record.is_active) === 1 || record.is_active === true) : isCycleDay;
                const classes = ['slot-start-date-day'];
                if (isCycleDay) classes.push('is-cycle-day');
                if (isPlaying) classes.push('is-selected');
                if (record && Number(record.manual_override) === 1) classes.push('is-manual');
                const note = isPlaying ? '播放' : '不播放';
                cells.push('<button type="button" class="' + classes.join(' ') + '" data-date="' + dateStr + '"><span class="slot-start-date-num">' + (date.getMonth() + 1) + '/' + date.getDate() + '</span><span class="slot-start-date-note">' + note + '</span></button>');
            }
            calendar.innerHTML = cells.join('');
        }

        document.getElementById('slot-start-date-calendar').addEventListener('click', function(event) {
            const button = event.target.closest('button[data-date]');
            if (button) toggleSlotEditCalendarDate(button.dataset.date);
        });

        async function loadSlotEditCalendarDates(slotId) {
            slotEditCalendarSlotId = slotId || null;
            slotEditCalendarDates = [];
            slotEditCalendarDirty = new Map();
            renderSlotStartDateCalendar();
            if (!slotId) return;
            try {
                const res = await authFetch('/api/admin/slots');
                if (!res) return;
                const json = await res.json();
                const slot = json.code === 200 && Array.isArray(json.data) ? json.data.find(item => String(item.id) === String(slotId)) : null;
                if (slot) slotEditCalendarDates = (slot.dates || []).map(item => ({ ...item }));
                renderSlotStartDateCalendar();
            } catch (error) {
                showToast('日期安排加载失败，请稍后重试', 'error');
            }
        }

        function toggleSlotEditCalendarDate(dateStr) {
            if (!slotEditCalendarSlotId) {
                showToast('请先保存时段名称和时间，再设置单日播放安排', 'info');
                return;
            }
            const existing = slotEditCalendarDates.find(item => String(item.play_date || '').split('T')[0] === dateStr);
            const allowedDays = selectedSlotWeekdays();
            const date = new Date(dateStr + 'T00:00:00');
            const defaultPlaying = (!document.getElementById('slot-effective-start-date').value || dateStr >= document.getElementById('slot-effective-start-date').value) && (allowedDays.length === 0 || allowedDays.includes(date.getDay()));
            const playing = existing ? (Number(existing.is_active) === 1 || existing.is_active === true) : defaultPlaying;
            const nextActive = playing ? 0 : 1;
            const draft = existing || { id: null, play_date: dateStr, max_songs: Number(document.getElementById('slot-max-songs').value) || 10 };
            draft.is_active = nextActive;
            draft.manual_override = 1;
            if (!existing) slotEditCalendarDates.push(draft);
            slotEditCalendarDirty.set(dateStr, nextActive);
            renderSlotStartDateCalendar();
            showToast(nextActive ? '已暂存为当天播放' : '已暂存为当天不播放', 'info');
        }

        async function persistSlotEditCalendarDraft(slotId) {
            const dates = Array.from(slotEditCalendarDirty.entries()).map(([play_date, is_active]) => ({ play_date, is_active }));
            if (!slotId || dates.length === 0) return true;
            const res = await authFetch('/api/admin/slots/' + slotId + '/calendar-dates', {
                method: 'PUT',
                body: JSON.stringify({ dates })
            });
            if (!res) throw new Error('日期调整保存失败，请重新登录');
            const json = await res.json();
            if (json.code !== 200) throw new Error(json.message || '日期调整保存失败，请重试');
            if (json.data && Array.isArray(json.data.dates)) {
                const savedByDate = new Map(json.data.dates.map(item => [String(item.play_date || '').split('T')[0], item]));
                slotEditCalendarDates = slotEditCalendarDates.map(item => savedByDate.get(String(item.play_date || '').split('T')[0]) || item);
            }
            slotEditCalendarDirty.clear();
            return true;
        }

        function initTimeSelects() {
            ['slot-start-hour', 'slot-end-hour'].forEach(id => {
                const sel = document.getElementById(id);
                if (!sel) return;
                for (let h = 0; h < 24; h++) {
                    const opt = document.createElement('option');
                    opt.value = String(h).padStart(2, '0');
                    opt.textContent = String(h).padStart(2, '0');
                    sel.appendChild(opt);
                }
            });
            ['slot-start-min', 'slot-end-min'].forEach(id => {
                const sel = document.getElementById(id);
                if (!sel) return;
                [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].forEach(m => {
                    const opt = document.createElement('option');
                    opt.value = String(m).padStart(2, '0');
                    opt.textContent = String(m).padStart(2, '0');
                    sel.appendChild(opt);
                });
            });
        }
        initTimeSelects();

        function getTimeFromSelects(prefix) {
            const h = document.getElementById(prefix + '-hour').value;
            const m = document.getElementById(prefix + '-min').value;
            return h + ':' + m + ':00';
        }
        function setTimeToSelects(prefix, timeStr) {
            if (!timeStr) return;
            const parts = timeStr.split(':');
            const hSel = document.getElementById(prefix + '-hour');
            const mSel = document.getElementById(prefix + '-min');
            if (!hSel || !mSel) return;
            if (parts[0] !== undefined) hSel.value = parts[0].padStart(2, '0');
            if (parts[1] !== undefined) {
                const min = parseInt(parts[1]);
                const rounded = Math.round(min / 5) * 5;
                mSel.value = String(rounded % 60).padStart(2, '0');
            }
        }
        function resetTimeSelects(prefix, defH, defM) {
            const hSel = document.getElementById(prefix + '-hour');
            const mSel = document.getElementById(prefix + '-min');
            if (hSel) hSel.value = String(defH).padStart(2, '0');
            if (mSel) mSel.value = String(defM).padStart(2, '0');
        }

        document.getElementById('btn-add-slot').addEventListener('click', function() {
            document.getElementById('slot-modal-title').textContent = '添加时段';
            document.getElementById('slot-edit-id').value = '';
            document.getElementById('slot-name').value = '';
            resetTimeSelects('slot-start', 12, 0);
            resetTimeSelects('slot-end', 13, 0);
            setActiveSwitch(true);
            document.getElementById('slot-max-songs').value = 10;
            document.getElementById('slot-effective-start-date').value = '';
            document.querySelectorAll('.weekday-btn').forEach(function(b) { b.classList.remove('selected'); });
            slotStartDateCalendarOffset = 0;
            loadSlotEditCalendarDates(null);
            slotModal.classList.add('show');
        });

        function closeSlotModal() {
            slotModal.classList.remove('show');
        }

        window.closeSlotModal = closeSlotModal;

        document.getElementById('slot-modal-close').addEventListener('click', closeSlotModal);
        document.getElementById('slot-modal-cancel').addEventListener('click', closeSlotModal);
        slotModal.addEventListener('click', function(e) {
            if (e.target === slotModal) closeSlotModal();
        });

        slotActiveSwitch.addEventListener('click', function() {
            const isActive = this.classList.toggle('active');
            slotActiveLabel.textContent = isActive ? '已启用' : '已禁用';
        });

        function setActiveSwitch(active) {
            if (active) {
                slotActiveSwitch.classList.add('active');
                slotActiveLabel.textContent = '已启用';
            } else {
                slotActiveSwitch.classList.remove('active');
                slotActiveLabel.textContent = '已禁用';
            }
        }

        window.editSlot = function(id, name, start, end, isActive, weekdays, effectiveStartDate, maxSongs) {
            document.getElementById('slot-modal-title').textContent = '编辑时段';
            document.getElementById('slot-edit-id').value = id;
            document.getElementById('slot-name').value = name;
            setTimeToSelects('slot-start', start);
            setTimeToSelects('slot-end', end);
            setActiveSwitch(isActive);
            document.getElementById('slot-max-songs').value = maxSongs || 10;
            document.getElementById('slot-effective-start-date').value = effectiveStartDate || '';

            document.querySelectorAll('.weekday-btn').forEach(btn => btn.classList.remove('selected'));
            if (weekdays) {
                weekdays.split(',').forEach(d => {
                    const btn = document.querySelector('.weekday-btn[data-day="' + d + '"]');
                    if (btn) btn.classList.add('selected');
                });
            }

            slotStartDateCalendarOffset = 0;
            loadSlotEditCalendarDates(id);

            slotModal.classList.add('show');
        };

        document.querySelectorAll('.weekday-btn').forEach(btn => {
            btn.addEventListener('click', function() {
                this.classList.toggle('selected');
                renderSlotStartDateCalendar();
            });
        });

        window.saveSlotForm = async function() {
            const saveButton = document.getElementById('slot-modal-submit');
            if (saveButton && saveButton.disabled) return;
            if (saveButton) saveButton.disabled = true;
            try {
                const editId = document.getElementById('slot-edit-id');
                const slotNameEl = document.getElementById('slot-name');
                const maxSongsEl = document.getElementById('slot-max-songs');
                const effectiveStartDateEl = document.getElementById('slot-effective-start-date');

                const editIdVal = editId ? editId.value : '';
                const slotName = slotNameEl ? slotNameEl.value.trim() : '';
                const startTime = getTimeFromSelects('slot-start');
                const endTime = getTimeFromSelects('slot-end');
                const isActive = slotActiveSwitch && slotActiveSwitch.classList.contains('active');
                const maxSongs = maxSongsEl ? (parseInt(maxSongsEl.value) || 10) : 10;
                const effectiveStartDate = effectiveStartDateEl ? effectiveStartDateEl.value : '';

                const selectedDays = Array.from(document.querySelectorAll('.weekday-btn.selected'))
                    .map(btn => parseInt(btn.dataset.day));
                const weekdays = selectedDays.length > 0 ? selectedDays.sort().join(',') : '';

                if (!slotName || !startTime || !endTime) {
                    showToast('请填写完整信息', 'warning');
                    return;
                }

                const body = {
                    name: slotName,
                    start_time: startTime,
                    end_time: endTime,
                    is_active: isActive ? 1 : 0,
                    weekdays: weekdays,
                    effective_start_date: effectiveStartDate,
                    max_songs: maxSongs
                };

                let url, method;
                if (editIdVal) {
                    url = '/api/admin/slots/' + editIdVal;
                    method = 'PUT';
                } else {
                    url = '/api/admin/slots';
                    method = 'POST';
                }

                const res = await authFetch(url, {
                    method: method,
                    body: JSON.stringify(body)
                });
                if (!res) {
                    showToast('请求失败，请重新登录', 'error');
                    return;
                }
                const json = await res.json();
                if (json.code === 200) {
                    const savedSlotId = editIdVal || (json.data && json.data.id);
                    await persistSlotEditCalendarDraft(savedSlotId);
                    showToast(editIdVal ? '修改成功' : '添加成功', 'success');
                    closeSlotModal();
                    loadSlots();
                } else {
                    showToast(json.message || '操作失败', 'error');
                }
            } catch (err) {
                showToast(err && err.message ? err.message : '网络错误，请重试', 'error');
            } finally {
                if (saveButton) saveButton.disabled = false;
            }
        };

        function formatWeekdays(weekdaysStr) {
            if (!weekdaysStr) return '';
            const days = weekdaysStr.split(',').map(d => parseInt(d));
            const dayNames = { 0: '周日', 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六' };
            return days.map(d => dayNames[d] || d).join('、');
        }

        function escapeHtml(str) {
            if (str == null) return '';
            const div = document.createElement('div');
            div.textContent = String(str);
            return div.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        }

        window.escapeHtml = escapeHtml;

        async function showUserTitleModal(userId, username) {
            document.getElementById('user-title-user-id').value = userId;
            document.getElementById('user-title-username').textContent = username;
            document.getElementById('user-title-modal').classList.add('show');

            await loadUserTitles(userId);
            await loadAvailableTitles(userId);
        }

        async function loadUserTitles(userId) {
            const container = document.getElementById('user-current-titles');
            try {
                const res = await authFetch('/api/admin/users/' + userId + '/titles');
                if (!res) return;
                const json = await res.json();
                if (json.code === 200) {
                    const titles = json.data;
                    if (!titles || titles.length === 0) {
                        container.innerHTML = '<span style="color: var(--text-light); font-size: 0.85rem;">暂无头衔</span>';
                        return;
                    }
                    container.innerHTML = titles.map(t =>
                        '<span class="title-badge" style="display:inline-block;padding:4px 12px;border-radius:20px;font-size:0.75rem;font-weight:600;background:' + escapeHtml(t.title_bg || 'rgba(255,107,157,0.1)') + ';color:' + escapeHtml(t.title_color || '#FF6B9D') + ';margin-right:6px;margin-bottom:6px;">' + escapeHtml(t.icon || '') + ' ' + escapeHtml(t.title_name) + ' <button type="button" class="title-remove-btn" data-admin-action="remove-user-title" data-user-id="' + userId + '" data-title-id="' + t.id + '" aria-label="移除头衔">✕</button></span>'
                    ).join('');
                }
            } catch (err) {
                container.innerHTML = '<span style="color: var(--text-light); font-size: 0.85rem;">加载失败</span>';
            }
        }

        async function loadAvailableTitles(userId) {
            const container = document.getElementById('user-available-titles');
            try {
                const res = await authFetch('/api/admin/titles');
                if (!res) return;
                const json = await res.json();
                if (json.code === 200) {
                    const titles = json.data;
                    if (!titles || titles.length === 0) {
                        container.innerHTML = '<span style="color: var(--text-light); font-size: 0.85rem;">暂无可选头衔</span>';
                        return;
                    }
                    const userRes = await authFetch('/api/admin/users/' + userId + '/titles');
                    const userJson = await userRes.json();
                    const userTitleIds = (userJson.data || []).map(t => t.id);

                    container.innerHTML = titles.map(t => {
                        const hasTitle = userTitleIds.includes(t.id);
                        return '<button class="btn btn-sm ' + (hasTitle ? 'btn-ghost' : 'btn-primary') + '" ' +
                            'style="padding:6px 12px;border-radius:20px;font-size:0.8rem;' +
                            'background:' + (hasTitle ? 'transparent' : escapeHtml(t.title_bg || 'rgba(255,107,157,0.1)')) + ';' +
                            'color:' + (hasTitle ? 'var(--text-secondary)' : escapeHtml(t.title_color || '#FF6B9D')) + ';' +
                            'border:1.5px solid ' + escapeHtml(t.title_color || '#FF6B9D') + ';" ' +
                            'data-admin-action="' + (hasTitle ? 'remove-user-title' : 'add-user-title') + '" data-user-id="' + userId + '" data-title-id="' + t.id + '">' +
                            escapeHtml(t.icon || '') + ' ' + escapeHtml(t.title_name) +
                            '</button>';
                    }).join('');
                }
            } catch (err) {
                container.innerHTML = '<span style="color: var(--text-light); font-size: 0.85rem;">加载失败</span>';
            }
        }

        async function addUserTitle(userId, titleId) {
            try {
                const res = await authFetch('/api/admin/users/' + userId + '/titles', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ title_id: titleId })
                });
                if (!res) return;
                const json = await res.json();
                if (json.code === 200) {
                    showToast('添加成功', 'success');
                    await loadUserTitles(userId);
                    await loadAvailableTitles(userId);
                } else {
                    showToast(json.message || '添加失败', 'error');
                }
            } catch (err) {
                showToast('网络错误', 'error');
            }
        }

        async function removeUserTitle(userId, titleId) {
            if (!confirm('确认移除该头衔？')) return;
            try {
                const res = await authFetch('/api/admin/users/' + userId + '/titles/' + titleId, { method: 'DELETE' });
                if (!res) return;
                const json = await res.json();
                if (json.code === 200) {
                    showToast('移除成功', 'success');
                    await loadUserTitles(userId);
                    await loadAvailableTitles(userId);
                } else {
                    showToast(json.message || '移除失败', 'error');
                }
            } catch (err) {
                showToast('网络错误', 'error');
            }
        }

        var selectedTitleColor = '#FF6B9D';
        var selectedTitleBg = 'rgba(255,107,157,0.12)';

        document.getElementById('title-color-presets').addEventListener('click', function(e) {
          var dot = e.target.closest('.title-color-option');
          if (!dot) return;
          document.querySelectorAll('.title-color-option').forEach(function(d) {
            d.style.border = '2px solid transparent';
            d.style.boxShadow = 'none';
          });
          dot.style.border = '2px solid ' + dot.dataset.color;
          dot.style.boxShadow = '0 0 0 2px #FFF';
          selectedTitleColor = dot.dataset.color;
          selectedTitleBg = dot.dataset.bg;
          document.getElementById('new-title-color-picker').value = selectedTitleColor;
          updateTitlePreview();
        });

        document.getElementById('new-title-color-picker').addEventListener('input', function() {
          selectedTitleColor = this.value;
          selectedTitleBg = 'rgba(' + hexToRgb(this.value) + ',0.12)';
          document.querySelectorAll('.title-color-option').forEach(function(d) {
            d.style.border = '2px solid transparent';
            d.style.boxShadow = 'none';
          });
          updateTitlePreview();
        });

        function hexToRgb(hex) {
          var r = parseInt(hex.slice(1,3), 16);
          var g = parseInt(hex.slice(3,5), 16);
          var b = parseInt(hex.slice(5,7), 16);
          return r + ',' + g + ',' + b;
        }

        function updateTitlePreview() {
          var name = document.getElementById('new-title-name').value.trim();
          var icon = document.getElementById('new-title-icon').value.trim() || '⭐';
          var el = document.getElementById('new-title-preview');
          if (name) {
            el.innerHTML = '预览：<span style="display:inline-block;padding:3px 10px;border-radius:20px;font-size:0.8rem;font-weight:600;background:' + selectedTitleBg + ';color:' + selectedTitleColor + ';">' + escapeHtml(icon) + ' ' + escapeHtml(name) + '</span>';
          } else {
            el.textContent = '';
          }
        }

        document.getElementById('new-title-name').addEventListener('input', updateTitlePreview);
        document.getElementById('new-title-icon').addEventListener('input', updateTitlePreview);

        window.createNewTitle = async function() {
          var userId = document.getElementById('user-title-user-id').value;
          var name = document.getElementById('new-title-name').value.trim();
          var icon = document.getElementById('new-title-icon').value.trim() || '⭐';
          if (!name) { showToast('请输入头衔名称', 'error'); return; }

          var btn = event.target;
          btn.textContent = '创建中...';
          btn.disabled = true;

          try {
            var res = await authFetch('/api/admin/titles', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ title_name: name, title_color: selectedTitleColor, title_bg: selectedTitleBg, icon: icon, sort_order: 0 })
            });
            if (!res) return;
            var json = await res.json();
            if (json.code === 200) {
              var titleId = json.data.id;
              var addRes = await authFetch('/api/admin/users/' + userId + '/titles', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title_id: titleId })
              });
              if (!addRes) return;
              var addJson = await addRes.json();
              if (addJson.code === 200) {
                showToast('头衔创建并添加成功', 'success');
                document.getElementById('new-title-name').value = '';
                updateTitlePreview();
                await loadUserTitles(userId);
                await loadAvailableTitles(userId);
                recordLog('createTitle', titleId, '创建头衔并添加给用户: ' + name);
              } else {
                showToast(addJson.message || '添加失败', 'error');
              }
            } else {
              showToast(json.message || '创建失败', 'error');
            }
          } catch (err) {
            showToast('网络错误', 'error');
          }
          btn.textContent = '➕ 创建并添加';
          btn.disabled = false;
        };

        const userTitleModal = document.getElementById('user-title-modal');
        if (userTitleModal) {
            function closeUserTitleModal() {
                userTitleModal.classList.remove('show');
            }
            document.getElementById('user-title-modal-close').addEventListener('click', closeUserTitleModal);
            document.getElementById('user-title-modal-cancel').addEventListener('click', closeUserTitleModal);
            userTitleModal.addEventListener('click', function(e) {
                if (e.target === userTitleModal) closeUserTitleModal();
            });
        }
        window.showUserTitleModal = showUserTitleModal;
        window.addUserTitle = addUserTitle;
        window.removeUserTitle = removeUserTitle;

        let trashPage = 1;

        async function loadTrash() {
            const params = new URLSearchParams({ page: trashPage, limit: 20 });
            try {
                const res = await authFetch('/api/admin/trash/posts?' + params);
                const json = await res.json();
                if (json.code === 200) {
                    const { posts, total, totalPages } = json.data;
                    document.getElementById('trash-count').textContent = '共 ' + total + ' 条';
                    renderTrashTable(posts);
                    renderPagination('trash-pagination', trashPage, totalPages, (page) => {
                        trashPage = page;
                        loadTrash();
                    });
                }
            } catch (err) {
                showToast('加载回收站失败', 'error');
            }
        }

        function renderTrashTable(posts) {
            const tbody = document.getElementById('trash-tbody');
            if (!posts || posts.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5"><div class="admin-empty"><span class="empty-emoji">📭</span><span>回收站为空</span></div></td></tr>';
                return;
            }
            tbody.innerHTML = posts.map((p, i) => `
                <tr>
                    <td data-label="序号">${i + 1}</td>
                    <td data-label="标题" style="max-width: 200px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(p.title || '无标题')}</td>
                    <td data-label="作者">${escapeHtml(p.nickname || p.username || '匿名')}</td>
                    <td data-label="删除时间" style="white-space: nowrap;">${formatTime(p.deleted_at)}</td>
                    <td data-label="操作">
                        <div class="table-actions">
                            <button class="action-btn action-btn-text" title="查看详情" data-admin-action="view-trash-post" data-id="${p.id}">👁️ 查看</button>
                            <button class="action-btn action-btn-text" title="恢复" data-admin-action="restore-post" data-id="${p.id}">🔄 恢复</button>
                            <button class="action-btn action-btn-text btn-delete" title="永久删除" data-admin-action="permanent-delete-post" data-id="${p.id}">🗑 永久删除</button>
                        </div>
                    </td>
                </tr>
            `).join('');
        }

        window.restorePost = async function(postId) {
            if (!confirm('确定要恢复这篇帖子吗？')) return;
            try {
                const res = await authFetch('/api/admin/trash/posts/' + postId + '/restore', { method: 'PUT' });
                const json = await res.json();
                if (json.code === 200) {
                    showToast('恢复成功', 'success');
                    loadTrash();
                    window.refreshSidebarBadgesNow();
                } else {
                    showToast(json.message || '恢复失败', 'error');
                }
            } catch (err) {
                showToast('网络错误', 'error');
            }
        };

        window.permanentDelete = async function(postId) {
            if (!confirm('确定要永久删除这篇帖子吗？此操作不可恢复！')) return;
            try {
                const res = await authFetch('/api/admin/trash/posts/' + postId, { method: 'DELETE' });
                const json = await res.json();
                if (json.code === 200) {
                    showToast('已永久删除', 'success');
                    loadTrash();
                } else {
                    showToast(json.message || '删除失败', 'error');
                }
            } catch (err) {
                showToast('网络错误', 'error');
            }
        };

        window.viewTrashPost = async function(postId) {
            try {
                const res = await authFetch('/api/admin/trash/posts/' + postId);
                const json = await res.json();
                if (json.code === 200) {
                    const p = json.data;
                    const images = p.images ? (typeof p.images === 'string' ? JSON.parse(p.images) : p.images) : [];

                    const modalHtml = `
                        <div class="modal-overlay show" id="trash-post-detail-overlay" data-admin-action="close-modal-overlay" data-modal-id="trash-post-detail-modal">
                            <div class="modal" id="trash-post-detail-modal" style="display: flex; max-width: 800px;">
                                <div class="modal-header">
                                    <h3>🗑️ 已删除帖子详情 #${p.id}</h3>
                                    <button class="modal-close" data-admin-action="close-modal" data-modal-id="trash-post-detail-modal">&times;</button>
                                </div>
                                <div class="modal-body" style="max-height: 70vh; overflow-y: auto;">
                                    <div style="margin-bottom: 16px;">
                                        <strong>标题：</strong>${escapeHtml(p.title || '无标题')}
                                    </div>
                                    <div style="margin-bottom: 16px;">
                                        <strong>分类：</strong><span class="tag tag-default">${categoryName(p.category)}</span>
                                    </div>
                                    <div style="margin-bottom: 16px;">
                                        <strong>作者：</strong>${escapeHtml(p.nickname || p.username || '匿名')}
                                    </div>
                                    <div style="margin-bottom: 16px;">
                                        <strong>发布时间：</strong>${formatTime(p.created_at)}
                                    </div>
                                    <div style="margin-bottom: 16px;">
                                        <strong>删除时间：</strong><span style="color: #DC2626;">${formatTime(p.deleted_at)}</span>
                                    </div>
                                    ${p.ip_region ? `<div style="margin-bottom: 16px;"><strong>IP归属：</strong>📍 ${escapeHtml(p.ip_region)}</div>` : ''}
                                    <div style="margin-bottom: 16px;">
                                        <strong>内容：</strong>
                                        <div style="margin-top: 8px; padding: 12px; background: var(--bg-section); border-radius: 8px; white-space: pre-wrap;">${escapeHtml(p.content || '')}</div>
                                    </div>
                                    ${images.length > 0 ? `
                                        <div style="margin-bottom: 16px;">
                                            <strong>图片：</strong>
                                            <div style="margin-top: 8px; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px;">
                                                ${images.map(img => `<img src="${escapeHtml(img)}" data-admin-action="open-image" data-url="${escapeHtml(img)}" style="width: 100%; border-radius: 8px; cursor: pointer;">`).join('')}
        </div>
    </div>

                                    ` : ''}
                                    <div style="margin-top: 20px; display: flex; gap: 12px;">
                                        <button class="btn btn-primary" data-admin-action="restore-post-close-modal" data-id="${p.id}" data-modal-id="trash-post-detail-modal">🔄 恢复帖子</button>
                                        <button class="btn btn-ghost" style="color: #DC2626;" data-admin-action="permanent-delete-post-close-modal" data-id="${p.id}" data-modal-id="trash-post-detail-modal"> 永久删除</button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    `;

                    document.body.insertAdjacentHTML('beforeend', modalHtml);
                } else {
                    showToast(json.message || '加载失败', 'error');
                }
            } catch (err) {
                showToast('加载帖子详情失败', 'error');
            }
        };

        window.emptyTrash = async function() {
            if (!confirm('确定要清空回收站吗？此操作不可恢复！')) return;
            try {
                const res = await authFetch('/api/admin/trash/posts', { method: 'DELETE' });
                const json = await res.json();
                if (json.code === 200) {
                    showToast('回收站已清空', 'success');
                    loadTrash();
                } else {
                    showToast(json.message || '清空失败', 'error');
                }
            } catch (err) {
                showToast('网络错误', 'error');
            }
        }

        let logsPage = 1;

        window.switchLogTab = function(tab) {
            document.querySelectorAll('#panel-logs .log-tab').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('#panel-logs .log-tab-content').forEach(c => c.classList.remove('active'));
            document.querySelector('#panel-logs .log-tab[data-logtab="' + tab + '"]').classList.add('active');
            document.getElementById('logtab-' + tab).classList.add('active');
            if (tab === 'email') loadEmailLogs();
        };

        async function loadLogs() {
            const tbody = document.getElementById('logs-tbody');
            if (tbody) tbody.innerHTML = '<tr><td colspan="7"><div class="loading-text"><span class="loading-spinner"></span>加载中...</div></td></tr>';
            const params = new URLSearchParams({ page: logsPage, limit: 20 });
            try {
                const res = await authFetch('/api/admin/logs?' + params);
                const json = await res.json();
                if (json.code === 200) {
                    const { logs, total, totalPages } = json.data;
                    document.getElementById('logs-count').textContent = '共 ' + total + ' 条';
                    renderLogsTable(logs);
                    renderPagination('logs-pagination', logsPage, totalPages, (page) => {
                        logsPage = page;
                        loadLogs();
                    });
                } else {
                    document.getElementById('logs-count').textContent = '共 0 条';
                }
            } catch (err) {
                showToast('加载操作日志失败', 'error');
            }
        }

        function renderLogsTable(logs) {
            const tbody = document.getElementById('logs-tbody');
            if (!logs || logs.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7"><div class="admin-empty"><span class="empty-emoji">📭</span><span>暂无日志记录</span></div></td></tr>';
                return;
            }
            const actionNames = {
                approvePost: '审核通过帖子', rejectPost: '拒绝帖子', deletePost: '删除帖子',
                enableUser: '启用用户', disableUser: '禁用用户', changeRole: '修改用户角色',
                approveSong: '审核通过点歌', rejectSong: '拒绝点歌', playSong: '标记已播放', deleteSong: '删除点歌',
                deleteSlot: '删除时段', saveSettings: '保存系统设置', addNotice: '发布公告', editNotice: '编辑公告', deleteNotice: '删除公告'
            };
            tbody.innerHTML = logs.map(log => `
                <tr>
                    <td>${log.id}</td>
                    <td>${escapeHtml(log.admin_name || log.username || '-')}</td>
                    <td style="font-weight: 600; color: var(--text-primary);">${actionNames[log.action] || escapeHtml(log.action || '-')}</td>
                    <td style="max-width: 260px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 0.82rem; color: var(--text-secondary);">${escapeHtml(log.detail || '-')}</td>
                    <td><span class="log-level ${['info', 'warning', 'error'].includes(log.level) ? log.level : 'info'}">${escapeHtml(['info', 'warning', 'error'].includes(log.level) ? log.level : 'info')}</span></td>
                    <td style="white-space: nowrap; font-size: 0.8rem; color: var(--text-light);">${formatTime(log.created_at)}</td>
                    <td>
                        <button class="btn btn-sm btn-ghost" style="color: #DC2626;" data-admin-action="delete-log" data-id="${log.id}" title="删除">🗑</button>
                    </td>
                </tr>
            `).join('');
        }

        window.cleanOldLogs = async function() {
            const daysSelect = document.getElementById('log-clean-days');
            const days = daysSelect ? daysSelect.value : 30;
            if (!confirm('确定要清空 ' + days + ' 天前的所有日志吗？')) return;
            try {
                const res = await authFetch('/api/admin/logs/old?days=' + days, { method: 'DELETE' });
                if (!res) return;
                const data = await res.json();
                if (data.code === 200) {
                    showToast('已删除 ' + days + ' 天前的日志（共 ' + data.data.deleted + ' 条）');
                    loadLogs();
                } else {
                    showToast(data.message || '清空失败', 'error');
                }
            } catch (err) {
                showToast('清空失败', 'error');
            }
        }

        window.cleanAllLogs = async function() {
            if (!confirm('确定要清空所有日志吗？此操作不可恢复！')) return;
            try {
                const res = await authFetch('/api/admin/logs/all', { method: 'DELETE' });
                if (!res) return;
                const data = await res.json();
                if (data.code === 200) {
                    showToast('已清空所有日志（共 ' + data.data.deleted + ' 条）');
                    loadLogs();
                } else {
                    showToast(data.message || '清空失败', 'error');
                }
            } catch (err) {
                showToast('清空失败', 'error');
            }
        }

        window.deleteLog = async function(logId) {
            if (!confirm('确定要删除这条日志吗？')) return;
            try {
                const res = await authFetch('/api/admin/logs/' + logId, { method: 'DELETE' });
                if (!res) return;
                const data = await res.json();
                if (data.code === 200) {
                    showToast('删除成功', 'success');
                    loadLogs();
                } else {
                    showToast(data.message || '删除失败', 'error');
                }
            } catch (err) {
                showToast('删除失败', 'error');
            }
        }

        function recordLog(action, id, extra) {
            if (!currentUser) return;
            try {
                const detail = buildLogDetail(action, id, extra);
                authFetch('/api/admin/logs', {
                    method: 'POST',
                    body: JSON.stringify({
                        action: action,
                        detail: detail,
                        level: getLogLevel(action)
                    })
                });
            } catch (e) {
            }
        }

        function buildLogDetail(action, id, extra) {
            const actionMap = {
                approvePost: '通过帖子#' + id,
                rejectPost: '拒绝帖子#' + id,
                deletePost: '删除帖子#' + id,
                enableUser: '启用用户#' + id,
                disableUser: '禁用用户#' + id,
                changeRole: '修改用户#' + id + '角色为' + (extra || ''),
                approveSong: '通过点歌#' + id,
                rejectSong: '拒绝点歌#' + id,
                playSong: '标记点歌#' + id + '为已播放',
                deleteSong: '删除点歌#' + id,
                deleteSlot: '删除时段#' + id,
                saveSettings: '修改系统设置',
                addNotice: '发布公告',
                editNotice: '编辑公告#' + id,
                deleteNotice: '删除公告#' + id
            };
            return actionMap[action] || action + '#' + id;
        }

        function getLogLevel(action) {
            if (action.startsWith('delete') || action === 'disableUser') return 'warn';
            if (action === 'changeRole') return 'warn';
            return 'info';
        }

        async function loadNotices() {
            try {
                const res = await authFetch('/api/admin/notices');
                const json = await res.json();
                if (json.code === 200 && json.data && json.data.notices) {
                    renderNoticesTable(json.data.notices);
                }
            } catch (err) {
                showToast('加载公告列表失败', 'error');
            }
        }

        function renderNoticesTable(notices) {
            const container = document.getElementById('notices-list');
            if (!notices || notices.length === 0) {
                container.innerHTML = '<div class="admin-empty"><span class="empty-emoji">📭</span><span>暂无公告</span></div>';
                return;
            }
            container.innerHTML = notices.map(n => `
                <div class="notice-item">
                    <div style="font-size: 1.5rem; flex-shrink: 0;">${n.is_top ? '📌' : '📢'}</div>
                    <div class="notice-content">
                        <div class="notice-title">${escapeHtml(n.title)}</div>
                        <div class="notice-body">${escapeHtml(n.content)}</div>
                        <div class="notice-meta">
                            ${n.is_top ? '<span style="color: #D97706; font-weight: 600;">[置顶]</span> ' : ''}
                            发布于 ${formatTime(n.created_at)}
                        </div>
                    </div>
                    <div class="notice-actions">
                         <button class="btn btn-sm btn-accent" data-admin-action="edit-notice" data-id="${n.id}" data-title="${escapeHtml(n.title)}" title="编辑">✏️</button>
                         <button class="btn btn-sm btn-ghost" style="color: #DC2626;" data-admin-action="admin-action" data-action-name="deleteNotice" data-id="${n.id}" title="删除">🗑</button>
                    </div>
                </div>
            `).join('');
        }

        const noticeModal = document.getElementById('notice-modal');
        const noticeTopSwitch = document.getElementById('notice-top-switch');
        const noticeTopLabel = document.getElementById('notice-top-label');

        document.getElementById('btn-add-notice').addEventListener('click', function() {
            document.getElementById('notice-modal-title').textContent = '发布公告';
            document.getElementById('notice-edit-id').value = '';
            document.getElementById('notice-form').reset();
            noticeTopSwitch.classList.remove('active');
            noticeTopLabel.textContent = '不置顶';
            noticeModal.classList.add('show');
        });

        function closeNoticeModal() {
            noticeModal.classList.remove('show');
        }

        document.getElementById('notice-modal-close').addEventListener('click', closeNoticeModal);
        document.getElementById('notice-modal-cancel').addEventListener('click', closeNoticeModal);
        noticeModal.addEventListener('click', function(e) {
            if (e.target === noticeModal) closeNoticeModal();
        });

        noticeTopSwitch.addEventListener('click', function() {
            const isTop = this.classList.toggle('active');
            noticeTopLabel.textContent = isTop ? '置顶' : '不置顶';
        });

        window.editNotice = function(id, title, btn) {
            document.getElementById('notice-modal-title').textContent = '编辑公告';
            document.getElementById('notice-edit-id').value = id;
            const noticeItem = btn.closest('.notice-item');
            const bodyEl = noticeItem.querySelector('.notice-body');
            const isTopEl = noticeItem.querySelector('.notice-title');
            document.getElementById('notice-title-input').value = title;
            document.getElementById('notice-content-input').value = bodyEl ? bodyEl.textContent : '';
            const isTop = noticeItem.querySelector('.notice-meta') && noticeItem.querySelector('.notice-meta').textContent.includes('[置顶]');
            if (isTop) {
                noticeTopSwitch.classList.add('active');
                noticeTopLabel.textContent = '置顶';
            } else {
                noticeTopSwitch.classList.remove('active');
                noticeTopLabel.textContent = '不置顶';
            }
            noticeModal.classList.add('show');
        };

        document.getElementById('notice-modal-submit').addEventListener('click', async function() {
            const editId = document.getElementById('notice-edit-id').value;
            const title = document.getElementById('notice-title-input').value.trim();
            const content = document.getElementById('notice-content-input').value.trim();
            const isTop = noticeTopSwitch.classList.contains('active');

            if (!title || !content) {
                showToast('请填写标题和内容', 'warning');
                return;
            }

            try {
                let url, method;
                if (editId) {
                    url = '/api/admin/notices/' + editId;
                    method = 'PUT';
                } else {
                    url = '/api/admin/notices';
                    method = 'POST';
                }

                const res = await authFetch(url, {
                    method: method,
                    body: JSON.stringify({ title, content, is_top: isTop ? 1 : 0 })
                });
                if (!res) return;
                const json = await res.json();
                if (json.code === 200) {
                    showToast(editId ? '修改成功' : '发布成功', 'success');
                    recordLog(editId ? 'editNotice' : 'addNotice', editId || 0, null);
                    closeNoticeModal();
                    loadNotices();
                } else {
                    showToast(json.message || '操作失败', 'error');
                }
            } catch (err) {
                console.error('发布公告失败:', err);
                showToast('网络错误，请重试', 'error');
            }
        });

        let postviewsPage = 1;
        let postviewsPostId = null;
        let retentionSaved = null;
        let retentionBusy = false;
        const retentionForm = document.getElementById('postviews-retention');
        const retentionEnabled = document.getElementById('retention-enabled');
        const retentionDays = document.getElementById('retention-days');
        const retentionSave = document.getElementById('retention-save');
        const retentionStatus = document.getElementById('retention-status');
        const retentionRetry = document.getElementById('retention-retry');

        function retentionDirty() {
            return retentionSaved && (retentionSaved.valid === false || retentionEnabled.checked !== retentionSaved.enabled || Number(retentionDays.value) !== retentionSaved.days);
        }

        function updateRetentionControls() {
            const ready = Boolean(retentionSaved) && !retentionBusy;
            retentionForm.setAttribute('aria-busy', String(retentionBusy));
            retentionEnabled.disabled = !ready;
            document.getElementById('retention-fields').disabled = !ready;
            retentionDays.disabled = !ready || !retentionEnabled.checked;
            retentionSave.disabled = !ready || !retentionDirty();
            retentionSave.textContent = retentionBusy ? '处理中…' : '保存设置';
            retentionForm.classList.toggle('is-enabled', Boolean(retentionSaved && retentionEnabled.checked));
            retentionForm.classList.toggle('is-dirty', Boolean(retentionDirty()));
        }

        function showRetentionStatus(message, failed) {
            retentionStatus.textContent = message;
            retentionForm.classList.toggle('has-error', Boolean(failed));
        }

        function applyViewRetention(data) {
            if (!data || typeof data.enabled !== 'boolean' || !Number.isInteger(data.days) || data.days < 1 || data.days > 36500) {
                throw new Error('设置数据不完整，请重新读取');
            }
            retentionSaved = { enabled: data.enabled, days: data.days, valid: data.valid !== false };
            retentionEnabled.checked = data.enabled;
            retentionDays.value = data.days;
            document.getElementById('retention-summary').textContent = data.enabled
                ? '已开启 · 自动清理 ' + data.days + ' 天前的记录'
                : '已关闭 · 浏览记录将持续保留';
        }

        async function loadViewRetention() {
            // Switching panels must not overwrite an unsaved edit or race a save.
            if (!retentionForm || retentionBusy || retentionDirty()) return;
            retentionBusy = true;
            retentionRetry.hidden = true;
            showRetentionStatus('正在读取设置…');
            updateRetentionControls();
            try {
                const res = await authFetch('/api/admin/post-views/retention');
                if (!res) throw new Error('设置读取失败，请重试');
                const json = await res.json();
                if (json.code !== 200) throw new Error(json.message || '设置读取失败，请重试');
                applyViewRetention(json.data);
                showRetentionStatus(json.data.valid === false ? '原设置异常，自动清理已暂停。请确认天数和开关后重新保存。' : '修改后需保存；保存不会立即清理记录。', json.data.valid === false);
            } catch (error) {
                retentionSaved = null;
                document.getElementById('retention-summary').textContent = '暂时无法读取当前设置';
                showRetentionStatus(error.message || '设置读取失败，请重试', true);
                retentionRetry.hidden = false;
            } finally {
                retentionBusy = false;
                updateRetentionControls();
            }
        }

        if (retentionForm) {
            retentionForm.addEventListener('input', function() {
                showRetentionStatus(retentionDirty() ? '有修改尚未保存' : '设置未改变');
                updateRetentionControls();
            });
            retentionRetry.addEventListener('click', loadViewRetention);
            retentionForm.addEventListener('submit', async function(event) {
                event.preventDefault();
                if (retentionBusy || !retentionSaved || !retentionDirty()) return;
                const inputDays = Number(retentionDays.value);
                const validDays = Number.isInteger(inputDays) && inputDays >= 1 && inputDays <= 36500;
                const days = retentionEnabled.checked || validDays ? inputDays : retentionSaved.days;
                if (!Number.isInteger(days) || days < 1 || days > 36500) {
                    showRetentionStatus('请输入 1 到 36500 之间的整数天数', true);
                    retentionDays.focus();
                    return;
                }
                retentionBusy = true;
                showRetentionStatus('正在保存…');
                updateRetentionControls();
                try {
                    const res = await authFetch('/api/admin/post-views/retention', {
                        method: 'PUT', body: JSON.stringify({ enabled: retentionEnabled.checked, days: days })
                    });
                    if (!res) throw new Error('未确认保存成功，请重试');
                    const json = await res.json();
                    if (json.code !== 200) throw new Error(json.message || '保存失败，请重试');
                    applyViewRetention(json.data);
                    showRetentionStatus(retentionSaved.enabled ? '已保存，下次自动清理时生效。' : '已保存，自动清理已关闭。');
                } catch (error) {
                    showRetentionStatus(error.message || '未确认保存成功，请重试', true);
                } finally {
                    retentionBusy = false;
                    updateRetentionControls();
                }
            });
            document.getElementById('postviews-search').addEventListener('keydown', function(event) {
                if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); postviewsPage = 1; loadPostViews(); }
            });
        }

        async function loadPostViews(postId) {
            try {
                const tbody = document.getElementById('postviews-list');
                if (!tbody) return;

                tbody.innerHTML = '<tr><td colspan="7"><div class="loading-text"><span class="loading-spinner"></span>加载中...</div></td></tr>';

                if (postId) postviewsPostId = postId;

                const limitSelect = document.getElementById('postviews-limit');
                const limit = limitSelect ? parseInt(limitSelect.value) || 20 : 20;
                const params = new URLSearchParams({ page: postviewsPage, limit: limit });
                if (postviewsPostId) params.set('post_id', postviewsPostId);

                const searchInput = document.getElementById('postviews-search');
                if (searchInput && searchInput.value.trim()) {
                    params.set('keyword', searchInput.value.trim());
                }

                const res = await authFetch('/api/admin/post-views?' + params.toString());
                if (!res) {
                    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#999;">加载失败</td></tr>';
                    return;
                }

                const json = await res.json();
                if (json.code === 200) {
                    const { records, total, totalPages } = json.data;
                    renderPostViewsTable(records);
                    renderPagination('postviews-pagination', postviewsPage, totalPages, (page) => {
                        postviewsPage = page;
                        loadPostViews();
                    });
                } else if (json.code === 403) {
                    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#999;">无权限访问浏览记录</td></tr>';
                } else {
                    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#999;">加载失败</td></tr>';
                }
            } catch (err) {
                console.error('加载浏览记录失败:', err);
                const tbody = document.getElementById('postviews-list');
                if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#999;">网络错误</td></tr>';
            }
        }
        window.loadPostViews = loadPostViews;

        function renderPostViewsTable(records) {
            const tbody = document.getElementById('postviews-list');
            if (!records || records.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7"><div class="admin-empty"><span class="empty-emoji">👁️</span><span>暂无浏览记录</span></div></td></tr>';
                return;
            }

            tbody.innerHTML = records.map(r => {
                const postTitle = r.post_title ? (r.post_title.length > 30 ? r.post_title.substring(0, 30) + '...' : r.post_title) : '(无标题)';
                let viewer = '游客';
                if (r.viewer_nickname) {
                    viewer = escapeHtml(r.viewer_nickname);
                } else if (r.user_id) {
                    viewer = '用户#' + r.user_id;
                }
                const viewerDisplay = r.user_id
                    ? '<span style="color:#3B82F6;cursor:pointer;text-decoration:underline;" data-admin-action="viewer-profile" data-id="' + r.user_id + '">' + escapeHtml(viewer) + '</span>'
                    : escapeHtml(viewer);

                var region = r.ip_region || '';
                var regionDisplay = region
                    ? '<span style="font-size:0.8rem;color:#666;">' + escapeHtml(region) + '</span>'
                    : '<span style="font-size:0.8rem;color:#ccc;">解析中...</span>';

                var isIPv6 = r.viewer_ip && r.viewer_ip.indexOf(':') >= 0;
                var ipDisplay = '-';
                if (r.viewer_ip) {
                  ipDisplay = isIPv6
                    ? '<span style="font-size:0.78rem;color:#999;" title="' + escapeHtml(r.viewer_ip) + '">IPv6</span>'
                    : '<span style="font-size:0.78rem;color:#999;font-family:var(--wall-latin), monospace;">' + escapeHtml(r.viewer_ip) + '</span>';
                }

                return '<tr>' +
                    '<td>' + r.post_id + '</td>' +
                    '<td style="max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">' + escapeHtml(postTitle) + '</td>' +
                    '<td style="white-space: nowrap;">' + viewerDisplay + '</td>' +
                    '<td style="white-space: nowrap;">' + ipDisplay + '</td>' +
                    '<td style="white-space: nowrap;">' + regionDisplay + '</td>' +
                    '<td style="white-space: nowrap; font-size: 0.8rem; color: #666;">' + formatTime(r.viewed_at) + '</td>' +
                    '<td><button class="btn btn-sm btn-ghost" data-admin-action="open-post" data-id="' + r.post_id + '">查看帖子</button></td>' +
                '</tr>';
            }).join('');
        }

        window.clearOldPostViews = async function clearOldPostViews() {
            const days = prompt('要清理多少天前的浏览记录？', String(retentionSaved ? retentionSaved.days : 30));
            if (days === null) return;
            const daysNum = Number(days.trim());
            if (!/^\d+$/.test(days.trim()) || daysNum < 1 || daysNum > 36500) {
                showToast('请输入 1 到 36500 之间的天数', 'error');
                return;
            }

            if (!confirm('确认清理 ' + daysNum + ' 天前的浏览明细？帖子和累计浏览量不受影响，删除的明细无法恢复。')) return;
            try {
                const res = await authFetch('/api/admin/post-views/old?days=' + daysNum, { method: 'DELETE' });
                if (!res) return;
                const json = await res.json();
                if (json.code === 200) {
                    showToast(`已清空 ${json.data.deleted} 条记录`, 'success');
                    postviewsPage = 1;
                    loadPostViews();
                } else {
                    showToast(json.message || '操作失败', 'error');
                }
            } catch (err) {
                showToast('网络错误，请重试', 'error');
            }
        }

        window.clearAllPostViews = async function clearAllPostViews() {
            if (!confirm('确认清空所有浏览记录？此操作不可恢复！')) return;
            if (!confirm('再次确认：真的要清空全部浏览记录吗？')) return;

            try {
                const res = await authFetch('/api/admin/post-views/all', { method: 'DELETE' });
                if (!res) return;
                const json = await res.json();
                if (json.code === 200) {
                    showToast('已清空所有浏览记录', 'success');
                    postviewsPage = 1;
                    loadPostViews();
                } else {
                    showToast(json.message || '操作失败', 'error');
                }
            } catch (err) {
                showToast('网络错误，请重试', 'error');
            }
        }

        window.showViewerProfile = async function showViewerProfile(userId) {
            const modal = document.getElementById('viewer-profile-modal');
            const content = document.getElementById('viewer-profile-content');
            modal.style.display = 'flex';
            content.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">加载中...</div>';

            try {
                const res = await authFetch('/api/admin/users/' + userId + '/profile');
                if (!res) {
                    content.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">加载失败</div>';
                    return;
                }
                const json = await res.json();
                if (json.code !== 200) {
                    content.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">' + escapeHtml(json.message || '加载失败') + '</div>';
                    return;
                }
                const u = json.data;
                const roleNames = { user: '普通用户', reviewer: '审核员', radio_admin: '广播管理员', admin: '管理员', super_admin: '超级管理员' };
                const statusText = u.status === 1 ? '<span style="color:#10B981;">● 正常</span>' : '<span style="color:#EF4444;">● 已禁用</span>';
                var banInfo = '';
                if (u.status === 0 && u.ban_reason) {
                    banInfo = '<div style="margin-top:12px;padding:12px;background:#fef2f2;border:1px solid #fecaca;border-radius:10px;">'
                        + '<div style="font-size:0.8rem;color:#dc2626;font-weight:600;margin-bottom:6px;">🔒 封禁信息</div>'
                        + '<div style="font-size:0.82rem;color:#991b1b;"><span style="color:#b91c1c;">原因：</span>' + escapeHtml(u.ban_reason) + '</div>'
                        + (u.ban_attempt_ip ? '<div style="font-size:0.82rem;color:#991b1b;margin-top:4px;"><span style="color:#b91c1c;">最后尝试IP：</span>' + escapeHtml(u.ban_attempt_ip) + '（' + (u.ban_attempt_count || 1) + '次）</div>' : '')
                        + '</div>';
                }
                const avatar = u.avatar || '/uploads/avatars/default.png';
                const nickname = escapeHtml(u.nickname || u.username || '未设置');
                const email = escapeHtml(u.email || '-');
                const role = roleNames[u.role] || u.role || '-';
                const joinedAt = u.created_at ? formatTime(new Date(u.created_at)) : '-';
                const bio = u.bio ? '<div style="margin-top:12px;padding:10px;background:#F9FAFB;border-radius:8px;"><div style="font-size:0.8rem;color:#999;margin-bottom:4px;">个人简介</div><div style="font-size:0.85rem;color:#555;">' + escapeHtml(u.bio) + '</div></div>' : '';
                const location = u.location ? '<div><span style="font-size:0.8rem;color:#999;">位置</span> ' + escapeHtml(u.location) + '</div>' : '';
                const birthday = u.birthday ? '<div><span style="font-size:0.8rem;color:#999;">生日</span> ' + escapeHtml(String(u.birthday)) + '</div>' : '';

                content.innerHTML = '<div style="text-align:center;padding:20px 0;">' +
                    '<img src="' + escapeHtml(avatar) + '" style="width:72px;height:72px;border-radius:50%;object-fit:cover;border:3px solid #F3F4F6;">' +
                    '<div style="font-size:1.1rem;font-weight:600;margin-top:8px;">' + nickname + '</div>' +
                    '<div style="font-size:0.85rem;color:#6B7280;margin-top:4px;">' + role + '</div>' +
                '</div>' +
                '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin:16px 0;">' +
                    '<div style="text-align:center;padding:12px;background:#F9FAFB;border-radius:10px;">' +
                        '<div style="font-size:1.3rem;font-weight:700;color:#3B82F6;">' + (u.post_count || 0) + '</div>' +
                        '<div style="font-size:0.75rem;color:#999;margin-top:2px;">帖子</div>' +
                    '</div>' +
                    '<div style="text-align:center;padding:12px;background:#F9FAFB;border-radius:10px;">' +
                        '<div style="font-size:1.3rem;font-weight:700;color:#10B981;">' + (u.view_count || 0) + '</div>' +
                        '<div style="font-size:0.75rem;color:#999;margin-top:2px;">浏览</div>' +
                    '</div>' +
                    '<div style="text-align:center;padding:12px;background:#F9FAFB;border-radius:10px;">' +
                        '<div style="font-size:0.85rem;font-weight:600;color:#666;">' + statusText + '</div>' +
                        '<div style="font-size:0.75rem;color:#999;margin-top:2px;">状态</div>' +
                    '</div>' +
                '</div>' +
                '<div style="font-size:0.85rem;color:#555;line-height:1.8;">' +
                    '<div><span style="font-size:0.8rem;color:#999;">用户名</span> ' + escapeHtml(u.username || '-') + '</div>' +
                    '<div><span style="font-size:0.8rem;color:#999;">邮箱</span> ' + email + '</div>' +
                    '<div><span style="font-size:0.8rem;color:#999;">ID</span> #' + u.id + '</div>' +
                    '<div><span style="font-size:0.8rem;color:#999;">注册时间</span> ' + joinedAt + '</div>' +
                    (location || birthday ? '<div style="display:flex;gap:16px;margin-top:4px;">' + location + birthday + '</div>' : '') +
                '</div>' +
                bio + banInfo;
            } catch (err) {
                console.error('加载用户资料失败:', err);
                content.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">网络错误</div>';
            }
        }

        window.closeViewerProfile = function closeViewerProfile() {
            document.getElementById('viewer-profile-modal').style.display = 'none';
        }

        let feedbacksPage = 1;
        let feedbacksStatus = 'all';

        const manualContributions = document.getElementById('manual-contributions');
        const manualContributionsList = document.getElementById('manual-contributions-list');
        const manualContributionsStatus = document.getElementById('manual-contributions-status');

        async function loadManualContributions() {
            manualContributionsList.textContent = '正在加载手动上墙记录…';
            try {
                const res = await authFetch('/api/admin/manual-contributions');
                if (!res) {
                    manualContributionsList.textContent = '暂时无法加载手动上墙记录';
                    return;
                }

                const json = await res.json();
                if (json.code !== 200) {
                    manualContributionsList.textContent = json.message;
                    return;
                }
                if (!json.data.length) {
                    manualContributionsList.textContent = '还没有手动上墙的记录';
                    return;
                }

                const list = document.createElement('ul');
                json.data.forEach(entry => {
                    const item = document.createElement('li');
                    const label = document.createElement('span');
                    label.textContent = entry.title + ' · ' + entry.author_name + ' 提出';
                    const remove = document.createElement('button');
                    remove.type = 'button';
                    remove.className = 'btn btn-sm btn-ghost';
                    remove.textContent = '撤下';
                    remove.setAttribute('aria-label', '撤下「' + entry.title + '」');
                    remove.dataset.adminAction = 'remove-manual-contribution';
                    remove.dataset.id = entry.id;
                    item.append(label, remove);
                    list.append(item);
                });
                manualContributionsList.replaceChildren(list);
            } catch (err) {
                manualContributionsList.textContent = '读取手动贡献失败';
            }
        }

        manualContributions.addEventListener('toggle', () => {
            if (manualContributions.open) loadManualContributions();
        });

        async function submitManualContribution(form) {
            const submit = form.querySelector('button[type="submit"]');
            submit.disabled = true;
            manualContributionsStatus.textContent = '正在保存…';
            try {
                const res = await authFetch(form.getAttribute('action'), {
                    method: 'POST',
                    body: JSON.stringify(Object.fromEntries(new FormData(form)))
                });
                if (!res) {
                    manualContributionsStatus.textContent = '暂时无法上墙';
                    return;
                }

                const json = await res.json();
                manualContributionsStatus.textContent = json.message;
                if (json.code === 200) {
                    form.reset();
                    form.elements.authorName.focus();
                    await loadManualContributions();
                }
            } catch (err) {
                manualContributionsStatus.textContent = '保存失败，请重试';
            } finally {
                submit.disabled = false;
            }
        }

        async function removeManualContribution(id, button) {
            if (!confirm('确定要撤下这条贡献吗？')) return;
            button.disabled = true;
            try {
                const res = await authFetch('/api/admin/manual-contributions/' + id, { method: 'DELETE' });
                if (!res) return;
                const json = await res.json();
                manualContributionsStatus.textContent = json.message;
                if (json.code === 200 || json.code === 404) {
                    manualContributions.querySelector('summary').focus();
                    await loadManualContributions();
                }
            } catch (err) {
                manualContributionsStatus.textContent = '撤下失败，请重试';
            } finally {
                button.disabled = false;
            }
        }

        async function loadFeedbacks() {
            try {
                const statusFilter = document.getElementById('feedback-status-filter');
                if (statusFilter) feedbacksStatus = statusFilter.value;

                const params = new URLSearchParams({ page: feedbacksPage, limit: 15 });
                if (feedbacksStatus !== 'all') params.set('status', feedbacksStatus);

                const res = await authFetch('/api/admin/feedbacks?' + params.toString());
                if (!res) return;
                const json = await res.json();
                if (json.code === 200) {
                    const { feedbacks, total, totalPages } = json.data;
                    document.getElementById('feedbacks-count').textContent = '共 ' + total + ' 条';
                    renderFeedbacksTable(feedbacks);
                    renderPagination('feedbacks-pagination', feedbacksPage, totalPages, (page) => {
                        feedbacksPage = page;
                        loadFeedbacks();
                    });
                }
            } catch (err) {
                showToast('加载反馈列表失败', 'error');
            }
        }

        function renderFeedbacksTable(feedbacks) {
            const tbody = document.getElementById('feedbacks-tbody');
            if (!feedbacks || feedbacks.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7"><div class="admin-empty"><span class="empty-emoji">📭</span><span>暂无反馈</span></div></td></tr>';
                return;
            }

            const typeMap = {
                'suggest': { icon: '💡', text: '建议', color: '#3B82F6' },
                'bug': { icon: '🐛', text: 'Bug', color: '#EF4444' },
                'complaint': { icon: '📢', text: '投诉', color: '#F59E0B' },
                'other': { icon: '📝', text: '其他', color: '#6B7280' }
            };

            const statusMap = {
                'pending': { text: '待处理', color: '#F59E0B', bg: '#FEF3C7' },
                'processing': { text: '处理中', color: '#3B82F6', bg: '#DBEAFE' },
                'resolved': { text: '已解决', color: '#10B981', bg: '#D1FAE5' },
                'accepted': { text: '已采纳', color: '#7C3AED', bg: '#EDE9FE' },
                'closed': { text: '已关闭', color: '#6B7280', bg: '#F3F4F6' }
            };

            tbody.innerHTML = feedbacks.map(f => {
                const type = typeMap[f.type] || typeMap['other'];
                const status = statusMap[f.status] || statusMap['pending'];
                const submitter = f.nickname || f.username || '匿名用户';

                return '<tr>' +
                    '<td>' + f.id + '</td>' +
                    '<td><span style="color: ' + type.color + ';">' + type.icon + ' ' + type.text + '</span></td>' +
                    '<td style="max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">' + escapeHtml(f.title) + '</td>' +
                    '<td>' + escapeHtml(submitter) + '</td>' +
                    '<td><span style="background: ' + status.bg + '; color: ' + status.color + '; padding: 2px 8px; border-radius: 12px; font-size: 0.75rem; font-weight: 600;">' + status.text + (f.contribution?.onWall ? ' · 已上墙' : '') + '</span></td>' +
                    '<td style="white-space: nowrap; font-size: 0.8rem; color: var(--text-light);">' + formatTime(f.created_at) + '</td>' +
                    '<td>' +
                        '<button class="btn btn-sm btn-accent" data-admin-action="view-feedback" data-id="' + f.id + '" title="查看/回复">👁 查看</button> ' +
                        '<button class="btn btn-sm btn-ghost" style="color: #DC2626;" data-admin-action="admin-action" data-action-name="deleteFeedback" data-id="' + f.id + '" title="删除">🗑</button>' +
                    '</td>' +
                '</tr>';
            }).join('');
        }

        window.viewFeedback = async function(id) {
            try {
                const res = await authFetch('/api/admin/feedbacks/' + id);
                if (!res) {
                    showToast('加载失败，请重试', 'error');
                    return;
                }
                const json = await res.json();
                if (json.code === 200) {
                    const f = json.data;
                    const typeMap = { 'suggest': '💡 建议', 'bug': '🐛 Bug', 'complaint': '📢 投诉', 'other': '📝 其他' };
                    const statusMap = { 'pending': '待处理', 'processing': '处理中', 'resolved': '已解决', 'accepted': '已采纳', 'closed': '已关闭' };
                    const contribution = f.contribution;

                    const existingModal = document.getElementById('feedback-detail-modal');
                    if (existingModal) existingModal.remove();

                    const modalHtml = `
                    <div class="modal-overlay show" id="feedback-modal-overlay" data-admin-action="close-feedback-overlay">
                        <div class="modal" id="feedback-detail-modal">
                            <div class="modal-header">
                                <h3>💬 反馈详情 #${f.id}</h3>
                                <button class="modal-close" data-admin-action="close-feedback">×</button>
                            </div>
                            <div class="modal-body">
                                <div class="feedback-info-item"><strong>类型：</strong><span class="feedback-type-badge">${Object.prototype.hasOwnProperty.call(typeMap, f.type) ? typeMap[f.type] : escapeHtml(f.type || '-')}</span></div>
                                <div class="feedback-info-item"><strong>标题：</strong>${escapeHtml(f.title)}</div>
                                <div class="feedback-info-item"><strong>提交者：</strong>${escapeHtml(f.nickname || f.username || '匿名用户')}</div>
                                <div class="feedback-info-item"><strong>联系方式：</strong>${escapeHtml(f.contact || '未填写')}</div>
                                <div class="feedback-info-item"><strong>当前状态：</strong><span class="feedback-status-badge status-${Object.prototype.hasOwnProperty.call(statusMap, f.status) ? f.status : 'pending'}">${Object.prototype.hasOwnProperty.call(statusMap, f.status) ? statusMap[f.status] : escapeHtml(f.status || '-')}</span></div>
                                ${contribution?.eligible ? `<div class="feedback-info-item"><strong>贡献墙：</strong>${contribution.onWall ? '<a href="/feedback#contributorsWall" target="_blank" rel="noopener">已公开</a>' : '未公开'}</div>` : ''}
                                <div class="feedback-info-item"><strong>提交时间：</strong>${formatTime(f.created_at)}</div>
                                <div class="feedback-content-section">
                                    <strong>反馈内容：</strong>
                                    <div class="feedback-content">${escapeHtml(f.content)}</div>
                                </div>
                                ${f.reply ? `
                                <div class="feedback-reply-section">
                                    <strong>管理员回复：</strong>
                                    <div class="feedback-reply">${escapeHtml(f.reply)}</div>
                                </div>` : ''}
                                <form class="feedback-action-section" id="feedback-reply-form" data-id="${f.id}" method="post" action="/api/admin/feedbacks/${f.id}/reply">
                                    <div class="form-group">
                                        <label for="feedback-reply-content">回复内容</label>
                                        <textarea id="feedback-reply-content" name="reply" class="form-input" rows="3">${escapeHtml(f.reply || '')}</textarea>
                                    </div>
                                    <div class="form-group">
                                        <label for="feedback-reply-status">处理状态</label>
                                        <select id="feedback-reply-status" name="status" class="form-input" data-admin-action="feedback-publication">
                                            <option value="pending" ${f.status === 'pending' ? 'selected' : ''}>待处理</option>
                                            <option value="processing" ${f.status === 'processing' ? 'selected' : ''}>处理中</option>
                                            <option value="resolved" ${f.status === 'resolved' ? 'selected' : ''}>已解决</option>
                                            <option value="accepted" ${f.status === 'accepted' ? 'selected' : ''}>已采纳</option>
                                            <option value="closed" ${f.status === 'closed' ? 'selected' : ''}>已关闭</option>
                                        </select>
                                    </div>
                                    ${contribution?.eligible ? `<div class="form-group">
                                        <label for="feedback-publish-contribution" class="feedback-publish-choice">
                                            <input id="feedback-publish-contribution" name="publishContribution" type="checkbox" aria-describedby="feedback-contribution-hint" data-admin-action="feedback-publication" ${contribution.onWall ? 'checked' : ''} ${f.status === 'accepted' ? '' : 'disabled'}>
                                            放到贡献墙
                                        </label>
                                        <small class="form-hint" id="feedback-contribution-hint">仅已采纳的反馈可公开。取消勾选并保存即可撤下。</small>
                                    </div>
                                    <div id="feedback-contribution-fields" ${contribution.onWall ? '' : 'hidden'}>
                                        <div class="form-group">
                                            <label for="feedback-contribution-title">公开改进标题</label>
                                            <input id="feedback-contribution-title" name="contributionTitle" type="text" class="form-input" maxlength="80" aria-describedby="feedback-contribution-title-hint" value="${escapeHtml(f.contribution_title || '')}" ${contribution.onWall ? 'required' : 'disabled'}>
                                            <small class="form-hint" id="feedback-contribution-title-hint">用 80 字以内写清楚采纳了哪项改进。贡献墙会展示这段文字和作者昵称。</small>
                                        </div>
                                    </div>` : ''}
                                </form>
                            </div>
                            <div class="modal-footer">
                                <button type="button" class="btn btn-ghost" data-admin-action="close-feedback">取消</button>
                                <button type="submit" class="btn btn-primary" form="feedback-reply-form">保存处理结果</button>
                            </div>
                        </div>
                    </div>`;

                    document.body.insertAdjacentHTML('beforeend', modalHtml);
                } else {
                    showToast(json.message || '加载反馈详情失败', 'error');
                }
            } catch (err) {
                console.error('加载反馈详情失败:', err);
                showToast('加载失败，请重试', 'error');
            }
        };

        window.closeFeedbackModal = function() {
            const modal = document.getElementById('feedback-detail-modal');
            const overlay = document.getElementById('feedback-modal-overlay');
            if (modal) {
                modal.classList.remove('show');
                setTimeout(() => modal.remove(), 200);
            }
            if (overlay) {
                overlay.classList.remove('show');
                setTimeout(() => overlay.remove(), 200);
            }
            document.body.style.overflow = '';
        };

        window.submitFeedbackReply = async function(id) {
            const form = document.getElementById('feedback-reply-form');
            const data = Object.fromEntries(new FormData(form));
            const publish = document.getElementById('feedback-publish-contribution');
            if (publish) data.publishContribution = publish.checked && !publish.disabled;
            const button = document.querySelector('[type="submit"][form="feedback-reply-form"]');
            button.disabled = true;

            try {
                const res = await authFetch('/api/admin/feedbacks/' + id + '/reply', {
                    method: 'PUT',
                    body: JSON.stringify(data)
                });
                if (!res) return;
                const json = await res.json();
                if (json.code === 200) {
                    showToast(json.message || '回复成功', 'success');
                    closeFeedbackModal();
                    loadFeedbacks();
                    window.refreshSidebarBadgesNow();
                } else {
                    showToast(json.message || '回复失败', 'error');
                }
            } catch (err) {
                showToast('网络错误，请重试', 'error');
            } finally {
                button.disabled = false;
            }
        };

        const originalAdminAction = window.adminAction;
        window.adminAction = async function(action, id, extra) {
            if (action === 'deleteFeedback') {
                if (!confirm('确定要删除这条反馈吗？')) return;
                try {
                    const res = await authFetch('/api/admin/feedbacks/' + id, { method: 'DELETE' });
                    if (!res) return;
                    const json = await res.json();
                    if (json.code === 200) {
                        showToast('删除成功', 'success');
                        loadFeedbacks();
                    } else {
                        showToast(json.message || '删除失败', 'error');
                    }
                } catch (err) {
                    showToast('网络错误，请重试', 'error');
                }
                return;
            }
            originalAdminAction(action, id, extra);
        };

        async function loadSettings() {
            loadDeploymentStatus(false);
            loadAdminReleaseNotes(false);
            try {
                const res = await authFetch('/api/admin/settings');
                if (!res) return;
                const json = await res.json();
                if (json.code === 200) {
                    const s = json.data;
                    document.getElementById('setting-site-name').value = s.site_name || '';

                    const registerSwitch = document.getElementById('setting-register-switch');
                    const registerLabel = document.getElementById('setting-register-label');
                    if (s.allow_register) {
                        registerSwitch.classList.add('active');
                        registerLabel.textContent = '已开启';
                    } else {
                        registerSwitch.classList.remove('active');
                        registerLabel.textContent = '已关闭';
                    }

                    const reviewSwitch = document.getElementById('setting-review-switch');
                    const reviewLabel = document.getElementById('setting-review-label');
                    if (s.post_review) {
                        reviewSwitch.classList.add('active');
                        reviewLabel.textContent = '已开启';
                    } else {
                        reviewSwitch.classList.remove('active');
                        reviewLabel.textContent = '已关闭';
                    }

                    const songSwitch = document.getElementById('setting-song-switch');
                    const songLabel = document.getElementById('setting-song-label');
                    if (s.song_enabled) {
                        songSwitch.classList.add('active');
                        songLabel.textContent = '已开启';
                    } else {
                        songSwitch.classList.remove('active');
                        songLabel.textContent = '已关闭';
                    }

                    const dailySongLimitInput = document.getElementById('setting-daily-song-limit');
                    if (dailySongLimitInput && s.daily_song_limit !== undefined) {
                        dailySongLimitInput.value = s.daily_song_limit || 3;
                    }

                    const anonPostSwitch = document.getElementById('setting-anon-post-switch');
                    const anonPostLabel = document.getElementById('setting-anon-post-label');
                    if (s.anon_post) {
                        anonPostSwitch.classList.add('active');
                        anonPostLabel.textContent = '已开启';
                    } else {
                        anonPostSwitch.classList.remove('active');
                        anonPostLabel.textContent = '已关闭';
                    }

                    const anonCommentSwitch = document.getElementById('setting-anon-comment-switch');
                    const anonCommentLabel = document.getElementById('setting-anon-comment-label');
                    if (s.anon_comment) {
                        anonCommentSwitch.classList.add('active');
                        anonCommentLabel.textContent = '已开启';
                    } else {
                        anonCommentSwitch.classList.remove('active');
                        anonCommentLabel.textContent = '已关闭';
                    }

                    const anonSongSwitch = document.getElementById('setting-anon-song-switch');
                    const anonSongLabel = document.getElementById('setting-anon-song-label');
                    if (s.anon_song) {
                        anonSongSwitch.classList.add('active');
                        anonSongLabel.textContent = '已开启';
                    } else {
                        anonSongSwitch.classList.remove('active');
                        anonSongLabel.textContent = '已关闭';
                    }

                    const emailSwitch = document.getElementById('setting-email-switch');
                    const emailLabel = document.getElementById('setting-email-label');
                    if (s.email_enabled) {
                        emailSwitch.classList.add('active');
                        emailLabel.textContent = '已开启';
                    } else {
                        emailSwitch.classList.remove('active');
                        emailLabel.textContent = '已关闭';
                    }
                    const registerEmailSwitch = document.getElementById('setting-register-email-switch');
                    const registerEmailLabel = document.getElementById('setting-register-email-label');
                    if (s.register_email_verify_enabled) {
                        registerEmailSwitch.classList.add('active');
                        registerEmailLabel.textContent = '已开启';
                    } else {
                        registerEmailSwitch.classList.remove('active');
                        registerEmailLabel.textContent = '已关闭';
                    }
                    const songPendingAdminSwitch = document.getElementById('setting-song-pending-admin-switch');
                    const songPendingAdminLabel = document.getElementById('setting-song-pending-admin-label');
                    if (s.song_pending_admin_notify) {
                        songPendingAdminSwitch.classList.add('active');
                        songPendingAdminLabel.textContent = '已开启';
                    } else {
                        songPendingAdminSwitch.classList.remove('active');
                        songPendingAdminLabel.textContent = '已关闭';
                    }
                    document.getElementById('setting-smtp-host').value = s.smtp_host || '';
                    document.getElementById('setting-smtp-port').value = s.smtp_port || '587';
                    document.getElementById('setting-smtp-user').value = s.smtp_user || '';
                    const smtpPassInput = document.getElementById('setting-smtp-pass');
                    if (smtpPassInput) {
                        smtpPassInput.value = '';
                        smtpPassInput.placeholder = s.smtp_pass_configured ? '已配置（留空保持不变）' : '输入密码或授权码';
                    }
                    document.getElementById('setting-smtp-from').value = s.smtp_from || '';

                    const festivalSwitch = document.getElementById('setting-festival-switch');
                    const festivalLabel = document.getElementById('setting-festival-label');
                    if (s.festival_enabled) {
                        festivalSwitch.classList.add('active');
                        festivalLabel.textContent = '已开启';
                    } else {
                        festivalSwitch.classList.remove('active');
                        festivalLabel.textContent = '已关闭';
                    }
                    setFestivalTheme(s.festival_theme || 'teachers_day');

                    _settingsLoaded = true;
                }
            } catch (err) {
                showToast('加载系统设置失败', 'error');
            }
        }

        document.getElementById('setting-register-switch').addEventListener('click', function() {
            const isActive = this.classList.toggle('active');
            document.getElementById('setting-register-label').textContent = isActive ? '已开启' : '已关闭';
            autoSaveSettings();
        });
        document.getElementById('setting-review-switch').addEventListener('click', function() {
            const isActive = this.classList.toggle('active');
            document.getElementById('setting-review-label').textContent = isActive ? '已开启' : '已关闭';
            autoSaveSettings();
        });
        document.getElementById('setting-song-switch').addEventListener('click', function() {
            const isActive = this.classList.toggle('active');
            document.getElementById('setting-song-label').textContent = isActive ? '已开启' : '已关闭';
            autoSaveSettings();
        });
        document.getElementById('setting-anon-post-switch').addEventListener('click', function() {
            const isActive = this.classList.toggle('active');
            document.getElementById('setting-anon-post-label').textContent = isActive ? '已开启' : '已关闭';
            autoSaveSettings();
        });
        document.getElementById('setting-anon-comment-switch').addEventListener('click', function() {
            const isActive = this.classList.toggle('active');
            document.getElementById('setting-anon-comment-label').textContent = isActive ? '已开启' : '已关闭';
            autoSaveSettings();
        });
        document.getElementById('setting-anon-song-switch').addEventListener('click', function() {
            const isActive = this.classList.toggle('active');
            document.getElementById('setting-anon-song-label').textContent = isActive ? '已开启' : '已关闭';
            autoSaveSettings();
        });
        document.getElementById('setting-email-switch').addEventListener('click', function() {
            const isActive = this.classList.toggle('active');
            document.getElementById('setting-email-label').textContent = isActive ? '已开启' : '已关闭';
            saveEmailConfig();
        });
        document.getElementById('setting-register-email-switch').addEventListener('click', function() {
            const isActive = this.classList.toggle('active');
            document.getElementById('setting-register-email-label').textContent = isActive ? '已开启' : '已关闭';
            saveEmailConfig();
        });
        document.getElementById('setting-song-pending-admin-switch').addEventListener('click', function() {
            const isActive = this.classList.toggle('active');
            document.getElementById('setting-song-pending-admin-label').textContent = isActive ? '已开启' : '已关闭';
            saveEmailConfig();
        });
        document.getElementById('setting-festival-switch').addEventListener('click', function() {
            const isActive = this.classList.toggle('active');
            document.getElementById('setting-festival-label').textContent = isActive ? '已开启' : '已关闭';
            autoSaveSettings();
        });
        document.getElementById('festival-theme-toggle').addEventListener('click', function() {
            const options = document.getElementById('festival-theme-options');
            const isOpen = this.getAttribute('aria-expanded') === 'true';
            this.setAttribute('aria-expanded', String(!isOpen));
            options.hidden = isOpen;
        });
        document.querySelectorAll('input[name="festival_theme"]').forEach(function(input) {
            input.addEventListener('change', function() {
                updateFestivalThemeSummary(this.value);
                _themeSavePending = true;
                var options = document.getElementById('festival-theme-options');
                var toggle = document.getElementById('festival-theme-toggle');
                if (options) options.hidden = true;
                if (toggle) toggle.setAttribute('aria-expanded', 'false');
                autoSaveSettings();
            });
        });

        window.saveEmailConfig = async function() {
            var btn = document.getElementById('setting-save-email-btn');
            btn.disabled = true;
            btn.textContent = '⏳ 保存中...';
            try {
                var res = await authFetch('/api/admin/settings');
                if (!res) { btn.disabled = false; btn.textContent = '💾 保存邮件配置'; return; }
                var data = await res.json();
                var cur = (data.code === 200 && data.data) ? data.data : {};
                var body = { ...cur };
                body.email_enabled = document.getElementById('setting-email-switch').classList.contains('active') ? 1 : 0;
                body.register_email_verify_enabled = document.getElementById('setting-register-email-switch').classList.contains('active') ? 1 : 0;
                body.song_pending_admin_notify = document.getElementById('setting-song-pending-admin-switch').classList.contains('active') ? 1 : 0;
                body.smtp_host = document.getElementById('setting-smtp-host').value.trim();
                body.smtp_port = document.getElementById('setting-smtp-port').value.trim() || '587';
                body.smtp_user = document.getElementById('setting-smtp-user').value.trim();
                delete body.smtp_pass;
                var smtpPass = document.getElementById('setting-smtp-pass').value.trim();
                if (smtpPass) body.smtp_pass = smtpPass;
                body.smtp_from = document.getElementById('setting-smtp-from').value.trim();
                body.festival_theme = getSelectedFestivalTheme();

                var saveRes = await authFetch('/api/admin/settings', { method: 'PUT', body: JSON.stringify(body) });
                if (!saveRes) { btn.disabled = false; btn.textContent = '💾 保存邮件配置'; return; }
                var saveData = await saveRes.json();
                if (saveData.code === 200) {
                    showToast('✅ 邮件配置保存成功！', 'success');
                    var hint = document.getElementById('settings-save-hint');
                    if (hint) { hint.style.opacity = '1'; setTimeout(function() { hint.style.opacity = '0'; }, 2000); }
                } else {
                    showToast('❌ ' + (saveData.message || '保存失败'), 'error');
                }
            } catch (err) {
                showToast('❌ 保存失败: ' + err.message, 'error');
            } finally {
                btn.disabled = false;
                btn.textContent = '💾 保存邮件配置';
            }
        };

        window.testEmailSend = async function() {
            var testEmail = document.getElementById('setting-test-email').value.trim();
            if (!testEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail)) {
                showToast('请输入有效的测试邮箱地址', 'warning');
                return;
            }
            var btn = document.getElementById('setting-test-btn');
            btn.disabled = true;
            btn.textContent = '⏳ 发送中...';
            try {
                var res = await authFetch('/api/admin/test-email', {
                    method: 'POST',
                    body: JSON.stringify({ email: testEmail })
                });
                if (!res) return;
                var data = await res.json();
                if (data.code === 200) {
                    showToast('✅ 测试邮件已发送到 ' + testEmail + '，请检查收件箱！', 'success');
                } else {
                    showToast('❌ ' + (data.message || '发送失败，请检查SMTP配置'), 'error');
                }
            } catch (err) {
                showToast('❌ 发送失败: ' + err.message, 'error');
            } finally {
                btn.disabled = false;
                btn.textContent = '✈️ 发送测试';
            }
        };

        window.loadEmailLogs = async function() {
            var container = document.getElementById('emailLogsContainer');
            if (!container) return;
            container.innerHTML = '<div style="text-align:center;padding:20px;color:#999;">加载中...</div>';
            try {
                var token = localStorage.getItem('token') || sessionStorage.getItem('token') || '';
                var res = await fetch('/api/admin/email-logs', {
                    headers: { 'Authorization': 'Bearer ' + token }
                });
                var data = await res.json();
                if (data.code !== 200 || !data.data || !data.data.logs) {
                    container.innerHTML = '<div style="text-align:center;padding:20px;color:#999;">暂无记录</div>';
                    return;
                }
                var logs = data.data.logs;
                if (logs.length === 0) {
                    container.innerHTML = '<div style="text-align:center;padding:20px;color:#999;">暂无邮件发送记录</div>';
                    return;
                }
                var html = '<table style="width:100%;border-collapse:collapse;font-size:12px;">';
                html += '<tr style="background:#667eea;color:#fff;">' +
                    '<th style="padding:6px 8px;text-align:left;">时间</th>' +
                    '<th style="padding:6px 8px;text-align:left;">收件人</th>' +
                    '<th style="padding:6px 8px;text-align:left;">主题</th>' +
                    '<th style="padding:6px 8px;text-align:left;">用户</th>' +
                    '<th style="padding:6px 8px;text-align:left;">状态</th>' +
                    '<th style="padding:6px 8px;text-align:left;">操作</th></tr>';
                for (var i = 0; i < logs.length; i++) {
                    var l = logs[i];
                    var time = l.created_at ? escapeHtml(String(l.created_at).replace('T', ' ').substring(0, 19)) : '';
                    var st = l.status === 'success' ? '✅ 成功' : '❌ 失败';
                    var sc = l.status === 'success' ? '#10B981' : '#EF4444';
                    html += '<tr style="border-bottom:1px solid #f0f0f0;">' +
                        '<td style="padding:6px 8px;color:#888;white-space:nowrap;">' + time + '</td>' +
                        '<td style="padding:6px 8px;max-width:160px;overflow:hidden;text-overflow:ellipsis;">' + escapeHtml(l.to_email || '') + '</td>' +
                        '<td style="padding:6px 8px;max-width:200px;overflow:hidden;text-overflow:ellipsis;" title="' + escapeHtml(l.content_preview || l.subject || '') + '">' + escapeHtml(l.subject || '') + '</td>' +
                        '<td style="padding:6px 8px;color:#888;">' + escapeHtml(l.target_user_name || '') + '</td>' +
                        '<td style="padding:6px 8px;color:' + sc + ';">' + st + '<br><span style="font-size:11px;color:#999;">' + escapeHtml(l.error_msg || l.type || '') + '</span></td>' +
                        '<td style="padding:6px 8px;"><button style="background:#EF4444;color:#fff;border:none;padding:4px 8px;border-radius:4px;cursor:pointer;font-size:11px;" data-admin-action="delete-email-log" data-id="' + Number(l.id || 0) + '">🗑 删除</button></td></tr>';
                }
                html += '</table>';
                container.innerHTML = html;
            } catch(e) {
                container.innerHTML = '<div style="text-align:center;padding:20px;color:#EF4444;">加载失败</div>';
            }
        };

        window.deleteEmailLog = async function(logId) {
            if (!confirm('确定要删除这条邮件记录吗？')) return;
            try {
                var token = localStorage.getItem('token') || sessionStorage.getItem('token') || '';
                var res = await fetch('/api/admin/email-logs/' + logId, {
                    method: 'DELETE',
                    headers: { 'Authorization': 'Bearer ' + token }
                });
                var data = await res.json();
                if (data.code === 200) {
                    showToast('删除成功', 'success');
                    loadEmailLogs();
                } else {
                    showToast(data.message || '删除失败', 'error');
                }
            } catch(e) {
                showToast('删除失败', 'error');
            }
        };

        window.clearOldEmailLogs = async function() {
            var daysSelect = document.getElementById('email-log-clean-days');
            var days = daysSelect ? parseInt(daysSelect.value) : 30;
            if (!confirm('确定要清空 ' + days + ' 天前的所有邮件记录吗？')) return;
            try {
                var token = localStorage.getItem('token') || sessionStorage.getItem('token') || '';
                var res = await fetch('/api/admin/email-logs/old?days=' + days, {
                    method: 'DELETE',
                    headers: { 'Authorization': 'Bearer ' + token }
                });
                var data = await res.json();
                if (data.code === 200) {
                    showToast('已删除 ' + days + ' 天前的邮件记录（共 ' + data.data.deleted + ' 条）', 'success');
                    loadEmailLogs();
                } else {
                    showToast(data.message || '清空失败', 'error');
                }
            } catch(e) {
                showToast('清空失败', 'error');
            }
        };

        window.clearAllEmailLogs = async function() {
            if (!confirm('确定要清空所有邮件记录吗？此操作不可恢复！')) return;
            try {
                var token = localStorage.getItem('token') || sessionStorage.getItem('token') || '';
                var res = await fetch('/api/admin/email-logs/all', {
                    method: 'DELETE',
                    headers: { 'Authorization': 'Bearer ' + token }
                });
                var data = await res.json();
                if (data.code === 200) {
                    showToast('已清空所有邮件记录（共 ' + data.data.deleted + ' 条）', 'success');
                    loadEmailLogs();
                } else {
                    showToast(data.message || '清空失败', 'error');
                }
            } catch(e) {
                showToast('清空失败', 'error');
            }
        };

        let emailRecipientType = 'all';

        async function loadEmailPanel() {
            updateEmailRecipientCount();
            loadEmailHistory();
        }

        async function updateEmailRecipientCount() {
            try {
                const res = await authFetch('/api/admin/email/recipients?type=' + emailRecipientType);
                if (!res) return;
                const json = await res.json();
                if (json.code === 200) {
                    const countEl = document.getElementById('emailRecipientCount');
                    if (countEl) {
                        if (json.data.emailCount !== undefined) {
                            countEl.innerHTML = '共 <span class="count-number">' + json.data.count + '</span> 人（其中 <span class="count-number">' + json.data.emailCount + '</span> 人有邮箱）';
                        } else {
                            countEl.innerHTML = '预计发送：<span class="count-number">' + json.data.count + '</span> 人';
                        }
                    }
                }
            } catch (err) {
                console.error('获取收件人数量失败:', err);
            }
        }

        document.getElementById('panel-email').addEventListener('change', function(e) {
            if (e.target && e.target.name === 'emailRecipient') {
                emailRecipientType = e.target.value;
                updateEmailRecipientCount();
            }
        });

        window.previewEmail = function() {
            const subject = document.getElementById('emailSubject').value.trim();
            const content = document.getElementById('emailContent').value.trim();

            if (!subject || !content) {
                showToast('请填写标题和内容', 'warning');
                return;
            }

            const previewHtml = `
                <div id="email-preview-modal" style="position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.5);z-index:10000;display:flex;align-items:center;justify-content:center;">
                    <div style="background:#fff;border-radius:20px;max-width:600px;width:90%;max-height:80vh;overflow-y:auto;box-shadow:0 20px 60px rgba(0,0,0,0.3);">
                        <div style="padding:20px 24px;border-bottom:1px solid #eee;display:flex;justify-content:space-between;align-items:center;">
                            <h3 style="margin:0;font-size:1.1rem;color:#333;">📧 邮件预览</h3>
                            <button data-admin-action="close-email-preview" style="background:none;border:none;font-size:1.5rem;cursor:pointer;color:#999;">&times;</button>
                        </div>
                        <div style="padding:24px;">
                            <div style="background:linear-gradient(135deg,#FF9ABF 0%,#C084FC 50%,#93C5FD 100%);padding:24px;text-align:center;border-radius:16px 16px 0 0;">
                                <div style="font-size:36px;margin-bottom:8px;">💌</div>
                                <h2 style="color:#fff;margin:0;font-size:1.3rem;">${escapeHtml(subject)}</h2>
                                <div style="color:rgba(255,255,255,0.8);font-size:0.85rem;margin-top:8px;">来自 校园墙 的一封信</div>
                            </div>
                            <div style="padding:20px;background:#FFFCFA;">
                                <p style="font-size:14px;color:#4A3F5C;line-height:1.8;margin:0 0 12px;">亲爱的同学：</p>
                                <div style="font-size:14px;color:#4A3F5C;line-height:1.8;white-space:pre-wrap;">${escapeHtml(content)}</div>
                                <p style="font-size:14px;color:#B8A9D4;margin:16px 0 0;"> 来自 校园墙 的温馨提醒</p>
                            </div>
                            <div style="padding:16px;text-align:center;background:#F8F5FF;border-top:1px solid rgba(255,107,157,0.06);">
                                <div style="color:#B8A9D4;font-size:12px;">🪄 校园墙 — 校园信息交流平台</div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
            document.body.insertAdjacentHTML('beforeend', previewHtml);
        };

        window.sendBatchEmail = async function() {
            const subject = document.getElementById('emailSubject').value.trim();
            const content = document.getElementById('emailContent').value.trim();
            const link = document.getElementById('emailLink').value.trim();

            if (!subject) {
                showToast('请填写邮件标题', 'warning');
                return;
            }
            if (!content) {
                showToast('请填写邮件内容', 'warning');
                return;
            }

            var typeLabels = {
                'all': '全部', 'active': '活跃', 'role_user': '普通用户',
                'role_reviewer': '审核员', 'role_radio_admin': '广播管理员',
                'role_admin': '管理员', 'role_super_admin': '超级管理员'
            };
            if (!confirm(`确定要向 ${typeLabels[emailRecipientType] || ''}用户发送邮件吗？`)) {
                return;
            }

            const progressSection = document.getElementById('emailProgressSection');
            const progressFill = document.getElementById('emailProgressFill');
            const progressStatus = document.getElementById('emailProgressStatus');
            const progressDetail = document.getElementById('emailProgressDetail');
            const progressLog = document.getElementById('emailProgressLog');

            progressSection.style.display = 'block';
            progressFill.style.width = '0%';
            progressStatus.textContent = '准备发送...';
            progressDetail.textContent = '已发送 0 / --';
            progressLog.innerHTML = '';

            const sendBtn = document.querySelector('.email-btn-send');
            sendBtn.disabled = true;
            sendBtn.textContent = '⏳ 发送中...';

            try {
                const res = await authFetch('/api/admin/email/send-batch', {
                    method: 'POST',
                    body: JSON.stringify({
                        subject,
                        content,
                        link: link || null,
                        recipientType: emailRecipientType
                    })
                });

                if (!res) return;
                const json = await res.json();

                if (json.code === 200) {
                    const data = json.data;
                    progressFill.style.width = '100%';
                    progressStatus.textContent = data.status === 'success' ? '✅ 发送完成' : (data.status === 'partial' ? '⚠️ 部分失败' : '❌ 发送失败');
                    progressDetail.textContent = `已发送 ${data.success} / ${data.total}，失败 ${data.fail}`;

                    if (data.status === 'success') {
                        progressLog.innerHTML = '<div class="email-log-success">✅ 全部发送成功！</div>';
                    } else if (data.status === 'partial') {
                        progressLog.innerHTML = `<div class="email-log-success">✅ 成功 ${data.success} 封</div><div class="email-log-fail">❌ 失败 ${data.fail} 封</div>`;
                    } else {
                        progressLog.innerHTML = '<div class="email-log-fail">❌ 发送失败，请检查邮件配置</div>';
                    }

                    showToast(json.message, data.status === 'success' ? 'success' : 'warning');

                    document.getElementById('emailSubject').value = '';
                    document.getElementById('emailContent').value = '';
                    document.getElementById('emailLink').value = '';

                    loadEmailHistory();
                } else {
                    showToast(json.message || '发送失败', 'error');
                    progressStatus.textContent = '❌ 发送失败';
                }
            } catch (err) {
                showToast('网络错误: ' + err.message, 'error');
                progressStatus.textContent = '❌ 网络错误';
            } finally {
                sendBtn.disabled = false;
                sendBtn.textContent = ' 发送邮件';
            }
        };

        async function loadEmailHistory() {
            try {
                const res = await authFetch('/api/admin/email/history?page=1&limit=10');
                if (!res) return;
                const json = await res.json();

                const historyList = document.getElementById('emailHistoryList');
                if (!historyList) return;

                if (json.code === 200 && json.data && json.data.history && json.data.history.length > 0) {
                    historyList.innerHTML = json.data.history.map(h => {
                        const statusMap = {
                            'success': { text: '全部成功', cls: 'email-status-success' },
                            'partial': { text: '部分失败', cls: 'email-status-partial' },
                            'fail': { text: '发送失败', cls: 'email-status-fail' },
                            'sending': { text: '发送中', cls: 'email-status-partial' }
                        };
                        const statusInfo = statusMap[h.status] || { text: h.status, cls: '' };

                        return `
                            <div class="email-history-item">
                                <div class="email-history-info">
                                    <div class="email-history-title">${escapeHtml(h.subject)}</div>
                                    <div class="email-history-meta">
                                        ${escapeHtml(h.admin_nickname || '管理员')} · ${formatTime(h.created_at)} ·
                                        成功 ${h.sent_count || 0} / 失败 ${h.fail_count || 0} / 总计 ${h.total_count}
                                    </div>
                                </div>
                                <span class="email-history-status ${statusInfo.cls}">${statusInfo.text}</span>
                            </div>
                        `;
                    }).join('');
                } else {
                    historyList.innerHTML = '<div class="admin-empty"><span class="empty-emoji">📭</span><span>暂无发送记录</span></div>';
                }
            } catch (err) {
                console.error('加载发送历史失败:', err);
            }
        }

        async function loadWechatTest() {
            var list = document.getElementById('wechatUserList');
            if (!list) return;
            try {
                var resp = await authFetch('/api/admin/wechat/users');
                if (!resp) {
                    list.innerHTML = '<p style="color:#888;font-size:14px;">请求失败</p>';
                    return;
                }
                var res;
                try { res = await resp.json(); } catch(jsonErr) {
                    list.innerHTML = '<p style="color:#e74c3c;font-size:14px;">JSON 解析失败: ' + escapeHtml(String(jsonErr.message)) + ' (HTTP ' + resp.status + ')</p>';
                    return;
                }
                if (res.code !== 200) {
                    list.innerHTML = '<p style="color:#e74c3c;font-size:14px;">加载失败: ' + escapeHtml(res.message || ('HTTP ' + resp.status)) + '</p>';
                    return;
                }
                if (!Array.isArray(res.data)) {
                    list.innerHTML = '<p style="color:#888;font-size:14px;">数据格式错误 (期望数组,实际 ' + typeof res.data + ')</p>';
                    return;
                }
                if (res.data.length === 0) {
                    list.innerHTML = '<div class="admin-empty"><span class="empty-emoji">📭</span><span>暂无用户绑定微信</span></div>';
                    return;
                }
                var html = '<div class="wechat-user-table-wrap"><table class="wechat-user-table"><thead><tr>' +
                    '<th>ID</th><th>昵称</th><th>角色</th><th>OpenID</th><th>绑定时间</th><th>操作</th>' +
                    '</tr></thead><tbody>';
                for (var i = 0; i < res.data.length; i++) {
                    var u = res.data[i];
                    var openidDisplay = u.openid || '-';
                    var boundAt = u.bound_at ? new Date(u.bound_at).toLocaleString('zh-CN') : '-';
                    html += '<tr>' +
                        '<td>' + u.id + '</td>' +
                        '<td><strong>' + escapeHtml(u.nickname || u.username) + '</strong></td>' +
                        '<td>' + escapeHtml(u.role || 'user') + '</td>' +
                        '<td><span class="openid-text">' + escapeHtml(openidDisplay) + '</span></td>' +
                        '<td style="font-size:12px;color:#888;">' + boundAt + '</td>' +
                        '<td>' +
                            (u.openid
                                ? '<button class="btn-test-msg" data-uid="' + u.id + '" data-openid="' + escapeHtml(u.openid) + '">✉️ 测试推送</button>'
                                : '<span style="color:#999;font-size:12px;">无法推送</span>'
                            ) +
                        '</td>' +
                        '</tr>';
                }
                html += '</tbody></table></div>';
                list.innerHTML = html;
                list.querySelectorAll('.btn-test-msg').forEach(function(btn) {
                    btn.addEventListener('click', function() {
                        testMessage(this);
                    });
                });
            } catch (e) {
                list.innerHTML = '<p style="color:#e74c3c;font-size:14px;">加载失败: ' + escapeHtml(e.message) + '</p>';
            }
        }

        async function testMessage(btn) {
            var openid = btn.dataset.openid;
            var uid = btn.dataset.uid;
            btn.disabled = true;
            btn.textContent = '⏳ 发送中...';

            var oldResult = document.getElementById('wechatTestResult');
            if (oldResult) oldResult.remove();

            var resultDiv = document.createElement('div');
            resultDiv.id = 'wechatTestResult';
            resultDiv.className = 'wechat-test-result';
            document.getElementById('wechatUserList').after(resultDiv);

            try {
                var resp = await authFetch('/api/admin/wechat/test-message', {
                    method: 'POST',
                    body: JSON.stringify({ openid: openid, user_id: uid })
                });
                if (!resp) {
                    resultDiv.className = 'wechat-test-result error';
                    resultDiv.innerHTML = '❌ 请求失败';
                    btn.disabled = false;
                    btn.textContent = '✉️ 测试推送';
                    return;
                }
                var res = await resp.json();
                if (res.code === 200) {
                    resultDiv.className = 'wechat-test-result success';
                    resultDiv.innerHTML = '✅ 测试消息发送成功！openid: ' + escapeHtml(openid);
                } else {
                    resultDiv.className = 'wechat-test-result error';
                    resultDiv.innerHTML = '❌ 发送失败: ' + escapeHtml(res.message || '未知错误');
                }
            } catch (e) {
                resultDiv.className = 'wechat-test-result error';
                resultDiv.innerHTML = '❌ 发送失败: ' + escapeHtml(e.message);
            }

            btn.disabled = false;
            btn.textContent = '✉️ 测试推送';
        }

        if (checkAuth()) {
            const defaultPanel = ROLE_DEFAULT_PANELS[currentUser.role] || 'overview';

            let lastPanel = null;
            try {
                lastPanel = localStorage.getItem('admin_last_panel');
            } catch (e) {}

            if (lastPanel) {
                const menuLink = document.querySelector(`.sidebar-link[data-panel="${lastPanel}"]`);
                if (menuLink && menuLink.dataset.superAdminOnly === 'true' && (!currentUser || currentUser.role !== 'super_admin')) {
                    lastPanel = null;
                } else if (menuLink && menuLink.dataset.permission && !hasPermission(menuLink.dataset.permission)) {
                    lastPanel = null;
                }
            }

            switchPanel(lastPanel || defaultPanel);
        }

        var adminCaptchaKey = '';
        function loadAdminCaptcha() {
            fetch('/api/auth/captcha').then(function(r) { return r.json(); }).then(function(data) {
                if (data.code === 200) {
                    adminCaptchaKey = data.data.key;
                    var img = document.getElementById('adminCaptchaImg');
                    if (img) img.src = 'data:image/png;base64,' + data.data.captcha;
                }
            }).catch(function() {});
        }

        document.getElementById('adminLoginBtn').addEventListener('click', function() {
            if (location.protocol === 'http:' && location.hostname === 'campus.example.com') {
              location.replace('https://campus.example.com' + location.pathname + location.search + location.hash);
              return;
            }
            const username = document.getElementById('adminUsername').value.trim();
            const password = document.getElementById('adminPassword').value;
            const remember = document.getElementById('adminRemember').checked;
            const errorDiv = document.getElementById('adminLoginError');
            errorDiv.classList.remove('show');

            if (!username || !password) {
                errorDiv.textContent = '💦 请输入用户名和密码呀~';
                errorDiv.classList.add('show');
                return;
            }

            this.disabled = true;
            this.classList.add('loading');

            var body = { username: username, password: password };
            var captchaGroup = document.getElementById('adminLoginCaptchaGroup');
            if (captchaGroup.classList.contains('show')) {
                body.captchaKey = adminCaptchaKey;
                body.captchaCode = document.getElementById('adminCaptchaCode').value.trim();
            }

            fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            }).then(function(r) { return r.json(); }).then(function(data) {
                var btn = document.getElementById('adminLoginBtn');
                btn.disabled = false;
                btn.classList.remove('loading');

                if (data.code === 200) {
                    const user = data.data && data.data.user;
                    if (!user || !STAFF_ROLES.includes(user.role)) {
                        errorDiv.textContent = '当前账号没有管理员权限，请使用管理员账号登录。';
                        errorDiv.classList.add('show');
                        return;
                    }

                    const storage = getStorage(remember);
                    storage.setItem('token', data.data.token);
                    storage.setItem('user', JSON.stringify(user));
                    showToast('登录成功！');
                    setTimeout(function() {
                        if (checkAuth()) {
                            const defaultPanel = ROLE_DEFAULT_PANELS[user.role] || 'overview';
                            let lastPanel = null;
                            try { lastPanel = localStorage.getItem('admin_last_panel'); } catch (e) {}
                            if (lastPanel) {
                                const menuLink = document.querySelector('.sidebar-link[data-panel="' + lastPanel + '"]');
                                if (menuLink && menuLink.dataset.superAdminOnly === 'true' && user.role !== 'super_admin') {
                                    lastPanel = null;
                                } else if (menuLink && menuLink.dataset.permission && !hasPermission(menuLink.dataset.permission)) {
                                    lastPanel = null;
                                }
                            }
                            switchPanel(lastPanel || defaultPanel);
                        }
                    }, 300);
                } else {
                    if (data.needCaptcha) {
                        document.getElementById('adminLoginCaptchaGroup').classList.add('show');
                        loadAdminCaptcha();
                    }
                    if (data.ban_reason) {
                        showBanNotice(data.ban_reason);
                    } else {
                        errorDiv.textContent = '😅 ' + (data.message || '登录失败');
                        errorDiv.classList.add('show');
                    }
                }
            }).catch(function() {
                var btn = document.getElementById('adminLoginBtn');
                btn.disabled = false;
                btn.classList.remove('loading');
                errorDiv.textContent = '😱 网络错误，稍后再试试~';
                errorDiv.classList.add('show');
            });
        });

        document.getElementById('adminPassword').addEventListener('keydown', function(e) {
            if (e.key === 'Enter') document.getElementById('adminLoginBtn').click();
        });
        document.getElementById('adminUsername').addEventListener('keydown', function(e) {
            if (e.key === 'Enter') document.getElementById('adminPassword').focus();
        });
        fetch('/api/auth/login-status').then(function(r) { return r.json(); }).then(function(d) {
            if (d.code === 200 && d.data.needCaptcha) {
                document.getElementById('adminLoginCaptchaGroup').classList.add('show');
                loadAdminCaptcha();
            }
        }).catch(function() {});

        window.showBanNotice = function(reason) {
            var existing = document.getElementById('ban-notice-overlay');
            if (existing) existing.remove();
            var overlay = document.createElement('div');
            overlay.id = 'ban-notice-overlay';
            overlay.className = 'admin-runtime-overlay admin-ban-overlay';
            overlay.innerHTML = '<div class="admin-ban-dialog" role="dialog" aria-modal="true" aria-labelledby="ban-notice-title">'
                + '<div class="admin-ban-dialog__icon" aria-hidden="true">🔒</div>'
                + '<h2 class="admin-ban-dialog__title" id="ban-notice-title">账号已被封禁</h2>'
                + '<div class="admin-ban-dialog__reason">'
                + '<div class="admin-ban-dialog__label">封禁原因</div>'
                + '<div class="admin-ban-dialog__value">' + reason.replace(/</g,'&lt;').replace(/>/g,'&gt;') + '</div>'
                + '</div>'
                + '<p class="admin-ban-dialog__hint">如有疑问，请联系管理员申诉</p>'
                + '<div class="admin-ban-dialog__contact">'
                + '<span>📧 admin@example.com</span>'
                + '<button data-admin-action="copy-admin-email">📋复制</button>'
                + '</div>'
                + '<button class="admin-ban-dialog__close" data-admin-action="close-ban-notice">我知道了</button>'
                + '</div>';
            document.body.appendChild(overlay);
        };


        document.addEventListener('click', function (event) {
            var target = event.target && event.target.closest ? event.target.closest('[data-admin-action]') : null;
            if (!target) return;
            var action = target.getAttribute('data-admin-action');
            var id = Number(target.getAttribute('data-id'));
            var status = target.getAttribute('data-status');
            var modalId = target.getAttribute('data-modal-id');
            switch (action) {
                case 'overview-open': switchPanel(target.getAttribute('data-panel')); break;
                case 'overview-retry': loadOverview(); break;
                case 'admin-action': window.adminAction(status || target.getAttribute('data-action-name'), id); break;
                case 'admin-action-close-modal':
                    window.adminAction(target.getAttribute('data-action-name'), id);
                    if (window.closeModal) window.closeModal(modalId);
                    break;
                case 'batch-post': batchPostAction(status); break;
                case 'view-post': window.viewPostDetail(id); break;
                case 'toggle-all-posts': if (target.tagName !== 'INPUT') toggleAllPosts(target.checked); break;
                case 'search-posts': searchPosts(); break;
                case 'clear-posts-search': searchPosts(true); break;
                case 'search-users': searchUsers(); break;
                case 'close-hot-edit-overlay': if (event.target === target) window.closeHotEditModal(); break;
                case 'close-hot-edit': window.closeHotEditModal(); break;
                case 'confirm-hot-edit': window.confirmHotEdit(); break;
                case 'search-songs': searchSongs(); break;
                case 'filter-songs': filterSongsBtn(target); break;
                case 'batch-song': batchSongAction(status); break;
                case 'add-song-reject-reason': addSongRejectReasonTemplate(); break;
                case 'open-add-daily-song': window.openAddDailySongModal(); break;
                case 'batch-ai-intros': window.batchAiGenerateIntros(); break;
                case 'load-daily-songs': window.loadDailySongs(1); break;
                case 'batch-clear-daily-songs': batchClearDailySongs(); break;
                case 'batch-toggle-daily-candidate': batchToggleDailySongCandidate(); break;
                case 'batch-delete-daily-songs': batchDeleteDailySongs(); break;
                case 'filter-daily-songs': filterDailySongs(target); break;
                case 'toggle-all-daily-songs': if (target.tagName !== 'INPUT') toggleAllDailySongs(target.checked); break;
                case 'switch-log-tab': window.switchLogTab(target.getAttribute('data-logtab')); break;
                case 'clean-old-logs': window.cleanOldLogs(); break;
                case 'clean-all-logs': window.cleanAllLogs(); break;
                case 'load-email-logs': window.loadEmailLogs(); break;
                case 'clear-old-email-logs': window.clearOldEmailLogs(); break;
                case 'clear-all-email-logs': window.clearAllEmailLogs(); break;
                case 'preview-email': window.previewEmail(); break;
                case 'send-batch-email': window.sendBatchEmail(); break;
                case 'create-novel': if (window.showCreateNovel) window.showCreateNovel(); break;
                case 'delete-current-novel': if (window.deleteCurrentNovel) window.deleteCurrentNovel(); break;
                case 'story-add-chapter': if (window.storyAddChapter) window.storyAddChapter(); break;
                case 'story-navigate': if (window.storyNavigate) window.storyNavigate(Number(target.getAttribute('data-step'))); break;
                case 'story-select': if (window.storySelect) window.storySelect(Number(target.getAttribute('data-index'))); break;
                case 'story-save': if (window.storySave) window.storySave(); break;
                case 'story-set-current': if (window.storySetCurrent) window.storySetCurrent(Number(target.getAttribute('data-index'))); break;
                case 'story-publish': if (window.storyPublishToWechat) window.storyPublishToWechat(Number(target.getAttribute('data-index'))); break;
                case 'story-delete': if (window.storyDelete) window.storyDelete(Number(target.getAttribute('data-index'))); break;
                case 'close-wechat-push-overlay': if (event.target === target) target.remove(); break;
                case 'close-wechat-push': var wechatPushModal = document.getElementById('wechat-push-modal'); if (wechatPushModal) wechatPushModal.remove(); break;
                case 'toggle-prompt-config': if (window.togglePromptConfig) window.togglePromptConfig(); break;
                case 'save-prompt-config': if (window.savePromptConfig) window.savePromptConfig(); break;
                case 'story-generate-ai': if (window.storyGenerateByAI) window.storyGenerateByAI(); break;
                case 'empty-trash': emptyTrash(); break;
                case 'clear-old-postviews': window.clearOldPostViews(); break;
                case 'clear-all-postviews': window.clearAllPostViews(); break;
                case 'load-postviews': postviewsPage = 1; loadPostViews(); break;
                case 'refresh-deployment': window.loadDeploymentStatus(true); break;
                case 'refresh-release-notes': window.loadAdminReleaseNotes(true); break;
                case 'save-email-config': saveEmailConfig(); break;
                case 'test-email-send': testEmailSend(); break;
                case 'save-slot-form': if (window.saveSlotForm) window.saveSlotForm(); break;
                case 'close-viewer-profile-overlay': if (event.target === target) window.closeViewerProfile(); break;
                case 'close-viewer-profile': window.closeViewerProfile(); break;
                case 'close-ban-modal': window.closeBanModal(); break;
                case 'confirm-ban': window.confirmBan(); break;
                case 'create-new-title': window.createNewTitle(); break;
                case 'close-add-daily-song': window.closeAddDailySongModal(); break;
                case 'save-daily-song': window.saveDailySong(); break;
                case 'close-song-intro-editor': window.closeSongIntroEditor(); break;
                case 'search-song-info': window.searchSongInfoInEditor(); break;
                case 'ai-generate-intro': window.aiGenerateIntroInEditor(); break;
                case 'search-lyrics': window.searchLyricsInEditor(); break;
                case 'save-song-intro-editor': window.saveSongIntroFromEditor(); break;
                case 'close-modal-overlay': if (event.target === target && window.closeModal) window.closeModal(modalId); break;
                case 'close-modal': if (window.closeModal) window.closeModal(modalId); break;
                case 'open-image': window.open(target.getAttribute('data-url'), '_blank', 'noopener,noreferrer'); break;
                case 'open-song-approval': window.adminAction('approveSong', id); break;
                case 'ban-user': window.banUser(id, target.getAttribute('data-name') || ''); break;
                case 'login-as-user': window.loginAsUser(id, target.getAttribute('data-name') || ''); break;
                case 'reset-user-password': window.resetUserPassword(id, target.getAttribute('data-name') || ''); break;
                case 'delete-user': window.deleteUser(id, target.getAttribute('data-name') || ''); break;
                case 'user-title': window.showUserTitleModal(id, target.getAttribute('data-name') || ''); break;
                case 'toggle-song-checkbox': toggleSongCheckbox(id, event); break;
                case 'stop-propagation': event.stopPropagation(); break;
                case 'open-song-intro-editor': window.openSongIntroEditor(id); break;
                case 'delete-daily-song': window.deleteDailySong(id); break;
                case 'restore-song-trash': window.restoreSongFromTrash(id); break;
                case 'perm-delete-song': window.permDeleteSong(id); break;
                case 'view-song': window.viewSongDetail(id); break;
                case 'toggle-pin': window.togglePin(id, Number(target.getAttribute('data-pinned')) || 0); break;
                case 'edit-song-hot': window.editSongHot(id, Number(target.getAttribute('data-score')) || 0); break;
                case 'restore-song': window.restoreSong(id); break;
                case 'edit-slot': window.editSlot(id, target.getAttribute('data-name') || '', target.getAttribute('data-start') || '', target.getAttribute('data-end') || '', Number(target.getAttribute('data-active')) || 0, target.getAttribute('data-weekdays') || '', target.getAttribute('data-effective-start') || '', Number(target.getAttribute('data-max-songs')) || 10); break;
                case 'select-ban-reason': window.selectBanReason(target); break;
                case 'remove-user-title': window.removeUserTitle(Number(target.getAttribute('data-user-id')), Number(target.getAttribute('data-title-id'))); break;
                case 'add-user-title': window.addUserTitle(Number(target.getAttribute('data-user-id')), Number(target.getAttribute('data-title-id'))); break;
                case 'view-trash-post': window.viewTrashPost(id); break;
                case 'restore-post': window.restorePost(id); break;
                case 'permanent-delete-post': window.permanentDelete(id); break;
                case 'restore-post-close-modal': window.restorePost(id); if (window.closeModal) window.closeModal(modalId); break;
                case 'permanent-delete-post-close-modal': window.permanentDelete(id); if (window.closeModal) window.closeModal(modalId); break;
                case 'delete-log': window.deleteLog(id); break;
                case 'edit-notice': window.editNotice(id, target.getAttribute('data-title') || '', target); break;
                case 'viewer-profile': window.showViewerProfile(id); break;
                case 'open-post': window.open('/post/' + id, '_blank', 'noopener,noreferrer'); break;
                case 'view-feedback': window.viewFeedback(id); break;
                case 'remove-manual-contribution': removeManualContribution(id, target); break;
                case 'close-feedback-overlay': if (event.target === target) window.closeFeedbackModal(); break;
                case 'close-feedback': window.closeFeedbackModal(); break;
                case 'delete-email-log': window.deleteEmailLog(id); break;
                case 'close-email-preview': var emailPreview = document.getElementById('email-preview-modal'); if (emailPreview) emailPreview.remove(); break;
                case 'perm-delete-message': window.permDeleteMsg(id, target); break;
                case 'copy-admin-email':
                    navigator.clipboard.writeText('admin@example.com').then(function () { target.textContent = '✓已复制'; setTimeout(function () { target.textContent = '📋复制'; }, 2000); });
                    break;
                case 'close-ban-notice': var banNotice = document.getElementById('ban-notice-overlay'); if (banNotice) banNotice.remove(); break;
                default: return;
            }
            if (target.tagName === 'BUTTON' || target.tagName === 'A') event.preventDefault();
        });

        document.addEventListener('keydown', function (event) {
            if (event.key !== 'Enter') return;
            var target = event.target && event.target.closest ? event.target.closest('[data-admin-action]') : null;
            if (!target) return;
            switch (target.getAttribute('data-admin-action')) {
                case 'search-posts': searchPosts(); event.preventDefault(); break;
                case 'search-users': searchUsers(); event.preventDefault(); break;
                case 'search-songs': searchSongs(); event.preventDefault(); break;
                case 'load-daily-songs': window.loadDailySongs(1); event.preventDefault(); break;
                default: break;
            }
        });

        document.addEventListener('change', function (event) {
            var target = event.target && event.target.closest ? event.target.closest('[data-admin-action]') : null;
            if (!target) return;
            switch (target.getAttribute('data-admin-action')) {
                case 'toggle-all-posts': toggleAllPosts(target.checked); break;
                case 'users-role-filter': changeUsersRoleFilter(target.value); break;
                case 'change-role': window.adminAction('changeRole', Number(target.getAttribute('data-id')), target.value); break;
                case 'users-page-size': changeUsersPageSize(target.value); break;
                case 'songs-page-size': changeSongsPageSize(target.value); break;
                case 'songs-sort':
                    songsSort = target.value || 'default';
                    songsPage = 1;
                    loadSongs();
                    break;
                case 'daily-songs-page-size': changeDailySongsPageSize(target.value); break;
                case 'toggle-all-daily-songs': toggleAllDailySongs(target.checked); break;
                case 'load-feedbacks': loadFeedbacks(); break;
                case 'feedback-publication': {
                    const publish = document.getElementById('feedback-publish-contribution');
                    if (!publish) break;
                    publish.disabled = document.getElementById('feedback-reply-status').value !== 'accepted';
                    const showTitle = publish.checked && !publish.disabled;
                    const title = document.getElementById('feedback-contribution-title');
                    document.getElementById('feedback-contribution-fields').hidden = !showTitle;
                    title.disabled = !showTitle;
                    title.required = showTitle;
                    break;
                }
                case 'switch-novel': if (window.switchNovel) window.switchNovel(target.value); break;
                case 'postviews-limit': postviewsPage = 1; loadPostViews(); break;
                case 'toggle-date-value': target.parentElement.classList.toggle('has-value', !!target.value); break;
                case 'update-post-batch': updatePostBatchBtn(); break;
                case 'update-daily-song-batch': updateDailySongBatchBtn(); break;
                case 'update-song-batch': updateSongBatchBtn(); break;
                default: break;
            }
        });

        document.addEventListener('input', function (event) {
            var target = event.target && event.target.closest ? event.target.closest('[data-admin-action="auto-save-settings"]') : null;
            if (target) autoSaveSettings();
            var storyContent = event.target && event.target.closest ? event.target.closest('[data-admin-action="story-auto-save"]') : null;
            if (storyContent && window.storyAutoSave) window.storyAutoSave();
        });

        document.addEventListener('submit', function (event) {
            if (event.target.id === 'manual-contribution-form') {
                event.preventDefault();
                submitManualContribution(event.target);
                return;
            }
            if (event.target.id === 'feedback-reply-form') {
                event.preventDefault();
                window.submitFeedbackReply(Number(event.target.dataset.id));
                return;
            }
            var form = event.target && event.target.closest ? event.target.closest('form[data-admin-no-submit]') : null;
            if (form) event.preventDefault();
        });

    }

    })();

document.addEventListener('click', function (event) {
    var target = event.target && event.target.closest ? event.target.closest('[data-action="reload-admin-captcha"]') : null;
    if (!target) return;
    if (typeof window.loadAdminCaptcha === 'function') window.loadAdminCaptcha();
    event.preventDefault();
});
