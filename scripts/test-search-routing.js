'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { prepare, applyPrepared } = require('./configure-search-routing');

const conf = `server {
  listen 443 ssl;
  server_name example.test alt.example.test;
  location ~ ^/post/\\d+$ { rewrite ^ /post-detail.html last; }
  location /api/ { proxy_pass http://127.0.0.1:3001; }
  location ~* \\.html$ { expires 0; }
}`;
const plan = prepare(conf, 'example.test');
assert.equal(plan.changed, true);
assert.equal(plan.upstream, 'http://127.0.0.1:3001');
assert.match(plan.source, /location = \/sitemap\.xml/);
assert.match(plan.source, /proxy_set_header Host \$host/);
assert.doesNotMatch(plan.source, /rewrite \^ \/post-detail\.html last/);
assert.equal(prepare(plan.source, 'example.test').changed, false);
assert.throws(() => prepare(conf.replace('example.test alt.example.test', 'other.test'), 'example.test'), /server_not_unique/);
assert.throws(() => prepare(conf.replace('127.0.0.1:3001', 'other.test:3001'), 'example.test'), /unexpected_api_upstream/);
assert.throws(() => prepare(conf.replace('rewrite ^ /post-detail.html last;', 'return 404;'), 'example.test'), /unexpected_post_route/);
assert.throws(() => prepare(conf.replace('location /api/', 'location = /sitemap.xml { return 200; }\n  location /api/'), 'example.test'), /existing_sitemap_route/);
assert.throws(() => prepare(conf + '\n' + conf, 'example.test'), /server_not_unique/);

async function testApply() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wall-search-routing-'));
  const file = path.join(dir, 'fixture.conf');
  fs.writeFileSync(file, conf);
  const stat = fs.statSync(file);
  const probe = async url => url.endsWith('/post/0')
    ? { status: 200, robots: 'noindex, nofollow' }
    : { status: 200, text: '<urlset></urlset>' };
  const options = { config: file, stat, original: conf, result: plan, domain: 'example.test', nginx: 'fixture-nginx', probeFn: probe,
    maxChecks: 2, waitFn: async () => {} };
  try {
    let commands = [];
    const result = await applyPrepared({ ...options, runFn(binary, args) { commands.push([binary, ...args]); } });
    assert.equal(result.state, 'success');
    assert.equal(fs.readFileSync(file, 'utf8'), plan.source);
    assert.equal(fs.readFileSync(result.backup, 'utf8'), conf);
    assert.deepEqual(commands.map(command => command[0]), ['fixture-nginx', 'systemctl']);

    fs.writeFileSync(file, conf);
    let oldWorker = true;
    const reloadingProbe = async url => {
      if (url.startsWith('https:') && url.endsWith('/post/0') && oldWorker) {
        oldWorker = false;
        return { status: 200, robots: '' };
      }
      return probe(url);
    };
    await applyPrepared({ ...options, probeFn: reloadingProbe, runFn() {} });
    assert.equal(oldWorker, false, '重载后应允许旧 worker 短暂退出');
    assert.equal(fs.readFileSync(file, 'utf8'), plan.source);

    fs.writeFileSync(file, conf);
    commands = [];
    let firstCheck = true;
    await assert.rejects(applyPrepared({ ...options, runFn(binary, args) {
      commands.push([binary, ...args]);
      if (binary === 'fixture-nginx' && firstCheck) { firstCheck = false; throw new Error('syntax_failure'); }
    } }), /syntax_failure/);
    assert.equal(fs.readFileSync(file, 'utf8'), conf, '配置检测失败必须恢复原文件');
    assert.deepEqual(commands.map(command => command[0]), ['fixture-nginx', 'fixture-nginx']);

    commands = [];
    let firstReload = true;
    await assert.rejects(applyPrepared({ ...options, runFn(binary, args) {
      commands.push([binary, ...args]);
      if (binary === 'systemctl' && firstReload) { firstReload = false; throw new Error('reload_failure'); }
    } }), /reload_failure/);
    assert.equal(fs.readFileSync(file, 'utf8'), conf, '重载失败必须恢复原文件');
    assert.deepEqual(commands.map(command => command[0]), ['fixture-nginx', 'systemctl', 'fixture-nginx', 'systemctl']);

    commands = [];
    await assert.rejects(applyPrepared({ ...options,
      probeFn: async url => url.startsWith('https:') && url.endsWith('/post/0') ? { status: 200, robots: '' } : probe(url),
      runFn(binary, args) { commands.push([binary, ...args]); }
    }), /origin_check_failed/);
    assert.equal(fs.readFileSync(file, 'utf8'), conf, '源站验收失败必须恢复原文件');
    assert.deepEqual(commands.map(command => command[0]), ['fixture-nginx', 'systemctl', 'fixture-nginx', 'systemctl']);
    console.log('[search-routing] 通过：路由转换、幂等、配置冲突拒绝及失败回滚');
  } finally {
    if (path.dirname(file) !== dir || !path.basename(dir).startsWith('wall-search-routing-')) throw new Error('unsafe test directory');
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
testApply().catch(error => { console.error(error); process.exitCode = 1; });
