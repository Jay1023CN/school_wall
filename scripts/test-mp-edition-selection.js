'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const themes = require('../frontend/admin/js/mp-draft-preview-themes');
const edition = require('../frontend/admin/js/mp-draft-theme-visuals');
const { getChinaDayOfWeek } = require('../services/date');

(async function main() {
  assert.deepStrictEqual(themes.autoThemeIds, ['morning-edition', 'club-noticeboard', 'library-bookmark']);
  assert.strictEqual(themes.length, 13);

  const daily = themes.selectForPeriod('daily', themes.getPeriodKey('daily', '2026-11-23'));
  const sameDaily = themes.selectForPeriod('daily', themes.getPeriodKey('daily', '2026-11-23'));
  assert.deepStrictEqual(daily, sameDaily);
  assert.strictEqual(themes.getPeriodKey('daily', '2026年11月23日'), 'daily:2026-11-23');
  assert.strictEqual(themes.selectForPeriod('song', 'song:2026-11-23').id, 'morning-edition');
  assert.strictEqual(themes.selectForPeriod('weekly', 'weekly:2026-11-23').id, 'club-noticeboard');
  assert.strictEqual(themes.selectForPeriod('daily', 'daily:2026-11-23', 'moon-radio').id, 'moon-radio');
  assert.strictEqual(themes.selectForPeriod('daily', 'daily:2026-11-23', 'moon-radio').mode, 'manual');
  assert.strictEqual(themes.getPeriodKey('weekly', '2026-11-26'), 'weekly:2026-11-23');

  const route = fs.readFileSync(path.join(__dirname, '..', 'routes', 'mp-draft.js'), 'utf8');
  const helperStart = route.indexOf('function isValidEditionPeriodKey(');
  const helperEnd = route.indexOf('\nfunction normalizeWeeklyPeriod', helperStart);
  const context = { previewThemes: themes, serverTheme: themes[0], edition, getChinaDayOfWeek };
  vm.runInNewContext(route.slice(helperStart, helperEnd), context);

  let query;
  const historyPool = { execute: async (sql, params) => {
      query = { sql, params };
      return [[{ theme_id: 'moon-radio', period_key: 'daily:2026-11-22' }]];
  } };
  const next = await context.resolveEditionSelectionForRequest('daily', '2026-11-23', null, historyPool);
  assert.strictEqual(next.id, 'morning-edition', '跳日应取最近发行系列的下一套');
  assert(query.sql.includes('JSON_EXTRACT(payload, \'$.edition.themeId\')'));
  assert(query.sql.includes("status IN ('done', 'draft_created', 'mark_failed')"));
  assert.deepStrictEqual(Array.from(query.params), ['daily', 'daily:2026-11-23']);

  const samePeriod = await context.resolveEditionSelectionForRequest('daily', '2026-11-23', null, {
      execute: async () => [[{ theme_id: 'moon-radio', period_key: 'daily:2026-11-23' }]]
  });
  assert.strictEqual(samePeriod.id, 'moon-radio', '同期重新打开应复用已发行主题');
  const override = await context.resolveEditionSelectionForRequest('daily', '2026-11-23', 'field-notes', historyPool);
  assert.strictEqual(override.id, 'field-notes');
  assert.strictEqual(override.autoId, next.id, '恢复自动应返回已按上期记录选出的主题');
  assert.strictEqual(context.isValidEditionPeriodKey('weekly', 'weekly:2026-11-23'), true);
  assert.strictEqual(context.isValidEditionPeriodKey('weekly', 'weekly:2026-11-24'), false);
  assert.strictEqual(context.isValidEditionPeriodKey('daily', 'weekly:2026-11-23'), false);
  console.log('[mp-edition-selection] 通过：三栏期次轮换、手选覆盖、历史稿稳定复用契约通过');
})().catch(error => { console.error(error); process.exitCode = 1; });
