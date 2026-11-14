/* 概览展示层：图表只接收服务端聚合数据。 */
window.AdminOverview = (function () {
    'use strict';
    function chart(key, values, bars) {
        const host = document.getElementById('chart-' + key);
        if (!host) return;
        const numbers = values.map(value => Math.max(0, Number(value) || 0));
        const max = Math.max(1, ...numbers);
        const points = numbers.map((value, index) => [8 + index * 36, 73 - value / max * 57]);
        const line = points.map(point => point.join(',')).join(' ');
        const marks = bars ? points.map((point, index) => '<rect x="' + (point[0] - 4) + '" y="' + point[1] + '" width="8" height="' + (74 - point[1]) + '" rx="4" fill="currentColor" opacity=".55"/>').join('')
            : '<polygon points="8,80 ' + line + ' 224,80" fill="url(#chart-fill-' + key + ')"/><polyline points="' + line + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' + points.map(point => '<circle cx="' + point[0] + '" cy="' + point[1] + '" r="3" fill="currentColor"/>').join('');
        host.innerHTML = '<svg viewBox="0 0 232 86" role="img" aria-label="最近七日，从六天前到今天的数量：' + numbers.join('、') + '"><defs><linearGradient id="chart-fill-' + key + '" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>' + marks + '</svg>';
    }
    function renderTrends(data) {
        [['users','users'], ['posts','posts'], ['today','posts'], ['songs','songs'], ['views','views']].forEach(([key, source]) => {
            if (!Array.isArray(data[source]) || data[source].length !== 7) return;
            const values = data[source];
            chart(key, values, key === 'today');
            const insight = document.getElementById('insight-' + key);
            if (key === 'songs') insight.textContent = '今日提交待审 ' + values[6] + ' 首';
            else if (key === 'users' || key === 'posts') insight.textContent = '近7日新增 ' + values.reduce((a,b) => a + (Number(b) || 0), 0);
            else {
                const delta = values[6] - values[5];
                insight.textContent = delta === 0 ? '与昨日持平' : '较昨日 ' + (delta > 0 ? '+' : '') + delta;
            }
        });
    }
    function trendsError() {
        document.querySelectorAll('#panel-overview .stat-chart').forEach(el => { el.innerHTML = '<span class="chart-status">趋势暂不可用</span>'; });
        document.querySelectorAll('#panel-overview .stat-insight').forEach(el => { el.textContent = '暂无趋势数据'; });
    }
    function empty(kind) {
        const label = kind === 'posts' ? '帖子' : '点歌';
        if (kind === 'mp-posts') return '<div class="admin-empty overview-empty"><img src="/admin/images/overview-empty.svg" alt="" width="290" height="210"><strong>暂无可推送帖子</strong><p>最近 24 小时没有可选推送的公开帖子</p></div>';
        return '<div class="admin-empty overview-empty"><img src="/admin/images/overview-empty.svg" alt="" width="290" height="210"><strong>暂无待审核' + label + '</strong><p>当前没有需要审核的' + label + '</p></div>';
    }
    function error(kind) {
        return '<div class="overview-state">暂时无法加载待办<button class="overview-more" type="button" data-admin-action="overview-retry">重新加载</button></div>';
    }
    return { renderTrends, trendsError, empty, error };
})();
