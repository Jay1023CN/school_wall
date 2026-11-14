'use strict';

const assert = require('node:assert/strict');
const {
  scorePost,
  createHotRanking,
  SnapshotExpiredError
} = require('../services/hot-post-ranking');

const HOUR = 60 * 60 * 1000;
const BASE_NOW = Date.parse('2026-10-27T12:00:00.000Z');

function closeTo(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 0.005, `${message}: ${actual} !== ${expected}`);
}

function scoreFixture(id, options = {}) {
  const ageHours = options.ageHours || 0;
  return {
    id,
    created_at: new Date(BASE_NOW - ageHours * HOUR).toISOString(),
    is_pinned: options.is_pinned || 0,
    category: options.category || 'daily',
    user_id: options.user_id || id,
    resolution_outcome: options.resolution_outcome || null,
    likes_count: options.likes_count || 0,
    effective_comments: options.effective_comments || 0,
    other_comments: options.other_comments || 0,
    favorite_count: options.favorite_count || 0,
    recent_likes: options.recent_likes || 0,
    recent_comments: options.recent_comments || 0,
    recent_favorites: options.recent_favorites || 0
  };
}

function cloneRows(rows) {
  return rows.map(row => ({ ...row }));
}

function makePool({ scoreRows, stateRows, filterIds }) {
  const calls = [];
  const fixture = {
    scoreRows: cloneRows(scoreRows),
    stateRows: cloneRows(stateRows),
    filterIds: [...filterIds]
  };
  const pool = {
    fixture,
    calls,
    async execute(sql, params = []) {
      calls.push({ sql, params: [...params] });
      if (sql.includes('/* hot-filter */')) {
        return [fixture.filterIds.map(id => ({ id }))];
      }
      if (sql.includes('/* hot-state */')) {
        return [cloneRows(fixture.stateRows)];
      }
      if (sql.includes('/* hot-score */')) {
        return [cloneRows(fixture.scoreRows)];
      }
      throw new Error('Unexpected hot-ranking SQL: ' + sql);
    }
  };
  return pool;
}

function assertAggregationSql(pool) {
  const scoreCall = pool.calls.find(call => call.sql.includes('/* hot-score */'));
  assert.ok(scoreCall, '必须执行带 hot-score 标记的计分查询');
  assert.match(scoreCall.sql, /comments/i, '计分查询必须读取主评论');
  assert.match(scoreCall.sql, /comment_replies/i, '计分查询必须读取回复');
  assert.match(scoreCall.sql, /UNION\s+ALL/i, '主评论和回复必须合并后再计数');
  assert.match(scoreCall.sql, /GROUP\s+BY/i, '计分查询必须按帖子/用户聚合');
  assert.match(scoreCall.sql, /LEAST\s*\(/i, '计分查询必须有每用户合计最多2条的上限');
  assert.match(scoreCall.sql, /user_id/i, '计分查询必须按用户合并评论与回复');
  assert.match(scoreCall.sql, /INTERVAL 24 HOUR/i, '近期互动必须限制在24小时');
  assert.match(scoreCall.sql, /LEAST\(per_user\.recent_count, 2\)/i, '近期评论与回复合计每人最多两条');
  assert.match(scoreCall.sql, /FROM likes/i, '近期点赞必须读取有效记录');
}

function expectExpired(action, message) {
  return assert.rejects(action, error => {
    assert.ok(error instanceof SnapshotExpiredError, message);
    return true;
  });
}

async function testFormula() {
  closeTo(scorePost(scoreFixture(1, { likes_count: 6, effective_comments: 2, favorite_count: 1, ageHours: 6 }), BASE_NOW), 12.80, '近期热门样例');
  closeTo(scorePost(scoreFixture(2, { likes_count: 20, effective_comments: 4, favorite_count: 3, ageHours: 48 }), BASE_NOW), 10.23, '两天前热门样例');
  closeTo(scorePost(scoreFixture(3, { category: 'help', ageHours: 3 }), BASE_NOW), 6.70, '未解决且无人回复的求助样例');
  closeTo(scorePost(scoreFixture(4, { ageHours: 1 }), BASE_NOW), 3.94, '基础衰减样例');

  const old = scoreFixture(8, { ageHours: 240 });
  const activeOld = scoreFixture(9, { ageHours: 240, recent_likes: 1, recent_comments: 2, recent_favorites: 1 });
  closeTo(scorePost(activeOld, BASE_NOW) - scorePost(old, BASE_NOW), 2 * Math.log(2) + 3 * Math.log(3) + 4 * Math.log(2), '近期互动不受帖子年龄衰减');
  assert.ok(scorePost(activeOld, BASE_NOW) > scorePost(scoreFixture(10, { ageHours: 1 }), BASE_NOW), '近期活跃的老帖可以超过无互动新帖');

  const help = scoreFixture(5, { category: 'help', resolution_outcome: null, other_comments: 0 });
  const helpWithOtherUser = scoreFixture(6, { category: 'help', resolution_outcome: null, other_comments: 1 });
  assert.equal(scorePost(help, BASE_NOW) - scorePost(helpWithOtherUser, BASE_NOW), 1, '求助帖无人回复奖励应为1分');
  assert.equal(scorePost(scoreFixture(7, { category: 'help', resolution_outcome: 'solved' }), BASE_NOW) - scorePost(help, BASE_NOW), -3, '已处理求助帖不得保留未解决及无人回复奖励');
}

async function testRankingAndSnapshot() {
  const rows = [
    scoreFixture(10, { is_pinned: 1, ageHours: 10 }),
    scoreFixture(20, { likes_count: 3, effective_comments: 2, favorite_count: 1, ageHours: 0.22 }),
    scoreFixture(21, { likes_count: 1, effective_comments: 1, favorite_count: 1, ageHours: 0.05 }),
    scoreFixture(22, { likes_count: 1, effective_comments: 1, favorite_count: 1, ageHours: 0.05 }),
    scoreFixture(30, { favorite_count: 1, ageHours: 0.7 })
  ];
  rows[2].created_at = rows[3].created_at;
  const pool = makePool({ scoreRows: rows, stateRows: rows, filterIds: rows.map(row => row.id) });
  let now = BASE_NOW;
  const ranking = createHotRanking(pool, { now: () => now, maxSnapshots: 8 });

  const first = await ranking.page({
    whereClause: 'p.status = ? AND p.is_deleted = ?',
    params: ['approved', 0], filterKey: 'all', offset: 0, limit: 2
  });
  assert.deepEqual(first.ids, [10, 20], '置顶必须优先，其后按分数排序');
  assert.equal(first.total, 5);
  assert.ok(first.snapshot, '首次分页必须返回快照 token');
  assert.equal(first.states.size, 5);
  assertAggregationSql(pool);

  const second = await ranking.page({
    whereClause: 'p.status = ? AND p.is_deleted = ?',
    params: ['approved', 0], filterKey: 'all', snapshot: first.snapshot, offset: 2, limit: 2
  });
  assert.deepEqual(second.ids, [22, 21], '同分必须按时间、再按 id 降序');
  assert.equal(second.snapshot, first.snapshot);

  const oldOffset = await ranking.page({
    whereClause: 'p.status = ? AND p.is_deleted = ?',
    params: ['approved', 0], filterKey: 'all', offset: 2, limit: 2
  });
  assert.deepEqual(oldOffset.ids, [22, 21], '旧的不带 token 的 offset 请求仍须可用');

  pool.fixture.filterIds = [20, 30];
  const filtered = await ranking.page({
    whereClause: 'p.status = ? AND p.category = ?',
    params: ['approved', 'help'], filterKey: 'help', offset: 0, limit: 10
  });
  assert.deepEqual(filtered.ids, [20, 30], '筛选快照不得混入其他类别');
  assert.notEqual(filtered.snapshot, first.snapshot, '不同筛选必须生成独立快照');
  await expectExpired(() => ranking.page({
    whereClause: 'p.status = ? AND p.category = ?',
    params: ['approved', 'help'], filterKey: 'help', snapshot: first.snapshot, offset: 0, limit: 10
  }), '筛选 key 不匹配必须使旧快照失效');

  const emptyPool = makePool({ scoreRows: [], stateRows: [], filterIds: [] });
  const empty = await createHotRanking(emptyPool, { now: () => BASE_NOW }).page({
    whereClause: 'p.status = ?', params: ['approved'], filterKey: 'empty', offset: 0, limit: 10
  });
  assert.deepEqual(empty.ids, []);
  assert.equal(empty.total, 0, '空筛选结果总数必须为0');
}

async function testStateAndClockInvalidation() {
  const rows = [
    scoreFixture(101, { category: 'daily', user_id: 8 }),
    scoreFixture(102, { category: 'help', user_id: 9 }),
    scoreFixture(103, { category: 'lost_found', user_id: 10, resolution_outcome: null })
  ];
  let now = BASE_NOW;
  const pool = makePool({ scoreRows: rows, stateRows: rows, filterIds: rows.map(row => row.id) });
  const ranking = createHotRanking(pool, { now: () => now, maxSnapshots: 16 });
  const first = await ranking.page({ whereClause: 'p.status = ? AND p.is_deleted = 0', params: ['approved'], filterKey: 'all', offset: 0, limit: 10 });

  assert.equal(ranking.isPageCurrent(first, cloneRows(rows)), true, '未变化状态应保持当前');
  pool.fixture.stateRows[0].is_pinned = 1;
  assert.equal(ranking.isPageCurrent(first, cloneRows(pool.fixture.stateRows)), false, '置顶变化必须失效');
  await expectExpired(() => ranking.page({ whereClause: 'p.status = ? AND p.is_deleted = 0', params: ['approved'], filterKey: 'all', snapshot: first.snapshot, offset: 0, limit: 10 }), '置顶变化必须抛快照失效');

  const cases = [
    ['category', row => { row.category = 'help'; }],
    ['resolution', row => { row.resolution_outcome = 'solved'; }],
    ['approval', () => { pool.fixture.stateRows = pool.fixture.stateRows.filter(row => row.id !== 102); }],
    ['deletion', () => { pool.fixture.stateRows = pool.fixture.stateRows.filter(row => row.id !== 103); }]
  ];
  for (const [name, mutate] of cases) {
    const state = cloneRows(rows);
    pool.fixture.stateRows = state;
    const page = await ranking.page({ whereClause: 'p.status = ? AND p.is_deleted = 0', params: ['approved'], filterKey: 'state-' + name, offset: 0, limit: 10 });
    if (name === 'approval' || name === 'deletion') mutate();
    else mutate(pool.fixture.stateRows.find(row => row.id === (name === 'category' ? 101 : 103)));
    assert.equal(ranking.isPageCurrent(page, cloneRows(pool.fixture.stateRows)), false, name + '变化必须失效');
    await expectExpired(() => ranking.page({ whereClause: 'p.status = ? AND p.is_deleted = 0', params: ['approved'], filterKey: 'state-' + name, snapshot: page.snapshot, offset: 0, limit: 10 }), name + '变化必须抛快照失效');
  }

  pool.fixture.stateRows = cloneRows(rows);
  pool.fixture.scoreRows = cloneRows(rows);
  const stable = await ranking.page({ whereClause: 'p.status = ? AND p.is_deleted = 0', params: ['approved'], filterKey: 'interaction', offset: 0, limit: 10 });
  pool.fixture.scoreRows[0].recent_comments = 10;
  now += 4 * 60 * 1000;
  const withinTtl = await ranking.page({ whereClause: 'p.status = ? AND p.is_deleted = 0', params: ['approved'], filterKey: 'interaction', snapshot: stable.snapshot, offset: 0, limit: 10 });
  assert.deepEqual(withinTtl.ids, stable.ids, '五分钟内互动变化不得重排旧快照');
  now += 60 * 1000 + 1;
  await expectExpired(() => ranking.page({ whereClause: 'p.status = ? AND p.is_deleted = 0', params: ['approved'], filterKey: 'interaction', snapshot: stable.snapshot, offset: 0, limit: 10 }), '超过五分钟必须要求新快照');
  const refreshed = await ranking.page({ whereClause: 'p.status = ? AND p.is_deleted = 0', params: ['approved'], filterKey: 'interaction', offset: 0, limit: 10 });
  assert.notEqual(refreshed.snapshot, stable.snapshot, '超过 TTL 后必须生成新快照');
  assert.notDeepEqual(refreshed.ids, stable.ids, '超过 TTL 后互动变化应重新计分');
}

async function testAnonymousIsolation() {
  const anonymous = scoreFixture(501, { user_id: 777, likes_count: 3 });
  const publicPost = scoreFixture(502, { user_id: 888, likes_count: 1 });
  const pool = makePool({ scoreRows: [anonymous, publicPost], stateRows: [anonymous, publicPost], filterIds: [501, 502] });
  const page = await createHotRanking(pool, { now: () => BASE_NOW }).page({
    whereClause: 'p.status = ? AND p.is_deleted = 0', params: ['approved'], filterKey: 'anonymous', offset: 0, limit: 10
  });
  assert.deepEqual(page.ids.sort((a, b) => a - b), [501, 502]);
  assert.equal(Object.hasOwn(page, 'author_id'), false, '热榜结果不得暴露作者身份字段');
  assert.equal(Object.hasOwn(page, 'nickname'), false);
  assert.equal(Object.hasOwn(page, 'ip_address'), false);
  assert.equal(Object.hasOwn(page, 'ip_region'), false);
}

async function main() {
  await testFormula();
  await testRankingAndSnapshot();
  await testStateAndClockInvalidation();
  await testAnonymousIsolation();
  console.log('[hot-post-ranking] 通过：公式样例、互动限额 SQL、置顶/稳定排序、筛选隔离、空结果、匿名边界、快照状态失效和五分钟时钟边界');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
