const express = require('express');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { parseStringPromise } = require('xml2js');
const { pool } = require('../config/database');
const replyService = require('../services/wechat-reply');

const router = express.Router();

const WECHAT_TOKEN = process.env.WECHAT_TOKEN || '';
const WECHAT_ENCODING_AES_KEY = process.env.WECHAT_ENCODING_AES_KEY || '';
const WECHAT_APPID = process.env.WECHAT_APPID || '';
const WECHAT_SIGNATURE_TTL_SECONDS = Math.max(60, Number(process.env.WECHAT_SIGNATURE_TTL_SECONDS) || 300);
const WECHAT_BODY_LIMIT_BYTES = Math.max(16 * 1024, Number(process.env.WECHAT_BODY_LIMIT_BYTES) || 256 * 1024);

var processingLock = new Map();
const MESSAGE_REPLY_CACHE_TTL_MS = 5 * 60 * 1000;
const MESSAGE_REPLY_CACHE_LIMIT = 1000;

function isFreshTimestamp(timestamp) {
  var value = Number(timestamp);
  return typeof timestamp === 'string' && Number.isFinite(value) &&
    Math.abs(Date.now() / 1000 - value) <= WECHAT_SIGNATURE_TTL_SECONDS;
}

function signMessage(timestamp, nonce, encrypted) {
  const parts = [WECHAT_TOKEN, timestamp, nonce];
  if (encrypted !== undefined) parts.push(encrypted);
  return crypto.createHash('sha1').update(parts.sort().join('')).digest('hex');
}

function verifySignature(timestamp, nonce, signature, encrypted) {
  if (!WECHAT_TOKEN || !isFreshTimestamp(timestamp) || typeof nonce !== 'string' ||
      typeof signature !== 'string' || !/^[a-f0-9]{40}$/i.test(signature)) return false;
  const expected = signMessage(timestamp, nonce, encrypted);
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'));
}

function rejectIfMisconfigured(res, encrypted) {
  if (!WECHAT_TOKEN || (encrypted && !WECHAT_ENCODING_AES_KEY)) {
    res.status(503).send('wechat not configured');
    return true;
  }
  return false;
}

function decryptMessage(encrypted) {
  const key = Buffer.from(WECHAT_ENCODING_AES_KEY, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, key.subarray(0, 16));
  decipher.setAutoPadding(false);
  const plaintext = Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64')), decipher.final()]);
  const padding = plaintext.at(-1);
  const end = plaintext.length - padding;
  if (plaintext.length % 32 !== 0 || padding < 1 || padding > 32 || end < 20 ||
      !plaintext.subarray(end).every(byte => byte === padding)) {
    throw new Error('微信消息填充无效');
  }
  const xmlEnd = 20 + plaintext.readUInt32BE(16);
  if (xmlEnd > end || !plaintext.subarray(xmlEnd, end).equals(Buffer.from(WECHAT_APPID))) {
    throw new Error('微信消息 AppID 或长度无效');
  }
  return plaintext.toString('utf8', 20, xmlEnd);
}

function encryptReply(xml) {
  const key = Buffer.from(WECHAT_ENCODING_AES_KEY, 'base64');
  const body = Buffer.from(xml);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length);
  const plaintext = Buffer.concat([crypto.randomBytes(16), length, body, Buffer.from(WECHAT_APPID)]);
  const padding = 32 - plaintext.length % 32;
  const cipher = crypto.createCipheriv('aes-256-cbc', key, key.subarray(0, 16));
  cipher.setAutoPadding(false);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.update(Buffer.alloc(padding, padding)), cipher.final()]).toString('base64');
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomBytes(8).toString('hex');
  const signature = signMessage(timestamp, nonce, encrypted);
  return '<xml><Encrypt><![CDATA[' + encrypted + ']]></Encrypt>' +
    '<MsgSignature><![CDATA[' + signature + ']]></MsgSignature>' +
    '<TimeStamp>' + timestamp + '</TimeStamp><Nonce><![CDATA[' + nonce + ']]></Nonce></xml>';
}

async function parseMessage(body) {
  const { xml } = await parseStringPromise(body, { explicitArray: false });
  if (!xml || typeof xml !== 'object') throw new Error('微信消息 XML 格式无效');
  return xml;
}

router.get('/callback', (req, res) => {
  var signature = req.query.signature;
  var timestamp = req.query.timestamp;
  var nonce = req.query.nonce;
  var echostr = req.query.echostr;
  var msgSignature = req.query.msg_signature;

  if (rejectIfMisconfigured(res, Boolean(msgSignature))) return;

  if (msgSignature) {
    if (typeof echostr !== 'string' || !verifySignature(timestamp, nonce, msgSignature, echostr)) return res.status(200).send('signature verify fail');
    try {
      res.status(200).send(decryptMessage(echostr));
    } catch (err) {
      res.status(200).send('decrypt fail');
    }
  } else {
    res.status(200).send(verifySignature(timestamp, nonce, signature) ? echostr : 'signature error');
  }
});

router.post('/callback', async (req, res) => {
  var signature = req.query.signature;
  var timestamp = req.query.timestamp;
  var nonce = req.query.nonce;
  var msgSignature = req.query.msg_signature;

  if (rejectIfMisconfigured(res, Boolean(msgSignature))) return;

  if (!msgSignature && !verifySignature(timestamp, nonce, signature)) return res.send('signature error');

  function sendReply(xml) {
    if (!xml) return res.send('success');
    return res.type('application/xml').send(msgSignature ? encryptReply(xml) : xml);
  }

  const replyDeadline = AbortSignal.timeout(3500);
  const chunks = [];
  var bodyBytes = 0;
  var bodyTooLarge = false;
  req.on('data', function(chunk) {
    if (bodyTooLarge) return;
    bodyBytes += chunk.length;
    if (bodyBytes > WECHAT_BODY_LIMIT_BYTES) {
      bodyTooLarge = true;
      res.status(413).send('payload too large');
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', async function() {
    if (bodyTooLarge) return;
    try {
      let message = await parseMessage(Buffer.concat(chunks).toString('utf8'));
      if (msgSignature) {
        const encrypted = message.Encrypt;
        if (typeof encrypted !== 'string' || !verifySignature(timestamp, nonce, msgSignature, encrypted)) {
          return res.send('signature error');
        }
        message = await parseMessage(decryptMessage(encrypted));
      }

      const { FromUserName: openid, ToUserName: accountId, Event: event, EventKey: eventKey,
        MsgType: msgType, Content: msgContent, MediaId: mediaId, MsgId: msgId } = message;
      if (typeof openid !== 'string' || !openid || typeof accountId !== 'string' || !accountId) {
        return sendReply('');
      }

      var replyXml = '';

      if (event) {
        if (event === 'subscribe') {
          var result = replyService.handleEventSubscribe(openid, accountId, typeof eventKey === 'string' ? eventKey : '');
          if (result.sceneId) {
            try {
              var [bindings] = await pool.execute(
                'SELECT user_id FROM wechat_bindings WHERE scene_id = ? AND used = 0 LIMIT 1',
                [result.sceneId]
              );
              if (bindings.length > 0) {
                await pool.execute('UPDATE wechat_bindings SET openid = ?, used = 1, bound_at = NOW() WHERE scene_id = ?', [openid, result.sceneId]);
                await pool.execute('UPDATE users SET openid = ? WHERE id = ?', [openid, bindings[0].user_id]);
              }
            } catch(e) { console.error('[WeChat] 扫码关注绑定失败:', e.message); }
          }
          try {
            await pool.execute('INSERT INTO wechat_pending_follows (openid, created_at) VALUES (?, NOW())', [openid]);
            await pool.execute('DELETE FROM wechat_pending_follows WHERE created_at < DATE_SUB(NOW(), INTERVAL 5 MINUTE)');
          } catch(e) {}
          replyXml = replyService.buildTextReply(openid, accountId, result.replyText);
        } else if (event === 'unsubscribe') {
          replyService.handleEventUnsubscribe(openid);
          replyXml = '';
        } else if (event === 'SCAN' && typeof eventKey === 'string') {
          var sceneId = eventKey;
          try {
            var [bindings] = await pool.execute(
              'SELECT user_id FROM wechat_bindings WHERE scene_id = ? AND used = 0 LIMIT 1',
              [sceneId]
            );
            if (bindings.length > 0) {
              await pool.execute('UPDATE wechat_bindings SET openid = ?, used = 1, bound_at = NOW() WHERE scene_id = ?', [openid, sceneId]);
              await pool.execute('UPDATE users SET openid = ? WHERE id = ?', [openid, bindings[0].user_id]);
            }
          } catch(e) {}
        }
        return sendReply(replyXml);
      }

      if (msgType === 'text' && typeof msgContent === 'string') {
        if (typeof msgId !== 'string' || !msgId) {
          return sendReply(await replyService.handleText(openid, accountId, msgContent, replyDeadline));
        }
        var requestKey = openid + '_' + msgId;
        var cached = processingLock.get(requestKey);
        if (cached) {
          if (cached.replyXml !== undefined && cached.expiresAt > Date.now()) return sendReply(cached.replyXml);
          if (cached.promise) return sendReply(await cached.promise);
          processingLock.delete(requestKey);
        }

        var replyPromise = replyService.handleText(openid, accountId, msgContent, replyDeadline);
        processingLock.set(requestKey, { promise: replyPromise });
        try {
          replyXml = await replyPromise;
        } catch (err) {
          processingLock.delete(requestKey);
          throw err;
        }
        const completed = { replyXml, expiresAt: Date.now() + MESSAGE_REPLY_CACHE_TTL_MS };
        processingLock.set(requestKey, completed);
        setTimeout(function() {
          if (processingLock.get(requestKey) === completed) processingLock.delete(requestKey);
        }, MESSAGE_REPLY_CACHE_TTL_MS).unref();
        while (processingLock.size > MESSAGE_REPLY_CACHE_LIMIT) {
          processingLock.delete(processingLock.keys().next().value);
        }
        return sendReply(replyXml);
      }

      if (msgType === 'image' && typeof mediaId === 'string') {
        replyXml = await replyService.handleImage(openid, accountId, mediaId);
        return sendReply(replyXml);
      }

      if (msgType === 'voice') {
        replyXml = replyService.handleVoice(openid, accountId);
      } else if (msgType === 'location') {
        replyXml = replyService.handleLocation(openid, accountId);
      } else if (msgType === 'link') {
        replyXml = replyService.handleLink(openid, accountId);
      }

      sendReply(replyXml);
    } catch (err) {
      console.error('[WeChat] 处理消息失败:', err.message);
      sendReply('');
    }
  });
});

router.get('/status', async (req, res) => {
  try {
    var token = req.headers.authorization?.split(' ')[1] || req.cookies?.token;
    if (!token) return res.json({ code: 401, message: '未登录' });
    var decoded = jwt.verify(token, process.env.JWT_SECRET || require('../config/jwt-secret'));
    var [users] = await pool.execute('SELECT openid FROM users WHERE id = ?', [decoded.id]);
    res.json({ code: 200, data: { bound: !!users[0]?.openid } });
  } catch (err) {
    res.json({ code: 401, message: '登录已过期' });
  }
});

router.post('/generate-bind', async (req, res) => {
  try {
    var token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.json({ code: 401, message: '未登录' });
    var decoded = jwt.verify(token, process.env.JWT_SECRET || require('../config/jwt-secret'));
    var userId = decoded.id;
    var [users] = await pool.execute('SELECT openid FROM users WHERE id = ?', [userId]);
    if (users[0]?.openid) return res.json({ code: 200, message: '已绑定', data: { bound: true } });

    var bindCode = 'BIND' + Math.random().toString(36).substring(2, 6).toUpperCase();
    var sceneId = 'bind_' + userId + '_' + Date.now();
    await pool.execute(
      'INSERT INTO wechat_bindings (user_id, scene_id, bind_code, created_at) VALUES (?, ?, ?, NOW())',
      [userId, sceneId, bindCode]
    );
    var wechatService = require('../services/wechat');
    res.json({ code: 200, data: { qrCodeUrl: wechatService.generateQRCode(), sceneId: sceneId, bindCode: bindCode } });
  } catch (err) {
    console.error('[WeChat] 生成绑定验证码失败:', err.message);
    res.json({ code: 500, message: '生成失败' });
  }
});

router.post('/unbind', async (req, res) => {
  try {
    var token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.json({ code: 401, message: '未登录' });
    var decoded = jwt.verify(token, process.env.JWT_SECRET || require('../config/jwt-secret'));
    await pool.execute('UPDATE users SET openid = NULL WHERE id = ?', [decoded.id]);
    res.json({ code: 200, message: '已解绑' });
  } catch (err) {
    res.json({ code: 500, message: '解绑失败' });
  }
});

router.post('/verify-follow', async (req, res) => {
  try {
    var token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.json({ code: 401, message: '未登录' });
    var decoded = jwt.verify(token, process.env.JWT_SECRET || require('../config/jwt-secret'));
    var [users] = await pool.execute('SELECT openid FROM users WHERE id = ?', [decoded.id]);
    res.json({ code: 200, message: users[0]?.openid ? '已绑定' : '未绑定', bound: !!users[0]?.openid });
  } catch (err) {
    res.json({ code: 500, message: '查询失败' });
  }
});

module.exports = router;
