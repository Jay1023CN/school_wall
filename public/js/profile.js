
function renderBookmarkIcon(active) {
  return '<svg class="ui-action-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4-7 4V4.5a1 1 0 0 1 1-1Z"' + (active ? ' fill="currentColor"' : '') + '></path></svg>';
}

function renderRemoveIcon() {
  return '<svg class="ui-action-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7M14 10v7"></path></svg>';
}

function renderProfileHeartIcon(active) {
  return '<svg class="ui-action-svg" viewBox="0 0 24 24" fill="' + (active ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 5.8a5.2 5.2 0 0 0-7.4 0L12 7l-1.1-1.2a5.2 5.2 0 0 0-7.4 7.4L12 21l8.5-7.8a5.2 5.2 0 0 0 0-7.4Z"></path></svg>';
}

function renderProfileCommentIcon() {
  return '<svg class="ui-action-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-8 8H4l1.6-4A8 8 0 1 1 20 11.5Z"></path><path d="M8 10h8M8 14h5"></path></svg>';
}

function updatePasswordStrength(password) {
  var strengthFill = document.getElementById('strengthFill');
  var strengthText = document.getElementById('strengthText');
  if (!strengthFill || !strengthText) return;

  var length = password.length;
  var hasUpperCase = /[A-Z]/.test(password);
  var hasLowerCase = /[a-z]/.test(password);
  var hasNumbers = /\d/.test(password);
  var hasSpecialChars = /[!@#$%^&*(),.?":{}|<>]/.test(password);

  var score = 0;
  if (length >= 6) score++;
  if (length >= 8) score++;
  if (hasUpperCase && hasLowerCase) score++;
  if (hasNumbers) score++;
  if (hasSpecialChars) score++;

  strengthFill.className = 'strength-meter-fill';

  if (length === 0) {
    strengthText.textContent = '请输入新密码';
    strengthFill.style.width = '0%';
  } else if (score <= 2) {
    strengthFill.classList.add('weak');
    strengthText.textContent = '弱';
    strengthText.style.color = '#EF4444';
  } else if (score <= 3) {
    strengthFill.classList.add('medium');
    strengthText.textContent = '中';
    strengthText.style.color = '#F59E0B';
  } else {
    strengthFill.classList.add('strong');
    strengthText.textContent = '强';
    strengthText.style.color = '#10B981';
  }
}

document.addEventListener('DOMContentLoaded', function() {

  if (!isLoggedIn()) {
    window.location.href = '/login';
    return;
  }

  var profileLogoutBtn = document.getElementById('profileLogoutBtn');
  if (profileLogoutBtn) {
    profileLogoutBtn.addEventListener('click', function() {
      var navLogout = document.getElementById('navLogout');
      if (navLogout) {
        navLogout.click();
        return;
      }
      logout();
      window.location.href = '/';
    });
  }

  var requestedTab = new URLSearchParams(location.search).get('tab');
  var currentTab = ['posts', 'favorites', 'songs', 'notifications'].indexOf(requestedTab) !== -1 ? requestedTab : 'posts';
  document.querySelectorAll('.profile-tabs .profile-tab').forEach(function(tab) {
    var selected = tab.getAttribute('data-tab') === currentTab;
    tab.classList.toggle('active', selected);
    tab.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });
  var isLoading = false;
  var postsCurrentPage = 1;
  var favsCurrentPage = 1;
  var postsTotalPages = 1;
  var favsTotalPages = 1;

  var profileAvatar = document.getElementById('profileAvatar');
  var profileNickname = document.getElementById('profileNickname');
  var profileJoinTime = document.getElementById('profileJoinTime');
  var postListEl = document.getElementById('tabContent');
  var loadMoreBtn = document.getElementById('loadMoreBtn');

  async function loadUserInfo() {
    var user = getCurrentUser();
    if (!user) return;
    var roleVerified = false;

    try {
      var token = getToken();
      if (token) {
        var meData = await authFetch('/api/auth/me');
        if (meData.code === 200 && meData.data) {
          user = meData.data;
          roleVerified = true;
          var remembered = !!localStorage.getItem('token');
          saveAuth(token, user, remembered);
        }
      }
    } catch (e) {
    }

    if (profileAvatar) {
      var avatarPath = user.avatar;
      if (!avatarPath || avatarPath === '/images/default-avatar.png') {
        avatarPath = '/uploads/avatars/default.png';
      }
      profileAvatar.src = avatarPath;
      profileAvatar.onerror = function() {
        this.src = '/uploads/avatars/default.png';
        this.onerror = null;
      };
      setupAvatarEasterEgg(profileAvatar);
    }
    if (profileNickname) {
      profileNickname.textContent = user.nickname || user.username || '未设置昵称';
    }
    if (profileJoinTime) {
      var createdAt = user.created_at || user.createdAt;
      if (createdAt) {
        var date = new Date(createdAt);
        var dateStr = date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
        profileJoinTime.textContent = '注册时间：' + dateStr;
      } else {
        profileJoinTime.textContent = '注册时间：--';
      }
    }
    
    var profileInfoEl = document.getElementById('profileInfo');
    if (profileInfoEl && user.role) {
      var roleMap = {
        'super_admin': { text: '🏆 超级管理员', color: '#FFD700', bg: '#FFF8DC' },
        'admin': { text: '👑 管理员', color: '#FF6B9D', bg: '#FFF0F5' },
        'reviewer': { text: '🎖️ 审核员', color: '#3B82F6', bg: '#EBF5FF' },
        'radio_admin': { text: '🎵 电台管理员', color: '#10B981', bg: '#ECFDF5' },
        'user': { text: '🌟 普通用户', color: '#9CA3AF', bg: '#F9FAFB' }
      };
      var roleInfo = roleMap[user.role];
      if (roleInfo) {
        profileInfoEl.innerHTML = '<span style="display: inline-block; padding: 6px 14px; background: ' + roleInfo.bg + '; color: ' + roleInfo.color + '; border-radius: 20px; font-weight: 600; font-size: 0.9rem; margin-top: 8px;">' + roleInfo.text + '</span>';
      }
    }

    renderProfileDetail(user);

    loadProfileStats();

    loadNotifySettings();

    var adminRoles = ['reviewer', 'radio_admin', 'admin', 'super_admin'];
    var adminBtn = document.getElementById('adminPanelBtn');
    if (adminBtn) {
      adminBtn.hidden = true;
      adminBtn.style.display = 'none';
      if (roleVerified && user.role && adminRoles.indexOf(user.role) !== -1) {
        adminBtn.hidden = false;
        adminBtn.style.display = 'block';
      }
    }
  }

  function setupAvatarEasterEgg(avatarEl) {
    if (!avatarEl || avatarEl.dataset.easterEgg) return;
    avatarEl.dataset.easterEgg = '1';
    avatarEl.style.cursor = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'32\' height=\'32\'%3E%3Ctext y=\'28\' font-size=\'28\'%3E👆%3C/text%3E%3C/svg%3E"), auto';
    avatarEl.style.touchAction = 'manipulation';

    var totalClicks = parseInt(localStorage.getItem('easter_total_clicks') || '0');
    var sessionClicks = 0;
    var resetTimer = null;
    var usedMsgs = [];

    var msgPools = {
      mild: [
        '呜呜...好痛呀(｡ŏ_ŏ)', '嘤！不要戳了啦~', '咿呀！住手！', '呜哇哇 好过分！',
        '呜呜放过我嘛...', 'QAQ 为什么要欺负我', '别别别戳了 求你了~', '啊呜！你手不酸吗！',
        '唔...戳得好痛', '(´;ω;｀) 怎么还戳呀', '呜呜你戳上瘾了是吧',
        '呀！轻一点嘛...', '嗷呜 我错了还不行吗', '呜...不要！', '再戳要哭给你看了😭',
        '嘤嘤嘤 你是坏人！', '呜哇 你怎么这样！', '唔...好委屈的说'
      ],
      protest: [
        '呜呜呜你真的够了！', '救命呀 有人欺负头像啦🚨', '我好想逃 却逃不掉...',
        '你！到！底！想！怎！样！', '呜呜我要告诉老师！', '再戳一下我真的会哭！',
        '戳戳怪 退！退！退！', '你号没了！！😈', '你！完！了！我咬你哦！',
        '我跟你拼了 呜哇！！', '你你你你怎么还在戳！！', '呜呜你再这样我就...我就...',
        '放过孩子吧呜呜呜', '我做错了什么你要这样对我', '呜呜我受不了了啦！',
        '你是不是不爱我了呜呜', '我都这么惨了你还要戳！'
      ],
      rage: [
        '呜呜呜够啦！！！', '我要哭给你看了！！😭', '救命啊——谁来救救我呀！！',
        '我跟你拼了！！呜呜呜...', '你到底要戳到什么时候呀！！', '呜呜太欺负人了！！',
        '我我我我真的生气了！！(｀へ´)', '够了！！我已经忍你好久了！！',
        '呜呜 你戳死我算了', '哇的一声大哭出来😭😭', '你忍心吗 你良心不会痛吗！',
        '我记得你了 呜呜 你给我等着！', '我最后的尊严都被你戳没了...',
        '呜呜呜 我要离家出走！', '你太过分了真的太过分了！！'
      ],
      despair: [
        '呜呜...我放弃了 你爱戳戳吧', '戳吧戳吧 我已经是个废头像了',
        '我的心已经死了 你开心就好...', '呜呜 我不挣扎了 你赢了',
        '生无可恋 呜呜...', '我已经是一颗没有感情的头像了',
        '哀莫大于心死 你继续吧', '呜呜 活着好难 当个头像一个头像更难',
        '你戳你的 我哭我的 呜...', '我连生气的力气都没有了 呜',
        '随便吧 反正也没人在乎我呜呜', '你戳吧 我已经看破红尘了...'
      ],
      milestone: [
        '🎊 呜呜你把我戳秃了...', '🏆 你是魔鬼吗戳了我',
        '👑 封你为终极戳戳魔王！', '💎 解锁成就：我的眼泪汇成了河',
        '🌟 呜呜你戳了我整整'
      ]
    };

    function getAllMsgs() {
      var a = [];
      for (var k in msgPools) a = a.concat(msgPools[k]);
      return a;
    }

    function getUniqueMsg(pool) {
      var list = pool || getAllMsgs();
      var avail = list.filter(function(m) { return usedMsgs.indexOf(m) === -1; });
      if (avail.length === 0) { usedMsgs = []; avail = list; }
      var msg = avail[Math.floor(Math.random() * avail.length)];
      usedMsgs.push(msg);
      return msg;
    }

    function getMsgBySession(session, total) {
      if (session <= 3) return getUniqueMsg(msgPools.mild);
      else if (session <= 6) return getUniqueMsg(msgPools.protest);
      else if (session <= 9) return getUniqueMsg(msgPools.rage);
      else return getUniqueMsg(msgPools.despair);
    }

    var hearts = ['❤️','💕','💗','💖','💘','💝','✨','⭐','🌸','🌺','🦋','💫'];
    var stars  = ['✨','🌟','⭐','💫','🎇','✨','🌟'];
    var emojis = ['🎉','🎊','🥳','🎈','🎁','🌈','🦄','💎','👑','🌟','🔥','⚡','🌊','🍀','🌈'];

    function spawnParticles(items, count) {
      var wrapper = avatarEl.closest('.profile-avatar-wrapper') || avatarEl.parentElement;
      for (var i = 0; i < count; i++) {
        var el = document.createElement('div');
        el.className = 'easter-particle';
        el.textContent = items[Math.floor(Math.random() * items.length)];
        el.style.left = (10 + Math.random() * 80) + '%';
        el.style.animationDuration = (0.6 + Math.random() * 0.8) + 's';
        el.style.fontSize = (14 + Math.random() * 20) + 'px';
        wrapper.appendChild(el);
        setTimeout(function(e) { e.remove(); }, 1600, el);
      }
    }

    function screenShake(intensity, duration) {
      var body = document.body;
      body.style.transition = 'transform ' + (duration || 300) + 'ms';
      body.style.transform = 'translate(' + (Math.random()*intensity*2-intensity) + 'px,' + (Math.random()*intensity*2-intensity) + 'px)';
      setTimeout(function() { body.style.transform = ''; body.style.transition = ''; }, duration || 300);
    }

    function rainbowGlow(duration) {
      var colors = ['#FF6B9D','#FFD700','#00CED1','#7B68EE','#FF1493','#00FF7F','#FF4500'];
      var i = 0;
      avatarEl.style.transition = 'box-shadow 0.2s';
      var interval = setInterval(function() {
        avatarEl.style.boxShadow = '0 0 ' + (15 + Math.sin(i)*10) + 'px ' + colors[i % colors.length] + ', 0 0 ' + (30 + Math.sin(i*2)*10) + 'px ' + colors[(i+2) % colors.length];
        i++;
        if (i > duration / 200) { clearInterval(interval); avatarEl.style.boxShadow = ''; avatarEl.style.transition = ''; }
      }, 200);
    }

    function emojiRain(count) {
      for (var i = 0; i < count; i++) {
        var em = document.createElement('div');
        em.className = 'easter-rain';
        em.textContent = emojis[Math.floor(Math.random() * emojis.length)];
        em.style.left = Math.random() * 100 + '%';
        em.style.animationDuration = (1.5 + Math.random()) + 's';
        em.style.fontSize = (16 + Math.random() * 18) + 'px';
        document.body.appendChild(em);
        setTimeout(function(e) { e.remove(); }, 3000, em);
      }
    }

    function flashBorder(color) {
      var flash = document.createElement('div');
      flash.className = 'easter-flash';
      flash.style.borderColor = color || '#FF6B9D';
      document.body.appendChild(flash);
      setTimeout(function() { flash.remove(); }, 500);
    }

    var milestoneEffects = {
      10: function() { rainbowGlow(800); spawnParticles(hearts, 15); showBubble('🎊 呜呜你把我戳秃了... (' + totalClicks + '次) 🎉'); },
      20: function() { rainbowGlow(1200); spawnParticles(hearts.concat(stars), 20); screenShake(3, 400); showBubble('🏆 你是魔鬼吗戳了我 ' + totalClicks + '次！！🌟'); flashBorder('#FFD700'); },
      30: function() { rainbowGlow(1500); spawnParticles(hearts.concat(stars, emojis), 25); screenShake(5, 500); emojiRain(8); showBubble('👑 封你为终极戳戳魔王！(' + totalClicks + '次) 我的眼泪汇成了河💎'); flashBorder('#7B68EE'); },
      50: function() { rainbowGlow(2000); spawnParticles(hearts.concat(stars, emojis), 35); screenShake(6, 600); emojiRain(15); showBubble('呜呜 ' + totalClicks + '次了！！你是魔鬼吗放过我！！😭🔥'); flashBorder('#FF4500'); },
      100: function() { rainbowGlow(3000); spawnParticles(hearts.concat(stars, emojis, ['🌌','🌠']), 50); screenShake(8, 800); emojiRain(25); showBubble('🌌 ' + totalClicks + '次... 我已经被你戳到怀疑人生了 你赢了呜呜呜🙇😭'); flashBorder('#FF6B9D'); }
    };

    function triggerMilestone(total) {
      var ms = [100, 50, 30, 20, 10];
      for (var i = 0; i < ms.length; i++) {
        if (total === ms[i] && milestoneEffects[ms[i]]) {
          milestoneEffects[ms[i]]();
          return true;
        }
      }
      return false;
    }

    function bounceEffect(el, intensity) {
      intensity = intensity || 1;
      el.style.transition = 'transform 0.08s';
      el.style.transform = 'scale(' + (0.85 - intensity * 0.02) + ')';
      setTimeout(function(e) { e.style.transform = 'scale(' + (1.1 + intensity * 0.02) + ')'; }, 80, el);
      setTimeout(function(e) { e.style.transform = 'scale(' + (0.95 - intensity * 0.01) + ')'; }, 160, el);
      setTimeout(function(e) { e.style.transform = 'scale(1)'; }, 240, el);
      setTimeout(function(e) { e.style.transition = ''; }, 300, el);
    }

    function showBubble(text) {
      var old = document.querySelector('.easter-bubble');
      if (old) old.remove();
      var wrapper = avatarEl.closest('.profile-avatar-wrapper') || avatarEl.parentElement;
      var bubble = document.createElement('div');
      bubble.className = 'easter-bubble';
      bubble.textContent = text;
      wrapper.appendChild(bubble);
      setTimeout(function() { bubble.remove(); }, 2500);
    }

    function handleTap(e) {
      if (e.type === 'touchstart') e.preventDefault();
      sessionClicks++; totalClicks++;
      clearTimeout(resetTimer);
      resetTimer = setTimeout(function() { sessionClicks = 0; }, 3000);
      localStorage.setItem('easter_total_clicks', String(totalClicks));
      bounceEffect(avatarEl, Math.min(totalClicks / 10, 3));
      spawnParticles(hearts, 2 + Math.floor(Math.random() * 5));
      if (triggerMilestone(totalClicks)) { sessionClicks = 0; return; }
      showBubble(getMsgBySession(sessionClicks, totalClicks));
      if (totalClicks >= 30 && Math.random() < 0.1) emojiRain(3);
      else if (totalClicks >= 50 && Math.random() < 0.15) screenShake(2, 200);
      else if (totalClicks >= 80 && Math.random() < 0.05) flashBorder('#FFD700');
    }

    avatarEl.addEventListener('click', handleTap);
    avatarEl.addEventListener('touchstart', handleTap, { passive: false });
  }
  window.renderProfileDetail = function(user) {
    var el = document.getElementById('profileDetailInfo');
    if (!el) return;
    var items = [];
    if (user.gender) {
      var genderIcon = { '男':'👦', '女':'👧', '保密':'🤫' };
      items.push('<span class="profile-tag">' + (genderIcon[user.gender] || '') + ' ' + escapeHtml(user.gender) + '</span>');
    }
    if (user.mbti) {
      items.push('<span class="profile-tag">🧠 ' + escapeHtml(user.mbti) + '</span>');
    }
    if (user.birthday) {
      var bd = user.birthday;
      if (typeof bd === 'string' && (bd.includes('T') || bd.includes(' '))) {
        var d = new Date(bd);
        bd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      }
      items.push('<span class="profile-tag">🎂 ' + escapeHtml(bd) + '</span>');
    }
    if (user.hobbies) {
      items.push('<span class="profile-tag">🎯 ' + escapeHtml(user.hobbies) + '</span>');
    }
    el.innerHTML = items.length > 0 ? items.join('') : '';
  }

  window.loadNotifySettings = async function() {
    var card = document.getElementById('notifySettingsCard');
    var list = document.getElementById('notifySettingsList');
    if (!card || !list) return;
    
    var user = getCurrentUser();
    if (!user) {
      card.style.display = 'none';
      return;
    }
    
    card.style.display = 'block';
    list.innerHTML = '<p role="status">正在加载通知设置…</p>';
    
    if (!user.email) {
      list.innerHTML = '<div class="notify-setting-item" style="grid-column:1/-1;justify-content:center;align-items:center;flex-direction:column;gap:10px;padding:20px;text-align:center;">' +
        '<span style="font-size:0.9rem;color:#9CA3AF;">📭 你还没有绑定邮箱</span>' +
        '<a href="/edit-profile" style="font-size:0.85rem;color:#FF6B9D;font-weight:600;">去编辑资料绑定邮箱 →</a>' +
      '</div>';
      return;
    }
    
    try {
      var json = await authFetch('/api/auth/notify-settings');
      var s;
      if (json && (json.code === 200 || json.code === 404)) {
        if (json.code === 404) {
          s = {
            notify_comment: 1, notify_like: 1, notify_mention: 1,
            notify_follower: 1, notify_post_approved: 1, notify_post_rejected: 1,
            notify_song_approved: 1, notify_song_rejected: 1, notify_song_played: 1,
            notify_feedback_reply: 1, notify_follow_post: 1
          };
        } else {
          s = json.data;
        }
      } else throw new Error('通知设置暂时无法加载');
      
      var items = [
        { key: 'notify_comment', emoji: '💬', label: '收到评论' },
        { key: 'notify_like', emoji: '❤️', label: '收到点赞' },
        { key: 'notify_mention', emoji: '📢', label: '被提及' },
        { key: 'notify_follower', emoji: '🌟', label: '新粉丝' },
        { key: 'notify_post_approved', emoji: '✅', label: '帖子审核通过' },
        { key: 'notify_post_rejected', emoji: '💔', label: '帖子审核未过' },
        { key: 'notify_song_approved', emoji: '🎵', label: '点歌审核通过' },
        { key: 'notify_song_rejected', emoji: '😢', label: '点歌审核未过' },
        { key: 'notify_song_played', emoji: '🎉', label: '点歌已播放' },
        { key: 'notify_feedback_reply', emoji: '💌', label: '反馈回复' },
        { key: 'notify_follow_post', emoji: '👀', label: '关注的人发帖' }
      ];
      
      list.innerHTML = items.map(function(item) {
        var checked = s[item.key] !== 0 ? 'checked' : '';
        return '<div class="notify-setting-item">' +
          '<span class="notify-setting-label"><span class="notify-emoji">' + item.emoji + '</span> ' + item.label + '</span>' +
          '<label class="notify-switch">' +
            '<input type="checkbox" aria-label="' + item.label + '邮件通知" data-key="' + item.key + '" ' + checked + ' onchange="saveNotifySetting(this)">' +
            '<span class="slider"></span>' +
          '</label>' +
        '</div>';
      }).join('');
    } catch (err) {
      list.innerHTML = '<div class="notify-settings-error" role="alert"><span>通知设置暂时无法加载</span><button type="button" onclick="loadNotifySettings()">重试</button></div>';
    }
  }

  window.saveNotifySetting = function(el) {
    if (el.disabled) return;
    el.disabled = true;
    var key = el.dataset.key;
    var val = el.checked ? 1 : 0;
    var data = {};
    data[key] = val;
    
    authFetch('/api/auth/notify-settings', {
      method: 'PUT',
      body: JSON.stringify(data)
    })
    .then(function(json) {
      if (json && json.code === 200) {
        showToast('设置保存成功', 'success');
      } else {
        showToast('保存失败: ' + (json?.message || '未知错误'), 'error');
        el.checked = !el.checked;
      }
    })
    .catch(function(err) {
      el.checked = !el.checked;
      showToast('保存失败，请重试', 'error');
    })
    .finally(function() { el.disabled = false; });
  }

  var setStat = function(id, val) {
    var el = document.getElementById(id);
    if (el) el.textContent = val != null ? val : 0;
  };
  window.setStat = setStat;

  var loadProfileStats = async function() {
    try {
      var user = getCurrentUser();
      var uid = user.id || user.userId;
      if (!uid) return;
      var json = await authFetch('/api/profile/' + uid);
      if (json.code === 200 && json.data) {
        var stats = json.data;
        setStat('profilePostCount', stats.post_count);
        setStat('profileCommentCount', stats.comment_count);
        setStat('profileLikeCount', stats.likes_count);
        setStat('profileFollowerCount', stats.followers_count || 0);
        setStat('profileFollowingCount', stats.following_count || 0);

        var cachedUser = getCurrentUser();
        if (cachedUser) {
          Object.assign(cachedUser, stats);
          var remembered = !!localStorage.getItem('token');
          saveAuth(getToken(), cachedUser, remembered);
          renderProfileDetail(cachedUser);
        }
        loadPointsInfo();
      } else {
      }
    } catch (e) {
      console.error('[Profile] 加载统计数据失败:', e);
    }
  };

  function renderPointsUnavailable() {
    var infoEl = document.getElementById('profileInfo');
    if (infoEl) infoEl.innerHTML = '<div class="profile-points-info" style="color:var(--text-light);font-size:0.82rem;text-align:center;">积分信息暂时无法加载</div>';
  }

  var CHECKIN_CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

  function getCheckinCacheKey() {
    var user = getCurrentUser();
    var userId = user && (user.id || user.userId || user.username);
    return userId ? 'profile-checkin-status:' + String(userId) : null;
  }

  function isCheckinStatus(data) {
    return !!data && typeof data === 'object' && !Array.isArray(data) &&
      Number.isFinite(Number(data.total_points)) &&
      Number.isFinite(Number(data.streak)) &&
      typeof data.checked_in === 'boolean';
  }

  function readCheckinCache() {
    var key = getCheckinCacheKey();
    if (!key) return null;
    try {
      var cached = JSON.parse(localStorage.getItem(key) || 'null');
      if (!cached || !Number.isFinite(cached.savedAt) || Date.now() - cached.savedAt > CHECKIN_CACHE_MAX_AGE || !isCheckinStatus(cached.data)) {
        localStorage.removeItem(key);
        return null;
      }
      return cached.data;
    } catch (e) {
      return null;
    }
  }

  function writeCheckinCache(data) {
    var key = getCheckinCacheKey();
    if (!key || !isCheckinStatus(data)) return;
    try {
      localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), data: data }));
    } catch (e) {
    }
  }

  function renderPointsInfo(data) {
    var html = '<div class="profile-points-info"><div class="profile-points-summary"><div class="profile-points-total"><span>我的积分</span><strong>' + data.total_points + '</strong></div>';
    if (data.level) html += '<span class="profile-level-name">' + escapeHtml(data.level.title_name) + '</span>';
    html += '</div><div class="profile-checkin-row"><span>连续签到 <strong>' + data.streak + '</strong> 天</span>';
    if (!data.checked_in) {
      html += '<button class="btn-checkin" onclick="doProfileCheckin()">签到</button>';
    } else {
      html += '<span class="profile-checkin-done">✓ 已签到</span>';
    }
    html += '</div>';
    if (data.streak_goal) html += '<div class="profile-checkin-encouragement">' + escapeHtml(data.streak_goal.message) + '</div>';
    if (data.next_checkin_title) html += '<div class="profile-checkin-title-goal">' + escapeHtml(data.next_checkin_title.message) + '</div>';
    if (data.next_level) html += '<div class="profile-points-next">距离「' + escapeHtml(data.next_level.title_name) + '」还需 ' + (data.next_level.min_points - data.total_points) + ' 积分</div>';
    html += '</div>';
    var infoEl = document.getElementById('profileInfo');
    if (infoEl) infoEl.innerHTML = html;
  }

  async function loadPointsInfo() {
    try {
      var d = await authFetch('/api/checkin/status');
      if (d && d.code === 200 && isCheckinStatus(d.data)) {
        writeCheckinCache(d.data);
        renderPointsInfo(d.data);
        return;
      }
      var cached = readCheckinCache();
      if (cached) {
        renderPointsInfo(cached);
        return;
      }
      renderPointsUnavailable();
    } catch (e) {
      var cached = readCheckinCache();
      if (cached) renderPointsInfo(cached);
      else renderPointsUnavailable();
    }
  }

  window.doProfileCheckin = function() {
    var btn = document.querySelector('.profile-points-info .btn-checkin');
    if (btn) { btn.disabled = true; btn.textContent = '签到中...'; }
    authFetch('/api/checkin', { method: 'POST' }).then(function(d) {
      if (d.code === 200) {
        showToast('签到成功 +' + d.data.points_earned + '分' + (d.data.bonus > 0 ? ' (连续加成+' + d.data.bonus + ')' : ''));
        loadPointsInfo();
        var tabContent = document.querySelector('.profile-tab-content.active');
        if (tabContent && tabContent.id === 'tab-myposts') loadMyPosts();
      } else {
        showToast(d.message || '签到失败', 'error');
        if (btn) { btn.disabled = false; btn.textContent = '签到'; }
      }
    }).catch(function() { showToast('网络错误', 'error'); if (btn) { btn.disabled = false; btn.textContent = '签到'; } });
  };

  var tabsContainer = document.querySelector('.profile-tabs');
  if (tabsContainer) {
    tabsContainer.addEventListener('click', function(e) {
      var tab = e.target.closest('.profile-tab');
      if (!tab) return;

      var allTabs = tabsContainer.querySelectorAll('.profile-tab');
      for (var i = 0; i < allTabs.length; i++) {
        allTabs[i].classList.remove('active');
      }
      tab.classList.add('active');

      currentTab = tab.getAttribute('data-tab') || 'posts';
      document.querySelectorAll('.profile-tabs .profile-tab').forEach(function(button) {
        button.setAttribute('aria-pressed', button === tab ? 'true' : 'false');
      });
      loadTabData(false);
    });
  }

  function loadTabData(append) {
    if (!append) {
      postsCurrentPage = 1;
      favsCurrentPage = 1;
    }
    switch (currentTab) {
      case 'posts':
        loadMyPosts(append);
        break;
      case 'favorites':
        loadMyFavorites(append);
        break;
      case 'songs':
        loadMySongs(append);
        break;
      case 'notifications':
        loadNotifications(append);
        break;
      default:
        loadMyPosts(append);
    }
  }

  window.retryProfileTab = function() {
    loadTabData(false);
  };

  function updateLoadMoreBtn(currentPage, totalPages) {
    if (loadMoreBtn) {
      if (currentPage >= totalPages) {
        loadMoreBtn.style.display = 'none';
      } else {
        loadMoreBtn.style.display = 'block';
      }
    }
  }
  
  window.updateLoadMoreBtn = updateLoadMoreBtn;
  window.updateNotificationBadge = updateNotificationBadge;
  window.markAllAsRead = markAllAsRead;
  window.markAsRead = markAsRead;
  window.loadNotifications = loadNotifications;
  window.loadNotificationCount = loadNotificationCount;

  async function loadMyPosts(append) {
    if (isLoading) return;
    isLoading = true;

    if (!append && postListEl) {
      postListEl.innerHTML = '<div class="profile-tab-state profile-tab-loading" role="status" aria-live="polite"><span class="loading-spinner" aria-hidden="true"></span><p>加载中...</p></div>';
    }

    try {
      var data = await authFetch('/api/posts/user/my?page=' + postsCurrentPage + '&limit=10');
      isLoading = false;

      if (data.code === 200) {
        var posts = data.data.posts || data.data || [];
        postsTotalPages = data.data.totalPages || 1;
        renderPostList(posts, append);
        updateLoadMoreBtn(postsCurrentPage, postsTotalPages);
      } else {
        if (!append && postListEl) postListEl.innerHTML = '<div class="profile-tab-state profile-tab-error" role="alert"><p>' + escapeHtml(data.message || '内容暂时无法加载') + '</p><button type="button" onclick="window.retryProfileTab()">重新加载</button></div>';
        showToast(data.message || '加载失败', 'error');
      }
    } catch (err) {
      isLoading = false;
      console.error('加载我的帖子失败:', err);
      if (!append && postListEl) postListEl.innerHTML = '<div class="profile-tab-state profile-tab-error" role="alert"><p>网络不稳定，请稍后重试</p><button type="button" onclick="window.retryProfileTab()">重新加载</button></div>';
      showToast('网络错误', 'error');
    }
  }

  async function loadMyFavorites(append) {
    if (isLoading) return;
    isLoading = true;

    if (!append && postListEl) {
      postListEl.innerHTML = '<div class="profile-tab-state profile-tab-loading" role="status" aria-live="polite"><span class="loading-spinner" aria-hidden="true"></span><p>加载中...</p></div>';
    }

    try {
      var data = await authFetch('/api/posts/user/favorites?page=' + favsCurrentPage + '&limit=10');
      isLoading = false;

      if (data.code === 200) {
        var posts = data.data.posts || data.data || [];
        favsTotalPages = data.data.totalPages || 1;
        renderPostList(posts, append);
        updateLoadMoreBtn(favsCurrentPage, favsTotalPages);
      } else {
        if (!append && postListEl) postListEl.innerHTML = '<div class="profile-tab-state profile-tab-error" role="alert"><p>' + escapeHtml(data.message || '收藏暂时无法加载') + '</p><button type="button" onclick="window.retryProfileTab()">重新加载</button></div>';
        showToast(data.message || '加载失败', 'error');
      }
    } catch (err) {
      isLoading = false;
      console.error('加载我的收藏失败:', err);
      if (!append && postListEl) postListEl.innerHTML = '<div class="profile-tab-state profile-tab-error" role="alert"><p>网络不稳定，请稍后重试</p><button type="button" onclick="window.retryProfileTab()">重新加载</button></div>';
      showToast('网络错误', 'error');
    }
  }

  async function loadMySongs(append) {
    if (isLoading) return;
    isLoading = true;

    if (!append && postListEl) {
      postListEl.innerHTML = '<div class="profile-tab-state profile-tab-loading" role="status" aria-live="polite"><span class="loading-spinner" aria-hidden="true"></span><p>加载中...</p></div>';
    }

    try {
      var data = await authFetch('/api/songs/my');
      isLoading = false;

      if (data.code === 200) {
        var songs = data.data.songs || data.data || [];
        renderSongList(songs, append);
        if (loadMoreBtn) loadMoreBtn.style.display = 'none';
      } else {
        if (!append && postListEl) postListEl.innerHTML = '<div class="profile-tab-state profile-tab-error" role="alert"><p>' + escapeHtml(data.message || '点歌记录暂时无法加载') + '</p><button type="button" onclick="window.retryProfileTab()">重新加载</button></div>';
        showToast(data.message || '加载失败', 'error');
      }
    } catch (err) {
      isLoading = false;
      console.error('加载我的点歌失败:', err);
      if (!append && postListEl) postListEl.innerHTML = '<div class="profile-tab-state profile-tab-error" role="alert"><p>网络不稳定，请稍后重试</p><button type="button" onclick="window.retryProfileTab()">重新加载</button></div>';
      showToast('网络错误', 'error');
    }
  }

  function renderPostList(posts, append) {
    if (!postListEl) return;

    if (!posts || posts.length === 0) {
      postListEl.innerHTML = '<div class="empty-state"><p>暂无内容</p></div>';
      return;
    }

    var html = '';
    posts.forEach(function(post) {
      html += renderPostCard(post);
    });

    if (append) {
      postListEl.insertAdjacentHTML('beforeend', html);
    } else {
      postListEl.innerHTML = html;
    }
  }

  function renderProfileAuthorBadges(post) {
    if (post.is_anonymous) return '';
    var roleMap = { super_admin: '👑 超级管理员', admin: '🛡️ 管理员', reviewer: '✅ 审核员', radio_admin: '📻 广播管理员' };
    var role = Object.prototype.hasOwnProperty.call(roleMap, post.author_role) ? roleMap[post.author_role] : '';
    var html = role ? '<span class="role-badge role-' + post.author_role.replace(/_/g, '-') + '">' + role + '</span>' : '';
    var titles = Array.isArray(post.author_titles) ? post.author_titles.slice(0, 5) : [];
    titles.forEach(function(title) {
      if (!title || !title.title_name) return;
      var color = typeof title.title_color === 'string' && CSS.supports('color', title.title_color) ? title.title_color : '#b73768';
      var background = typeof title.title_bg === 'string' && CSS.supports('color', title.title_bg) ? title.title_bg : 'rgba(217,70,125,.08)';
      html += '<span class="title-badge" style="color:' + escapeHtml(color) + ';background:' + escapeHtml(background) + '">' + escapeHtml(title.icon || '⭐') + ' ' + escapeHtml(title.title_name) + '</span>';
    });
    return html ? '<span class="profile-author-badges">' + html + '</span>' : '';
  }

  function renderPostCard(post) {
    var images = post.images || [];
    if (typeof images === 'string') {
      try { images = JSON.parse(images); } catch (e) { images = []; }
    }

    var authorName = post.is_anonymous ? '匿名用户' : (post.author_name || '未知用户');
    var authorAvatar = post.is_anonymous ? '/uploads/avatars/default.png' : (post.author_avatar || '/uploads/avatars/default.png');

    var imageHtml = '';
    if (images.length > 0) {
      imageHtml = '<div class="post-images image-count-' + Math.min(images.length, 3) + '">';
      images.forEach(function(img) {
        imageHtml += '<img class="post-image" src="' + escapeHtml(img) + '" onclick="event.stopPropagation();previewImage(\'' + escapeHtml(img).replace(/'/g, "\\'") + '\')" loading="lazy">';
      });
      imageHtml += '</div>';
    }

    var videoUrl = typeof post.video_url === 'string' && /^\/uploads\/videos\/video_[A-Za-z0-9_-]+\.(?:mp4|webm|ogv)$/i.test(post.video_url)
      ? post.video_url
      : '';
    var videoHtml = videoUrl
      ? '<div class="post-video-wrap profile-post-video-wrap" onclick="event.stopPropagation()"><video class="post-video" controls preload="metadata" playsinline src="' + escapeHtml(videoUrl) + '"></video></div>'
      : '';

    var pollPreviewHtml = '';
    if (post.poll_type) {
      var pollLabel = post.poll_type === 'multiple' ? '多选' : '单选';
      pollPreviewHtml = '<div class="profile-poll-preview">📊 投票 <span class="profile-poll-label">' + pollLabel + '</span></div>';
    }

    var cachedLikeStatus = getCachedLikeStatus(post.id);
    var isLiked = cachedLikeStatus !== null ? cachedLikeStatus : (post.is_liked || false);

    var authorCardClass = (!post.is_anonymous && post.author_id) ? ' user-card-trigger' : '';
    var authorCardAttr = (!post.is_anonymous && post.author_id) ? ' data-user-id="' + post.author_id + '" style="cursor:pointer;"' : '';

    var views = post.views || 0;
    var postStatus = post.status || 'approved';
    var postStatusMap = {
      pending: ['待审核', 'status-pending'],
      rejected: ['未通过', 'status-rejected']
    };
    var postStatusInfo = postStatusMap[postStatus] || postStatusMap.pending;
    var moderationHtml = postStatus === 'approved' ? '' : '<div class="profile-post-moderation">' +
      '<span class="status-badge ' + postStatusInfo[1] + '">' + postStatusInfo[0] + '</span>' +
      ((postStatus === 'pending' || postStatus === 'rejected')
        ? '<button type="button" class="profile-post-edit" onclick="event.stopPropagation();window.location.href=\'/edit-post/' + post.id + '\'">修改后重新提交</button>'
        : '') +
      (postStatus === 'rejected'
        ? '<div class="profile-post-reject-reason">拒绝理由：' + escapeHtml(post.reject_reason || '暂未提供具体理由，请联系管理员。') + '</div>'
        : '') +
      '</div>';

    return '<article class="post-card profile-my-post" data-id="' + post.id + '" onclick="window.location.href=\'/post/' + post.id + '\'">' +
      '<div class="profile-my-post-head">' +
        '<div class="post-user" style="flex:1;min-width:0;">' +
          '<img class="user-avatar' + authorCardClass + '"' + authorCardAttr + ' src="' + escapeHtml(authorAvatar) + '">' +
          '<div class="user-info">' +
            '<div class="profile-post-author"><span class="user-name' + authorCardClass + '"' + authorCardAttr + '>' + escapeHtml(authorName) + '</span>' + renderProfileAuthorBadges(post) + '</div>' +
            '<div class="post-time">' + (post.time_ago || '') + '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      moderationHtml + window.PostResolution.badge(post) +
      (post.title ? '<h3 class="profile-post-title">' + escapeHtml(post.title) + '</h3>' : '') +
      '<div class="post-content">' + convertContentWithLinks(post.content || '') + '</div>' +
      imageHtml +
      videoHtml +
      pollPreviewHtml +
      '<div class="post-actions">' +
        '<button class="profile-post-action ' + (isLiked ? 'liked' : '') + '" aria-label="点赞" aria-pressed="' + !!isLiked + '" onclick="event.stopPropagation();toggleLike(' + post.id + ',this)">' +
          '<span class="profile-post-action-icon action-icon">' + renderProfileHeartIcon(isLiked) + '</span>' +
          '<span class="profile-action-num">' + (post.likes_count || 0) + '</span>' +
        '</button>' +
        '<button class="profile-post-action" aria-label="查看评论" onclick="event.stopPropagation();window.location.href=\'/post/' + post.id + '#comments\'" title="查看评论">' +
          '<span class="profile-post-action-icon">' + renderProfileCommentIcon() + '</span>' +
          '<span class="profile-action-num">' + (post.comments_count || 0) + '</span>' +
        '</button>' +
        '<button class="profile-post-action ' + (post.is_favorited ? 'favorited' : '') + '" aria-label="收藏" aria-pressed="' + !!post.is_favorited + '" onclick="event.stopPropagation();handleProfileFavorite(' + post.id + ', this)" title="收藏">' +
          '<span class="profile-post-action-icon action-icon">' + renderBookmarkIcon(!!post.is_favorited) + '</span>' +
        '</button>' +
        '<span class="profile-post-views" aria-label="浏览量 ' + views + '">' +
          '<svg class="ui-action-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>' +
          '<span>' + views + '</span>' +
        '</span>' +
        '<button class="profile-post-action profile-action-del" aria-label="删除帖子" onclick="event.stopPropagation();deletePost(' + post.id + ', this)" title="删除">' +
          '<span class="profile-post-action-icon">' + renderRemoveIcon() + '</span>' +
        '</button>' +
      '</div>' +
    '</article>';
  }

  window.deletePost = async function(postId, btn) {
    if (!confirm('确定要删除这条帖子吗？\n\n删除后不可恢复！')) return;
    if (!confirm('⚠️ 再次确认：真的要删除吗？')) return;
    
    try {
      var data = await authFetch('/api/posts/' + postId, { method: 'DELETE' });
      if (data.code === 200) {
        showToast('删除成功', 'success');
        var card = btn.closest('.post-card');
        if (card) {
          card.style.opacity = '0';
          card.style.transform = 'translateX(-20px)';
          card.style.transition = 'all 0.3s';
          setTimeout(function() {
            card.remove();
            var postListEl = document.getElementById('tabContent');
            if (postListEl && postListEl.querySelectorAll('.post-card').length === 0) {
              postListEl.innerHTML = '<div class="empty-state"><p>暂无内容</p></div>';
            }
          }, 300);
        }
      } else {
        showToast(data.message || '删除失败', 'error');
      }
    } catch (err) {
      showToast('网络错误', 'error');
    }
  }

  function renderSongList(songs, append) {
    if (!postListEl) return;

    if (!songs || songs.length === 0) {
      postListEl.innerHTML = '<div class="empty-state"><p>暂无点歌记录</p></div>';
      return;
    }

    var html = '';
    songs.forEach(function(song) {
      var statusText = '待审核';
      var statusClass = 'status-pending';
      if (song.status === 'approved') {
        statusText = '已通过';
        statusClass = 'status-approved';
      } else if (song.status === 'rejected') {
        statusText = '已拒绝';
        statusClass = 'status-rejected';
      } else if (song.status === 'played') {
        statusText = '已播放';
        statusClass = 'status-played';
      }

      var isAnonymous = song.is_anonymous;
      var senderName = isAnonymous ? '匿名用户' : '我';

      var deleteBtnHtml = '';
      if (song.status === 'pending') {
        deleteBtnHtml = '<button class="action-btn delete-btn" onclick="event.stopPropagation();deleteSong(' + song.id + ', this)" title="取消点歌" style="color: #EF4444; margin-left: 8px;">' +
            '<span class="action-icon">' + renderRemoveIcon() + '</span>' +
        '</button>';
      }

      html += '<div class="post-card">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">' +
          '<div style="display:flex;align-items:center;gap:8px;">' +
            '<span style="font-size:1.3rem;">🎵</span>' +
            '<span style="font-weight:600;">' + escapeHtml(song.song_name || '') + '</span>' +
            '<span style="color:#9CA3AF;font-size:0.85rem;">- ' + escapeHtml(song.artist || '') + '</span>' +
          '</div>' +
          '<div style="display:flex;align-items:center;">' +
            '<span class="status-badge ' + statusClass + '">' + statusText + '</span>' +
            deleteBtnHtml +
          '</div>' +
        '</div>' +
        '<div style="font-size:0.9rem;color:#6B7280;margin-bottom:8px;">' +
          '送给：<span style="color:#FF6B9D;">' + escapeHtml(song.to_whom || '') + '</span>' +
        '</div>' +
        (song.status === 'rejected' ? '<div style="font-size:0.85rem;color:#B42318;background:#FFF1F0;border-radius:8px;padding:8px 10px;margin-bottom:8px;">拒绝理由：' + escapeHtml(song.reject_reason || '暂未提供具体理由，请联系管理员。') + '</div>' : '') +
        (song.message ? '<div style="font-size:0.9rem;padding:10px;background:#FFF5F7;border-radius:8px;margin-bottom:8px;">' + escapeHtml(song.message) + '</div>' : '') +
        '<div style="display:flex;align-items:center;justify-content:space-between;font-size:0.8rem;color:#9CA3AF;">' +
          '<span>点歌人：' + escapeHtml(senderName) + '</span>' +
          '<span>' + (song.time_ago || formatTime(song.created_at)) + '</span>' +
        '</div>' +
      '</div>';
    });

    if (append) {
      postListEl.insertAdjacentHTML('beforeend', html);
    } else {
      postListEl.innerHTML = html;
    }
  }

  window.deleteSong = async function(songId, btn) {
    if (!confirm('确定要取消这首点歌吗？')) return;
    
    try {
      var data = await authFetch('/api/songs/' + songId, { method: 'DELETE' });
      if (data.code === 200) {
        showToast('已取消点歌', 'success');
        var card = btn.closest('.post-card');
        if (card) {
          card.style.opacity = '0';
          card.style.transform = 'translateX(-20px)';
          card.style.transition = 'all 0.3s';
          setTimeout(function() {
            card.remove();
            var postListEl = document.getElementById('tabContent');
            if (postListEl && postListEl.querySelectorAll('.post-card').length === 0) {
              postListEl.innerHTML = '<div class="empty-state"><p>暂无点歌记录</p></div>';
            }
          }, 300);
        }
      } else {
        showToast(data.message || '取消失败', 'error');
      }
    } catch (err) {
      showToast('网络错误', 'error');
    }
  }

  if (loadMoreBtn) {
    loadMoreBtn.addEventListener('click', function() {
      if (currentTab === 'posts') {
        postsCurrentPage++;
        loadMyPosts(true);
      } else if (currentTab === 'favorites') {
        favsCurrentPage++;
        loadMyFavorites(true);
      }
    });
  }

  var scrollTimer = null;
  window.addEventListener('scroll', function() {
    if (scrollTimer) return;
    scrollTimer = setTimeout(function() {
      scrollTimer = null;
      if (isLoading) return;
      if (!loadMoreBtn || loadMoreBtn.style.display === 'none') return;
      var scrollTop = window.pageYOffset || document.documentElement.scrollTop;
      var windowHeight = window.innerHeight;
      var docHeight = document.documentElement.scrollHeight;
      if (scrollTop + windowHeight >= docHeight - 300) {
        if (currentTab === 'posts') {
          postsCurrentPage++;
          loadMyPosts(true);
        } else if (currentTab === 'favorites') {
          favsCurrentPage++;
          loadMyFavorites(true);
        }
      }
    }, 300);
  }, { passive: true });

  var viewUserId = getUrlParam('user_id');
  if (viewUserId) {
    loadOtherUser(viewUserId);
  } else {
    loadUserInfo();
    loadTabData(false);
    loadNotificationCount();
    if (requestedTab && currentTab !== 'posts') {
      setTimeout(function() { var section = document.querySelector('.profile-tabs-section'); if (section) section.scrollIntoView({ block: 'start', behavior: getMotionSafeScrollBehavior() }); }, 0);
    }
    if (new URLSearchParams(location.search).get('feedback') === '1') {
      setTimeout(function() { window.toggleFeedbackForm(); var button = document.getElementById('feedbackToggleBtn'); if (button) button.scrollIntoView({ block: 'center' }); }, 0);
    }
  }

  var editProfileBtn = document.getElementById('editProfileBtn');
  var editModal = document.getElementById('editModal');
  var editModalClose = document.getElementById('editModalClose');
  var editModalCancel = document.getElementById('editModalCancel');
  var editSaveBtn = document.getElementById('editSaveBtn');
  var editNickname = document.getElementById('editNickname');
  var editEmail = document.getElementById('editEmail');
  var editBirthday = document.getElementById('editBirthday');
  var editMbti = document.getElementById('editMbti');
  var editGender = document.getElementById('editGender');
  var editHobbies = document.getElementById('editHobbies');
  var editAvatarPreview = document.getElementById('editAvatarPreview');
  var editAvatarInput = document.getElementById('editAvatarInput');
  var avatarUploadArea = document.getElementById('avatarUploadArea');

  if (editProfileBtn) {
    editProfileBtn.addEventListener('click', function() {
      var user = getCurrentUser();
      if (editNickname) editNickname.value = user.nickname || '';
      if (editEmail) editEmail.value = user.email || '';
      if (editBirthday) {
        var birthday = user.birthday;
        if (birthday) {
          if (birthday.includes && birthday.includes('T')) {
            birthday = birthday.split('T')[0];
          }
          editBirthday.value = birthday;
        } else {
          editBirthday.value = '';
        }
      }
      if (editMbti) {
        editMbti.value = user.mbti || '';
      }
      if (editGender) {
        editGender.value = user.gender || '';
        var genderTabs = document.querySelectorAll('.edit-gender-tab');
        genderTabs.forEach(function(tab) {
          tab.style.background = '#fff';
          tab.style.borderColor = '#ddd';
          if (tab.getAttribute('data-value') === user.gender) {
            tab.style.background = 'rgba(255, 107, 157, 0.1)';
            tab.style.borderColor = 'var(--primary)';
          }
        });
      }
      if (editHobbies) editHobbies.value = user.hobbies || '';
      if (editAvatarPreview) editAvatarPreview.src = user.avatar || '/uploads/avatars/default.png';
      if (editModal) editModal.style.display = 'flex';
    });
  }

  function closeEditModal() {
    if (editModal) editModal.style.display = 'none';
  }
  if (editModalClose) editModalClose.addEventListener('click', closeEditModal);
  if (editModalCancel) editModalCancel.addEventListener('click', closeEditModal);
  if (editModal) editModal.addEventListener('click', function(e) {
    if (e.target === editModal) closeEditModal();
  });
  
  var genderTabs = document.querySelectorAll('.edit-gender-tab');
  if (genderTabs) {
    genderTabs.forEach(function(tab) {
      tab.addEventListener('click', function() {
        genderTabs.forEach(function(t) { 
          t.style.background = '#fff'; 
          t.style.borderColor = '#ddd';
        });
        tab.style.background = 'var(--primary-light)';
        tab.style.borderColor = 'var(--primary)';
        if (editGender) editGender.value = tab.getAttribute('data-value');
      });
    });
  }

  if (avatarUploadArea && editAvatarInput) {
    avatarUploadArea.addEventListener('click', function() {
      editAvatarInput.click();
    });
    editAvatarInput.addEventListener('change', function() {
      var file = this.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        showToast('头像图片不能超过2MB', 'error');
        return;
      }
      var reader = new FileReader();
      reader.onload = function(e) {
        editAvatarPreview.src = e.target.result;
      };
      reader.readAsDataURL(file);
      var formData = new FormData();
      formData.append('avatar', file);
      fetch('/api/upload/avatar', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + getToken() },
        body: formData
      }).then(function(res) { return res.json(); }).then(function(data) {
        if (data.code === 200) {
          var user = getCurrentUser();
          user.avatar = data.data.avatar;
          var remembered = !!localStorage.getItem('token');
          saveAuth(getToken(), user, remembered);
          loadUserInfo();
          showToast('头像更新成功');
        } else {
          showToast(data.message || '头像上传失败', 'error');
        }
      }).catch(function() {
        showToast('头像上传失败', 'error');
      });
    });
  }

  if (editSaveBtn) {
    editSaveBtn.addEventListener('click', function() {
      var newNickname = editNickname ? editNickname.value.trim() : '';
      var newEmail = editEmail ? editEmail.value.trim() : '';
      var newBirthday = editBirthday ? editBirthday.value : '';
      var newMbti = editMbti ? editMbti.value : '';
      var newGender = editGender ? editGender.value : '';
      var newHobbies = editHobbies ? editHobbies.value.trim() : '';
      
      if (!newNickname) {
        showToast('昵称不能为空', 'error');
        return;
      }
      if (newNickname.length > 20) {
        showToast('昵称不能超过20个字符', 'error');
        return;
      }
      if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
        showToast('邮箱格式不正确', 'error');
        return;
      }
      editSaveBtn.disabled = true;
      editSaveBtn.textContent = '保存中...';
      var updateData = {
        nickname: newNickname
      };
      if (newEmail) {
        updateData.email = newEmail;
      }
      if (newBirthday) updateData.birthday = newBirthday;
      if (newMbti) updateData.mbti = newMbti;
      if (newGender) updateData.gender = newGender;
      if (newHobbies) updateData.hobbies = newHobbies;
      authFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify(updateData)
      }).then(function(data) {
        editSaveBtn.disabled = false;
        editSaveBtn.textContent = '💾 保存';
        if (data.code === 200) {
          var user = getCurrentUser();
          user.nickname = newNickname;
          user.email = newEmail || null;
          user.birthday = newBirthday || null;
          user.mbti = newMbti || null;
          user.gender = newGender || null;
          user.hobbies = newHobbies || null;
          if (data.data) {
            if (data.data.birthday) {
              var bdStr = String(data.data.birthday);
              data.data.birthday = bdStr.split('T')[0].split(' ')[0];
            }
            Object.assign(user, data.data);
          }
          var remembered = !!localStorage.getItem('token');
          saveAuth(getToken(), user, remembered);
          loadUserInfo();
          closeEditModal();
          showToast('资料更新成功');
        } else {
          showToast(data.message || '更新失败', 'error');
        }
      }).catch(function() {
        editSaveBtn.disabled = false;
        editSaveBtn.textContent = '保存';
        showToast('网络错误', 'error');
      });
    });
  }

  var passwordPanel = document.getElementById('passwordPanel');
  var passwordPanelClose = document.getElementById('passwordPanelClose');
  var passwordPanelCancel = document.getElementById('passwordPanelCancel');
  var passwordSaveBtn = document.getElementById('passwordSaveBtn');
  var changePasswordBtn = document.getElementById('changePasswordBtn');

  function openPasswordPanel() {
    if (passwordPanel) {
      passwordPanel.style.display = 'flex';
      passwordPanel.classList.add('show');
    }
  }

  function closePasswordPanel() {
    if (passwordPanel) {
      passwordPanel.classList.remove('show');
      setTimeout(function() {
        passwordPanel.style.display = 'none';
      }, 300);
    }
    var oldPwd = document.getElementById('oldPassword');
    var newPwd = document.getElementById('newPassword');
    var confirmPwd = document.getElementById('confirmNewPassword');
    if (oldPwd) oldPwd.value = '';
    if (newPwd) newPwd.value = '';
    if (confirmPwd) confirmPwd.value = '';
    var strengthFill = document.getElementById('strengthFill');
    var strengthText = document.getElementById('strengthText');
    if (strengthFill) strengthFill.style.width = '0%';
    if (strengthText) strengthText.textContent = '请输入新密码';
  }

  if (changePasswordBtn) {
    changePasswordBtn.addEventListener('click', openPasswordPanel);
  }

  if (passwordPanelClose) passwordPanelClose.addEventListener('click', closePasswordPanel);
  if (passwordPanelCancel) passwordPanelCancel.addEventListener('click', closePasswordPanel);
  if (passwordPanel) {
    passwordPanel.addEventListener('click', function(e) {
      if (e.target === passwordPanel) closePasswordPanel();
    });
  }

  document.querySelectorAll('.password-visibility-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var targetId = this.getAttribute('data-target');
      var input = document.getElementById(targetId);
      if (input) {
        if (input.type === 'password') {
          input.type = 'text';
          this.querySelector('.visibility-icon').textContent = '🙈';
        } else {
          input.type = 'password';
          this.querySelector('.visibility-icon').textContent = '👁️';
        }
      }
    });
  });

  if (passwordSaveBtn) {
    passwordSaveBtn.addEventListener('click', function() {
      var oldPwd = document.getElementById('oldPassword').value;
      var newPwd = document.getElementById('newPassword').value;
      var confirmPwd = document.getElementById('confirmNewPassword').value;
      if (!oldPwd || !newPwd || !confirmPwd) {
        showToast('请填写所有密码字段', 'error');
        return;
      }
      if (newPwd.length < 6) {
        showToast('新密码至少需要6个字符', 'error');
        return;
      }
      if (newPwd !== confirmPwd) {
        showToast('两次输入的新密码不一致', 'error');
        return;
      }
      passwordSaveBtn.disabled = true;
      passwordSaveBtn.innerHTML = '<span class="btn-icon">⏳</span><span>处理中...</span>';
      authFetch('/api/auth/password', {
        method: 'PUT',
        body: JSON.stringify({ oldPassword: oldPwd, newPassword: newPwd })
      }).then(function(data) {
        passwordSaveBtn.disabled = false;
        passwordSaveBtn.innerHTML = '<span class="btn-icon">💾</span><span>确认修改</span>';
        if (data.code === 200) {
          closePasswordPanel();
          showToast('密码修改成功，请重新登录');
          setTimeout(function() { logout(); }, 1500);
        } else {
          showToast(data.message || '修改失败', 'error');
        }
      }).catch(function() {
        passwordSaveBtn.disabled = false;
        passwordSaveBtn.innerHTML = '<span class="btn-icon">💾</span><span>确认修改</span>';
        showToast('网络错误', 'error');
      });
    });
  }

});

async function toggleLike(postId, btn) {
  if (!requireLogin()) return;
  if (window.isLiking) return;
  window.isLiking = true;
  try {
    var data = await authFetch('/api/posts/' + postId + '/like', { method: 'POST' });
    if (data.code === 200 && data.data && data.data.liked !== undefined) {
      var icon = btn.querySelector('.action-icon');
      var count = btn.querySelector('span:last-child');
      if (data.data.liked) {
        btn.classList.add('liked');
        if (icon) icon.innerHTML = renderProfileHeartIcon(true);
        btn.setAttribute('aria-pressed', 'true');
        if (data.data.likes_count !== undefined) {
          count.textContent = data.data.likes_count;
        }
        btn.classList.add('like-animate');
        setTimeout(function() {
          btn.classList.remove('like-animate');
        }, 400);
        cacheLikeStatus(postId, true);
      } else {
        btn.classList.remove('liked');
        if (icon) icon.innerHTML = renderProfileHeartIcon(false);
        btn.setAttribute('aria-pressed', 'false');
        if (data.data.likes_count !== undefined) {
          count.textContent = data.data.likes_count;
        }
        cacheLikeStatus(postId, false);
      }
    } else {
      showToast(data.message || '操作失败', 'error');
    }
  } catch (e) {
    showToast('网络错误', 'error');
  }
  window.isLiking = false;
}

function cacheLikeStatus(postId, isLiked) {
  try {
    var cache = JSON.parse(localStorage.getItem('likeCache') || '{}');
    cache[postId] = {
      isLiked: isLiked,
      timestamp: Date.now()
    };
    localStorage.setItem('likeCache', JSON.stringify(cache));
  } catch (e) {
    console.error('缓存点赞状态失败:', e);
  }
}

function getCachedLikeStatus(postId) {
  try {
    var cache = JSON.parse(localStorage.getItem('likeCache') || '{}');
    var cached = cache[postId];
    if (cached && Date.now() - cached.timestamp < 3600000) {
      return cached.isLiked;
    }
  } catch (e) {}
  return null;
}

async function toggleFavorite(postId, btn) {
  if (!requireLogin()) return;
  try {
    var data = await authFetch('/api/posts/' + postId + '/favorite', { method: 'POST' });
    if (data.code === 200) {
      var icon = btn.querySelector('.action-icon, .profile-action-icon');
      if (data.data.favorited) {
        btn.setAttribute('aria-pressed', 'true');
        btn.classList.add('favorited');
        if (icon) icon.innerHTML = renderBookmarkIcon(true);
      } else {
        btn.setAttribute('aria-pressed', 'false');
        btn.classList.remove('favorited');
        if (icon) icon.innerHTML = renderBookmarkIcon(false);
      }
    } else {
      showToast(data.message || '操作失败', 'error');
    }
  } catch (e) {
    showToast('网络错误', 'error');
  }
}

function handleProfileFavorite(postId, btn) {
  return toggleFavorite(postId, btn);
}

var notificationsCurrentPage = 1;
var notificationsTotalPages = 1;
var notificationsLoading = false;

async function loadNotifications(append) {
  if (notificationsLoading) return;
  notificationsLoading = true;

  var notificationsContainer = document.getElementById('tabContent');
  if (!append && notificationsContainer) {
    notificationsContainer.innerHTML = '<div class="profile-tab-state profile-tab-loading" role="status" aria-live="polite"><span class="loading-spinner" aria-hidden="true"></span><p>加载中...</p></div>';
  }

  try {
    var data = await authFetch('/api/notifications?page=' + notificationsCurrentPage + '&limit=20');
    notificationsLoading = false;

    if (data.code === 200) {
      var notifications = data.data.notifications || [];
      notificationsTotalPages = Math.ceil(data.data.total / 20) || 1;
      renderNotifications(notifications, append);
      updateLoadMoreBtn(notificationsCurrentPage, notificationsTotalPages);
      
      updateNotificationBadge(data.data.unread || 0);
    } else {
      if (!append && notificationsContainer) notificationsContainer.innerHTML = '<div class="profile-tab-state profile-tab-error" role="alert"><p>' + escapeHtml(data.message || '通知暂时无法加载') + '</p><button type="button" onclick="window.retryProfileNotifications()">重新加载</button></div>';
      showToast(data.message || '加载失败', 'error');
    }
  } catch (err) {
    notificationsLoading = false;
    console.error('加载通知失败:', err);
    if (!append && notificationsContainer) notificationsContainer.innerHTML = '<div class="profile-tab-state profile-tab-error" role="alert"><p>网络不稳定，请稍后重试</p><button type="button" onclick="window.retryProfileNotifications()">重新加载</button></div>';
    showToast('网络错误', 'error');
  }
}

window.retryProfileNotifications = function() {
  notificationsCurrentPage = 1;
  loadNotifications(false);
};

window.openProfileNotification = function(event, item) {
  if (event) event.stopPropagation();
  if (!item) return;
  if (event && event.target.closest('.notification-actions')) return;
  var relatedType = item.getAttribute('data-related-type');
  var relatedId = item.getAttribute('data-related-id');
  if (!relatedType || !relatedId) return;
  if (item.classList.contains('unread')) {
    fetch('/api/notifications/' + encodeURIComponent(item.dataset.id) + '/read', {
      method: 'PUT', keepalive: true, headers: { Authorization: 'Bearer ' + getToken() }
    }).catch(function() {});
    item.classList.remove('unread');
  }
  if (relatedType === 'post') {
    window.location.href = window.CampusWallNavigation
      ? window.CampusWallNavigation.notificationHref({ related_type: relatedType, related_id: relatedId, type: item.getAttribute('data-notification-type') })
      : '/post/' + encodeURIComponent(relatedId);
    return;
  }
  if (relatedType === 'song') {
    var songsTab = document.querySelector('.profile-tab[data-tab="songs"]');
    if (songsTab) songsTab.click();
  }
  if (relatedType === 'feedback') {
    var feedbackToggle = document.getElementById('feedbackToggleBtn');
    if (feedbackToggle && document.getElementById('feedbackInlineForm').style.display === 'none') feedbackToggle.click();
    if (feedbackToggle) feedbackToggle.scrollIntoView({ block: 'center', behavior: getMotionSafeScrollBehavior() });
  }
};

function renderNotifications(notifications, append) {
  var notificationsContainer = document.getElementById('tabContent');
  if (!notificationsContainer) return;

  if (!notifications || notifications.length === 0) {
    notificationsContainer.innerHTML = '<div class="notification-empty">' +
      '<div class="notification-empty-icon">🔔</div>' +
      '<div class="notification-empty-text">暂无通知</div>' +
    '</div>';
    return;
  }

  var html = '';
  
  if (!append) {
    html += '<div class="notification-toolbar">' +
      '<button class="btn-mark-all" onclick="markAllAsRead()">✓ 全部标记为已读</button>' +
      '<button class="btn-clear-all" onclick="clearAllNotifications()">🗑️ 清空通知</button>' +
    '</div>';
  }

  notifications.forEach(function(notification) {
    var iconClass = notification.type || 'system';
    var iconMap = {
      'comment': '💬',
      'like': '❤️',
      'system': '🔔',
      'mention': '@'
    };
    var icon = iconMap[iconClass] || '🔔';
    
    var timeAgo = getTimeAgo(notification.created_at);
    var unreadClass = notification.is_read === 0 ? 'unread' : '';
    var readAction = notification.is_read === 0
      ? '<button class="btn-read" onclick="markAsRead(' + notification.id + ', this)">已读</button>'
      : '<span class="notification-read-state">已读</span>';
    
    var relatedType = notification.related_type || '';
    var relatedId = notification.related_id == null ? '' : String(notification.related_id);
    var relatedAttrs = relatedType && relatedId
      ? ' data-related-type="' + escapeHtml(relatedType) + '" data-related-id="' + escapeHtml(relatedId) + '" data-notification-type="' + escapeHtml(notification.type || '') + '" role="button" tabindex="0" onclick="openProfileNotification(event, this)" onkeydown="if(event.target===this&&(event.key===\'Enter\'||event.key===\' \')){event.preventDefault();openProfileNotification(event,this)}"'
      : '';
    html += '<div class="notification-item ' + unreadClass + '" data-id="' + notification.id + '"' + relatedAttrs + '>' +
      '<div class="notification-icon ' + iconClass + '">' + icon + '</div>' +
      '<div class="notification-content">' +
        '<div class="notification-title">' + escapeHtml(notification.title) + '</div>' +
        '<div class="notification-text">' + escapeHtml(notification.content || '') + '</div>' +
        '<div class="notification-time">' + timeAgo + '</div>' +
        '<div class="notification-actions">' +
          readAction +
          '</div>' +
      '</div>' +
    '</div>';
  });

  var notificationsContainer = document.getElementById('tabContent');
  if (append) {
    notificationsContainer.insertAdjacentHTML('beforeend', html);
  } else {
    notificationsContainer.innerHTML = html;
  }
}

async function markAsRead(notificationId, btn) {
  try {
    var data = await authFetch('/api/notifications/' + notificationId + '/read', { method: 'PUT' });
    if (data.code === 200) {
      var item = btn.closest('.notification-item');
      if (item) {
        item.classList.remove('unread');
        btn.textContent = '已读';
        btn.disabled = true;
      }
      loadNotificationCount();
    }
  } catch (err) {
    console.error('[通知] 标记已读失败:', err);
    showToast('操作失败', 'error');
  }
}

async function markAllAsRead() {
  try {
    var data = await authFetch('/api/notifications/read-all', { method: 'PUT' });
    if (data.code === 200) {
      showToast('已全部标记为已读', 'success');
      var container = document.getElementById('tabContent');
      var items = container ? container.querySelectorAll('.notification-item') : [];
      items.forEach(function(item) {
        item.classList.remove('unread');
        var readBtn = item.querySelector('.btn-read');
        if (readBtn) {
          readBtn.textContent = '已读';
          readBtn.disabled = true;
        }
      });
      if (typeof window.updateNotificationBadge === 'function') window.updateNotificationBadge(0);
    } else {
      showToast(data.message || '标记失败', 'error');
    }
  } catch (err) {
    console.error('[通知] 标记全部已读失败:', err);
    showToast('操作失败', 'error');
  }
}

async function deleteNotification(notificationId, btn) {
  if (!confirm('确定要删除这条通知吗？')) return;
  
  try {
    var data = await authFetch('/api/notifications/' + notificationId, { method: 'DELETE' });
    if (data.code === 200) {
      var item = btn.closest('.notification-item');
      if (item) {
        item.style.opacity = '0';
        item.style.transform = 'translateX(-20px)';
        item.style.transition = 'all 0.3s';
        setTimeout(function() {
          item.remove();
        }, 300);
      }
      loadNotificationCount();
    }
  } catch (err) {
    showToast('删除失败', 'error');
  }
}

async function clearAllNotifications() {
  if (!confirm('确定要清空所有通知吗？此操作不可恢复！')) return;
  
  try {
    var data = await authFetch('/api/notifications', { method: 'DELETE' });
    if (data.code === 200) {
      showToast('已清空所有通知', 'success');
      notificationsCurrentPage = 1;
      loadNotifications(false);
    }
  } catch (err) {
    showToast('清空失败', 'error');
  }
}

function updateNotificationBadge(count) {
  var badge = document.getElementById('notificationBadge');
  if (badge) {
    if (count > 0) {
      badge.textContent = count > 99 ? '99+' : count;
      badge.style.display = 'inline-flex';
    } else {
      badge.style.display = 'none';
    }
  }
}

async function loadNotificationCount() {
  try {
    var data = await authFetch('/api/notifications/unread-count');
    if (data.code === 200) {
      updateNotificationBadge(data.data.count || 0);
    }
  } catch (err) {
    console.error('加载未读数量失败:', err);
  }
}

function getTimeAgo(dateStr) {
  if (!dateStr) return '';
  
  var now = new Date();
  var date = new Date(dateStr);
  var diff = Math.floor((now - date) / 1000);
  
  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
  if (diff < 2592000) return Math.floor(diff / 86400) + '天前';
  
  return date.toLocaleDateString('zh-CN');
}

function escapeHtml(text) {
  if (!text) return '';
  var div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function getUrlParam(name) {
  if (window.URLSearchParams) {
    return new URLSearchParams(window.location.search).get(name) || null;
  }
  var match = window.location.search.match(new RegExp('[?&]' + name + '=([^&#]*)'));
  return match ? decodeURIComponent(match[1] || '') : null;
}

async function loadOtherUser(userId) {
  var btns = document.querySelectorAll('.btn-edit-profile, #changePasswordBtn, #adminPanelBtn');
  btns.forEach(function(b) { b.style.display = 'none'; });

  var profileAvatar = document.getElementById('profileAvatar');
  var profileNickname = document.getElementById('profileNickname');
  var profileJoinTime = document.getElementById('profileJoinTime');
  var profileInfoEl = document.getElementById('profileInfo');
  var tabContent = document.getElementById('tabContent');

  if (!userId || userId === 'null' || userId === 'undefined') {
    console.error('[Profile-Other] 无效的userId:', userId);
    if (profileNickname) profileNickname.textContent = '用户ID无效';
    return;
  }

  var json;
  try {
    var url = '/api/profile/' + userId;
    var res = await fetch(url);
    if (!res.ok) {
      json = null;
    } else {
      json = await res.json();
    }
  } catch (fetchErr) {
    json = await new Promise(function(resolve) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', '/api/profile/' + userId, true);
      xhr.onreadystatechange = function() {
        if (xhr.readyState === 4) {
          try { resolve(JSON.parse(xhr.responseText)); }
          catch(e) { resolve(null); }
        }
      };
      xhr.onerror = function() { resolve(null); };
      xhr.send();
    });
  }

  if (json && json.code === 200) {
    try {
      var user = json.data;
      if (profileAvatar) profileAvatar.src = user.avatar || '/uploads/avatars/default.png';
      if (profileNickname) profileNickname.textContent = user.nickname || user.username;
      if (profileJoinTime) {
        var d = user.created_at ? new Date(user.created_at).toLocaleDateString('zh-CN', { year:'numeric', month:'long', day:'numeric' }) : '--';
        profileJoinTime.textContent = '注册时间：' + d;
      }
      if (profileInfoEl && user.role) {
        var roleMap = { super_admin:'🏆 超级管理员', admin:'👑 管理员', reviewer:'🎖️ 审核员', radio_admin:'🎵 电台管理员', user:'🌟 普通用户' };
        profileInfoEl.innerHTML = '<span style="display:inline-block;padding:6px 14px;background:#F3F4F6;color:#6B7280;border-radius:20px;font-weight:600;font-size:0.9rem;margin-top:8px;">' + (roleMap[user.role] || '普通用户') + '</span>';
      }
      renderProfileDetail(user);
      setStat('profilePostCount', user.post_count);
      setStat('profileCommentCount', user.comment_count);
      setStat('profileLikeCount', user.likes_count);
      setStat('profileFollowerCount', user.followers_count || 0);
      setStat('profileFollowingCount', user.following_count || 0);
      var tabs = document.querySelector('.profile-tabs');
      if (tabs) tabs.style.display = 'none';
      var loadMore = document.getElementById('loadMoreBtn');
      if (loadMore) loadMore.style.display = 'none';
      if (tabContent) {
        tabContent.innerHTML = '<div style="text-align:center;padding:30px;color:#999;">加载中...</div>';
        fetch('/api/posts?user_id=' + userId + '&limit=20&t=' + Date.now())
          .then(function(r) { return r.json(); })
          .then(function(j) {
            if (j.code === 200 && j.data && j.data.posts && j.data.posts.length > 0) {
              tabContent.innerHTML = j.data.posts.map(function(p) {
                var title = p.title || '';
                var txt = p.content || '';
                if (txt.length > 80) txt = txt.substring(0,80) + '…';
                return '<div class="post-card" data-id="' + p.id + '" onclick="window.location.href=\'/post/' + p.id + '\'" style="margin-bottom:10px;padding:14px;border:1px solid var(--border-color);border-radius:12px;cursor:pointer;background:var(--bg-card);">' +
                  (title ? '<div style="font-size:0.95rem;font-weight:600;color:var(--text-primary);margin-bottom:4px;">' + escapeHtml(title) + '</div>' : '') +
                  '<div style="font-size:0.85rem;color:var(--text-secondary);margin-bottom:6px;">' + escapeHtml(txt) + '</div>' +
                  '<div style="font-size:0.75rem;color:var(--text-light);">❤️ ' + (p.likes_count||0) + '  💬 ' + (p.comments_count||0) + '  👁️ ' + (p.views||0) + '</div>' +
                '</div>';
              }).join('');
            } else {
              tabContent.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">该用户暂无帖子</div>';
            }
          })
          .catch(function() { tabContent.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">加载失败</div>'; });
      }
    } catch (err) {
      var errMsg = err.message || String(err);
      if (profileNickname) profileNickname.textContent = '❌ ' + errMsg;
      if (tabContent) tabContent.innerHTML = '<div style="text-align:center;padding:40px;color:#EF4444;font-size:13px;">❌ ' + escapeHtml(errMsg) + '</div>';
    }
  } else {
    if (profileNickname) profileNickname.textContent = '用户不存在或数据异常';
    if (tabContent) tabContent.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">用户不存在或数据异常</div>';
  }
}

window.toggleFeedbackForm = function() {
  var form = document.getElementById('feedbackInlineForm');
  var arrow = document.getElementById('feedbackArrow');
  if (!form) return;
  var isOpen = form.style.display !== 'none';
  form.style.display = isOpen ? 'none' : 'block';
  if (arrow) arrow.textContent = isOpen ? '→' : '↓';
  if (!isOpen) loadFeedbackHistory();
};

window.loadFeedbackHistory = function() {
  var container = document.getElementById('fbHistory');
  if (!container) return;
  authFetch('/api/feedback/my')
    .then(function(d) {
      if (d.code !== 200 || !d.data || d.data.length === 0) {
        container.innerHTML = '<div style="text-align:center;padding:8px;color:var(--text-light);font-size:0.8rem;">暂无反馈记录</div>';
        return;
      }
      var html = '<div style="font-weight:600;font-size:0.85rem;margin-bottom:8px;color:var(--text-secondary);">📋 我的反馈</div>';
      d.data.slice(0, 5).forEach(function(f) {
        var statusMap = { pending: '⏳ 待处理', processing: '🔄 处理中', resolved: '✅ 已解决', closed: '📌 已关闭' };
        html += '<div style="padding:8px 10px;border-radius:8px;background:var(--bg-section);margin-bottom:6px;font-size:0.8rem;">'
          + '<div style="display:flex;justify-content:space-between;align-items:center;">'
          + '<span style="font-weight:600;color:var(--text-primary);">' + escapeHtml(f.title || f.type) + '</span>'
          + '<span style="font-size:0.7rem;color:var(--text-light);">' + (statusMap[f.status] || f.status) + '</span>'
          + '</div></div>';
      });
      container.innerHTML = html;
    }).catch(function() {
      container.innerHTML = '<div style="text-align:center;padding:8px;color:var(--text-light);font-size:0.8rem;">反馈记录暂时无法加载</div>';
    });
};

window.submitInlineFeedback = function() {
  var type = document.getElementById('fbType').value;
  var title = document.getElementById('fbTitle').value.trim();
  var content = document.getElementById('fbContent').value.trim();
  var contact = document.getElementById('fbContact').value.trim();
  var btn = document.getElementById('fbSubmitBtn');
  if (!title && !content) { showToast('请填写反馈内容', 'error'); return; }
  btn.disabled = true; btn.textContent = '⏳ 提交中...';
  authFetch('/api/feedback', { method: 'POST', body: JSON.stringify({ type: type, title: title, content: content, contact: contact }) })
    .then(function(data) {
      if (data.code === 200) {
        showToast('✅ 反馈提交成功！');
        document.getElementById('fbTitle').value = '';
        document.getElementById('fbContent').value = '';
        document.getElementById('fbContact').value = '';
        loadFeedbackHistory();
      } else {
        showToast(data.message || '提交失败', 'error');
      }
    }).catch(function() { showToast('网络错误', 'error'); })
    .finally(function() { btn.disabled = false; btn.textContent = '💬 提交反馈'; });
};


