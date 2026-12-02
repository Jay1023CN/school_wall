
window.registerEmailVerificationEnabled = false;
var registerEmailCountdownTimer = null;

function getSafeLoginRedirect() {
  var value = new URLSearchParams(window.location.search).get('redirect') || '/';
  if (value.charAt(0) !== '/' || value.indexOf('//') === 0 || value.indexOf('\\') !== -1) return '/';
  try {
    var target = new URL(value, window.location.origin);
    if (target.origin !== window.location.origin || /^\/(login|register)(\.html)?\/?$/.test(target.pathname)) return '/';
    return target.pathname + target.search + target.hash;
  } catch (_) { return '/'; }
}

async function loadRegisterOptions() {
  var group = document.getElementById('emailVerifyGroup');
  if (!group) return;
  try {
    var res = await fetch('/api/auth/register-options');
    var data = await res.json();
    window.registerEmailVerificationEnabled = data.code === 200 && data.data && data.data.emailVerificationEnabled === true;
    group.style.display = window.registerEmailVerificationEnabled ? '' : 'none';
    var codeInput = document.getElementById('emailCode');
    if (codeInput) codeInput.required = window.registerEmailVerificationEnabled;
  } catch (err) {
    window.registerEmailVerificationEnabled = false;
    group.style.display = 'none';
  }
}

window.sendRegisterEmailCode = async function() {
  if (!window.registerEmailVerificationEnabled) return;
  var emailEl = document.getElementById('email');
  var nicknameEl = document.getElementById('nickname');
  var email = emailEl ? emailEl.value.trim() : '';
  var btn = document.getElementById('sendEmailCodeBtn');
  var status = document.getElementById('emailCodeStatus');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showToast('请先填写正确的邮箱地址', 'error');
    if (emailEl) emailEl.focus();
    return;
  }
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  btn.textContent = '发送中...';
  if (status) {
    status.className = 'email-code-status';
    status.textContent = '正在发送验证码，请稍候...';
  }
  try {
    var res = await fetch('/api/auth/send-register-email-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, nickname: nicknameEl ? nicknameEl.value.trim() : '' })
    });
    var data = await res.json();
    if (data.code !== 200) {
      throw new Error(data.message || '验证码发送失败');
    }
    if (status) {
      status.className = 'email-code-status success';
      status.textContent = '验证码已发送，请检查收件箱（10分钟内有效）';
    }
    var remaining = 60;
    btn.textContent = remaining + ' 秒后重发';
    clearInterval(registerEmailCountdownTimer);
    registerEmailCountdownTimer = setInterval(function() {
      remaining--;
      if (remaining <= 0) {
        clearInterval(registerEmailCountdownTimer);
        btn.disabled = false;
        btn.textContent = '重新发送';
        return;
      }
      btn.textContent = remaining + ' 秒后重发';
    }, 1000);
  } catch (err) {
    if (status) {
      status.className = 'email-code-status error';
      status.textContent = err.message || '验证码发送失败，请稍后重试';
    }
    showToast(err.message || '验证码发送失败，请稍后重试', 'error');
    btn.disabled = false;
    btn.textContent = '发送验证码';
  }
}

document.addEventListener('DOMContentLoaded', function() {

  if (isLoggedIn()) {
    window.location.href = '/';
    return;
  }

  var rememberMeCheckbox = document.getElementById('rememberMe');
  if (rememberMeCheckbox) {
    rememberMeCheckbox.addEventListener('click', function(e) {
    });
    
    rememberMeCheckbox.addEventListener('change', function() {
      localStorage.setItem('lastRemember', this.checked ? 'true' : 'false');
    });
    
    var lastRemember = localStorage.getItem('lastRemember');
    if (lastRemember === 'true') {
      rememberMeCheckbox.checked = true;
    }
  }

  var loginForm = document.getElementById('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', function(e) {
      e.preventDefault();
      if (location.protocol === 'http:' && location.hostname === 'campus.example.com') {
        location.replace('https://campus.example.com' + location.pathname + location.search + location.hash);
        return;
      }

      var usernameEl = document.getElementById('username');
      var passwordEl = document.getElementById('password');
      var username = usernameEl.value.trim();
      var password = passwordEl.value;

      if (!username) {
        showToast('请输入用户名', 'error');
        usernameEl.focus();
        return;
      }
      if (!password) {
        showToast('请输入密码', 'error');
        passwordEl.focus();
        return;
      }

      var submitBtn = loginForm.querySelector('button[type="submit"]');
      var originalText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = '登录中...';

      var captchaGroup = document.getElementById('loginCaptchaGroup');
      var hasCaptcha = captchaGroup && captchaGroup.style.display !== 'none';
      var body = { username: username, password: password };
      if (hasCaptcha) {
        var captchaCodeEl = document.getElementById('captchaCode');
        body.captchaKey = window.loginCaptchaKey || '';
        body.captchaCode = captchaCodeEl ? captchaCodeEl.value.trim() : '';
      }

      authFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(body)
      }).then(function(data) {
        if (data.code === 200) {
          var rememberMe = document.getElementById('rememberMe');
          var remember = rememberMe ? rememberMe.checked : false;
          localStorage.setItem('lastRemember', remember ? 'true' : 'false');
          saveAuth(data.data.token, data.data.user, remember);
          showToast('登录成功');
          var staffRoles = ['reviewer', 'radio_admin', 'admin', 'super_admin'];
          if (staffRoles.indexOf(data.data.user.role) !== -1 && !new URLSearchParams(window.location.search).has('redirect')) {
            window.location.href = ADMIN_PAGE_PATH;
          } else {
            window.location.href = getSafeLoginRedirect();
          }
        } else {
          if (data.needCaptcha) {
            var captchaGroup = document.getElementById('loginCaptchaGroup');
            if (captchaGroup) {
              captchaGroup.style.display = 'flex';
              var event = new Event('loginCaptchaRequired');
              document.dispatchEvent(event);
            }
          }
          showToast(data.message || '登录失败', 'error');
          if (data.ban_reason) {
            setTimeout(function() { showBanNotice(data.ban_reason); }, 300);
          }
          submitBtn.disabled = false;
          submitBtn.textContent = originalText;
        }
      }).catch(function(err) {
        console.error('登录请求失败:', err);
        showToast('网络错误，请稍后重试', 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      });
    });
  }

  var registerForm = document.getElementById('registerForm');
  if (registerForm) {
    loadRegisterOptions();
    var registerEmailEl = document.getElementById('email');
    if (registerEmailEl) {
      registerEmailEl.addEventListener('input', function() {
        var codeInput = document.getElementById('emailCode');
        var status = document.getElementById('emailCodeStatus');
        if (codeInput) codeInput.value = '';
        if (status && window.registerEmailVerificationEnabled) {
          status.className = 'email-code-status';
          status.textContent = '邮箱已变更，请重新发送验证码';
        }
      });
    }
    registerForm.addEventListener('submit', function(e) {
      if (window.currentVerifyMethod === 'wechat' || document.getElementById('verifyWechat') && document.getElementById('verifyWechat').style.display !== 'none') {
        return;
      }
      e.preventDefault();

      var usernameEl = document.getElementById('username');
      var nicknameEl = document.getElementById('nickname');
      var emailEl = document.getElementById('email');
      var passwordEl = document.getElementById('password');
      var confirmEl = document.getElementById('confirmPassword');

      var username = usernameEl.value.trim();
      var nickname = nicknameEl.value.trim();
      var email = emailEl ? emailEl.value.trim() : '';
      var password = passwordEl.value;
      var confirmPassword = confirmEl.value;

      if (!username) {
        showToast('请输入用户名', 'error');
        usernameEl.focus();
        return;
      }
      if (username.length < 3) {
        showToast('用户名至少需要3个字符', 'error');
        usernameEl.focus();
        return;
      }
      if (!nickname) {
        showToast('请输入昵称', 'error');
        nicknameEl.focus();
        return;
      }
      if (!email) {
        showToast('请输入邮箱，用于接收通知和找回密码', 'error');
        emailEl.focus();
        return;
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showToast('请输入正确的邮箱格式', 'error');
        emailEl.focus();
        return;
      }
      var emailCodeEl = document.getElementById('emailCode');
      var emailCode = emailCodeEl ? emailCodeEl.value.trim() : '';
      if (window.registerEmailVerificationEnabled && !emailCode) {
        showToast('请输入邮箱验证码', 'error');
        if (emailCodeEl) emailCodeEl.focus();
        return;
      }
      if (!password) {
        showToast('请输入密码', 'error');
        passwordEl.focus();
        return;
      }
      if ([...password].length < 15) {
        showToast('密码至少需要15个字符', 'error');
        passwordEl.focus();
        return;
      }
      if (password !== confirmPassword) {
        showToast('两次输入的密码不一致', 'error');
        confirmEl.focus();
        return;
      }

      var submitBtn = registerForm.querySelector('button[type="submit"]');
      var originalText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = '注册中...';
      
      var captchaCodeEl = document.getElementById('captchaCode');
      var captchaCode = captchaCodeEl ? captchaCodeEl.value.trim() : '';
      var captchaKey = window.captchaKey || '';

      authFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ 
          username: username, 
          nickname: nickname, 
          email: email || null, 
          emailCode: emailCode,
          password: password,
          captchaKey: captchaKey,
          captchaCode: captchaCode
        })
      }).then(function(data) {
        if (data.code === 400 && data.message.includes('验证码')) {
          if (window.loadCaptcha) window.loadCaptcha();
        }
        if (data.code === 200) {
          showToast('注册成功，请登录');
          window.location.href = '/login';
        } else {
          showToast(data.message || '注册失败，请稍后重试', 'error');
          submitBtn.disabled = false;
          submitBtn.textContent = originalText;
        }
      }).catch(function(err) {
        console.error('注册请求失败:', err);
        showToast('网络错误，请稍后重试', 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      });
    });
  }

});

window.showBanNotice = function(reason) {
  var existing = document.getElementById('ban-notice-overlay');
  if (existing) existing.remove();
  var overlay = document.createElement('div');
  overlay.id = 'ban-notice-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);backdrop-filter:blur(4px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;';
  overlay.innerHTML = [
    '<div style="background:var(--bg-card,#fff);border-radius:20px;max-width:420px;width:100%;padding:32px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,0.15);animation:fadeIn 0.3s ease;">',
      '<div style="font-size:48px;margin-bottom:12px;">🔒</div>',
      '<h2 style="font-size:1.3rem;margin:0 0 8px;color:var(--text-primary,#1a1a2e);">账号已被封禁</h2>',
      '<div style="background:rgba(255,107,157,0.08);border-radius:12px;padding:14px;margin:16px 0;text-align:left;">',
        '<div style="font-size:0.8rem;color:var(--text-light,#888);margin-bottom:4px;">封禁原因</div>',
        '<div style="font-size:0.95rem;color:var(--text-primary,#1a1a2e);font-weight:500;">' + reason.replace(/</g,'&lt;').replace(/>/g,'&gt;') + '</div>',
      '</div>',
      '<p style="font-size:0.85rem;color:var(--text-secondary,#666);margin:0 0 20px;line-height:1.6;">如有疑问，请联系管理员申诉</p>',
      '<div style="background:linear-gradient(135deg,#667eea,#764ba2);border-radius:12px;padding:12px 16px;margin-bottom:16px;display:inline-flex;align-items:center;gap:8px;">',
        '<span style="color:white;font-size:0.85rem;">📧 admin@example.com</span>',
        '<button onclick="navigator.clipboard.writeText(\'admin@example.com\');this.textContent=\'✓已复制\';setTimeout(function(){this.textContent=\'📋复制\'},2000)" style="background:rgba(255,255,255,0.2);border:none;color:white;border-radius:8px;padding:4px 10px;font-size:0.8rem;cursor:pointer;">📋复制</button>',
      '</div>',
      '<button onclick="document.getElementById(\'ban-notice-overlay\').remove()" style="background:var(--bg-section,#f1f5f9);border:1px solid var(--border-color,#e2e8f0);border-radius:10px;padding:10px 24px;color:var(--text-secondary,#666);font-size:0.9rem;cursor:pointer;width:100%;">我知道了</button>',
    '</div>',
    '<style>@keyframes fadeIn{from{opacity:0;transform:scale(0.95)}to{opacity:1;transform:scale(1)}}</style>'
  ].join('\n');
  document.body.appendChild(overlay);
};
