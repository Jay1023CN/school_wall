(function() {
  'use strict';
  var labels = { found: '已找到', returned: '已归还', solved: '已解决' };
  var choices = { help: ['solved'], lost_found: ['found', 'returned'] };

  function supports(category) {
    return Object.prototype.hasOwnProperty.call(choices, category);
  }
  function outcome(post) {
    return supports(post.category) && choices[post.category].indexOf(post.resolution_outcome) !== -1
      ? post.resolution_outcome : 'open';
  }
  function badge(post) {
    if (!supports(post.category)) return '';
    var state = outcome(post);
    return '<span class="post-resolution-badge' + (state === 'open' ? ' is-open' : '') + '">' +
      (state === 'open' ? '<span aria-hidden="true">○</span> 进行中' : '<span aria-hidden="true">✓</span> ' + labels[state]) + '</span>';
  }
  function panel(post) {
    if (!supports(post.category) || (post.status && post.status !== 'approved')) return '';
    var state = outcome(post);
    var owner = post.can_manage_resolution === true;
    var controls = '';
    if (owner) {
      var options = state === 'open' ? choices[post.category] : ['open'];
      controls = '<div class="post-resolution-actions">' + options.map(function(value) {
        return '<button type="button" class="post-resolution-button" data-outcome="' + value + '">' +
          (value === 'open' ? '恢复为进行中' : '标记' + labels[value]) + '</button>';
      }).join('') +
        (state !== 'open' ? '<button type="button" class="post-resolution-followup">补一句后续</button>' : '') +
        '</div>';
    }
    var hint = state === 'open'
      ? (owner ? '事情有了结果，回来标记一下，让大家知道。' : '这件事还在进行中，有线索可以在下面留言。')
      : (owner ? '愿意的话，可以在评论里补一句后续。点错了也可以恢复。' : '作者已经标记了结果，原帖和讨论会继续保留。');
    return '<section class="post-resolution-panel" aria-label="事情进展">' +
      '<div class="post-resolution-heading"><strong>事情进展</strong>' + badge(post) + '</div>' +
      '<p class="post-resolution-hint">' + hint + '</p>' + controls +
      '<p class="post-resolution-message" role="status" aria-live="polite"></p></section>';
  }
  function bind(post, onChange) {
    var element = document.querySelector('.post-resolution-panel');
    if (!element || !post.can_manage_resolution) return;
    var saving = false;
    element.addEventListener('click', async function(event) {
      var followup = event.target.closest('.post-resolution-followup');
      if (followup) {
        var input = document.getElementById('commentInput');
        if (!input) return;
        if (typeof window.cancelReply === 'function') window.cancelReply();
        var anonymous = document.getElementById('commentAnonymous');
        var option = document.getElementById('commentAnonymousOption');
        if (post.is_anonymous && anonymous && option && getComputedStyle(option).display !== 'none') {
          anonymous.checked = true;
        } else if (post.is_anonymous) {
          showToast('这条帖子是匿名发布的，当前评论会显示昵称。');
        }
        input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        input.focus({ preventScroll: true });
        return;
      }
      var button = event.target.closest('[data-outcome]');
      if (!button || saving) return;
      saving = true;
      var message = element.querySelector('.post-resolution-message');
      message.textContent = '正在保存…';
      element.querySelectorAll('button').forEach(function(item) { item.disabled = true; });
      try {
        var data = await authFetch('/api/posts/' + encodeURIComponent(post.id) + '/resolution', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ outcome: button.dataset.outcome, expected_outcome: outcome(post) })
        });
        if (!data || data.code !== 200) throw new Error(data && data.message || '结果暂时无法保存，请重试');
        post.resolution_outcome = data.data.resolution_outcome;
        post.resolved_at = data.data.resolved_at;
        element.outerHTML = panel(post);
        bind(post, onChange);
        if (onChange) onChange(post);
        var nextPanel = document.querySelector('.post-resolution-panel');
        if (nextPanel) {
          nextPanel.querySelector('.post-resolution-message').textContent = data.message || '已保存';
          var nextButton = nextPanel.querySelector('button');
          if (nextButton) nextButton.focus({ preventScroll: true });
        }
      } catch (error) {
        message.textContent = error.message || '网络不稳定，请稍后重试';
        element.querySelectorAll('button').forEach(function(item) { item.disabled = false; });
      } finally {
        saving = false;
      }
    });
  }
  window.PostResolution = { supports: supports, badge: badge, panel: panel, bind: bind };
})();
