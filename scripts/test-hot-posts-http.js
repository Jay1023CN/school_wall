'use strict';

const assert = require('node:assert/strict');
const express = require('express');

const BASE_NOW = Date.parse('2026-10-27T12:00:00.000Z');
let fakeNow = BASE_NOW;

function makePost(id, options = {}) {
  const anonymous = options.is_anonymous ? 1 : 0;
  const userId = options.user_id || id;
  return {
    id, user_id: userId, title: options.title || ('帖子' + id), content: options.content || '正文',
    images: null, video_url: null, video_poster: null, is_anonymous: anonymous,
    category: options.category || 'daily', likes_count: options.likes_count || 0,
    comments_count: options.comments_count || 0, views: 3, ip_region: options.ip_region || '秘密市',
    is_pinned: options.is_pinned ? 1 : 0, poll_type: null, status: options.status || 'approved',
    is_deleted: options.is_deleted ? 1 : 0, resolution_outcome: options.resolution_outcome || null,
    resolved_at: null, effective_comments: options.effective_comments || 0,
    other_comments: options.other_comments || 0, favorite_count: options.favorite_count || 0,
    author_name: anonymous ? null : (options.author_name || '作者' + userId),
    author_avatar: anonymous ? null : '/uploads/avatars/u' + userId + '.png',
    author_id: anonymous ? null : userId, author_role: anonymous ? null : (options.author_role || 'user'),
    created_at: options.created_at || new Date(BASE_NOW - id * 1000).toISOString()
  };
}

const fixture = {
  posts: [
    makePost(101, { user_id: 7, is_anonymous: 1, is_pinned: 1, likes_count: 0, created_at: '2026-10-27T08:00:00.000Z' }),
    makePost(102, { user_id: 2, category: 'help', likes_count: 3, effective_comments: 2, favorite_count: 1, created_at: '2026-10-27T10:00:00.000Z' }),
    makePost(103, { user_id: 3, status: 'pending', likes_count: 99 }),
    makePost(104, { user_id: 4, is_deleted: 1, likes_count: 99 }),
    makePost(105, { user_id: 5, likes_count: 1, favorite_count: 0, created_at: '2026-10-27T11:00:00.000Z' }),
    makePost(106, { user_id: 6, category: 'help', effective_comments: 1, other_comments: 1, created_at: '2026-10-27T09:00:00.000Z' })
  ],
  comments: [
    { id: 9001, post_id: 101, content: '匿名帖预览', is_anonymous: 1, created_at: '2026-10-27T08:30:00.000Z', ip_region: '评论秘密市', ip_region_owner_id: 8, author_name: null, author_avatar: null, author_id: null, author_role: null },
    { id: 9002, post_id: 102, content: '实名帖预览', is_anonymous: 0, created_at: '2026-10-27T10:30:00.000Z', ip_region: '评论公开市', ip_region_owner_id: 2, author_name: '评论者', author_avatar: '/avatar.png', author_id: 2, author_role: 'user' }
  ],
  likes: { 1: [102], 2: [101] },
  favorites: { 1: [101], 2: [102] },
  calls: []
};

function visiblePosts() {
  return fixture.posts.filter(post => post.status === 'approved' && !post.is_deleted);
}

function stateRows() {
  return visiblePosts().map(post => ({
    id: post.id, created_at: post.created_at, is_pinned: post.is_pinned,
    category: post.category, user_id: post.user_id, resolution_outcome: post.resolution_outcome
  }));
}

function scoreRows() {
  return visiblePosts().map(post => ({
    id: post.id, created_at: post.created_at, is_pinned: post.is_pinned,
    category: post.category, user_id: post.user_id, resolution_outcome: post.resolution_outcome,
    likes_count: post.likes_count, effective_comments: post.effective_comments,
    other_comments: post.other_comments, favorite_count: post.favorite_count
  }));
}

function matchesFilter(post, sql, params) {
  let cursor = 0;
  if (sql.includes('p.category IN')) {
    if (!['help', 'lost_found'].includes(post.category) || post.resolution_outcome) return false;
  }
  if (sql.includes('p.category = ?')) {
    if (post.category !== params[cursor]) return false;
    cursor += 1;
  }
  if (sql.includes('p.title LIKE ?')) {
    const keyword = String(params[cursor] || '').replace(/^%|%$/g, '');
    cursor += 2;
    if (!post.title.includes(keyword) && !post.content.includes(keyword)) return false;
  }
  if (sql.includes('p.user_id = ?')) {
    if (post.user_id !== Number(params[cursor]) || post.is_anonymous) return false;
  }
  return true;
}

function listRow(post) {
  return {
    id: post.id, title: post.title, content: post.content, images: post.images,
    video_url: post.video_url, video_poster: post.video_poster, is_anonymous: post.is_anonymous,
    category: post.category, likes_count: post.likes_count, comments_count: post.comments_count,
    views: post.views, ip_region: post.ip_region, ip_region_owner_id: post.user_id,
    is_pinned: post.is_pinned, poll_type: post.poll_type,
    resolution_outcome: post.resolution_outcome, resolved_at: post.resolved_at,
    author_name: post.author_name, author_avatar: post.author_avatar,
    author_id: post.author_id, author_role: post.author_role, created_at: post.created_at
  };
}

const pool = {
  async execute(sql, params = []) {
    fixture.calls.push({ sql, params: [...params] });
    if (sql.includes('/* hot-state */')) return [stateRows()];
    if (sql.includes('/* hot-score */')) return [scoreRows()];
    if (sql.includes('/* hot-filter */')) {
      return [visiblePosts().filter(post => matchesFilter(post, sql, params)).map(post => ({ id: post.id }))];
    }
    if (sql.includes('FROM user_title_relations')) {
      return [params.includes(2) ? Array.from({ length: 6 }, (_, i) => ({
        user_id: 2, id: i + 1, title_name: '称号' + (i + 1), icon: '★', title_color: null, title_bg: null
      })) : []];
    }
    if (sql.includes('SELECT c.id, c.post_id')) {
      const postIds = params.map(Number);
      return [fixture.comments.filter(comment => postIds.includes(comment.post_id)).map(comment => ({ ...comment }))];
    }
    if (sql.includes("SELECT post_id, 'like' AS relation_type")) {
      const userId = Number(params[0]);
      const liked = new Set(fixture.likes[userId] || []);
      const favorited = new Set(fixture.favorites[userId] || []);
      const postIds = [...new Set(params.slice(1).map(Number))];
      return [postIds.flatMap(postId => [
        ...(liked.has(postId) ? [{ post_id: postId, relation_type: 'like' }] : []),
        ...(favorited.has(postId) ? [{ post_id: postId, relation_type: 'favorite' }] : [])
      ])];
    }
    if (sql.includes('SELECT p.id, p.title, p.content')) {
      const filtered = visiblePosts().filter(post => matchesFilter(post, sql, params));
      const inMatch = sql.match(/p\.id IN \(([^)]+)\)/);
      if (inMatch) {
        const idCount = inMatch[1].split(',').length;
        const ids = params.slice(-idCount).map(Number);
        return [ids.map(id => filtered.find(post => post.id === id)).filter(Boolean).map(listRow)];
      }
      const limit = Number(params[params.length - 2]);
      const offset = Number(params[params.length - 1]);
      const rows = filtered.slice().sort((a, b) => b.is_pinned - a.is_pinned ||
        new Date(b.created_at) - new Date(a.created_at) || b.id - a.id);
      return [rows.slice(offset, offset + limit).map(listRow)];
    }
    if (sql.includes('SELECT COUNT(*) as total FROM posts p')) {
      return [[{ total: visiblePosts().filter(post => matchesFilter(post, sql, params)).length }]];
    }
    throw new Error('Unexpected SQL: ' + sql);
  }
};

const databasePath = require.resolve('../config/database');
const authPath = require.resolve('../middleware/auth');
const sharedPath = require.resolve('../routes/posts/shared');
const feedPath = require.resolve('../routes/posts/feed');
const originalDateNow = Date.now;
Date.now = () => fakeNow;
const originalDatabase = require.cache[databasePath];
const originalAuth = require.cache[authPath];
const originalShared = require.cache[sharedPath];
const originalFeed = require.cache[feedPath];
require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: { pool } };
require.cache[authPath] = {
  id: authPath, filename: authPath, loaded: true,
  exports: {
    optionalAuth: (req, res, next) => {
      const id = Number(req.headers['x-test-user']);
      if (Number.isInteger(id) && id > 0) {
        const role = req.headers['x-test-role'] || 'user';
        req.user = { id, role, permissions: role === 'reviewer' ? ['posts:review'] : [] };
      }
      next();
    },
    isStaffRole: role => ['reviewer', 'admin', 'super_admin', 'radio_admin'].includes(role)
  }
};
delete require.cache[sharedPath];
delete require.cache[feedPath];
const feedRouter = require(feedPath);

async function main() {
  const app = express();
  app.use('/api/posts', feedRouter);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  async function request(query, userId, role) {
    const headers = userId ? { 'x-test-user': String(userId) } : {};
    if (role) headers['x-test-role'] = role;
    const response = await fetch(base + '/api/posts?' + query, { headers });
    return { status: response.status, body: await response.json() };
  }
  try {
    const first = await request('sort=hot&limit=2');
    assert.equal(first.status, 200);
    assert.deepEqual(first.body.data.posts.map(post => post.id), [101, 102], '热榜必须置顶优先再按动态分数排序');
    assert.equal(first.body.data.total, 4, '热榜不得返回待审核或已删除帖子');
    assert.ok(first.body.data.hot_snapshot);
    assert.equal(first.body.data.posts[0].author_id, null, '匿名作者不得返回作者 ID');
    assert.equal(first.body.data.posts[0].author_role, null, '匿名作者不得返回角色');
    assert.equal(Object.hasOwn(first.body.data.posts[0], 'user_id'), false);
    assert.equal(Object.hasOwn(first.body.data.posts[0], 'ip_address'), false);
    assert.equal(Object.hasOwn(first.body.data.posts[0], 'ip_region'), false);
    assert.equal(first.body.data.posts[0].preview_comments[0].author_id, null, '匿名评论不得泄露作者');
    assert.equal(Object.hasOwn(first.body.data.posts[0].preview_comments[0], 'ip_address'), false);

    const named = first.body.data.posts[1];
    assert.deepEqual(named.author_titles.map(title => title.id), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(named.preview_comments[0].author_titles, named.author_titles);
    assert.equal(Object.hasOwn(named.author_titles[0], 'user_id'), false);
    const token = encodeURIComponent(first.body.data.hot_snapshot);
    const second = await request('sort=hot&limit=2&offset=2&hot_snapshot=' + token);
    assert.equal(second.status, 200);
    assert.equal(second.body.data.posts.length, 2, '带快照分页应返回第二页');
    assert.equal(second.body.data.hot_snapshot, first.body.data.hot_snapshot);
    const oldOffset = await request('sort=hot&limit=2&offset=2');
    assert.deepEqual(oldOffset.body.data.posts.map(post => post.id), second.body.data.posts.map(post => post.id), '旧 offset 客户端仍应可用');

    for (const role of ['reviewer', 'super_admin']) {
      const staff = await request('sort=hot&limit=10', 1, role);
      assert.equal(staff.body.data.total, 4, '后台角色的公开热榜也只展示已公开帖子');
      assert.equal(staff.body.data.posts.find(post => post.id === 101).author_id, null, '匿名作者不得暴露');
    }
    const openHelp = await request('sort=hot&category=help&resolution=open&limit=10');
    assert.deepEqual(openHelp.body.data.posts.map(post => post.id).sort(), [102, 106]);
    const keyword = await request('sort=hot&keyword=' + encodeURIComponent('帖子105'));
    assert.deepEqual(keyword.body.data.posts.map(post => post.id), [105]);
    const anonymousAuthor = await request('sort=hot&user_id=7');
    assert.equal(anonymousAuthor.body.data.total, 0, '按作者筛选不能暴露匿名帖子');

    const userOne = await request('sort=hot&limit=2', 1);
    const userTwo = await request('sort=hot&limit=2', 2);
    assert.equal(userOne.body.data.posts.find(post => post.id === 102).is_liked, true);
    assert.equal(userOne.body.data.posts.find(post => post.id === 102).is_favorited, false);
    assert.equal(userTwo.body.data.posts.find(post => post.id === 102).is_liked, false);
    assert.equal(userTwo.body.data.posts.find(post => post.id === 102).is_favorited, true);
    assert.notDeepEqual(userOne.body.data.posts.map(post => [post.id, post.is_liked, post.is_favorited]), userTwo.body.data.posts.map(post => [post.id, post.is_liked, post.is_favorited]));

    fixture.posts.find(post => post.id === 102).likes_count = 100;
    const stable = await request('sort=hot&limit=2&hot_snapshot=' + token);
    assert.equal(stable.status, 200);
    assert.deepEqual(stable.body.data.posts.map(post => post.id), first.body.data.posts.map(post => post.id), '五分钟内互动变化不得导致快照重复或漏项');
    const stableSecond = await request('sort=hot&limit=2&offset=2&hot_snapshot=' + token);
    assert.deepEqual(stableSecond.body.data.posts.map(post => post.id), second.body.data.posts.map(post => post.id), '五分钟内互动变化不得导致后续页重复或漏项');

    fixture.posts.find(post => post.id === 102).resolution_outcome = 'solved';
    assert.equal((await request('sort=hot&limit=2&hot_snapshot=' + token)).status, 409, '处理结果变化必须让旧 token 返回409');
    fixture.posts.find(post => post.id === 102).resolution_outcome = null;
    fixture.posts.find(post => post.id === 105).is_pinned = 1;
    assert.equal((await request('sort=hot&limit=2&hot_snapshot=' + token)).status, 409, '置顶变化必须让旧 token 返回409');
    fixture.posts.find(post => post.id === 105).is_pinned = 0;
    fixture.posts.find(post => post.id === 106).status = 'pending';
    assert.equal((await request('sort=hot&limit=2&hot_snapshot=' + token)).status, 409, '下架/审核状态变化必须让旧 token 返回409');
    fixture.posts.find(post => post.id === 106).status = 'approved';

    const help = await request('sort=hot&category=help&limit=2');
    assert.equal(help.status, 200);
    const dailyWithHelpToken = await request('sort=hot&category=daily&limit=2&hot_snapshot=' + encodeURIComponent(help.body.data.hot_snapshot));
    assert.equal(dailyWithHelpToken.status, 409, '类别筛选变化必须让旧 token 返回409');

    const latestCallStart = fixture.calls.length;
    const latest = await request('sort=latest&limit=2');
    assert.equal(latest.status, 200);
    assert.equal(fixture.calls.slice(latestCallStart).some(call => call.sql.includes('/* hot-')), false, '最新排序必须继续走原有 SQL 路径');
    assert.equal(latest.body.data.posts.length, 2);

    fakeNow = BASE_NOW + 5 * 60 * 1000 + 1;
    assert.equal((await request('sort=hot&limit=2&hot_snapshot=' + token)).status, 409, '超过五分钟必须拒绝旧 token');
    fixture.posts.find(post => post.id === 105).likes_count = 100;
    fixture.posts.find(post => post.id === 105).favorite_count = 100;
    const refreshed = await request('sort=hot&limit=2');
    assert.equal(refreshed.status, 200);
    assert.notEqual(refreshed.body.data.hot_snapshot, first.body.data.hot_snapshot);
    assert.deepEqual(refreshed.body.data.posts.map(post => post.id), [101, 105], '新快照应反映五分钟后的动态分数');
    console.log('[hot-posts-http] 通过：公开可见性、动态排序、快照分页、互动隔离、评论预览、筛选/状态冲突、匿名/IP边界和旧 offset 兼容');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  Date.now = originalDateNow;
  if (originalDatabase) require.cache[databasePath] = originalDatabase;
  else delete require.cache[databasePath];
  if (originalAuth) require.cache[authPath] = originalAuth;
  else delete require.cache[authPath];
  if (originalShared) require.cache[sharedPath] = originalShared;
  else delete require.cache[sharedPath];
  if (originalFeed) require.cache[feedPath] = originalFeed;
  else delete require.cache[feedPath];
});
