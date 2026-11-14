(function (window) {
    'use strict';

    function createAdminOperationsPanel(dependencies) {
        const authFetch = dependencies.authFetch;
        const showToast = dependencies.showToast;

        async function loadDeploymentStatus(showFeedback) {
            const stateEl = document.getElementById('deployment-state');
            const revisionEl = document.getElementById('deployment-revision');
            const detailEl = document.getElementById('deployment-version-detail');
            const refreshBtn = document.getElementById('deployment-refresh-btn');
            if (!stateEl || !revisionEl || !detailEl) return;
            if (refreshBtn) refreshBtn.disabled = true;
            stateEl.textContent = '读取中';
            stateEl.className = 'tag tag-default';
            try {
                const response = await authFetch('/api/admin/deployment-status?ts=' + Date.now());
                if (!response) throw new Error('请求失败');
                const json = await response.json();
                if (json.code !== 200) throw new Error(json.message || '读取失败');
                const data = json.data || {};
                const stateMap = {
                    starting: { text: '准备部署', className: 'tag tag-blue' },
                    success: { text: '部署成功', className: 'tag tag-green' },
                    running: { text: '部署中', className: 'tag tag-blue' },
                    failed: { text: '部署失败', className: 'tag tag-red' },
                    unknown: { text: '暂无记录', className: 'tag tag-default' }
                };
                const display = stateMap[data.state] || stateMap.unknown;
                stateEl.textContent = display.text;
                stateEl.className = display.className;
                revisionEl.textContent = data.revision ? data.revision.slice(0, 12) : '--';
                revisionEl.title = data.revision || '';
                let updatedText = '暂无部署时间';
                if (data.updatedAt) {
                    const parsed = new Date(data.updatedAt);
                    if (!Number.isNaN(parsed.getTime())) updatedText = parsed.toLocaleString('zh-CN', { hour12: false });
                }
                detailEl.textContent = '应用版本 ' + (data.appVersion || '--') + ' · 最近更新 ' + updatedText + (data.exitCode === null || data.exitCode === undefined ? '' : ' · 退出码 ' + data.exitCode);
                if (showFeedback) showToast('部署状态已刷新', 'success');
            } catch (error) {
                stateEl.textContent = '读取失败';
                stateEl.className = 'tag tag-red';
                revisionEl.textContent = '--';
                detailEl.textContent = error.message || '部署状态读取失败';
                if (showFeedback) showToast('部署状态读取失败', 'error');
            } finally {
                if (refreshBtn) refreshBtn.disabled = false;
            }
        }

        function formatAdminReleaseDate(value) {
            var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
            if (!match) return '';
            return Number(match[2]) + '月' + Number(match[3]) + '日';
        }

        function renderAdminReleaseNotes(notes) {
            var container = document.getElementById('admin-release-notes');
            if (!container) return;
            container.textContent = '';

            if (!notes.length) {
                var empty = document.createElement('div');
                empty.className = 'admin-release-notes-empty';
                empty.textContent = '暂时还没有更新记录。';
                container.appendChild(empty);
                return;
            }

            function createAdminReleaseNote(note) {
                var item = document.createElement('article');
                item.className = 'admin-release-note';

                var header = document.createElement('div');
                header.className = 'admin-release-note-header';
                var title = document.createElement('h3');
                title.className = 'admin-release-note-title';
                title.textContent = note.title;
                var date = document.createElement('time');
                date.className = 'admin-release-note-date';
                date.dateTime = note.published_at;
                date.textContent = formatAdminReleaseDate(note.published_at);
                header.appendChild(title);
                header.appendChild(date);

                var summary = document.createElement('p');
                summary.className = 'admin-release-note-summary';
                summary.textContent = note.summary;

                var changes = document.createElement('ul');
                changes.className = 'admin-release-note-changes';
                note.changes.forEach(function(change) {
                    var changeItem = document.createElement('li');
                    changeItem.textContent = change;
                    changes.appendChild(changeItem);
                });

                item.appendChild(header);
                item.appendChild(summary);
                item.appendChild(changes);
                return item;
            }

            container.appendChild(createAdminReleaseNote(notes[0]));
            if (notes.length > 1) {
                var older = document.createElement('details');
                older.className = 'admin-release-notes-more';
                var olderSummary = document.createElement('summary');
                olderSummary.textContent = '查看更早的 ' + (notes.length - 1) + ' 条更新';
                older.appendChild(olderSummary);
                notes.slice(1).forEach(function(note) {
                    older.appendChild(createAdminReleaseNote(note));
                });
                container.appendChild(older);
            }
        }

        async function loadAdminReleaseNotes(showFeedback) {
            var container = document.getElementById('admin-release-notes');
            var refreshBtn = document.getElementById('admin-release-notes-refresh-btn');
            if (!container) return;
            if (refreshBtn) refreshBtn.disabled = true;
            try {
                var response = await authFetch('/api/admin/release-notes?ts=' + Date.now());
                if (!response) throw new Error('请求失败');
                var json = await response.json();
                if (json.code !== 200) throw new Error(json.message || '读取失败');
                var notes = json.data && Array.isArray(json.data.notes)
                    ? json.data.notes.filter(function(note) {
                        return note && typeof note.title === 'string' && typeof note.summary === 'string' && Array.isArray(note.changes);
                    })
                    : [];
                renderAdminReleaseNotes(notes);
                if (showFeedback) showToast('更新记录已刷新', 'success');
            } catch (error) {
                container.textContent = '';
                var message = document.createElement('div');
                message.className = 'admin-release-notes-empty';
                message.textContent = error.message || '更新记录读取失败';
                container.appendChild(message);
                if (showFeedback) showToast('更新记录读取失败', 'error');
            } finally {
                if (refreshBtn) refreshBtn.disabled = false;
            }
        }

        return { loadDeploymentStatus, loadAdminReleaseNotes };
    }

    window.createAdminOperationsPanel = createAdminOperationsPanel;
}(window));
