const { pool } = require('../config/database');
const flows = require('./wechat-flows');
const { answerWechatQuestion } = require('./ai');

const mpDraftService = require('./mp-draft');
const T = require('./wechat-persona');

const WECHAT_AI_ENABLED = process.env.WECHAT_AI_ENABLED === 'true';
const CONVERSATION_TTL_MS = 15 * 60 * 1000;
const CONVERSATION_LIMIT = 1000;
const HISTORY_TURNS = 3;
const conversations = new Map();
const pendingAnswers = new Map();


function cdata(value) {
  return String(value == null ? '' : value).replace(/\]\]>/g, ']]]]><![CDATA[>');
}

function buildTextReply(openid, accountId, text) {
  var ts = Math.floor(Date.now() / 1000);
  return '<xml>' +
    '<ToUserName><![CDATA[' + cdata(openid) + ']]></ToUserName>' +
    '<FromUserName><![CDATA[' + cdata(accountId) + ']]></FromUserName>' +
    '<CreateTime>' + ts + '</CreateTime>' +
    '<MsgType><![CDATA[text]]></MsgType>' +
    '<Content><![CDATA[' + cdata(text) + ']]></Content>' +
  '</xml>';
}

function buildNewsReply(openid, accountId, title, description, picUrl, linkUrl) {
  var ts = Math.floor(Date.now() / 1000);
  if (!picUrl) picUrl = 'https://campus.example.com/images/show.png';
  if (!linkUrl) linkUrl = 'https://campus.example.com';
  return '<xml>' +
    '<ToUserName><![CDATA[' + cdata(openid) + ']]></ToUserName>' +
    '<FromUserName><![CDATA[' + cdata(accountId) + ']]></FromUserName>' +
    '<CreateTime>' + ts + '</CreateTime>' +
    '<MsgType><![CDATA[news]]></MsgType>' +
    '<ArticleCount>1</ArticleCount>' +
    '<Articles>' +
      '<item>' +
        '<Title><![CDATA[' + cdata(title) + ']]></Title>' +
        '<Description><![CDATA[' + cdata(description) + ']]></Description>' +
        '<PicUrl><![CDATA[' + cdata(picUrl) + ']]></PicUrl>' +
        '<Url><![CDATA[' + cdata(linkUrl) + ']]></Url>' +
      '</item>' +
    '</Articles>' +
  '</xml>';
}

var KEYWORD_HANDLERS = {
  '介绍一下你自己': 'aboutBot', '自我介绍': 'aboutBot', '你是谁': 'aboutBot', '关于你': 'aboutBot',
  '你好': 'greetBot', '您好': 'greetBot', '嗨': 'greetBot', 'hi': 'greetBot', 'hello': 'greetBot',
  '投稿': 'startSubmit', '发帖': 'startSubmit', '我要投稿': 'startSubmit', '我想发帖': 'startSubmit', '发布': 'startSubmit',
  '每日推歌': 'startPushSong', '推歌': 'startPushSong', '分享歌曲': 'startPushSong', '每日推': 'startPushSong', '推个歌': 'startPushSong',
  '校园点歌': 'guideRadioSong', '怎么点歌': 'guideRadioSong', '点歌': 'guideRadioSong',
  '帮助': 'helpMenu', 'help': 'helpMenu', '菜单': 'helpMenu', '功能': 'helpMenu',
  '绑定': 'bindGuide', '绑定账号': 'bindGuide', 'bind': 'bindGuide',
  '注册': 'regGuide', '注册账号': 'regGuide', 'reg': 'regGuide', 'register': 'regGuide',
  '怎么投稿': 'howToSubmit',
  '找回密码': 'resetPassword', '重置密码': 'resetPassword', '忘记密码': 'resetPassword', '改密码': 'resetPassword',
  '天气': 'weather', '今日天气': 'weather', 'weather': 'weather',
};

function matchKeyword(text) {
  var normalized = String(text || '').trim();
  return KEYWORD_HANDLERS[normalized] || KEYWORD_HANDLERS[normalized.toLowerCase()] || null;
}

var handlers = {};

handlers.aboutBot = async function() {
  return { text: T.about() };
};

handlers.greetBot = async function() {
  return { text: T.greet('同学') };
};

handlers.startSubmit = async function(openid) {
  try {
    var [users] = await pool.execute('SELECT id FROM users WHERE openid = ?', [openid]);
    if (users.length === 0) return { text: T.submitNeedBind() };
    await pool.execute(
      'INSERT INTO wechat_submit_sessions (openid, step, created_at, updated_at) VALUES (?, "awaiting_title", NOW(), NOW()) ON DUPLICATE KEY UPDATE step = "awaiting_title", title = NULL, content = NULL, updated_at = NOW()',
      [openid]
    );
    return { text: T.submitAskTitle() };
  } catch (e) {
    console.error('[reply] startSubmit 失败:', e.message);
    return { text: T.systemError('startSubmit') };
  }
};

handlers.startPushSong = async function(openid) {
  try {
    await pool.execute(
      'INSERT INTO wechat_song_recs (openid, step, created_at, updated_at) VALUES (?, "song_name", NOW(), NOW()) ON DUPLICATE KEY UPDATE step = "song_name", song_name = NULL, artist = NULL, intro = NULL, display_name = NULL, updated_at = NOW()',
      [openid]
    );
    return { text: T.songStartPush() };
  } catch (e) {
    console.error('[reply] startPushSong 失败:', e.message);
    return { text: T.systemError('startPushSong') };
  }
};

handlers.guideRadioSong = async function() {
  return { text: T.radioSongGuide() };
};

handlers.helpMenu = async function() {
  return { text: T.help() };
};

handlers.bindGuide = async function() {
  return { text: T.bindGuide() };
};

handlers.regGuide = async function() {
  return { text: T.regGuide() };
};

handlers.howToSubmit = async function() {
  return { text: T.submitNeedBind() };
};

handlers.resetPassword = async function(openid) {
  try {
    var [users] = await pool.execute('SELECT id, username, nickname FROM users WHERE openid = ?', [openid]);
    if (users.length === 0) return { text: T.resetPasswordNotBound() };
    var user = users[0];
    var code = '';
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (var i = 0; i < 6; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
    await pool.execute('DELETE FROM password_reset_tokens WHERE user_id = ? AND used = 0', [user.id]);
    await pool.execute(
      'INSERT INTO password_reset_tokens (user_id, token, openid, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))',
      [user.id, code, openid]
    );
    return { text: T.resetPasswordCode(user.nickname || user.username, code) };
  } catch (e) {
    console.error('[reply] resetPassword 失败:', e.message);
    return { text: T.resetPasswordError() };
  }
};

handlers.weather = async function() {
  try {
    var w = await mpDraftService.getWeather();
    if (w && w.temperature) {
      return { text: T.weather(w.city || '当地', w.temperature, w.weather || '', w.wind || '', w.humidity || '') };
    }
    return { text: T.weatherUnavailable() };
  } catch (e) {
    return { text: T.weatherError() };
  }
};

async function handleBindCode(openid, code) {
  try {
    var [bindings] = await pool.execute(
      'SELECT id, user_id FROM wechat_bindings WHERE bind_code = ? AND used = 0 AND created_at >= DATE_SUB(NOW(), INTERVAL 10 MINUTE) LIMIT 1',
      [code]
    );
    if (bindings.length === 0) return { text: T.bindCodeInvalid() };
    var b = bindings[0];
    var [users] = await pool.execute('SELECT id FROM users WHERE openid = ?', [openid]);
    if (users.length > 0 && users[0].id !== b.user_id) return { text: T.bindAlreadyBound() };
    await pool.execute('UPDATE users SET openid = ? WHERE id = ?', [openid, b.user_id]);
    await pool.execute('UPDATE wechat_bindings SET openid = ?, used = 1, bound_at = NOW() WHERE id = ?', [openid, b.id]);
    return { text: T.bindSuccess() };
  } catch (e) {
    console.error('[reply] handleBindCode 失败:', e.message);
    return { text: T.bindError() };
  }
}

async function handleRegCode(openid, code) {
  try {
    var [users] = await pool.execute('SELECT id FROM users WHERE openid = ?', [openid]);
    if (users.length > 0) return { text: T.regAlreadyBound() };

    var [codes] = await pool.execute(
      'SELECT id, code, openid, verified, used FROM wechat_reg_codes WHERE code = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 10 MINUTE) LIMIT 1',
      [code]
    );
    if (codes.length > 0) {
      var current = codes[0];
      if (Number(current.used) === 1) return { text: T.regAlreadyBound() };
      if (Number(current.verified) === 1) {
        return current.openid === openid
          ? { text: T.regCodePending(current.code) }
          : { text: T.regCodeInvalid() };
      }

      var [updated] = await pool.execute(
        'UPDATE wechat_reg_codes SET verified = 1, openid = ?, verified_at = NOW() WHERE id = ? AND verified = 0 AND used = 0',
        [openid, current.id]
      );
      if (updated.affectedRows === 1) {
        await pool.execute(
          'UPDATE wechat_reg_codes SET used = 1 WHERE openid = ? AND verified = 1 AND used = 0 AND id <> ?',
          [openid, current.id]
        );
        return { text: T.regCodeConfirm(code) };
      }

      var [raced] = await pool.execute('SELECT openid, verified, used FROM wechat_reg_codes WHERE id = ? LIMIT 1', [current.id]);
      if (raced.length > 0 && Number(raced[0].verified) === 1 && raced[0].openid === openid && Number(raced[0].used) === 0) {
        return { text: T.regCodePending(code) };
      }
      return { text: T.regCodeInvalid() };
    }

    var [pending] = await pool.execute(
      'SELECT code FROM wechat_reg_codes WHERE openid = ? AND verified = 1 AND used = 0 AND created_at >= DATE_SUB(NOW(), INTERVAL 10 MINUTE) ORDER BY verified_at DESC LIMIT 1',
      [openid]
    );
    if (pending.length > 0) return { text: T.regCodePending(pending[0].code) };
    return { text: T.regCodeInvalid() };
  } catch (e) {
    console.error('[reply] handleRegCode 失败:', e.message);
    return { text: T.regError() };
  }
}

async function routeStateMachine(openid, text) {
  var result = await flows.handleSubmitFlow(openid, text);
  if (result) return result;
  result = await flows.handleSongFlow(openid, text);
  return result;
}

async function answerWithContext(openid, accountId, text, signal) {
  const key = JSON.stringify([accountId, openid]);
  const pending = pendingAnswers.get(key);
  const work = (async () => {
    // Let a follow-up see the previous reply even if the user sent it before that reply arrived.
    if (pending) await pending;
    signal.throwIfAborted();

    const conversation = conversations.get(key);
    const history = conversation?.expiresAt > Date.now() ? conversation.history : [];
    const answer = await answerWechatQuestion(text, signal, history);
    signal.throwIfAborted();

    conversations.delete(key);
    conversations.set(key, {
      expiresAt: Date.now() + CONVERSATION_TTL_MS,
      history: [...history, { role: 'user', content: text }, { role: 'assistant', content: answer }]
        .slice(-2 * HISTORY_TURNS)
    });
    if (conversations.size > CONVERSATION_LIMIT) conversations.delete(conversations.keys().next().value);

    return buildTextReply(openid, accountId, answer);
  })().catch(error => {
    console.warn('[WeChat AI] 问答失败:', signal.aborted ? signal.reason.name : error.statusCode || error.code || error.name);
    return '';
  });

  pendingAnswers.set(key, work);
  try {
    return await work;
  } finally {
    if (pendingAnswers.get(key) === work) pendingAnswers.delete(key);
  }
}

async function handleText(openid, accountId, text, signal) {
  text = text.trim();
  if (text.length > 200) return buildTextReply(openid, accountId, T.tooLong());

  var normalizedCommand = text.toLowerCase();
  if (normalizedCommand === 'reg' || normalizedCommand === 'register' || text === '注册' || text === '注册账号') {
    return buildTextReply(openid, accountId, T.regGuide());
  }
  if (normalizedCommand === 'bind' || text === '绑定' || text === '绑定账号') {
    return buildTextReply(openid, accountId, T.bindGuide());
  }
  if (/^BIND[A-Z0-9]{4}$/i.test(text)) {
    var bindResult = await handleBindCode(openid, text.toUpperCase());
    return buildTextReply(openid, accountId, bindResult.text);
  }
  if (/^REG[A-Z0-9]{6,8}$/i.test(text)) {
    var regResult = await handleRegCode(openid, text.toUpperCase());
    return buildTextReply(openid, accountId, regResult.text);
  }

  var flowResult = await routeStateMachine(openid, text);
  if (flowResult) return buildTextReply(openid, accountId, flowResult.text);

  var matched = matchKeyword(text);
  if (matched && handlers[matched]) {
    var result = await handlers[matched](openid);
    return buildTextReply(openid, accountId, result.text);
  }

  if (['确认', '是的', '确定', '跳过', '重写', '重新', '重新开始', '再来', '用润色版', '润色版', '用原文'].includes(text)) {
    return buildTextReply(openid, accountId, T.noActiveFlow());
  }

  if (WECHAT_AI_ENABLED && text) return answerWithContext(openid, accountId, text, signal);

  return '';
}

async function handleImage(openid, accountId, mediaId) {
  var result = await flows.handleImageForSubmit(openid, mediaId);
  if (result) return buildTextReply(openid, accountId, result.text);
  return '';
}

function handleVoice(openid, accountId) {
  return buildTextReply(openid, accountId, T.voiceReply());
}

function handleLocation(openid, accountId) {
  return buildTextReply(openid, accountId, T.locationReply());
}

function handleLink(openid, accountId) {
  return buildTextReply(openid, accountId, T.linkReply());
}

function handleEventSubscribe(openid, accountId, eventKey) {
  var sceneId = eventKey ? eventKey.replace('qrscene_', '') : null;
  return { sceneId, replyText: T.welcome() };
}

function handleEventUnsubscribe(openid) {
  (async function() {
    try {
      var [users] = await pool.execute('SELECT id, username FROM users WHERE openid = ?', [openid]);
      if (users.length > 0) {
        await pool.execute('UPDATE users SET openid = NULL WHERE id = ?', [users[0].id]);
      }
      await pool.execute('DELETE FROM wechat_pending_follows WHERE openid = ?', [openid]);
    } catch (e) {
      console.error('[unbind] 处理取消关注失败:', e.message);
    }
  })();
}

module.exports = {
  buildTextReply, buildNewsReply,
  handleText, handleImage, handleVoice, handleLocation, handleLink,
  handleEventSubscribe, handleEventUnsubscribe,
};
