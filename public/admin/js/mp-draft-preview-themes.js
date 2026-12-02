(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.MPDraftPreviewThemes = factory();
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    var themes = [
        {
            id: 'morning-edition',
            name: '草莓课间',
            tagline: '课间手账',
            layoutStyle: 'stationery',
            paper: '#faf6f0',
            card: '#ffffff',
            soft: '#fdf0f3',
            mark: '#f3c1cf',
            border: '#eadfd8',
            ink: '#3a2d28',
            body: '#574943',
            muted: '#8a7b74',
            accent: '#d9587a',
            secondary: '#b8506d',
            gridTint: 'rgba(168, 140, 122, 0.085)',
            weatherBorder: '#eadfd8', weatherAccent: '#d9587a', weatherCard: '#ffffff',
            weatherMutedCard: 'rgba(255,255,255,.78)', weatherText: '#3a2d28', weatherMuted: '#8a7b74'
        },
        {
            id: 'club-noticeboard',
            name: '操场汽水',
            tagline: '青柠晴空',
            layoutStyle: 'gazette',
            paper: '#f5f9f6',
            card: '#ffffff',
            soft: '#ebf5ef',
            mark: '#b8dfc9',
            border: '#d7e6dc',
            ink: '#22382f',
            body: '#3e534b',
            muted: '#6c8077',
            accent: '#2b7a5b',
            secondary: '#376c7e',
            gridTint: 'rgba(92, 136, 114, 0.075)',
            weatherBorder: '#d7e6dc', weatherAccent: '#2b7a5b', weatherCard: '#ffffff',
            weatherMutedCard: 'rgba(255,255,255,.76)', weatherText: '#22382f', weatherMuted: '#6c8077'
        },
        {
            id: 'library-bookmark',
            name: '放学唱片',
            tagline: '落日书签',
            layoutStyle: 'editorial',
            paper: '#f9f4ef',
            card: '#fffdfa',
            soft: '#f5ebe7',
            mark: '#e4c2b8',
            border: '#e7d9d1',
            ink: '#3b2b29',
            body: '#564642',
            muted: '#877670',
            accent: '#944a5e',
            secondary: '#765363',
            gridTint: '',
            weatherBorder: '#e7d9d1', weatherAccent: '#944a5e', weatherCard: '#fffdfa',
            weatherMutedCard: 'rgba(255,253,250,.76)', weatherText: '#3b2b29', weatherMuted: '#877670'
        },
        {
            id: 'field-notes',
            name: '操场天空',
            tagline: '晴风速记',
            layoutStyle: 'gazette',
            paper: '#f4f8fb',
            card: '#ffffff',
            soft: '#eaf3f9',
            mark: '#b5d6ea',
            border: '#d5e3ec',
            ink: '#213644',
            body: '#3c5260',
            muted: '#6b7e8a',
            accent: '#296c8e',
            secondary: '#3b7f9c',
            gridTint: 'rgba(90, 130, 160, 0.07)',
            weatherBorder: '#d5e3ec', weatherAccent: '#296c8e', weatherCard: '#ffffff',
            weatherMutedCard: 'rgba(255,255,255,.78)', weatherText: '#213644', weatherMuted: '#6b7e8a'
        },
        {
            id: 'evening-journal',
            name: '晚自习手账',
            tagline: '暮色灯下',
            layoutStyle: 'stationery',
            paper: '#f7f5f9',
            card: '#ffffff',
            soft: '#f1ecf6',
            mark: '#d6c8ea',
            border: '#e3dce9',
            ink: '#322b3d',
            body: '#4e4659',
            muted: '#7e7688',
            accent: '#6d548e',
            secondary: '#866389',
            gridTint: 'rgba(128, 114, 150, 0.075)',
            weatherBorder: '#e3dce9', weatherAccent: '#6d548e', weatherCard: '#ffffff',
            weatherMutedCard: 'rgba(255,255,255,.78)', weatherText: '#322b3d', weatherMuted: '#7e7688'
        },
        {
            id: 'rainy-letter',
            name: '雨天信笺',
            tagline: '檐下信纸',
            layoutStyle: 'editorial',
            paper: '#f4f6f9',
            card: '#ffffff',
            soft: '#ebf0f6',
            mark: '#c2d1e3',
            border: '#d9e0ea',
            ink: '#2a3545',
            body: '#465263',
            muted: '#737f8e',
            accent: '#4b688c',
            secondary: '#5e7696',
            gridTint: '',
            weatherBorder: '#d9e0ea', weatherAccent: '#4b688c', weatherCard: '#ffffff',
            weatherMutedCard: 'rgba(255,255,255,.76)', weatherText: '#2a3545', weatherMuted: '#737f8e'
        },
        {
            id: 'campus-lab',
            name: '实验室周报',
            tagline: '方格实验',
            layoutStyle: 'gazette',
            paper: '#f4f9f7',
            card: '#ffffff',
            soft: '#e8f4ef',
            mark: '#b2d9cb',
            border: '#d3e4dc',
            ink: '#203b37',
            body: '#3b5652',
            muted: '#69807c',
            accent: '#28756d',
            secondary: '#3c857c',
            gridTint: 'rgba(72, 136, 126, 0.085)',
            weatherBorder: '#d3e4dc', weatherAccent: '#28756d', weatherCard: '#ffffff',
            weatherMutedCard: 'rgba(255,255,255,.76)', weatherText: '#203b37', weatherMuted: '#69807c'
        },
        {
            id: 'yearbook',
            name: '毕业纪念册',
            tagline: '岁月留影',
            layoutStyle: 'editorial',
            paper: '#faf6f1',
            card: '#fffdfa',
            soft: '#f4ece3',
            mark: '#e2c9b3',
            border: '#e5d8cb',
            ink: '#3e2f27',
            body: '#58483f',
            muted: '#88766c',
            accent: '#8d5b45',
            secondary: '#a06f58',
            gridTint: '',
            weatherBorder: '#e5d8cb', weatherAccent: '#8d5b45', weatherCard: '#fffdfa',
            weatherMutedCard: 'rgba(255,253,250,.76)', weatherText: '#3e2f27', weatherMuted: '#88766c'
        },
        {
            id: 'cherry-mailbox',
            name: '樱花信箱',
            tagline: '浅粉邮筒',
            layoutStyle: 'stationery',
            paper: '#fdf5f7',
            card: '#ffffff',
            soft: '#faebf0',
            mark: '#f0bfd0',
            border: '#edd8df',
            ink: '#3f2932',
            body: '#5a434d',
            muted: '#8a727c',
            accent: '#c75179',
            secondary: '#b3617e',
            gridTint: 'rgba(195, 130, 152, 0.075)',
            weatherBorder: '#edd8df', weatherAccent: '#c75179', weatherCard: '#ffffff',
            weatherMutedCard: 'rgba(255,255,255,.78)', weatherText: '#3f2932', weatherMuted: '#8a727c'
        },
        {
            id: 'blue-screening',
            name: '蓝调放映室',
            tagline: '胶片晚场',
            layoutStyle: 'editorial',
            paper: '#f3f6fb',
            card: '#ffffff',
            soft: '#e8eff8',
            mark: '#b8cce7',
            border: '#d5dfed',
            ink: '#243147',
            body: '#414f66',
            muted: '#6f7c91',
            accent: '#355c96',
            secondary: '#4c71a8',
            gridTint: '',
            weatherBorder: '#d5dfed', weatherAccent: '#355c96', weatherCard: '#ffffff',
            weatherMutedCard: 'rgba(255,255,255,.78)', weatherText: '#243147', weatherMuted: '#6f7c91'
        },
        {
            id: 'cream-zine',
            name: '奶油社刊',
            tagline: '暖糖月刊',
            layoutStyle: 'stationery',
            paper: '#fbf7ef',
            card: '#fffefc',
            soft: '#f7efe1',
            mark: '#e9cca4',
            border: '#e9decb',
            ink: '#403125',
            body: '#5a4a3d',
            muted: '#8a786a',
            accent: '#9a6337',
            secondary: '#b27a4d',
            gridTint: 'rgba(170, 140, 102, 0.08)',
            weatherBorder: '#e9decb', weatherAccent: '#9a6337', weatherCard: '#fffefc',
            weatherMutedCard: 'rgba(255,254,252,.78)', weatherText: '#403125', weatherMuted: '#8a786a'
        },
        {
            id: 'blackboard-notes',
            name: '黑板手记',
            tagline: '粉笔板书',
            layoutStyle: 'gazette',
            paper: '#f6f8f4',
            card: '#ffffff',
            soft: '#ebf1e8',
            mark: '#bfd4b7',
            border: '#d9e3d5',
            ink: '#28392e',
            body: '#435549',
            muted: '#6f8074',
            accent: '#3b6c4e',
            secondary: '#528063',
            gridTint: 'rgba(92, 128, 104, 0.075)',
            weatherBorder: '#d9e3d5', weatherAccent: '#3b6c4e', weatherCard: '#ffffff',
            weatherMutedCard: 'rgba(255,255,255,.78)', weatherText: '#28392e', weatherMuted: '#6f8074'
        },
        {
            id: 'moon-radio',
            name: '月光电台',
            tagline: '夜航频率',
            layoutStyle: 'editorial',
            paper: '#f6f4fa',
            card: '#ffffff',
            soft: '#eee9f7',
            mark: '#cfc2e6',
            border: '#dfd9ea',
            ink: '#312942',
            body: '#4c445e',
            muted: '#7c738d',
            accent: '#634d8c',
            secondary: '#7d67a6',
            gridTint: '',
            weatherBorder: '#dfd9ea', weatherAccent: '#634d8c', weatherCard: '#ffffff',
            weatherMutedCard: 'rgba(255,255,255,.78)', weatherText: '#312942', weatherMuted: '#7c738d'
        }
    ];

    var autoThemeIds = ['morning-edition', 'club-noticeboard', 'library-bookmark'];
    var DAY_MS = 24 * 60 * 60 * 1000;
    var EPOCH = Date.UTC(2020, 0, 6);

    function chinaDateKey() {
        var parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
        var values = {};
        parts.forEach(function(part) { values[part.type] = part.value; });
        return values.year + '-' + values.month + '-' + values.day;
    }

    function normalizeDateKey(value) {
        var raw = String(value || '').trim();
        var match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (match) return match[1] + '-' + String(match[2]).padStart(2, '0') + '-' + String(match[3]).padStart(2, '0');
        match = raw.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日/);
        return match ? match[1] + '-' + String(match[2]).padStart(2, '0') + '-' + String(match[3]).padStart(2, '0') : '';
    }

    function getPeriodKey(column, value) {
        var dateKey = normalizeDateKey(value) || chinaDateKey();
        if (column === 'weekly') {
            var parts = dateKey.split('-').map(Number);
            var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
            var day = date.getUTCDay() || 7;
            date.setUTCDate(date.getUTCDate() - day + 1);
            dateKey = date.toISOString().slice(0, 10);
        }
        return (column || 'daily') + ':' + dateKey;
    }

    function periodNumber(periodKey) {
        var match = String(periodKey || '').match(/(\d{4})-(\d{2})-(\d{2})$/);
        if (!match) return 0;
        return Math.floor((Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) - EPOCH) / DAY_MS);
    }

    function selectForPeriod(column, periodKey, requestedId) {
        var manual = requestedId && themes.find(function(theme) { return theme.id === requestedId; });
        if (manual) return { id: manual.id, mode: 'manual', periodKey: periodKey };
        var period = periodNumber(periodKey);
        var offset = column === 'song' ? 1 : (column === 'weekly' ? 2 : 0);
        var index = ((period + offset) % autoThemeIds.length + autoThemeIds.length) % autoThemeIds.length;
        return { id: autoThemeIds[index], mode: 'auto', periodKey: periodKey };
    }

    themes.autoThemeIds = autoThemeIds.slice();
    themes.getPeriodKey = getPeriodKey;
    themes.selectForPeriod = selectForPeriod;
    themes.isThemeId = function(themeId) {
        return themes.some(function(theme) { return theme.id === themeId; });
    };
    return themes;
}));
