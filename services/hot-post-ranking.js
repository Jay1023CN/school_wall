'use strict';

const crypto = require('node:crypto');

const TTL_MS = 5 * 60 * 1000;
const STATE_SQL = `/* hot-state */
  SELECT p.id, p.created_at, p.is_pinned, p.category, p.user_id,
         pr.outcome AS resolution_outcome
  FROM posts p LEFT JOIN post_resolutions pr ON pr.post_id = p.id
  WHERE p.status = 'approved' AND p.is_deleted = 0
  ORDER BY p.id ASC`;

// 分开聚合收藏和评论，避免多表关联时把计数相乘；兼容 MySQL 5.7。
const SCORE_SQL = `/* hot-score */
  SELECT p.id, p.created_at, p.is_pinned, p.category, p.user_id,
         pr.outcome AS resolution_outcome, p.likes_count,
         COALESCE(f.favorite_count, 0) AS favorite_count,
         COALESCE(f.recent_favorites, 0) AS recent_favorites,
         COALESCE(l.recent_likes, 0) AS recent_likes,
         COALESCE(a.effective_comments, 0) AS effective_comments,
         COALESCE(a.recent_comments, 0) AS recent_comments,
         COALESCE(a.other_comments, 0) AS other_comments
  FROM posts p
  LEFT JOIN post_resolutions pr ON pr.post_id = p.id
  LEFT JOIN (
    SELECT post_id, COUNT(*) AS favorite_count,
           SUM(created_at >= CURRENT_TIMESTAMP - INTERVAL 24 HOUR AND created_at <= CURRENT_TIMESTAMP) AS recent_favorites
    FROM favorites GROUP BY post_id
  ) f ON f.post_id = p.id
  LEFT JOIN (
    SELECT post_id, COUNT(*) AS recent_likes FROM likes
    WHERE created_at >= CURRENT_TIMESTAMP - INTERVAL 24 HOUR AND created_at <= CURRENT_TIMESTAMP
    GROUP BY post_id
  ) l ON l.post_id = p.id
  LEFT JOIN (
    SELECT per_user.post_id, SUM(LEAST(per_user.interaction_count, 2)) AS effective_comments,
           SUM(LEAST(per_user.recent_count, 2)) AS recent_comments,
           SUM(CASE WHEN per_user.user_id <> owner.user_id THEN per_user.interaction_count ELSE 0 END) AS other_comments
    FROM (
      SELECT events.post_id, events.user_id, COUNT(*) AS interaction_count,
             SUM(events.created_at >= CURRENT_TIMESTAMP - INTERVAL 24 HOUR AND events.created_at <= CURRENT_TIMESTAMP) AS recent_count
      FROM (
        SELECT c.post_id, c.user_id, c.created_at FROM comments c
        UNION ALL
        SELECT c.post_id, r.user_id, r.created_at FROM comment_replies r JOIN comments c ON c.id = r.comment_id
      ) events
      GROUP BY events.post_id, events.user_id
    ) per_user
    JOIN posts owner ON owner.id = per_user.post_id
    WHERE owner.status = 'approved' AND owner.is_deleted = 0
    GROUP BY per_user.post_id
  ) a ON a.post_id = p.id
  WHERE p.status = 'approved' AND p.is_deleted = 0`;

class SnapshotExpiredError extends Error {
  constructor() { super('热门列表已更新，请重新加载'); this.name = 'SnapshotExpiredError'; }
}

function number(value) {
  const result = Number(value);
  return Number.isFinite(result) ? Math.max(0, result) : 0;
}

function createdMs(value) {
  const result = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(result) ? result : 0;
}

function scorePost(row, asOfMs) {
  const ageHours = Math.max(0, (asOfMs - createdMs(row.created_at)) / 3600000);
  const isOpenHelp = (row.category === 'help' || row.category === 'lost_found') && !row.resolution_outcome;
  const helpBonus = isOpenHelp ? 2 + (number(row.other_comments) === 0 ? 1 : 0) : 0;
  const base = (4 + 2 * Math.log1p(number(row.likes_count)) + 3 * Math.log1p(number(row.effective_comments)) +
    4 * Math.log1p(number(row.favorite_count)) + helpBonus) * Math.pow(2, -ageHours / 48);
  // 近期互动独立于帖子年龄，让老帖的新讨论也能进入热榜。
  return base + 2 * Math.log1p(number(row.recent_likes)) + 3 * Math.log1p(number(row.recent_comments)) +
    4 * Math.log1p(number(row.recent_favorites));
}

function stateOf(row) {
  return [Number(row.id), Number(row.is_pinned) || 0, row.category || '', row.resolution_outcome || '',
    createdMs(row.created_at), Number(row.user_id == null ? row.ip_region_owner_id : row.user_id)];
}

function matchesState(index, state) {
  const previous = index.get(state[0]);
  return previous && state.every((value, i) => Object.is(value, previous[i]));
}

function stateHash(state) {
  state.sort((a, b) => a[0] - b[0]);
  return crypto.createHash('sha256').update(JSON.stringify(state)).digest('hex');
}

function setKey(ids) {
  return ids.map(Number).sort((a, b) => a - b).join(',');
}

function createHotRanking(pool, options = {}) {
  const now = options.now || Date.now;
  const maxSnapshots = options.maxSnapshots || 64;
  const maxCachedIds = options.maxCachedIds || 1000000;
  let visibility;
  let batch = null;
  let pendingBatch = null;
  const snapshots = new Map();
  const latestByKey = new Map();
  let cachedIds = 0;

  function discard(id) {
    const old = snapshots.get(id);
    if (!old) return;
    snapshots.delete(id);
    cachedIds -= old.ids.length;
    if (latestByKey.get(old.filterKey) === id) latestByKey.delete(old.filterKey);
  }

  function prune(at, needed) {
    for (const [id, item] of snapshots) if (item.expiresAt <= at) discard(id);
    while (snapshots.size && (snapshots.size >= maxSnapshots || cachedIds + needed > maxCachedIds)) {
      discard(snapshots.keys().next().value);
    }
  }

  async function readStates() {
    const [rows] = await pool.execute(STATE_SQL);
    const states = rows.map(stateOf);
    if (visibility && visibility.states.size === states.length && states.every(state => matchesState(visibility.states, state))) return visibility;

    visibility = { hash: stateHash(states), states: new Map(states.map(state => [state[0], state])) };
    return visibility;
  }

  async function readFilter(whereClause, params) {
    const [rows] = await pool.execute(`/* hot-filter */ SELECT p.id FROM posts p
      LEFT JOIN post_resolutions pr ON pr.post_id = p.id WHERE ${whereClause}`, params);
    return rows.map(row => Number(row.id));
  }

  async function getBatch(hash, at) {
    if (batch && batch.hash === hash && batch.expiresAt > at) return batch;
    while (pendingBatch) {
      await pendingBatch;
      if (batch && batch.hash === hash && batch.expiresAt > now()) return batch;
    }
    const build = (async () => {
      const [rows] = await pool.execute(SCORE_SQL);
      if (stateHash(rows.map(stateOf)) !== hash) throw new SnapshotExpiredError();
      const ranked = rows.map(row => ({ id: Number(row.id), pinned: Number(row.is_pinned) || 0,
        created: createdMs(row.created_at), score: scorePost(row, at) }));
      ranked.sort((a, b) => b.pinned - a.pinned || b.score - a.score || b.created - a.created || b.id - a.id);
      batch = { id: crypto.randomBytes(16).toString('hex'), hash, ranked: ranked.map(row => row.id), expiresAt: at + TTL_MS };
      return batch;
    })();
    pendingBatch = build;
    try { return await build; }
    finally { if (pendingBatch === build) pendingBatch = null; }
  }

  async function page({ whereClause, params, filterKey, snapshot, offset, limit }) {
    const at = now();
    const key = crypto.createHash('sha256').update(String(filterKey)).digest('hex');
    const { states, hash } = await readStates();
    const isUnfiltered = whereClause === 'p.status = "approved" AND p.is_deleted = 0';
    const filtered = isUnfiltered ? null : await readFilter(whereClause, params);
    if (filtered && filtered.some(id => !states.has(id))) throw new SnapshotExpiredError();
    const filteredKey = filtered ? setKey(filtered) : null;
    let item = snapshot ? snapshots.get(snapshot) : null;
    if (snapshot) {
      if (!item || item.expiresAt <= at || item.filterKey !== key || item.hash !== hash || item.filteredKey !== filteredKey) {
        throw new SnapshotExpiredError();
      }
    } else {
      const active = await getBatch(hash, at);
      const previousId = latestByKey.get(key);
      const previous = previousId && snapshots.get(previousId);
      if (previous && previous.expiresAt > at && previous.batchId === active.id && previous.filteredKey === filteredKey) {
        item = previous;
      } else {
        const selected = filtered && new Set(filtered);
        item = { id: crypto.randomBytes(16).toString('hex'), batchId: active.id, hash, filterKey: key,
          filteredKey, ids: selected ? active.ranked.filter(id => selected.has(id)) : active.ranked, expiresAt: at + TTL_MS };
        prune(at, item.ids.length);
        snapshots.set(item.id, item);
        cachedIds += item.ids.length;
        latestByKey.set(key, item.id);
      }
    }
    return { ids: item.ids.slice(offset, offset + limit), total: item.ids.length, snapshot: item.id, states };
  }

  function isPageCurrent(page, posts) {
    if (posts.length !== page.ids.length) return false;
    return posts.every(post => matchesState(page.states, stateOf(post)));
  }

  return { page, isPageCurrent };
}

module.exports = { createHotRanking, scorePost, SnapshotExpiredError, STATE_SQL, SCORE_SQL };
