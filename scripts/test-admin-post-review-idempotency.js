'use strict';

const assert = require('node:assert/strict');
const express = require('express');

const post = { id: 701, user_id: 20, title: '并发审核测试帖', status: 'pending', reject_reason: null, is_deleted: 0 };
const createdNotifications = [];
const pushes = [];

const pool = {
  async execute(sql, params) {
    if (sql.includes('SELECT status, reject_reason FROM posts')) {
      return [[{ status: post.status, reject_reason: post.reject_reason }]];
    }
    if (sql.includes('SELECT status FROM posts WHERE id = ?')) {
      return [[{ status: post.status }]];
    }
    if (sql.includes('SELECT id, user_id, title, status FROM posts')) {
      return [[{ id: post.id, user_id: post.user_id, title: post.title, status: post.status }]];
    }
    if (sql.includes('UPDATE posts SET status = ?, reject_reason = ?') && sql.includes('AND status = ?')) {
      const nextStatus = params[0];
      const reason = params[1];
      const expectedStatus = params[3];
      if (post.status !== expectedStatus) return [{ affectedRows: 0 }];
      if (post.status === nextStatus && post.reject_reason === reason) return [{ affectedRows: 0 }];
      post.status = nextStatus;
      post.reject_reason = reason;
      return [{ affectedRows: 1 }];
    }
    if (sql.includes('UPDATE posts SET reject_reason = ?')) {
      if (post.status !== params[2]) return [{ affectedRows: 0 }];
      post.reject_reason = params[0];
      return [{ affectedRows: 1 }];
    }
    if (sql.includes('SELECT p.user_id, p.title')) {
      return [[{ user_id: post.user_id, title: post.title, email: null, nickname: '作者', username: 'author' }]];
    }
    throw new Error('Unexpected fixture SQL: ' + sql.replace(/\s+/g, ' ').trim().slice(0, 180));
  }
};

require.cache[require.resolve('../config/database')] = { loaded: true, exports: { pool } };
require.cache[require.resolve('../middleware/auth')] = {
  loaded: true,
  exports: { requirePermission() { return (_req, _res, next) => next(); } }
};
require.cache[require.resolve('../services/notification')] = {
  loaded: true,
  exports: { async createNotification(...args) { createdNotifications.push(args); } }
};
require.cache[require.resolve('../services/baidu-push')] = {
  loaded: true,
  exports: { pushPost(id) { pushes.push(id); } }
};
require.cache[require.resolve('../services/email')] = {
  loaded: true,
  exports: {
    async notifyPostApproved() {},
    async notifyPostRejected() {}
  }
};

async function main() {
  const app = express();
  app.use(express.json());
  app.use('/api/admin', require('../routes/admin/posts'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    const request = (body, path = '/api/admin/posts/701/status') => fetch(origin + path, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
    }).then(response => response.json());

    const firstPair = await Promise.all([
      request({ status: 'approved' }),
      request({ status: 'approved' })
    ]);
    assert.deepEqual(firstPair.map(result => result.code).sort(), [200, 200], '同一旧状态的并发请求保持兼容响应');
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(createdNotifications.length, 1, '并发单条审核只产生一条站内通知');
    assert.deepEqual(pushes, ['701'], '并发单条审核只触发一次推送');

    await request({ status: 'approved', reason: '旧客户端重复提交' });
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(createdNotifications.length, 1, '同状态重试不重复通知');

    post.status = 'pending';
    post.reject_reason = null;
    createdNotifications.length = 0;
    pushes.length = 0;
    const batchPair = await Promise.all([
      request({ ids: [701], status: 'rejected', reason: '批量理由' }, '/api/admin/posts/batch-status'),
      request({ ids: [701], status: 'rejected', reason: '批量理由' }, '/api/admin/posts/batch-status')
    ]);
    assert.deepEqual(batchPair.map(result => result.code), [200, 200], '批量审核保留旧响应语义');
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(createdNotifications.length, 1, '并发批量审核只产生一条站内通知');
    assert.equal(post.status, 'rejected');
    console.log('[admin-post-review-idempotency] 通过：单条/批量状态条件更新、同状态重试和并发旧状态只通知一次');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
