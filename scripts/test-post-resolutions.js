'use strict';

// Real Express handlers and transaction receipts; an in-memory SQL adapter keeps
// these regression cases independent of the business database.
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
process.env.WECHAT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
const clone = value => JSON.parse(JSON.stringify(value));
const makePost = (id, category, extra = {}) => ({
  id, category, user_id: 1, status: 'approved', is_deleted: 0,
  title: '校园求助', content: '测试内容', images: null, is_anonymous: 0,
  created_at: '2026-10-26T08:00:00Z', ...extra
});
let state = {
  posts: [makePost(1, 'help'), makePost(2, 'lost_found', { is_anonymous: 1 }),
    makePost(3, 'daily'), makePost(4, 'help', { status: 'pending' }),
    makePost(5, 'help', { is_deleted: 1 }), makePost(6, 'help', { user_id: 2 }),
    makePost(7, 'lost_found', { status: 'rejected' })],
  results: {}, receipts: {}
};
let gate = Promise.resolve();
let failWrite = false;
let clock = 0;
const calls = [];
async function execute(target, sql, params = []) {
  sql = sql.trim();
  calls.push({ sql, params });
  if (sql.includes('FROM users WHERE id = ?')) {
    return [[{ id: Number(params[0]), role: Number(params[0]) === 3 ? 'super_admin' : 'user', status: 1 }]];
  }
  if (sql.startsWith('INSERT INTO api_write_requests')) {
    const key = params.slice(0, 3).join(':');
    if (!target.receipts[key]) target.receipts[key] = { payload_hash: params[3], response_body: null };
    return [{ affectedRows: 1 }];
  }
  if (sql.includes('FROM api_write_requests')) return [[target.receipts[params.join(':')]].filter(Boolean)];
  if (sql.startsWith('UPDATE api_write_requests')) {
    Object.assign(target.receipts[params.slice(2).join(':')], { response_status: params[0], response_body: params[1] });
    return [{ affectedRows: 1 }];
  }
  if (sql.startsWith('SELECT') && sql.includes('FROM post_resolutions')) return [[target.results[params[0]]].filter(Boolean).map(clone)];
  if (sql.startsWith('INSERT INTO post_resolutions')) {
    if (failWrite) { failWrite = false; throw Object.assign(new Error('fixture write failure'), { code: 'FIXTURE_WRITE' }); }
    target.results[params[0]] = { outcome: params[1], resolved_at: 'result-time-' + (++clock) };
    return [{ affectedRows: 1 }];
  }
  if (sql.startsWith('DELETE FROM post_resolutions')) {
    delete target.results[params[0]];
    return [{ affectedRows: 1 }];
  }
  if (sql.includes('FROM posts WHERE id = ?')) {
    return [target.posts.filter(p => p.id === Number(params[0])).map(clone)];
  }
  if (sql.startsWith('UPDATE posts SET')) {
    const post = target.posts.find(p => p.id === Number(params[params.length - 1]));
    const fields = sql.split(' SET ')[1].split(' WHERE ')[0].split(', ');
    let index = 0;
    fields.forEach(field => {
      if (field.endsWith('= ?')) post[field.split(' = ')[0]] = params[index++];
      else if (field === 'reject_reason = NULL') post.reject_reason = null;
    });
    return [{ affectedRows: 1 }];
  }
  if (sql.includes('FROM settings')) return [[{ config_value: 'false' }]];
  if (sql.includes('FROM posts p')) {
    let posts = target.posts.filter(p => !p.is_deleted && p.status === 'approved');
    if (sql.includes('WHERE p.id = ?')) posts = posts.filter(p => p.id === Number(params[0]));
    if (sql.includes('p.category = ?')) posts = posts.filter(p => p.category === params[0]);
    if (sql.includes('pr.post_id IS NULL')) posts = posts.filter(p => ['help', 'lost_found'].includes(p.category) && !target.results[p.id]);
    if (sql.includes('COUNT(*)')) return [[{ total: posts.length }]];
    return [posts.map(p => ({
      ...clone(p), resolution_outcome: target.results[p.id]?.outcome || null,
      resolved_at: target.results[p.id]?.resolved_at || null,
      actual_user_id: p.user_id, ip_region_owner_id: p.user_id,
      author_id: p.is_anonymous ? null : p.user_id, author_name: p.is_anonymous ? null : '同学'
    }))];
  }
  if (/^SELECT/.test(sql)) return [[]];
  throw new Error('Unexpected SQL: ' + sql);
}
const pool = {
  execute: (sql, params) => execute(state, sql, params),
  async getConnection() {
    let transaction, unlock;
    return {
      async beginTransaction() {
        const previous = gate;
        gate = new Promise(resolve => { unlock = resolve; });
        await previous;
        transaction = clone(state);
      },
      execute: (sql, params) => execute(transaction, sql, params),
      async commit() { state = transaction; unlock(); unlock = null; },
      async rollback() { if (unlock) unlock(); unlock = null; },
      release() {}
    };
  }
};
require.cache[require.resolve('../config/database')] = { loaded: true, exports: { pool } };

async function main() {
  const app = express();
  app.use(express.json());
  app.use('/api/posts', require('../routes/posts'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function request(path, body, user = 1, key, method) {
    const headers = { 'Content-Type': 'application/json' };
    if (user) headers.authorization = 'Bearer ' + jwt.sign({ id: user }, process.env.JWT_SECRET);
    if (key) headers['Idempotency-Key'] = key;
    const response = await fetch(origin + '/api/posts' + path, {
      method: method || (body ? 'PUT' : 'GET'), headers, body: body ? JSON.stringify(body) : undefined
    });
    return response.json();
  }
  const change = (id, outcome, expected = 'open', user = 1, key) => request(
    '/' + id + '/resolution', { outcome, expected_outcome: expected }, user, key
  );
  try {
    const before = clone(state);
    for (const [id, outcome, user, expectedCode] of [
      [1, 'solved', null, 401], [1, 'solved', 2, 403], [1, 'solved', 3, 403],
      [3, 'solved', 1, 400], [4, 'solved', 1, 409], [5, 'solved', 1, 404],
      [999, 'solved', 1, 404], [1, 'found', 1, 400], [2, 'solved', 1, 400],
      [7, 'found', 1, 409], ['1 OR 1=1', 'solved', 1, 400]
    ]) assert.equal((await change(id, outcome, 'open', user)).code, expectedCode);
    assert.equal((await request('/1/resolution', { outcome: 'solved' })).code, 400);
    assert.deepEqual(state, before, '拒绝请求不得改变业务数据');

    const key = 'post-results-fixture-0001';
    const first = await change(1, 'solved', 'open', 1, key);
    assert.equal(first.code, 200);
    const time = state.results[1].resolved_at;
    assert.deepEqual(await change(1, 'solved', 'open', 1, key), first, '重复标识回放同一结果');
    assert.equal((await change(1, 'open', 'solved', 1, key)).code, 409, '同一标识不能更换内容');
    assert.equal((await change(1, 'solved')).code, 200);
    assert.equal(state.results[1].resolved_at, time, '相同结果不得刷新完成时间');
    assert.equal((await change(1, 'open', 'solved')).code, 200);
    assert.equal(state.results[1], undefined);

    const race = await Promise.all([change(2, 'found'), change(2, 'returned')]);
    assert.deepEqual(race.map(r => r.code).sort(), [200, 409], '旧页面不得覆盖另一页面的不同结果');
    const winningOutcome = state.results[2].outcome;
    assert.equal((await change(2, 'open', winningOutcome)).code, 200);
    assert.equal((await change(2, 'returned')).code, 200);
    assert.equal((await change(2, 'found', 'returned')).code, 200, '两类失物结果都可以设置');

    const anonymous = (await request('/2', undefined, null)).data;
    assert.equal(anonymous.resolution_outcome, 'found');
    assert.equal(anonymous.can_manage_resolution, false);
    assert.equal(anonymous.actual_user_id, undefined);
    assert.equal(anonymous.user_id, undefined);
    assert.equal(anonymous.author_id, null);
    assert.equal((await request('/2')).data.can_manage_resolution, true);
    assert.equal((await request('/2', undefined, 3)).data.can_manage_resolution, false);
    const feed = await request('/?category=lost_found', undefined, null);
    assert.equal(feed.data.posts[0].resolution_outcome, 'found');
    const open = await request('/?resolution=open', undefined, null);
    assert(open.data.posts.every(p => ['help', 'lost_found'].includes(p.category) && !p.resolution_outcome));
    assert.equal(open.data.total, open.data.posts.length);
    assert.equal((await request('/?resolution=invalid')).code, 400);
    const filteredCalls = calls.filter(c => c.sql.includes('pr.post_id IS NULL'));
    assert(filteredCalls.some(c => c.sql.includes('COUNT(*)')), '数量与分页都必须使用结果筛选');

    failWrite = true;
    const snapshot = clone(state);
    assert.equal((await change(1, 'solved', 'open', 1, 'post-results-fixture-fail')).code, 500);
    assert.deepEqual(state, snapshot, '结果与幂等收据必须一起回滚');
    assert.equal((await change(1, 'solved', 'open', 1, 'post-results-fixture-fail')).code, 200);
    assert.equal((await request('/1', { category: 'help', title: '同分类编辑', content: '补充' })).code, 200);
    assert.equal(state.results[1].outcome, 'solved', '同分类编辑保留结果');
    assert.equal((await request('/1', { category: 'daily', title: '改为日常', content: '补充' })).code, 200);
    assert.equal(state.results[1], undefined, '分类变更必须清理旧结果');
    assert.equal((await request('/2', undefined, null)).data.comments.length, 0, '更改结果不能自动发布评论');
    console.log('[post-resolutions] 通过：作者权限、审核与删除边界、结果恢复、匿名隔离、并发冲突、幂等回放、分页筛选、事务回滚和编辑分类转换');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
