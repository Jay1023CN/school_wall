const { pool } = require('../../config/database');
const { isStaffRole } = require('../../middleware/auth');

async function readPostRelations(userId, posts, knownFavorites = false) {
  const userLikes = new Set();
  const userFavorites = new Set();
  if (userId && posts.length) {
    const ids = posts.map(post => post.id);
    const slots = ids.map(() => '?').join(',');
    const where = `WHERE user_id = ? AND post_id IN (${slots})`;
    if (knownFavorites) {
      const [likes] = await pool.execute(`SELECT post_id FROM likes ${where}`, [userId, ...ids]);
      for (const row of likes) userLikes.add(row.post_id);
    } else {
      const [relations] = await pool.execute(`
        SELECT post_id, 'like' AS relation_type FROM likes ${where}
        UNION ALL SELECT post_id, 'favorite' AS relation_type FROM favorites ${where}
      `, [userId, ...ids, userId, ...ids]);
      for (const row of relations) {
        (row.relation_type === 'like' ? userLikes : userFavorites).add(row.post_id);
      }
    }
  }
  return { userLikes, userFavorites };
}

function wantsAnonymous(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

function canViewIpRegion(req, ownerId) {
  return !!(req.user && (isStaffRole(req.user.role) || Number(req.user.id) === Number(ownerId)));
}

async function anonymousEnabled(key, executor = pool) {
  const [rows] = await executor.execute('SELECT config_value FROM settings WHERE config_key = ?', [key]);
  return rows.length > 0 && rows[0].config_value === 'true';
}

function normalizePostVideoUrl(value) {
  if (value === undefined || value === null || value === '') return null;
  const pathname = String(value).split('?')[0];
  return /^\/uploads\/videos\/video_[A-Za-z0-9_-]+\.(?:mp4|webm|ogv)$/i.test(pathname) ? pathname : null;
}

function normalizePostVideoPosterUrl(value) {
  if (value === undefined || value === null || value === '') return null;
  const pathname = String(value).split('?')[0];
  return /^\/uploads\/posts\/post_[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|gif|webp)$/i.test(pathname) ? pathname : null;
}

function formatPost(post) {
  return {
    ...post,
    images: post.images ? JSON.parse(post.images) : [],
    video_url: normalizePostVideoUrl(post.video_url),
    video_poster: normalizePostVideoPosterUrl(post.video_poster),
    time_ago: getTimeAgo(post.created_at)
  };
}

function getTimeAgo(dateStr) {
  const now = new Date();
  const date = new Date(dateStr);
  const diff = Math.floor((now - date) / 1000);

  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
  if (diff < 604800) return Math.floor(diff / 86400) + '天前';
  return date.toLocaleDateString('zh-CN');
}

module.exports = {
  formatPost,
  readPostRelations,
  anonymousEnabled,
  canViewIpRegion,
  getTimeAgo,
  normalizePostVideoPosterUrl,
  normalizePostVideoUrl,
  wantsAnonymous
};
