'use strict';

const express = require('express');
const { pool } = require('../../config/database');
const { auth } = require('../../middleware/auth');
const { runWriteTransaction } = require('../../services/write-transaction');
const { acceptsOutcome, supportsResolution } = require('../../services/post-resolutions');
const router = express.Router();
const validOutcomes = ['open', 'found', 'returned', 'solved'];

router.put('/:id/resolution', auth, async (req, res) => {
  const postId = Number(req.params.id);
  const { outcome, expected_outcome: expectedOutcome } = req.body;
  if (!Number.isSafeInteger(postId) || postId <= 0 ||
      !validOutcomes.includes(outcome) || !validOutcomes.includes(expectedOutcome)) {
    return res.status(400).json({ code: 400, message: '请选择有效的处理结果' });
  }
  try {
    const result = await runWriteTransaction(pool, req, 'posts.resolution.update', async connection => {
      // All result changes and author edits lock the post first, including when
      // no result row exists yet. This also serializes category changes.
      const [posts] = await connection.execute(
        'SELECT user_id, category, status, is_deleted FROM posts WHERE id = ? FOR UPDATE', [postId]
      );
      const post = posts[0];
      if (!post || post.is_deleted) return { status: 404, body: { code: 404, message: '帖子不存在' } };
      if (String(post.user_id) !== String(req.user.id)) {
        return { status: 403, body: { code: 403, message: '只有作者可以更新处理结果' } };
      }
      if (post.status !== 'approved') {
        return { status: 409, body: { code: 409, message: '帖子通过审核后才可以更新结果' } };
      }
      if (!supportsResolution(post.category) || !acceptsOutcome(post.category, outcome)) {
        return { status: 400, body: { code: 400, message: '该分类不支持这个处理结果' } };
      }
      const [rows] = await connection.execute(
        'SELECT outcome, resolved_at FROM post_resolutions WHERE post_id = ? FOR UPDATE', [postId]
      );
      const currentOutcome = rows[0] ? rows[0].outcome : 'open';
      if (currentOutcome !== expectedOutcome && currentOutcome !== outcome) {
        return { status: 409, body: { code: 409, message: '结果已在其他页面更新，请刷新后再试' } };
      }
      if (currentOutcome !== outcome) {
        if (outcome === 'open') {
          await connection.execute('DELETE FROM post_resolutions WHERE post_id = ?', [postId]);
        } else {
          await connection.execute(
            'INSERT INTO post_resolutions (post_id, outcome, resolved_at) VALUES (?, ?, NOW()) ON DUPLICATE KEY UPDATE outcome = VALUES(outcome), resolved_at = NOW()',
            [postId, outcome]
          );
        }
      }
      const [updated] = await connection.execute(
        'SELECT outcome, resolved_at FROM post_resolutions WHERE post_id = ?', [postId]
      );
      return { status: 200, body: {
        code: 200, message: outcome === 'open' ? '已恢复为进行中' : '已更新处理结果',
        data: { resolution_outcome: updated[0] ? updated[0].outcome : null, resolved_at: updated[0] ? updated[0].resolved_at : null }
      } };
    });
    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error('更新帖子结果失败:', error.code || error.message);
    return res.status(500).json({ code: 500, message: '结果暂时无法保存，请稍后重试' });
  }
});

module.exports = router;
