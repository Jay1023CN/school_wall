const express = require('express');
const { pool, ensureFeedbackTable } = require('../config/database');
const { getPagination } = require('../services/pagination');
const { auth } = require('../middleware/auth');
const { buildAdminFeedbackEmail } = require('../services/email');
const { enqueueFeedbackNotifications } = require('../services/notification-outbox');
const { runWriteTransaction } = require('../services/write-transaction');
const { CONTRIBUTION_TYPES, feedbackContribution } = require('../services/feedback-contribution');
const router = express.Router();

const VALID_TYPES = new Set(['suggest', 'bug', 'complaint', 'other']);
function sendError(res, code, message) {
  return res.json({ code, message });
}

function readRequiredString(value, maxLength, label) {
  if (typeof value !== 'string') {
    return { error: `请输入${label}` };
  }

  const valueText = value.trim();
  if (!valueText) {
    return { error: `请输入${label}` };
  }
  if (valueText.length > maxLength) {
    return { error: `${label}不能超过${maxLength}字` };
  }
  return { value: valueText };
}

function readOptionalString(value, maxLength, label) {
  if (value === undefined || value === null || value === '') {
    return { value: null };
  }
  if (typeof value !== 'string') {
    return { error: `${label}格式不正确` };
  }

  const valueText = value.trim();
  if (!valueText) {
    return { value: null };
  }
  if (valueText.length > maxLength) {
    return { error: `${label}不能超过${maxLength}字` };
  }
  return { value: valueText };
}

router.get('/types', (req, res) => {
  res.json({
    code: 200,
    data: [
      { value: 'suggest', label: '💡 功能建议', desc: '对网站功能有好的想法' },
      { value: 'bug', label: '🐛 Bug反馈', desc: '发现网站有问题' },
      { value: 'complaint', label: '📢 投诉', desc: '对网站或用户有意见' },
      { value: 'other', label: '📝 其他', desc: '其他问题或反馈' }
    ]
  });
});

router.post('/', auth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const type = typeof body.type === 'string' ? body.type.trim() : body.type;
  const titleResult = readRequiredString(body.title, 200, '标题');
  const contentResult = readRequiredString(body.content, 2000, '内容');
  const contactResult = readOptionalString(body.contact, 200, '联系方式');

  if (!VALID_TYPES.has(type)) {
    return sendError(res, 400, '无效的反馈类型');
  }
  if (titleResult.error) {
    return sendError(res, 400, titleResult.error);
  }
  if (contentResult.error) {
    return sendError(res, 400, contentResult.error);
  }
  if (contactResult.error) {
    return sendError(res, 400, contactResult.error);
  }

  try {
    const result = await runWriteTransaction(pool, req, 'feedback:create', async connection => {
      const [saved] = await connection.execute(
        'INSERT INTO feedbacks (user_id, type, title, content, contact, status) VALUES (?, ?, ?, ?, ?, ?)',
        [req.user.id, type, titleResult.value, contentResult.value, contactResult.value, 'pending']
      );
      await enqueueFeedbackNotifications(connection, {
        id: saved.insertId,
        type,
        title: titleResult.value,
        content: contentResult.value,
        requesterName: req.user.nickname || req.user.username || '用户'
      }, buildAdminFeedbackEmail);
      return { status: 200, body: { code: 200, message: '反馈提交成功，我们会尽快处理！' } };
    });
    res.status(result.status).json(result.body);
  } catch (err) {
    console.error('提交反馈失败:', err);
    sendError(res, 500, '服务器错误');
  }
});

router.get('/contributors', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const [[submitted], [manual]] = await Promise.all([
      pool.execute(`
        SELECT u.id AS author_id, u.nickname AS name, f.contribution_title AS title, COALESCE(UNIX_TIMESTAMP(f.updated_at), UNIX_TIMESTAMP(f.created_at), 0) AS credited_at
        FROM feedbacks f
        JOIN users u ON f.user_id = u.id
        WHERE f.status = 'accepted' AND f.type IN (?, ?) AND f.contribution_title <> ''
        ORDER BY f.updated_at DESC, f.id DESC
      `, CONTRIBUTION_TYPES),
      pool.execute(`
        SELECT author_name AS name, title, UNIX_TIMESTAMP(created_at) AS credited_at
        FROM manual_contributions ORDER BY id DESC
      `)
    ]);
    const rows = [...submitted, ...manual].sort((a, b) => b.credited_at - a.credited_at);
    const authors = new Map();
    for (const row of rows) {
      const authorKey = row.author_id ?? 'manual:' + row.name;
      if (!authors.has(authorKey)) {
        authors.set(authorKey, { name: row.name, accepted_count: 0, titles: [] });
      }
      const author = authors.get(authorKey);
      author.accepted_count += 1;
      author.titles.push(row.title);
    }

    res.json({
      code: 200,
      data: {
        contributors: Array.from(authors.values()),
        items: rows.slice(0, 12).map(row => ({ title: row.title, author_name: row.name })),
        total_accepted: rows.length
      }
    });
  } catch (err) {
    console.error('获取贡献墙失败:', err);
    sendError(res, 500, '服务器错误');
  }
});

router.get('/my', auth, async (req, res) => {
  const { limit, offset } = getPagination(req.query, {
    defaultLimit: 50,
    maxLimit: 100,
    maxPage: 10000
  });

  try {
    await ensureFeedbackTable(pool);
    const [feedbacks] = await pool.execute(
      'SELECT * FROM feedbacks WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?',
      [req.user.id, limit, offset]
    );

    res.json({ code: 200, data: feedbacks.map(feedback => ({
      ...feedback,
      contribution: feedbackContribution(feedback)
    })) });
  } catch (err) {
    console.error('获取我的反馈失败:', err);
    sendError(res, 500, '服务器错误');
  }
});

module.exports = router;
