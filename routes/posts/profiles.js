const express = require('express');
const { pool } = require('../../config/database');
const { auth } = require('../../middleware/auth');
const { getPagination } = require('../../services/pagination');
const { readPublicProfile } = require('../../services/public-profile');
const { readAuthorTitles } = require('../../services/author-titles');
const { readPostRelations, canViewIpRegion, formatPost } = require('./shared');

const router = express.Router();

// 按页批量读取实名作者称号，沿用详情最多五个的规则；匿名帖不携带身份标签。
async function attachAuthorTitles(posts) {
  const authorIds = posts.filter(post => !post.is_anonymous).map(post => post.author_id);
  const titlesByUser = await readAuthorTitles(authorIds).catch(() => new Map());

  posts.forEach(post => {
    if (post.is_anonymous) {
      delete post.author_id;
      delete post.author_role;
      delete post.author_titles;
      return;
    }
    if (post.author_id) post.author_titles = titlesByUser.get(post.author_id) || [];
  });
}

router.get('/search-users', auth, async (req, res) => {
  try {
    const { q } = req.query;
    const { limit: userLimit } = getPagination(req.query, { defaultLimit: 20, maxLimit: 50 });
    const currentUserId = req.user.id;

    let users;
    if (!q || q.trim().length < 1) {
      [users] = await pool.execute(
        'SELECT id, nickname, avatar FROM users WHERE status = 1 AND id != ? ORDER BY created_at DESC LIMIT ?',
        [currentUserId, userLimit]
      );
    } else {
      const searchTerm = '%' + q.trim() + '%';
      [users] = await pool.execute(
        'SELECT id, nickname, avatar FROM users WHERE nickname LIKE ? AND status = 1 AND id != ? LIMIT ?',
        [searchTerm, currentUserId, userLimit]
      );
    }

    res.json({ code: 200, data: { users } });
  } catch (err) {
    console.error('搜索用户错误:', err);
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.get('/users/:id', readPublicProfile);

async function listProfilePosts(req, res, favorites) {
  try {
    const { limit, offset } = getPagination(req.query, { defaultLimit: 10, maxLimit: 50 });
    const source = favorites ? 'favorites f JOIN posts p ON f.post_id = p.id' : 'posts p';
    const owner = favorites ? 'f' : 'p';
    const where = `${owner}.user_id = ? AND p.is_deleted = 0`;
    const [posts] = await pool.execute(`
      SELECT p.*, pr.outcome AS resolution_outcome, pr.resolved_at,
             CASE WHEN p.is_anonymous = 1 THEN NULL ELSE u.nickname END as author_name,
             CASE WHEN p.is_anonymous = 1 THEN NULL ELSE u.avatar END as author_avatar,
             CASE WHEN p.is_anonymous = 1 THEN NULL ELSE u.id END as author_id,
             CASE WHEN p.is_anonymous = 1 THEN NULL ELSE u.role END as author_role
      FROM ${source}
      LEFT JOIN post_resolutions pr ON pr.post_id = p.id
      LEFT JOIN users u ON p.user_id = u.id
      WHERE ${where} ORDER BY ${owner}.created_at DESC LIMIT ? OFFSET ?
    `, [req.user.id, limit, offset]);

    await attachAuthorTitles(posts);
    const [countResult] = await pool.execute(`SELECT COUNT(*) as total FROM ${source} WHERE ${where}`, [req.user.id]);
    const { userLikes, userFavorites } = await readPostRelations(req.user.id, posts, favorites);

    const processedPosts = posts.map(post => {
      const processedPost = formatPost(post);
      processedPost.is_liked = userLikes.has(post.id);
      processedPost.is_favorited = favorites || userFavorites.has(post.id);
      if (!canViewIpRegion(req, post.user_id)) delete processedPost.ip_region;
      delete processedPost.ip_address;
      if (favorites && post.is_anonymous) delete processedPost.user_id;
      return processedPost;
    });

    res.json({
      code: 200,
      data: {
        posts: processedPosts,
        total: countResult[0].total,
        totalPages: Math.ceil(countResult[0].total / limit)
      }
    });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
}

router.get('/user/my', auth, (req, res) => listProfilePosts(req, res, false));
router.get('/user/favorites', auth, (req, res) => listProfilePosts(req, res, true));

module.exports = router;
