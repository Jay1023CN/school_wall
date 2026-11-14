var currentUser = JSON.parse(localStorage.getItem('user') || sessionStorage.getItem('user') || 'null');
    let selectedType = '';
    const FEEDBACK_DRAFT_TTL = 24 * 60 * 60 * 1000;

    function feedbackDraftKey() {
      var identity = currentUser && (currentUser.id || currentUser.username);
      return identity ? 'feedback_draft:' + String(identity) : '';
    }

    function saveFeedbackDraft() {
      var key = feedbackDraftKey();
      if (!key) return;
      var draft = {
        type: selectedType,
        title: document.getElementById('feedbackTitle').value,
        content: document.getElementById('feedbackContent').value,
        contact: document.getElementById('feedbackContact').value,
        savedAt: Date.now()
      };
      if (!draft.type && !draft.title && !draft.content && !draft.contact) {
        localStorage.removeItem(key);
        return;
      }
      try { localStorage.setItem(key, JSON.stringify(draft)); } catch (_) {}
    }

    function restoreFeedbackDraft() {
      var key = feedbackDraftKey();
      if (!key) return;
      try {
        var draft = JSON.parse(localStorage.getItem(key) || 'null');
        if (!draft || Date.now() - Number(draft.savedAt || 0) > FEEDBACK_DRAFT_TTL) {
          localStorage.removeItem(key);
          return;
        }
        document.getElementById('feedbackTitle').value = draft.title || '';
        document.getElementById('feedbackContent').value = draft.content || '';
        document.getElementById('feedbackContact').value = draft.contact || '';
        if (draft.type) {
          var typeButton = document.querySelector('.type-item[data-type="' + CSS.escape(draft.type) + '"]');
          if (typeButton) selectType(typeButton);
        }
      } catch (_) {}
    }

    function clearFeedbackDraft() {
      var key = feedbackDraftKey();
      if (key) localStorage.removeItem(key);
    }

    window.selectType = function(el) {
      document.querySelectorAll('.type-item').forEach(item => {
        item.classList.remove('active');
        item.setAttribute('aria-pressed', 'false');
      });
      el.classList.add('active');
      el.setAttribute('aria-pressed', 'true');
      selectedType = el.dataset.type;
      saveFeedbackDraft();
    }

    async function submitFeedback() {
      if (!selectedType) {
        showToast('请选择反馈类型', 'error');
        return;
      }
      const title = document.getElementById('feedbackTitle').value.trim();
      const content = document.getElementById('feedbackContent').value.trim();
      const contact = document.getElementById('feedbackContact').value.trim();

      if (!title) {
        showToast('请输入标题', 'error');
        return;
      }
      if (!content) {
        showToast('请输入详细内容', 'error');
        return;
      }

      const btn = document.getElementById('submitBtn');
      const btnLabel = btn.querySelector('.submit-btn-label');
      btn.disabled = true;
      if (btnLabel) btnLabel.textContent = '提交中...'; else btn.textContent = '提交中...';

      try {
        const data = await authFetch('/api/feedback', {
          method: 'POST',
          body: JSON.stringify({ type: selectedType, title, content, contact })
        });

        if (data.code === 200) {
          clearFeedbackDraft();
          document.getElementById('feedbackForm').innerHTML = '<div class="success-msg"><div class="success-icon">✅</div><h2>反馈提交成功</h2><p>感谢你的反馈！如果建议被采纳，我们会奖励你 20 积分。</p><a href="/profile" class="success-back-link">返回个人主页</a></div>';
        } else {
          showToast(data.message || '提交失败', 'error');
          btn.disabled = false;
          if (btnLabel) btnLabel.textContent = '提交反馈'; else btn.textContent = '提交反馈';
        }
      } catch (err) {
        showToast('网络错误', 'error');
        btn.disabled = false;
        if (btnLabel) btnLabel.textContent = '提交反馈'; else btn.textContent = '提交反馈';
      }
    }

    async function loadHistory() {
      try {
        const json = await authFetch('/api/feedback/my');
        const container = document.getElementById('historyList');

        if (json.code === 200) {
          const data = json.data || [];
          if (data.length > 0) {
            const statusMap = { pending: '待处理', processing: '处理中', resolved: '已处理', accepted: '已采纳 · +20积分', closed: '已关闭' };
            const typeMap = { suggest: '💡', bug: '🐛', complaint: '📢', other: '⚡' };

            container.innerHTML = data.map(f => {
              const statusColor = { pending: '#F59E0B', processing: '#3B82F6', resolved: '#10B981', accepted: '#7C3AED', closed: '#999' }[f.status] || '#999';
              const title = escapeHtml(f.title);
              const content = escapeHtml(f.content).replace(/\n/g, '<br>');
              const status = escapeHtml(statusMap[f.status] || f.status);
              const reply = f.reply ? '<div style="margin-top:8px;padding:8px;background:#dcfce7;border-radius:6px;color:#166534;font-size:0.85rem;">📌 回复：' + escapeHtml(f.reply).replace(/\n/g, '<br>') + '</div>' : '';
              return '<div class="history-item"><div class="history-item-header"><span class="history-item-title">' + (typeMap[f.type] || '📝') + ' ' + title + '</span><span class="history-item-status" style="background:' + statusColor + ';color:white;">' + status + '</span></div><div class="history-item-content">' + content + '</div><div class="history-item-time">' + escapeHtml(new Date(f.created_at).toLocaleString()) + '</div>' + reply + '</div>';
            }).join('');
          } else {
            container.innerHTML = '<div class="history-empty">暂无反馈记录</div>';
          }
        } else {
          container.innerHTML = '<div class="history-empty">' + escapeHtml(json.message || '加载失败') + '</div>';
        }
      } catch (err) {
        console.error('加载反馈历史失败:', err);
        document.getElementById('historyList').innerHTML = '<div class="history-empty">网络错误，请刷新重试</div>';
      }
    }

    document.addEventListener('DOMContentLoaded', function() {
      if (!isLoggedIn()) {
        showToast('请先登录', 'error');
        var returnPath = window.location.pathname + window.location.search + window.location.hash;
        setTimeout(() => window.location.href = '/login?redirect=' + encodeURIComponent(returnPath), 1000);
        return;
      }
      restoreFeedbackDraft();
      document.querySelectorAll('#feedbackTitle, #feedbackContent, #feedbackContact').forEach(function(el) {
        el.addEventListener('input', saveFeedbackDraft);
      });
      loadHistory();

      var isQQBrowser = /qq/i.test(navigator.userAgent) || /mqqbrowser/i.test(navigator.userAgent);
      if (isQQBrowser) {
        document.querySelectorAll('#feedbackTitle, #feedbackContent, #feedbackContact').forEach(function(el) {
          el.addEventListener('focus', function() {
            setTimeout(function() {
              el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 400);
          });
        });
        if (window.visualViewport) {
          window.visualViewport.addEventListener('resize', function() {
            var activeEl = document.activeElement;
            if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
              setTimeout(function() {
                activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }, 200);
            }
          });
        }
      }
    });
