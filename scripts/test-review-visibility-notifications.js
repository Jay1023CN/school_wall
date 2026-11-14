'use strict';

const assert = require('node:assert/strict');
const express = require('express');
const users = {
  20: { id: 20, role: 'user', permissions: [] },
  30: { id: 30, role: 'user', permissions: [] },
  2: { id: 2, role: 'reviewer', permissions: ['posts:review'] }
};

const notifications = [
  { id: 1, user_id: 20, title: '给作者' },
  { id: 2, user_id: 30, title: '给另一位用户' }
];

const pool = {
  async execute(sql, params) {
    if (sql.includes('FROM notifications WHERE user_id = ?') && sql.startsWith('DELETE')) {
      const userId = Number(params[0]);
      const before = notifications.length;
      for (let index = notifications.length - 1; index >= 0; index -= 1) {
        if (notifications[index].user_id === userId) notifications.splice(index, 1);
      }
      return [{ affectedRows: before - notifications.length }];
    }
    if (sql.includes('SELECT p.*') && sql.includes('FROM posts p')) {
      const isReviewerQuery = sql.includes("p.status <> 'approved'");
      const ownerId = params.length > 1 ? Number(params[1]) : null;
      const canSeePending = isReviewerQuery || ownerId === 20;
      return [canSeePending ? [{
        id: 901, user_id: 20, actual_user_id: 20, title: '待审测试帖', content: '仅授权可见',
        status: 'pending', reject_reason: null, is_deleted: 0, is_anonymous: 1,
        images: null, created_at: new Date(), comments_count: 0, likes_count: 0, views: 0
      }] : []];
    }
    if (sql.includes('FROM comments c')) return [[]];
    if (sql.includes('FROM likes') || sql.includes('FROM favorites')) return [[]];
    if (sql.includes('FROM users WHERE id = ?')) return [[users[Number(params[0])] || { id: params[0], status: 1 }]];
    throw new Error('Unexpected fixture SQL: ' + sql.replace(/\s+/g, ' ').trim().slice(0, 180));
  }
};

require.cache[require.resolve('../config/database')] = { loaded: true, exports: { pool } };
require.cache[require.resolve('../middleware/auth')] = {
  loaded: true,
  exports: {
    optionalAuth(req, _res, next) {
      const token = req.headers.authorization && req.headers.authorization.replace(/^Bearer\s+/i, '');
      if (token && users[Number(token)]) req.user = users[Number(token)];
      next();
    },
    auth(req, res, next) {
      const token = req.headers.authorization && req.headers.authorization.replace(/^Bearer\s+/i, '');
      if (!token || !users[Number(token)]) return res.status(401).json({ code: 401 });
      req.user = users[Number(token)];
      next();
    },
    isStaff() {},
    isStaffRole(role) { return role === 'reviewer' || role === 'admin' || role === 'super_admin'; }
  }
};

async function request(app, path, options = {}) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const response = await fetch('http://127.0.0.1:' + server.address().port + path, options);
    return { status: response.status, body: await response.json() };
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

async function main() {
  const feedApp = express();
  feedApp.use('/api/posts', require('../routes/posts/feed'));
  const pendingPost = '/api/posts/901';
  assert.equal((await request(feedApp, pendingPost)).body.code, 404, '访客不可见待审帖子');
  assert.equal((await request(feedApp, pendingPost, { headers: { authorization: 'Bearer 30' } })).body.code, 404, '其他普通用户不可见待审帖子');
  assert.equal((await request(feedApp, pendingPost, { headers: { authorization: 'Bearer 20' } })).body.code, 200, '作者可见自己的待审帖子');
  assert.equal((await request(feedApp, pendingPost, { headers: { authorization: 'Bearer 2' } })).body.code, 200, '具备 posts:review 的审核员可见待审帖子');
  const ownerPost = (await request(feedApp, pendingPost, { headers: { authorization: 'Bearer 20' } })).body.data;
  assert.equal(ownerPost.actual_user_id, 20, '作者可以看到自己的真实身份字段');
  const reviewerPost = (await request(feedApp, pendingPost, { headers: { authorization: 'Bearer 2' } })).body.data;
  assert.equal(Object.hasOwn(reviewerPost, 'actual_user_id'), false, '审核员不可扩大匿名作者真实身份可见范围');

  const notificationApp = express();
  notificationApp.use('/api/notifications', require('../routes/notifications'));
  const cleared = await request(notificationApp, '/api/notifications', {
    method: 'DELETE', headers: { authorization: 'Bearer 20' }
  });
  assert.equal(cleared.body.code, 200);
  assert.equal(cleared.body.data.deleted, 1, '清空接口只删除当前用户的通知');
  assert.deepEqual(notifications.map(item => item.user_id), [30], '其他用户通知保持不变');
  console.log('[review-visibility-notifications] 通过：公开/作者/审核员/普通用户边界、匿名身份隔离、通知清空用户隔离');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
