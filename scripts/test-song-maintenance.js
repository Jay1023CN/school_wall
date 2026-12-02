'use strict';

const assert = require('assert');
const { createSongMaintenance } = require('../services/song-maintenance');
const { createSongMaintenanceRepository } = require('../repositories/song-maintenance');
const { parseBoundedPositiveInt } = require('../services/number-utils');
const { getChinaDate, getChinaJsDayOfWeek, getChinaTime } = require('../services/date');

async function main() {
  const fixedNow = new Date('2026-09-30T16:00:00Z');
  const logs = [];
  const logger = { log() {}, error(...parts) { logs.push(parts); } };
  const calls = [];
  let hasExpired = true;
  let dates = [
    { slot_id: 1, play_date: '2026-10-17', max_songs: 20, manual_override: 0 },
    { slot_id: 2, play_date: '2026-10-16', max_songs: 99, manual_override: 1 },
    { slot_id: 2, play_date: '2026-10-15', max_songs: 7, manual_override: 0 }
  ];
  let failure = false;
  let slots = [
    { id: 1, weekdays: '1,3', effective_start_date: '2026-10-02', max_songs: 5 },
    { id: 2, weekdays: '', max_songs: null }
  ];
  const db = { async execute(sql, params = []) {
    calls.push({ sql, params });
    if (failure) throw new Error('Fixture database failed');
    if (sql.includes('FROM time_slots WHERE')) {
      return [slots.map(slot => ({ ...slot, has_expired_dates: Number(hasExpired) }))];
    }
    if (sql.includes('SELECT slot_id, max_songs')) return [dates];
    return [{ affectedRows: 1 }];
  } };
  const maintenance = createSongMaintenance({ repository: createSongMaintenanceRepository(db),
    now: () => fixedNow, logger });

  const first = maintenance.ensureFutureDates();
  assert.equal(maintenance.ensureFutureDates(), first, 'Concurrent date maintenance must share one task');
  assert.equal(await first, true);
  const inserted = calls.filter(call => call.sql.startsWith('INSERT IGNORE'));
  const rows = inserted.flatMap(call => {
    const rows = []; for (let i = 0; i < call.params.length; i += 3) rows.push(call.params.slice(i, i + 3)); return rows;
  });
  const firstSlot = rows.filter(row => row[0] === 1);
  assert.equal(firstSlot.length, 4);
  assert(firstSlot.every(row => row[1] >= '2026-10-02' && [1, 3].includes(getChinaJsDayOfWeek(row[1])) && row[2] === 5));
  const secondSlot = rows.filter(row => row[0] === 2);
  assert.equal(secondSlot.length, 14);
  assert(secondSlot.every(row => row[2] === 7), 'One-day overrides must not become recurring capacity');
  assert.deepEqual(calls.find(call => call.sql.startsWith('DELETE FROM slot_dates')).params, ['2026-10-01']);
  const prune = calls.find(call => call.sql.startsWith('DELETE sd'));
  assert.deepEqual(prune.params, ['2026-10-15']);
  assert(prune.sql.includes('"pending","approved"') && prune.sql.includes('sr.id IS NULL'));

  calls.length = 0;
  assert.deepEqual(await Promise.all([maintenance.markDueApprovedSongsAsPlayed(), maintenance.markDueApprovedSongsAsPlayed()]), [0, 0]);
  await maintenance.drain();
  assert.equal(calls.length, 0, '预约时间经过后不能自动写入已播放状态');
  hasExpired = false;
  dates = rows.map(([slot_id, play_date, max_songs]) => ({ slot_id, play_date, max_songs, manual_override: 0 }))
    .sort((a, b) => b.play_date.localeCompare(a.play_date));
  dates[0].manual_override = 1;
  dates[0].is_active = 0;
  assert.equal(await maintenance.ensureFutureDates(), true);
  assert.equal(calls.length, 2);
  assert(calls.every(call => call.sql.startsWith('SELECT')), '已补齐的日期，包括停用和单日例外，只读取');

  calls.length = 0;
  dates = dates.filter(date => !(date.slot_id === 2 && date.play_date === '2026-10-01'));
  delete slots[1].max_songs;
  assert.equal(await maintenance.ensureFutureDates(), true);
  const writes = calls.filter(call => !call.sql.startsWith('SELECT'));
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].params, [2, '2026-10-01', 7], '旧库缺少时段容量时沿用最近的常规容量，仅补缺失日期');
  dates = [];
  calls.length = 0;
  slots = Array.from({ length: 100 }, (_, index) => ({ id: index + 1, weekdays: '', max_songs: 10 }));
  await maintenance.ensureFutureDates();
  const batches = calls.filter(call => call.sql.startsWith('INSERT IGNORE'));
  assert.equal(batches.length, 7);
  assert(batches.every(batch => batch.params.length === 600));
  failure = true;
  assert.equal(await maintenance.ensureFutureDates(), false);
  assert.equal(await maintenance.markDueApprovedSongsAsPlayed(), 0);
  assert(logs.length >= 1);
  for (const invalid of [0, -1, 'abc', '1.5', Number.MAX_SAFE_INTEGER + 1]) assert.equal(parseBoundedPositiveInt(invalid, 3, 100), 3);
  assert.equal(parseBoundedPositiveInt('999', 3, 100), 100);
  assert.equal(getChinaDate(0, fixedNow), '2026-10-01');
  assert.equal(getChinaTime(fixedNow), '00:00:00');
  console.log('[song-maintenance] 通过：中国日期、周期与生效日、容量来源、批量写入、旧库兼容、并发去重及条件通知');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
