'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');

async function main() {
  let resolveRequest;
  const received = new Promise(resolve => { resolveRequest = resolve; });
  const server = http.createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      resolveRequest({ url: new URL(req.url, 'http://localhost'), body, method: req.method, contentType: req.headers['content-type'] });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: 1, remain: 999 }));
    });
  });
  server.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  process.env.BAIDU_PUSH_API = `http://127.0.0.1:${server.address().port}/urls`;
  process.env.BAIDU_PUSH_TOKEN = 'example-token';
  process.env.BAIDU_SITE_URL = 'https://example.invalid/';
  const originalLog = console.log;
  const originalWarn = console.warn;
  let logResolve;
  const logged = new Promise(resolve => { logResolve = resolve; });
  console.log = message => { if (String(message).includes('[baidu-push]')) logResolve(String(message)); else originalLog(message); };
  console.warn = () => {};
  try {
    const { pushPost } = require('../services/baidu-push');
    pushPost('../bad');
    pushPost(42);
    const request = await received;
    assert.equal(request.method, 'POST');
    assert.equal(request.contentType, 'text/plain');
    assert.equal(request.body, 'https://example.invalid/post/42');
    assert.equal(request.url.searchParams.get('token'), 'example-token');
    assert.equal(await logged, '[baidu-push] 成功提交 1 条');
  } finally {
    console.log = originalLog;
    console.warn = originalWarn;
    await new Promise(resolve => server.close(resolve));
  }
  console.log('[baidu-push] 通过：本地模拟服务收到统一帖子地址并正确报告提交数');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
