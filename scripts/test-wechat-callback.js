const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const { parseStringPromise } = require('xml2js');

const token = 'wechat-callback-fixture';
const appid = 'wx-test';
const key = crypto.randomBytes(32);
process.env.WECHAT_TOKEN = token;
process.env.WECHAT_APPID = appid;
process.env.WECHAT_ENCODING_AES_KEY = key.toString('base64').slice(0, -1);

const received = [];
require.cache[require.resolve('../config/database')] = { exports: { pool: {} } };
require.cache[require.resolve('../services/wechat-reply')] = {
  exports: {
    async handleText(openid, accountId, text) {
      received.push(text);
      return text === '静默' ? '' : '<xml><Content><![CDATA[测试回复]]></Content></xml>';
    }
  }
};

function sign(timestamp, nonce, ...body) {
  return crypto.createHash('sha1').update([token, timestamp, nonce, ...body].sort().join('')).digest('hex');
}

function encrypt(body) {
  const bytes = Buffer.from(body);
  const header = crypto.randomBytes(20);
  header.writeUInt32BE(bytes.length, 16);
  const data = Buffer.concat([header, bytes, Buffer.from(appid)]);
  const pad = 32 - (data.length % 32);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, key.subarray(0, 16));
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(Buffer.concat([data, Buffer.alloc(pad, pad)])), cipher.final()]).toString('base64');
}

function decrypt(body) {
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, key.subarray(0, 16));
  decipher.setAutoPadding(false);
  const data = Buffer.concat([decipher.update(body, 'base64'), decipher.final()]);
  const end = 20 + data.readUInt32BE(16);
  assert.equal(data.toString('utf8', end, data.length - data.at(-1)), appid);
  return data.toString('utf8', 20, end);
}

async function main() {
  const app = express();
  app.use(require('../routes/wechat'));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function callback(text, id, encrypted = false) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const nonce = 'test-nonce';
    const query = new URLSearchParams({ timestamp, nonce });
    let body = '<xml><FromUserName><![CDATA[fixture-user]]></FromUserName>' +
      '<ToUserName><![CDATA[fixture-account]]></ToUserName><MsgType><![CDATA[text]]></MsgType>' +
      '<Content><![CDATA[' + text + ']]></Content><MsgId>' + id + '</MsgId></xml>';
    if (encrypted) {
      const encoded = encrypt(body);
      query.set('msg_signature', sign(timestamp, nonce, encoded));
      body = '<xml><Encrypt><![CDATA[' + encoded + ']]></Encrypt></xml>';
    } else {
      query.set('signature', sign(timestamp, nonce));
    }
    const response = await fetch(origin + '/callback?' + query, { method: 'POST', body });
    assert.equal(response.status, 200);
    return response.text();
  }

  try {
    const message = '第一行\n第二行';
    const id = '1234567890123456789';
    const response = await callback(message, id);
    assert.match(response, /测试回复/);
    assert.equal(await callback(message, id), response);
    assert.equal(await callback(message, '1234567890123456790'), response);
    assert.deepEqual(received, [message, message]);

    const { xml } = await parseStringPromise(await callback(message, id, true), { explicitArray: false });
    assert.equal(xml.MsgSignature, sign(xml.TimeStamp, xml.Nonce, xml.Encrypt));
    assert.equal(decrypt(xml.Encrypt), response);
    assert.deepEqual(received, [message, message], '加密重投使用原消息的处理结果');
    assert.equal(await callback('静默', '1234567890123456791', true), 'success');
  } finally {
    server.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
