        var API_BASE = '/api/mp';
        var selectedPosts = [];
        var allPosts = [];
        var initialPostIdsFromUrl = null;
        try {
            var postIdsParam = new URLSearchParams(window.location.search).get('postIds');
            if (postIdsParam) {
                initialPostIdsFromUrl = Array.from(new Set(postIdsParam.split(',').map(function(value) {
                    var id = Number(value.trim());
                    return Number.isSafeInteger(id) && id > 0 ? String(id) : '';
                }).filter(Boolean)));
                if (initialPostIdsFromUrl.length === 0) initialPostIdsFromUrl = null;
            }
        } catch (error) {}
        var generatedArticles = null;
        var previewGenerationState = { generated: false };
        var hotPostsRequestVersion = 0;
        var previewGenerationVersion = 0;
        var PREVIEW_THEME_STORAGE_KEY = 'campus_wall_mp_preview_theme_v3';
        var LEGACY_PREVIEW_THEME_STORAGE_KEY = 'campus_wall_mp_preview_theme_v2';
        var previewThemes = window.MPDraftPreviewThemes;
        var edition = window.MpDraftThemeVisuals;
        var previewColumn = 'daily';
        var previewThemeOverrides = loadPreviewThemeOverrides();
        var previewThemeAutoResolutions = {};
        var previewThemeSelection = previewThemeContext('daily');
        var generatedEditionMeta = null;

        function loadPreviewThemeOverrides() {
            try {
                var saved = JSON.parse(window.localStorage.getItem(PREVIEW_THEME_STORAGE_KEY) || '{}');
                var overrides = saved.overrides || {};
                var legacy = window.localStorage.getItem(LEGACY_PREVIEW_THEME_STORAGE_KEY);
                if (previewThemes.isThemeId(legacy)) {
                    overrides[previewThemes.getPeriodKey('daily')] = legacy;
                    window.localStorage.setItem(PREVIEW_THEME_STORAGE_KEY, JSON.stringify({ overrides: overrides }));
                    window.localStorage.removeItem(LEGACY_PREVIEW_THEME_STORAGE_KEY);
                }
                return overrides;
            } catch (error) { return {}; }
        }

        function persistPreviewTheme() {
            try {
                window.localStorage.setItem(PREVIEW_THEME_STORAGE_KEY, JSON.stringify({ overrides: previewThemeOverrides }));
            } catch (error) {}
        }

        function previewThemeContext(column, date) {
            var key = previewThemes.getPeriodKey(column, date);
            var selection = previewThemes.selectForPeriod(column, key, previewThemeOverrides[key]);
            if (selection.mode === 'auto' && previewThemeAutoResolutions[key]) selection.id = previewThemeAutoResolutions[key];
            return selection;
        }

        function getActivePreviewTheme() {
            return previewThemes.find(function(theme) { return theme.id === previewThemeSelection.id; });
        }

        function syncPreviewThemeSelector() {
            var activeTheme = getActivePreviewTheme();
            var activeIndex = previewThemes.indexOf(activeTheme);
            var name = document.getElementById('previewThemeName');
            var swatch = document.getElementById('previewThemeSwatch');
            var menu = document.getElementById('previewThemeMenu');
            if (name) name.textContent = activeTheme.name;
            if (swatch) swatch.style.cssText = edition.swatch(activeTheme);
            var modeLabel = document.querySelector('#previewThemePicker .preview-template-label small');
            var restoreButton = document.getElementById('btnRestorePreviewThemeAuto');
            if (modeLabel) modeLabel.textContent = previewThemeSelection.mode === 'auto' ? '自动 · 本期稳定' : '手选 · 可恢复自动';
            if (restoreButton) restoreButton.disabled = previewThemeSelection.mode === 'auto';
            if (!menu) return;
            menu.innerHTML = previewThemes.map(function(theme, index) {
                var activeClass = index === activeIndex ? ' is-active' : '';
                return '<button class="preview-theme-option' + activeClass + '" type="button" data-action="set-preview-theme" data-theme-id="' + escapeHtml(theme.id) + '">' +
                    edition.sample(theme) +
                    '<span>' + escapeHtml(theme.name) + '</span></button>';
            }).join('');
        }

        function setPreviewTheme(themeKey) {
            var key = String(themeKey || '');
            var nextIndex = previewThemes.findIndex(function(theme) { return theme.id === key; });
            if (nextIndex < 0 && /^\d+$/.test(key)) nextIndex = Number(key);
            if (!Number.isInteger(nextIndex) || nextIndex < 0 || nextIndex >= previewThemes.length) return;
            var periodKey = previewThemeSelection.periodKey;
            previewThemeOverrides[periodKey] = previewThemes[nextIndex].id;
            previewThemeSelection = { id: previewThemes[nextIndex].id, mode: 'manual', periodKey: periodKey };
            persistPreviewTheme();
            syncPreviewThemeSelector();
            closePreviewThemeMenu();
            rerenderPreviewOnly();
        }
        window.setPreviewTheme = setPreviewTheme;

        function cyclePreviewTheme() {
            var index = previewThemes.indexOf(getActivePreviewTheme());
            setPreviewTheme(previewThemes[(index + 1) % previewThemes.length].id);
        }
        window.cyclePreviewTheme = cyclePreviewTheme;

        function restorePreviewThemeAuto() {
            var key = previewThemeSelection.periodKey;
            delete previewThemeOverrides[key];
            persistPreviewTheme();
            previewThemeSelection = previewThemes.selectForPeriod(previewColumn, key);
            if (previewThemeAutoResolutions[key]) previewThemeSelection.id = previewThemeAutoResolutions[key];
            syncPreviewThemeSelector();
            rerenderPreviewOnly();
        }
        window.restorePreviewThemeAuto = restorePreviewThemeAuto;

        function applyServerPreviewTheme(theme, column, periodValue) {
            previewColumn = column;
            previewThemeSelection = theme || previewThemeContext(column, periodValue);
            var autoId = previewThemeSelection.autoId || (previewThemeSelection.mode === 'auto' && previewThemeSelection.id);
            if (autoId) previewThemeAutoResolutions[previewThemeSelection.periodKey] = autoId;
            syncPreviewThemeSelector();
        }

        function togglePreviewThemeMenu() {
            var menu = document.getElementById('previewThemeMenu');
            var trigger = document.querySelector('#previewThemePicker .preview-template-trigger');
            if (!menu) return;
            var willOpen = menu.hidden;
            menu.hidden = !willOpen;
            if (trigger) trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        }
        window.togglePreviewThemeMenu = togglePreviewThemeMenu;

        function closePreviewThemeMenu() {
            var menu = document.getElementById('previewThemeMenu');
            var trigger = document.querySelector('#previewThemePicker .preview-template-trigger');
            if (menu) menu.hidden = true;
            if (trigger) trigger.setAttribute('aria-expanded', 'false');
        }

        document.addEventListener('click', function(event) {
            var picker = document.getElementById('previewThemePicker');
            if (picker && !picker.contains(event.target)) closePreviewThemeMenu();
        });
        document.addEventListener('keydown', function(event) {
            if (event.key === 'Escape') closePreviewThemeMenu();
        });

        syncPreviewThemeSelector();

        function setPreviewBusy(isBusy, message) {
            var previewArea = document.getElementById('previewArea');
            var refreshButton = document.getElementById('btnRefreshPreview');
            if (previewArea) previewArea.setAttribute('aria-busy', isBusy ? 'true' : 'false');
            if (refreshButton) {
                refreshButton.disabled = !!isBusy;
                refreshButton.textContent = isBusy ? '刷新中…' : '刷新预览';
            }
            if (isBusy && message) setStatus(message, 'loading');
        }

        function updatePreviewArticleMeta(article, kind) {
            generatedEditionMeta = { column: previewColumn, periodKey: previewThemeSelection.periodKey, themeId: previewThemeSelection.id };
            var panel = document.getElementById('previewArticleMeta');
            var label = document.getElementById('previewArticleMetaLabel');
            var title = document.getElementById('previewArticleTitle');
            var digest = document.getElementById('previewArticleDigest');
            if (!panel || !title || !digest) return;
            panel.hidden = false;
            if (label) label.textContent = kind === 'song'
                ? '推歌标题'
                : (kind === 'weekly-song' ? '本周点歌单标题' : '图文标题');
            title.textContent = article && article.title ? String(article.title) : '未设置标题';
            digest.textContent = article && article.digest ? '摘要：' + String(article.digest) : '摘要：未设置';
        }

        function renderDailySongInlinePreview(article, kind) {
            var panel = document.getElementById('dailySongInlinePreview');
            var area = document.getElementById('dailySongInlinePreviewArea');
            var title = document.getElementById('dailySongInlinePreviewTitle');
            var digest = document.getElementById('dailySongInlinePreviewDigest');
            var promptButton = document.getElementById('inlineCoverPromptBtn');
            var promptTitle = document.getElementById('dailyCoverPromptTitle');
            if (!panel || !area || !article) return;
            panel.hidden = false;
            panel.dataset.previewOnly = 'false';
            title.textContent = article.title || (kind === 'weekly-song' ? '审核通过歌单' : '推歌预览');
            digest.textContent = article.digest ? '摘要：' + article.digest : '已生成，正文将按下方内容同步到公众号。';
            area.innerHTML = article.content || '<div style="padding:32px;text-align:center;color:#999;">暂无预览内容</div>';
            if (promptButton) {
                var isWeekly = kind === 'weekly-song';
                promptButton.textContent = isWeekly ? '🖼 根据歌单正文生成封面提示词' : '🖼 根据推歌正文生成封面提示词';
                promptButton.setAttribute('onclick', "generateCoverPrompt('" + (isWeekly ? 'weekly' : 'daily') + "')");
            }
            if (promptTitle) {
                promptTitle.textContent = kind === 'weekly-song' ? '🖼 审核歌单封面提示词' : '🖼 推歌正文封面提示词';
            }
        }

        async function generateCoverPrompt(type) {
            var requestedType = type === 'posts' ? 'posts' : (type === 'weekly' ? 'weekly' : 'daily');
            var article = generatedArticles && generatedArticles[0] ? generatedArticles[0] : null;
            var actualType = requestedType;
            var dateLabel = '';
            var generatedForRequestedType = false;
            if (requestedType === 'posts' && lastPreviewData) {
                dateLabel = (lastPreviewData && lastPreviewData.dateInfo && lastPreviewData.dateInfo.date) || '';
                generatedForRequestedType = true;
            } else if (requestedType === 'weekly' && lastWeeklyScheduleData) {
                var weeklyData = lastWeeklyScheduleData || {};
                dateLabel = weeklyData.week_label || weeklyData.period_label || '';
                generatedForRequestedType = true;
            } else if (requestedType === 'daily' && lastSongOnlyState) {
                var dailyState = lastSongOnlyState || {};
                dateLabel = dailyState.dateLabel || '';
                generatedForRequestedType = true;
            }

            if (!generatedForRequestedType || !article || !String(article.content || '').trim()) {
                var labels = { posts: '图文预览', daily: '推歌预览', weekly: '审核通过歌单' };
                showToast('请先生成' + labels[requestedType] + '；封面提示词只会依据本次已生成的正文制作', 'info');
                return;
            }

            var panelId = actualType === 'posts' ? 'articleCoverPromptPanel' : 'dailyCoverPromptPanel';
            var textareaId = actualType === 'posts' ? 'articleCoverPromptText' : 'dailyCoverPromptText';
            var panel = document.getElementById(panelId);
            var textarea = document.getElementById(textareaId);
            if (!panel || !textarea) return;
            panel.hidden = false;
            textarea.value = '正在生成提示词…';
            try {
                var response = await apiFetch('/api/mp/cover-prompt', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        type: actualType,
                        theme: (getActivePreviewTheme() && getActivePreviewTheme().name) || '',
                        date_label: dateLabel,
                        title: article && article.title ? article.title : '',
                        article_content: article.content
                    })
                });
                if (response.code !== 200 || !response.data || !response.data.prompt) {
                    throw new Error(response.message || '提示词生成失败');
                }
                textarea.value = response.data.prompt;
                showToast('封面提示词已生成，可复制给图片 AI 使用', 'success');
                panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (error) {
                textarea.value = '';
                showToast(error.message || '封面提示词生成失败', 'error');
            }
        }
        window.generateCoverPrompt = generateCoverPrompt;

        async function copyCoverPrompt(textareaId) {
            var textarea = document.getElementById(textareaId);
            if (!textarea || !textarea.value.trim()) {
                showToast('请先生成封面提示词', 'warning');
                return;
            }
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(textarea.value);
                } else {
                    textarea.focus();
                    textarea.select();
                    document.execCommand('copy');
                    textarea.setSelectionRange(0, 0);
                }
                showToast('封面提示词已复制', 'success');
            } catch (error) {
                textarea.focus();
                textarea.select();
                showToast('复制失败，请手动复制', 'warning');
            }
        }
        window.copyCoverPrompt = copyCoverPrompt;

        function buildSyncedPreviewArticle(sourceArticle, content, postData, dateInfo) {
            var article = Object.assign({}, sourceArticle || {});
            var firstPost = postData && postData[0] ? postData[0] : {};
            var fallbackTitle = firstPost.title ? String(firstPost.title) : ('校园墙精选 · ' + ((dateInfo && dateInfo.date) || '今日'));
            if (typeof article.title !== 'string' || !article.title.trim()) article.title = fallbackTitle;
            if (typeof article.digest !== 'string') article.digest = '';
            if (typeof article.author !== 'string' || !article.author.trim()) article.author = '校园墙';
            if (!article.content_source_url) article.content_source_url = getArticleSourceUrl();
            if (article.show_cover_pic === undefined) article.show_cover_pic = 1;
            if (article.need_open_comment === undefined) article.need_open_comment = 1;
            if (article.only_fans_can_comment === undefined) article.only_fans_can_comment = 0;
            article.content = String(content || '');
            var visibleTextTotal = countVisibleText(article.content) + countText(article.title) + countText(article.author);
            article.content = article.content.replace(/__MP_VISIBLE_TEXT_COUNT__/g, visibleTextTotal.toLocaleString());
            return article;
        }

        function markPostSelectionGenerated(postCount, hasSongs) {
            if (!generatedArticles || !generatedArticles[0] || !generatedArticles[0].content) return;
            previewGenerationState.generated = true;
            var workspace = document.getElementById('postSelectionWorkspace');
            var complete = document.getElementById('postSelectionComplete');
            var description = document.getElementById('postSelectionCompleteDesc');
            if (workspace) workspace.hidden = true;
            if (complete) complete.hidden = false;
            if (description) {
                var parts = [];
                if (postCount > 0) parts.push(postCount + ' 篇帖子');
                if (hasSongs) parts.push('每日推歌');
                description.textContent = '已生成' + (parts.length ? '：' + parts.join(' + ') : '图文内容') + '。需要调整选帖或栏目时可重新展开，完成后请再次生成。';
            }
        }

        function reopenPostSelection() {
            var workspace = document.getElementById('postSelectionWorkspace');
            var complete = document.getElementById('postSelectionComplete');
            if (workspace) workspace.hidden = false;
            if (complete) complete.hidden = true;
            previewGenerationState.generated = false;
            var generateButton = document.getElementById('btnGenerate');
            if (generateButton) generateButton.focus();
            setStatus('已重新展开选帖区，可调整后再次生成');
        }

        function isUsableGeneratedArticle(article) {
            return !!(article && typeof article === 'object' &&
                typeof article.title === 'string' && article.title.trim() &&
                typeof article.content === 'string' && article.content.trim());
        }

        function rememberGeneratedArticle(article) {
            if (!isUsableGeneratedArticle(article)) return null;
            var savedArticle = Object.assign({}, article, {
                title: article.title.trim(),
                content: article.content.trim()
            });
            generatedArticles = [savedArticle];

            var previewArea = document.getElementById('previewArea');
            if (previewArea) {
                previewArea.dataset.generated = 'true';
                previewArea.dataset.generatedTitle = savedArticle.title;
                previewArea.dataset.generatedAuthor = savedArticle.author || '校园墙';
                previewArea.dataset.generatedDigest = savedArticle.digest || '';
            }
            return savedArticle;
        }

        function getArticleForSync() {
            if (Array.isArray(generatedArticles) && isUsableGeneratedArticle(generatedArticles[0])) {
                return generatedArticles[0];
            }

            var previewArea = document.getElementById('previewArea');
            if (!previewArea || previewArea.querySelector('.placeholder')) return null;
            var content = String(previewArea.innerHTML || '').trim();
            if (!content) return null;

            var now = new Date();
            var fallbackTitle = '今日校墙精选 · ' + (now.getMonth() + 1) + '月' + now.getDate() + '日';
            return rememberGeneratedArticle({
                title: previewArea.dataset.generatedTitle || fallbackTitle,
                author: previewArea.dataset.generatedAuthor || '校园墙',
                digest: previewArea.dataset.generatedDigest || '校园墙图文推送',
                content: content,
                content_source_url: getArticleSourceUrl(),
                show_cover_pic: 1,
                need_open_comment: 1,
                only_fans_can_comment: 0
            });
        }

        function switchTab(name) {
            if (name === 'daily' && !canManageDailySongs) {
                showToast('仅超级管理员可使用推歌功能', 'warning');
                return;
            }
            var tabButton = document.querySelector('.tab-btn[data-tab="' + name + '"]');
            var tabPanel = document.getElementById('tab-' + name);
            if (!tabButton || !tabPanel) return;
            document.querySelectorAll('.tab-btn').forEach(function(button) {
                var active = button === tabButton;
                button.classList.toggle('active', active);
                if (active) button.setAttribute('aria-current', 'page');
                else button.removeAttribute('aria-current');
            });
            document.querySelectorAll('.tab-content').forEach(function(panel) {
                panel.classList.toggle('active', panel === tabPanel);
            });
            updateSelectedCount();
            tabPanel.querySelector('h2, .card-title')?.scrollIntoView({ block: 'nearest' });
        }
        window.switchTab = switchTab;

        function openDailySongTab() {
            if (!canManageDailySongs) {
                showToast('仅超级管理员可使用推歌功能', 'warning');
                return;
            }
            switchTab('daily');
            if (document.getElementById('dailySongSelector').dataset.loaded !== 'true') {
                loadDailySongSelector();
            }
        }
        window.openDailySongTab = openDailySongTab;

        function applyDailySongPermissions() {
            document.querySelectorAll('[data-super-admin-only="true"]').forEach(function(el) {
                el.style.display = canManageDailySongs ? '' : 'none';
            });
        }

        function getToken() {
            return localStorage.getItem('token') || sessionStorage.getItem('token') || localStorage.getItem('admin_token') || sessionStorage.getItem('admin_token') || '';
        }

        async function apiFetch(url, options) {
            var opts = options || {};
            opts.headers = opts.headers || {};
            opts.headers['Authorization'] = 'Bearer ' + getToken();
            opts.headers['Content-Type'] = opts.headers['Content-Type'] || 'application/json';
            try {
                var resp = await fetch(url, opts);
                var ct = (resp.headers.get('content-type') || '').toLowerCase();
                var text = await resp.text();
                if (ct.indexOf('application/json') < 0) {
                    var hint = '';
                    if (text.indexOf('网站防火墙') >= 0 || text.indexOf('WAF') >= 0 || text.indexOf('firewall') >= 0 || text.indexOf('blocked') >= 0) {
                        hint = '【被宝塔/网站防火墙拦截了】需在宝塔面板放行 /api/mp/ 路径(URL白名单)或关闭 CC 防护';
                    } else if (text.indexOf('<html') >= 0 || text.indexOf('<!DOCTYPE') >= 0) {
                        hint = '【服务器返回了 HTML 页面】通常是 WAF/反向代理拦截,或 token 过期被跳转到登录';
                    }
                    return { code: resp.status || 500, message: '服务器返回非JSON (status=' + resp.status + '): ' + text.substring(0, 80) + (hint ? '\n' + hint : '') };
                }
                try {
                    return JSON.parse(text);
                } catch (e) {
                    return { code: 500, message: 'JSON parse failed: ' + e.message };
                }
            } catch (e) {
                return { code: 500, message: '网络请求失败: ' + e.message };
            }
        }

        function toggleSelectAll(el) {
            var checkboxes = document.querySelectorAll('#postList input[type="checkbox"]');
            checkboxes.forEach(function(cb) {
                cb.checked = el.checked;
                toggleRowHighlight(cb);
            });
            updateSelectedCount();
        }

        function selectTopN(n) {
            var checkboxes = document.querySelectorAll('#postList input[type="checkbox"]');
            checkboxes.forEach(function(cb, i) {
                var checked = i < n;
                cb.checked = checked;
                toggleRowHighlight(cb);
            });
            document.getElementById('selectAllCheck').checked = checkboxes.length > 0 && checkboxes.length <= n;
            updateSelectedCount();
        }

        function updateSelectedCount() {
            var checkboxes = document.querySelectorAll('#postList input[type="checkbox"]');
            var count = 0;
            checkboxes.forEach(function(cb) { if (cb.checked) count++; });
            var countEl = document.getElementById('selectedCount');
            var barCountEl = document.getElementById('selectionBarCount');
            var actionBar = document.getElementById('selectionActionBar');
            var generateBtn = document.getElementById('btnGenerate');
            var topFiveBtn = document.getElementById('selectTop5');
            var topTenBtn = document.getElementById('selectTop10');
            if (countEl) countEl.textContent = count;
            if (barCountEl) barCountEl.textContent = count;
            actionBar.hidden = count === 0 || !document.getElementById('tab-posts').classList.contains('active');
            if (generateBtn) generateBtn.disabled = count === 0;
            if (topFiveBtn) topFiveBtn.disabled = checkboxes.length === 0;
            if (topTenBtn) topTenBtn.disabled = checkboxes.length === 0;
        }

        async function loadHotPosts() {
            var requestVersion = ++hotPostsRequestVersion;
            var hours = document.getElementById('hoursSelect').value;
            var statusEl = document.getElementById('postStatus');
            statusEl.innerHTML = '<span class="loading"></span> 加载中...';
            setStatus('正在获取热点帖子...', 'loading');

            var res = await apiFetch(API_BASE + '/hot-posts?hours=' + hours + '&limit=20');
            if (requestVersion !== hotPostsRequestVersion) return;
            if (res.code !== 200) {
                statusEl.textContent = '加载失败，请刷新重试';
                if (!allPosts.length) {
                    document.getElementById('postList').innerHTML =
                        '<tr class="post-empty-row"><td colspan="5" class="mp-empty">帖子加载失败，请点击「刷新帖子」重试</td></tr>';
                }
                setStatus('❌ 获取热点帖子失败: ' + (res.message || '未知错误'), 'error');
                return;
            }

            allPosts = res.data || [];
            var linkedPostIds = initialPostIdsFromUrl;
            initialPostIdsFromUrl = null;
            renderPostList(allPosts, linkedPostIds);
            statusEl.textContent = allPosts.length + ' 篇可选';
            if (linkedPostIds) {
                var availablePostIds = new Set(allPosts.map(function(post) { return String(post.id); }));
                var matchedPostCount = linkedPostIds.filter(function(id) { return availablePostIds.has(id); }).length;
                statusEl.textContent = matchedPostCount > 0
                    ? '已带入 ' + matchedPostCount + ' 篇帖子' + (matchedPostCount < linkedPostIds.length ? '；部分帖子不在当前列表' : '')
                    : '⚠️ 带入的帖子不在当前列表，请切换时间范围后刷新';
            }
            setStatus('');
        }

        function renderPostList(posts, preselectedPostIds) {
            var tbody = document.getElementById('postList');
            var preselectedSet = Array.isArray(preselectedPostIds)
                ? new Set(preselectedPostIds.map(function(id) { return String(id); }))
                : null;
            if (!posts || posts.length === 0) {
                tbody.innerHTML = '<tr class="post-empty-row"><td colspan="5" class="mp-empty">这个时间范围内暂无帖子</td></tr>';
                updateSelectedCount();
                return;
            }
            var html = '';
            posts.forEach(function(p, i) {
                var title = p.title || '无标题';
                var author = p.author || '匿名同学';
                var content = (p.content || '').substring(0, 80) + ((p.content || '').length > 80 ? '...' : '');
                var likes = p.likes_count || 0;
                var comments = p.comment_count || 0;
                var views = p.view_count || 0;
                var heat = likes * 2 + comments * 3 + views * 0.1;
                var hasImg = false; try { var imgs = JSON.parse(p.images); hasImg = imgs && imgs.length > 0; } catch(e) {}
                var hasVideo = !!getPreviewVideoUrl(p.video_url);
                var cover = (hasImg ? '<span class="post-media-tag">图</span>' : '') + (hasVideo ? '<span class="post-media-tag is-video">视频</span>' : '');
                var checked = preselectedSet
                    ? (preselectedSet.has(String(p.id)) ? 'checked' : '')
                    : (i < 5 ? 'checked' : '');
                html += '<tr class="post-row ' + (checked ? 'row-selected' : '') + '">' +
                    '<td class="checkbox-cell"><input type="checkbox" value="' + p.id + '" ' + checked + ' data-action="toggle-row"></td>' +
                    '<td data-label="#" class="post-rank"><span class="post-rank-num' + (i < 3 ? ' is-top' : '') + '">' + (i + 1) + '</span></td>' +
                    '<td><div class="post-title">' + cover + escapeHtml(title) + '</div><div class="post-preview">' + escapeHtml(content) + '</div></td>' +
                    '<td class="post-author">' + escapeHtml(author) + '</td>' +
                    '<td class="post-stats"><span class="post-heat" title="热度">' + heat.toFixed(0) + '</span>' +
                    '<span class="post-stat-line"><span title="点赞">赞 ' + likes + '</span><span title="评论">评 ' + comments + '</span><span title="浏览">阅 ' + views + '</span></span></td>' +
                    '</tr>';
            });
            tbody.innerHTML = html;
            document.getElementById('selectAllCheck').checked = false;
            updateSelectedCount();
        }

        function toggleRowHighlight(cb) {
            var tr = cb.closest('tr');
            if (cb.checked) {
                tr.classList.add('row-selected');
            } else {
                tr.classList.remove('row-selected');
            }
        }

        function getSelectedPostIds() {
            var ids = [];
            document.querySelectorAll('#postList input[type="checkbox"]:checked').forEach(function(cb) {
                ids.push(parseInt(cb.value));
            });
            return ids;
        }

        var selectedWeeklyStarIds = [];

        function toggleWeeklyStarUser(userId) {
            var idx = selectedWeeklyStarIds.indexOf(userId);
            var card = document.getElementById('wsCard_' + userId);
            var checkEl = document.getElementById('wsCheck_' + userId);
            if (idx >= 0) {
                selectedWeeklyStarIds.splice(idx, 1);
                if (card) card.classList.remove('is-selected');
                if (checkEl) checkEl.textContent = '点击选入';
            } else {
                selectedWeeklyStarIds.push(userId);
                if (card) card.classList.add('is-selected');
                if (checkEl) checkEl.textContent = '✓ 已选入';
            }
            updateWeeklyStarCount();
        }

        function updateWeeklyStarCount() {
            var countEl = document.getElementById('weeklyStarSelectedCount');
            if (selectedWeeklyStarIds.length > 0) {
                countEl.textContent = '已选 ' + selectedWeeklyStarIds.length + ' 人';
                countEl.style.display = 'inline';
            } else {
                countEl.style.display = 'none';
            }
        }

        async function loadWeeklyStar(period, clickedButton) {
            var statusEl = document.getElementById('weeklyStarStatus');
            var container = document.getElementById('weeklyStarList');
            var buttons = document.querySelectorAll('.weekly-period-btn');
            buttons.forEach(function(btn) { btn.disabled = true; btn.classList.remove('active'); });
            if (clickedButton) clickedButton.classList.add('active');
            statusEl.innerHTML = '<span class="loading"></span> 正在加载' + (period === 'month' ? '本月' : '本周') + '数据...';
            container.innerHTML = '<div class="mp-support-empty">正在统计，请稍候...</div>';
            try {
                var res = await apiFetch(API_BASE + '/weekly-star?period=' + encodeURIComponent(period));
                if (res.code !== 200) throw new Error(res.message || '加载失败');
                var users = Array.isArray(res.data) ? res.data : [];
                statusEl.textContent = (period === 'month' ? '本月' : '本周') + '共 ' + users.length + ' 位活跃同学';

                if (users.length === 0) {
                    container.innerHTML = '<div class="mp-support-empty">' + (period === 'month' ? '本月' : '本周') + '暂无发帖或评论的同学</div>';
                    return;
                }

                var medals = ['01', '02', '03', '04', '05'];
                var html = '<div class="weekly-star-grid">';
                users.forEach(function(u, i) {
                var nick = u.nickname || u.username || '同学';
                var score = u.contribution_score || 0;
                var isChecked = selectedWeeklyStarIds.indexOf(u.id) >= 0;
                html += '<div class="weekly-star-card' + (isChecked ? ' is-selected' : '') + '" id="wsCard_' + u.id + '" data-action="toggle-weekly-star" data-id="' + u.id + '">' +
                    '<div class="ws-rank">' + (medals[i] || String(i + 1).padStart(2, '0')) + '</div>' +
                    '<div class="ws-name">' + escapeHtml(nick) + '</div>' +
                    '<div class="ws-meta">' + u.post_count + ' 帖 · ' + u.comment_count + ' 评</div>' +
                    '<div class="ws-score">活跃度 ' + score + '</div>' +
                    '<div class="ws-check" id="wsCheck_' + u.id + '">' + (isChecked ? '✓ 已选入' : '点击选入') + '</div>' +
                    '</div>';
                });
                html += '</div>';
                container.innerHTML = html;
            } catch (error) {
                statusEl.textContent = '❌ ' + (error.message || '加载失败');
                container.innerHTML = '<div class="mp-support-empty is-error">加载失败，请稍后重试</div>';
            } finally {
                buttons.forEach(function(btn) { btn.disabled = false; });
            }
        }

        async function loadTodayHistory() {
            var statusEl = document.getElementById('todayHistoryStatus');
            statusEl.textContent = '加载中...';
            var res = await apiFetch(API_BASE + '/today-history-posts?limit=5');
            if (res.code !== 200) {
                statusEl.textContent = '❌ 加载失败';
                return;
            }
            var posts = res.data || [];
            var container = document.getElementById('todayHistoryList');
            statusEl.textContent = '找到 ' + posts.length + ' 条历史帖子';

            if (posts.length === 0) {
                container.innerHTML = '<div class="mp-support-empty">暂无历史同日帖子</div>';
                return;
            }

            var html = '<div class="mp-history-list">';
            posts.forEach(function(p) {
                var title = p.title || '无标题';
                var author = p.author || '匿名同学';
                var year = p.post_year || '?';
                html += '<div class="mp-history-item">' +
                    '<div class="mp-history-copy">' +
                    '<div class="mp-history-head"><span class="mp-history-badge">#那年今日 ' + year + '</span>' +
                    '<strong class="mp-history-title">' + escapeHtml(title) + '</strong></div>' +
                    '<div class="mp-history-meta">' + escapeHtml(author) + ' · ' + (p.likes_count || 0) + ' 赞 · ' + (p.comment_count || 0) + ' 评</div></div>' +
                    '<label class="mp-history-pick" title="选入图文">' +
                    '<input type="checkbox" value="' + p.id + '" data-action="toggle-history-post"> 选入</label>' +
                    '</div>';
            });
            html += '</div>';
            container.innerHTML = html;
        }

        function toggleHistoryPost(cb, postId) {
            if (cb.checked) {
                if (!selectedPosts.includes(postId)) {
                    selectedPosts.push(postId);
                }
            } else {
                selectedPosts = selectedPosts.filter(function(id) { return id !== postId; });
            }
            updateSelectedCount();
            var mainCb = document.querySelector('#postList input[value="' + postId + '"]');
            if (mainCb) mainCb.checked = cb.checked;
        }

        function formatRichTextInline(text) {
            // 微信只会打开自己的链接：公众号文章链接保留可点，其余网址显示为可复制的文字。
            if (window.CampusLinks) return CampusLinks.renderWechat(String(text || ''), { markdown: true });
            var safe = escapeHtml(String(text || ''));
            return safe
                .replace(/\*\*\*([^*\n]+?)\*\*\*/g, '<strong><em>$1</em></strong>')
                .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
                .replace(/\*([^*\n]+?)\*(?!\*)/g, '<em>$1</em>');
        }

        function buildWechatLinkNoteHtml(text) {
            if (!window.CampusLinks) return '';
            var external = CampusLinks.extract(text).filter(function(link) { return link.kind === 'external'; });
            if (!external.length) return '';
            var rows = external.slice(0, 3).map(function(link) {
                return '<p style="margin:4px 0;color:#d9587a;overflow-wrap:anywhere;">' + escapeHtml(link.full) + '</p>';
            }).join('');
            return '<section style="margin-top:14px;padding:11px 13px;background:#faf6f0;border:1px solid #eadfd6;border-radius:10px;font-size:12.5px;line-height:1.68;"><strong style="color:#3a2d28;">帖内链接</strong>' + rows +
                '<p style="margin:6px 0 0;color:#8a7b74;">长按复制到浏览器打开，或点文末「阅读原文」回到墙墙查看。</p></section>';
        }

        function getArticleSourceUrl() {
            var home = 'https://campus.example.com';
            var dailyToggle = document.getElementById('cbDailySong');
            var songsMerged = selectedDailySongs.length > 0 && dailyToggle && dailyToggle.checked;
            // 只收录一篇帖子时，「阅读原文」直接回到这条帖子。
            if (generatedPostIds.length === 1 && !songsMerged) return home + '/post/' + encodeURIComponent(generatedPostIds[0]);
            return home;
        }

        function autoFormatContent(text, theme) {
            return edition.paragraphs(text, formatRichTextInline, theme);
        }

        var selectedDailySongs = [];
        function normalizeDailySong(song) {
            var source = song || {};
            var normalized = Object.assign({}, source);
            normalized.song_name = String(source.song_name || source.songName || source.name || source.title || '').trim();
            normalized.artist = String(source.artist || source.singer || source.song_artist || '').trim();
            normalized.submitter = String(source.submitter || source.requester_name || source.requester || '匿名同学').trim();
            normalized.to_whom = String(source.to_whom || source.recipient || '').trim();
            normalized.message = String(source.message || source.note || '').trim();
            normalized.intro = String(source.intro || source.song_intro || '').trim();
            normalized.lyrics = String(source.lyrics || '').trim();
            normalized._expanded = source._expanded === true;
            if (source.song_info && typeof source.song_info === 'string') {
                try { normalized.song_info = JSON.parse(source.song_info); } catch (e) { normalized.song_info = null; }
            }
            return normalized;
        }

        function normalizeDailySongList(songs) {
            return (Array.isArray(songs) ? songs : []).map(normalizeDailySong).filter(function(song) {
                return song.song_name;
            });
        }

        function shouldSelectDailySongByDefault(song) {
            return !song || song.status !== 'published';
        }

        var includeWeeklyRadioByDefault = true;

        function shouldIncludeWeeklyRadio() {
            var checkbox = document.getElementById('includeWeeklyRadioSongs');
            return checkbox ? checkbox.checked : includeWeeklyRadioByDefault;
        }

        async function loadNextWeekRadioForDailyPush() {
            if (!shouldIncludeWeeklyRadio()) return null;
            var summary = document.getElementById('weeklyRadioSongSummary');
            if (summary) summary.textContent = '正在读取本周审核通过歌单…';
            try {
                var response = await apiFetch(API_BASE + '/weekly-song-schedule?week=current');
                if (response.code !== 200 || !response.data) throw new Error(response.message || '歌单读取失败');
                var data = response.data;
                data.songs = Array.isArray(data.songs) ? data.songs : [];
                if (summary) summary.textContent = data.songs.length
                    ? '已读取本周 ' + data.songs.length + ' 首审核通过的歌曲'
                    : '本周暂无审核通过的点歌，仍会生成每日推歌';
                return data;
            } catch (error) {
                if (summary) summary.textContent = '歌单暂时读取失败，仍可生成每日推歌';
                return null;
            }
        }

        function buildNextWeekRadioSectionHtml(data) {
            return edition.weeklySongs(getActivePreviewTheme(), data, escapeHtml);
        }

        var generatedDailySongIds = [];
        var generatedPostIds = [];

        function collectPostIds(posts) {
            var ids = [];
            var seen = {};
            (posts || []).forEach(function(post) {
                var id = Number(post && post.id);
                if (Number.isSafeInteger(id) && id > 0 && !seen[id]) {
                    seen[id] = true;
                    ids.push(id);
                }
            });
            return ids;
        }

        function collectDailySongIds(songs) {
            var ids = [];
            var seen = {};
            (songs || []).forEach(function(song) {
                if (Number.isSafeInteger(song && song.id) && song.id > 0 && !seen[song.id]) {
                    seen[song.id] = true;
                    ids.push(song.id);
                }
            });
            return ids;
        }

        function updateDailySongTabCount(count) {
            var badge = document.getElementById('dailySongTabCount');
            if (!badge) return;
            var total = Number(count) || 0;
            badge.textContent = total;
            badge.style.display = total > 0 ? 'inline-block' : 'none';
        }

        async function loadDailySongSelector() {
            if (!canManageDailySongs) return;
            var listEl = document.getElementById('dailySongList');
            if (!listEl) return;
            listEl.innerHTML = '<div style="text-align:center;padding:20px;color:#999;">加载中...</div>';

            try {
                var json = await apiFetch('/api/admin/daily-songs?candidate=1&limit=50');
                if (json.code === 200 && json.data.songs && json.data.songs.length > 0) {
                    var oldSongState = {};
                    for (var oi = 0; oi < selectedDailySongs.length; oi++) {
                        if (Number.isSafeInteger(selectedDailySongs[oi].id)) {
                            oldSongState[selectedDailySongs[oi].id] = {
                                _tpl: selectedDailySongs[oi]._tpl,
                                _selected: selectedDailySongs[oi]._selected,
                                _expanded: selectedDailySongs[oi]._expanded === true,
                                intro: selectedDailySongs[oi].intro,
                                lyrics: selectedDailySongs[oi].lyrics,
                                song_info: selectedDailySongs[oi].song_info
                            };
                        }
                    }
                    selectedDailySongs = normalizeDailySongList(json.data.songs).map(function(s) {
                        var prior = oldSongState[s.id];
                        if (prior) Object.assign(s, prior);
                        if (s._selected === undefined) s._selected = shouldSelectDailySongByDefault(s);
                        if (s._expanded === undefined) s._expanded = false;
                        return s;
                    });
                    document.getElementById('dailySongSelector').dataset.loaded = 'true';
                    updateDailySongTabCount(selectedDailySongs.length);
                    renderDailySongSelector();
                } else {
                    document.getElementById('dailySongSelector').dataset.loaded = 'true';
                    updateDailySongTabCount(0);
                    listEl.innerHTML = '<div style="text-align:center;padding:20px;color:#999;">暂无待推送歌曲或三天内可复用歌曲</div>';
                }
            } catch (e) {
                listEl.innerHTML = '<div style="text-align:center;padding:20px;color:#999;">加载失败</div>';
            }
        }

        function renderDailySongSelector() {
            var listEl = document.getElementById('dailySongList');
            if (!listEl || selectedDailySongs.length === 0) return;

            var html = '';
            selectedDailySongs.forEach(function(song, idx) {
                var intro = song.intro || '';
                var lyrics = song.lyrics || '';
                var hasIntro = intro.trim().length > 0;
                var hasLyrics = lyrics.trim().length > 0;
                var expanded = song._expanded === true;

                html += '<div class="daily-song-item">';
                html += '<div class="daily-song-item-head">';
                html += '<input type="checkbox" class="daily-song-select" value="' + idx + '" ' + (song._selected !== false ? 'checked' : '') + ' data-action="daily-song-selected">';
                html += '<div class="daily-song-item-main">';
                html += '<div class="daily-song-item-name">' + escapeHtml(song.song_name || '') + '</div>';
                html += '<div class="daily-song-item-meta">' + escapeHtml(song.artist || '未知歌手') + ' · ' + escapeHtml(song.submitter || '匿名') + '</div>';
                html += '<div class="daily-song-item-badges">';
                if (song.status === 'published') {
                    html += '<span class="ds-badge is-published">已发布 · 可复用</span>';
                } else {
                    html += '<span class="ds-badge is-pending">未发布</span>';
                }
                if (hasIntro && hasLyrics) {
                    html += '<span class="ds-badge is-ready">已填充</span>';
                } else if (hasIntro) {
                    html += '<span class="ds-badge is-partial">缺歌词</span>';
                } else {
                    html += '<span class="ds-badge is-missing">待生成</span>';
                }
                html += '</div>';
                html += '</div>';
                html += '<button type="button" class="daily-song-item-editor-toggle" id="songEditorToggle_' + idx + '" aria-expanded="' + (expanded ? 'true' : 'false') + '" data-action="toggle-song-editor" data-index="' + idx + '">' + (expanded ? '收起编辑' : '编辑详情') + '</button>';
                html += '</div>';
                html += '<div class="daily-song-item-summary" id="songEditorSummary_' + idx + '" style="' + (expanded ? 'display:none;' : '') + '">';
                html += (hasIntro ? '已填写介绍词' : '介绍词待补充') + ' · ' + (hasLyrics ? '歌词已就绪' : '歌词待补充') + ' · 点击“编辑详情”展开</div>';
                html += '<div class="daily-song-item-details" id="songEditorDetails_' + idx + '" style="display:' + (expanded ? 'block' : 'none') + ';">';
                html += '<div class="daily-song-item-actions">';
                html += '<button type="button" class="ds-action-btn is-ai" data-action="song-ai" data-index="' + idx + '">AI 生成</button>';
                html += '<button type="button" class="ds-action-btn" data-action="song-info" data-index="' + idx + '">搜索信息</button>';
                html += '<button type="button" class="ds-action-btn" data-action="song-lyrics" data-index="' + idx + '">搜索歌词</button>';
                if (song._manual) {
                    html += '<button type="button" class="ds-action-btn is-danger" data-action="song-remove" data-index="' + idx + '">删除</button>';
                }
                html += '</div>';
                var currentTpl = song._tpl || 'random';
                html += '<div class="daily-song-item-template">';
                html += '<span class="ds-tpl-label">推送模板：</span>';
                html += '<select id="songTpl_' + idx + '" data-action="song-template" data-index="' + idx + '">';
                Object.keys(SONG_TPL_NAMES).forEach(function(tk) {
                    var sel = (currentTpl === tk) ? 'selected' : '';
                    html += '<option value="' + tk + '" ' + sel + '>' + SONG_TPL_NAMES[tk] + '</option>';
                });
                html += '</select>';
                html += '<button type="button" class="ds-preview-btn" data-action="song-preview-template" data-index="' + idx + '">预览此模板</button>';
                html += '</div>';
                html += '<div class="ds-field">';
                html += '<label for="songIntro_' + idx + '">介绍词</label>';
                html += '<textarea id="songIntro_' + idx + '" data-action="song-intro" data-index="' + idx + '" placeholder="点击 AI 生成或手动输入...">' + escapeHtml(intro) + '</textarea>';
                html += '<div class="song-info-result" id="songInfoResult_' + idx + '" style="display:none;"></div>';
                html += '</div>';
                html += '<div class="ds-field">';
                html += '<label for="songLyrics_' + idx + '">歌词</label>';
                html += '<textarea id="songLyrics_' + idx + '" data-action="song-lyrics" data-index="' + idx + '" class="is-lyrics">' + escapeHtml(lyrics) + '</textarea>';
                html += '</div>';
                html += '</div>';
                html += '</div>';
            });
            listEl.innerHTML = html;
            var batchBar = document.getElementById('batchTplBar');
            if (batchBar) {
                batchBar.style.display = selectedDailySongs.length > 0 ? 'flex' : 'none';
            }
        }

        async function generateSongIntro(idx) {
            var song = selectedDailySongs[idx];
            if (!song) return;
            var textarea = document.getElementById('songIntro_' + idx);
            if (!textarea) {
                var allTextareas = document.querySelectorAll('#dailySongList textarea');
                textarea = allTextareas[idx * 2];
                if (!textarea) return;
            }
            textarea.value = 'AI生成中...';
            var allGenBtns = document.querySelectorAll('#dailySongList button');
            var genBtns = [];
            allGenBtns.forEach(function(b) { if (b.textContent && b.textContent.indexOf('AI') >= 0) { b.disabled = true; b.style.opacity = '0.5'; genBtns.push(b); } });

            try {
                var res = await fetch('/api/admin/generate-song-intro', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
                    body: JSON.stringify({ song_name: song.song_name, artist: song.artist || '' })
                });
                var json = await res.json();
                if (json.code === 200 && (json.data.intro || json.data.lyrics)) {
                    textarea.value = json.data.intro || '';
                    selectedDailySongs[idx].intro = json.data.intro || '';
                    if (json.data.lyrics) {
                        selectedDailySongs[idx].lyrics = json.data.lyrics;
                        var lyricsTextarea = document.getElementById('songLyrics_' + idx);
                        if (lyricsTextarea) lyricsTextarea.value = json.data.lyrics;
                    }
                    var statusArea = textarea.closest('[style*="padding:16px"]') || textarea.parentNode;
                    var statusTag = statusArea.querySelector('[style*="border-radius:10px"]');
                    if (statusTag) {
                        statusTag.style.background = '#d1fae5';
                        statusTag.style.color = '#059669';
                        statusTag.textContent = '已填充';
                    }
                    showToast('介绍词生成成功' + (json.data.lyrics ? '（含歌词）' : ''), 'success');
                } else if (json.data && json.data.prompt) {
                    textarea.value = '';
                    var promptBox = document.getElementById('promptFallback_' + idx);
                    if (!promptBox) {
                        promptBox = document.createElement('div');
                        promptBox.id = 'promptFallback_' + idx;
                        promptBox.style.cssText = 'margin-top:8px;padding:12px;background:#FFF3E0;border:1px solid #FFB74D;border-radius:10px;font-size:12px;color:#E65100;';
                        textarea.parentNode.insertBefore(promptBox, textarea.nextSibling);
                    }
                    promptBox.innerHTML = '<div style="margin-bottom:8px;font-weight:600;">⚠️ AI不可用，请复制提示词到 <a href="https://chat.deepseek.com" target="_blank">DeepSeek</a> 手动生成：</div>' +
                        '<textarea readonly style="width:100%;min-height:120px;padding:8px;border:1px solid #FFCC80;border-radius:6px;font-size:11px;background:#FFF8E1;resize:vertical;">' + json.data.prompt + '</textarea>' +
                        '<button data-action="copy-prompt" style="margin-top:6px;padding:4px 12px;border:none;background:#FF9800;color:#fff;border-radius:6px;font-size:12px;cursor:pointer;">📋 复制提示词</button>';
                    showToast('请复制提示词手动生成', 'info');
                } else {
                    textarea.value = '';
                    showToast('生成失败', 'error');
                }
            } catch (e) {
                textarea.value = '';
                showToast('网络错误', 'error');
            } finally {
                genBtns.forEach(function(b) { b.disabled = false; b.style.opacity = '1'; });
            }
        }

        function updateSongIntro(idx, value) {
            if (selectedDailySongs[idx]) {
                selectedDailySongs[idx].intro = value;
            }
        }

        function updateSongLyrics(idx, value) {
            if (selectedDailySongs[idx]) {
                selectedDailySongs[idx].lyrics = value;
            }
        }

        function updateSongTpl(idx, value) {
            if (selectedDailySongs[idx]) {
                selectedDailySongs[idx]._tpl = value || 'random';
                if (lastPreviewData && Array.isArray(lastPreviewData.dailySongs)) {
                    var selectedSong = selectedDailySongs[idx];
                    for (var i = 0; i < lastPreviewData.dailySongs.length; i++) {
                        var cachedSong = lastPreviewData.dailySongs[i];
                        if ((selectedSong.id && cachedSong.id === selectedSong.id) ||
                            (!selectedSong.id && cachedSong.song_name === selectedSong.song_name && cachedSong.artist === selectedSong.artist)) {
                            cachedSong._tpl = selectedSong._tpl;
                            break;
                        }
                    }
                }
            }
            if (lastPreviewData) {
                rerenderPreviewOnly(true);
            } else if (lastSongOnlyState) {
                generateSongOnly({ skipRefresh: true }).catch(function(error) {
                    showToast('推歌预览刷新失败：' + (error.message || '请稍后重试'), 'error');
                });
            }
        }

        function toggleDailySongEditor(idx) {
            var song = selectedDailySongs[idx];
            if (!song) return;
            song._expanded = song._expanded !== true;
            var details = document.getElementById('songEditorDetails_' + idx);
            var summary = document.getElementById('songEditorSummary_' + idx);
            var toggle = document.getElementById('songEditorToggle_' + idx);
            if (details) details.style.display = song._expanded ? 'block' : 'none';
            if (summary) summary.style.display = song._expanded ? 'none' : 'inline-flex';
            if (toggle) {
                toggle.textContent = song._expanded ? '收起编辑' : '编辑详情';
                toggle.setAttribute('aria-expanded', song._expanded ? 'true' : 'false');
            }
        }

        async function previewSongTpl(idx) {
            if (!selectedDailySongs[idx]) return;
            var preview = JSON.parse(JSON.stringify(selectedDailySongs));
            var target = preview[idx];
            preview = [target];
            var backup = selectedDailySongs.slice();
            var previousGeneratedArticles = generatedArticles;
            var previousGeneratedDailySongIds = generatedDailySongIds.slice();
            var previousLastSongOnlyState = lastSongOnlyState;
            var previousLastPreviewData = lastPreviewData;
            window.__preservedTplMap = {};
            for (var bi = 0; bi < backup.length; bi++) {
                if (backup[bi].song_name && backup[bi]._tpl) {
                    window.__preservedTplMap[backup[bi].song_name] = backup[bi]._tpl;
                }
            }
            selectedDailySongs = preview;
            try {
                await generateSongOnly({ skipRefresh: true, previewOnly: true });
                showToast('已按所选模板生成预览：' + (SONG_TPL_NAMES[target._tpl || 'random'] || '按期搭配'), 'success');
            } catch(e) {
                showToast('预览失败：' + e.message, 'error');
            } finally {
                selectedDailySongs = backup;
                window.__preservedTplMap = null;
                generatedArticles = previousGeneratedArticles;
                generatedDailySongIds = previousGeneratedDailySongIds;
                lastSongOnlyState = previousLastSongOnlyState;
                lastPreviewData = previousLastPreviewData;
                var inlinePanel = document.getElementById('dailySongInlinePreview');
                if (inlinePanel) inlinePanel.dataset.previewOnly = 'true';
            }
        }

        function applyTplToAll(tplKey) {
            selectedDailySongs.forEach(function(s) { s._tpl = tplKey; });
            renderDailySongSelector();
            showToast('已为所有歌曲应用：' + (SONG_TPL_NAMES[tplKey] || tplKey), 'success');
        }

        async function searchSongInfoInEditorFromList(idx) {
            var song = selectedDailySongs[idx];
            if (!song) return;
            var infoResult = document.getElementById('songInfoResult_' + idx);
            if (infoResult) { infoResult.style.display = 'block'; infoResult.innerHTML = '🔍 搜索中...'; infoResult.style.background = '#FFF8E1'; infoResult.style.color = '#E65100'; }
            try {
                var res = await apiFetch(API_BASE + '/search-song-info', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ song_name: song.song_name, artist: song.artist || '' })
                });
                if (res.code === 200 && res.data) {
                    song.song_info = res.data;
                    if (res.data.intro && (!song.intro || !song.intro.trim())) {
                        song.intro = res.data.intro;
                        var ta = document.getElementById('songIntro_' + idx);
                        if (ta) ta.value = res.data.intro;
                    }
                    if (infoResult) {
                        var infoHtml = '✅ 搜索成功';
                        if (res.data.album && res.data.album !== '-') infoHtml += ' · 专辑: ' + escapeHtml(res.data.album);
                        if (res.data.duration && res.data.duration !== '-') infoHtml += ' · 时长: ' + res.data.duration;
                        if (res.data.year && res.data.year !== '-') infoHtml += ' · ' + res.data.year;
                        infoResult.innerHTML = infoHtml;
                        infoResult.style.background = '#E8F5E9';
                        infoResult.style.color = '#2E7D32';
                        setTimeout(function() { infoResult.style.display = 'none'; }, 6000);
                    }
                    showToast('歌曲信息搜索成功', 'success');
                } else {
                    if (infoResult) { infoResult.innerHTML = '❌ 未找到歌曲信息'; infoResult.style.background = '#FFEBEE'; infoResult.style.color = '#C62828'; setTimeout(function() { infoResult.style.display = 'none'; }, 4000); }
                    showToast('搜索失败', 'error');
                }
            } catch(e) {
                if (infoResult) { infoResult.innerHTML = '❌ 网络错误'; infoResult.style.background = '#FFEBEE'; infoResult.style.color = '#C62828'; setTimeout(function() { infoResult.style.display = 'none'; }, 4000); }
                showToast('网络错误', 'error');
            }
        }

        async function searchLyricsInEditorFromList(idx) {
            var song = selectedDailySongs[idx];
            if (!song) return;
            var lyricsTextarea = document.getElementById('songLyrics_' + idx);
            if (lyricsTextarea) { lyricsTextarea.placeholder = '搜索中...'; }
            try {
                var res = await apiFetch(API_BASE + '/search-song-lyrics', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ song_name: song.song_name, artist: song.artist || '' })
                });
                if (res.code === 200 && res.data.lyrics) {
                    song.lyrics = res.data.lyrics;
                    if (lyricsTextarea) lyricsTextarea.value = res.data.lyrics;
                    var statusArea = (lyricsTextarea || document.body).closest('[style*="padding:16px"]') || (lyricsTextarea || document.body).parentNode;
                    var statusTag = statusArea.querySelector('[style*="border-radius:10px"]');
                    if (statusTag && statusTag.textContent !== '已填充') {
                        var hasIntro = song.intro && song.intro.trim().length > 0;
                        if (hasIntro) {
                            statusTag.style.background = '#d1fae5';
                            statusTag.style.color = '#059669';
                            statusTag.textContent = '已填充';
                        } else {
                            statusTag.style.background = '#fef3c7';
                            statusTag.style.color = '#d97706';
                            statusTag.textContent = '缺歌词';
                        }
                    }
                    showToast('歌词搜索成功', 'success');
                } else {
                    if (lyricsTextarea) lyricsTextarea.placeholder = '未找到歌词，可手动输入';
                    showToast('未找到歌词', 'info');
                }
            } catch(e) {
                if (lyricsTextarea) lyricsTextarea.placeholder = '网络错误';
                showToast('网络错误', 'error');
            }
        }

        function toggleSelectAllDailySongs(checked) {
            document.querySelectorAll('.daily-song-select').forEach(function(cb) {
                cb.checked = checked;
            });
            selectedDailySongs.forEach(function(s) {
                s._selected = checked;
            });
        }

        function toggleManualSongForm() {
            var form = document.getElementById('manualSongForm');
            form.style.display = form.style.display === 'none' ? 'block' : 'none';
        }

        var songSectionOpen = true;
        function toggleDailySongSection() {
            var content = document.getElementById('dailySongContent');
            var btn = document.getElementById('toggleSongBtn');
            songSectionOpen = !songSectionOpen;
            content.style.display = songSectionOpen ? 'block' : 'none';
            btn.textContent = songSectionOpen ? '收起' : '展开';
            btn.classList.toggle('is-collapsed', !songSectionOpen);
        }

        function addManualSong() {
            var songName = document.getElementById('manual_song_name').value.trim();
            if (!songName) { showToast('请填写歌名', 'error'); return; }
            var artist = document.getElementById('manual_artist').value.trim();
            if (!artist) { showToast('请填写歌手', 'error'); return; }
            var entry = {
                id: 'manual_' + Date.now(),
                song_name: songName,
                artist: artist,
                submitter: document.getElementById('manual_submitter').value.trim() || '匿名同学',
                to_whom: document.getElementById('manual_to_whom').value.trim(),
                intro: document.getElementById('manual_intro').value.trim(),
                lyrics: document.getElementById('manual_lyrics').value.trim(),
                message: document.getElementById('manual_message').value.trim(),
                _selected: true,
                _expanded: false,
                _manual: true
            };
            selectedDailySongs.push(entry);
            renderDailySongSelector();
            ['manual_song_name','manual_artist','manual_submitter','manual_to_whom','manual_intro','manual_lyrics','manual_message'].forEach(function(id) {
                var el = document.getElementById(id);
                if (el.tagName === 'TEXTAREA') el.value = '';
                else el.value = '';
            });
            toggleManualSongForm();
            showToast('已添加「' + songName + '」', 'success');
        }

        function removeManualSong(idx) {
            selectedDailySongs.splice(idx, 1);
            renderDailySongSelector();
        }

        function updateSelectedSongs() {
            var checkboxes = document.querySelectorAll('.daily-song-select');
            checkboxes.forEach(function(cb) {
                var idx = parseInt(cb.value);
                if (selectedDailySongs[idx]) {
                    selectedDailySongs[idx]._selected = cb.checked;
                }
            });
            var selectAllCb = document.getElementById('selectAllDailySongs');
            if (selectAllCb) {
                var allChecked = checkboxes.length > 0 && Array.from(checkboxes).every(function(cb) { return cb.checked; });
                selectAllCb.checked = allChecked;
            }
        }

        function getSelectedDailySongs() {
            return selectedDailySongs.filter(s => s._selected !== false).map(normalizeDailySong);
        }

        function markSyncedSongsLocally(ids) {
            if (!ids || !ids.length) return;
            var idSet = {};
            ids.forEach(function(id) { idSet[id] = true; });
            selectedDailySongs.forEach(function(song) {
                if (idSet[song.id]) {
                    song.status = 'published';
                    if (!song.published_at) song.published_at = new Date().toISOString();
                    song._selected = false;
                }
            });
            renderDailySongSelector();
        }

        var currentAdminUser = null;
        var canManageDailySongs = false;
        var SONG_TPL_NAMES = {
            random:   '按期搭配',
            magazine: '📰 杂志长文',
            quote:    '💬 引用金句',
            letter:   '✉️ 信件风格',
            vinyl:    '📼 黑胶唱片',
            player:   '🎧 播放器风',
            postcard: '🏷️ 明信片风',
            cinema:   '🎬 电影海报',
            record:   '🏪 唱片店风',
            split:    '分栏对比',
            minimal:  '极简列表',
            timeline: '时间线',
            sticky:   '便签'
        };
        function renderSongByTpl(song, index, theme, periodKey) {
            var key = edition.songTemplateKey(song, periodKey || previewThemeSelection.periodKey);
            var heading = edition.dailySongTitle(theme, song, index, key, escapeHtml);
            return edition.dailySong(theme, heading + edition.dailySongStory(theme, song, index, key, escapeHtml, autoFormatContent), index);
        }

        var lastPreviewData = null;
        var lastSongOnlyState = null;
        var lastWeeklyScheduleData = null;

        function rerenderPreviewOnly() {
            if (!lastPreviewData) {
                if (lastWeeklyScheduleData) {
                    var article = generatedArticles[0];
                    article.content = buildWeeklySongScheduleHtml(lastWeeklyScheduleData);
                    document.getElementById('previewArea').innerHTML = article.content;
                    renderDailySongInlinePreview(article, 'weekly-song');
                    updatePreviewArticleMeta(article, 'weekly-song');
                    return;
                }
                if (lastSongOnlyState) {
                    var state = lastSongOnlyState;
                    var songArticle = generatedArticles[0];
                    songArticle.content = buildSongOnlyHtml(state.songs, state.weeklyRadioData, state.dateInfo, state.hotChart);
                    document.getElementById('previewArea').innerHTML = songArticle.content;
                    renderDailySongInlinePreview(songArticle, 'song');
                    updatePreviewArticleMeta(songArticle, 'song');
                    return;
                }
                showMsg('previewMsg', '请先点"刷新预览"生成一次', 'info');
                return;
            }
            var data = lastPreviewData;
            var previewArea = document.getElementById('previewArea');
            try {
                var previewHtml = buildPreviewHtmlFromData(data);
                generatedArticles = [buildSyncedPreviewArticle(data.article, previewHtml, data.postData, data.dateInfo)];
                previewArea.innerHTML = generatedArticles[0].content;
                generatedDailySongIds = collectDailySongIds(data.includeDailySong ? (data.dailySongs || []) : []);
                generatedPostIds = collectPostIds(data.postData);
                updatePreviewArticleMeta(generatedArticles[0], 'posts');
                showMsg('previewMsg', '✅ 已按当前主题重新渲染：' + getActivePreviewTheme().name, 'success');
            } catch(e) {
                console.error('重新渲染失败:', e);
                showMsg('previewMsg', '❌ 重新渲染失败: ' + e.message, 'error');
            }
        }

        function buildPreviewHtmlFromData(data) {
            var theme = getActivePreviewTheme();
            var body = '';
            if (data.postData.length) body += edition.sectionHeading(theme, '热门帖子');
            if (data.stats && data.stats.total > 0) body += edition.campusStats(theme, data.stats.total, escapeHtml);
            data.postData.forEach(function(post, index) {
                body += edition.postOpen(theme, post, index, escapeHtml);
                if (post.content) body += '<section style="' + edition.bodyStyle(theme) + '">' + autoFormatContent(post.content, theme) + '</section>';
                var images = post.images || [];
                if (typeof images === 'string') {
                    try { images = JSON.parse(images); } catch (error) { images = []; }
                }
                if (Array.isArray(images)) images.forEach(function(src) {
                    body += '<img src="' + escapeHtml(src).replace(/"/g, '&quot;') + '" alt="帖子配图" style="display:block;max-width:100%;height:auto;margin:14px auto;border-radius:10px;">';
                });
                body += buildPreviewVideoHtml(post);
                body += buildWechatLinkNoteHtml(post.content);
                body += edition.postDetails(theme, data.commentsByPost[post.id] || [], escapeHtml);
                body += '</div></div>';
            });
            var daily = data.includeDailySong && data.dailySongs.length > 0;
            if (daily) {
                body += edition.dailyHeading(theme, data.dailySongs.length);
                data.dailySongs.forEach(function(song, index) { body += renderSongByTpl(song, index, theme); });
            }
            var approvedList = daily && data.weeklyRadioData && data.weeklyRadioData.songs.length > 0;
            if (approvedList) body += buildNextWeekRadioSectionHtml(data.weeklyRadioData);
            else if (data.songs.length) body += edition.recentSongs(theme, data.songs, escapeHtml, daily);
            body += edition.campusNotes(theme, data, escapeHtml);
            var editor = currentAdminUser && (currentAdminUser.nickname || currentAdminUser.username);
            body += edition.footer(theme, data.dateInfo, editor, escapeHtml);
            var stats = edition.readingStats(theme, Math.max(1, Math.ceil(countVisibleText(body) / 300)), data.postData.length, escapeHtml);
            return edition.article(theme, edition.header(theme, data.dateInfo, escapeHtml), stats + body);
        }

        function renderSignatureCard(name, options) {
            return edition.editorSignature(name, escapeHtml, options);
        }

        async function generatePreviewFromPosts() {
            var postIds = getSelectedPostIds();
            var includeDailySongEl = document.getElementById('cbDailySong');
            var includeDailySong = canManageDailySongs && (includeDailySongEl ? includeDailySongEl.checked : true);
            var hasSongs = selectedDailySongs && selectedDailySongs.filter(function(x) { return x._selected !== false; }).length > 0;
            if (postIds.length === 0 && !(includeDailySong && hasSongs)) {
                showMsg('previewMsg', '请先勾选至少 1 篇帖子,或勾选"包含每日推歌"', 'error');
                setStatus('❌ 未选择任何内容', 'error');
                return;
            }
            if (includeDailySong && (!selectedDailySongs || selectedDailySongs.length === 0)) {
                setStatus('正在加载每日推歌...', 'loading');
                try {
                    var json = await apiFetch('/api/admin/daily-songs?candidate=1&limit=50');
                    if (json.code === 200 && json.data.songs) {
                        selectedDailySongs = normalizeDailySongList(json.data.songs).map(function(s) { s._selected = shouldSelectDailySongByDefault(s); return s; });
                        renderDailySongSelector();
                    } else {
                        showToast('⚠️ 推歌加载失败: ' + (json.message || '请手动点"加载推歌"'), 'warning');
                    }
                } catch(e) {
                    showToast('⚠️ 推歌加载失败,请手动点"加载推歌"', 'warning');
                }
            }
            await generatePreview();
        }

        async function generatePreview() {
            var generationVersion = ++previewGenerationVersion;
            var ids = getSelectedPostIds();
            var includeWeather = document.getElementById('cbWeather').checked;
            var includeHitokoto = document.getElementById('cbHitokoto').checked;
            var includeWeeklyStar = document.getElementById('cbWeeklyStar').checked;
            var countdownMode = document.querySelector('#examCountdownMode input:checked').value;
            var includeDailySongEl = document.getElementById('cbDailySong');
            var includeDailySong = canManageDailySongs && (includeDailySongEl ? includeDailySongEl.checked : true);
            var requestedTheme = previewThemeContext('daily');

            setPreviewBusy(true, '正在生成图文…');

            var selectedSongsForArticle = includeDailySong ? getSelectedDailySongs() : [];
            var selectedSongs = selectedSongsForArticle.map(function(song) {
                var normalized = normalizeDailySong(song);
                return {
                    id: normalized.id,
                    song_name: normalized.song_name,
                    artist: normalized.artist,
                    submitter: normalized.submitter,
                    to_whom: normalized.to_whom,
                    message: normalized.message,
                    intro: normalized.intro,
                    lyrics: normalized.lyrics,
                    song_info: normalized.song_info || null,
                    _tpl: normalized._tpl || 'random'
                };
            });

            var res;
            try {
                res = await apiFetch(API_BASE + '/generate-content', {
                    method: 'POST',
                    body: JSON.stringify({
                        postIds: ids,
                        includeWeather: includeWeather,
                        includeHitokoto: includeHitokoto,
                        includeWeeklyStar: includeWeeklyStar,
                        countdownMode: countdownMode,
                        includeSongs: includeDailySong,
                        weeklyStarUserIds: includeWeeklyStar ? selectedWeeklyStarIds : [],
                        dailySongs: includeDailySong ? selectedSongs : [],
                        theme_id: requestedTheme.mode === 'manual' ? requestedTheme.id : null
                    })
                });
            } catch (error) {
                if (generationVersion !== previewGenerationVersion) return;
                var generateError = error && error.message ? error.message : '网络连接失败';
                showMsg('previewMsg', '生成失败: ' + generateError, 'error');
                setPreviewBusy(false);
                setStatus('❌ 生成图文失败，请重试', 'error');
                return;
            }

            if (generationVersion !== previewGenerationVersion) return;

            if (res.code !== 200) {
                showMsg('previewMsg', '生成失败: ' + (res.message || '未知错误'), 'error');
                setPreviewBusy(false);
                setStatus('❌ 生成图文失败', 'error');
                return;
            }

            var result = res.data;
            var postData = result.posts;
            var weeklyRadioData = includeDailySong && selectedSongs.length ? await loadNextWeekRadioForDailyPush() : null;
            if (generationVersion !== previewGenerationVersion) return;
            applyServerPreviewTheme(result.theme, 'daily', result.dateInfo && result.dateInfo.date);
            var data = {
                postData: postData, dateInfo: result.dateInfo, article: result.articles[0],
                weather: includeWeather ? result.weather : null, hitokoto: includeHitokoto ? result.hitokoto : null,
                weeklyStar: includeWeeklyStar ? result.weeklyStar || [] : [], stats: result.stats,
                categories: result.categories || [], todayHistory: result.todayHistory,
                commentsByPost: result.commentsByPost || {}, songs: result.songs || [],
                examCountdown: result.examCountdown, countdownMode: countdownMode, weeklyRadioData: weeklyRadioData,
                includeDailySong: includeDailySong, dailySongs: selectedSongs
            };
            try {
                var content = buildPreviewHtmlFromData(data);
                generatedArticles = [buildSyncedPreviewArticle(data.article, content, postData, data.dateInfo)];
                document.getElementById('previewArea').innerHTML = generatedArticles[0].content;
            } catch (error) {
                showMsg('previewMsg', '图文排版失败：' + error.message, 'error');
                setPreviewBusy(false);
                setStatus('图文排版失败', 'error');
                return;
            }
            lastPreviewData = data;
            generatedDailySongIds = collectDailySongIds(selectedSongs);
            generatedPostIds = collectPostIds(postData);
            lastSongOnlyState = null;
            lastWeeklyScheduleData = null;
            updatePreviewArticleMeta(generatedArticles[0], 'posts');
            markPostSelectionGenerated(postData.length, includeDailySong && selectedSongs.length > 0);
            setPreviewBusy(false);
            switchTab('preview');
            showMsg('previewMsg', '✅ 图文生成成功，共 ' + postData.length + ' 篇帖子' + (data.weather ? ' + 天气' : '') + (data.hitokoto ? ' + 一言' : '') + ' · 当前版式“' + getActivePreviewTheme().name + '”');
            setStatus('✅ 图文生成成功，当前版式“' + getActivePreviewTheme().name + '”');
        }

        function buildSongOnlyHtml(selectedSongs, weeklyRadioData, dateInfo, hotChart, theme, periodKey) {
            theme = theme || getActivePreviewTheme();
            var v = edition.get(theme);
            var html = '';
            if (selectedSongs.length > 1) {
                html += '<p style="margin:9px 0;color:' + v.muted + ';text-align:center;font-size:12px;">本期推荐 ' + selectedSongs.length + ' 首</p>';
            }
            selectedSongs.forEach(function(song, index) { html += renderSongByTpl(song, index, theme, periodKey); });
            if (weeklyRadioData) html += edition.weeklySongs(theme, weeklyRadioData, escapeHtml);
            if (hotChart.length) {
                html += edition.sectionHeading(theme, 'QQ 音乐热歌榜');
                hotChart.forEach(function(h, index) {
                    var meta = [h.artist, h.album];
                    if (h.heat !== null && h.heat !== undefined && h.heat !== '') meta.push('热度 ' + h.heat);
                    if (h.trend !== null && h.trend !== undefined && h.trend !== '') meta.push('上期 ' + h.trend);
                    html += '<section style="padding:' + (index ? '12px' : '0 0 12px') + ' 0;' + (index ? 'border-top:1px solid ' + v.border + ';' : '') + '"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;border-collapse:collapse;"><tr><td style="width:38px;padding:3px 9px 0 0;vertical-align:top;color:' + v.accent + ';font:italic 700 14px/1.4 Georgia,serif;">' + escapeHtml(String(h.rank || index + 1).padStart(2, '0')) + '</td><td style="vertical-align:top;"><p style="margin:0;font-family:' + v.display + ';font-size:17px;font-weight:750;line-height:1.5;color:' + v.ink + ';overflow-wrap:anywhere;word-break:normal;">' + escapeHtml(h.name) +
                        '</p><p style="margin:3px 0 0;font-family:' + v.font + ';font-size:12px;line-height:1.75;color:' + v.muted + ';overflow-wrap:anywhere;word-break:normal;">' + escapeHtml(meta.filter(Boolean).join('　·　')) + '</p></td></tr></table></section>';
                });
            }
            var editor = currentAdminUser && (currentAdminUser.nickname || currentAdminUser.username);
            html += edition.footer(theme, dateInfo, editor, escapeHtml, '回复「推歌」或「每日推歌」，发送歌名和歌手，再回复「确认」即可推荐。');
            return edition.article(theme, edition.header(theme, dateInfo, escapeHtml, '一首歌的时间', undefined, 'music'), html);
        }

        async function generateSongOnly(options) {
            if (!canManageDailySongs) {
                showToast('仅超级管理员可使用推歌功能', 'warning');
                return;
            }
            var generationOptions = options || {};
            var openPreviewTab = generationOptions.openPreviewTab === true;
            var previewOnly = generationOptions.previewOnly === true;
            if (!previewOnly) setStatus('正在生成歌曲推送...', 'loading');

            var manualSongs = selectedDailySongs.filter(function(s) { return s._manual; });
            var oldTplMap = (window.__preservedTplMap && typeof window.__preservedTplMap === 'object')
                ? Object.assign({}, window.__preservedTplMap)
                : {};
            var oldSongState = {};
            for (var oi = 0; oi < selectedDailySongs.length; oi++) {
                if (selectedDailySongs[oi].song_name && selectedDailySongs[oi]._tpl) {
                    oldTplMap[selectedDailySongs[oi].song_name] = selectedDailySongs[oi]._tpl;
                }
                if (Number.isSafeInteger(selectedDailySongs[oi].id)) {
                    oldSongState[selectedDailySongs[oi].id] = {
                        _tpl: selectedDailySongs[oi]._tpl,
                        _selected: selectedDailySongs[oi]._selected,
                        _expanded: selectedDailySongs[oi]._expanded === true,
                        intro: selectedDailySongs[oi].intro,
                        lyrics: selectedDailySongs[oi].lyrics,
                        song_info: selectedDailySongs[oi].song_info
                    };
                }
            }
            if (!generationOptions.skipRefresh) {
                try {
                    var refreshRes = await apiFetch('/api/admin/daily-songs?candidate=1&limit=50');
                    if (refreshRes.code === 200 && refreshRes.data.songs) {
                        var refreshed = refreshRes.data.songs.map(function(s) {
                            var prior = oldSongState[s.id];
                            if (prior) Object.assign(s, prior);
                            else if (oldTplMap[s.song_name]) s._tpl = oldTplMap[s.song_name];
                            if (s._selected === undefined) s._selected = shouldSelectDailySongByDefault(s);
                            if (s._expanded === undefined) s._expanded = false;
                            return s;
                        });
                        selectedDailySongs = normalizeDailySongList(refreshed.concat(manualSongs));
                        renderDailySongSelector();
                    }
                } catch(e) {}
            }

            var selectedSongs = getSelectedDailySongs();

            if (selectedSongs.length === 0) {
                showMsg('previewMsg', '请先在上方"今日推歌选择"中勾选要推送的歌曲', 'error');
                setStatus('❌ 未选择歌曲', 'error');
                return;
            }

            var previewArea = document.getElementById('previewArea');
            var dateInfo = {};
            try {
                var requestedTheme = previewThemeContext('song');
                var themeQuery = requestedTheme.mode === 'manual' ? '?theme_id=' + encodeURIComponent(requestedTheme.id) : '';
                var dateRes = await apiFetch(API_BASE + '/extra-info' + themeQuery);
                if (dateRes.code !== 200) throw new Error(dateRes.message || '读取本期版式失败');
                dateInfo = dateRes.data.dateInfo || dateRes.data;
            } catch (error) {
                setStatus('推歌生成失败：' + error.message, 'error');
                return;
            }
            var dateStr = dateInfo.date;

            var hotChart = [];
            try {
                var chartRes = await apiFetch('/api/admin/hot-chart');
                if (chartRes.code === 200 && chartRes.data) hotChart = chartRes.data;
            } catch(e) {}

            var weeklyRadioData = await loadNextWeekRadioForDailyPush();

            var selection = dateRes.data.theme || requestedTheme;
            if (!previewOnly) applyServerPreviewTheme(selection, 'song', dateStr);
            var selectedTheme = previewThemes.find(function(theme) { return theme.id === selection.id; });
            var html = buildSongOnlyHtml(selectedSongs, weeklyRadioData, dateInfo, hotChart, selectedTheme, selection.periodKey);
            var songCount = selectedSongs.length;
            var firstSong = selectedSongs[0];
            var firstTitle = firstSong ? (firstSong.song_name || '') : '';
            var weeklyCount = weeklyRadioData && Array.isArray(weeklyRadioData.songs) ? weeklyRadioData.songs.length : 0;
            var titleStr = '耳机里的校园｜《' + firstTitle + '》等' + songCount + '首';
            if (weeklyCount > 0) titleStr += ' · 本周审核通过点歌预告';
            if (titleStr.length > 64) {
                titleStr = '耳机里的校园｜《' + firstTitle.substring(0, 10) + '》等' + songCount + '首';
            }
            var digestStr = firstSong ? ('「' + firstTitle + '」' + (firstSong.artist ? ' - ' + firstSong.artist : '') + ' · 更多好歌等你发现') : '本期校园歌曲推荐';
            if (weeklyCount > 0) digestStr += ' · 附本周审核通过歌单';

            var songArticle = {
                title: titleStr,
                author: '校园墙',
                digest: digestStr,
                content: html,
                content_source_url: 'https://campus.example.com',
                show_cover_pic: 1,
                need_open_comment: 1,
                only_fans_can_comment: 0
            };
            if (previewOnly) {
                renderDailySongInlinePreview(songArticle, 'song');
                var previewOnlyPanel = document.getElementById('dailySongInlinePreview');
                if (previewOnlyPanel) previewOnlyPanel.dataset.previewOnly = 'true';
                return songArticle;
            }
            generatedArticles = [songArticle];
            generatedDailySongIds = collectDailySongIds(selectedSongs);
            generatedPostIds = [];
            lastPreviewData = null;
            lastWeeklyScheduleData = null;
            lastSongOnlyState = {
                songs: selectedSongs.map(function(song) { return Object.assign({}, song); }),
                weeklyRadioData: weeklyRadioData,
                dateInfo: dateInfo, hotChart: hotChart, dateLabel: dateStr
            };

            previewArea.innerHTML = generatedArticles[0].content;
            updatePreviewArticleMeta(generatedArticles[0], 'song');
            renderDailySongInlinePreview(generatedArticles[0], 'song');

            if (openPreviewTab) switchTab('preview');
            showMsg('previewMsg', '✅ 推歌预览已生成：' + songCount + ' 首歌曲' + (weeklyCount > 0 ? '，附本周审核通过点歌 ' + weeklyCount + ' 首' : '') + '。已在每日推歌页展开，可确认后打开完整图文预览并同步。', 'success');
            setStatus('✅ 推歌预览已在每日推歌页生成，可打开完整图文预览后同步');
        }

        function buildWeeklySongScheduleHtml(data) {
            var theme = getActivePreviewTheme();
            var editor = (currentAdminUser && (currentAdminUser.nickname || currentAdminUser.username)) || '校园广播站编辑部';
            var dateInfo = { date: data.week_label || '' };
            var header = edition.header(theme, dateInfo, escapeHtml, (data.period_label || '本周') + '审核通过歌单', '校园广播站', 'music');
            var html = edition.weeklySongs(theme, data, escapeHtml, true);
            html += edition.footer(theme, dateInfo, '', escapeHtml, '回复「点歌」，按提示提交歌名、歌手和点歌心意。');
            html += renderSignatureCard('Campus Radio', { subtitle: '校 园 广 播 站', stamp: '播音审签', kicker: 'OFFICIAL BROADCAST', desk: '点歌审核', nameFont: 'Georgia,Times New Roman,serif', nameSize: '32px', nameColor: '#28564f', stampColor: '#28564f' });
            html += renderSignatureCard(editor, { stamp: 'Editor', desk: 'from the desk of editor' });
            return edition.article(theme, header, html);
        }

        async function generateWeeklySongSchedule(weekOffset, options) {
            if (!canManageDailySongs) {
                showToast('仅超级管理员可使用推歌功能', 'warning');
                return;
            }
            var periodLabel = '本周';
            setStatus('正在读取本周审核歌单…', 'loading');
            var requestedTheme = previewThemeContext('weekly');
            var themeQuery = requestedTheme.mode === 'manual' ? '&theme_id=' + encodeURIComponent(requestedTheme.id) : '';
            var res = await apiFetch(API_BASE + '/weekly-song-schedule?week=current' + themeQuery);
            if (res.code !== 200 || !res.data) {
                var errorMessage = res.message || '获取' + periodLabel + '审核歌单失败';
                showMsg('previewMsg', '❌ ' + escapeHtml(errorMessage), 'error');
                setStatus('❌ ' + errorMessage, 'error');
                return;
            }
            var data = res.data;
            if (!Array.isArray(data.songs) || data.songs.length === 0) {
                var emptyMessage = periodLabel + '暂无审核通过的点歌';
                showMsg('previewMsg', 'ℹ️ ' + emptyMessage, 'info');
                setStatus('ℹ️ ' + emptyMessage);
                return;
            }
            applyServerPreviewTheme(data.theme, 'weekly', data.schedule_start || data.week_start);
            var content = buildWeeklySongScheduleHtml(data);
            var article = buildSyncedPreviewArticle({
                title: data.title,
                title_meta: data.title_meta,
                author: '校园墙',
                digest: data.digest,
                content_source_url: 'https://campus.example.com',
                show_cover_pic: 1,
                need_open_comment: 1,
                only_fans_can_comment: 0
            }, content, [], { date: data.schedule_start || '' });
            generatedArticles = [article];
            generatedDailySongIds = [];
            generatedPostIds = [];
            lastPreviewData = null;
            lastSongOnlyState = null;
            lastWeeklyScheduleData = data;
            document.getElementById('previewArea').innerHTML = article.content;
            updatePreviewArticleMeta(article, 'weekly-song');
            renderDailySongInlinePreview(article, 'weekly-song');
            if (options && options.openPreviewTab === true) switchTab('preview');
            showMsg('previewMsg', '✅ 已生成' + escapeHtml(data.period_label || periodLabel) + '审核通过歌单：' + escapeHtml(data.week_label || '') + '，共 ' + data.songs.length + ' 首；已在每日推歌页展开，预览即为同步正文。', 'success');
            setStatus('✅ ' + (data.period_label || periodLabel) + '审核通过歌单已生成（' + data.songs.length + ' 首）');
        }
        window.generateWeeklySongSchedule = generateWeeklySongSchedule;

        async function copyContent() {
            var previewArea = document.getElementById('previewArea');
            var content = previewArea.innerHTML;
            if (!content || previewArea.querySelector('.placeholder')) {
                showMsg('previewMsg', '请先生成图文预览', 'error');
                return;
            }

            var container = document.createElement('div');
            container.innerHTML = content;
            container.querySelectorAll('img[src^="/"]').forEach(function(image) { image.setAttribute('src', image.src); });
            container.style.position = 'fixed';
            container.style.left = '-9999px';
            container.style.top = '0';
            document.body.appendChild(container);

            try {
                var range = document.createRange();
                range.selectNodeContents(container);
                var selection = window.getSelection();
                selection.removeAllRanges();
                selection.addRange(range);
                var copied = document.execCommand('copy');
                selection.removeAllRanges();
                if (!copied) throw new Error('浏览器拒绝复制');
                showMsg('previewMsg', '✅ 内容已复制！请到公众号后台 → 新建图文 → Ctrl+V 粘贴', 'success');
                setStatus('✅ 内容已复制到剪贴板（带格式）');
            } catch (e) {
                showMsg('previewMsg', '复制失败，请使用"下载HTML"功能', 'error');
            } finally {
                document.body.removeChild(container);
            }
        }

        function downloadHTML() {
            var previewArea = document.getElementById('previewArea');
            var content = previewArea.innerHTML;
            if (!content || previewArea.querySelector('.placeholder')) {
                showMsg('previewMsg', '请先生成图文预览', 'error');
                return;
            }

            var fullHtml = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="https://campus.example.com/"><title>' + escapeHtml(previewArea.dataset.generatedTitle || '校园墙') + '</title></head><body style="margin:0;">' + content + '</body></html>';

            var blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = '校园精选_' + new Date().toISOString().slice(0, 10) + '.html';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            showMsg('previewMsg', '✅ HTML文件已下载，双击即可在浏览器中预览', 'success');
            setStatus('✅ HTML文件已下载');
        }

        document.getElementById('examCountdownMode').addEventListener('change', function () {
            if (lastPreviewData) generatePreview();
        });

        (function init() {
            if (window.parent !== window) {
                var parentRoot = window.parent.document.documentElement;
                function syncParentTheme() {
                    var theme = parentRoot.getAttribute('data-theme');
                    if (theme) document.documentElement.setAttribute('data-theme', theme);
                    else document.documentElement.removeAttribute('data-theme');
                }
                syncParentTheme();
                var observer = new MutationObserver(syncParentTheme);
                observer.observe(parentRoot, { attributes: true, attributeFilter: ['data-theme'] });
                window.addEventListener('pagehide', function(event) {
                    if (!event.persisted) observer.disconnect();
                });
            }

            var token = getToken();
            if (!token) {
                window.location.href = '/login?redirect=/admin/mp-draft';
                return;
            }

            apiFetch('/api/auth/me').then(function(res) {
                if (!res) {
                    return;
                }
                if (res.code === 401) {
                    window.location.href = '/login?redirect=/admin/mp-draft';
                    return;
                }
                if (res.code !== 200) {
                    showToast('权限校验失败：' + (res.message || '未知错误'), 'error');
                    return;
                }
                if (res.data.role !== 'super_admin') {
                    alert('公众号推送仅限最高管理员使用');
                    window.location.href = '/';
                    return;
                }
                canManageDailySongs = res.data.role === 'super_admin';
                applyDailySongPermissions();
                if (res.data && (res.data.role === 'admin' || res.data.role === 'super_admin')) {
                    currentAdminUser = {
                        username: res.data.username || '',
                        nickname: res.data.nickname || '',
                        role: res.data.role
                    };
                }
                loadHotPosts();
            }).catch(function() {
                showToast('网络错误，请稍后重试', 'error');
            });
        })();

        function formatSyncStatus(data) {
            var text = (data && data.msg) || '同步完成';
            var video = data && data.video;
            if (video && video.total > 0 && text.indexOf('视频成功') < 0) {
                text += '；视频成功 ' + (video.success || 0) + '/' + video.total;
                if (video.failed > 0) text += '，失败 ' + video.failed + '（正文已保留封面和观看入口）';
            }
            return text;
        }

        function hasUnconfirmedDailySongState(data) {
            return !!(data && ['draft_created_mark_failed', 'needs_review'].includes(data.sync_status));
        }

        var syncReviewJob = null;

        function showDailySongStateWarning(data) {
            syncReviewJob = data;
            var draftUrl = 'https://mp.weixin.qq.com/cgi-bin/appmsg?action=list&type=10';
            var message = '⚠️ ' + escapeHtml(formatSyncStatus(data)) +
                ' · <a href="' + draftUrl + '" target="_blank" rel="noopener" style="color:#C77900;font-weight:600;margin-left:6px;">📝 打开公众号后台确认草稿</a>';
            if (data.sync_id) {
                message += '<div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:8px">' +
                    '<input id="syncReviewMediaId" type="text" placeholder="已创建草稿的 media_id" aria-label="已创建草稿的 media_id" maxlength="256" style="min-width:0;flex:1;width:100%;padding:8px">' +
                    '<button type="button" data-action="resolve-sync-created">确认已有草稿，补写状态</button>';
                if (data.sync_status === 'needs_review') message += '<button type="button" data-action="resolve-sync-not-created">已核查，没有对应草稿</button>';
                message += '</div>';
            }
            showMsg('previewMsg', message, 'error', true);
            setStatus('⚠️ ' + formatSyncStatus(data));
        }

        async function resolveSyncReview(decision) {
            if (!syncReviewJob || !syncReviewJob.sync_id) return;
            var field = document.getElementById('syncReviewMediaId');
            var mediaId = field ? field.value.trim() : '';
            if (decision === 'created' && !mediaId) mediaId = syncReviewJob.media_id || '';
            if (decision === 'created' && !mediaId) { showToast('请填写已创建草稿的 media_id', 'info'); return; }
            if (decision === 'not_created' && !window.confirm('请先检查公众号草稿箱。确认没有对应草稿后，将解除此任务的同步限制；系统不会自动重发。')) return;
            var controls = document.querySelectorAll('[data-action^="resolve-sync-"]');
            controls.forEach(function(control) { control.disabled = true; });
            try {
                var result = await apiFetch(API_BASE + '/sync-review', {
                    method: 'POST', body: JSON.stringify({ sync_id: syncReviewJob.sync_id, decision: decision, media_id: mediaId, confirm_no_draft: decision === 'not_created' })
                });
                if (result.code !== 200) { showToast(result.message || '核对失败，请稍后重试', 'error'); return; }
                if (decision === 'created') {
                    var button = document.getElementById('btnSync');
                    button.disabled = true;
                    pollSyncStatus(syncReviewJob.sync_id, button, '同步到公众号', null);
                    showMsg('previewMsg', '已记录草稿，正在补写本地发布状态，请稍候。', 'info');
                } else {
                    showMsg('previewMsg', '已记录核查结果。需要时可重新点击同步，系统没有自动创建草稿。', 'info');
                    setStatus('已完成人工核查');
                }
            } catch (error) { showToast('核对请求失败，请稍后重试', 'error'); }
            finally { controls.forEach(function(control) { control.disabled = false; }); }
        }

        async function syncDraft() {
            if (lastPreviewData && (document.getElementById('previewArea').getAttribute('aria-busy') === 'true'
                || lastPreviewData.countdownMode !== document.querySelector('#examCountdownMode input:checked').value)) {
                showMsg('previewMsg', '请等待倒计时预览更新后再同步', 'error');
                return;
            }
            var inlinePanel = document.getElementById('dailySongInlinePreview');
            if (inlinePanel && inlinePanel.dataset.previewOnly === 'true' &&
                !(Array.isArray(generatedArticles) && isUsableGeneratedArticle(generatedArticles[0]))) {
                showToast('这是单首模板预览，请先点击“生成推歌预览”生成完整稿件后再同步', 'info');
                return;
            }
            var article = getArticleForSync();
            if (!article) {
                showMsg('previewMsg', '请先生成图文预览', 'error');
                return;
            }

            var btn = document.getElementById('btnSync');
            var originalText = btn.textContent;
            btn.disabled = true;
            btn.innerHTML = '<span class="loading"></span> 同步中...';
            setStatus('正在同步到公众号...', 'loading');
            var syncDailySongIds = generatedDailySongIds.slice();
            var syncPostIds = generatedPostIds.slice();

            var res;
            try {
                res = await apiFetch(API_BASE + '/sync-draft', {
                    method: 'POST',
                    body: JSON.stringify({
                        article: article,
                        dailySongIds: syncDailySongIds,
                        postIds: syncPostIds,
                        edition: generatedEditionMeta
                    })
                });
            } catch (error) {
                res = { code: 500, message: error.message || '网络错误' };
            }

            if ((res.code === 200 || res.code === 409) && res.data && res.data.processing) {
                var syncId = res.data.sync_id;
                setStatus('⏳ 图片/视频素材上传中（后台处理），请稍候...', 'loading');
                showMsg('previewMsg', res.code === 409 ? '⏳ 已接续正在处理的同步任务，请稍候...' : '⏳ 正在上传图片到微信CDN及视频永久素材，请稍候...', 'info');
                pollSyncStatus(syncId, btn, originalText, res.code === 409 ? null : syncDailySongIds);
            } else if (res.code === 409 && res.data && hasUnconfirmedDailySongState(res.data)) {
                btn.disabled = false;
                btn.innerHTML = originalText;
                showDailySongStateWarning(res.data);
            } else if (res.code === 200) {
                btn.disabled = false;
                btn.innerHTML = originalText;
                var draftUrl = 'https://mp.weixin.qq.com/cgi-bin/appmsg?action=list&type=10';
                var imgInfo = '';
                if (res.data) {
                    imgInfo = res.data.img_uploaded !== undefined ? ' (图片' + escapeHtml(String(res.data.img_uploaded)) + '/' + escapeHtml(String(res.data.img_count || 0)) + ')' : '';
                }
                showMsg('previewMsg', '✅ ' + escapeHtml(formatSyncStatus(res.data)) + imgInfo + ' · <a href="' + draftUrl + '" target="_blank" rel="noopener" style="color:#FF6B9D;font-weight:600;margin-left:6px;">📝 打开公众号后台查看</a>', 'success', true);
                setStatus('✅ ' + formatSyncStatus(res.data));
                if (!hasUnconfirmedDailySongState(res.data)) markSyncedSongsLocally(syncDailySongIds);
            } else {
                btn.disabled = false;
                btn.innerHTML = originalText;
                showMsg('previewMsg', '❌ 同步失败: ' + (res.message || '未知错误'), 'error');
                setStatus('❌ 同步失败');
            }
        }

        function pollSyncStatus(syncId, btn, originalText, syncDailySongIds) {
            var maxRetries = 60;
            var retryCount = 0;
            async function checkStatus() {
                retryCount++;
                if (retryCount > maxRetries) {
                    btn.disabled = false;
                    btn.innerHTML = originalText;
                    showMsg('previewMsg', '⚠️ 同步超时，请去公众号后台查看草稿是否已创建', 'error');
                    setStatus('⚠️ 同步超时');
                    return;
                }
                var sr;
                try {
                    sr = await apiFetch(API_BASE + '/sync-status?sync_id=' + encodeURIComponent(syncId));
                } catch (error) {
                    sr = { code: 500, message: error.message || '网络错误' };
                }
                if (sr.code === 404) {
                    btn.disabled = false;
                    btn.innerHTML = originalText;
                    showMsg('previewMsg', '⚠️ 同步任务状态已丢失，服务可能刚刚重启；请先到公众号草稿箱确认，未生成时再重新同步', 'error');
                    setStatus('⚠️ 同步状态丢失');
                    return;
                }
                if (sr.code !== 200) {
                    setStatus('⏳ 状态查询暂时失败，正在重试...', 'loading');
                    setTimeout(checkStatus, 3000);
                    return;
                }
                var status = sr.data.status;
                if (status === 'done') {
                    btn.disabled = false;
                    btn.innerHTML = originalText;
                    if (hasUnconfirmedDailySongState(sr.data)) {
                        showDailySongStateWarning(sr.data);
                    } else {
                        var draftUrl = 'https://mp.weixin.qq.com/cgi-bin/appmsg?action=list&type=10';
                        showMsg('previewMsg', '✅ ' + escapeHtml(formatSyncStatus(sr.data)) + ' · <a href="' + draftUrl + '" target="_blank" rel="noopener" style="color:#FF6B9D;font-weight:600;margin-left:6px;">📝 打开公众号后台查看</a>', 'success', true);
                        setStatus('✅ ' + formatSyncStatus(sr.data));
                        var completedSongIds = sr.data && Array.isArray(sr.data.daily_song_ids)
                            ? sr.data.daily_song_ids.slice()
                            : (Array.isArray(syncDailySongIds) ? syncDailySongIds.slice() : []);
                        markSyncedSongsLocally(completedSongIds);
                    }
                } else if (status === 'fail') {
                    btn.disabled = false;
                    btn.innerHTML = originalText;
                    if (hasUnconfirmedDailySongState(sr.data)) { showDailySongStateWarning(sr.data); return; }
                    showMsg('previewMsg', '❌ 同步失败: ' + formatSyncStatus(sr.data), 'error');
                    setStatus('❌ 同步失败: ' + formatSyncStatus(sr.data));
                } else {
                    setStatus('⏳ ' + sr.data.msg, 'loading');
                    setTimeout(checkStatus, 3000);
                }
            }
            setTimeout(checkStatus, 3000);
        }

        document.addEventListener('click', function (event) {
            var target = event.target && event.target.closest ? event.target.closest('[data-action]') : null;
            if (!target) return;
            var action = target.getAttribute('data-action');
            var index = Number(target.getAttribute('data-index'));
            var week = Number(target.getAttribute('data-week'));
            var openPreview = target.getAttribute('data-open-preview') === 'true';
            switch (action) {
                case 'switch-tab': switchTab(target.getAttribute('data-tab')); break;
                case 'open-daily': openDailySongTab(); break;
                case 'toggle-mp-theme': toggleMpWorkspaceTheme(); break;
                case 'set-preview-viewport': setPreviewViewport(target.getAttribute('data-viewport')); break;
                case 'reopen-post-selection': reopenPostSelection(); break;
                case 'load-hot-posts': if (target.tagName !== 'SELECT') loadHotPosts(); break;
                case 'select-top': selectTopN(Number(target.getAttribute('data-count'))); break;
                case 'load-weekly-star': loadWeeklyStar(target.getAttribute('data-period'), target); break;
                case 'load-today-history': loadTodayHistory(); break;
                case 'generate-song': generateSongOnly(openPreview ? { openPreviewTab: true } : undefined); break;
                case 'generate-weekly': generateWeeklySongSchedule(week, openPreview ? { openPreviewTab: true } : undefined); break;
                case 'sync-draft': syncDraft(); break;
                case 'resolve-sync-created': resolveSyncReview('created'); break;
                case 'resolve-sync-not-created': resolveSyncReview('not_created'); break;
                case 'generate-cover-prompt': generateCoverPrompt(target.getAttribute('data-type')); break;
                case 'copy-cover-prompt': copyCoverPrompt(target.getAttribute('data-target')); break;
                case 'toggle-daily-section': toggleDailySongSection(); break;
                case 'apply-template': applyTplToAll(target.getAttribute('data-template')); break;
                case 'load-daily-song-selector': loadDailySongSelector(); break;
                case 'toggle-manual-song-form': toggleManualSongForm(); break;
                case 'add-manual-song': addManualSong(); break;
                case 'jump-preview-tools': document.getElementById('previewTools').focus(); break;
                case 'toggle-preview-theme-menu': togglePreviewThemeMenu(); break;
                case 'set-preview-theme': setPreviewTheme(target.getAttribute('data-theme-id') || target.getAttribute('data-index')); break;
                case 'cycle-preview-theme': cyclePreviewTheme(); break;
                case 'restore-preview-theme-auto': restorePreviewThemeAuto(); break;
                case 'generate-preview': generatePreview(); break;
                case 'copy-content': copyContent(); break;
                case 'download-html': downloadHTML(); break;
                case 'generate-preview-from-posts': generatePreviewFromPosts(); break;
                case 'toggle-weekly-star': toggleWeeklyStarUser(Number(target.getAttribute('data-id'))); break;
                case 'toggle-song-editor': toggleDailySongEditor(index); break;
                case 'song-ai': generateSongIntro(index); break;
                case 'song-info': searchSongInfoInEditorFromList(index); break;
                case 'song-lyrics': searchLyricsInEditorFromList(index); break;
                case 'song-remove': removeManualSong(index); break;
                case 'song-preview-template': previewSongTpl(index); break;
                case 'copy-prompt':
                    var prompt = target.previousElementSibling;
                    if (prompt) navigator.clipboard.writeText(prompt.value || '').then(function () { showToast('已复制', 'success'); });
                    break;
                default: return;
            }
            if (target.tagName === 'BUTTON' || target.tagName === 'A') event.preventDefault();
        });

        document.addEventListener('change', function (event) {
            var target = event.target && event.target.closest ? event.target.closest('[data-action]') : null;
            if (!target) return;
            switch (target.getAttribute('data-action')) {
                case 'load-hot-posts': loadHotPosts(); break;
                case 'toggle-select-all': toggleSelectAll(target); break;
                case 'toggle-select-all-daily': toggleSelectAllDailySongs(target.checked); break;
                case 'toggle-row': toggleRowHighlight(target); updateSelectedCount(); break;
                case 'toggle-history-post': toggleHistoryPost(target, Number(target.value)); break;
                case 'daily-song-selected': updateSelectedSongs(); break;
                case 'song-template': updateSongTpl(Number(target.getAttribute('data-index')), target.value); break;
                case 'song-intro': updateSongIntro(Number(target.getAttribute('data-index')), target.value); break;
                case 'song-lyrics': updateSongLyrics(Number(target.getAttribute('data-index')), target.value); break;
                default: break;
            }
        });

        function syncMpThemeButton() {
            var btn = document.getElementById('mpThemeToggleBtn');
            if (!btn) return;
            var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
            btn.innerHTML = isDark ? '☀️ 浅色' : '🌙 深色';
            btn.title = isDark ? '切换为浅色手账模式' : '切换为深色模式';
        }

        function toggleMpWorkspaceTheme() {
            var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            var next = isDark ? 'light' : 'dark';
            if (window.CampusWallTheme && typeof window.CampusWallTheme.set === 'function') {
                window.CampusWallTheme.set(next);
            } else {
                if (next === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
                else document.documentElement.removeAttribute('data-theme');
            }
            syncMpThemeButton();
        }

        function setPreviewViewport(viewport) {
            var mode = viewport === 'wide' ? 'wide' : 'mobile';
            var frame = document.getElementById('mpPhoneFrame');
            if (frame) frame.setAttribute('data-viewport', mode);
            document.querySelectorAll('[data-action="set-preview-viewport"]').forEach(function(btn) {
                var active = btn.getAttribute('data-viewport') === mode;
                btn.classList.toggle('is-active', active);
                btn.setAttribute('aria-pressed', active ? 'true' : 'false');
            });
        }

        window.addEventListener('campuswall:theme', syncMpThemeButton);
        syncMpThemeButton();

        function handleWechatQrError(image) {
            if (!image || image.dataset.qrFallbackDone === 'true') return;
            image.dataset.qrFallbackDone = 'true';
            image.removeAttribute('src');
            image.alt = '二维码加载失败';
            image.style.background = '#FFD1E0';
            image.style.color = '#C44569';
            var fallback = document.createElement('div');
            fallback.className = 'mp-qr-fallback';
            fallback.innerHTML = '请搜索公众号<br><b>校园墙</b>';
            image.insertAdjacentElement('afterend', fallback);
        }

        document.addEventListener('error', function (event) {
            var image = event.target;
            if (image && image.matches && image.matches('img[data-wechat-qr]')) handleWechatQrError(image);
        }, true);
