'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const { registerStaticPages } = require('../http/static-pages');
const { createSitemapHandler, publicPostUrl, MAX_SITEMAP_URLS, PUBLIC_PAGES } = require('../services/public-search');

const records = [
  { id: 42, title: '校园 <消息> $&', content: '正文 & "引号"\n<script>alert(1)</script> $&', status: 'approved', is_deleted: 0, updated_at: '2026-10-27 12:00:00' },
  { id: 43, title: '待审核私有内容', content: '不应公开', status: 'pending', is_deleted: 0 },
  { id: 44, title: '已删除私有内容', content: '不应公开', status: 'approved', is_deleted: 1 }
];
let unavailable = false;
const pool = { async execute(sql, params = []) {
  if (unavailable) throw Object.assign(new Error('fixture'), { code: 'DB_UNAVAILABLE' });
  assert.match(sql, /status\s*=\s*['"]approved['"]/);
  assert.match(sql, /is_deleted\s*=\s*0/);
  const visible = records.filter(row => row.status === 'approved' && row.is_deleted === 0);
  if (sql.includes('WHERE id = ?')) return [visible.filter(row => row.id === params[0])];
  assert.match(sql, new RegExp(`LIMIT ${MAX_SITEMAP_URLS - PUBLIC_PAGES.length}$`));
  return [visible];
} };

async function main() {
  for (const page of ['index', 'radio', 'feedback', 'agreement', 'privacy']) {
    const html = fs.readFileSync(path.join(__dirname, '..', 'frontend', page + '.html'), 'utf8');
    assert.match(html, /src="\/js\/baidu-push\.js\?v=\d+" defer/);
    assert.doesNotMatch(html, /zz\.bdstatic\.com\/linksubmit/);
  }
  for (const page of ['404', 'new-post', 'edit-post', 'edit-profile', 'profile', 'login', 'register', 'reset-password', 'post-detail']) {
    const html = fs.readFileSync(path.join(__dirname, '..', 'frontend', page + '.html'), 'utf8');
    assert.doesNotMatch(html, /baidu-push\.js|zz\.bdstatic\.com\/linksubmit/);
  }
  const siteUrl = 'https://example.invalid';
  const app = express();
  registerStaticPages(app, { staticRoot: path.join(__dirname, '..', 'public'), searchPool: pool, siteUrl });
  app.get('/api/sitemap.xml', createSitemapHandler(pool, siteUrl));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const sitemap = await fetch(origin + '/sitemap.xml');
    assert.equal(sitemap.status, 200);
    assert.match(sitemap.headers.get('content-type'), /xml/);
    const xml = await sitemap.text();
    assert.match(xml, /<loc>https:\/\/example\.invalid\/post\/42<\/loc>/);
    assert.doesNotMatch(xml, /post\/(?:43|44)|post-detail\.html/);
    assert.doesNotMatch(xml, /<lastmod>/, '浏览量会刷新 updated_at，不能冒充正文更新时间');
    assert.equal(xml, await (await fetch(origin + '/api/sitemap.xml')).text());

    const page = await fetch(origin + '/post/42');
    assert.equal(page.status, 200);
    assert.match(page.headers.get('cache-control'), /no-cache/);
    const html = await page.text();
    assert.match(html, /<title>校园 &lt;消息&gt; \$&amp; - 校园墙<\/title>/);
    assert.match(html, /<link rel="canonical" href="https:\/\/example\.invalid\/post\/42">/);
    assert.match(html, /<meta property="og:url" content="https:\/\/example\.invalid\/post\/42">/);
    assert.match(html, /正文 &amp; &quot;引号&quot;/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; \$&amp;/);
    assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);

    for (const id of [43, 44, 99, 0, '999999999999999999999']) {
      const response = await fetch(origin + '/post/' + id);
      assert.equal(response.status, 200, '保留作者与审核员通过客户端访问未公开帖子的能力');
      assert.match(response.headers.get('x-robots-tag'), /noindex/);
      const body = await response.text();
      assert.doesNotMatch(body, /待审核私有内容|已删除私有内容|不应公开/);
      assert.doesNotMatch(body, /rel="canonical"/);
    }
    assert.equal(publicPostUrl('https://example.invalid/', '0042'), 'https://example.invalid/post/42');
    assert.throws(() => publicPostUrl(siteUrl, '../42'));
    unavailable = true;
    const failedPost = await fetch(origin + '/post/42');
    assert.equal(failedPost.status, 503);
    assert.match(failedPost.headers.get('x-robots-tag'), /noindex/);
    assert.equal((await fetch(origin + '/sitemap.xml')).status, 503);
    console.log('[public-search] 通过：公开帖子首屏、内容转义、审核和删除边界、地图及故障响应');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
