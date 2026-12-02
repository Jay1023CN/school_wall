var currentUser = JSON.parse(localStorage.getItem('user') || sessionStorage.getItem('user') || 'null');
var selectedType = '';
var FEEDBACK_DRAFT_TTL = 24 * 60 * 60 * 1000;

function feedbackDraftKey() {
  var identity = currentUser && (currentUser.id || currentUser.username);
  return identity ? 'feedback_draft:' + String(identity) : '';
}

function feedbackForm() {
  return document.getElementById('feedbackFields');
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
    var typeInput = document.querySelector('input[name="type"][value="' + CSS.escape(draft.type || '') + '"]');
    if (typeInput) {
      typeInput.checked = true;
      selectedType = typeInput.value;
    }
  } catch (_) {}
}

function clearFeedbackDraft() {
  var key = feedbackDraftKey();
  if (key) localStorage.removeItem(key);
}

function setFeedbackResult(message, success) {
  var result = document.getElementById('feedbackResult');
  result.textContent = message;
  result.classList.toggle('is-success', Boolean(success));
}

async function submitFeedback(event) {
  event.preventDefault();
  if (!isLoggedIn()) {
    showToast('请先登录后再提交反馈', 'error');
    var returnPath = window.location.pathname + window.location.search + window.location.hash;
    setTimeout(function() {
      window.location.href = '/login?redirect=' + encodeURIComponent(returnPath);
    }, 900);
    return;
  }

  var form = feedbackForm();
  selectedType = form.elements.type.value;
  if (!form.reportValidity()) return;

  var title = document.getElementById('feedbackTitle').value.trim();
  var content = document.getElementById('feedbackContent').value.trim();
  var contact = document.getElementById('feedbackContact').value.trim();
  var button = document.getElementById('submitBtn');
  var label = button.querySelector('.submit-btn-label');
  button.disabled = true;
  label.textContent = '发送中…';
  setFeedbackResult('', false);

  try {
    var data = await authFetch('/api/feedback', {
      method: 'POST',
      body: JSON.stringify({ type: selectedType, title: title, content: content, contact: contact })
    });
    if (data.code !== 200) throw new Error(data.message || '提交失败');

    clearFeedbackDraft();
    form.reset();
    selectedType = '';
    label.textContent = '发送反馈';
    button.disabled = false;
    setFeedbackResult('反馈已收到，可在下方查看处理进度和回复。', true);
    loadHistory();
  } catch (err) {
    button.disabled = false;
    label.textContent = '发送反馈';
    setFeedbackResult(err.message || '网络错误，请稍后重试。', false);
  }
}

async function loadHistory() {
  var container = document.getElementById('historyList');
  try {
    var json = await authFetch('/api/feedback/my');
    if (json.code !== 200) {
      container.innerHTML = '<div class="history-empty">' + escapeHtml(json.message || '加载失败') + '</div>';
      return;
    }

    var data = json.data || [];
    if (!data.length) {
      container.innerHTML = '<div class="history-empty">暂无反馈记录</div>';
      return;
    }

    var statusMap = { pending: '待处理', processing: '处理中', resolved: '已处理', accepted: '已采纳', closed: '已关闭' };
    var typeMap = { suggest: '功能建议', bug: 'Bug 反馈', complaint: '内容投诉', other: '其他问题' };
    container.innerHTML = data.map(function(feedback) {
      var title = escapeHtml(feedback.title);
      var content = escapeHtml(feedback.content).replace(/\n/g, '<br>');
      var status = escapeHtml(statusMap[feedback.status] || feedback.status)
        + (feedback.contribution?.onWall ? ' · 已上墙' : '')
        + (feedback.status === 'accepted' && Number(feedback.reward_points_awarded) ? ' · +20 积分' : '');
      var reply = feedback.reply ? '<div class="history-item-reply">回复：' + escapeHtml(feedback.reply).replace(/\n/g, '<br>') + '</div>' : '';
      return '<article class="history-item"><div class="history-item-header"><span class="history-item-title">'
        + escapeHtml(typeMap[feedback.type] || '反馈') + ' · ' + title + '</span><span class="history-item-status">'
        + status + '</span></div><div class="history-item-content">' + content + '</div><div class="history-item-time">'
        + escapeHtml(new Date(feedback.created_at).toLocaleString()) + '</div>' + reply + '</article>';
    }).join('');
  } catch (err) {
    console.error('加载反馈历史失败:', err);
    container.innerHTML = '<div class="history-empty">网络错误，请刷新重试</div>';
  }
}

document.addEventListener('DOMContentLoaded', function() {
  var form = feedbackForm();
  form.addEventListener('submit', submitFeedback);
  form.addEventListener('input', saveFeedbackDraft);
  form.addEventListener('change', function(event) {
    if (event.target.name === 'type') selectedType = event.target.value;
    saveFeedbackDraft();
  });

  if (!isLoggedIn()) {
    document.getElementById('historyList').innerHTML = '<div class="history-empty">登录后可提交反馈并查看个人处理进度 · <a href="/login?redirect=%2Ffeedback%23myFeedback">去登录</a></div>';
    return;
  }

  restoreFeedbackDraft();
  loadHistory();
});
