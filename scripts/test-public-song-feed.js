'use strict';
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
const { getChinaDate } = require('../services/date');
const today = getChinaDate();
const make = (id, overrides = {}) => ({
  id, status: 'approved', play_date: today, slot_active: 1, date_active: 1,
  deleted_at: null, hot_score: 100 - id, song_name: '歌曲' + id,
  slot_id: 1, slot_date_id: 10, slot_name: '午间广播', start_time: '12:00', end_time: '12:10',
  ...overrides
});
const songs = [
  ...Array.from({ length: 7 }, (_, i) => make(i + 1)),
  make(20, { status: 'pending' }), make(21, { status: 'played' }),
  make(22, { status: 'rejected' }), make(23, { deleted_at: '2026-01-01' }),
  make(24, { play_date: '2000-01-01' }), make(25, { play_date: null }),
  make(26, { slot_active: 0 }), make(27, { date_active: 0 })
];
let writes = 0;
function visible(sql, day) {
  return songs.filter(song => {
    if (sql.includes('sr.deleted_at IS NULL') && song.deleted_at) return false;
    if (sql.includes('sr.status = "approved"') && song.status !== 'approved') return false;
    if (sql.includes('sd.play_date >= ?') && (!song.play_date || song.play_date < day)) return false;
    if (sql.includes('sd.is_active = 1') && !song.date_active) return false;
    if (sql.includes('ts.is_active = 1') && !song.slot_active) return false;
    return true;
  });
}
async function execute(sql, params = []) {
  if (sql.includes('FROM users WHERE id = ?')) return [[{ id: 1, role: 'user', status: 1 }]];
  if (sql.includes('SELECT sr.id, sr.hot_score')) {
    return [visible(sql, params[1]).filter(song => song.id === Number(params[0])).map(song => ({ ...song }))];
  }
  if (sql.includes('FROM song_requests sr')) {
    assert.equal(params[0], today, '展示有效期必须使用学校所在的中国日期');
    const rows = visible(sql, params[0]).sort((a, b) => b.hot_score - a.hot_score || b.id - a.id);
    return [rows.slice(params[2], params[2] + params[1]).map(song => ({ ...song }))];
  }
  if (sql.includes('SELECT id, vote_type FROM song_votes')) return [[]];
  if (/^\s*(UPDATE|INSERT|DELETE)/.test(sql)) {
    writes++;
    return [{ affectedRows: 1 }];
  }
  throw new Error('Unexpected SQL: ' + sql);
}
const pool = {
  execute,
  async getConnection() {
    return { execute, async beginTransaction() {}, async commit() {}, async rollback() {}, release() {} };
  }
};
require.cache[require.resolve('../config/database')] = { loaded: true, exports: { pool } };
require.cache[require.resolve('../modules/songs')] = { loaded: true, exports: { maintenance: {} } };

async function main() {
  const app = express();
  app.use(express.json());
  app.use('/api/songs', require('../routes/songs'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const response = await fetch(base + '/api/songs/hot');
    const first = await response.json();
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(first.code, 200);
    assert.deepEqual(first.data.map(song => song.id), [1, 2, 3, 4, 5]);
    assert.equal(first.has_more, true);
    const second = await (await fetch(base + '/api/songs/hot?limit=5&page=2')).json();
    assert.deepEqual(second.data.map(song => song.id), [6, 7]);
    assert.equal(second.has_more, false);
    const list = await (await fetch(base + '/api/songs/list')).json();
    assert.equal(list.code, 200);
    assert.equal(list.data.length, 7);
    for (const song of [...list.data, ...first.data]) {
      for (const field of ['play_date', 'slot_id', 'slot_date_id', 'slot_name', 'start_time', 'end_time']) {
        assert.equal(song[field], undefined, '公开查询不得重新暴露播放排期');
      }
    }
    const token = jwt.sign({ id: 1 }, process.env.JWT_SECRET);
    for (const id of [20, 21, 22, 23, 24, 25, 26, 27, 999]) {
      const result = await (await fetch(base + '/api/songs/vote', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ song_request_id: id, vote_type: 'up' })
      })).json();
      assert.equal(result.code, 404, '旧页面不能再给不在榜单中的点歌投票');
    }
    assert.equal(writes, 0, '移出公开展示不能删除或修改历史记录');
    const voted = await (await fetch(base + '/api/songs/vote', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ song_request_id: 1, vote_type: 'up' })
    })).json();
    assert.equal(voted.code, 200);
    assert.equal(writes, 2, '有效点歌仍可正常投票');
    assert.equal(songs.find(song => song.id === 24).status, 'approved', '日期过去不等于已经播出');
    console.log('[public-song-feed] 通过：有效期、审核和播出状态、关闭时段、旧日期缺失、前五首分页、排期隐藏与过期投票拒绝；历史记录未修改');
  } finally { await new Promise(resolve => server.close(resolve)); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
