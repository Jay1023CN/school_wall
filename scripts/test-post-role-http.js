'use strict';
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
process.env.WECHAT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
const roles = { 1: 'user', 2: 'reviewer', 3: 'radio_admin', 4: 'admin', 5: 'super_admin', 20: 'user', 30: 'user' };
let mutations = 0;
const executor = { async execute(sql, params) {
  if (/^(UPDATE|DELETE)/.test(sql)) { mutations++; return [{ affectedRows: 1 }]; }
  if (sql.includes('FROM users WHERE id = ?')) return [[{ id: Number(params[0]), role: roles[params[0]], status: 1 }]];
  if (sql.includes('FROM posts p')) return [[{ id: 214, user_id: 20, actual_user_id: 20, author_id: null, is_anonymous: 1, images: null, created_at: new Date() }]];
  if (sql.includes('FROM comments c') && !sql.includes('comment_replies')) return [[{ id: 40, user_id: 30, actual_user_id: 30, is_anonymous: 1, content: 'fixture comment', created_at: new Date() }]];
  if (sql.includes('FROM comment_replies r')) return [[{ id: 50, user_id: 30, comment_id: 40, is_anonymous: 1, content: 'fixture reply', created_at: new Date() }]];
  if (sql.includes('FROM posts WHERE id = ?')) return [[{ id: 214, user_id: 20, is_deleted: 0 }]];
  if (sql.includes('FROM comments WHERE id = ?')) return [[{ id: 40, user_id: 30 }]];
  if (sql.includes('FROM likes') || sql.includes('FROM favorites')) return [[]];
  throw new Error('Unexpected fixture SQL: ' + sql);
}, async beginTransaction() {}, async commit() {}, async rollback() {}, release() {} };
const pool = { execute: executor.execute, async getConnection() { return executor; } };
require.cache[require.resolve('../config/database')] = { loaded: true, exports: { pool } };

async function main() {
  const app = express();
  app.use(express.json());
  app.use('/api/posts', require('../routes/posts/feed'));
  app.use('/api/posts', require('../routes/posts/comments'));
  app.use('/api/posts', require('../routes/posts/write'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    for (const id of [null, 1, 2, 3, 4, 5, 20, 30]) {
      const headers = id ? { authorization: 'Bearer ' + jwt.sign({ id }, process.env.JWT_SECRET) } : {};
      const staff = id >= 2 && id <= 5;
      const detail = await (await fetch(origin + '/api/posts/214', { headers })).json();
      assert.equal(detail.code, 200, '有他人评论的帖子详情必须能加载');
      assert.equal(detail.data.comments[0].can_delete, Boolean(staff || id === 20 || id === 30));
      assert.equal(Object.hasOwn(detail.data.comments[0], 'actual_user_id'), id === 20, '保留原有匿名身份可见范围');
      const replies = await (await fetch(origin + '/api/posts/214/comments/40/replies', { headers })).json();
      assert.equal(replies.code, 200, '回复列表必须能加载');
      assert.equal(replies.data.replies[0].can_delete, Boolean(staff || id === 30));
      if (!id) continue;
      for (const [path, allowed] of [
        ['/214', staff || id === 20],
        ['/214/comments/40', staff || id === 20 || id === 30],
        ['/214/comments/40/replies/50', staff || id === 30]
      ]) {
        const before = mutations;
        const result = await (await fetch(origin + '/api/posts' + path, { method: 'DELETE', headers })).json();
        assert.equal(result.code, allowed ? 200 : 403, '删除操作保持原有权限规则');
        if (!allowed) assert.equal(mutations, before, '无权限不得写入');
      }
    }
    console.log('[post-role-http] 通过：访客、普通用户、四类管理角色及作者的详情/回复读取与删除权限分支');
  } finally { await new Promise(resolve => server.close(resolve)); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
