
function renderBookmarkIcon(active) {
  return '<svg class="ui-action-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4-7 4V4.5a1 1 0 0 1 1-1Z"' + (active ? ' fill="currentColor"' : '') + '></path></svg>';
}

window.recordPostView = function(postId) {
  var key = 'viewed_' + postId;
  var lastView = localStorage.getItem(key);
  var now = Date.now();

  if (lastView && (now - parseInt(lastView)) < 60000) {
    return;
  }

  localStorage.setItem(key, now);
  fetch('/api/posts/' + postId + '/view', {
    method: 'POST',
    credentials: 'include'
  }).catch(function() {});
};

function setDetailNoindex(enabled) {
  var tag = document.querySelector('meta[name="robots"][data-detail-noindex]');
  if (enabled && !tag) {
    tag = document.createElement('meta');
    tag.name = 'robots';
    tag.content = 'noindex, nofollow';
    tag.setAttribute('data-detail-noindex', '');
    document.head.appendChild(tag);
  } else if (!enabled && tag) tag.remove();
}

function updatePostMetaTags(post) {
  setDetailNoindex(post.status !== 'approved');
  var title = post.title || '帖子详情';
  var content = (post.content || '').replace(/<[^>]+>/g, '').trim();
  var desc = content.length > 120 ? content.substring(0, 120) + '...' : content;
  if (!desc) desc = '查看校园墙上的帖子详情';
  document.title = title + ' - 校园墙';
  var metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) metaDesc.setAttribute('content', desc);
  var metaKeywords = document.querySelector('meta[name="keywords"]');
  if (metaKeywords) metaKeywords.setAttribute('content', title + ',示例学校,校园墙,校园社区');
  var ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute('content', title + ' - 校园墙');
  var ogDesc = document.querySelector('meta[property="og:description"]');
  if (ogDesc) ogDesc.setAttribute('content', desc);
  if (post.status === 'approved' && /^\d+$/.test(String(post.id))) {
    var url = window.location.origin + '/post/' + Number(post.id);
    var canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      canonical.setAttribute('href', url);
      document.head.appendChild(canonical);
    }
    var ogUrl = document.querySelector('meta[property="og:url"]');
    if (!ogUrl) {
      ogUrl = document.createElement('meta');
      ogUrl.setAttribute('property', 'og:url');
      ogUrl.setAttribute('content', canonical.href);
      document.head.appendChild(ogUrl);
    }
  }
}


var postId = null;
var lastLikeTime = 0;
window.__detailMentionInputBound = true;

document.addEventListener('click', async function(e) {
  var btn = e.target.closest('#btnLike');
  if (!btn || !document.getElementById('postDetail')) return;
  if (!requireLogin()) return;
  var now = Date.now();
  if (now - lastLikeTime < 800) return;
  lastLikeTime = now;
  try {
    var data = await authFetch('/api/posts/' + postId + '/like', { method: 'POST' });
    if (data.code === 200 && data.data && data.data.liked !== undefined) {
      var icon = btn.querySelector('.action-icon');
      var count = btn.querySelector('span:last-child');
      if (data.data.liked) {
        btn.classList.add('liked');
        icon.textContent = '❤️';
        if (data.data.likes_count !== undefined) count.textContent = data.data.likes_count;
        btn.classList.add('like-animate');
        setTimeout(function() { btn.classList.remove('like-animate'); }, 400);
        cacheLikeStatus(postId, true);
        addCurrentUserToLikesList();
      } else {
        btn.classList.remove('liked');
        icon.textContent = '🤍';
        if (data.data.likes_count !== undefined) count.textContent = data.data.likes_count;
        cacheLikeStatus(postId, false);
        removeCurrentUserFromLikesList();
      }
    } else {
      showToast(data.message || '操作失败', 'error');
    }
  } catch (err) {
    console.error('点赞失败:', err);
    showToast('操作失败', 'error');
  }
});

function addCurrentUserToLikesList() {
  var likesList = document.querySelector('.likes-list');
  var user = JSON.parse(localStorage.getItem('user') || sessionStorage.getItem('user') || 'null');
  if (!user) return;

  if (likesList) {
    var firstLink = likesList.querySelector('.like-user, .likes-text');
    if (firstLink) {
      var userName = escapeHtml(user.nickname || user.username || '用户');
      var newHtml = '、<span class="like-user user-card-trigger" data-user-id="' + user.id + '" style="cursor:pointer;">' + userName + '</span>';
      firstLink.insertAdjacentHTML('beforeend', newHtml);
    }
  } else {
    var detailActions = document.querySelector('.detail-actions');
    if (!detailActions) return;
    var userName = escapeHtml(user.nickname || user.username || '用户');
    var html = '<div class="likes-list"><span class="likes-text">❤️ <span class="like-user user-card-trigger" data-user-id="' + user.id + '" style="cursor:pointer;">' + userName + '</span></span></div>';
    detailActions.insertAdjacentHTML('afterend', html);
  }
}

function removeCurrentUserFromLikesList() {
  var likesList = document.querySelector('.likes-list');
  if (!likesList) return;
  var user = JSON.parse(localStorage.getItem('user') || sessionStorage.getItem('user') || 'null');
  if (!user) return;

  var userSpans = likesList.querySelectorAll('.like-user');
  var found = false;
  userSpans.forEach(function(span) {
    if (span.getAttribute('data-user-id') == user.id) {
      var prev = span.previousSibling;
      if (prev && prev.nodeType === 3 && prev.textContent.trim() === '、') {
        prev.remove();
      }
      span.remove();
      found = true;
    }
  });

  var remaining = likesList.querySelectorAll('.like-user');
  if (remaining.length === 0) {
    likesList.remove();
  }
}

document.addEventListener('click', function(e) {
  var btn = e.target.closest('#btnFavorite');
  if (btn && document.getElementById('postDetail')) {
    handleFavorite(btn);
  }
});



async function handleFavorite(btn) {
  if (!requireLogin()) return;

  var data = await authFetch('/api/posts/' + postId + '/favorite', { method: 'POST' });
  if (data.code === 200) {
    var icon = btn.querySelector('.action-icon');
    if (data.data.favorited) {
      btn.classList.add('favorited');
      if (icon) icon.innerHTML = renderBookmarkIcon(true);
    } else {
      btn.classList.remove('favorited');
      if (icon) icon.innerHTML = renderBookmarkIcon(false);
    }
  } else {
    showToast(data.message || '操作失败', 'error');
  }
}

document.addEventListener('DOMContentLoaded', function() {

  updateNavbar();

  var pathMatch = window.location.pathname.match(/^\/post\/(\d+)\/?$/);
  var legacyId = /^\/post-detail(?:\.html)?\/?$/.test(window.location.pathname)
    ? new URLSearchParams(window.location.search).get('id') : null;
  var requestedId = pathMatch ? pathMatch[1] : legacyId;
  var numericId = /^\d+$/.test(String(requestedId || '')) ? Number(requestedId) : NaN;
  postId = Number.isSafeInteger(numericId) && numericId > 0 ? String(numericId) : null;
  var postData = null;
  var isSubmittingComment = false;
  var commentDraftOwner = (getCurrentUser() || {}).id || 'guest';
  var commentDraftKey = 'comment_draft:' + commentDraftOwner + ':' + postId;
  var guestCommentDraftKey = 'comment_draft:guest:' + postId;
  function saveCommentDraft() {
    var input = document.getElementById('commentInput');
    if (!input) return;
    try {
      if (!input.value) sessionStorage.removeItem(commentDraftKey);
      else sessionStorage.setItem(commentDraftKey, JSON.stringify({ content: input.value, savedAt: Date.now() }));
    } catch (_) {}
  }
  var draftInput = document.getElementById('commentInput');
  if (draftInput) {
    try {
      var savedDraft = JSON.parse(sessionStorage.getItem(commentDraftKey) || sessionStorage.getItem(guestCommentDraftKey) || 'null');
      if (savedDraft && Date.now() - savedDraft.savedAt < 24 * 60 * 60 * 1000) {
        draftInput.value = String(savedDraft.content || '').slice(0, 500);
        saveCommentDraft();
      }
      if (commentDraftOwner !== 'guest') sessionStorage.removeItem(guestCommentDraftKey);
    } catch (_) {}
    draftInput.addEventListener('input', saveCommentDraft);
    window.addEventListener('pagehide', saveCommentDraft);
  }

  if (!postId) {
    showToast('帖子不存在', 'error');
    window.location.href = '/';
    return;
  }

  var commentAnonymousOption = document.getElementById('commentAnonymousOption');
  (window.CampusWallThemeSettings ? window.CampusWallThemeSettings() : authFetch('/api/site-info')).then(function(settings) {
    var allowed = !!(settings && (settings.anon_comment || (settings.data && settings.data.anon_comment)));
    if (commentAnonymousOption) commentAnonymousOption.style.display = allowed ? 'flex' : 'none';
    if (!allowed) {
      var anonymousCheckbox = document.getElementById('commentAnonymous');
      if (anonymousCheckbox) anonymousCheckbox.checked = false;
    }
  }).catch(function() {
  });

  loadPostDetail();

  recordPostView(postId);

  async function loadPostDetail() {
    var detailEl = document.getElementById('postDetail');
    if (detailEl) {
      detailEl.innerHTML = '<div class="detail-state detail-state-loading" role="status" aria-live="polite"><span class="loading-spinner" aria-hidden="true"></span><p>加载中...</p></div>';
    }

    try {
      var data = await authFetch('/api/posts/' + postId);
      if (data.code === 200) {
        postData = data.data;
        postData.comments = Array.isArray(postData.comments) ? postData.comments : [];
        postData.comments_count = postData.comments.length;
        updatePostMetaTags(postData);
        renderPostDetail(postData);
        renderComments(postData.comments, postData.comments_count);
      } else {
        showToast(data.message || '加载失败', 'error');
        renderDetailError(data.message || '帖子暂时无法加载');
      }
    } catch (err) {
      console.error('加载帖子详情失败:', err);
      showToast('网络错误，请稍后重试', 'error');
      renderDetailError('网络不稳定，请稍后重试');
    }
  }

  function renderDetailError(message) {
    setDetailNoindex(true);
    var detailEl = document.getElementById('postDetail');
    if (!detailEl) return;
    detailEl.innerHTML = '<div class="detail-state detail-state-error" role="alert">' +
      '<div class="detail-state-icon" aria-hidden="true">⚠️</div>' +
      '<p>' + escapeHtml(message || '帖子暂时无法加载') + '</p>' +
      '<button type="button" class="detail-state-retry" onclick="window.retryPostDetail()">重新加载</button>' +
    '</div>';
  }

  window.retryPostDetail = loadPostDetail;

  function renderPostDetail(post) {
    var detailEl = document.getElementById('postDetail');
    if (!detailEl) return;

    var authorName = post.is_anonymous ? '匿名用户' : (post.author_name || '未知用户');
    var authorAvatar = post.is_anonymous ? '/uploads/avatars/default.png' : (post.author_avatar || '/uploads/avatars/default.png');
    
    var roleLabel = '';
    if (!post.is_anonymous && post.author_role) {
      var roleMap = {
        'super_admin': { text: '👑 超级管理员', class: 'role-badge role-super-admin' },
        'admin': { text: '🛡️ 管理员', class: 'role-badge role-admin' },
        'reviewer': { text: '✅ 审核员', class: 'role-badge role-reviewer' },
        'radio_admin': { text: '📻 广播管理员', class: 'role-badge role-radio-admin' }
      };
      var roleInfo = roleMap[post.author_role];
      if (roleInfo) {
        roleLabel = '<span class="' + roleInfo.class + '">' + roleInfo.text + '</span>';
      }
    }

    var titlesHtml = '';
    if (!post.is_anonymous && post.author_titles && post.author_titles.length > 0) {
      titlesHtml = post.author_titles.map(function(t) {
        var safeColor = t.title_color || '#FF6B9D';
        var safeBg = t.title_bg || 'rgba(255,107,157,0.1)';
        var safeIcon = t.icon || '⭐';
        var safeName = escapeHtml(t.title_name);
        return '<span class="title-badge" style="display:inline-block;padding:2px 8px;border-radius:12px;font-size:0.7rem;font-weight:600;background:' + safeBg + ';color:' + safeColor + ';margin-right:4px;white-space:nowrap;">' + safeIcon + ' ' + safeName + '</span>';
      }).join('');
    }

    var images = post.images || [];
    if (typeof images === 'string') {
      try {
        images = JSON.parse(images);
      } catch (e) {
        images = [];
      }
    }

    var cachedLikeStatus = getCachedLikeStatus(post.id);
    var isLiked = cachedLikeStatus !== null ? cachedLikeStatus : (post.is_liked || false);
    var isFavorited = post.is_favorited || false;

    var titleHtml = post.title ? '<h1 class="detail-title">' + escapeHtml(post.title) + '</h1>' : '';

    var contentHtml = convertContentWithLinks(post.content || '');

    var imagesHtml = '';
    if (images.length > 0) {
      imagesHtml = '<div class="detail-images' + (images.length === 1 ? ' image-count-1' : '') + '">';
      images.forEach(function(img) {
        imagesHtml += '<img class="detail-image" src="' + escapeHtml(img) + '" onclick="previewDetailImage(\'' + escapeHtml(img).replace(/'/g, "\\'") + '\')" loading="lazy">';
      });
      imagesHtml += '</div>';
    }

    var videoHtml = '';
    if (post.video_url && /^\/uploads\/videos\/video_[A-Za-z0-9_-]+\.(?:mp4|webm|ogv)$/i.test(post.video_url)) {
      var posterAttr = post.video_poster && /^\/uploads\/posts\/post_[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|gif|webp)$/i.test(post.video_poster)
        ? ' poster="' + escapeHtml(post.video_poster) + '"'
        : '';
      videoHtml = '<div class="detail-video-wrap"><video class="detail-video" controls preload="metadata" playsinline' + posterAttr + ' src="' + escapeHtml(post.video_url) + '"></video></div>';
    }

    var currentUser = getCurrentUser();
    var isOwner = currentUser && (post.actual_user_id === currentUser.id || post.actual_user_id === currentUser._id);

    var actionBtnHtml = '';
    if (isOwner) {
      actionBtnHtml = 
        '<button class="btn btn-ghost" onclick="window.location.href=\'/edit-post/' + postId + '\'" style="margin-left:auto;color:#3B82F6;">编辑</button>' +
        '<button class="btn btn-ghost" onclick="window.handleDeletePost()" style="color:#F87171;">删除</button>';
    }

    var authorCardClass = (!post.is_anonymous && post.author_id) ? ' user-card-trigger' : '';
    var authorCardAttr = (!post.is_anonymous && post.author_id) ? ' data-user-id="' + post.author_id + '" style="cursor:pointer;"' : '';
    
    var reviewNotice = post.status && post.status !== 'approved'
      ? '<aside class="detail-review-notice" role="status"><strong>' + (post.status === 'rejected' ? '帖子未通过审核' : '帖子正在等待审核') + '</strong><p>' + escapeHtml(post.reject_reason || (post.status === 'rejected' ? '暂未提供具体理由，可修改后重新提交。' : '当前仅你和有权限的管理员可查看。')) + '</p></aside>'
      : '';
    var commentComposer = document.querySelector('.comment-input-wrapper');
    if (commentComposer) commentComposer.hidden = !!reviewNotice;
    detailEl.innerHTML =
      reviewNotice + titleHtml +
      '<div class="detail-author">' +
        '<img class="author-avatar' + authorCardClass + '"' + authorCardAttr + ' src="' + escapeHtml(authorAvatar) + '">' +
        '<div class="author-info">' +
          '<span class="author-name' + authorCardClass + '"' + authorCardAttr + '>' + escapeHtml(authorName) + ' ' + roleLabel + ' ' + titlesHtml + '</span>' +
          '<span class="post-time">' + (post.time_ago || '') + (post.ip_region ? ' · 📍' + escapeHtml(post.ip_region) : '') + '</span>' +
        '</div>' +
        actionBtnHtml +
      '</div>' +
      '<div class="detail-content">' + contentHtml + '</div>' +
      imagesHtml + videoHtml + window.PostResolution.panel(post) +
  '<div class="detail-actions">' +
    '<button class="action-btn ' + (isLiked ? 'liked' : '') + '" id="btnLike">' +
      '<span class="action-icon">' + (isLiked ? '❤️' : '🤍') + '</span>' +
      '<span class="action-count">' + (post.likes_count || 0) + '</span>' +
    '</button>' +
        '<button class="action-btn" id="btnComment" onclick="event.stopPropagation();document.getElementById(\'commentInput\').focus()">' +
          '<span class="action-icon">💬</span>' +
          '<span class="action-count">' + (post.comments_count || 0) + '</span>' +
        '</button>' +
        '<button class="action-btn" id="btnViews">' +
          '<span class="action-icon">👁️</span>' +
          '<span class="action-count">' + (post.views || 0) + '</span>' +
        '</button>' +
        '<button class="action-btn ' + (isFavorited ? 'favorited' : '') + '" id="btnFavorite">' +
          '<span class="action-icon">' + renderBookmarkIcon(!!isFavorited) + '</span>' +
          '<span class="action-count"></span>' +
        '</button>' +
      '</div>';

    window.PostResolution.bind(post);
    renderLikesList(post.likes_list, post.is_liked);

    if (post.poll_options && post.poll_options.length > 0) {
      renderPollSection(post.poll_options, post.poll_total, post.poll_user_votes || [], post.poll_type);
    }
  }

  function renderPollSection(options, total, userVotes, pollType) {
    var pollContainer = document.createElement('div');
    pollContainer.className = 'poll-section';
    var hasVoted = userVotes && userVotes.length > 0;
    pollContainer.innerHTML = '<div class="poll-header">📊 投票 <span class="poll-total">' + total + ' 人参与</span></div>' +
      '<div class="poll-list">' +
        options.map(function(opt) {
          var pct = total > 0 ? Math.round(opt.votes_count / total * 100) : 0;
          var isVoted = userVotes && userVotes.indexOf(opt.id) !== -1;
          return '<div class="poll-option' + (isVoted ? ' voted' : '') + '" onclick="handlePollVote(' + opt.id + ', this)" data-option-id="' + opt.id + '">' +
            '<div class="poll-option-bar" style="width:' + (hasVoted ? pct : 0) + '%"></div>' +
            '<span class="poll-option-text">' + escapeHtml(opt.option_text) + '</span>' +
            (hasVoted ?
              '<span class="poll-option-votes">' + opt.votes_count + '票 (' + pct + '%)</span>' :
              '<span class="poll-option-count">' + opt.votes_count + '</span>') +
          '</div>';
        }).join('') +
      '</div>' +
      (pollType === 'multiple' ? '<div class="poll-hint">* 可多选</div>' : '') +
      (hasVoted ? '<div class="poll-voted-hint">✅ 你已投票</div>' : '');

    var detailEl = document.getElementById('postDetail');
    var detailContent = detailEl.querySelector('.detail-content');
    if (detailContent) {
      detailContent.insertAdjacentElement('afterend', pollContainer);
    }
  }

  window.handlePollVote = async function(optionId, el) {
    if (!requireLogin()) return;
    if (!confirm('确认投这一票吗？（投票后不可更改）')) return;

    try {
      var data = await authFetch('/api/posts/' + postId + '/vote', {
        method: 'POST',
        body: JSON.stringify({ option_id: optionId })
      });
      if (data.code === 200) {
        showToast('投票成功！');
        loadPostDetail();
      } else {
        showToast(data.message || '投票失败', 'error');
      }
    } catch (err) {
      console.error('投票失败:', err);
      showToast('投票失败', 'error');
    }
  };

  function renderLikesList(likesList, isLiked) {
    var detailActions = document.querySelector('.detail-actions');
    if (!detailActions) return;

    var existingLikesList = document.querySelector('.likes-list');
    if (existingLikesList) existingLikesList.remove();

    if (!likesList || likesList.length === 0) return;

    var html = '<div class="likes-list">';
    
    var likeLinks = [];
    likesList.forEach(function(user, index) {
      var displayName = user.is_anonymous ? '匿名用户' : (user.nickname || '用户');
      var avatar = user.avatar || '/uploads/avatars/default.png';
      if (!user.is_anonymous && user.id) {
        likeLinks.push('<span class="user-card-trigger like-user" data-user-id="' + user.id + '" title="' + escapeHtml(displayName) + '" style="cursor:pointer;">' + escapeHtml(displayName) + '</span>');
      } else {
        likeLinks.push('<span class="like-user" title="' + escapeHtml(displayName) + '">' + escapeHtml(displayName) + '</span>');
      }
    });

    html += '<span class="likes-text">❤️ ' + likeLinks.join('、') + '</span>';
    html += '</div>';

    detailActions.insertAdjacentHTML('afterend', html);
  }

  var currentReplyTo = null;
  var currentCommentSort = 'latest';

  window.cancelReply = function() {
    currentReplyTo = null;
    var replyTarget = document.getElementById('replyTarget');
    if (replyTarget) replyTarget.style.display = 'none';
    var commentInput = document.getElementById('commentInput');
    if (commentInput) commentInput.placeholder = '写下你的评论...';
  };

  window.switchCommentSort = function(sort) {
    currentCommentSort = sort;
    document.querySelectorAll('.comment-sort-bar .sort-btn').forEach(function(btn) {
      btn.classList.toggle('active', btn.dataset.sort === sort);
      btn.setAttribute('aria-pressed', btn.dataset.sort === sort ? 'true' : 'false');
    });
    loadCommentsWithSort(sort);
  };

  async function loadCommentsWithSort(sort) {
    try {
      var data = await authFetch('/api/posts/' + postId + '/comments?sort=' + sort);
      if (data.code === 200) {
        renderComments(data.data.comments || [], data.data.total);
      }
    } catch (err) {
      console.error('加载评论失败:', err);
    }
  }

  var loadedReplies = {};
  async function loadRepliesForComment(commentId) {
    if (loadedReplies[commentId]) {
      return loadedReplies[commentId];
    }
    try {
      var data = await authFetch('/api/posts/' + postId + '/comments/' + commentId + '/replies');
      if (data.code === 200) {
        loadedReplies[commentId] = data.data.replies || [];
        return loadedReplies[commentId];
      }
    } catch (err) {
      console.error('加载回复失败:', err);
    }
    return [];
  }

  window.toggleReplies = async function(commentId) {
    var repliesContainer = document.getElementById('replies-' + commentId);
    var toggleBtn = document.getElementById('toggle-replies-' + commentId);
    if (!repliesContainer) return;

    if (repliesContainer.style.display === 'none' || !repliesContainer.style.display) {
      if (!loadedReplies[commentId]) {
        var replies = await loadRepliesForComment(commentId);
        renderRepliesHtml(commentId, replies);
      } else {
        renderRepliesHtml(commentId, loadedReplies[commentId]);
      }
      repliesContainer.style.display = 'block';
      if (toggleBtn) toggleBtn.textContent = '收起回复';
    } else {
      repliesContainer.style.display = 'none';
      if (toggleBtn) toggleBtn.textContent = '查看回复';
    }
  };

  function renderRepliesHtml(commentId, replies) {
    var container = document.getElementById('replies-' + commentId);
    if (!container) return;
    if (!replies || replies.length === 0) {
      container.innerHTML = '<div style="padding:10px;color:#999;font-size:0.85rem;">暂无回复</div>';
      return;
    }

    var html = '';
    replies.forEach(function(reply) {
      var replyAuthorName = reply.is_anonymous ? '匿名用户' : (reply.author_name || '未知用户');
      var replyContent = renderCommentText(reply.content);
      var replyAuthorId = reply.author_id || reply.user_id;
      var isReplyOwner = reply.can_delete === true || (currentUser && (replyAuthorId === currentUser.id || replyAuthorId === currentUser._id));
      var isReplyLiked = reply.is_liked || false;

      html += '<div class="comment-reply-item" data-reply-id="' + reply.id + '">' +
        '<img class="reply-avatar' + ((!reply.is_anonymous && replyAuthorId) ? ' user-card-trigger" data-user-id="' + replyAuthorId + '"' : '"') + ' src="' + escapeHtml(reply.author_avatar || '/uploads/avatars/default.png') + '">' +
        '<div class="reply-body">' +
          '<div class="reply-header">' +
            '<span class="reply-author-name' + ((!reply.is_anonymous && replyAuthorId) ? ' user-card-trigger" data-user-id="' + replyAuthorId + '"' : '"') + '>' + escapeHtml(replyAuthorName) + '</span>' +
            '<span class="reply-time">' + (reply.time_ago || '') + '</span>' +
          '</div>' +
          '<div class="reply-content">' + replyContent + '</div>' +
          '<div class="reply-actions">' +
            '<button class="comment-like-btn' + (isReplyLiked ? ' liked' : '') + '" onclick="handleReplyLike(' + reply.id + ', ' + commentId + ', this)">' +
              '<span class="like-icon">' + (isReplyLiked ? '❤️' : '🤍') + '</span>' +
              '<span class="like-count">' + (reply.likes_count > 0 ? reply.likes_count : '') + '</span>' +
            '</button>' +
            '<button class="comment-action-btn reply-btn" onclick="startReplyToReply(\'' + escapeHtml(replyAuthorName) + '\', ' + reply.id + ', ' + commentId + ')">回复</button>' +
            (isReplyOwner ? '<button class="comment-delete-btn" onclick="handleDeleteReply(' + reply.id + ', ' + commentId + ', this)">删除</button>' : '') +
          '</div>' +
        '</div>' +
      '</div>';
    });
    container.innerHTML = html;
  }

  window.handleReplyLike = async function(replyId, commentId, btn) {
    if (!requireLogin()) return;
    try {
      var data = await authFetch('/api/posts/' + postId + '/comments/' + commentId + '/replies/' + replyId + '/like', { method: 'POST' });
      if (data.code === 200) {
        var isLiked = data.data.liked;
        var countEl = btn.querySelector('.like-count');
        var iconEl = btn.querySelector('.like-icon');
        btn.classList.toggle('liked', isLiked);
        iconEl.textContent = isLiked ? '❤️' : '🤍';
        countEl.textContent = data.data.likes_count !== undefined ? data.data.likes_count : Math.max(0, (parseInt(countEl.textContent) || 0) + (isLiked ? 1 : -1));
      } else {
        showToast(data.message || '操作失败', 'error');
      }
    } catch (err) {
      console.error('回复点赞失败:', err);
    }
  };

  window.handleDeleteReply = async function(replyId, commentId, btn) {
    if (!confirm('确定要删除这条回复吗？')) return;
    try {
      var data = await authFetch('/api/posts/' + postId + '/comments/' + commentId + '/replies/' + replyId, { method: 'DELETE' });
      if (data.code === 200) {
        var replyItem = btn.closest('.comment-reply-item');
        if (replyItem) replyItem.remove();
        showToast('回复已删除');
        delete loadedReplies[commentId];
      } else {
        showToast(data.message || '删除失败', 'error');
      }
    } catch (err) {
      console.error('删除回复失败:', err);
      showToast('网络错误，请稍后重试', 'error');
    }
  };

  function renderCommentText(text, mentionData) {
    if (window.CampusLinks) return window.CampusLinks.renderComment(text, { host: location.hostname, mentionData: !!mentionData });
    var html = escapeHtml(text || '').replace(/\n/g, '<br>');
    return html.replace(/@(\S+)/g, function(match, username) {
      return '<span class="mentioned-user"' + (mentionData ? ' data-username="' + username + '"' : '') + '>@' + username + '</span>';
    });
  }

  function renderComments(comments, totalCount) {
    var commentListEl = document.getElementById('commentList');
    var commentEmptyEl = document.getElementById('commentEmpty');
    var sortBar = document.getElementById('commentSortBar');
    var countEl = document.getElementById('commentCount');
    var count = Number(totalCount);
    if (!Number.isFinite(count) || count < 0) count = Array.isArray(comments) ? comments.length : 0;
    if (countEl) countEl.textContent = String(count);
    if (!commentListEl) return;

    if (sortBar) sortBar.style.display = 'flex';

    if (!comments || comments.length === 0) {
      commentListEl.innerHTML = '';
      if (commentEmptyEl) commentEmptyEl.style.display = 'block';
      return;
    }

    if (commentEmptyEl) commentEmptyEl.style.display = 'none';

    var html = '';
    comments.forEach(function(comment) {
      var isAnonymous = comment.is_anonymous;
      var isRevealed = comment.is_anonymous_revealed === true;
      var cAuthorName = isAnonymous ? (isRevealed ? comment.author_name : '匿名用户') : (comment.author_name || '未知用户');
      var cAuthorAvatar = isAnonymous ? '/uploads/avatars/default.png' : (comment.author_avatar || '/uploads/avatars/default.png');
      var cTime = comment.time_ago || formatTime(comment.created_at);
      var cIpRegion = comment.ip_region ? ' · 📍' + escapeHtml(comment.ip_region) : '';
      var cRevealedHint = isRevealed ? '<span class="comment-revealed-hint" style="font-size:0.7rem;color:#FF6B9D;background:rgba(255,107,157,0.08);padding:1px 8px;border-radius:10px;margin-top:4px;display:inline-block;">🔍 此匿名者身份仅你（帖子作者）可见</span>' : '';

      var cContent = renderCommentText(comment.content, true);

      var cAuthorId = comment.actual_user_id || comment.user_id || comment.author_id;
      var isCommentOwner = comment.can_delete === true || (currentUser && (cAuthorId === currentUser.id || cAuthorId === currentUser._id));
      var isLiked = comment.is_liked || false;
      var likesCount = comment.likes_count || 0;
      var repliesCount = comment.replies_count || 0;

      var commentRoleLabel = '';
      if (!isAnonymous && comment.author_role) {
        var roleMap = {
          'super_admin': { text: '🏆 超级管理员', color: '#FFD700' },
          'admin': { text: '👑 管理员', color: '#FF6B9D' },
          'reviewer': { text: '🎖️ 审核员', color: '#3B82F6' },
          'radio_admin': { text: '🎵 电台管理员', color: '#10B981' }
        };
        var roleInfo = roleMap[comment.author_role];
        if (roleInfo) {
          commentRoleLabel = '<span class="role-badge" style="color: ' + roleInfo.color + '; font-weight: 600; margin-left: 6px; font-size: 0.85rem;">' + roleInfo.text + '</span>';
        }
      }

      html += '<div class="comment-item" data-comment-id="' + comment.id + '">' +
        '<img class="comment-avatar' + ((!isAnonymous && cAuthorId) ? ' user-card-trigger" data-user-id="' + cAuthorId + '" style="cursor:pointer;"' : '"') + ' src="' + escapeHtml(cAuthorAvatar) + '">' +
        '<div class="comment-body">' +
          '<div class="comment-header">' +
            (!isAnonymous && cAuthorId ?
              '<span class="comment-author user-card-trigger" data-user-id="' + cAuthorId + '" style="cursor:pointer;">' + escapeHtml(cAuthorName) + commentRoleLabel + '</span>' :
              '<span class="comment-author">' + escapeHtml(cAuthorName) + commentRoleLabel + '</span>') +
            '<span class="comment-time">' + cTime + '</span>' +
          '</div>' +
          '<div class="comment-text">' + cContent + '</div>' +
          cRevealedHint +
          '<div class="comment-actions">' +
            '<button class="comment-like-btn' + (isLiked ? ' liked' : '') + '" onclick="handleCommentLike(' + comment.id + ', this)">' +
              '<span class="like-icon">' + (isLiked ? '❤️' : '🤍') + '</span>' +
              '<span class="like-count">' + (likesCount > 0 ? likesCount : '') + '</span>' +
            '</button>' +
            '<button class="comment-action-btn reply-btn" onclick="startReply(\'' + escapeHtml(cAuthorName) + '\', ' + comment.id + ')">回复</button>' +
            (isCommentOwner ? '<button class="comment-delete-btn" onclick="handleDeleteComment(' + comment.id + ', this)">删除</button>' : '') +
          '</div>' +
          '<div class="comment-replies-section">' +
            '<button class="toggle-replies-btn" id="toggle-replies-' + comment.id + '" onclick="toggleReplies(' + comment.id + ')">' +
              (repliesCount > 0 ? '查看' + repliesCount + '条回复' : '添加回复') +
            '</button>' +
            '<div class="comment-replies-container" id="replies-' + comment.id + '" style="display:none;"></div>' +
          '</div>' +
        '</div>' +
      '</div>';
    });
    commentListEl.innerHTML = html;
  }

  function startReply(authorName, commentId) {
    if (!requireLogin()) return;
    currentReplyTo = { id: commentId, name: authorName };
    var replyTarget = document.getElementById('replyTarget');
    var commentInput = document.getElementById('commentInput');
    if (replyTarget) {
      replyTarget.style.display = 'flex';
      replyTarget.querySelector('.reply-target-text').innerHTML = '回复 <span class="reply-to-name">@' + escapeHtml(authorName) + '</span> 的评论';
    }
    if (commentInput) {
      commentInput.placeholder = '回复 @' + authorName + '...';
      commentInput.focus();
    }
  }

  function startReplyToReply(authorName, replyId, commentId) {
    if (!requireLogin()) return;
    currentReplyTo = { id: replyId, name: authorName, commentId: commentId };
    var replyTarget = document.getElementById('replyTarget');
    var commentInput = document.getElementById('commentInput');
    if (replyTarget) {
      replyTarget.style.display = 'flex';
      replyTarget.querySelector('.reply-target-text').innerHTML = '回复 <span class="reply-to-name">@' + escapeHtml(authorName) + '</span>';
    }
    if (commentInput) {
      commentInput.placeholder = '回复 @' + authorName + '...';
      commentInput.focus();
    }
  }

  window.handleCommentLike = async function(commentId, btn) {
    if (!requireLogin()) return;
    try {
      var data = await authFetch('/api/posts/comments/' + commentId + '/like', { method: 'POST' });
      if (data.code === 200) {
        var isLiked = data.data.liked;
        var countEl = btn.querySelector('.like-count');
        var iconEl = btn.querySelector('.like-icon');
        btn.classList.toggle('liked', isLiked);
        iconEl.textContent = isLiked ? '❤️' : '🤍';
        countEl.textContent = data.data.likes_count !== undefined ? data.data.likes_count : Math.max(0, (parseInt(countEl.textContent) || 0) + (isLiked ? 1 : -1));
      } else {
        showToast(data.message || '操作失败', 'error');
      }
    } catch (err) {
      console.error('评论点赞失败:', err);
    }
  };

  function bindDetailEvents() {
    var detailEl = document.getElementById('postDetail');
    if (detailEl && detailEl.getAttribute('data-events-bound')) return;
    if (detailEl) detailEl.setAttribute('data-events-bound', '1');

    var commentBtn = document.getElementById('btnComment');
    if (commentBtn) {
      commentBtn.addEventListener('click', function() {
        var input = document.getElementById('commentInput');
        if (input) input.focus();
      });
    }
  }

  var submitCommentBtn = document.getElementById('submitComment');
  var commentInput = document.getElementById('commentInput');

  if (submitCommentBtn) {
    submitCommentBtn.addEventListener('click', function() {
      handleCommentSubmit();
    });
  }

  if (commentInput) {
    commentInput.addEventListener('keydown', function(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        handleCommentSubmit();
      }
    });
  }

  initEmojiPicker();

  function initEmojiPicker() {
    var btnEmoji = document.getElementById('btnEmoji');
    var emojiPicker = document.getElementById('emojiPicker');
    var emojiGrid = document.getElementById('emojiGrid');
    if (!btnEmoji || !emojiGrid) return;

    var emojis = ['😀','😃','😄','😁','😆','😅','🤣','😂','🙂','😊','😇','🥰','😍','🤩','😘','😋','😛','🤪','😜','🤗','🤭','🙄','😒','😌','😔','😴','🤤','😷','🤒','🤕','🤢','🥵','🥶','🥴','🤯','🤠','🥳','😎','🤓','🧐','😺','😸','😹','😻','😼','😽','🙀','😿','😾','👋','👏','🙌','👐','🤲','🙏','💪','🤝','👍','👎','👊','✊','🤛','🤜','☝️','✋','🤚','🖐️','🖖','👌','🤌','✌️','🤘','🤟','👈','👉','👆','🖕','👇','☝️','👍','👎','✊','👊','💯','🔥','⭐','🌟','💫','✨','💥','💢','💬','💭','🗯️','💤','🏃','🚶','💃','🕺','🏄','🏊','🚴','🚵','🎮','🎯','🎲','🧩','🎭','🎨','🎬','🎤','🎧','🎵','🎶','🎹','🎸','🎺','🎷','🪘','🎻','🏆','🥇','🥈','🥉','🏅','🎖','🏵','🎗','🎫','🎟','🎪','🤹','🎭','🛋️','🛍️','🛒','📱','💻','🖥️','⌨️','🖱️','🖲','💽','💾','💿','📀','📼','📷','📸','📹','🎥','📽️','🎞️','📞','☎️','📟','📠','📺','📻','🧭','⏰','⏱️','⏲️','🕰️','⌚','📡','🔋','🔌','💡','🔦','🕯️','🧯','🛢️','💸','💵','💴','💶','💷','💰','💳','💎','⚖️','🔧','🔨','⚒️','🛠️','⛏️','🔩','⚙️','🧱','⛓️','🧲','🔫','💣','🧨','🪓','🔪','🗡️','⚔️','🛡️','🚬','⚰️','🪦','⚱️','🏺','🔮','📿','🧿','💈','⚗️','🔭','🔬','🕳️','🩹','🩺','💊','💉','🩸','🧬','🦠','🧫','🧪','🌡️','🧹','🪠','🧷','🧸','🧰','🧲','🧳','🧱','📌','📍','✂️','🖊️','🖋️','✒️','📏','📐','🗃️','🗄️','🗑️','📈','📉','📊','📋','📌','📍','🗒️','🗓️','📔','📕','📖','📗','📘','📙','📚','📃','📄','📑','🗞️','📰','🗼','🗽','⛪','🕌','🛕','🕍','⛩️','🕋','⛲','⛺','🌁','🌂','☂️','⛱️','🌤️','⛅','🌥️','☁️','🌦️','🌧️','⛈️','🌩️','🌨️','❄️','☃️','⛄','🌬️','💨','🌪️','🌫️','🌪️','☔','⚡','🌈','☔','🌂'];

    var html = '';
    emojis.forEach(function(emoji) {
      html += '<div class="emoji-item" onclick="insertEmoji(\'' + emoji.replace(/'/g, "\\'") + '\')">' + emoji + '</div>';
    });
    emojiGrid.innerHTML = html;

    document.addEventListener('click', function(e) {
      if (!btnEmoji.contains(e.target) && !emojiPicker.contains(e.target)) {
        emojiPicker.style.display = 'none';
      }
    });

    btnEmoji.addEventListener('click', function(e) {
      e.stopPropagation();
      emojiPicker.style.display = emojiPicker.style.display === 'none' ? 'block' : 'none';
    });
  }

  window.insertEmoji = function(emoji) {
    var input = document.getElementById('commentInput');
    if (!input) return;
    var cursorPos = input.selectionStart;
    var value = input.value;
    input.value = value.substring(0, cursorPos) + emoji + value.substring(cursorPos);
    input.focus();
    input.setSelectionRange(cursorPos + emoji.length, cursorPos + emoji.length);
    document.getElementById('emojiPicker').style.display = 'none';
  };

  window.showMentionPicker = function() {
    var input = document.getElementById('commentInput');
    if (!input) return;
    mentionInput = input;
    var cursorPos = input.selectionStart;
    var value = input.value;
    var textBeforeCursor = value.substring(0, cursorPos);
    var newValue = textBeforeCursor + '@' + value.substring(cursorPos);
    input.value = newValue;
    input.focus();
    input.setSelectionRange(cursorPos + 1, cursorPos + 1);
    searchTimeout = setTimeout(function() {
      searchUsers('', true);
    }, 300);
  };

  async function handleCommentSubmit() {
    saveCommentDraft();
    if (!isLoggedIn()) {
      window.location.href = '/login?redirect=' + encodeURIComponent(location.pathname + location.search + '#comments');
      return;
    }
    if (!requireLogin()) return;
    if (isSubmittingComment) return;

    var input = document.getElementById('commentInput');
    var anonymousCheckbox = document.getElementById('commentAnonymous');
    if (!input) return;

    var content = input.value.trim();
    if (!content) {
      showToast('请输入评论内容', 'error');
      input.focus();
      return;
    }

    if (content.length > 500) {
      showToast('评论内容不能超过500字', 'error');
      return;
    }

    var isAnonymous = anonymousCheckbox ? anonymousCheckbox.checked : false;

    isSubmittingComment = true;
    if (submitCommentBtn) {
      submitCommentBtn.disabled = true;
      submitCommentBtn.textContent = '发送中...';
    }

    try {
      var clientIP = await getClientRealIP();

      var mentionedUsers = extractMentions(content);

      var requestData = {
        content: content,
        is_anonymous: isAnonymous,
        client_ip: clientIP,
        mentioned_users: mentionedUsers
      };

      var apiUrl = '/api/posts/' + postId + '/comments';

      if (currentReplyTo) {
        if (currentReplyTo.commentId) {
          apiUrl = '/api/posts/' + postId + '/comments/' + currentReplyTo.commentId + '/replies';
        } else {
          apiUrl = '/api/posts/' + postId + '/comments/' + currentReplyTo.id + '/replies';
        }
      }

      var data = await authFetch(apiUrl, {
        method: 'POST',
        body: JSON.stringify(requestData)
      });

      isSubmittingComment = false;
      if (submitCommentBtn) {
        submitCommentBtn.disabled = false;
        submitCommentBtn.textContent = '发送';
      }

      if (data.code === 200) {
        showToast(currentReplyTo ? '回复成功' : '评论成功');
        input.value = '';
        try { sessionStorage.removeItem(commentDraftKey); sessionStorage.removeItem(guestCommentDraftKey); } catch (_) {}
        mentionedUsersList.length = 0;
        hideMentionPopup();
        cancelReply();

        if (currentReplyTo) {
          if (currentReplyTo.commentId) {
            delete loadedReplies[currentReplyTo.commentId];
          } else {
            delete loadedReplies[currentReplyTo.id];
          }
          loadPostDetail();
        } else {
          loadPostDetail();
        }
      } else {
        showToast(data.message || '评论失败', 'error');
      }
    } catch (err) {
      isSubmittingComment = false;
      if (submitCommentBtn) {
        submitCommentBtn.disabled = false;
        submitCommentBtn.textContent = '发送';
      }
      console.error('评论失败:', err);
      showToast('网络错误，请稍后重试', 'error');
    }
  }
  
  var mentionedUsersList = window.CampusWallMentionedUsers || [];
  window.CampusWallMentionedUsers = mentionedUsersList;
  var mentionPopup = null;
  var mentionInput = null;
  var mentionSelectIndex = -1;
  var searchTimeout = null;
  
  function createMentionPopup() {
     if (mentionPopup) return;
     mentionPopup = document.createElement('div');
     mentionPopup.className = 'mention-popup';
     mentionPopup.style.display = 'none';
     document.body.appendChild(mentionPopup);
   }
   
  function showMentionPopup(users, query, inputEl) {
    createMentionPopup();
     if (!users || users.length === 0) {
       mentionPopup.style.display = 'none';
       return;
     }
     
    var isMobile = window.innerWidth <= 768;
    var html = '';
     users.forEach(function(user, index) {
       var roleText = '';
       if (user.role && user.role !== 'user') {
         var roleMap = {
           'super_admin': '🏆',
           'admin': '👑',
           'reviewer': '🎖️',
           'radio_admin': '🎵'
         };
         roleText = roleMap[user.role] || '';
       }
       
      var displayName = user.nickname || user.username || '用户';
      var username = user.username || displayName;
      var avatar = user.avatar || '/uploads/avatars/default.png';
      html += '<button type="button" class="mention-item" data-index="' + index + '" data-id="' + user.id + '" data-name="' + escapeHtml(displayName) + '" data-username="' + escapeHtml(username) + '">' +
        '<img class="mention-avatar" src="' + escapeHtml(avatar) + '" alt="">' +
        '<span class="mention-info">' +
          '<strong class="mention-name">' + escapeHtml(displayName) + (roleText ? '<span class="mention-role">' + roleText + '</span>' : '') + '</strong>' +
          '<span class="mention-username">@' + escapeHtml(username) + '</span>' +
        '</span>' +
      '</button>';
     });
     
     mentionPopup.innerHTML = html;
     mentionSelectIndex = 0;
     updateMentionSelection();
     
     if (isMobile) {
       mentionPopup.style.display = 'block';
       mentionPopup.style.bottom = '10px';
       mentionPopup.style.top = 'auto';
       mentionPopup.style.left = '10px';
       mentionPopup.style.right = '10px';
     } else {
       var rect = inputEl.getBoundingClientRect();
       var popupHeight = mentionPopup.offsetHeight || 200;
       var viewportHeight = window.innerHeight;
       var spaceBelow = viewportHeight - rect.bottom;
       
       if (spaceBelow < popupHeight + 10) {
         mentionPopup.style.top = (rect.top + window.scrollY - popupHeight - 5) + 'px';
       } else {
         mentionPopup.style.top = (rect.bottom + window.scrollY + 5) + 'px';
       }
       mentionPopup.style.left = rect.left + 'px';
       mentionPopup.style.right = 'auto';
       mentionPopup.style.bottom = 'auto';
       mentionPopup.style.display = 'block';
     }
     
     mentionPopup.querySelectorAll('.mention-item').forEach(function(item) {
      item.addEventListener('click', function() {
        var userId = parseInt(this.dataset.id);
        var userName = this.dataset.username || this.dataset.name;
        selectMention(userId, userName, inputEl);
      });
     });
   }
  
  function hideMentionPopup() {
    if (mentionPopup) {
      mentionPopup.style.display = 'none';
    }
    mentionSelectIndex = -1;
  }
  
  function updateMentionSelection() {
    if (!mentionPopup) return;
    var items = mentionPopup.querySelectorAll('.mention-item');
    items.forEach(function(item, index) {
      item.classList.toggle('is-selected', index === mentionSelectIndex);
    });
  }
  
  async function searchUsers(query, allowEmpty) {
    if ((!query || query.length < 1) && !allowEmpty) {
      hideMentionPopup();
      return;
    }
    
    if (!isLoggedIn()) {
      return;
    }
    
    try {
      var data = await authFetch('/api/posts/search-users?q=' + encodeURIComponent(query) + '&limit=8');
      if (data && data.code === 200) {
        if (data.data.users && data.data.users.length > 0) {
          showMentionPopup(data.data.users, query, mentionInput);
        } else {
          hideMentionPopup();
          showToast('没有找到匹配的用户', 'info');
        }
      } else if (data && data.code === 401) {
        showToast('请先登录后再使用艾特功能', 'warning');
      }
    } catch (err) {
      console.error('搜索用户失败:', err);
      showToast('搜索用户失败', 'error');
    }
  }
  
  function selectMention(userId, userName, inputEl) {
    var input = inputEl || commentInput;
    if (!input) return;
    
    var value = input.value;
    var cursorPos = input.selectionStart;
    
    var atIndex = value.lastIndexOf('@', cursorPos - 1);
    if (atIndex === -1) return;
    
    var before = value.substring(0, atIndex);
    var after = value.substring(cursorPos);
    var newValue = before + '@' + userName + ' ' + after;
    
    input.value = newValue;
    input.focus();
    
    var newPos = atIndex + userName.length + 2;
    setTimeout(function() {
      input.setSelectionRange(newPos, newPos);
    }, 0);
    
    if (!mentionedUsersList.includes(userId)) {
      mentionedUsersList.push(userId);
    }
    
    hideMentionPopup();
  }
  
  function extractMentions(content) {
    var mentions = [];
    var regex = /@(\S+)/g;
    var match;
    while ((match = regex.exec(content)) !== null) {
      var username = match[1];
    }
    return mentionedUsersList;
  }
  
  window.__detailMentionInputBound = true;
  if (commentInput) {
    commentInput.addEventListener('input', function(e) {
      var cursorPos = this.selectionStart;
      var value = this.value;
      
      var textBeforeCursor = value.substring(0, cursorPos);
      var lastAtIndex = textBeforeCursor.lastIndexOf('@');
      
      if (lastAtIndex !== -1) {
        var textAfterAt = textBeforeCursor.substring(lastAtIndex + 1);
        if (!textAfterAt.includes(' ') && !textAfterAt.includes('\n')) {
          mentionInput = this;
          if (searchTimeout) clearTimeout(searchTimeout);
          searchTimeout = setTimeout(function() {
            searchUsers(textAfterAt, textAfterAt.length === 0);
          }, 300);
        } else {
          hideMentionPopup();
        }
      } else {
        hideMentionPopup();
      }
    });
    
    commentInput.addEventListener('keydown', function(e) {
      if (mentionPopup && mentionPopup.style.display !== 'none') {
        var users = mentionPopup.querySelectorAll('.mention-item');
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          mentionSelectIndex = Math.min(mentionSelectIndex + 1, users.length - 1);
          updateMentionSelection();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          mentionSelectIndex = Math.max(mentionSelectIndex - 1, 0);
          updateMentionSelection();
        } else if (e.key === 'Enter' && mentionSelectIndex >= 0) {
          e.preventDefault();
          var selectedItem = users[mentionSelectIndex];
          if (selectedItem) {
            var userId = parseInt(selectedItem.dataset.id);
            var userName = selectedItem.dataset.username || selectedItem.dataset.name;
            selectMention(userId, userName, this);
          }
        } else if (e.key === 'Escape') {
          hideMentionPopup();
        }
      }
    });
  }

  function getClientRealIP() {
    return Promise.resolve(null);
  }

  window.handleDeleteComment = async function(commentId, btn) {
    if (!confirm('确定要删除这条评论吗？')) return;
    
    try {
      var data = await authFetch('/api/posts/' + postId + '/comments/' + commentId, { method: 'DELETE' });
      if (data.code === 200) {
        var commentItem = btn.closest('.comment-item');
        if (commentItem) commentItem.remove();
        showToast('评论已删除');
        if (postData) {
          postData.comments_count = Math.max(0, postData.comments_count - 1);
          var commentCountEl = document.querySelector('#btnComment .action-count');
          var sectionCountEl = document.getElementById('commentCount');
          if (commentCountEl) commentCountEl.textContent = postData.comments_count;
          if (sectionCountEl) sectionCountEl.textContent = postData.comments_count;
        }
      } else {
        showToast(data.message || '删除失败', 'error');
      }
    } catch (err) {
      console.error('删除评论失败:', err);
      showToast('网络错误，请稍后重试', 'error');
    }
  }

  var isDeleting = false;
  
  window.handleDeletePost = async function() {
    if (isDeleting) return;
    if (!confirm('确定要删除这篇帖子吗？删除后不可恢复。')) return;
    
    isDeleting = true;

    try {
      var data = await authFetch('/api/posts/' + postId, { method: 'DELETE' });

      if (data.code === 200) {
        showToast('帖子已删除');
        setTimeout(function() {
          window.location.href = '/';
        }, 500);
      } else {
        showToast(data.message || '删除失败', 'error');
        isDeleting = false;
      }
    } catch (err) {
      console.error('删除帖子失败:', err);
      showToast('网络错误，请稍后重试', 'error');
      isDeleting = false;
    }
  }

  renderSideCards();
  function renderSideCards() {
    if (window.innerWidth < 1200) return;
    if (document.querySelector('.side-deco-card')) return;

    var leftCard = document.createElement('div');
    leftCard.className = 'side-deco-card side-deco-left';
    leftCard.innerHTML = '<div class="side-deco-loading">加载中...</div>';
    document.body.appendChild(leftCard);

    fetch('/api/proxy/hitokoto').then(function(r) { return r.json(); }).then(function(d) {
      if (d.code === 200 && d.data && d.data.hitokoto) {
        var text = d.data.hitokoto;
        var from = d.data.from_who || d.data.from || '';
        leftCard.innerHTML =
          '<div class="side-deco-icon">💬</div>' +
          '<div class="side-deco-quote">"' + escapeHtml(text) + '"</div>' +
          (from ? '<div class="side-deco-from">—— ' + escapeHtml(from) + '</div>' : '');
      } else {
        leftCard.innerHTML = '<div class="side-deco-icon">🌸</div><div class="side-deco-quote">生活明朗，万物可爱</div>';
      }
    }).catch(function() {
      leftCard.innerHTML = '<div class="side-deco-icon">🌸</div><div class="side-deco-quote">生活明朗，万物可爱</div>';
    });

    var rightCard = document.createElement('div');
    rightCard.className = 'side-deco-card side-deco-right';
    var siteName = '校园墙';
    try {
      var cached = localStorage.getItem('siteSettings');
      if (cached) { var s = JSON.parse(cached); if (s.site_name) siteName = s.site_name; }
    } catch(e) {}
    rightCard.innerHTML =
      '<div class="side-deco-icon">🏫</div>' +
      '<div class="side-deco-title">' + escapeHtml(siteName) + '</div>' +
      '<div class="side-deco-sub">今日も元気でね ✨</div>';
    document.body.appendChild(rightCard);
  }

});

// 图片按屏幕宽度展开并允许纵向滚动，长截图中的文字可阅读。
function previewDetailImage(src) {
  previewImage(src);
  var container = document.getElementById('lightbox-container');
  var image = document.getElementById('lightbox-img');
  if (container && image) {
    container.style.display = 'block';
    container.style.overflow = 'auto';
    image.style.cssText += ';display:block;width:auto;height:auto;max-width:min(100%, 720px);max-height:none;object-fit:contain;margin:64px auto 96px;';
  }
}
