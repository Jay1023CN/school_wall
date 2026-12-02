
const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');
const mpDraftService = require('../services/mp-draft');
const { createMpSyncJobs, ensureMpSyncSchema } = require('../services/mp-sync-jobs');
const mpPostSyncs = require('../services/mp-post-syncs');
const { generateCoverPrompt } = require('../services/cover-prompt');
const { escapeHtml } = require('../services/html-utils');
const { auth, isStaff, superAdminOnly, requirePermission } = require('../middleware/auth');
const { getPagination } = require('../services/pagination');
const { getChinaDate, getChinaDayOfWeek } = require('../services/date');
const examCountdown = require('../frontend/js/exam-countdown');
const edition = require('../frontend/admin/js/mp-draft-theme-visuals');
const previewThemes = require('../frontend/admin/js/mp-draft-preview-themes');
const serverTheme = previewThemes[0];

function isValidEditionPeriodKey(column, periodKey) {
  const match = String(periodKey || '').match(/^(daily|song|weekly):(\d{4})-(\d{2})-(\d{2})$/);
  if (!match || match[1] !== column) return false;
  const year = Number(match[2]);
  const month = Number(match[3]);
  const day = Number(match[4]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return false;
  return column !== 'weekly' || getChinaDayOfWeek(periodKey.slice(7)) === 1;
}

async function resolveEditionSelectionForRequest(column, periodValue, requestedThemeId, dbPool = pool) {
  if (requestedThemeId && !previewThemes.isThemeId(requestedThemeId)) throw new Error('无效的公众号版式');
  const periodKey = previewThemes.getPeriodKey(column, periodValue);
  let autoId = previewThemes.selectForPeriod(column, periodKey).id;
  const [rows] = await dbPool.execute(
    `SELECT
       JSON_UNQUOTE(JSON_EXTRACT(payload, '$.edition.themeId')) AS theme_id,
       JSON_UNQUOTE(JSON_EXTRACT(payload, '$.edition.periodKey')) AS period_key
     FROM mp_sync_jobs
     WHERE status IN ('done', 'draft_created', 'mark_failed')
       AND JSON_UNQUOTE(JSON_EXTRACT(payload, '$.edition.column')) = ?
     ORDER BY (JSON_UNQUOTE(JSON_EXTRACT(payload, '$.edition.periodKey')) = ?) DESC,
       updated_at DESC, id DESC
     LIMIT 1`,
    [column, periodKey]
  );
  const history = rows[0];
  if (history && previewThemes.isThemeId(history.theme_id) && isValidEditionPeriodKey(column, history.period_key)) {
    if (history.period_key === periodKey) {
      autoId = history.theme_id;
    } else {
      const historyTheme = previewThemes.find(theme => theme.id === history.theme_id);
      const family = edition.get(historyTheme).family;
      const ids = previewThemes.autoThemeIds;
      const index = ids.findIndex(id => edition.get(previewThemes.find(theme => theme.id === id)).family === family);
      autoId = ids[(index + 1) % ids.length];
    }
  }
  const id = requestedThemeId || autoId;
  return { theme: previewThemes.find(theme => theme.id === id), id, periodKey, autoId, mode: requestedThemeId ? 'manual' : 'auto' };
}

function normalizeWeeklyPeriod(period) {
  return period === 'month'
    ? { key: 'month', days: 30, label: '本月' }
    : { key: 'week', days: 7, label: '本周' };
}

async function getActiveUsers(period, userIds, limit) {
  const normalized = normalizeWeeklyPeriod(period);
  const params = [];
  let userFilter = '';
  if (Array.isArray(userIds) && userIds.length > 0) {
    userFilter = ` AND u.id IN (${userIds.map(() => '?').join(',')})`;
    params.push(...userIds);
  }
  let limitSql = '';
  if (Number.isInteger(limit) && limit > 0) {
    limitSql = ' LIMIT ?';
    params.push(limit);
  }

  const [users] = await pool.execute(`
    SELECT u.id, u.nickname, u.username, u.avatar,
      COALESCE(pa.post_count, 0) AS post_count,
      COALESCE(ca.comment_count, 0) AS comment_count,
      (COALESCE(pa.likes_received, 0) + COALESCE(pa.post_comment_count, 0) + COALESCE(ca.comment_count, 0)) AS contribution_score
    FROM users u
    LEFT JOIN (
      SELECT user_id, COUNT(*) AS post_count,
        COALESCE(SUM(likes_count), 0) AS likes_received,
        COALESCE(SUM(comments_count), 0) AS post_comment_count
      FROM posts
      WHERE status = 'approved' AND is_deleted = 0
        AND created_at >= DATE_SUB(NOW(), INTERVAL ${normalized.days} DAY)
      GROUP BY user_id
    ) pa ON pa.user_id = u.id
    LEFT JOIN (
      SELECT user_id, COUNT(*) AS comment_count
      FROM comments
      WHERE created_at >= DATE_SUB(NOW(), INTERVAL ${normalized.days} DAY)
      GROUP BY user_id
    ) ca ON ca.user_id = u.id
    WHERE u.role = 'user'
      AND (COALESCE(pa.post_count, 0) > 0 OR COALESCE(ca.comment_count, 0) > 0)
      ${userFilter}
    ORDER BY contribution_score DESC, post_count DESC, comment_count DESC
    ${limitSql}
  `, params);
  return { users, period: normalized };
}

function renderWechatVideoCard(post) {
  if (!post || !post.video_url) return '';
  const postUrl = `https://campus.example.com/post/${encodeURIComponent(post.id)}`;
  return '<table width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0;"><tr><td style="background:#faf6f0;padding:16px;text-align:center;border:1px solid #eadfd6;border-radius:12px;">' +
    '<div style="font-size:22px;margin-bottom:6px;">🎬</div>' +
    '<div style="font-size:15px;font-weight:bold;color:#3a2d28;margin-bottom:6px;">本帖包含视频</div>' +
    '<div style="font-size:12px;color:#8a7b74;line-height:1.7;margin-bottom:10px;">公众号草稿不直接嵌入站外视频，点击下方按钮可在校墙播放</div>' +
    '<a href="' + postUrl + '" style="display:inline-block;background:#d9587a;color:#fff;text-decoration:none;padding:9px 18px;border-radius:999px;font-size:13px;">▶ 打开原帖播放视频</a>' +
    '</td></tr></table>';
}

const DAILY_SONG_REUSE_DAYS = 3;
const DAILY_SONG_REUSE_MS = DAILY_SONG_REUSE_DAYS * 24 * 60 * 60 * 1000;

function normalizeDailySongIds(value) {
  if (value == null) return { ok: true, ids: [] };
  if (!Array.isArray(value) || value.length > 50) return { ok: false, ids: [] };

  const ids = [];
  const seen = new Set();
  for (const valueId of value) {
    if (!Number.isSafeInteger(valueId) || valueId <= 0 || seen.has(valueId)) {
      return { ok: false, ids: [] };
    }
    seen.add(valueId);
    ids.push(valueId);
  }
  return { ok: true, ids };
}

function isDailySongCandidate(song, now) {
  if (!song) return false;
  if (song.candidate_hidden_at) return false;
  if (song.status === 'pending') return true;
  if (song.status !== 'published') return false;
  const publishedAt = new Date(song.published_at || song.created_at || 0).getTime();
  return Number.isFinite(publishedAt) && publishedAt >= now.getTime() - DAILY_SONG_REUSE_MS;
}

function dailySongCandidateSql(alias) {
  const prefix = alias ? alias + '.' : '';
  return `${prefix}candidate_hidden_at IS NULL AND (${prefix}status = 'pending' OR (${prefix}status = 'published' AND COALESCE(${prefix}published_at, ${prefix}created_at) >= DATE_SUB(NOW(), INTERVAL ${DAILY_SONG_REUSE_DAYS} DAY)))`;
}

async function getSyncableDailySongs(dbPool, ids, article) {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => '?').join(',');
  const [songs] = await dbPool.execute(
    `SELECT id, song_name, status, published_at FROM daily_song_recs WHERE id IN (${placeholders}) AND ${dailySongCandidateSql()}`,
    ids
  );
  if (songs.length !== ids.length) {
    const error = new Error('存在不存在、已超过三天复用期或不可同步的每日推歌');
    error.code = 'DAILY_SONG_NOT_SYNCABLE';
    throw error;
  }

  const articleText = [article.title, article.digest, article.content].filter(Boolean).join('\n');
  const absentSong = songs.find(song => {
    const songName = String(song.song_name || '');
    return !songName || (articleText.indexOf(songName) < 0 && articleText.indexOf(escapeHtml(songName)) < 0);
  });
  if (absentSong) {
    const error = new Error('每日推歌“' + absentSong.song_name + '”不在本次同步文章中');
    error.code = 'DAILY_SONG_NOT_IN_ARTICLE';
    throw error;
  }
  return songs;
}

function createDailySongMarkConflict(requested, affected) {
  const error = new Error('每日推歌状态已变化，仅成功标记 ' + affected + '/' + requested + ' 首；请刷新候选列表，勿重复同步已创建草稿');
  error.code = 'DAILY_SONG_MARK_CONFLICT';
  error.requested = requested;
  error.affected = affected;
  error.markResult = { requested, affected, changed: affected, affectedRows: affected };
  return error;
}

async function markDailySongsPublished(dbPool, ids) {
  if (!ids.length) return { requested: 0, affected: 0, changed: 0, affectedRows: 0 };
  const placeholders = ids.map(() => '?').join(',');
  const updateSql = `UPDATE daily_song_recs
     SET status = 'published',
         published_at = COALESCE(published_at, NOW())
     WHERE id IN (${placeholders})
       AND candidate_hidden_at IS NULL
       AND status IN ('pending', 'published')`;

  if (typeof dbPool.getConnection === 'function') {
    const connection = await dbPool.getConnection();
    let transactionStarted = false;
    try {
      await connection.beginTransaction();
      transactionStarted = true;
      const [rows] = await connection.execute(
        `SELECT id FROM daily_song_recs
         WHERE id IN (${placeholders})
           AND candidate_hidden_at IS NULL
           AND (status = 'pending' OR (status = 'published' AND COALESCE(published_at, created_at) >= DATE_SUB(NOW(), INTERVAL ${DAILY_SONG_REUSE_DAYS} DAY)))
         FOR UPDATE`,
        ids
      );
      const affected = Array.isArray(rows) ? rows.length : 0;
      if (affected !== ids.length) throw createDailySongMarkConflict(ids.length, affected);
      const [result] = await connection.execute(updateSql, ids);
      await connection.commit();
      transactionStarted = false;
      const changed = Number(result && result.affectedRows) || 0;
      return { requested: ids.length, affected, changed, affectedRows: changed };
    } catch (err) {
      if (transactionStarted) {
        try { await connection.rollback(); } catch (rollbackError) {}
      }
      throw err;
    } finally {
      connection.release();
    }
  }

  const [result] = await dbPool.execute(updateSql, ids);
  const affected = Number(result && result.affectedRows) || 0;
  if (affected !== ids.length) throw createDailySongMarkConflict(ids.length, affected);
  return { requested: ids.length, affected, changed: affected, affectedRows: affected };
}

async function finalizeDailySongSync(createDraft, markPublished, articles, dailySongIds) {
  const mediaId = await createDraft(articles);
  try {
    if (dailySongIds.length) {
      const markResult = await markPublished(dailySongIds);
      if (!markResult || markResult.affected !== dailySongIds.length) {
        throw createDailySongMarkConflict(
          dailySongIds.length,
          markResult && Number.isSafeInteger(markResult.affected) ? markResult.affected : 0
        );
      }
    }
  } catch (err) {
    err.draftCreated = true;
    err.mediaId = mediaId;
    err.dailySongIds = dailySongIds.slice();
    if (!err.code) err.code = 'DAILY_SONG_MARK_FAILED';
    throw err;
  }
  return mediaId;
}

function formatDraftCreatedMarkFailure(err) {
  const mark = err && err.markResult;
  if (mark && Number.isSafeInteger(mark.requested) && Number.isSafeInteger(mark.affected)) {
    return '草稿已创建，但每日推歌状态只更新了 ' + mark.affected + '/' + mark.requested + ' 首；请刷新候选列表核对，勿重复同步此草稿';
  }
  return '草稿已创建，但每日推歌状态更新未确认；请先刷新候选列表和公众号草稿箱，勿重复同步此草稿';
}

function mpEscape(value) {
  return escapeHtml(value == null ? '' : String(value));
}

function addBusinessDays(dateValue, offsetDays) {
  const match = String(dateValue || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + offsetDays));
  return date.toISOString().slice(0, 10);
}

function formatMonthDay(dateValue) {
  const match = String(dateValue || '').match(/^\d{4}-(\d{2})-(\d{2})$/);
  return match ? (Number(match[1]) + '月' + Number(match[2]) + '日') : '';
}

function getWeeklySongScheduleRange() {
  const weekStart = addBusinessDays(getChinaDate(), 1 - getChinaDayOfWeek(getChinaDate()));
  const weekEnd = addBusinessDays(weekStart, 7);
  return { weekStart, weekEnd, scheduleStart: weekStart, weekOffset: 0, periodLabel: '本周',
    label: formatMonthDay(weekStart) + '—' + formatMonthDay(addBusinessDays(weekEnd, -1)) };
}

async function queryHotPosts({ hours, limit, excludeSynced = false }) {
  const hasTimeCondition = hours > 0;
  const timeCondition = hasTimeCondition
    ? 'AND p.created_at >= DATE_SUB(NOW(), INTERVAL ? HOUR)'
    : '';
  const syncedPostCondition = excludeSynced
    ? 'AND NOT EXISTS (SELECT 1 FROM mp_post_syncs s WHERE s.post_id = p.id)'
    : '';
  const params = hasTimeCondition ? [hours, limit] : [limit];
  const [posts] = await pool.execute(`
    SELECT
      p.id, p.title, p.content, p.created_at, p.likes_count,
      p.views as view_count,
      CASE WHEN p.is_anonymous = 1 THEN '匿名用户' ELSE COALESCE(u.nickname, u.username, '同学') END AS author,
      p.is_anonymous,
      COUNT(DISTINCT c.id) as comment_count,
      p.images, p.video_url, p.video_poster
    FROM posts p
    LEFT JOIN users u ON p.user_id = u.id
    LEFT JOIN comments c ON c.post_id = p.id
    WHERE p.status = 'approved' AND p.is_deleted = 0
      ${timeCondition}
      ${syncedPostCondition}
    GROUP BY p.id
    ORDER BY (p.likes_count * 2 + COUNT(DISTINCT c.id) * 3 + COALESCE(p.views, 0) * 0.1) DESC
    LIMIT ?
  `, params);
  return posts;
}

router.use(auth, isStaff, superAdminOnly);

router.post('/cover-prompt', requirePermission('songs:review'), async (req, res) => {
  try {
    const data = await generateCoverPrompt(req.body);
    res.json({ code: 200, data: data });
  } catch (err) {
    const status = Number(err.status) || 502;
    if (status >= 500) console.error('[AI] 生成封面提示词失败:', err.message);
    res.status(status).json({ code: status, message: err.message || '封面提示词生成失败，请稍后重试' });
  }
});

router.get('/hot-posts', async (req, res) => {
  try {
    let hours = parseInt(req.query.hours);
    if (isNaN(hours)) hours = 24;
    if (hours < 0) hours = 24;
    if (hours > 24 * 30) hours = 24 * 30;
    const limit = getPagination(req.query, { defaultLimit: 10, maxLimit: 50 }).limit;
    const posts = await queryHotPosts({
      hours,
      limit,
      excludeSynced: req.query.excludeSynced === '1'
    });

    res.json({
      code: 200,
      data: posts,
      message: hours > 0 ? `获取最近${hours}小时的${posts.length}条热门帖子` : `获取全站${posts.length}条精华帖`
    });
  } catch (err) {
    console.error('[MP素材] 获取热点帖子失败:', err.message);
    res.json({ code: 500, message: '获取失败，请稍后重试' });
  }
});

router.get('/weekly-star', async (req, res) => {
  try {
    const result = await getActiveUsers(req.query.period, null, 5);
    
    res.json({
      code: 200,
      data: result.users,
      period: result.period.key,
      message: result.period.label + '活跃用户TOP5'
    });
  } catch (err) {
    console.error('[MP素材] 获取每周之星失败:', err.message);
    res.json({ code: 500, message: '获取失败，请稍后重试' });
  }
});

router.get('/today-history-posts', async (req, res) => {
  try {
    const limit = getPagination(req.query, { defaultLimit: 5, maxLimit: 50 }).limit;
    
    const [posts] = await pool.execute(`
      SELECT 
        p.id, p.title, p.content, p.created_at, p.likes_count,
        p.views as view_count,
        CASE WHEN p.is_anonymous = 1 THEN '匿名用户' ELSE COALESCE(u.nickname, u.username, '同学') END AS author,
        p.is_anonymous,
        YEAR(p.created_at) as post_year,
        COUNT(DISTINCT c.id) as comment_count,
        p.images, p.video_url, p.video_poster
      FROM posts p
      LEFT JOIN users u ON p.user_id = u.id
      LEFT JOIN comments c ON c.post_id = p.id
      WHERE p.status = 'approved' AND p.is_deleted = 0
        AND MONTH(p.created_at) = MONTH(CURDATE())
        AND DAY(p.created_at) = DAY(CURDATE())
        AND YEAR(p.created_at) < YEAR(CURDATE())
      GROUP BY p.id
      ORDER BY p.likes_count DESC, p.created_at DESC
      LIMIT ?
    `, [limit]);
    
    res.json({
      code: 200,
      data: posts,
      message: `找到 ${posts.length} 条历史同日帖子`
    });
  } catch (err) {
    console.error('[MP素材] 获取历史同日帖子失败:', err.message);
    res.json({ code: 500, message: '获取失败，请稍后重试' });
  }
});

router.get('/extra-info', async (req, res) => {
  try {
    const [weather, hitokoto, dateInfo] = await Promise.all([
      mpDraftService.getWeather(),
      mpDraftService.getHitokoto(),
      Promise.resolve(mpDraftService.getDateInfo())
    ]);

    const selection = await resolveEditionSelectionForRequest('song', dateInfo.date, req.query.theme_id);
    res.json({
      code: 200,
      data: { weather, hitokoto, dateInfo, theme: { id: selection.id, mode: selection.mode, periodKey: selection.periodKey, autoId: selection.autoId } },
      message: '获取成功'
    });
  } catch (err) {
    console.error('[MP素材] 获取辅助信息失败:', err.message);
    res.json({ code: 500, message: '获取失败，请稍后重试' });
  }
});

async function uploadImagesToWeixin(htmlContent, beforeExternal) {
  var imgRegex = /<img[^>]+src=["']([^"']+)["']/g;
  var match;
  var tasks = [];
  var seen = new Set();
  while ((match = imgRegex.exec(htmlContent)) !== null) {
    var originalSrc = match[1];
    if (originalSrc.indexOf('mmbiz.qpic.cn') >= 0 || originalSrc.indexOf('mmbiz.qlogo.cn') >= 0 || originalSrc.startsWith('data:')) continue;
    if (!seen.has(originalSrc)) {
      seen.add(originalSrc);
      tasks.push({ original: originalSrc, upload: originalSrc });
    }
  }
  if (tasks.length === 0) return { content: htmlContent, total: 0, uploaded: 0, failed: 0 };

  var uploadResults = new Array(tasks.length);
  var nextTask = 0;
  var workerCount = Math.min(3, tasks.length);
  await Promise.all(Array.from({ length: workerCount }, async function() {
    while (true) {
      var index = nextTask++;
      if (index >= tasks.length) return;
      var task = tasks[index];
      try {
        if (typeof beforeExternal === 'function') await beforeExternal();
        var url = await mpDraftService.uploadMpImage(task.upload);
        uploadResults[index] = { status: 'fulfilled', value: { original: task.original, url: url } };
      } catch (reason) {
        uploadResults[index] = { status: 'rejected', reason: reason };
      }
    }
  }));
  var uploadedCount = 0;
  var failures = [];
  uploadResults.forEach(function(r, idx) {
    if (r.status === 'fulfilled' && r.value && r.value.url) {
      htmlContent = htmlContent.split(r.value.original).join(r.value.url);
      uploadedCount++;
    } else if (r.status === 'rejected') {
      console.warn('[MP图片] 第' + (idx+1) + '张失败:', r.reason && r.reason.message);
      failures.push('第' + (idx + 1) + '张：' + ((r.reason && r.reason.message) || '上传失败'));
    }
  });
  if (failures.length > 0) {
    throw new Error('有 ' + failures.length + ' 张正文图片上传失败，已停止创建草稿；' + failures.slice(0, 3).join('；'));
  }
  return { content: htmlContent, total: tasks.length, uploaded: uploadedCount, failed: 0 };
}

async function prepareArticleForWeixin(article, onVideoProgress, beforeExternal) {
  var articleCopy = mpDraftService.normalizeDraftArticle(JSON.parse(JSON.stringify(article)));
  if (!articleCopy.thumb_media_id && edition.coverImage(articleCopy.content)) {
    if (beforeExternal) await beforeExternal();
    articleCopy.thumb_media_id = await mpDraftService.getEditionThumbMediaId(articleCopy.content);
  }
  var videoUpload = await uploadVideosToWeixin(articleCopy.content || '', onVideoProgress, beforeExternal);
  articleCopy.content = videoUpload.content;

  var imageUpload = await uploadImagesToWeixin(articleCopy.content, beforeExternal);
  articleCopy.content = imageUpload.content;
  articleCopy.text_stats = mpDraftService.getArticleTextStats(articleCopy);
  articleCopy.content = articleCopy.content.replace(/__MP_VISIBLE_TEXT_COUNT__/g, articleCopy.text_stats.total.toLocaleString());

  return {
    article: articleCopy,
    video: videoUpload.result,
    image: {
      total: imageUpload.total,
      success: imageUpload.uploaded,
      failed: imageUpload.failed
    }
  };
}

const PUBLIC_WALL_ORIGIN = (process.env.PUBLIC_WALL_ORIGIN || 'https://campus.example.com').replace(/\/$/, '');

function getPostVideoUrl(value) {
  var pathname = getControlledPostVideoPath(value);
  if (!pathname) return '';
  return PUBLIC_WALL_ORIGIN + pathname;
}

function getPublicAssetPath(value, pattern) {
  var raw = String(value || '').trim();
  var pathname = raw.split('?')[0];
  if (/^https?:\/\//i.test(raw)) {
    try { pathname = new URL(raw).pathname; } catch (e) { return ''; }
  }
  return pattern.test(pathname) ? pathname : '';
}

function getPostVideoPath(value) {
  return getControlledPostVideoPath(value);
}

function getControlledPostVideoPath(value) {
  var raw = String(value || '').trim();
  if (/^https?:\/\//i.test(raw)) {
    try {
      if (new URL(raw).origin !== new URL(PUBLIC_WALL_ORIGIN).origin) return '';
    } catch (e) {
      return '';
    }
  }
  return getPublicAssetPath(raw, /^\/uploads\/videos\/video_[A-Za-z0-9_-]+\.(?:mp4|webm|ogv)$/i);
}

function getPostPosterUrl(value) {
  var pathname = getPublicAssetPath(value, /^\/uploads\/posts\/post_[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|gif|webp)$/i);
  if (!pathname) return '';
  return PUBLIC_WALL_ORIGIN + pathname;
}

async function uploadVideosToWeixin(htmlContent, onProgress, beforeExternal) {
  var videoRegex = /<video\b([^>]*)>[\s\S]*?<\/video>|<div\b([^>]*data-mp-video-placeholder=["']1["'][^>]*)>[\s\S]*?<\/div>/gi;
  var matches = [];
  var match;
  while ((match = videoRegex.exec(htmlContent)) !== null) matches.push(match);

  var result = { total: matches.length, success: 0, failed: 0, items: [] };
  if (matches.length === 0) return { content: htmlContent, result: result };

  var output = '';
  var cursor = 0;
  for (var i = 0; i < matches.length; i++) {
    var current = matches[i];
    var attrs = current[1] || current[2] || '';
    var source = getPostVideoPath(readHtmlAttribute(attrs, 'src'));
    var posterUrl = getPostPosterUrl(readHtmlAttribute(attrs, 'poster'));
    if (!source) source = getPostVideoPath(readHtmlAttribute(attrs, 'data-mp-video-source'));
    if (!posterUrl) posterUrl = getPostPosterUrl(readHtmlAttribute(attrs, 'data-mp-video-poster'));
    var following = htmlContent.substring(current.index + current[0].length, current.index + current[0].length + 1200);
    var viewUrl = getPostViewUrl(readHtmlAttribute(attrs, 'data-mp-video-view')) || getPostViewUrl(readHtmlAttribute(following, 'href')) || (source ? PUBLIC_WALL_ORIGIN + source : PUBLIC_WALL_ORIGIN);
    var item = { index: i + 1, status: 'failed', message: '' };
    var replacement;

    try {
      if (!source) throw new Error('视频地址不是校墙受控上传路径');
      if (typeof beforeExternal === 'function') await beforeExternal();
      await mpDraftService.uploadPermanentVideo(source, {
        title: '校墙投稿视频',
        introduction: '来自校墙的投稿视频，正文保留站内观看入口'
      });
      result.success++;
      item.status = 'success';
      item.message = '视频已上传到公众号永久素材';
      replacement = buildSyncedVideoHTML(posterUrl, viewUrl, true, '视频已同步到公众号素材库');
    } catch (error) {
      result.failed++;
      item.code = error && error.code ? String(error.code).substring(0, 64) : 'MP_VIDEO_UPLOAD_FAILED';
      item.message = error && error.message ? String(error.message).substring(0, 160) : '视频上传失败';
      result.errors = result.errors || [];
      result.errors.push({ index: item.index, code: item.code, message: item.message });
      replacement = buildSyncedVideoHTML(posterUrl, viewUrl, false, '视频上传失败，已保留站内观看入口：' + item.message);
    }
    result.items.push(item);
    output += htmlContent.substring(cursor, current.index) + replacement;
    cursor = current.index + current[0].length;
    if (typeof onProgress === 'function') await onProgress(result);
  }
  output += htmlContent.substring(cursor);
  return { content: output, result: result };
}

function formatVideoFailureDetails(videoResult) {
  var errors = videoResult && Array.isArray(videoResult.errors) ? videoResult.errors : [];
  if (errors.length === 0 && videoResult && Array.isArray(videoResult.items)) {
    errors = videoResult.items.filter(function(item) { return item && item.status === 'failed'; });
  }
  return errors.slice(0, 3).map(function(item) {
    var prefix = '视频' + (item.index || '') + (item.code ? ' [' + item.code + ']' : '');
    return prefix + '：' + (item.message || '视频处理失败');
  }).join('；');
}

function readHtmlAttribute(html, attribute) {
  var expression = new RegExp('\\b' + attribute + '\\s*=\\s*["\\\']([^"\\\']+)["\\\']', 'i');
  var match = expression.exec(String(html || ''));
  return match ? match[1] : '';
}

function getPostViewUrl(value) {
  var pathname = getPublicAssetPath(value, /^\/post\/\d+$/);
  return pathname ? PUBLIC_WALL_ORIGIN + pathname : '';
}

function buildSyncedVideoHTML(posterUrl, viewUrl, uploaded, message) {
  var cover = posterUrl
    ? '<img src="' + escapeHtml(posterUrl) + '" alt="视频封面" style="display:block;width:100%;max-height:360px;object-fit:cover;border-radius:10px;background:#2b2321;">'
    : '<div style="display:flex;align-items:center;justify-content:center;min-height:120px;border-radius:10px;background:#2b2321;color:#fff;font-size:38px;">🎬</div>';
  var color = uploaded ? '#2e7d5b' : '#b86e2e';
  return '<div data-mp-video-status="' + (uploaded ? 'success' : 'failed') + '" style="margin:14px 0;padding:12px;background:#faf6f0;border-radius:12px;border:1px solid #eadfd6;">' +
    cover +
    '<div style="margin-top:8px;font-size:13px;line-height:1.7;color:' + color + ';">' + (uploaded ? '✅ ' : '⚠️ ') + escapeHtml(message) + '</div>' +
    '<div style="margin-top:5px;text-align:center;font-size:12px;line-height:1.6;"><a href="' + escapeHtml(viewUrl) + '" style="color:#d9587a;text-decoration:none;">点击打开校墙观看视频 →</a></div>' +
    '</div>';
}

function buildPostVideoHTML(post) {
  var videoUrl = getPostVideoUrl(post && post.video_url);
  if (!videoUrl) return '';
  var posterUrl = getPostPosterUrl(post && post.video_poster);
  var articleUrl = /^\d+$/.test(String(post && post.id || '')) ? PUBLIC_WALL_ORIGIN + '/post/' + String(post.id) : videoUrl;
  var cover = posterUrl ? '<img src="' + escapeHtml(posterUrl) + '" alt="视频封面" style="display:block;width:100%;max-height:360px;object-fit:cover;border-radius:10px;background:#2b2321;">' : '🎬 ';
  return '<div data-mp-video-placeholder="1" data-mp-video-source="' + escapeHtml(videoUrl) + '" data-mp-video-poster="' + escapeHtml(posterUrl) + '" data-mp-video-view="' + escapeHtml(articleUrl) + '" style="margin:14px 0;padding:12px;background:#faf6f0;border-radius:12px;border:1px solid #eadfd6;text-align:center;">' +
    cover +
    '<br><span style="font-size:13px;color:#d9587a;font-weight:600;">🎬 视频投稿 · 同步时上传公众号永久 MP4 素材</span><br>' +
    '<a href="' + escapeHtml(articleUrl) + '" style="color:#d9587a;text-decoration:none;font-size:12px;line-height:1.6;">播放器无法显示？点击打开视频页面 →</a>' +
    '</div>';
}

function formatRichTextInline(text) {
  var safe = mpEscape(String(text || ''));
  return safe
    .replace(/\*\*\*([^*\n]+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+?)\*(?!\*)/g, '<em>$1</em>');
}

function autoFormatContent(text, theme) {
  return edition.paragraphs(text, formatRichTextInline, theme);
}

function generateEditionDailySongs(theme, dailySongs, periodKey) {
  if (!Array.isArray(dailySongs) || dailySongs.length === 0) return '';
  let html = edition.dailyHeading(theme, dailySongs.length);
  dailySongs.forEach((song, index) => {
    const key = edition.songTemplateKey(song, periodKey);
    let content = edition.dailySongTitle(theme, song, index, key, mpEscape);
    content += edition.dailySongStory(theme, song, index, key, mpEscape, autoFormatContent);
    html += edition.dailySong(theme, content, index);
  });
  return html;
}

function generateEditionPost(theme, post, index, commentsByPost) {
  const colors = edition.get(theme);
  let html = edition.postOpen(theme, post, index, mpEscape);
  if (post.content) html += '<section style="' + edition.bodyStyle(theme) + '">' + autoFormatContent(post.content, theme) + '</section>';
  let postImages = [];
  try { postImages = typeof post.images === 'string' ? JSON.parse(post.images) : post.images; } catch (error) {}
  if (!Array.isArray(postImages)) postImages = [];
  postImages.forEach(src => {
    html += '<img src="' + mpEscape(src) + '" alt="帖子配图" style="display:block;max-width:100%;height:auto;margin:14px auto;border-radius:10px;">';
  });
  html += buildPostVideoHTML(post);
  if (/^\d+$/.test(String(post.id || ''))) {
    const postUrl = PUBLIC_WALL_ORIGIN + '/post/' + String(post.id);
    html += '<p style="margin:14px 0 0;font-size:12px;color:' + colors.muted + ';overflow-wrap:anywhere;">原帖：<a href="' + mpEscape(postUrl) + '" style="color:' + colors.accent + ';text-decoration:none;">打开校墙查看完整内容 →</a></p>';
  }
  html += edition.postDetails(theme, (commentsByPost && commentsByPost[post.id]) || [], mpEscape);
  return html + '</div></div>';
}

function generateCardHTML(posts, weather, hitokoto, dateInfo, stats, categories, songs, todayHistory, weeklyStar, commentsByPost, examCountdownData, dailySongs, includeSongs, articleTitle, selectedTheme, editor) {
  const theme = selectedTheme || serverTheme;
  let body = '';
  if (Array.isArray(posts) && posts.length) body += edition.sectionHeading(theme, '热门帖子');
  if (stats && stats.total > 0) body += edition.campusStats(theme, stats.total, mpEscape);
  if (Array.isArray(posts) && posts.length) {
    posts.forEach((post, index) => { body += generateEditionPost(theme, post, index, commentsByPost); });
  }
  const hasDaily = Array.isArray(dailySongs) && dailySongs.length > 0;
  if (hasDaily) body += generateEditionDailySongs(theme, dailySongs, previewThemes.getPeriodKey('daily', dateInfo.date));
  if (includeSongs !== false && Array.isArray(songs) && songs.length) body += edition.recentSongs(theme, songs, mpEscape, hasDaily);
  body += edition.campusNotes(theme, { dateInfo, weather, examCountdown: examCountdownData, categories, weeklyStar, todayHistory, hitokoto }, mpEscape);
  body += edition.footer(theme, dateInfo, editor, mpEscape);
  const minutes = Math.max(1, Math.ceil(mpDraftService.countVisibleText(body) / 300));
  const header = edition.header(theme, dateInfo, mpEscape, articleTitle || '校园来信', '校园墙');
  return edition.article(theme, header, edition.readingStats(theme, minutes, (posts || []).length, mpEscape) + body);
}

router.post('/generate-content', async (req, res) => {
  try {
    const { postIds, template = 'daily-summary', includeWeather = true, includeHitokoto = true, includeWeeklyStar = true, includeGaokao = true, countdownMode = includeGaokao === true ? 'auto' : '', includeSongs = true, weeklyStarUserIds = [] } = req.body;
    const canPushDailySongs = req.user && req.user.role === 'super_admin';
    const includeDailySongs = canPushDailySongs && includeSongs !== false;

    if (!postIds || !Array.isArray(postIds)) {
      return res.json({ code: 400, message: '请提供帖子ID列表' });
    }

    if (!['', 'auto', 'spring', 'level', 'gaokao'].includes(countdownMode)) {
      return res.json({ code: 400, message: '无效的考试倒计时选项' });
    }
    const examCountdownData = template === 'daily-summary' && countdownMode
      ? examCountdown.getCountdown(countdownMode)
      : null;

    let postsQuery;
    if (postIds.length > 0) {
      const postIdsStr = postIds.join(',');
      postsQuery = pool.execute(`
        SELECT 
          p.id, p.title, p.content, p.created_at, p.likes_count,
          p.views as view_count,
          CASE WHEN p.is_anonymous = 1 THEN '匿名用户' ELSE COALESCE(u.nickname, u.username, '同学') END AS author,
          p.is_anonymous,
          COUNT(DISTINCT c.id) as comment_count,
          p.images, p.video_url, p.video_poster
        FROM posts p
        LEFT JOIN users u ON p.user_id = u.id
        LEFT JOIN comments c ON c.post_id = p.id
        WHERE p.status = 'approved' AND p.is_deleted = 0 AND FIND_IN_SET(p.id, ?)
        GROUP BY p.id
        ORDER BY FIELD(p.id, ?)
      `, [postIdsStr, postIdsStr]);
    } else {
      postsQuery = Promise.resolve([[]]);
    }
    const [postsResult, weather, hitokoto, dateInfo, statsResult, catResult, todayHistory, weeklyStarResult, commentsResult] = await Promise.all([
      postsQuery,
      includeWeather ? mpDraftService.getWeather() : Promise.resolve(null),
      includeHitokoto ? mpDraftService.getHitokoto() : Promise.resolve(null),
      Promise.resolve(mpDraftService.getDateInfo()),
      pool.execute("SELECT COUNT(*) as total FROM posts WHERE status='approved' AND is_deleted=0 AND created_at >= CURDATE() AND created_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)").then(r => r[0][0]),
      pool.execute("SELECT category, COUNT(*) as cnt FROM posts WHERE status='approved' AND is_deleted=0 GROUP BY category ORDER BY cnt DESC LIMIT 3").then(r => r[0]),
      mpDraftService.getTodayInHistory(),
      (async function() {
        if (!includeWeeklyStar) return [];
        const result = await getActiveUsers('week', weeklyStarUserIds, weeklyStarUserIds.length > 0 ? null : 3);
        return result.users;
      })(),
      (async function() {
        if (postIds.length === 0) return {};
        const idsStr = postIds.join(',');
        const [rows] = await pool.execute(`
          SELECT c.post_id, c.content, c.created_at,
            CASE WHEN c.is_anonymous = 1 THEN '匿名用户' ELSE COALESCE(u.nickname, u.username, '同学') END AS author,
            c.is_anonymous
          FROM comments c
          LEFT JOIN users u ON c.user_id = u.id
          WHERE FIND_IN_SET(c.post_id, ?)
          ORDER BY c.created_at ASC
          LIMIT 50
        `, [idsStr]);
        var grouped = {};
        rows.forEach(function(r) {
          if (!grouped[r.post_id]) grouped[r.post_id] = [];
          grouped[r.post_id].push(r);
        });
        return grouped;
      })(),
    ]);

    const posts = postsResult[0];
    const editionSelection = await resolveEditionSelectionForRequest('daily', dateInfo.date, req.body.theme_id);
    const countdownHtml = examCountdownData ? edition.countdown(editionSelection.theme, examCountdownData, mpEscape) : '';
    const stats = statsResult || {};
    const categories = catResult || [];
    const weeklyStar = weeklyStarResult || [];
    const commentsByPost = commentsResult || {};

    var dailySongs = (includeDailySongs && Array.isArray(req.body.dailySongs)) ? req.body.dailySongs : [];
    if (posts.length === 0 && dailySongs.length === 0) {
      return res.json({ code: 404, message: '未找到帖子' });
    }

    var songReq = [];
    try {
      const range = getWeeklySongScheduleRange(0);
      songReq = await pool.execute(`SELECT sr.song_name, sr.artist, sr.message, sr.to_whom, sr.is_anonymous,
        CASE WHEN sr.is_anonymous = 1 THEN NULL ELSE u.username END AS username,
        CASE WHEN sr.is_anonymous = 1 THEN NULL ELSE u.nickname END AS nickname
        FROM song_requests sr LEFT JOIN users u ON sr.user_id=u.id
        WHERE sr.status IN ('approved','played') AND sr.deleted_at IS NULL
          AND sr.approved_at >= ? AND sr.approved_at < ?
        ORDER BY sr.approved_at, sr.id`, [range.weekStart, range.weekEnd]).then(r => r[0]);
    } catch(e) {}

    const articles = [];

    if (template === 'daily-summary') {
      const titleInfo = mpDraftService.generateArticleTitle({
        type: 'daily', posts: posts, songs: dailySongs, dateInfo: dateInfo
      });
      const contentHtml = generateCardHTML(posts, weather, hitokoto, dateInfo, stats, categories, songReq, todayHistory, weeklyStar, commentsByPost, examCountdownData, dailySongs, includeDailySongs, titleInfo.title, editionSelection.theme, req.user.nickname || req.user.username);

      articles.push(mpDraftService.normalizeDraftArticle({
        title: titleInfo.title,
        title_meta: titleInfo.meta,
        author: '校园墙',
        digest: titleInfo.digest,
        content: contentHtml,
        content_source_url: 'https://campus.example.com',
        show_cover_pic: 1,
        need_open_comment: 1,
        only_fans_can_comment: 0
      }));
    } else {
      posts.forEach(post => {
        const titleInfo = mpDraftService.generateArticleTitle({ type: 'post', post: post, dateInfo: dateInfo });
        const contentHtml = generateCardHTML([post], null, null, dateInfo, null, null, [], null, [], commentsByPost, null, [], false, titleInfo.title, editionSelection.theme, req.user.nickname || req.user.username);

        articles.push(mpDraftService.normalizeDraftArticle({
          title: titleInfo.title,
          title_meta: titleInfo.meta,
          author: post.author || '匿名',
          digest: titleInfo.digest,
          content: contentHtml,
          content_source_url: PUBLIC_WALL_ORIGIN + '/post/' + post.id,
          show_cover_pic: 1,
          need_open_comment: 1,
          only_fans_can_comment: 0
        }));
      });
    }

    articles.forEach(function(article) {
      var initialTextStats = mpDraftService.getArticleTextStats(article);
      article.content = String(article.content || '').replace(/__MP_VISIBLE_TEXT_COUNT__/g, initialTextStats.total.toLocaleString());
      article.text_stats = mpDraftService.getArticleTextStats(article);
    });
    var textStats = articles.reduce(function(total, article) {
      var stats = article.text_stats || {};
      total.title += stats.title || 0;
      total.author += stats.author || 0;
      total.content += stats.content || 0;
      total.total += stats.total || 0;
      return total;
    }, { title: 0, author: 0, content: 0, total: 0 });

    res.json({
      code: 200,
      data: { articles, text_stats: textStats, posts, weather, hitokoto, dateInfo, stats, categories, songs: songReq, todayHistory, weeklyStar, commentsByPost, examCountdown: examCountdownData, countdownHtml, dailySongs: dailySongs || [], theme: { id: editionSelection.id, mode: editionSelection.mode, periodKey: editionSelection.periodKey, autoId: editionSelection.autoId } },
      message: '生成成功'
    });
  } catch (err) {
    console.error('[MP素材] 生成内容失败:', err.message);
    res.json({ code: 500, message: '生成失败，请稍后重试' });
  }
});

router.post('/upload-cover', async (req, res) => {
  try {
    const { imageUrl } = req.body;

    if (!imageUrl) {
      return res.json({ code: 400, message: '请提供图片URL' });
    }

    const mediaId = await mpDraftService.uploadMedia(imageUrl, 'image');

    res.json({
      code: 200,
      data: { media_id: mediaId },
      message: '上传成功'
    });
  } catch (err) {
    console.error('[MP素材] 上传封面失败:', err.message);
    res.json({ code: 500, message: '上传失败，请稍后重试' });
  }
});

router.post('/create-draft', async (req, res) => {
  try {
    const { articles } = req.body;

    if (!articles || !Array.isArray(articles) || articles.length === 0) {
      return res.json({ code: 400, message: '请提供图文内容' });
    }

    for (let article of articles) {
      if (article.cover_image_url && !article.thumb_media_id) {
        try {
          article.thumb_media_id = await mpDraftService.uploadMedia(article.cover_image_url, 'image');
        } catch (err) {
          console.warn('[MP素材] 上传封面失败，使用默认:', err.message);
          article.thumb_media_id = process.env.MP_DEFAULT_THUMB_MEDIA_ID || '';
        }
      }
    }

    const mediaId = await mpDraftService.createDraft(articles);

    res.json({
      code: 200,
      data: { media_id: mediaId },
      message: '草稿创建成功，请在公众号后台查看'
    });
  } catch (err) {
    console.error('[MP素材] 创建草稿失败:', err.message);
    res.json({ code: 500, message: '创建失败，请稍后重试' });
  }
});

router.get('/daily-songs', superAdminOnly, async (req, res) => {
  try {
    const { status } = req.query;
    const candidate = req.query.candidate === '1' || req.query.candidate === 'true';
    const limit = getPagination(req.query, { defaultLimit: 20, maxLimit: 50 }).limit;
    let sql = 'SELECT * FROM daily_song_recs WHERE 1=1';
    const params = [];

    if (candidate) {
      sql += ' AND ' + dailySongCandidateSql();
    } else if (status) {
      sql += ' AND status = ?';
      params.push(status);
    }

    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(limit);

    const [songs] = await pool.execute(sql, params);
    res.json({ code: 200, data: songs });
  } catch (err) {
    console.error('[MP素材] 获取每日推歌失败:', err.message);
    res.json({ code: 500, message: '获取失败，请稍后重试' });
  }
});

router.get('/weekly-song-schedule', superAdminOnly, async (req, res) => {
  try {
    const range = getWeeklySongScheduleRange();
    const selection = await resolveEditionSelectionForRequest('weekly', range.scheduleStart, req.query.theme_id);
    const [songs] = await pool.execute(`
      SELECT sr.id, sr.song_name, sr.artist, sr.message, sr.to_whom, sr.is_anonymous,
             CASE WHEN sr.is_anonymous = 1 THEN NULL ELSE COALESCE(u.nickname, u.username) END AS requester_name
      FROM song_requests sr
      LEFT JOIN users u ON sr.user_id = u.id
      WHERE sr.status IN ('approved', 'played') AND sr.deleted_at IS NULL
        AND sr.approved_at >= ? AND sr.approved_at < ?
      ORDER BY sr.approved_at, sr.id
    `, [range.weekStart, range.weekEnd]);
    const titleInfo = mpDraftService.generateArticleTitle({
      type: 'weekly-song', songs, weekLabel: range.label, periodLabel: range.periodLabel
    });
    res.json({
      code: 200,
      data: {
        songs,
        week_start: range.weekStart,
        schedule_start: range.scheduleStart,
        week_end: addBusinessDays(range.weekEnd, -1),
        week_label: range.label,
        period_label: range.periodLabel,
        week_offset: range.weekOffset,
        title: titleInfo.title,
        digest: titleInfo.digest,
        title_meta: titleInfo.meta,
        theme: { id: selection.id, mode: selection.mode, periodKey: selection.periodKey, autoId: selection.autoId }
      }
    });
  } catch (err) {
    console.error('[MP素材] 获取本周审核通过歌单失败:', err.message);
    res.json({ code: 500, message: '获取本周审核通过歌单失败，请稍后重试' });
  }
});

router.post('/publish-daily', requirePermission('songs:review'), async (req, res) => {
  try {
    const canPushDailySongs = req.user && req.user.role === 'super_admin';
    const requestedHours = Number.parseInt(req.body.hours, 10);
    const hours = Number.isFinite(requestedHours) && requestedHours > 0 ? Math.min(requestedHours, 24 * 30) : 24;
    const requestedLimit = parseInt(req.body.limit, 10);
    const limit = Number.isFinite(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 50) : 10;

    const posts = await queryHotPosts({ hours, limit });

    if (posts.length === 0) {
      return res.json({ code: 400, message: '暂无热门帖子' });
    }

    const [weather, hitokoto, dateInfo] = await Promise.all([
      mpDraftService.getWeather(),
      mpDraftService.getHitokoto(),
      Promise.resolve(mpDraftService.getDateInfo())
    ]);

    var dailySongs = [];
    try {
      if (!canPushDailySongs) {
        dailySongs = [];
      } else {
        dailySongs = await pool.execute(
          'SELECT * FROM daily_song_recs WHERE ' + dailySongCandidateSql() + ' ORDER BY CASE WHEN status = "pending" THEN 0 ELSE 1 END, created_at DESC LIMIT 10'
        ).then(r => r[0]);
      }
    } catch(e) {}

    const titleInfo = mpDraftService.generateArticleTitle({
      type: 'daily', posts: posts, songs: dailySongs, dateInfo: dateInfo
    });
    const examCountdownData = examCountdown.getCountdown('auto');
    const editionSelection = await resolveEditionSelectionForRequest('daily', dateInfo.date, req.body.theme_id);
    const contentHtml = generateCardHTML(posts, weather, hitokoto, dateInfo, null, null, [], null, [], {}, examCountdownData, dailySongs, canPushDailySongs, titleInfo.title, editionSelection.theme, req.user.nickname || req.user.username);

    const articles = [mpDraftService.normalizeDraftArticle({
      title: titleInfo.title,
      title_meta: titleInfo.meta,
      author: '校园墙',
      digest: titleInfo.digest,
      content: contentHtml,
      content_source_url: 'https://campus.example.com',
      show_cover_pic: 1,
      need_open_comment: 1,
      only_fans_can_comment: 0
    })];

    const prepared = await prepareArticleForWeixin(articles[0]);
    const videoFailureDetails = formatVideoFailureDetails(prepared.video);
    const hasVideoFailures = Boolean(prepared.video && prepared.video.failed > 0);
    const dailySongIds = dailySongs.map(song => song.id).filter(Number.isSafeInteger);
    const mediaId = await finalizeDailySongSync(
      draftArticles => mpDraftService.createDraft(draftArticles),
      ids => markDailySongsPublished(pool, ids),
      [prepared.article],
      dailySongIds
    );

    res.json({
      code: 200,
      data: { 
        media_id: mediaId,
        post_count: posts.length,
        weather: weather ? `${weather.icon} ${weather.temperature}` : null,
        hitokoto: hitokoto ? hitokoto.text.substring(0, 30) + '...' : null,
        image: prepared.image,
        video: prepared.video,
        sync_status: hasVideoFailures ? 'done_with_video_warning' : 'done',
        daily_song_count: dailySongIds.length,
        examCountdown: examCountdownData,
        failure_reason: videoFailureDetails || null,
        text_stats: prepared.article.text_stats
      },
      message: hasVideoFailures
        ? '草稿已创建，但视频素材同步失败：' + videoFailureDetails + '；正文已保留封面和站内观看入口；每日推歌已按草稿标记，请勿重复同步'
        : '草稿创建成功，请在公众号后台审核后发布'
    });
  } catch (err) {
    console.error('[MP素材] 一键发布失败:', err.message);
    if (err && err.draftCreated) {
      return res.status(409).json({
        code: 409,
        data: {
          media_id: err.mediaId,
          sync_status: 'draft_created_mark_failed',
          daily_song_ids: err.dailySongIds || [],
          mark_result: err.markResult || null
        },
        message: formatDraftCreatedMarkFailure(err)
      });
    }
    res.json({ code: 500, message: '发布失败，请稍后重试' });
  }
});

router.get('/drafts', async (req, res) => {
  try {
    const requestedOffset = parseInt(req.query.offset, 10);
    const requestedCount = parseInt(req.query.count, 10);
    const offset = Number.isFinite(requestedOffset) && requestedOffset >= 0 ? Math.min(requestedOffset, 100000) : 0;
    const count = Number.isFinite(requestedCount) && requestedCount > 0 ? Math.min(requestedCount, 50) : 20;

    const drafts = await mpDraftService.getDraftList(offset, count);

    res.json({
      code: 200,
      data: drafts,
      message: '获取成功'
    });
  } catch (err) {
    console.error('[MP素材] 获取草稿列表失败:', err.message);
    res.json({ code: 500, message: '获取失败，请稍后重试' });
  }
});

router.delete('/draft/:mediaId', async (req, res) => {
  try {
    const { mediaId } = req.params;

    await mpDraftService.deleteDraft(mediaId);

    res.json({
      code: 200,
      message: '删除成功'
    });
  } catch (err) {
    console.error('[MP素材] 删除草稿失败:', err.message);
    res.json({ code: 500, message: '删除失败，请稍后重试' });
  }
});

let mpSyncJobsInstance = null;
function getMpSyncJobs() {
  if (!mpSyncJobsInstance) mpSyncJobsInstance = createMpSyncJobs({ db: pool, processor: processMpSyncJob, concurrency: 2, queueLimit: 100, leaseMs: 240000 });
  return mpSyncJobsInstance;
}

async function processMpSyncJob(input) {
  const job = input.job;
  const context = input.context;
  const payload = job.payload || {};
  const postIds = Array.isArray(payload.postIds) ? payload.postIds : [];
  const dailySongIds = Array.isArray(payload.dailySongIds) ? payload.dailySongIds : [];
  let preparedArticle = payload.preparedArticle || null;
  let progress = job.progress || {};
  let result = job.result || {};

  if (job.status !== 'draft_created') {
    if (!preparedArticle) {
      const prepared = await prepareArticleForWeixin(payload.article, async video => {
        progress = Object.assign({}, progress, {
          video: video,
          msg: '视频素材上传中（成功 ' + video.success + '/' + video.total + '，失败 ' + video.failed + '）'
        });
        await context.checkpoint({ progress });
      }, context.assertWorkerLock);
      preparedArticle = prepared.article;
      progress = Object.assign({}, progress, { image: prepared.image, video: prepared.video, msg: '素材处理完成，正在创建公众号草稿' });
      await context.checkpoint({
        payload: { preparedArticle: preparedArticle, preparedImage: prepared.image, preparedVideo: prepared.video },
        progress: progress
      });
    }

    await context.markExternalStarted();
    const mediaId = await mpDraftService.createDraft([preparedArticle]);
    result = {
      media_id: mediaId,
      image: payload.preparedImage || progress.image || { total: 0, success: 0, failed: 0 },
      video: payload.preparedVideo || progress.video || { total: 0, success: 0, failed: 0, items: [] },
      text_stats: preparedArticle.text_stats || null,
      sync_status: (payload.preparedVideo && payload.preparedVideo.failed > 0) ? 'done_with_video_warning' : 'done'
    };
    await context.markDraftCreated(mediaId, result);
  }

  if (postIds.length) {
    await mpPostSyncs.recordSyncedPosts(pool, postIds, job.id, result.media_id || (job.result && job.result.media_id));
  }

  if (dailySongIds.length) {
    try {
      const markResult = await markDailySongsPublished(pool, dailySongIds);
      if (!markResult || markResult.affected !== dailySongIds.length) {
        throw createDailySongMarkConflict(dailySongIds.length, markResult && markResult.affected || 0);
      }
      result = Object.assign({}, result, { mark_result: markResult });
    } catch (error) {
      error.draftCreated = true;
      error.mediaId = result.media_id || job.result.media_id;
      error.markResult = error.markResult || null;
      throw error;
    }
  }

  const video = result.video || {};
  const image = result.image || {};
  result.sync_status = video.failed > 0 ? 'done_with_video_warning' : 'done';
  const videoFailureDetails = formatVideoFailureDetails(video);
  const videoMessage = video.total > 0
    ? '，视频成功 ' + video.success + '/' + video.total + (video.failed > 0 ? '，失败 ' + video.failed + '（正文已保留封面和观看入口）' : '')
    : '';
  result.msg = video.failed > 0
    ? '草稿已创建；视频素材处理失败（' + videoFailureDetails + '），正文已保留封面和观看入口；每日推歌已按草稿标记，请勿重复同步'
    : '同步成功（图片 ' + (image.success || 0) + '/' + (image.total || 0) + videoMessage + '）';
  return result;
}

router.post('/sync-draft', requirePermission('songs:review'), async (req, res) => {
  const { article, dailySongIds, postIds, edition: requestedEdition } = req.body || {};
  if (!article || typeof article !== 'object') return res.json({ code: 400, message: '请先生成图文内容' });
  if (!article.title || !String(article.title).trim()) return res.json({ code: 400, message: '文章标题不能为空' });
  if (!article.content || !String(article.content).trim()) return res.json({ code: 400, message: '文章正文不能为空' });
  const normalizedPostIds = mpPostSyncs.normalizePostIds(postIds);
  if (!normalizedPostIds.ok) return res.status(400).json({ code: 400, message: '公众号帖子参数无效' });
  const normalizedSongIds = normalizeDailySongIds(dailySongIds);
  if (!normalizedSongIds.ok) return res.status(400).json({ code: 400, message: '每日推歌参数无效' });
  if (normalizedSongIds.ids.length > 0 && (!req.user || req.user.role !== 'super_admin')) {
    return res.status(403).json({ code: 403, message: '仅超级管理员可同步每日推歌' });
  }
  if (typeof article.content !== 'string') return res.json({ code: 400, message: '文章正文格式无效' });
  let editionMeta = null;
  if (requestedEdition != null) {
    if (!requestedEdition || !['daily', 'song', 'weekly'].includes(requestedEdition.column) ||
      !previewThemes.isThemeId(requestedEdition.themeId) || !isValidEditionPeriodKey(requestedEdition.column, requestedEdition.periodKey)) {
      return res.status(400).json({ code: 400, message: '公众号版式期次信息无效' });
    }
    editionMeta = {
      column: requestedEdition.column,
      periodKey: requestedEdition.periodKey,
      themeId: requestedEdition.themeId
    };
  }
  const articleBytes = Buffer.byteLength(article.content, 'utf8');
  if (articleBytes > 5 * 1024 * 1024) {
    return res.json({ code: 413, message: '文章内容超过 5MB,请减少帖子数或图片数(' + (articleBytes / 1024 / 1024).toFixed(2) + 'MB)' });
  }

  try {
    const active = await getMpSyncJobs().getActive(req.user.id);
    if (active) {
      if (active.sync_status === 'needs_review' || active.sync_status === 'draft_created_mark_failed') {
        return res.status(409).json({ code: 409, data: active, message: active.msg });
      }
      return res.status(409).json({
        code: 409,
        message: '你已有一个公众号同步任务正在处理，请等待完成后再提交',
        data: { sync_id: active.sync_id, processing: true, status: active.status }
      });
    }
    if (normalizedPostIds.ids.length) {
      const placeholders = normalizedPostIds.ids.map(() => '?').join(',');
      const [eligiblePosts] = await pool.execute(
        `SELECT id FROM posts WHERE status = 'approved' AND is_deleted = 0 AND id IN (${placeholders})`,
        normalizedPostIds.ids
      );
      if (eligiblePosts.length !== normalizedPostIds.ids.length) {
        return res.status(409).json({ code: 409, message: '部分帖子已不可公开推送，请刷新选帖并重新生成图文' });
      }
    }
    await getSyncableDailySongs(pool, normalizedSongIds.ids, article);
    const imageTags = article.content.match(/<img[^>]+src=["'][^"']+["'][^>]*>/g) || [];
    const imageCount = imageTags.filter(tag => {
      const match = tag.match(/src=["']([^"']+)["']/);
      return match && match[1].indexOf('mmbiz.qpic.cn') < 0 && match[1].indexOf('mmbiz.qlogo.cn') < 0 && !match[1].startsWith('data:');
    }).length;
    const videoCount = (article.content.match(/<video\b[^>]*>[\s\S]*?<\/video>|<div\b[^>]*data-mp-video-placeholder=["']1["'][^>]*>[\s\S]*?<\/div>/gi) || []).length;
    const submission = await getMpSyncJobs().submit(req.user.id, {
      article: article,
      postIds: normalizedPostIds.ids,
      dailySongIds: normalizedSongIds.ids,
      edition: editionMeta,
      progress: {
        msg: '任务排队中',
        image: { total: imageCount, success: 0, failed: 0 },
        video: { total: videoCount, success: 0, failed: 0, items: [] }
      }
    });
    if (submission.full) return res.status(503).json({ code: 503, message: '公众号同步队列已满，请稍后重试' });
    if (submission.conflict) {
      const existing = await getMpSyncJobs().getStatus(req.user.id, submission.id);
      if (existing && existing.sync_status === 'needs_review') {
        return res.status(409).json({ code: 409, data: existing, message: existing.msg });
      }
      if (existing && existing.sync_status === 'draft_created_mark_failed') {
        return res.status(409).json({ code: 409, data: existing, message: existing.msg });
      }
      return res.json({ code: 409, message: '你已有一个公众号同步任务正在处理，请等待完成后再提交', data: { sync_id: submission.id, processing: true } });
    }
    res.json({
      code: 200,
      data: { sync_id: submission.id, processing: true, img_count: imageCount, video_count: videoCount },
      message: '同步任务已提交(' + submission.id + ')，正在后台处理...'
    });
  } catch (err) {
    const status = err.code === 'DAILY_SONG_NOT_SYNCABLE' || err.code === 'DAILY_SONG_NOT_IN_ARTICLE' ? 409 : 500;
    res.status(status).json({ code: status, message: err.message || '同步任务提交失败' });
  }
});

router.get('/sync-status', async (req, res) => {
  try {
    const syncId = req.query.sync_id;
    const status = syncId ? await getMpSyncJobs().getStatus(req.user.id, syncId) : null;
    if (!status) return res.json({ code: 404, message: '未找到该同步任务' });
    res.json({ code: 200, data: status });
  } catch (err) {
    console.error('[MP同步] 查询任务状态失败:', err.message);
    res.status(500).json({ code: 500, message: '状态查询失败，请稍后重试' });
  }
});

router.post('/sync-review', requirePermission('songs:review'), async (req, res) => {
  const body = req.body || {};
  if (body.decision === 'not_created' && body.confirm_no_draft !== true) {
    return res.status(400).json({ code: 400, message: '请先核对公众号草稿箱，并明确确认没有创建草稿' });
  }
  try {
    const result = await getMpSyncJobs().resolveUnknown(
      req.user.id,
      String(body.sync_id || ''),
      body.decision,
      body.media_id
    );
    if (!result.found) return res.status(404).json({ code: 404, message: '未找到需要人工核对的同步任务' });
    return res.json({
      code: 200,
      data: result,
      message: result.status === 'draft_created'
        ? '已记录公众号草稿，将继续更新每日推歌状态，不会重新创建草稿'
        : '已记录人工确认结果；系统没有重发草稿'
    });
  } catch (err) {
    return res.status(400).json({ code: 400, message: err.message || '人工核对结果提交失败' });
  }
});

router._dailySongState = {
  DAILY_SONG_REUSE_DAYS,
  normalizeDailySongIds,
  isDailySongCandidate,
  dailySongCandidateSql,
  markDailySongsPublished,
  finalizeDailySongSync,
  formatDraftCreatedMarkFailure
};

router.ensureMpSyncSchema = ensureMpSyncSchema;
router.startSyncJobs = () => getMpSyncJobs().start();
router.stopSyncJobs = () => mpSyncJobsInstance ? mpSyncJobsInstance.stop() : Promise.resolve();
router.drainBackgroundTasks = () => mpSyncJobsInstance ? mpSyncJobsInstance.drain() : Promise.resolve();
router._getMpSyncJobs = getMpSyncJobs;
module.exports = router;
