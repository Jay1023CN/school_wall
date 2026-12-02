'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', 'frontend', file), 'utf8');
const shared = read('js/site-settings.js');
const pages = ['404', 'edit-post', 'edit-profile', 'feedback', 'index', 'login', 'new-post', 'post-detail', 'profile', 'radio', 'register'];
for (const page of pages) {
  const html = read(page + '.html');
  assert.equal((html.match(/src="\/js\/site-settings\.js\?/g) || []).length, 1, page);
  assert(!html.includes("fetch('/api/site-info'"), page);
}
assert(read('index.html').indexOf('/js/site-settings.js') < read('index.html').indexOf('/js/home-inline.js'));
const theme = read('js/theme-mode.js');
assert(theme.includes("typeof json.json === 'function'"));

async function check(reuse) {
  const payload = {code: 200, data: {site_name: '新站名'}};
  const window = reuse ? {CampusWallSiteInfoPromise: Promise.resolve(payload)} : {};
  const document = {currentScript: {dataset: {pageTitle: '登录'}}, querySelector: () => logo};
  const logo = {};
  const cache = new Map([['siteSettings', '{"site_name":"旧站名"}']]);
  let requests = 0;
  vm.runInNewContext(shared, {
    window, document,
    localStorage: {getItem: key => cache.get(key), setItem: (key, value) => cache.set(key, value)},
    fetch: async () => { requests++; return {ok: true, json: async () => payload}; }
  });
  assert.equal(document.title, '旧站名 - 登录');
  await window.CampusWallSiteSettings.request();
  assert.equal(document.title, '新站名 - 登录');
  assert.equal(logo.textContent, '🏠 新站名');
  assert.deepEqual(JSON.parse(cache.get('siteSettings')), payload.data);
  assert.equal(requests, reuse ? 0 : 1);
}

Promise.all([check(true), check(false)]).then(() => console.log('[site-info-sharing] 11 页共用入口，缓存、请求去重、标题和导航通过'));
