const express = require('express');
const { pool, ensureFeedbackTable } = require('../../config/database');
const { requirePermission } = require('../../middleware/auth');
const { getPagination } = require('../../services/pagination');
const { applyPointDelta } = require('../../services/gamification');
const { rollbackOrDiscard, releaseConnection } = require('../../services/database-transaction');
const { getErrorDetail } = require('../../services/async-utils');
const { notifyFeedbackReply } = require('../../services/email');
const { feedbackContribution } = require('../../services/feedback-contribution');

const router = express.Router();
router.get('/manual-contributions', requirePermission('feedbacks:manage'), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const [rows] = await pool.execute('SELECT id, author_name, title FROM manual_contributions ORDER BY id DESC');
    res.json({ code: 200, data: rows });
  } catch (err) {
    console.error('读取手动贡献失败:', getErrorDetail(err));
    res.status(500).json({ code: 500, message: '读取手动贡献失败' });
  }
});

router.post('/manual-contributions', requirePermission('feedbacks:manage'), async (req, res) => {
  const { authorName, title } = req.body || {};
  const name = typeof authorName === 'string' ? authorName.trim() : '';
  const change = typeof title === 'string' ? title.trim() : '';
  if (!name || name.length > 80 || !change || change.length > 80) {
    return res.status(400).json({ code: 400, message: '昵称和改动都需填写，各不超过 80 字' });
  }

  try {
    await pool.execute('INSERT INTO manual_contributions (author_name, title) VALUES (?, ?)', [name, change]);
    res.json({ code: 200, message: '已上墙' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ code: 409, message: '这位同学的这条改动已经上墙' });
    }
    console.error('手动上墙失败:', getErrorDetail(err));
    res.status(500).json({ code: 500, message: '手动上墙失败' });
  }
});

router.delete('/manual-contributions/:id', requirePermission('feedbacks:manage'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({ code: 400, message: '贡献编号无效' });
  }

  try {
    const [result] = await pool.execute('DELETE FROM manual_contributions WHERE id = ?', [id]);
    if (!result.affectedRows) return res.status(404).json({ code: 404, message: '这条贡献已不存在' });
    res.json({ code: 200, message: '已撤下' });
  } catch (err) {
    console.error('撤下手动贡献失败:', getErrorDetail(err));
    res.status(500).json({ code: 500, message: '撤下手动贡献失败' });
  }
});

router.get('/init-feedback-table', requirePermission('feedbacks:manage'), async (req, res) => {
  try {
    await ensureFeedbackTable(pool);
    res.json({ code: 200, message: '反馈表创建成功' });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.get('/feedbacks', requirePermission('feedbacks:manage'), async (req, res) => {
  try {
    const { page, limit, offset } = getPagination(req.query, { defaultLimit: 20, maxLimit: 100 });
    const { status } = req.query;

    let whereClause = '1=1';
    const params = [];
    if (status) {
      whereClause += ' AND f.status = ?';
      params.push(status);
    }

    const [feedbacks] = await pool.execute(`
      SELECT f.*, u.username, u.nickname
      FROM feedbacks f
      LEFT JOIN users u ON f.user_id = u.id
      WHERE ${whereClause}
      ORDER BY f.created_at DESC
      LIMIT ? OFFSET ?
    `, [...params, parseInt(limit), parseInt(offset)]);

    const [countResult] = await pool.execute(`SELECT COUNT(*) as total FROM feedbacks f WHERE ${whereClause}`, params);

    res.json({
      code: 200,
      data: {
        feedbacks: feedbacks.map(feedback => ({
          ...feedback,
          contribution: feedbackContribution(feedback)
        })),
        total: countResult[0].total,
        totalPages: Math.ceil(countResult[0].total / limit)
      }
    });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.get('/feedbacks/:id', requirePermission('feedbacks:manage'), async (req, res) => {
  try {
    const [feedbacks] = await pool.execute(`
      SELECT f.*, u.username, u.nickname
      FROM feedbacks f
      LEFT JOIN users u ON f.user_id = u.id
      WHERE f.id = ?
    `, [req.params.id]);

    if (feedbacks.length === 0) {
      return res.json({ code: 404, message: '反馈不存在' });
    }

    const feedback = feedbacks[0];
    res.json({ code: 200, data: { ...feedback, contribution: feedbackContribution(feedback) } });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});

router.put('/feedbacks/:id/reply', requirePermission('feedbacks:manage'), async (req, res) => {
  const body = req.body || {};
  const reply = typeof body.reply === 'string' ? body.reply.trim() : '';
  const status = typeof body.status === 'string' ? body.status : 'resolved';
  const allowedStatuses = new Set(['pending', 'processing', 'resolved', 'closed', 'accepted']);
  if (!allowedStatuses.has(status)) {
    return res.json({ code: 400, message: '反馈状态无效' });
  }
  const { publishContribution, contributionTitle: publicTitle } = body;
  if (publishContribution !== undefined && typeof publishContribution !== 'boolean') {
    return res.json({ code: 400, message: '贡献墙发布选项无效' });
  }
  if (publishContribution && status !== 'accepted') {
    return res.json({ code: 400, message: '只有已采纳的反馈可以放到贡献墙' });
  }
  if (publishContribution && (typeof publicTitle !== 'string' || !publicTitle.trim() || publicTitle.trim().length > 80)) {
    return res.json({ code: 400, message: '公开改进标题须为 80 字以内的文字' });
  }

  let connection;
  try {
    await ensureFeedbackTable(pool);
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      'SELECT id, user_id, type, reward_points_awarded, contribution_title FROM feedbacks WHERE id = ? FOR UPDATE',
      [req.params.id]
    );
    if (rows.length === 0) {
      if (!await rollbackOrDiscard(connection, new Error('feedback does not exist'))) {
        throw new Error('事务回滚失败');
      }
      return res.json({ code: 404, message: '反馈不存在' });
    }

    const feedback = rows[0];
    const eligible = feedbackContribution(feedback).eligible;
    if (publishContribution && !eligible) {
      if (!await rollbackOrDiscard(connection, new Error('feedback is ineligible for the contribution wall'))) {
        throw new Error('事务回滚失败');
      }
      return res.json({ code: 400, message: '此类反馈不能加入贡献墙' });
    }
    let contributionTitle = null;
    if (eligible && status === 'accepted') {
      if (publishContribution === undefined) contributionTitle = feedback.contribution_title;
      else if (publishContribution) contributionTitle = publicTitle.trim();
    }

    let rewardGranted = false;
    if (status === 'accepted' && !Number(rows[0].reward_points_awarded) && rows[0].user_id) {
      await applyPointDelta(connection, {
        userId: rows[0].user_id,
        delta: 20,
        reason: 'feedback_reward',
        relatedId: rows[0].id
      });
      await connection.execute('UPDATE feedbacks SET reward_points_awarded = 1 WHERE id = ?', [rows[0].id]);
      rewardGranted = true;
    }
    await connection.execute(
      'UPDATE feedbacks SET reply = ?, status = ?, contribution_title = ? WHERE id = ?',
      [reply, status, contributionTitle, feedback.id]
    );
    await connection.commit();

    setImmediate(async () => {
      try {
        const [feedbacks] = await pool.execute(`
          SELECT f.*, u.email, u.nickname, u.username
          FROM feedbacks f
          LEFT JOIN users u ON f.user_id = u.id
          WHERE f.id = ?
        `, [req.params.id]);

        if (feedbacks.length > 0 && feedbacks[0].email) {
          const feedback = feedbacks[0];
          const userNickname = feedback.nickname || feedback.username || '用户';
                    await notifyFeedbackReply(
            feedback.email,
            userNickname,
            feedback.title,
            reply || (rewardGranted ? '感谢你的有效反馈，已奖励 20 积分。' : '管理员已处理您的反馈'),
            feedback.user_id
          );
        }
      } catch (err) {
        console.error('[Email] 发送反馈回复通知失败:', getErrorDetail(err));
      }
    });

    const contribution = feedbackContribution({ ...feedback, status, contribution_title: contributionTitle });
    const message = contribution.onWall ? '已保存并更新贡献墙' : '处理结果已保存';
    res.json({ code: 200, message: rewardGranted ? message + '，已奖励用户 20 积分' : message, data: { rewardGranted, contribution } });
  } catch (err) {
    if (connection) {
      await rollbackOrDiscard(connection, err);
    }
    res.json({ code: 500, message: '服务器错误' });
  } finally {
    if (connection) releaseConnection(connection);
  }
});

router.delete('/feedbacks/:id', requirePermission('feedbacks:manage'), async (req, res) => {
  try {
    await pool.execute('DELETE FROM feedbacks WHERE id = ?', [req.params.id]);
    res.json({ code: 200, message: '删除成功' });
  } catch (err) {
    res.json({ code: 500, message: '服务器错误' });
  }
});



module.exports = router;
