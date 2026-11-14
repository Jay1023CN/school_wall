const express = require('express');
const { pool } = require('../../config/database');
const { requirePermission } = require('../../middleware/auth');
const { pushPost } = require('../../services/baidu-push');
const { notifyPostApproved, notifyPostRejected } = require('../../services/email');
const { createNotification } = require('../../services/notification');
const { getPagination } = require('../../services/pagination');
const { getErrorDetail } = require('../../services/async-utils');

const router = express.Router();
router.get('/posts', requirePermission('posts:review'), async (req, res) => {
  try {
    const { page, limit, offset } = getPagination(req.query, { defaultLimit: 20, maxLimit: 100 });
    const { status } = req.query;
    const rawKeyword = req.query.keyword;
    if (rawKeyword != null && (typeof rawKeyword !== 'string' || rawKeyword.length > 100)) {
      return res.status(400).json({ code: 400, message: '搜索内容不能超过100个字符' });
    }
    const keyword = (rawKeyword || '').trim();

    let whereClause = 'p.is_deleted = 0';
    const params = [];
    if (status) {
      whereClause += ' AND p.status = ?';
      params.push(status);
    }

    if (keyword) {
      const exactId = /^\d+$/.test(keyword) && Number.isSafeInteger(Number(keyword)) && Number(keyword) > 0;
      whereClause += ' AND (p.title LIKE ? OR u.nickname LIKE ? OR u.username LIKE ?' + (exactId ? ' OR p.id = ?)' : ')');
      const pattern = '%' + keyword + '%';
      params.push(pattern, pattern, pattern);
      if (exactId) params.push(Number(keyword));
    }

    const [[posts], [countResult]] = await Promise.all([
      pool.execute(`
      SELECT p.id, p.title, p.category, p.status, p.created_at, p.ip_region, p.is_pinned, u.username, u.nickname
      FROM posts p
      LEFT JOIN users u ON p.user_id = u.id
      WHERE ${whereClause}
      ORDER BY p.created_at DESC
      LIMIT ? OFFSET ?
    `, [...params, parseInt(limit), parseInt(offset)]),
      pool.execute(`SELECT COUNT(*) as total FROM posts p LEFT JOIN users u ON p.user_id = u.id WHERE ${whereClause}`, params)
    ]);

    res.json({
      code: 200,
      data: {
        posts: posts.map(p => ({ ...p, images: p.images ? JSON.parse(p.images) : [] })),
        total: countResult[0].total,
        totalPages: Math.ceil(countResult[0].total / limit)
      }
    });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.put('/posts/:id/status', requirePermission('posts:review'), async (req, res) => {
  try {
    const { status } = req.body;
    const rejectReason = status === 'rejected' ? String((req.body && req.body.reason) || '').trim().slice(0, 500) : null;
    if (!['approved', 'rejected'].includes(status)) {
      return res.json({ code: 400, message: '无效状态' });
    }
    const [currentRows] = await pool.execute(
      'SELECT status, reject_reason FROM posts WHERE id = ? AND is_deleted = 0',
      [req.params.id]
    );
    if (!currentRows.length) return res.json({ code: 404, message: '帖子不存在或已在回收站' });
    const previousStatus = currentRows[0].status;
    // Keep the old status in the predicate. Two reviewers reading the same
    // row may race; only the request that changes that exact old state owns
    // the notification and push side effects.
    const [updated] = await pool.execute(
      'UPDATE posts SET status = ?, reject_reason = ? WHERE id = ? AND is_deleted = 0 AND status = ?',
      [status, rejectReason, req.params.id, previousStatus]
    );
    let transitioned = updated.affectedRows > 0 && previousStatus !== status;
    if (!updated.affectedRows) {
      const [latestRows] = await pool.execute(
        'SELECT status FROM posts WHERE id = ? AND is_deleted = 0',
        [req.params.id]
      );
      if (!latestRows.length) return res.json({ code: 404, message: '帖子不存在或已在回收站' });
      if (latestRows[0].status !== status) return res.status(409).json({ code: 409, message: '帖子状态已变化，请刷新后重试' });
      // Same-state retries keep the latest reason compatible with old clients,
      // but are deliberately not transitions and never notify/push again.
      await pool.execute(
        'UPDATE posts SET reject_reason = ? WHERE id = ? AND is_deleted = 0 AND status = ?',
        [rejectReason, req.params.id, status]
      );
    }

    if (transitioned) setImmediate(async () => {
      try {
        const [posts] = await pool.execute('SELECT p.user_id, p.title, u.email, u.nickname, u.username FROM posts p LEFT JOIN users u ON p.user_id = u.id WHERE p.id = ? AND p.is_deleted = 0', [req.params.id]);
        if (posts.length > 0) {
          const user = posts[0];
          const userNickname = user.nickname || user.username || '用户';
          if (status === 'approved') {
            await createNotification(user.user_id, 'post_approved', '帖子审核通过', '你的帖子《' + (user.title || '无标题') + '》已通过审核。', req.params.id, 'post');
            if (user.email) await notifyPostApproved(user.email, userNickname, user.title || '无标题', user.user_id);
          } else {
            const reasonText = rejectReason || '暂未提供具体理由，请联系管理员。';
            await createNotification(user.user_id, 'post_rejected', '帖子审核未通过', '你的帖子《' + (user.title || '无标题') + '》未通过审核。理由：' + reasonText, req.params.id, 'post');
            if (user.email) await notifyPostRejected(user.email, userNickname, user.title || '无标题', rejectReason || '', user.user_id);
          }
        }
      } catch (err) {
        console.error('[Email] 发送帖子审核通知失败:', getErrorDetail(err));
      }
    });

    if (transitioned && status === 'approved') setImmediate(function() { pushPost(req.params.id); });

    res.json({ code: 200, message: '操作成功' });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.put('/posts/batch-status', requirePermission('posts:review'), async (req, res) => {
  try {
    const { ids, status } = req.body;
    const rejectReason = status === 'rejected' ? String((req.body && req.body.reason) || '').trim().slice(0, 500) : null;
    if (!Array.isArray(ids) || ids.length === 0 || !['approved', 'rejected'].includes(status)) {
      return res.json({ code: 400, message: '无效参数' });
    }
    const postIds = [...new Set(ids)];
    const placeholders = postIds.map(() => '?').join(',');
    const [currentRows] = await pool.execute(`SELECT id, user_id, title, status FROM posts WHERE id IN (${placeholders}) AND is_deleted = 0`, postIds);
    const changedRows = [];
    for (const post of currentRows) {
      if (post.status === status) {
        // Preserve reason updates from existing admin clients without treating
        // a retry as a new moderation transition.
        await pool.execute(
          'UPDATE posts SET reject_reason = ? WHERE id = ? AND is_deleted = 0 AND status = ?',
          [rejectReason, post.id, status]
        );
        continue;
      }
      const [updated] = await pool.execute(
        'UPDATE posts SET status = ?, reject_reason = ? WHERE id = ? AND is_deleted = 0 AND status = ?',
        [status, rejectReason, post.id, post.status]
      );
      if (updated.affectedRows > 0) changedRows.push(post);
    }
    if (changedRows.length) setImmediate(async function() {
      for (const post of changedRows) {
        try {
          const reasonText = rejectReason || '暂未提供具体理由，请联系管理员。';
          await createNotification(post.user_id, status === 'approved' ? 'post_approved' : 'post_rejected', status === 'approved' ? '帖子审核通过' : '帖子审核未通过', status === 'approved'
            ? '你的帖子《' + (post.title || '无标题') + '》已通过审核。'
            : '你的帖子《' + (post.title || '无标题') + '》未通过审核。理由：' + reasonText, post.id, 'post');
        } catch (err) {
          console.error('[通知] 批量帖子审核通知失败:', getErrorDetail(err));
        }
      }
    });
    if (status === 'approved' && changedRows.length) setImmediate(function() {
      changedRows.forEach(post => pushPost(post.id));
    });
    res.json({ code: 200, message: `已批量${status === 'approved' ? '通过' : '拒绝'} ${ids.length} 条`, data: { changed: changedRows.length } });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.get('/posts/:id', requirePermission('posts:review'), async (req, res) => {
  try {
    const [posts] = await pool.execute(`
      SELECT p.*, u.username, u.nickname
      FROM posts p
      LEFT JOIN users u ON p.user_id = u.id
      WHERE p.id = ? AND p.is_deleted = 0
    `, [req.params.id]);

    if (posts.length === 0) {
      return res.json({ code: 404, message: '帖子不存在' });
    }

    const post = posts[0];
    post.images = post.images ? JSON.parse(post.images) : [];

    res.json({ code: 200, data: post });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.post('/init-trash-column', requirePermission('admin:manage'), async (req, res) => {
  try {
    const [columns] = await pool.query('SHOW COLUMNS FROM posts WHERE Field IN (?, ?)', ['is_deleted', 'deleted_at']);
    const names = columns.map(column => column.Field);
    res.json({
      code: names.includes('is_deleted') && names.includes('deleted_at') ? 200 : 503,
      message: names.includes('is_deleted') && names.includes('deleted_at')
        ? '回收站字段已就绪'
        : '回收站字段尚未完成初始化，请重启服务执行数据库迁移'
    });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.get('/trash/posts', requirePermission('posts:delete'), async (req, res) => {
  try {
    const { page, limit, offset } = getPagination(req.query, { defaultLimit: 20, maxLimit: 100 });

    const [posts] = await pool.execute(`
      SELECT p.*, u.username, u.nickname
      FROM posts p
      LEFT JOIN users u ON p.user_id = u.id
      WHERE p.is_deleted = 1
      ORDER BY p.deleted_at DESC
      LIMIT ? OFFSET ?
    `, [parseInt(limit), offset]);

    const [countResult] = await pool.execute('SELECT COUNT(*) as total FROM posts WHERE is_deleted = 1');

    res.json({
      code: 200,
      data: {
        posts: posts.map(p => ({ ...p, images: p.images ? JSON.parse(p.images) : [] })),
        total: countResult[0].total,
        totalPages: Math.ceil(countResult[0].total / limit)
      }
    });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.get('/trash/posts/:id', requirePermission('posts:delete'), async (req, res) => {
  try {
    const [posts] = await pool.execute(`
      SELECT p.*, u.username, u.nickname
      FROM posts p
      LEFT JOIN users u ON p.user_id = u.id
      WHERE p.id = ? AND p.is_deleted = 1
    `, [req.params.id]);

    if (posts.length === 0) {
      return res.json({ code: 404, message: '帖子不存在或已彻底删除' });
    }

    res.json({ code: 200, data: { ...posts[0], images: posts[0].images ? JSON.parse(posts[0].images) : [] } });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.put('/trash/posts/:id/restore', requirePermission('posts:delete'), async (req, res) => {
  try {
    const [result] = await pool.execute('UPDATE posts SET is_deleted = 0, deleted_at = NULL WHERE id = ? AND is_deleted = 1', [req.params.id]);
    res.json({
      code: result.affectedRows > 0 ? 200 : 404,
      message: result.affectedRows > 0 ? '恢复成功' : '帖子不在回收站或已被删除'
    });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.delete('/trash/posts/:id', requirePermission('posts:delete'), async (req, res) => {
  try {
    const [result] = await pool.execute('DELETE FROM posts WHERE id = ? AND is_deleted = 1', [req.params.id]);
    res.json({
      code: result.affectedRows > 0 ? 200 : 404,
      message: result.affectedRows > 0 ? '彻底删除成功' : '帖子不在回收站或已被删除'
    });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.delete('/trash/posts', requirePermission('admin:manage'), async (req, res) => {
  try {
    await pool.execute('DELETE FROM posts WHERE is_deleted = 1');
    res.json({ code: 200, message: '清空成功' });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.delete('/posts/:id', requirePermission('posts:delete'), async (req, res) => {
  try {
    const postId = parseInt(req.params.id);
    if (isNaN(postId)) {
      return res.json({ code: 400, message: '无效的帖子ID' });
    }

    const [posts] = await pool.execute('SELECT id, is_deleted FROM posts WHERE id = ?', [postId]);
    if (posts.length === 0) {
      return res.json({ code: 404, message: '帖子不存在' });
    }
    if (posts[0].is_deleted) {
      return res.json({ code: 404, message: '帖子已在回收站，请从回收站处理' });
    }

    try {
      const [result] = await pool.execute('UPDATE posts SET is_deleted = 1, deleted_at = NOW() WHERE id = ? AND is_deleted = 0', [postId]);
      if (!result.affectedRows) {
        return res.json({ code: 404, message: '帖子已被其他操作移入回收站' });
      }
    } catch (err) {
      if (err.code === 'ER_BAD_FIELD_ERROR') {
        await pool.execute('DELETE FROM posts WHERE id = ?', [postId]);
      } else {
        throw err;
      }
    }

    res.json({ code: 200, message: '已移入回收站' });
  } catch (err) {
    console.error('删除帖子错误:', getErrorDetail(err));
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.put('/posts/:id/pin', requirePermission('posts:review'), async (req, res) => {
  try {
    const [post] = await pool.execute('SELECT id, is_pinned FROM posts WHERE id = ? AND is_deleted = 0', [req.params.id]);
    if (post.length === 0) return res.json({ code: 404, message: '帖子不存在' });
    const newPinned = post[0].is_pinned ? 0 : 1;
    await pool.execute('UPDATE posts SET is_pinned = ? WHERE id = ? AND is_deleted = 0', [newPinned, req.params.id]);
    res.json({ code: 200, message: newPinned ? '已置顶' : '已取消置顶', data: { is_pinned: newPinned } });
  } catch (err) {
    console.error('置顶操作错误:', getErrorDetail(err));
    res.json({ code: 500, message: '服务器错误' });
  }
});



module.exports = router;
