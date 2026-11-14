const assert = require('assert');
const EventEmitter = require('events');
const Module = require('module');
const path = require('path');

process.env.GLM_API_KEY = 'test-glm-key';
process.env.DASHSCOPE_API_KEY = 'test-qwen-key';

const https = require('https');
const originalRequest = https.request;
const originalGet = https.get;
const originalLoad = Module._load;
let nextResponse = { statusCode: 200, body: { choices: [{ message: { content: 'GLM 测试回复' } }] } };
let responseQueue = [];
let lastRequest = null;
let requestCount = 0;
let musicResponseQueue = [];

https.get = function(url, options, callback) {
  const request = new EventEmitter();
  request.destroy = function() {};
  process.nextTick(function() {
    const responseDef = musicResponseQueue.shift() || { statusCode: 200, body: '{}' };
    const response = new EventEmitter();
    response.statusCode = responseDef.statusCode || 200;
    callback(response);
    response.emit('data', JSON.stringify(responseDef.body));
    response.emit('end');
  });
  return request;
};

// ai.js 只在带 openid 时访问数据库；这里替换数据库模块，使 provider 测试无需 MySQL。
const databaseModulePath = path.resolve(__dirname, '..', 'config', 'database.js');
Module._load = function(request, parent, isMain) {
  if (parent && parent.filename && path.resolve(path.dirname(parent.filename), request + '.js') === databaseModulePath) {
    return { pool: { execute: async function() { return [[]]; } } };
  }
  return originalLoad.call(this, request, parent, isMain);
};

https.request = function(options, callback) {
  requestCount += 1;
  lastRequest = { options: options, body: '' };
  const request = new EventEmitter();
  request.write = function(body) { lastRequest.body += body; };
  request.end = function() {
    const responseDef = responseQueue.length ? responseQueue.shift() : nextResponse;
    const response = new EventEmitter();
    response.statusCode = responseDef.statusCode;
    response.setEncoding = function() {};
    callback(response);
    process.nextTick(function() {
      if (responseDef.body !== undefined) response.emit('data', JSON.stringify(responseDef.body));
      response.emit('end');
    });
  };
  request.destroy = function() {};
  return request;
};

const ai = require('../services/ai');

(async function() {
  const reply = await ai.getAIReply('测试文本');
  assert.strictEqual(reply, 'GLM 测试回复');
  assert.strictEqual(lastRequest.options.hostname, 'open.bigmodel.cn');
  assert.strictEqual(lastRequest.options.path, '/api/paas/v4/chat/completions');
  assert.strictEqual(lastRequest.options.headers.Authorization, 'Bearer test-glm-key');
  const payload = JSON.parse(lastRequest.body);
  assert.strictEqual(payload.model, 'glm-4.6v-flash');
  assert.strictEqual(payload.stream, false);
  assert.strictEqual(payload.messages[1].content[0].type, 'text');

  nextResponse = { statusCode: 200, body: { choices: [{ message: { content: '这是一张测试图片' } }] } };
  const imageReply = await ai.getAIImageReply('请描述图片', 'aGVsbG8=', undefined);
  assert.strictEqual(imageReply, '这是一张测试图片');
  const imagePayload = JSON.parse(lastRequest.body);
  assert.strictEqual(imagePayload.model, 'glm-4.6v-flash');
  assert.strictEqual(imagePayload.messages[1].content[0].type, 'image_url');
  assert.strictEqual(imagePayload.messages[1].content[0].image_url.url, 'aGVsbG8=');

  responseQueue = [
    { statusCode: 503, body: { error: { message: 'temporary failure' } } },
    { statusCode: 200, body: { choices: [{ message: { content: '千问备用回复' } }] } }
  ];
  requestCount = 0;
  const fallback = await ai.getAIReply('你好');
  assert.strictEqual(fallback, '千问备用回复');
  assert.strictEqual(requestCount, 2);
  assert.strictEqual(lastRequest.options.hostname, 'dashscope.aliyuncs.com');
  assert.strictEqual(lastRequest.options.path, '/compatible-mode/v1/chat/completions');
  assert.strictEqual(lastRequest.options.headers.Authorization, 'Bearer test-qwen-key');
  const fallbackPayload = JSON.parse(lastRequest.body);
  assert.strictEqual(fallbackPayload.model, 'qwen-plus');
  assert.strictEqual(fallbackPayload.thinking, undefined);
  assert.strictEqual(typeof fallbackPayload.messages[1].content, 'string');

  nextResponse = { statusCode: 429, body: { error: { code: '1305', message: '模型访问量过大' } } };
  requestCount = 0;
  await assert.rejects(ai.getAIReply('高峰期测试'), { statusCode: 429 });
  assert.strictEqual(requestCount, 2);

  const deadline = AbortSignal.timeout(3500);
  requestCount = 0;
  await assert.rejects(ai.answerWechatQuestion('高峰期测试', deadline), { statusCode: 429 });
  assert.strictEqual(requestCount, 1);
  assert.strictEqual(lastRequest.options.signal, deadline);
  assert.strictEqual(lastRequest.options.hostname, 'open.bigmodel.cn');
  const wechatPayload = JSON.parse(lastRequest.body);
  assert.strictEqual(wechatPayload.model, 'glm-4.7-flash');
  assert.strictEqual(wechatPayload.thinking.type, 'disabled');
  nextResponse = { statusCode: 200, body: { choices: [{ message: { content: '回复「投稿」开始。' } }] } };
  const history = [
    { role: 'user', content: '我想发个帖子' },
    { role: 'assistant', content: '可以通过公众号投稿' }
  ];
  assert.strictEqual(await ai.answerWechatQuestion('如何投稿？', deadline, history), '回复「投稿」开始。');
  assert.deepEqual(JSON.parse(lastRequest.body).messages.slice(1), [
    ...history, { role: 'user', content: [{ type: 'text', text: '如何投稿？' }] }
  ]);
  await assert.rejects(ai.answerWechatQuestion('过期问题', AbortSignal.abort()), { name: 'AbortError' });
  assert.strictEqual(requestCount, 2);

  musicResponseQueue = [
    { body: { result: { songs: [{ name: '测试歌', artists: [{ name: '错误歌手' }], album: { name: '错误专辑' }, duration: 120000 }] } } },
    { body: { data: { song: { list: [{ songname: '测试歌', singer: [{ name: '错误歌手' }], albumname: '错误专辑', interval: 120 }] } } } }
  ];
  const wrongArtist = await ai.searchSongInfo('测试歌', '正确歌手');
  assert.strictEqual(wrongArtist, null, '歌名相同但歌手不符时不能误报找到歌曲');
  musicResponseQueue = [
    { body: { result: { songs: [{ name: '测试歌', artists: [{ name: '正确歌手' }], album: { name: '正确专辑' }, duration: 120000 }] } } }
  ];
  const verifySong = await ai.searchSongInfo('测试歌', '正确歌手', { verifyOnly: true });
  assert.strictEqual(verifySong, true, '推歌流程应能在命中时快速结束核验');
  musicResponseQueue = [
    { body: { result: { songs: [{ name: '测试歌', artists: [{ name: '正确歌手' }], album: { name: '正确专辑' }, duration: 120000 }] } } }
  ];
  const exactSong = await ai.searchSongInfo('测试歌', '正确歌手');
  assert.ok(exactSong && exactSong.album === '正确专辑', '歌名与歌手匹配时应返回已找到结果');
  console.log('AI provider tests passed');
})().catch(function(error) {
  console.error(error.stack || error.message);
  process.exitCode = 1;
}).finally(function() {
  https.request = originalRequest;
  https.get = originalGet;
  Module._load = originalLoad;
});
