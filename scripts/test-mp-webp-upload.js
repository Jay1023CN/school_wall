'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { randomBytes } = require('node:crypto');
const https = require('node:https');
const http = require('node:http');
const sharp = require('sharp');

process.env.WECHAT_SECRET = 'test-only-secret';
const tokenPath = require.resolve('../services/wechat-token');
require.cache[tokenPath] = { id: tokenPath, filename: tokenPath, loaded: true, exports: { getAccessToken: async () => 'test-token' } };
const requests = [];
let rejectPermanent = false;
let failNextBodyUpload = false;
https.get = function(url, callback) {
  const request = new EventEmitter();
  request.setTimeout = () => {};
  process.nextTick(() => {
    const response = new EventEmitter();
    callback(response);
    response.emit('data', JSON.stringify({ access_token: 'test-token' }));
    response.emit('end');
  });
  return request;
};
https.request = function(url, options, callback) {
  const request = new EventEmitter();
  request.setTimeout = () => {};
  request.write = body => { requests.push({ url, body }); };
  request.end = () => {
    if (failNextBodyUpload && url.includes('/media/uploadimg')) {
      failNextBodyUpload = false;
      process.nextTick(() => request.emit('error', Object.assign(new Error('fixture connection reset'), { code: 'ECONNRESET' })));
      return;
    }
    const response = new EventEmitter();
    process.nextTick(() => {
      callback(response);
      response.emit('data', JSON.stringify(rejectPermanent && url.includes('/material/add_material')
        ? { errcode: 40001, errmsg: 'fixture failure' }
        : { media_id: 'fixture-media', url: 'https://example.invalid/image.png' }));
      response.emit('end');
    });
  };
  return request;
};
const service = require('../services/mp-draft');

(async () => {
  const dir = fs.mkdtempSync(path.join(__dirname, '..', 'public', 'wall-mp-webp-'));
  const originalReadFileSync = fs.readFileSync;
  try {
    const file = path.join(dir, 'fixture.webp');
    const publicUrl = '/' + path.basename(dir) + '/fixture.webp';
    const webp = await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 50, g: 60, b: 70, alpha: 0.5 } } }).webp().toBuffer();
    fs.writeFileSync(file, webp);
    const cover = path.join(__dirname, '..', 'public', 'images', 'mp-campus-cover-2026.png');
    fs.readFileSync = function(target, ...args) {
      if (typeof target === 'string' && [file, cover].includes(path.resolve(target))) throw new Error('图片读取不得阻塞事件循环');
      return originalReadFileSync.call(this, target, ...args);
    };
    assert.equal(await service.uploadMedia(publicUrl), 'fixture-media');
    assert.equal(await service.uploadPermanentImage(file), 'fixture-media');
    assert.equal(await service.uploadMpImage(publicUrl), 'https://example.invalid/image.png');
    assert.equal(requests.length, 3);
    for (const request of requests.slice(0, 3)) {
      assert(request.body.includes(Buffer.from('filename="image.png"')));
      assert(request.body.includes(Buffer.from('Content-Type: image/png')));
      const marker = Buffer.from('\r\n\r\n');
      const start = request.body.indexOf(marker) + marker.length;
      assert.deepEqual(request.body.subarray(start, start + 8), Buffer.from('89504e470d0a1a0a', 'hex'));
    }
    assert.equal(await service.uploadMpImage('/images/mp-campus-cover-2026.png?t=1'), 'https://example.invalid/image.png');
    assert(requests[3].body.includes(Buffer.from('filename="image.jpg"')));
    const imageServer = http.createServer((req, res) => {
      if (req.url.startsWith('/missing')) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'image/webp' });
      res.end(webp);
    });
    imageServer.listen(0, '127.0.0.1');
    await new Promise(resolve => imageServer.once('listening', resolve));
    try {
      const remote = `http://127.0.0.1:${imageServer.address().port}`;
      assert.equal(await service.uploadMedia(remote + '/fixture.webp?source=1'), 'fixture-media');
      assert.equal(await service.uploadMpImage(remote + '/fixture.webp'), 'https://example.invalid/image.png');
      for (const request of requests.slice(4, 6)) {
        assert(request.body.includes(Buffer.from('filename="image.png"')));
        assert(request.body.includes(Buffer.from('Content-Type: image/png')));
      }
      await assert.rejects(service.uploadMpImage(remote + '/missing.webp'), /下载图片失败: 404/);
    } finally { await new Promise(resolve => imageServer.close(resolve)); }
    assert.equal(await service.createDraftWithConfig({ title: 'fixture', content: 'fixture' }, { appId: 'example', appSecret: 'example' }), 'fixture-media');
    assert.equal(requests.length, 8);
    assert(requests[6].url.includes('/material/add_material'));
    assert(requests[7].url.includes('/draft/add'));
    assert.equal(JSON.parse(requests[7].body).articles[0].thumb_media_id, 'fixture-media');
    const header = '<img src="/images/mp-record-club.jpg">';
    const requestCount = requests.length;
    assert.equal(await service.getEditionThumbMediaId(header), 'fixture-media');
    assert.equal(await service.getEditionThumbMediaId(header), 'fixture-media');
    assert.equal(requests.length, requestCount + 1);
    assert.equal(await service.getEditionThumbMediaId('<img src="/images/gzh.jpg">'), null);
    rejectPermanent = true;
    await assert.rejects(service.uploadPermanentImage(file), /fixture failure/);
    await assert.rejects(service.createDraftWithConfig({ title: 'fixture', content: 'fixture' }, { appId: 'example', appSecret: 'example' }), /无法上传封面图片/);
    await assert.rejects(service.uploadPermanentImage(path.join(dir, 'missing.png')), /ENOENT/);
    const original = await sharp(randomBytes(1440 * 1920 * 3), {
      raw: { width: 1440, height: 1920, channels: 3 }
    }).webp({ quality: 50 }).toBuffer();
    const largeImage = path.join(dir, 'large.webp');
    fs.writeFileSync(largeImage, original);
    const requestStart = requests.length;
    failNextBodyUpload = true;
    assert.equal(await service.uploadMpImage('/' + path.basename(dir) + '/large.webp'), 'https://example.invalid/image.png');
    const uploads = requests.slice(requestStart);
    assert.equal(uploads.length, 2);
    for (const { body } of uploads) {
      assert(body.includes(Buffer.from('Content-Type: image/jpeg')));
      const start = body.indexOf(Buffer.from('\r\n\r\n')) + 4;
      const end = body.lastIndexOf(Buffer.from('\r\n--'));
      const image = body.subarray(start, end);
      assert(image.length <= 950000);
      assert.equal((await sharp(image).metadata()).format, 'jpeg');
    }
    assert.deepEqual(await fs.promises.readFile(largeImage), original);
    console.log('[mp-webp-upload] 通过：异步读取、四种上传入口、图片格式和失败处理');
  } finally {
    fs.readFileSync = originalReadFileSync;
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
