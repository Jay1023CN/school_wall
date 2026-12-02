var agreements = {
    user: {
      title: '用户协议',
      content: '<h4>校园墙 用户协议</h4>' +
        '<p>欢迎使用校园墙服务！在使用本服务之前，请仔细阅读本协议。</p>' +
        '<h5>一、服务说明</h5>' +
        '<p>1.1 校园墙是一个校园匿名社交平台，为用户提供发帖、评论、点歌等功能。</p>' +
        '<p>1.2 用户在使用本服务时，应遵守当地法律法规，不得发布违法违规内容。</p>' +
        '<h5>二、用户行为规范</h5>' +
        '<p>2.1 用户不得发布以下内容：</p>' +
        '<ul><li>违反法律法规的信息</li><li>侵犯他人隐私、名誉的内容</li><li>虚假信息、谣言</li><li>垃圾广告、商业推广</li><li>暴力、色情、血腥内容</li><li>其他不当内容</li></ul>' +
        '<p>2.2 用户应尊重其他用户，不得骚扰、辱骂、威胁他人。</p>' +
        '<h5>三、账号管理</h5>' +
        '<p>3.1 用户应妥善保管自己的账号和密码，因个人保管不善造成的损失由用户自行承担。</p>' +
        '<p>3.2 管理员有权对违规用户进行警告、禁言、封禁等处理。</p>' +
        '<h5>四、免责声明</h5>' +
        '<p>4.1 用户在本平台发表的内容仅代表个人观点，与平台立场无关。</p>' +
        '<p>4.2 因网络特性，本平台无法完全监控用户发布的内容，如有侵权请及时联系删除。</p>' +
        '<h5>五、协议修改</h5>' +
        '<p>5.1 本平台有权随时修改本协议，修改后的协议一经公布即生效。</p>' +
        '<p>5.2 用户继续使用本服务，视为接受修改后的协议。</p>'
    },
    privacy: {
      title: '隐私政策',
      content: '<h4>校园墙 隐私政策</h4>' +
        '<p>校园墙非常重视用户的隐私保护，本政策说明了我们如何收集、使用和保护您的个人信息。</p>' +
        '<h5>一、信息收集</h5>' +
        '<p>1.1 我们收集的信息包括：</p>' +
        '<ul><li>注册信息：用户名、昵称、密码（加密存储）</li><li>使用信息：发帖、评论、点歌记录</li><li>设备信息：IP地址、设备类型</li><li>其他您主动提供的信息</li></ul>' +
        '<h5>二、信息使用</h5>' +
        '<p>2.1 我们使用收集的信息用于：</p>' +
        '<ul><li>提供和改进服务</li><li>处理用户反馈</li><li>安全监控和违规处理</li><li>法律法规要求的情况</li></ul>' +
        '<h5>三、信息保护</h5>' +
        '<p>3.1 我们采取多种安全措施保护您的信息，包括数据加密、访问控制等。</p>' +
        '<p>3.2 除法律法规要求外，我们不会向第三方出售或泄露您的个人信息。</p>' +
        '<h5>四、用户权利</h5>' +
        '<p>4.1 您有权查看自己的个人信息，发现错误可联系管理员修改。</p>' +
        '<p>4.2 您有权注销账号，注销后您的个人信息将被删除（法律法规要求保留的除外）。</p>' +
        '<h5>五、Cookies使用</h5>' +
        '<p>5.1 我们使用Cookies来保持登录状态和改善用户体验。</p>' +
        '<p>5.2 您可以在浏览器中禁用Cookies，但这可能影响部分功能。</p>' +
        '<h5>六、联系我们</h5>' +
        '<p>如您对隐私政策有任何疑问，请联系平台管理员。</p>'
    }
  };

  window.showAgreement = function(type) {
    var modal = document.getElementById('agreementModal');
    var title = document.getElementById('agreementTitle');
    var body = document.getElementById('agreementBody');

    if (agreements[type]) {
      title.textContent = agreements[type].title;
      body.innerHTML = agreements[type].content;
      modal.style.display = 'flex';
      document.body.style.overflow = 'hidden';
    }
  }

  window.closeAgreement = function() {
    var modal = document.getElementById('agreementModal');
    modal.style.display = 'none';
    document.body.style.overflow = 'auto';
  }

  document.addEventListener('click', function(e) {
    var modal = document.getElementById('agreementModal');
    if (e.target === modal) {
      closeAgreement();
    }
  });

  var currentVerifyMethod = 'captcha';
  window.switchVerifyMethod = function(method) {
    currentVerifyMethod = method;
    document.querySelectorAll('.verify-tab').forEach(function(t) {
      t.classList.toggle('active', t.dataset.method === method);
    });
    var captchaPanel = document.getElementById('verifyCaptcha');
    var captchaInput = document.getElementById('captchaCode');
    if (method === 'captcha' && window.registerEmailVerificationEnabled === true) {
      toggleCaptchaFallback(true);
    } else {
      captchaPanel.style.display = method === 'captcha' ? '' : 'none';
      captchaPanel.classList.remove('is-collapsed');
      if (captchaInput) captchaInput.required = method === 'captcha';
    }
    document.getElementById('verifyWechat').style.display = method === 'wechat' ? '' : 'none';
  }

  window.toggleCaptchaFallback = function(forceOpen) {
    var panel = document.getElementById('verifyCaptcha');
    var input = document.getElementById('captchaCode');
    var hint = document.getElementById('captchaFallbackHint');
    var toggle = document.getElementById('captchaFallbackToggle');
    if (!panel) return;
    var open = typeof forceOpen === 'boolean' ? forceOpen : panel.classList.contains('is-collapsed');
    panel.classList.toggle('is-collapsed', !open);
    panel.style.display = open ? '' : 'none';
    if (input) input.required = open;
    if (hint) hint.classList.toggle('is-open', open);
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? '收起图片校验' : '需要时展开';
    }
    if (open && !window.captchaKey && window.loadCaptcha) window.loadCaptcha();
  }

  function syncRegisterVerificationMode() {
    if (window.registerEmailVerificationEnabled !== true) return false;
    document.body.classList.add('email-verification-enabled');
    var captchaTab = document.querySelector('.verify-tab[data-method="captcha"]');
    var panel = document.getElementById('verifyCaptcha');
    var input = document.getElementById('captchaCode');
    var hint = document.getElementById('captchaFallbackHint');
    if (captchaTab) {
      captchaTab.hidden = true;
      captchaTab.classList.remove('active');
    }
    if (hint) hint.hidden = false;
    if (panel && !panel.classList.contains('captcha-fallback-open')) {
      panel.classList.add('is-collapsed');
      panel.style.display = 'none';
    }
    if (input && !panel.classList.contains('captcha-fallback-open')) input.required = false;
    return true;
  }

  (function watchRegisterVerificationMode() {
    var attempts = 0;
    var timer = setInterval(function() {
      attempts++;
      if (syncRegisterVerificationMode() || attempts >= 50) clearInterval(timer);
    }, 100);
    syncRegisterVerificationMode();
  })();

  window.captchaKey = '';
  window.loadCaptcha = async function() {
    try {
      var res = await fetch('/api/auth/captcha');
      var data = await res.json();
      if (data.code === 200) {
        window.captchaKey = data.data.key;
        var captchaImg = document.getElementById('captchaImg');
        if (captchaImg) {
          captchaImg.src = 'data:image/png;base64,' + data.data.captcha;
        }
      }
    } catch (err) {
      console.error('加载验证码失败:', err);
    }
  }

  setTimeout(function() { window.loadCaptcha(); }, 100);

  var currentRegCode = '';
  var REG_CODE_STORAGE_KEY = 'wechatRegisterCode';
  var regCodePollInFlight = false;
  var regCodePollTimer = null;

  function clearRegCodePollTimer() {
    if (regCodePollTimer) {
      clearTimeout(regCodePollTimer);
      regCodePollTimer = null;
    }
  }

  function scheduleRegCodeStatusCheck() {
    clearRegCodePollTimer();
    if (!currentRegCode) return;
    regCodePollTimer = setTimeout(function() {
      pollRegCodeStatus();
    }, 3000);
  }

  function saveRegCode(code) {
    currentRegCode = code;
    try {
      sessionStorage.setItem(REG_CODE_STORAGE_KEY, JSON.stringify({ code: code, savedAt: Date.now() }));
    } catch (e) {}
  }

  function clearRegCode() {
    currentRegCode = '';
    clearRegCodePollTimer();
    try { sessionStorage.removeItem(REG_CODE_STORAGE_KEY); } catch (e) {}
  }

  function showRegCode(code) {
    var display = document.getElementById('regCodeDisplay');
    var row = document.getElementById('regCodeRow');
    if (display) display.value = code;
    if (row) row.style.display = 'flex';
  }

  function setRegStatus(type, message) {
    var status = document.getElementById('regCodeStatus');
    if (!status) return;
    status.className = 'reg-code-status ' + type;
    status.style.display = 'block';
    status.textContent = message;
  }

  window.toggleRegRecovery = function() {
    var row = document.getElementById('resumeRegRow');
    var toggle = document.getElementById('resumeRegToggle');
    if (!row) return;
    var isHidden = row.hidden;
    row.hidden = !isHidden;
    if (toggle) toggle.textContent = isHidden ? '收起验证码恢复' : '已有验证码？检查并继续注册';
    if (isHidden) {
      var input = document.getElementById('resumeRegCode');
      if (input) input.focus();
    }
  }

  function enableWechatRegistration(message) {
    var row = document.getElementById('regCodeRow');
    var btn = document.getElementById('getRegCodeBtn');
    if (row) row.style.display = 'none';
    if (!btn) return;
    btn.style.display = 'block';
    btn.textContent = message || '✅ 验证并注册';
    btn.disabled = false;
    btn.onclick = wechatRegister;
  }

  function waitForWechatVerification(message) {
    var btn = document.getElementById('getRegCodeBtn');
    showRegCode(currentRegCode);
    if (btn) btn.style.display = 'none';
    setRegStatus('waiting', message || ('⏳ 请在微信公众号发送验证码：' + currentRegCode + '。'));
  }

  window.resumeRegCode = function() {
    var input = document.getElementById('resumeRegCode');
    var code = input ? input.value.trim().toUpperCase() : '';
    if (!/^REG[A-Z0-9]{6,8}$/.test(code)) {
      setRegStatus('error', '请输入完整的 REG 验证码');
      if (input) input.focus();
      return;
    }
    saveRegCode(code);
    waitForWechatVerification('⏳ 正在检查微信验证状态，请稍候…');
    pollRegCodeStatus({ manual: true });
  }

  async function getRegCode() {
    var username = document.getElementById('username').value.trim();
    var nickname = document.getElementById('nickname').value.trim();
    var email = document.getElementById('email').value.trim();
    var password = document.getElementById('password').value;
    var confirmPassword = document.getElementById('confirmPassword').value;
    var agreeCheckbox = document.getElementById('agreeTerms');

    if (!agreeCheckbox.checked) {
      showToast('请先阅读并同意《用户协议》和《隐私政策》', 'error');
      return;
    }
    if (!username || !nickname || !password) {
      showToast('请填写所有必填项', 'error');
      return;
    }
    if (password !== confirmPassword) {
      showToast('两次输入的密码不一致', 'error');
      return;
    }
    if ([...password].length < 15) {
      showToast('密码至少需要15个字符', 'error');
      return;
    }

    var btn = document.getElementById('getRegCodeBtn');
    btn.disabled = true;
    btn.textContent = '生成中...';

    try {
      var res = await fetch('/api/auth/generate-reg-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username, password: password, nickname: nickname, email: email || null })
      });
      var data = await res.json();
      if (data.code === 200) {
        saveRegCode(data.data.regCode);
        waitForWechatVerification('⏳ 请在微信公众号发送验证码：' + currentRegCode + '。收到“微信验证已完成”后，回到这里点击“验证并注册”。');
        pollRegCodeStatus();
      } else {
        showToast(data.message || '获取失败', 'error');
        btn.disabled = false;
        btn.textContent = '📱 获取微信验证码';
      }
    } catch (err) {
      console.error('获取注册验证码失败:', err);
      showToast('网络错误，请稍后重试', 'error');
      btn.disabled = false;
      btn.textContent = '📱 获取微信验证码';
    }
  }

  async function pollRegCodeStatus(options) {
    options = options || {};
    if (!currentRegCode) return false;
    if (regCodePollInFlight) {
      if (options.manual) setRegStatus('waiting', '⏳ 正在核验微信验证状态，请稍候…');
      return false;
    }

    regCodePollInFlight = true;
    var shouldContinuePolling = true;
    try {
      var res = await fetch('/api/auth/check-reg-code-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regCode: currentRegCode })
      });
      var data;
      try {
        data = await res.json();
      } catch (parseError) {
        throw new Error('服务器返回异常');
      }
      if (!res.ok || !data || data.code !== 200 || !data.data) {
        throw new Error((data && data.message) || '暂时无法检查验证状态');
      }

      if (data.data.used) {
        clearRegCode();
        setRegStatus('success', '🎉 此验证码已完成注册，请直接登录。');
        enableWechatRegistration('前往登录');
        var completedBtn = document.getElementById('getRegCodeBtn');
        if (completedBtn) completedBtn.onclick = function() { window.location.href = '/login'; };
        return true;
      }
      if (data.data.verified) {
        shouldContinuePolling = false;
        setRegStatus('success', '✅ 微信验证已完成，现在点击下方“验证并注册”即可完成账号创建。');
        enableWechatRegistration('✅ 验证并注册');
        return true;
      }
      if (data.data.expired) {
        shouldContinuePolling = false;
        clearRegCode();
        setRegStatus('error', '❌ 验证码已过期，请重新获取');
        var expiredBtn = document.getElementById('getRegCodeBtn');
        if (expiredBtn) {
          expiredBtn.style.display = 'block';
          expiredBtn.disabled = false;
          expiredBtn.textContent = '📱 重新获取验证码';
          expiredBtn.onclick = getRegCode;
        }
        return true;
      }

      waitForWechatVerification('⏳ 还未收到微信确认。请确认已从绑定的微信向公众号发送：' + currentRegCode + '。');
    } catch (e) {
      shouldContinuePolling = false;
      setRegStatus('error', '❌ ' + (e && e.message ? e.message : '检查微信验证状态失败') + '，请点击“检查并继续”。');
      var retryBtn = document.getElementById('getRegCodeBtn');
      if (retryBtn) {
        retryBtn.style.display = 'block';
        retryBtn.disabled = false;
        retryBtn.textContent = '🔄 检查并继续';
        retryBtn.onclick = function() { pollRegCodeStatus({ manual: true }); };
      }
      return false;
    } finally {
      regCodePollInFlight = false;
      if (shouldContinuePolling && currentRegCode) scheduleRegCodeStatusCheck();
    }
    return false;
  }

  window.copyEmailCode = async function() {
    var input = document.getElementById('emailCode');
    var button = document.getElementById('copyEmailCodeBtn');
    var status = document.getElementById('emailCodeStatus');
    var code = input ? input.value.trim() : '';
    if (!code) {
      if (status) {
        status.className = 'email-code-status error';
        status.textContent = '请先输入收到的邮箱验证码';
      }
      if (input) input.focus();
      return;
    }
    var copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(code);
        copied = true;
      } else {
        input.focus();
        input.select();
        copied = document.execCommand('copy');
      }
    } catch (err) {
      copied = false;
    }
    if (status) {
      status.className = copied ? 'email-code-status success' : 'email-code-status error';
      status.textContent = copied ? '✅ 验证码已复制，可直接粘贴提交' : '复制失败，请长按或手动选择验证码';
    }
    if (button) {
      var originalText = button.textContent;
      button.textContent = copied ? '✅ 已复制' : '再试一次';
      button.classList.toggle('is-success', copied);
      setTimeout(function() {
        button.textContent = originalText;
        button.classList.remove('is-success');
      }, 1800);
    }
    if (copied && typeof showToast === 'function') showToast('邮箱验证码已复制', 'success');
  }

  window.copyRegCode = function() {
    var input = document.getElementById('regCodeDisplay');
    input.select();
    input.setSelectionRange(0, 99999);
    navigator.clipboard.writeText(input.value).catch(function() { document.execCommand('copy'); });
    showToast('已复制验证码，请发送到微信公众号', 'success');
  }

  async function wechatRegister() {
    var btn = document.getElementById('getRegCodeBtn');
    if (window.registerEmailVerificationEnabled) {
      var emailCodeEl = document.getElementById('emailCode');
      if (!emailCodeEl || !emailCodeEl.value.trim()) {
        showToast('请输入邮箱验证码', 'error');
        if (emailCodeEl) emailCodeEl.focus();
        return;
      }
    }
    btn.disabled = true;
    btn.textContent = '注册中...';

    try {
      var res = await fetch('/api/auth/register-wechat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regCode: currentRegCode, emailCode: (document.getElementById('emailCode') || {}).value || '' })
      });
      var data = await res.json();
      if (data.code === 200) {
        clearRegCode();
        showToast('🎉 注册成功！');
        saveAuth(data.data.token, data.data.user, true);
        window.location.href = '/';
      } else {
        showToast(data.message || '注册失败', 'error');
        btn.disabled = false;
        btn.textContent = '✅ 验证并注册';
      }
    } catch (err) {
      console.error('注册失败:', err);
      showToast('网络错误，请稍后重试', 'error');
      btn.disabled = false;
      btn.textContent = '✅ 验证并注册';
    }
  }

  document.addEventListener('DOMContentLoaded', function() {
    var form = document.getElementById('registerForm');
    var agreeCheckbox = document.getElementById('agreeTerms');

    if (form) {
      form.addEventListener('submit', function(e) {
        var panel = document.getElementById('verifyCaptcha');
        if (window.registerEmailVerificationEnabled !== true && currentVerifyMethod === 'captcha' && panel && panel.classList.contains('is-collapsed')) {
          e.preventDefault();
          e.stopImmediatePropagation();
          toggleCaptchaFallback(true);
          showToast('请展开并填写图片验证码后继续', 'error');
          var captchaInput = document.getElementById('captchaCode');
          if (captchaInput) captchaInput.focus();
        }
      }, true);
    }

    if (form && agreeCheckbox) {
      form.addEventListener('submit', function(e) {
        if (window.currentVerifyMethod === 'wechat' || (document.getElementById('verifyWechat') && document.getElementById('verifyWechat').style.display !== 'none')) {
          e.preventDefault();

          if (!agreeCheckbox.checked) {
            showToast('请先阅读并同意《用户协议》和《隐私政策》', 'error');
            return;
          }

          if (!currentRegCode) {
            showToast('请先获取微信验证码', 'error');
            return;
          }

          wechatRegister();
        }
      });
    }

    try {
      var saved = JSON.parse(sessionStorage.getItem(REG_CODE_STORAGE_KEY) || 'null');
      if (saved && /^REG[A-Z0-9]{6,8}$/.test(String(saved.code || '')) && Date.now() - Number(saved.savedAt || 0) < 10 * 60 * 1000) {
        saveRegCode(String(saved.code).toUpperCase());
        waitForWechatVerification('⏳ 已恢复本次微信注册，正在检查验证状态…');
        switchVerifyMethod('wechat');
        pollRegCodeStatus();
      } else if (saved) {
        clearRegCode();
      }
    } catch (e) {
      clearRegCode();
    }
  });

  document.addEventListener('click', function(event) {
    var toggle = event.target && event.target.closest ? event.target.closest('[data-toggle-password]') : null;
    if (!toggle) return;
    var input = document.getElementById(toggle.getAttribute('data-toggle-password'));
    if (!input) return;
    var visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', visible ? 'true' : 'false');
    toggle.setAttribute('aria-label', visible ? '隐藏密码' : '显示密码');
  });
