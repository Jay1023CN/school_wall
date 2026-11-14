'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const routePath = path.join(__dirname, '..', 'routes', 'mp-draft.js');
const source = fs.readFileSync(routePath, 'utf8');
const { routeSource, conditionalSource } = require('./lib/source-sections');
const weeklyScheduleSource = routeSource(source, 'get', '/weekly-song-schedule');
const clientPath = path.join(__dirname, '..', 'frontend', 'admin', 'mp-draft.html');
const clientSource = `${fs.readFileSync(clientPath, 'utf8')}\n${fs.readFileSync(path.join(__dirname, '..', 'frontend', 'admin', 'js', 'mp-draft.js'), 'utf8')}\n${fs.readFileSync(path.join(__dirname, '..', 'frontend', 'admin', 'js', 'mp-draft-theme-visuals.js'), 'utf8')}\n${fs.readFileSync(path.join(__dirname, '..', 'frontend', 'admin', 'css', 'mp-draft-inline.css'), 'utf8')}\n${fs.readFileSync(path.join(__dirname, '..', 'frontend', 'admin', 'css', 'mp-draft.css'), 'utf8')}`;
const weatherServicePath = path.join(__dirname, '..', 'services', 'mp-draft.js');
const weatherServiceSource = fs.readFileSync(weatherServicePath, 'utf8');
const weeklyBuilderStart = clientSource.indexOf('function buildWeeklySongScheduleHtml(data)');
const weeklyBuilderEnd = clientSource.indexOf('\n        async function generateWeeklySongSchedule', weeklyBuilderStart);
const weeklyBuilder = clientSource.slice(weeklyBuilderStart, weeklyBuilderEnd);
// 微信客户端不稳定支持 flex；天气卡固定为 48% + 4% 间距 + 48%，避免列宽与 padding 叠加。
assert.ok(source.includes('table-layout:fixed;border-collapse:collapse'), '天气表格必须使用固定布局');
assert.ok(source.includes('width="48%" style="width:48% !important;vertical-align:top;text-align:center;padding:0;overflow:hidden;"'), '服务端天气两列必须无单元格内边距并保留固定宽度');
assert.ok(source.includes('width="4%" style="width:4% !important;padding:0;font-size:0;line-height:0;"'), '服务端天气列间距必须独立占位，不能挤宽两列');
assert.ok(source.includes('role="presentation" width="100%"'), '天气表格必须保留语义无障碍标记');
assert.ok(source.includes('明日预报暂未更新'), '无明日数据也必须保持第二列');
assert.ok(clientSource.includes('function buildWechatWeatherCardHtml(weather, previewTheme)'), '客户端天气必须集中使用微信兼容卡片生成器');
assert.ok((clientSource.match(/buildWechatWeatherCardHtml\(weather, previewTheme\)/g) || []).length >= 3, '首次生成与主题重渲都必须复用同一套天气卡片');
assert.ok(clientSource.includes('style="width:50%;vertical-align:top;overflow-wrap:break-word;'), '客户端天气今日列必须使用固定等宽布局并避免列宽溢出');
assert.ok(clientSource.includes('function buildWechatTextStatsHtml(readMinutes, postCount)'), '客户端统计栏必须集中使用微信兼容布局生成器');
assert.ok((clientSource.match(/buildWechatTextStatsHtml\(readMinutes, postData\.length\)/g) || []).length >= 2, '客户端预览和实际同步正文的统计栏都必须复用同一套布局');
assert.ok(clientSource.includes("width:' + (100 / items.length) + '%;padding:10px 4px;vertical-align:top;"), '统计栏必须使用固定等宽布局并避免列宽溢出');
const gaokaoSource = conditionalSource(source, 'includeGaokao === true');
const gaokaoClient = clientSource.slice(clientSource.indexOf('function buildWechatGaokaoCountdownHtml()'), clientSource.indexOf('function buildWechatWeeklyStarHtml'));
for (const [label, builder] of [['服务端', gaokaoSource], ['后台预览与同步', gaokaoClient]]) {
  if (label === '后台预览与同步' && builder.includes('MpDraftThemeVisuals.countdown')) {
    assert.ok(clientSource.includes('function countdown(theme, days, percent, esc)'), '后台倒计时必须使用统一的主题渲染器');
    continue;
  }
  assert.ok(builder.includes('max-width:100%;table-layout:fixed;border-collapse:collapse'), `${label}高考倒计时外框必须锁在手机宽度内`);
  assert.ok(builder.includes('width="48%"') && builder.includes('width="4%"') && (builder.match(/width="48%"/g) || []).length >= 2, `${label}高考倒计时必须使用 48% + 4% 间距 + 48% 固定列，避免微信端单元格边距撑宽`);
}
assert.ok(clientSource.includes("var details = [item.wind ? '风向风力 ' + item.wind : '', item.humidity ? '湿度 ' + item.humidity : ''].filter(Boolean)"), '天气信息行必须使用统一的空值处理，不能显示暂无占位文案');
assert.ok(!clientSource.includes('风况暂无') && !clientSource.includes('湿度暂无') && !source.includes('风况暂无') && !source.includes('湿度暂无'), '天气卡片不得显示风况暂无或湿度暂无');
assert.ok(clientSource.includes('function buildWechatWeeklyStarHtml(weeklyStar)'), '客户端每周之星必须集中使用微信兼容卡片生成器');
assert.ok(clientSource.includes('for (var i = 0; i < list.length; i += m.columns)') && clientSource.includes('Math.min(i + m.columns, list.length)'), '每周之星超过列数必须分行，不能继续横向撑宽');
assert.ok(clientSource.includes("<td style=\"width:50%;padding:14px 8px;vertical-align:top;text-align:' + v.align"), '每周之星卡片必须使用固定等宽列并避免溢出');
assert.ok((clientSource.match(/buildWechatWeeklyStarHtml\(weeklyStar\)/g) || []).length >= 3, '首次生成与主题重渲都必须复用同一套每周之星布局');
assert.ok(clientSource.includes("function songList(theme, songs, weekly, esc)") && clientSource.includes('font-weight:700;line-height:1.7;'), '推歌标题必须使用统一主题色并保持清晰层级');
assert.ok(clientSource.includes('function formatRichTextInline(text)'), '客户端正文必须集中处理加粗和斜体标记');
assert.ok(source.includes('function formatRichTextInline(text)'), '服务端正文必须集中处理加粗和斜体标记');
assert.ok(!clientSource.includes('同步后在此插入音乐卡片') && !source.includes('同步后在此插入音乐卡片'), '推歌模板不得再输出需要手动删除的自动替换提示');
assert.ok(weatherServiceSource.includes('translateWindDirection(c.winddir16Point)'), '英文风向必须在服务端转换为中文');

// 服务端生成的 article 在预览与草稿发送前使用同一个标准化入口。
assert.ok(source.includes('generateCardHTML(posts, weather, hitokoto, dateInfo, stats, categories, songReq, todayHistory, weeklyStar, commentsByPost, includeGaokao, dailySongs, includeDailySongs, titleInfo.title)'), '合集正文必须接收同一 article 标题');
assert.ok(source.includes('mpDraftService.normalizeDraftArticle(JSON.parse(JSON.stringify(article)))'), '同步前必须以服务端规则最终标准化');
assert.ok(!source.includes('校园故事站'), '旧栏目名不得继续出现在公众号模板');
assert.ok(source.includes('一首歌的时间'), '推歌栏目名应与当前栏目命名一致');
assert.ok(source.includes("router.get('/weekly-song-schedule'"), '本周点歌单必须提供独立排期接口');
assert.ok(weeklyScheduleSource.includes("sr.status IN ('approved', 'played') AND sr.deleted_at IS NULL"), '本周点歌单只能读取已审核且未删除的点歌');
assert.ok(weeklyScheduleSource.includes('AND sr.approved_at >= ? AND sr.approved_at < ?'), '本周点歌单必须按目标自然周日期筛选');
assert.ok(!weeklyScheduleSource.includes('sd.is_active = 1') && !weeklyScheduleSource.includes('ts.is_active = 1'), '审核后关闭时段不能让已通过的点歌从周表漏掉');
assert.ok(!weeklyScheduleSource.includes('ts.effective_start_date'), '审核后调整时段生效日期不能让已通过的点歌从周表漏掉');
assert.ok(clientSource.includes('function generateWeeklySongSchedule('), '后台必须可以生成独立本周/下周点歌单');
assert.ok(clientSource.includes("generatedDailySongIds = [];"), '同步本周点歌单不能误改每日推歌发布状态');
assert.ok(clientSource.includes('本周审核通过歌单'), '本周点歌单必须使用独立的用户可见标题');
assert.ok(clientSource.includes('style="width:100%;border-collapse:collapse;background:#ffffff;border:1px solid #dce8ef'), '本周点歌单的歌曲行必须使用公众号兼容表格布局');
assert.ok(weeklyBuilder.includes('width:100%;max-width:100%;box-sizing:border-box') && weeklyBuilder.includes('width="49"') && weeklyBuilder.includes('table-layout:fixed'), '点歌单顶部装饰和外框必须约束在手机视口内');
assert.ok(weeklyBuilder.includes('src="/images/gzh.jpg?v=2026092802"') && !weeklyBuilder.includes('src="https://campus.example.com/images/gzh.jpg"'), '点歌单二维码必须使用带版本的站内资源，避免依赖公网图片下载和旧缓存');
assert.ok(source.includes('tasks.push({ original: originalSrc, upload: originalSrc })') && weatherServiceSource.includes('prepareWechatUpload(imageUrl, { publicPath: true') && weatherServiceSource.includes("source.startsWith('/') ? resolvePublicFile(source)"), '站内二维码同步时必须由服务端读取本地图片并上传微信素材');
assert.ok(clientSource.includes('function shouldSelectDailySongByDefault(song)'), '每日推歌候选必须集中定义默认勾选规则');
assert.ok(clientSource.includes("var SONG_TPL_KEYS = ['magazine','quote','letter','vinyl','player','postcard','cinema','record'];"), '随机推歌卡片只使用版式稳定的模板');
assert.ok(clientSource.includes("var allTplKeys = ['magazine','quote','letter','vinyl','player','postcard','cinema','record'];"), '公众号正文随机模板须与预览中的稳定模板保持一致');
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

console.log('[mp-draft-layout] 通过：天气横排、正文标题一致性和栏目替换静态检查均符合预期');
