'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const routePath = path.join(__dirname, '..', 'routes', 'mp-draft.js');
const source = fs.readFileSync(routePath, 'utf8');
const { routeSource, functionSource } = require('./lib/source-sections');
const weeklyScheduleSource = routeSource(source, 'get', '/weekly-song-schedule');
const clientPath = path.join(__dirname, '..', 'frontend', 'admin', 'mp-draft.html');
const clientSource = `${fs.readFileSync(clientPath, 'utf8')}\n${fs.readFileSync(path.join(__dirname, '..', 'frontend', 'admin', 'js', 'mp-draft.js'), 'utf8')}\n${fs.readFileSync(path.join(__dirname, '..', 'frontend', 'admin', 'js', 'mp-draft-theme-visuals.js'), 'utf8')}\n${fs.readFileSync(path.join(__dirname, '..', 'frontend', 'admin', 'css', 'mp-draft-inline.css'), 'utf8')}\n${fs.readFileSync(path.join(__dirname, '..', 'frontend', 'admin', 'css', 'mp-draft.css'), 'utf8')}`;
const weatherServicePath = path.join(__dirname, '..', 'services', 'mp-draft.js');
const weatherServiceSource = fs.readFileSync(weatherServicePath, 'utf8');
const themes = require('../frontend/admin/js/mp-draft-preview-themes');
const edition = require('../frontend/admin/js/mp-draft-theme-visuals');
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const message = '时光不停向前，很多东西都会像过季短袖一样慢慢退场。'.repeat(3);
for (const theme of themes) {
  for (const channel of ['campus', 'music']) {
    const header = edition.header(theme, {}, esc, '测试刊头', undefined, channel);
    const article = edition.article(theme, header, '<p>示例正文</p>');
    assert.match(header, /^<section style="margin:0;width:100%;/);
    assert(!/margin:[^;"]*-\d+px/.test(header), '刊头不得依赖负边距');
    assert.match(article, /^<section style="max-width:640px;margin:0 auto;padding:0 0 34px;/);
    assert(article.endsWith(header + '<section style="padding:0 20px;"><p>示例正文</p></section></section>'));
    assert(edition.coverImage(article), '正文刊头仍应用于微信封面素材');
  }
  const recent = edition.recentSongs(theme, [{
    song_name: '过季短袖', artist: '黄明昊', to_whom: '每一个正在成长的校园学子', message,
    nickname: '<不应显示的名字>', is_anonymous: 1
  }], esc);
  for (const field of ['过季短袖', '黄明昊', '每一个正在成长的校园学子', message]) assert(recent.includes(field));
  assert(!recent.includes('不应显示的名字') && !/white-space:\s*nowrap|display:\s*flex|<table/i.test(recent));
  const forecast = edition.weather(theme, { city: '上海', temperature: '0°C', weather: '阴', wind: '东南风 13km/h' }, esc);
  assert(forecast.includes('0°C') && forecast.includes('东南风 13km/h'));
  assert(!forecast.includes('undefined') && !forecast.includes('湿度暂无'));
  const exam = edition.countdown(theme, { label: '春季考试', days: 48, dateLabel: '2027年1月9日', expected: true }, esc);
  for (const field of ['春季考试', '48', '2027年1月9日', '预计']) assert(exam.includes(field));
  const stars = edition.stars(theme, Array.from({ length: 5 }, (_, i) => ({ nickname: '同学' + i })), esc);
  for (let i = 0; i < 5; i++) assert(stars.includes('同学' + i));
  assert(edition.readingStats(theme, 2, 1, esc).includes('__MP_VISIBLE_TEXT_COUNT__'));
}
assert(!fs.readFileSync(clientPath, 'utf8').includes('family=Italianno'), '预览不得单独下载正文未提供的署名字体');
const autograph = edition.editorSignature('Jay', esc);
assert(autograph.includes('Italianno,Brush Script MT,Snell Roundhand,Segoe Script,cursive'));
assert(autograph.includes('>Jay</div>') && !/<(?:img|svg)\b/i.test(autograph));
const renderCampus = functionSource(fs.readFileSync(path.join(__dirname, '..', 'frontend/admin/js/mp-draft.js'), 'utf8'), 'buildPreviewHtmlFromData');
const mixedData = { dateInfo: {}, postData: [], songs: [{song_name: '点歌甲'}], dailySongs: [{song_name: '推荐乙'}], includeDailySong: true, weeklyRadioData: {songs: [{song_name: '点歌甲'}]}, weather: {temperature: '12°C'} };
const renderContext = { edition, getActivePreviewTheme: () => themes[0], escapeHtml: esc, currentAdminUser: null,
  renderSongByTpl: song => esc(song.song_name), buildNextWeekRadioSectionHtml: data => edition.weeklySongs(themes[0], data, esc), countVisibleText: html => html.length };
const renderMixed = require('node:vm').runInNewContext('(' + renderCampus + ')', renderContext);
const mixed = renderMixed(mixedData);
assert.equal(mixed.split('点歌甲').length, 2, '同一审核点歌只应显示一次');
assert(mixed.indexOf('推荐乙') < mixed.indexOf('点歌甲') && mixed.indexOf('点歌甲') < mixed.indexOf('课间手记'));
assert(renderMixed({ ...mixedData, weeklyRadioData: null }).includes('点歌甲'), '未附周歌单时仍显示最近点歌');
const letter = edition.paragraphs('致广播站：\r\n\r\n第一行 <试音>\nSecond line\n\n最后一段。', esc, themes[0]);
assert.equal((letter.match(/致广播站：/g) || []).length, 1);
assert(letter.includes('第一行 &lt;试音&gt;<br>Second line') && letter.includes('最后一段。'));
assert.equal(new Set(themes.slice(0, 3).map(theme => edition.get(theme).display)).size, 3);
const jayFooter = edition.footer(themes[0], {}, 'JAY', esc);
assert(jayFooter.indexOf('/images/gzh.jpg') < jayFooter.indexOf('— CURATED FOR YOU —'));
assert.equal((jayFooter.match(/from the desk of/g) || []).length, 1);
assert(jayFooter.includes('font-size:64px') && jayFooter.includes('>JAY</div>'));
assert(jayFooter.includes('VOL. ') && jayFooter.includes('transform:rotate(-8deg)'));
assert(edition.editorSignature('小叶 <Leaf>', esc).includes('小叶 &lt;Leaf&gt;'));
assert.equal(edition.editorSignature(' ', esc), '');
const { getCountdown } = require('../frontend/js/exam-countdown');
assert.strictEqual(getCountdown('auto', new Date('2027-01-09T08:59:59+08:00')).mode, 'spring');
assert.strictEqual(getCountdown('auto', new Date('2027-01-09T09:00:00+08:00')).mode, 'level');
assert.strictEqual(getCountdown('level', new Date('2027-01-09T09:00:00+08:00')).dateLabel, '2027年5月5日');
assert.strictEqual(getCountdown('auto', new Date('2027-05-05T09:00:00+08:00')).mode, 'gaokao');
assert.strictEqual(getCountdown('gaokao', new Date('2027-05-05T09:00:00+08:00')).expected, true);
assert.ok(clientSource.includes('function formatRichTextInline(text)'), '客户端正文必须集中处理加粗和斜体标记');
assert.ok(source.includes('function formatRichTextInline(text)'), '服务端正文必须集中处理加粗和斜体标记');
assert.ok(!clientSource.includes('同步后在此插入音乐卡片') && !source.includes('同步后在此插入音乐卡片'), '推歌模板不得再输出需要手动删除的自动替换提示');
assert.ok(weatherServiceSource.includes('translateWindDirection(c.winddir16Point)'), '英文风向必须在服务端转换为中文');

// 服务端生成的 article 在预览与草稿发送前使用同一个标准化入口。
assert.ok(source.includes('mpDraftService.normalizeDraftArticle(JSON.parse(JSON.stringify(article)))'), '同步前必须以服务端规则最终标准化');
assert.ok(!source.includes('校园故事站'), '旧栏目名不得继续出现在公众号模板');
assert.ok(clientSource.includes('一首歌的时间'), '推歌栏目名应与当前栏目命名一致');
assert.ok(source.includes("router.get('/weekly-song-schedule'"), '本周点歌单必须提供独立排期接口');
assert.ok(weeklyScheduleSource.includes("sr.status IN ('approved', 'played') AND sr.deleted_at IS NULL"), '本周点歌单只能读取已审核且未删除的点歌');
assert.ok(weeklyScheduleSource.includes('AND sr.approved_at >= ? AND sr.approved_at < ?'), '本周点歌单必须按目标自然周日期筛选');
assert.ok(!weeklyScheduleSource.includes('sd.is_active = 1') && !weeklyScheduleSource.includes('ts.is_active = 1'), '审核后关闭时段不能让已通过的点歌从周表漏掉');
assert.ok(!weeklyScheduleSource.includes('ts.effective_start_date'), '审核后调整时段生效日期不能让已通过的点歌从周表漏掉');
assert.ok(clientSource.includes('function generateWeeklySongSchedule('), '后台必须可以生成独立本周/下周点歌单');
assert.ok(clientSource.includes("generatedDailySongIds = [];"), '同步本周点歌单不能误改每日推歌发布状态');
assert.ok(clientSource.includes('审核通过歌单'), '本周点歌单必须使用独立的用户可见标题');
assert(edition.footer(themes[0], {}, '', esc).includes('src="/images/gzh.jpg?v=2026092802"'), '扫码入口应使用带版本的站内二维码');
assert.ok(source.includes('tasks.push({ original: originalSrc, upload: originalSrc })') && weatherServiceSource.includes('prepareWechatUpload(imageUrl, { publicPath: true') && weatherServiceSource.includes("source.startsWith('/') ? resolvePublicFile(source)"), '站内二维码同步时必须由服务端读取本地图片并上传微信素材');
assert.ok(clientSource.includes('function shouldSelectDailySongByDefault(song)'), '每日推歌候选必须集中定义默认勾选规则');
const songTemplateKeys = ['magazine', 'quote', 'letter', 'vinyl', 'player', 'postcard', 'cinema', 'record'];
const legacySongTemplateKeys = ['split', 'minimal', 'timeline', 'sticky'];
const songPeriodKey = 'daily:2026-11-23';
assert.strictEqual(new Set(Array.from({ length: 8 }, (_, day) => edition.songTemplateKey({}, 'daily:2026-11-' + (20 + day)))).size, 8, '跨期自动版式应轮换');
assert.strictEqual(edition.campusNotes(themes[0], {}, esc), '', '没有校历内容时不显示栏目标题');
for (const key of legacySongTemplateKeys) assert.strictEqual(edition.songTemplateKey({ _tpl: key }, songPeriodKey), key, '显式旧版式必须继续生效：' + key);
assert.ok(!clientSource.includes('function songTemplateForIssue(') && !clientSource.includes('var SONG_TPL_KEYS ='), '推歌版式键只能由共享解析器维护');
assert.ok(source.includes("generateEditionDailySongs(theme, dailySongs, previewThemes.getPeriodKey('daily', dateInfo.date))"), '服务端每日推歌必须按同一期次选择稳定版式');
const fullSong = { song_name: '很长的歌名', artist: '歌手甲', intro: '完整简介', lyrics: '第一句歌词\n第二句歌词', to_whom: '送给：收件人乙', message: '完整寄语', submitter: '推荐人丙' };
for (const key of songTemplateKeys.concat(legacySongTemplateKeys)) {
  const rendered = edition.dailySongTitle(themes[0], fullSong, 0, key, esc) + edition.dailySongStory(themes[0], fullSong, 0, key, esc, value => '<p>' + esc(value) + '</p>');
  for (const field of ['很长的歌名', '歌手甲', '完整简介', '第一句歌词', '第二句歌词', '收件人乙', '完整寄语', '推荐人丙']) assert.ok(rendered.includes(field), key + ' 不得遗漏歌曲字段：' + field);
}
assert.ok(clientSource.includes("song.status !== 'published'"), '已发布但可复用的歌曲默认不得勾选');
assert.ok(clientSource.includes('song._selected = false;'), '同步后本地候选必须立即取消已发布歌曲的勾选');
const selectorRenderer = require('./lib/source-sections').functionSource(fs.readFileSync(path.join(__dirname, '..', 'frontend', 'admin', 'js', 'mp-draft.js'), 'utf8'), 'renderDailySongSelector');
assert.ok(selectorRenderer.includes("var html = '';") && selectorRenderer.includes("html += '<div class=\"daily-song-item\">';") && selectorRenderer.includes('listEl.innerHTML = html;'), '候选曲列表应直接在既有列表容器中渲染歌曲项');
assert.ok(clientSource.includes('#dailySongSelector #dailySongList.daily-song-list'), '候选列表必须以足够高的选择器优先级清除旧版容器样式');
assert.ok(!clientSource.includes('dailySongList" class="daily-song-list" style="max-height:300px;overflow-y:auto;background:#fff'), '候选列表初始结构不得保留白底嵌套卡片');
assert.ok(clientSource.includes('daily-song-item-badges'), '候选状态标签必须有独立容器，避免挤占编辑按钮网格');
assert.ok(clientSource.includes('grid-template-areas:'), '候选卡片头部必须明确各元素网格区域，避免编辑按钮拉伸覆盖整行');
assert.ok(!clientSource.includes('". badges badges"'), '候选状态标签不得再占用独立网格行而把每首歌曲异常撑高');
assert.ok(clientSource.includes('grid-template-columns: 20px minmax(0, 1fr) 96px !important;'), '桌面候选项必须为编辑按钮保留固定右侧列');
assert.ok(clientSource.includes('width: 96px !important;'), '桌面编辑按钮必须固定宽度，避免形成向左倾斜的按钮列');
const renderedList = { innerHTML: '' };
const rendererContext = require('vm').createContext({
  selectedDailySongs: [{ song_name: '歌曲甲' }, { song_name: '歌曲乙' }],
  document: { getElementById: id => id === 'dailySongList' ? renderedList : null },
  escapeHtml: value => String(value), SONG_TPL_KEYS: [], SONG_TPL_NAMES: {}
});
require('vm').runInContext(selectorRenderer + '\nrenderDailySongSelector();', rendererContext);
let depth = 0;
let itemCount = 0;
for (const match of renderedList.innerHTML.matchAll(/<div\b[^>]*>|<\/div>/g)) {
  if (match[0].startsWith('</')) { depth--; assert(depth >= 0, '歌曲项不得多余闭合'); }
  else {
    if (match[0] === '<div class="daily-song-item">') {
      assert.strictEqual(depth, 0, '后续歌曲不得嵌套进前一首');
      itemCount++;
    }
    depth++;
  }
}
assert.strictEqual(depth, 0, '每首候选项必须闭合');
assert.strictEqual(itemCount, 2, '两首候选歌曲必须分别渲染');
assert.ok(clientSource.includes("apiFetch('/api/mp/cover-prompt'"), '推送页封面提示词必须走 /api/mp/，避免被后台路径防火墙拦截');
assert.ok(source.includes("router.post('/cover-prompt', requirePermission('songs:review')"), '公众号推送路由必须提供受权限保护的封面提示词入口');
assert.ok(source.indexOf("router.post('/cover-prompt'") > source.indexOf('router.use(auth, isStaff, superAdminOnly);'), '封面提示词接口必须在统一鉴权后注册，令牌才能写入 req.user');
assert.ok(clientSource.includes('window.switchTab = switchTab;'), '内联页签按钮必须能从 window 找到 switchTab');
assert.ok(clientSource.includes('window.openDailySongTab = openDailySongTab;'), '内联每日推歌入口必须能从 window 找到 openDailySongTab');
assert.ok(clientSource.includes('max-height: min(460px, calc(100vh - 180px));') && clientSource.includes('overflow-y: auto;'), '扩展版式菜单后必须限制高度并允许滚动，避免手机端越界');
assert.ok(clientSource.includes('max-height: min(460px, calc(100dvh - 180px));'), '版式菜单必须跟随手机浏览器动态视口高度');
assert.ok(clientSource.includes('body.admin-mp-page input,') && clientSource.includes('font-size: 16px !important;'), '手机端公众号表单必须避免 iOS 聚焦时自动放大');
assert.ok(clientSource.includes('[data-theme="dark"] body.admin-mp-page .preview-theme-menu') && clientSource.includes('[data-theme="dark"] body.admin-mp-page #dailySongSelector'), '公众号版式菜单和推歌选择区必须适配深色模式');
assert.ok((clientSource.match(/min-height: 44px;/g) || []).length >= 3, '手机端关键返回、版式和预览操作必须提供足够触控高度');
assert.ok(/\/admin\/js\/mp-draft\.js\?v=\d+/.test(clientSource) && /\/admin\/js\/mp-draft-utils\.js\?v=\d+/.test(clientSource), '公众号后台静态资源必须带发布版本，避免浏览器继续使用旧脚本');

console.log('[mp-draft-layout] 通过：各主题正文、长点歌留言、倒计时与后台选择器检查通过');
