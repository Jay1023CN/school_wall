'use strict';

const { readProfileTitles } = require('./author-titles');
const { pool } = require('../config/database');

async function readPublicProfile(req, res) {
  res.set('Cache-Control', 'no-store');
  const id = Number(req.params.id);
  if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(id) || id > 2147483647) {
    return res.status(400).json({ code: 400, message: '用户编号无效' });
  }

  try {
    const [[profile]] = await pool.execute(`
      SELECT u.id, u.nickname, u.avatar,
        (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id AND p.status = 'approved'
          AND p.is_deleted = 0 AND p.is_anonymous = 0) AS post_count,
        (SELECT COUNT(*) FROM comments c
          JOIN posts p ON p.id = c.post_id
          WHERE c.user_id = u.id AND c.is_anonymous = 0 AND p.status = 'approved' AND p.is_deleted = 0) AS comment_count,
        (SELECT COALESCE(SUM(p.likes_count), 0) FROM posts p WHERE p.user_id = u.id
          AND p.status = 'approved' AND p.is_deleted = 0 AND p.is_anonymous = 0) AS likes_count,
        (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS followers_count,
        (SELECT COUNT(*) FROM follows f WHERE f.follower_id = u.id) AS following_count
      FROM users u WHERE u.id = ?
    `, [id]);
    if (!profile) return res.json({ code: 404, message: '用户不存在' });

    const titles = await readProfileTitles(id);

    const { nickname, avatar, post_count, comment_count, likes_count, followers_count, following_count } = profile;
    res.json({
      code: 200,
      data: { id, nickname, avatar, post_count, comment_count, likes_count, followers_count, following_count, titles }
    });
  } catch (err) {
    console.error('读取公开资料失败:', err.code || err.name);
    res.status(500).json({ code: 500, message: '服务器错误' });
  }
}

module.exports = { readPublicProfile };
