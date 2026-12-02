'use strict';

const assert = require('node:assert/strict');
const express = require('express');

const calls = [];
const postsForUser = [
  {
    id: 101, user_id: 1, role: 'user', status: 'approved', is_deleted: 0, is_anonymous: 0,
    title: '我的实名帖', content: '正文', images: null, video_url: null, video_poster: null,
    ip_region: '我的城市', created_at: '2026-10-26T08:00:00Z',
    resolution_outcome: 'solved', resolved_at: '2026-10-26T09:00:00Z',
    author_name: '本人', author_avatar: null, author_id: 1, author_role: 'user'
  },
  {
    id: 102, user_id: 1, role: 'user', status: 'pending', is_deleted: 0, is_anonymous: 1,
    title: '我的匿名帖', content: '匿名正文', images: null, video_url: null, video_poster: null,
    ip_region: '我的城市', created_at: '2026-10-25T08:00:00Z',
    resolution_outcome: null, resolved_at: null,
    author_name: null, author_avatar: null, author_id: null, author_role: null
  }
];
const favoritePosts = [
  {
    id: 201, user_id: 2, role: 'reviewer', status: 'approved', is_deleted: 0, is_anonymous: 0,
    title: '收藏甲', content: '甲正文', images: null, video_url: null, video_poster: null,
    ip_region: '甲城市', created_at: '2026-10-24T08:00:00Z',
    resolution_outcome: null, resolved_at: null,
    author_name: '作者甲', author_avatar: null, author_id: 2, author_role: 'reviewer'
  },
  {
    id: 202, user_id: 3, role: 'admin', status: 'approved', is_deleted: 0, is_anonymous: 0,
    title: '收藏乙', content: '乙正文', images: null, video_url: null, video_poster: null,
    ip_region: '乙城市', created_at: '2026-10-23T08:00:00Z',
    resolution_outcome: null, resolved_at: null,
    author_name: '作者乙', author_avatar: null, author_id: 3, author_role: 'admin'
  },
  {
    id: 203, user_id: 4, role: 'user', status: 'approved', is_deleted: 0, is_anonymous: 1,
    title: '收藏匿名帖', content: '匿名正文', images: null, video_url: null, video_poster: null,
    ip_region: '匿名城市', created_at: '2026-10-22T08:00:00Z',
    resolution_outcome: null, resolved_at: null,
    author_name: null, author_avatar: null, author_id: null, author_role: null
  }
];
const titleRows = {
  1: Array.from({ length: 6 }, (_, index) => ({
    user_id: 1, title_name: '本人称号' + (index + 1), icon: '🏅',
    title_color: '#111111', title_bg: '#eeeeee', sort_order: 20 - index, id: index + 1
  })),
  2: [{ user_id: 2, title_name: '审核称号', icon: '🛡️', title_color: '#2244aa', title_bg: '#dde5ff', sort_order: 3, id: 2 }],
  3: [{ user_id: 3, title_name: '管理员称号', icon: '⭐', title_color: '#aa5500', title_bg: '#fff0cc', sort_order: 4, id: 3 }]
};
let titleQueryCount = 0;

const pool = {
  async execute(sql, params = []) {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    calls.push({ sql: normalized, params: [...params] });

    if (normalized.includes('SELECT COUNT(*) as total FROM posts p WHERE')) return [[{ total: postsForUser.length }]];
    if (normalized.includes('SELECT COUNT(*) as total FROM favorites f')) return [[{ total: favoritePosts.length }]];
    if (normalized.includes('FROM posts p') && normalized.includes('WHERE p.user_id = ?')) {
      return [[...postsForUser].map(row => ({ ...row }))];
    }
    if (normalized.includes('FROM favorites f') && normalized.includes('JOIN posts p')) {
      return [[...favoritePosts].map(row => ({ ...row }))];
    }
    if (normalized.includes('FROM user_title_relations utr')) {
      titleQueryCount += 1;
      const ids = params.map(Number);
      return [ids.flatMap(id => (titleRows[id] || []).map(row => ({ ...row })))];
    }
    if (normalized.includes('SELECT post_id, \'like\' AS relation_type')) return [[{ post_id: 101, relation_type: 'like' }, { post_id: 102, relation_type: 'favorite' }]];
    if (normalized.includes('SELECT post_id FROM likes WHERE user_id = ?')) return [[{ post_id: 202 }]];
    throw new Error('Unexpected SQL: ' + normalized);
  }
};

const databasePath = require.resolve('../config/database');
const authPath = require.resolve('../middleware/auth');
const sharedPath = require.resolve('../routes/posts/shared');
const originalDatabase = require.cache[databasePath];
const originalAuth = require.cache[authPath];
const originalShared = require.cache[sharedPath];
require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: { pool } };
require.cache[authPath] = {
  id: authPath,
  filename: authPath,
  loaded: true,
  exports: {
    auth: (req, res, next) => { req.user = { id: 1, role: 'user' }; next(); },
    isStaffRole: () => false
  }
};
delete require.cache[sharedPath];
const profilesPath = require.resolve('../routes/posts/profiles');
delete require.cache[profilesPath];

async function main() {
  const app = express();
  app.use('/api/posts', require(profilesPath));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const mine = await (await fetch(base + '/api/posts/user/my?limit=10')).json();
    assert.equal(mine.code, 200);
    assert.equal(mine.data.posts.length, 2);
    assert.equal(mine.data.total, 2);
    assert.deepEqual(mine.data.posts.map(p => [p.is_liked, p.is_favorited]), [[true, false], [false, true]]);
    const ownPost = mine.data.posts.find(post => post.id === 101);
    assert.equal(ownPost.author_id, 1);
    assert.equal(ownPost.author_role, 'user');
    assert.equal(ownPost.author_titles.length, 5, '每位作者最多返回五个称号');
    assert.deepEqual(Object.keys(ownPost.author_titles[0]).sort(), ['icon', 'title_bg', 'title_color', 'title_name']);
    assert.equal(ownPost.resolution_outcome, 'solved', '结果关联字段必须保留');
    const ownAnonymous = mine.data.posts.find(post => post.id === 102);
    assert.equal(Object.hasOwn(ownAnonymous, 'author_id'), false, '我的匿名帖不得新增作者 ID');
    assert.equal(Object.hasOwn(ownAnonymous, 'author_role'), false, '我的匿名帖不得新增作者角色');
    assert.equal(Object.hasOwn(ownAnonymous, 'author_titles'), false, '我的匿名帖不得新增称号身份线索');
    assert.equal(ownAnonymous.user_id, 1, '我的帖子原有 user_id 边界必须保留');
    assert.equal(ownPost.ip_region, '我的城市', '作者仍可查看自己的 IP 归属地');

    const favorites = await (await fetch(base + '/api/posts/user/favorites')).json();
    assert.equal(favorites.code, 200);
    assert.equal(favorites.data.posts.length, 3);
    assert.equal(favorites.data.total, 3);
    assert.equal(favorites.data.posts.find(post => post.id === 201).author_titles[0].title_name, '审核称号');
    assert.equal(favorites.data.posts.find(post => post.id === 202).author_role, 'admin');
    assert.deepEqual(favorites.data.posts.map(p => [p.is_liked, p.is_favorited]), [[false, true], [true, true], [false, true]]);
    const favoriteAnonymous = favorites.data.posts.find(post => post.id === 203);
    assert.equal(Object.hasOwn(favoriteAnonymous, 'author_id'), false, '收藏匿名帖不得返回作者 ID');
    assert.equal(Object.hasOwn(favoriteAnonymous, 'author_role'), false, '收藏匿名帖不得返回作者角色');
    assert.equal(Object.hasOwn(favoriteAnonymous, 'author_titles'), false, '收藏匿名帖不得返回称号身份线索');
    assert.equal(Object.hasOwn(favoriteAnonymous, 'user_id'), false, '收藏匿名帖原有作者 ID 隔离必须保留');
    assert.equal(Object.hasOwn(favorites.data.posts[0], 'ip_region'), false, '收藏他人帖子不得返回 IP 归属地');
    assert.equal(titleQueryCount, 2, '每个列表只允许一次批量称号查询，不得逐帖 N+1');
    assert.equal(calls.filter(call => call.sql.includes('FROM user_title_relations utr')).every(call => call.sql.includes('ORDER BY ut.sort_order DESC, ut.id ASC')), true);
    assert.equal(calls.filter(call => call.sql.includes('FROM user_title_relations utr')).every(call => call.sql.includes('IN (?,?)') || call.sql.includes('IN (?)')), true);
    console.log('[profile-post-titles] 通过：我的帖子/收藏作者身份与称号批量返回、匿名隔离、结果/IP/分页字段保留');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  if (originalDatabase) require.cache[databasePath] = originalDatabase;
  else delete require.cache[databasePath];
  if (originalAuth) require.cache[authPath] = originalAuth;
  else delete require.cache[authPath];
  if (originalShared) require.cache[sharedPath] = originalShared;
  else delete require.cache[sharedPath];
  delete require.cache[profilesPath];
});
