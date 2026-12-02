(function(root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.MpDraftThemeVisuals = api;
}(typeof self !== 'undefined' ? self : this, function() {
    'use strict';

    var sans = 'PingFang SC,Microsoft YaHei,Noto Sans CJK SC,-apple-system,BlinkMacSystemFont,sans-serif';
    var rounded = 'Yuanti SC,' + sans;
    var songti = 'Georgia,Songti SC,STSong,Noto Serif CJK SC,SimSun,serif';
    var pen = 'Kaiti SC,STKaiti,KaiTi,' + songti;
    var autoThemeIds = ['morning-edition', 'club-noticeboard', 'library-bookmark'];
    var designs = {
        strawberry: {
            ink: '#3a2d28', body: '#574943', accent: '#d9587a', secondary: '#b8506d',
            paper: '#faf6f0', card: '#ffffff', muted: '#8a7b74',
            soft: '#fdf0f3', mark: '#f3c1cf', border: '#eadfd8', align: 'left',
            display: rounded, campus: 'classroom-radio', music: 'music-tape', alt: '戴耳机的草莓兔在课桌上听广播'
        },
        track: {
            ink: '#22382f', body: '#3e534b', accent: '#2b7a5b', secondary: '#376c7e',
            paper: '#f5f9f6', card: '#ffffff', muted: '#6c8077',
            soft: '#ebf5ef', mark: '#b8dfc9', border: '#d7e6dc', align: 'left',
            display: sans, campus: 'track-meet', music: 'music-disc', alt: '薄荷绿操场上的校园运动会'
        },
        record: {
            ink: '#3b2b29', body: '#564642', accent: '#944a5e', secondary: '#765363',
            paper: '#f9f4ef', card: '#fffdfa', muted: '#877670',
            soft: '#f5ebe7', mark: '#e4c2b8', border: '#e7d9d1', align: 'center',
            display: songti, campus: 'record-club', music: 'music-score', alt: '黄昏时分的校园唱片社'
        }
    };
    var manualDisplay = {
        'field-notes': sans, 'evening-journal': pen, 'rainy-letter': pen,
        'campus-lab': sans, 'yearbook': songti, 'cherry-mailbox': pen,
        'blue-screening': songti, 'cream-zine': rounded, 'blackboard-notes': pen,
        'moon-radio': pen
    };
    var families = {
        'morning-edition': 'strawberry', 'club-noticeboard': 'track', 'library-bookmark': 'record',
        'field-notes': 'track', 'evening-journal': 'record', 'rainy-letter': 'strawberry',
        'campus-lab': 'track', 'yearbook': 'record', 'cherry-mailbox': 'strawberry',
        'blue-screening': 'record', 'cream-zine': 'strawberry', 'blackboard-notes': 'track', 'moon-radio': 'record'
    };

    function get(theme) {
        var safeTheme = theme || { id: 'morning-edition' };
        var family = families[safeTheme.id] || 'strawberry';
        var design = designs[family];
        var v = Object.assign({
            family: family,
            font: sans,
            rule: 'solid',
            layoutStyle: safeTheme.layoutStyle || (family === 'track' ? 'gazette' : (family === 'record' ? 'editorial' : 'stationery')),
            tagline: safeTheme.tagline || '',
            gridTint: safeTheme.gridTint || ''
        }, design);
        if (safeTheme.paper) v.paper = safeTheme.paper;
        if (safeTheme.card) v.card = safeTheme.card;
        if (safeTheme.soft) v.soft = safeTheme.soft;
        if (safeTheme.mark) v.mark = safeTheme.mark;
        if (safeTheme.border || safeTheme.weatherBorder) v.border = safeTheme.border || safeTheme.weatherBorder;
        if (safeTheme.ink || safeTheme.weatherText) v.ink = safeTheme.ink || safeTheme.weatherText;
        if (safeTheme.body) v.body = safeTheme.body;
        if (safeTheme.muted || safeTheme.weatherMuted) v.muted = safeTheme.muted || safeTheme.weatherMuted;
        if (safeTheme.accent || safeTheme.weatherAccent) v.accent = safeTheme.accent || safeTheme.weatherAccent;
        if (safeTheme.secondary || safeTheme.weatherAccent) v.secondary = safeTheme.secondary || safeTheme.weatherAccent;
        if (autoThemeIds.indexOf(safeTheme.id) === -1) {
            v.display = manualDisplay[safeTheme.id] || design.display;
        }
        return v;
    }

    function naturalWrap() { return 'overflow-wrap:anywhere;word-break:normal;white-space:normal;'; }

    function layout(theme) {
        var v = get(theme);
        var titles = {
            strawberry: 'font-size:20px;',
            track: 'font-size:20px;letter-spacing:-0.015em;',
            record: 'font-size:20px;'
        };
        return { title: titles[v.family], body: 'padding:12px 0 0;', label: '热门帖子', article: 'border-top:1px solid ' + v.border + ';' };
    }

    function article(theme, headerHtml, bodyHtml) {
        var v = get(theme);
        var gridBg = v.gridTint
            ? 'background-image:linear-gradient(to right,' + v.gridTint + ' 1px,transparent 1px),linear-gradient(to bottom,' + v.gridTint + ' 1px,transparent 1px);background-size:22px 22px;'
            : '';
        return '<section style="max-width:640px;margin:0 auto;padding:0 0 34px;background:' + v.paper + ';' + gridBg + 'color:' + v.ink + ';font-family:' + sans + ';font-size:15px;line-height:1.85;box-sizing:border-box;' + naturalWrap() + '">' +
            headerHtml + '<section style="padding:0 20px;">' + bodyHtml + '</section></section>';
    }

    function coverImage(content) {
        var first = /<img\b[^>]*?\ssrc=["']([^"']+)["']/i.exec(content || '');
        if (!first) return '';
        var src = first[1];
        var known = Object.keys(designs).some(function(key) {
            return [designs[key].campus, designs[key].music].some(function(name) { return src === '/images/mp-' + name + '.jpg'; });
        });
        return known ? src : '';
    }

    function header(theme, dateInfo, esc, title, publication, channel) {
        var v = get(theme);
        var image = channel === 'music' ? v.music : v.campus;
        var artImg = '<img src="/images/mp-' + image + '.jpg" alt="' + (channel === 'music' ? '校园音乐刊头插画' : v.alt) + '" style="display:block;width:100%;max-width:100%;height:auto;margin:0;border-radius:11px;">';
        var artFrame = '<section style="padding:16px 20px 0;">' +
            '<section style="padding:5px;background:' + v.card + ';border:1px solid ' + v.border + ';border-radius:14px;box-shadow:0 3px 12px rgba(60,45,38,0.05);overflow:hidden;">' +
            artImg + '</section></section>';
        var date = [dateInfo && dateInfo.date, dateInfo && dateInfo.week].filter(Boolean).map(esc).join(' · ');
        var name = esc(publication || '校园墙');
        var tag = v.tagline ? ' · ' + esc(v.tagline) : '';
        var titleText = esc(title || '今日校园精选');
        var isDarkPlacard = theme.id === 'blue-screening' || theme.id === 'blackboard-notes' || theme.id === 'moon-radio' || theme.id === 'library-bookmark';
        var pill = '<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:' + v.soft + ';border:1px solid ' + v.border + ';color:' + v.accent + ';font-size:11px;font-weight:700;letter-spacing:0.06em;">' + name + tag + '</span>';
        var metaLine = date ? '<p style="margin:10px 0 0;font-size:12px;line-height:1.6;color:' + v.muted + ';">' + date + '</p>' : '';
        var titleFontSize = theme.id === 'club-noticeboard' || theme.id === 'field-notes' || theme.id === 'campus-lab' ? '23px' : '22px';
        var h1Base = 'margin:10px 0 0;font-family:' + v.display + ';font-size:' + titleFontSize + ';line-height:1.38;font-weight:750;' + naturalWrap();

        var mastheadBody = '';
        if (isDarkPlacard) {
            var placardBg = theme.id === 'library-bookmark' ? '#362729' : v.accent;
            var placardTagBg = 'rgba(255,255,255,0.14)';
            var placardTagColor = '#fff7f8';
            var placardMeta = date ? '<p style="margin:11px 0 0;padding-top:9px;border-top:1px solid rgba(255,255,255,0.16);font-size:12px;line-height:1.6;color:rgba(255,255,255,0.78);">' + date + '</p>' : '';
            var placardAlign = theme.id === 'moon-radio' ? 'left' : 'center';
            mastheadBody = '<section style="padding:14px 20px 6px;">' +
                '<section style="padding:18px 18px 16px;background:' + placardBg + ';border-radius:14px;text-align:' + placardAlign + ';box-shadow:0 4px 14px rgba(40,30,45,0.08);">' +
                '<p style="margin:0;"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background:' + placardTagBg + ';color:' + placardTagColor + ';font-size:11px;font-weight:600;letter-spacing:0.08em;">' + name + tag + '</span></p>' +
                '<h1 style="' + h1Base + 'color:#ffffff;">' + titleText + '</h1>' +
                placardMeta +
                '</section></section>';
        } else if (v.layoutStyle === 'editorial' || theme.id === 'cherry-mailbox' || theme.id === 'rainy-letter' || theme.id === 'yearbook') {
            var salutation = theme.id === 'rainy-letter' ? '亲爱的同学，展信佳' : (theme.id === 'cherry-mailbox' ? '寄给校园里的每一位同学' : '');
            mastheadBody = '<section style="padding:14px 20px 6px;">' +
                '<section style="padding:18px 18px 16px;background:' + v.card + ';border:1px solid ' + v.border + ';border-top:3px solid ' + v.accent + ';border-radius:14px;text-align:center;">' +
                '<p style="margin:0;">' + pill + '</p>' +
                (salutation ? '<p style="margin:9px 0 0;font-family:' + pen + ';font-size:14px;color:' + v.muted + ';">' + esc(salutation) + '</p>' : '') +
                '<h1 style="' + h1Base + 'color:' + v.ink + ';">' + titleText + '</h1>' +
                metaLine +
                '</section></section>';
        } else if (v.layoutStyle === 'gazette') {
            mastheadBody = '<section style="padding:14px 20px 6px;">' +
                '<section style="padding:16px 18px 15px;background:' + v.card + ';border:1px solid ' + v.border + ';border-left:4px solid ' + v.accent + ';border-radius:14px;">' +
                '<p style="margin:0;">' + pill + '</p>' +
                '<h1 style="' + h1Base + 'color:' + v.ink + ';">' + titleText + '</h1>' +
                metaLine +
                '</section></section>';
        } else {
            mastheadBody = '<section style="padding:14px 20px 6px;">' +
                '<section style="padding:16px 18px 15px;background:' + v.card + ';border:1px solid ' + v.border + ';border-radius:14px;box-shadow:0 2px 10px rgba(70,51,46,0.03);">' +
                '<p style="margin:0;">' + pill + '</p>' +
                '<h1 style="' + h1Base + 'color:' + v.ink + ';"><span style="border-bottom:3px solid ' + v.mark + ';padding-bottom:2px;">' + titleText + '</span></h1>' +
                metaLine +
                '</section></section>';
        }
        return '<section style="margin:0;width:100%;color:' + v.ink + ';">' + artFrame + mastheadBody + '</section>';
    }

    function titleMark(v, text) {
        var styles = {
            strawberry: 'border-bottom:3px solid ' + v.mark + ';padding-bottom:1px;',
            track: 'padding-left:8px;border-left:4px solid ' + v.accent + ';',
            record: 'padding:1px 6px;border-radius:6px;background:' + v.soft + ';'
        };
        return '<span style="' + styles[v.family] + '">' + text + '</span>';
    }

    function sectionHeading(theme, title, music) {
        var v = get(theme);
        var tape = music ? '<img src="/images/mp-mixtape.png" alt="" width="34" style="width:34px;height:auto;vertical-align:middle;margin-right:8px;">' : '';
        var face = 'margin:24px 0 12px;font:700 17px/1.5 ' + v.display + ';color:' + v.ink + ';';
        if (v.layoutStyle === 'editorial') {
            var groove = '<span aria-hidden="true" style="display:inline-block;width:10px;height:10px;margin-right:8px;border:3px solid ' + v.accent + ';border-radius:50%;vertical-align:-1px;"></span>';
            return '<h2 style="' + face + 'padding:10px 0 6px;border-top:2px solid ' + v.border + ';border-bottom:1px solid ' + v.border + ';letter-spacing:0.06em;">' + (tape || groove) + title + '</h2>';
        }
        if (v.layoutStyle === 'gazette') {
            var bar = '<span aria-hidden="true" style="display:inline-block;width:4px;height:15px;margin-right:8px;border-radius:999px;background:' + v.accent + ';vertical-align:-2px;"></span>';
            return '<h2 style="' + face + 'padding-bottom:7px;border-bottom:1px solid ' + v.border + ';">' + (tape || bar) + title + '</h2>';
        }
        var dot = '<span aria-hidden="true" style="display:inline-block;padding:1px 7px;margin-right:8px;border-radius:999px;background:' + v.soft + ';border:1px solid ' + v.border + ';color:' + v.accent + ';font-size:12px;vertical-align:1px;">✿</span>';
        return '<h2 style="' + face + '">' + (tape || dot) + '<span style="border-bottom:2px dotted ' + v.mark + ';padding-bottom:2px;">' + title + '</span></h2>';
    }

    function postOpen(theme, post, index, esc) {
        var v = get(theme);
        var first = index === 0;
        var num = String(index + 1).padStart(2, '0');
        var rank = '<span style="display:inline-block;padding:2px 8px;margin-right:8px;border-radius:999px;background:' + v.soft + ';border:1px solid ' + v.border + ';color:' + v.accent + ';font:700 11px/1.4 Georgia,serif;letter-spacing:0.05em;vertical-align:2px;">NO.' + num + '</span>';
        var topAccent = v.layoutStyle === 'gazette'
            ? 'border-left:3px solid ' + v.accent + ';'
            : (first ? 'border-top:3px solid ' + v.accent + ';' : '');
        var cardStyle = 'margin:' + (first ? '14px' : '16px') + ' 0 0;padding:18px 18px 16px;background:' + v.card + ';border:1px solid ' + v.border + ';' + topAccent + 'border-radius:14px;box-shadow:0 2px 10px rgba(60,45,38,0.035);box-sizing:border-box;';
        var titleSize = first ? '19px' : '17px';
        return '<div style="' + cardStyle + '"><div style="' + naturalWrap() + '"><h3 style="margin:0;color:' + v.ink + ';font:700 ' + titleSize + '/1.48 ' + v.display + ';' + naturalWrap() + '">' + rank + esc(post.title || '无标题') + '</h3>' + postByline(v, post, esc);
    }

    function postByline(v, post, esc) {
        var date = post.created_at ? new Date(post.created_at) : null;
        var meta = [];
        if (date && Number.isFinite(date.getTime())) meta.push(date.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' }));
        meta.push(String(post.likes_count || 0) + ' 赞', String(post.comment_count || 0) + ' 评论');
        return '<p style="margin:8px 0 0;padding-bottom:10px;border-bottom:1px dashed ' + v.border + ';font:400 12px/1.7 ' + sans + ';color:' + v.muted + ';"><strong style="font-weight:650;color:' + v.ink + ';">' + esc(post.author || '匿名同学') + '</strong> · ' + meta.map(esc).join(' · ') + '</p>';
    }

    function bodyStyle(theme) {
        var v = get(theme);
        return 'padding:12px 0 0;color:' + v.body + ';' + naturalWrap();
    }

    function paragraphs(text, formatLine, theme) {
        var raw = String(text || '').replace(/\r\n?/g, '\n').trim();
        if (!raw) return '';
        var blocks = raw.split(/\n\s*\n/);
        if (blocks.length === 1) {
            blocks = raw.split('\n');
            if (blocks.length === 1 && !/https?:\/\/|www\./i.test(raw)) {
                var sentences = raw.match(/[^。！？；!?;]+[。！？；!?;]*|[。！？；!?;]+/g) || [raw];
                blocks = [];
                for (var i = 0; i < sentences.length; i += 3) blocks.push(sentences.slice(i, i + 3).join(''));
            }
        }
        var firstBreak = raw.indexOf('\n');
        var firstLine = firstBreak !== -1 ? raw.slice(0, firstBreak).trim() : '';
        var salutation = theme && firstLine.length <= 32 && /^(?:致|亲爱的|敬爱的|写给|Dear\s)/i.test(firstLine) && !/[。！？!?]/.test(firstLine);
        var greeting = '';
        if (salutation) {
            blocks[0] = blocks[0].slice(firstLine.length).trim();
            greeting = '<p style="margin:2px 0 12px;font:400 18px/1.65 ' + pen + ';letter-spacing:0.04em;color:' + get(theme).accent + ';">' + formatLine(firstLine) + '</p>';
        }
        return greeting + blocks.filter(function(block) { return block.trim(); }).map(function(block) {
            var lines = block.trim().split('\n').map(function(line) { return formatLine(line); });
            return '<p style="margin:0 0 12px;font:400 15px/1.88 ' + sans + ';letter-spacing:0.03em;">' + lines.join('<br>') + '</p>';
        }).join('\n');
    }

    function postDetails(theme, comments, esc) {
        var v = get(theme);
        if (!comments.length) return '';
        var replies = comments.map(function(comment, idx) {
            var border = idx ? 'border-top:1px dashed ' + v.border + ';padding-top:6px;margin-top:6px;' : '';
            return '<p style="margin:0;' + border + 'font-size:13px;line-height:1.72;color:' + v.body + ';"><strong style="font-weight:600;color:' + v.ink + ';">' + esc(comment.author || '同学') + '：</strong>' + esc(comment.content || '') + '</p>';
        }).join('');
        return '<section style="margin:14px 0 0;padding:11px 13px;background:' + v.soft + ';border:1px solid ' + v.border + ';border-radius:10px;"><p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:0.06em;color:' + v.accent + ';">✦ 热评精选</p>' + replies + '</section>';
    }

    function moduleFrame(theme, title, content) {
        var v = get(theme);
        return '<section style="margin:14px 0 0;padding:14px 16px;background:' + v.card + ';border:1px solid ' + v.border + ';border-radius:12px;color:' + v.ink + ';' + naturalWrap() + '"><h3 style="margin:0 0 9px;font-size:13px;line-height:1.5;font-weight:700;letter-spacing:0.05em;color:' + v.accent + ';">' + title + '</h3>' + content + '</section>';
    }

    function weather(theme, data, esc) {
        var v = get(theme);
        var week = data.tomorrow;
        var small = 'font-size:12px;line-height:1.6;color:' + v.muted + ';';
        function forecast(label, item, future) {
            var width = week ? (future ? '48%' : '52%') : '100%';
            var detail = [item.wind, item.humidity ? '湿度 ' + item.humidity : ''].filter(Boolean).map(esc).join(' · ');
            var temperature = esc(String(future ? item.tempRange || '' : item.temperature));
            var icon = item.icon ? '<span aria-hidden="true" style="font-size:15px;">' + esc(item.icon) + ' </span>' : '';
            var divider = future ? 'border-left:1px dashed ' + v.border + ';padding-left:13px;' : 'padding-right:10px;';
            return '<section style="display:inline-block;vertical-align:top;width:' + width + ';box-sizing:border-box;' + divider + naturalWrap() + '"><p style="margin:0;' + small + '">' + esc(label) + '</p><p style="margin:4px 0 2px;font:700 ' + (future ? '19px' : '26px') + '/1.25 Arial,sans-serif;color:' + v.ink + ';">' + temperature + '</p><p style="margin:0;font-size:13.5px;line-height:1.65;color:' + v.body + ';">' + icon + esc(item.weather || '') + '</p>' + (detail ? '<p style="margin:4px 0 0;' + small + '">' + detail + '</p>' : '') + '</section>';
        }
        var days = forecast('今日', data, false) + (week ? forecast(week.week || '明日', week, true) : '<p style="margin:8px 0 0;' + small + '">明日预报暂未更新</p>');
        return '<section style="margin:14px 0 0;padding:14px 16px;background:' + v.card + ';border:1px solid ' + v.border + ';border-radius:12px;font-family:' + sans + ';"><h3 style="margin:0 0 10px;font-size:13px;font-weight:700;color:' + v.accent + ';line-height:1.5;">气象播报' + (data.city ? '<span style="font-weight:400;color:' + v.muted + ';"> · ' + esc(data.city) + '</span>' : '') + '</h3>' + days + '</section>';
    }

    function quote(theme, data, esc) {
        var v = get(theme);
        var source = data.from_who || data.from || '';
        var credit = source ? '<p style="margin:9px 0 0;font:400 12px/1.6 ' + sans + ';letter-spacing:0.03em;color:' + v.muted + ';">—— ' + esc(source) + '</p>' : '';
        var align = v.layoutStyle === 'editorial' ? 'center' : 'left';
        var voice = v.layoutStyle === 'gazette' ? songti : pen;
        return '<section style="margin:14px 0 0;padding:16px 18px;background:' + v.soft + ';border:1px solid ' + v.border + ';border-radius:12px;text-align:' + align + ';' + naturalWrap() + '"><p style="margin:0 0 6px;color:' + v.accent + ';font:700 11px/1.5 ' + sans + ';letter-spacing:0.1em;">每日一言</p><p style="margin:0;color:' + v.ink + ';font:400 19px/1.72 ' + voice + ';letter-spacing:0.03em;">' + esc(data.text || '') + '</p>' + credit + '</section>';
    }

    function stars(theme, entries, esc) {
        var v = get(theme);
        var list = Array.isArray(entries) ? entries : [];
        var people = list.map(function(person, index) {
            var counts = '帖子 ' + esc(String(person.post_count || 0)) + ' · 评论 ' + esc(String(person.comment_count || 0));
            var badge = '<span style="display:inline-block;min-width:22px;padding:1px 6px;margin-right:8px;border-radius:999px;background:' + v.soft + ';color:' + v.accent + ';font-size:11px;font-weight:700;text-align:center;">' + String(index + 1).padStart(2, '0') + '</span>';
            return '<p style="margin:' + (index ? '8px' : '0') + ' 0 0;font-size:14.5px;line-height:1.7;">' + badge + '<strong>' + esc(person.nickname || person.username || '同学') + '</strong><span style="display:inline-block;margin-left:10px;font-size:12px;color:' + v.muted + ';">' + counts + '</span></p>';
        }).join('');
        return moduleFrame(theme, '每周之星', people || '<p style="margin:0;font-size:13px;color:' + v.muted + ';">本周之星暂未更新</p>');
    }

    function editorSignature(name, esc, options) {
        options = options || {};
        var cardName = String(name || '').trim();
        if (!cardName) return '';
        var stamp = options.stamp || cardName;
        var kicker = options.kicker || '— CURATED FOR YOU —';
        var desk = options.desk || 'from the desk of';
        var subtitle = options.subtitle || '';
        var nameFont = options.nameFont || 'Italianno,Brush Script MT,Snell Roundhand,Segoe Script,cursive';
        var nameSize = options.nameSize || '64px';
        var nameColor = options.nameColor || '#5C4A2E';
        var stampColor = options.stampColor || '#C44569';
        var d = new Date();
        var volNum = Math.floor((d - new Date(d.getFullYear(),0,0)) / 86400000);
        var sigBody = ''
          + '<div style="font-family:Georgia,serif;text-align:center;color:' + nameColor + ';width:100%;box-sizing:border-box;padding:4px 0;">'
          +   '<div style="font-family:' + nameFont + ';font-size:' + nameSize + ';line-height:1.2;font-weight:400;letter-spacing:2px;margin:6px 0 ' + (subtitle ? '4px' : '14px') + ';">' + esc(cardName) + '</div>'
          +   (subtitle ? '<div style="font-family:Songti SC,SimSun,serif;font-size:13px;font-weight:700;letter-spacing:3px;color:' + nameColor + ';margin:0 0 12px;">' + esc(subtitle) + '</div>' : '')
          +   '<div style="font-family:Georgia,serif;font-style:italic;font-size:10px;color:#A89070;letter-spacing:2.5px;margin-top:6px;">' + esc(desk) + '</div>'
          +   '<div style="height:1px;background:repeating-linear-gradient(90deg,#D4C49A 0 4px,transparent 4px 8px);margin:8px 30px 0;"></div>'
          +   '<div style="font-family:Georgia,serif;font-size:9px;color:#C4B488;letter-spacing:2.5px;margin-top:6px;">VOL. ' + d.getFullYear() + ' · NO. ' + volNum + '</div>'
          + '</div>';
        return ''
          + '<div style="margin:16px auto 0;max-width:360px;padding:14px 18px 12px;background:#FFFEFA;border:1px solid #E8DCC4;border-radius:12px;text-align:center;box-shadow:0 2px 8px rgba(120,90,40,0.06);position:relative;overflow:hidden;">'
          +   '<div style="font-size:9px;color:#B8A878;letter-spacing:6px;text-transform:uppercase;margin-bottom:6px;font-family:Georgia,serif;">' + esc(kicker) + '</div>'
          +   sigBody
          +   '<div style="position:absolute;left:14px;bottom:10px;width:30px;height:30px;border:1.5px solid ' + stampColor + ';border-radius:4px;display:flex;align-items:center;justify-content:center;transform:rotate(-8deg);opacity:0.75;">'
          +     '<span style="font-family:Georgia,serif;font-size:9px;color:' + stampColor + ';font-weight:700;letter-spacing:0.5px;">' + esc(stamp) + '</span>'
          +   '</div>'
          + '</div>';
    }

    function footer(theme, dateInfo, editor, esc, participationText) {
        var v = get(theme);
        var qr = '<img src="/images/gzh.jpg?v=2026092802" width="96" height="96" style="display:block;width:96px;max-width:100%;height:auto;border-radius:8px;" alt="校园墙二维码" data-wechat-qr="true">';
        var copy = '<p style="margin:0;font:700 16px/1.5 ' + v.font + ';color:' + v.ink + ';">校园墙</p><p style="margin:4px 0 0;font-size:13px;line-height:1.65;">长按识别二维码 · 关注校园墙</p>';
        var participation = participationText ? '<p style="margin:6px 0 0;font-size:12px;line-height:1.65;color:' + v.accent + ';">' + esc(participationText) + '</p>' : '';
        var imprint = '<p style="margin:6px 0 0;font-size:11px;line-height:1.5;color:' + v.muted + ';">' + (dateInfo && dateInfo.year ? esc(String(dateInfo.year)) + ' · ' : '') + 'campus.example.com</p>';
        return '<section style="margin:26px 0 0;padding:16px;background:' + v.card + ';border:1px solid ' + v.border + ';border-radius:14px;color:' + v.muted + ';"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;border-collapse:collapse;"><tr><td width="96" style="width:96px;vertical-align:middle;">' + qr + '</td><td style="vertical-align:middle;padding-left:14px;' + naturalWrap() + '">' + copy + participation + imprint + '</td></tr></table></section>' + editorSignature(editor, esc);
    }

    function readingStats(theme, minutes, posts, esc) {
        var v = get(theme);
        var count = posts ? ' · 精选 ' + esc(String(posts)) + ' 篇' : '';
        return '<!-- mp-text-stats-start --><p style="margin:8px 0 0;text-align:center;color:' + v.muted + ';font-size:12px;line-height:1.6;">约 ' + esc(String(minutes)) + ' 分钟 · __MP_VISIBLE_TEXT_COUNT__ 字' + count + '</p><!-- mp-text-stats-end -->';
    }

    function campusStats(theme, total, esc) {
        var v = get(theme);
        return '<p style="margin:0 0 10px;padding:8px 12px;background:' + v.card + ';border:1px solid ' + v.border + ';border-radius:10px;font-size:13px;line-height:1.6;color:' + v.muted + ';">今日校园共更新 <strong style="font-size:15px;color:' + v.accent + ';">' + esc(String(total)) + '</strong> 篇帖子</p>';
    }

    function categories(theme, entries, esc) {
        var v = get(theme), names = { daily: '日常', confession: '表白', help: '求助', secondhand: '二手', club: '社团', other: '其他' };
        var items = entries.map(function(entry) {
            return '<span style="display:inline-block;max-width:100%;margin:0 8px 6px 0;padding:4px 10px;background:' + v.soft + ';border:1px solid ' + v.border + ';border-radius:999px;font-size:13px;line-height:1.5;">' + esc(names[entry.category] || entry.category || '其他') + ' <strong style="color:' + v.accent + ';">' + esc(String(entry.cnt == null ? 0 : entry.cnt)) + '</strong></span>';
        }).join('');
        return moduleFrame(theme, '热门分类', items);
    }

    function history(theme, data, esc) {
        var v = get(theme), parts = String(data.title || '').split(' '), date = parts.length > 1 ? parts.shift() : '';
        var stamp = date ? '<span style="display:inline-block;padding:1px 7px;margin-right:8px;border-radius:999px;background:' + v.soft + ';color:' + v.accent + ';font-size:11px;font-weight:600;">' + esc(date) + '</span>' : '';
        return moduleFrame(theme, '历史上的今天', '<p style="margin:0;color:' + v.body + ';font-size:14.5px;line-height:1.8;">' + stamp + esc(parts.join(' ')) + '</p>');
    }

    function countdown(theme, dataOrDays, percent, esc) {
        var v = get(theme);
        var exam = typeof dataOrDays === 'object' ? dataOrDays : { label: '高考', days: dataOrDays };
        if (typeof percent === 'function') esc = percent;
        var date = exam.dateLabel ? '<span style="display:block;font-size:12px;line-height:1.55;color:' + v.muted + ';">' + esc(exam.dateLabel) + (exam.expected ? '（预计）' : '') + '</span>' : '';
        var label = '<span style="display:inline-block;width:59%;vertical-align:middle;box-sizing:border-box;padding-right:8px;"><strong style="font-size:14px;font-weight:650;color:' + v.ink + ';">' + esc(exam.label) + '倒计时</strong>' + date + '</span>';
        var number = '<span style="display:inline-block;width:41%;text-align:right;vertical-align:middle;color:' + v.accent + ';"><strong style="font:750 24px/1.2 Arial,sans-serif;">' + esc(String(exam.days)) + '</strong> <span style="font-size:13px;">天</span></span>';
        return '<section style="margin:14px 0 0;padding:12px 15px;background:' + v.soft + ';border:1px solid ' + v.border + ';border-radius:12px;line-height:1.6;' + naturalWrap() + '">' + label + number + '</section>';
    }

    function campusNotes(theme, data, esc) {
        var notes = '';
        if (data.weather && data.weather.temperature != null && data.weather.temperature !== '') notes += weather(theme, data.weather, esc);
        if (data.examCountdown) notes += countdown(theme, data.examCountdown, esc);
        if (data.categories && data.categories.length) notes += categories(theme, data.categories, esc);
        if (data.weeklyStar && data.weeklyStar.length) notes += stars(theme, data.weeklyStar, esc);
        if (data.todayHistory && data.todayHistory.title) notes += history(theme, data.todayHistory, esc);
        if (data.hitokoto && data.hitokoto.text) notes += quote(theme, data.hitokoto, esc);
        if (!notes) return '';
        var v = get(theme);
        var issue = data.dateInfo || {};
        var day = issue.day ? '<span style="display:inline-block;margin-right:12px;vertical-align:middle;padding:4px 10px;border-radius:10px;background:' + v.soft + ';border:1px solid ' + v.border + ';font:italic 700 28px/1.1 Georgia,serif;color:' + v.accent + ';">' + esc(String(issue.day).padStart(2, '0')) + '</span>' : '';
        var when = [issue.month ? esc(String(issue.month)) + ' 月' : '', esc(issue.week || '')].filter(Boolean).join(' · ');
        var calendar = when ? '<span style="display:block;font:400 12px/1.55 ' + sans + ';color:' + v.muted + ';">' + when + '</span>' : '';
        var title = '<span style="display:inline-block;vertical-align:middle;">' + calendar + '<span style="display:block;font:700 19px/1.35 ' + v.display + ';">课间手记</span></span>';
        return '<section style="margin:28px 0 0;"><h2 style="margin:0;padding:12px 0 10px;border-top:2px solid ' + v.border + ';border-bottom:1px solid ' + v.border + ';color:' + v.ink + ';">' + day + title + '</h2>' + notes + '</section>';
    }

    function songPalette(theme) { var v = get(theme); return { accent: v.accent, bg: v.paper, light: v.border, border: v.border, text: v.ink }; }

    var songTemplateKeys = ['magazine', 'quote', 'letter', 'vinyl', 'player', 'postcard', 'cinema', 'record'];
    var songTemplateOverrides = ['split', 'minimal', 'timeline', 'sticky'];

    function recipientName(value) {
        return String(value || '').trim().replace(/^(?:(?:送给|写给|寄给)[：:\s]*|致[：:\s]+)/, '');
    }

    function songTemplateKey(song, periodKey) {
        if (song && (songTemplateKeys.indexOf(song._tpl) !== -1 || songTemplateOverrides.indexOf(song._tpl) !== -1)) return song._tpl;
        if (!periodKey) return 'magazine';
        var offset = 0;
        for (var i = 0; i < periodKey.length; i++) offset = (offset * 31 + periodKey.charCodeAt(i)) % songTemplateKeys.length;
        return songTemplateKeys[offset];
    }

    function dailySongTitle(theme, song, index, key, esc) {
        var v = get(theme), info = song.song_info || {}, title = esc(song.song_name || '未命名歌曲');
        var num = String(index + 1).padStart(2, '0');
        var artist = song.artist && song.artist !== '-' ? esc(String(song.artist)) : '';
        var details = [info.album, info.year, info.duration].filter(function(value) { return value && value !== '-'; }).map(function(value) { return esc(String(value)); }).join(' · ');
        var cue = '<span style="display:inline-block;padding:2px 9px;border-radius:999px;background:' + v.soft + ';border:1px solid ' + v.border + ';color:' + v.accent + ';font:700 11px/1.4 Georgia,serif;letter-spacing:0.08em;">TRACK ' + num + '</span>';
        var artistLine = artist ? '<p style="margin:6px 0 0;font:600 14px/1.6 ' + v.font + ';color:' + v.secondary + ';">' + artist + '</p>' : '';
        var detailLine = details ? '<p style="margin:3px 0 0;font:400 12px/1.65 ' + v.font + ';color:' + v.muted + ';">' + details + '</p>' : '';

        if (key === 'player') {
            var playerBar = '<p style="margin:0 0 10px;font-size:11px;font-weight:700;letter-spacing:0.08em;color:' + v.accent + ';">● NOW PLAYING · ' + num + '</p>';
            var progress = '<section style="margin:12px 0 2px;"><section style="height:4px;border-radius:999px;background:' + v.soft + ';overflow:hidden;"><section style="width:42%;height:4px;border-radius:999px;background:' + v.accent + ';"></section></section><p style="margin:5px 0 0;font-size:11px;color:' + v.muted + ';">01:18　·　校园广播推荐曲目</p></section>';
            return '<section style="padding-bottom:10px;border-bottom:1px dashed ' + v.border + ';' + naturalWrap() + '">' +
                playerBar + '<h3 style="margin:0;font:700 21px/1.4 ' + v.display + ';color:' + v.ink + ';' + naturalWrap() + '">' + title + '</h3>' +
                artistLine + detailLine + progress + '</section>';
        }
        if (key === 'vinyl') {
            var disc = '<span style="display:inline-block;width:48px;height:48px;margin:0 auto 10px;border-radius:50%;background:' + v.ink + ';border:6px solid ' + v.border + ';box-sizing:border-box;padding-top:12px;"><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:' + v.accent + ';border:2px solid ' + v.paper + ';"></span></span>';
            return '<section style="padding-bottom:12px;text-align:center;border-bottom:1px solid ' + v.border + ';' + naturalWrap() + '">' +
                '<p style="margin:0;">' + disc + '</p>' +
                '<p style="margin:0 0 6px;">' + cue + '</p>' +
                '<h3 style="margin:0;font:700 22px/1.4 ' + songti + ';color:' + v.ink + ';' + naturalWrap() + '">' + title + '</h3>' +
                artistLine + detailLine + '</section>';
        }
        if (key === 'postcard') {
            var stamp = '<span style="display:inline-block;padding:3px 9px;border:1.5px dashed ' + v.accent + ';border-radius:6px;font:700 11px/1.4 Georgia,serif;color:' + v.accent + ';letter-spacing:0.08em;">POST · ' + num + '</span>';
            return '<section style="padding-bottom:10px;border-bottom:1.5px dashed ' + v.border + ';' + naturalWrap() + '">' +
                '<p style="margin:0 0 8px;text-align:right;">' + stamp + '</p>' +
                '<h3 style="margin:0;font:700 22px/1.4 ' + pen + ';color:' + v.ink + ';' + naturalWrap() + '">' + title + '</h3>' +
                artistLine + detailLine + '</section>';
        }
        if (key === 'cinema') {
            return '<section style="padding:10px 0 12px;text-align:center;border-top:3px double ' + v.accent + ';border-bottom:1px solid ' + v.border + ';' + naturalWrap() + '">' +
                '<p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:0.14em;color:' + v.accent + ';">SCREENING · ' + num + '</p>' +
                '<h3 style="margin:0;font:700 23px/1.38 ' + songti + ';color:' + v.ink + ';' + naturalWrap() + '">' + title + '</h3>' +
                artistLine + detailLine + '</section>';
        }
        if (key === 'record') {
            return '<section style="padding-bottom:10px;border-bottom:1px solid ' + v.border + ';' + naturalWrap() + '">' +
                '<p style="margin:0 0 7px;"><span style="display:inline-block;padding:2px 9px;border-radius:6px;background:' + v.accent + ';color:#ffffff;font:700 11px/1.4 Georgia,serif;letter-spacing:0.08em;">STAFF PICK · ' + num + '</span></p>' +
                '<h3 style="margin:0;font:700 22px/1.4 ' + songti + ';color:' + v.ink + ';' + naturalWrap() + '">' + title + '</h3>' +
                artistLine + detailLine + '</section>';
        }
        if (key === 'split') {
            return '<section style="padding-bottom:10px;border-bottom:1px solid ' + v.border + ';' + naturalWrap() + '">' +
                '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;border-collapse:collapse;"><tr>' +
                '<td style="width:34%;vertical-align:top;padding-right:10px;border-right:1px solid ' + v.border + ';">' + cue + artistLine + detailLine + '</td>' +
                '<td style="padding-left:12px;vertical-align:top;"><h3 style="margin:0;font:700 21px/1.38 ' + v.display + ';color:' + v.ink + ';' + naturalWrap() + '">' + title + '</h3></td>' +
                '</tr></table></section>';
        }

        var treatments = {
            magazine: [23, 'border-bottom:2px solid ' + v.accent + ';', v.display],
            quote: [21, 'text-align:center;border-bottom:1px solid ' + v.border + ';', songti],
            letter: [22, 'border-bottom:1px dashed ' + v.border + ';', pen],
            minimal: [20, 'border-bottom:1px solid ' + v.border + ';', v.display],
            timeline: [21, 'padding-left:12px;border-left:3px solid ' + v.accent + ';', v.display],
            sticky: [21, 'border-bottom:1px dashed ' + v.border + ';', v.display]
        };
        var treatment = treatments[key] || treatments.magazine;
        var heading = '<h3 style="margin:0;font:700 ' + treatment[0] + 'px/1.38 ' + (treatment[2] || v.display) + ';color:' + v.ink + ';' + naturalWrap() + '">' + (key === 'sticky' ? titleMark(v, title) : title) + '</h3>';
        return '<section style="padding-bottom:10px;' + treatment[1] + naturalWrap() + '">' + '<p style="margin:0 0 7px;">' + cue + '</p>' + heading + artistLine + detailLine + '</section>';
    }

    function dailySongStory(theme, song, index, key, esc, formatText) {
        var v = get(theme), recipient = recipientName(song.to_whom), message = String(song.message || '').trim();
        var intro = song.intro ? '<section style="margin:14px 0 0;font-family:' + v.font + ';color:' + v.body + ';' + naturalWrap() + '">' + formatText(song.intro) + '</section>' : '';
        var lyricStyle = 'margin:14px 0 0;padding:11px 14px;background:' + v.soft + ';border-left:3px solid ' + v.accent + ';border-radius:0 10px 10px 0;font-family:' + (key === 'letter' || key === 'postcard' ? pen : songti) + ';color:' + v.ink + ';font-size:15.5px;line-height:1.9;' + naturalWrap();
        var lyrics = song.lyrics ? '<section style="' + lyricStyle + '">' + esc(song.lyrics).replace(/\r?\n/g, '<br>') + '</section>' : '';
        var sender = '<p style="margin:14px 0 0;padding-top:10px;border-top:1px dashed ' + v.border + ';font-family:' + v.font + ';font-size:12px;line-height:1.65;color:' + v.muted + ';' + naturalWrap() + '">推荐人：' + esc(song.submitter || '匿名同学') + '</p>';
        var recipientLine = recipient ? '<p style="margin:12px 0 0;display:inline-block;padding:3px 10px;border-radius:999px;background:' + v.soft + ';color:' + v.accent + ';font-family:' + v.font + ';font-size:13px;font-weight:600;line-height:1.6;' + naturalWrap() + '">送给 ' + esc(recipient) + '</p>' : '';
        var note = message ? '<p style="margin:10px 0 0;font-family:' + v.font + ';font-size:15px;line-height:1.9;color:' + v.ink + ';' + naturalWrap() + '">' + esc(message).replace(/\r?\n/g, '<br>') + '</p>' : '';
        if (key === 'letter') return '<section style="margin-top:14px;font-family:' + v.font + ';' + naturalWrap() + '">' + (recipient ? '<p style="margin:0 0 8px;color:' + v.accent + ';font-family:' + pen + ';font-size:17px;line-height:1.7;">To ' + esc(recipient) + '：</p>' : '') + note + intro + lyrics + sender + '</section>';
        if (key === 'postcard') return '<section style="margin-top:14px;text-align:left;' + naturalWrap() + '">' + intro + lyrics + note + (recipient ? '<p style="margin:14px 0 0;text-align:right;color:' + v.accent + ';font-family:' + pen + ';font-size:16px;line-height:1.7;">寄往 ' + esc(recipient) + '</p>' : '') + sender + '</section>';
        if (key === 'quote') return '<section style="margin-top:14px;' + naturalWrap() + '">' + lyrics + intro + note + recipientLine + sender + '</section>';
        if (key === 'cinema') return '<section style="margin-top:14px;text-align:center;' + naturalWrap() + '">' + intro + lyrics + note + recipientLine + sender + '</section>';
        if (key === 'timeline') return '<section style="margin-top:14px;padding-left:13px;border-left:2px solid ' + v.border + ';' + naturalWrap() + '">' + intro + lyrics + note + recipientLine + sender + '</section>';
        return '<section style="margin-top:14px;' + naturalWrap() + '">' + intro + lyrics + note + recipientLine + sender + '</section>';
    }

    function songList(theme, songs, weekly, esc, compact) {
        var v = get(theme);
        return songs.map(function(song, index) {
            var requester = weekly ? (song.is_anonymous ? '匿名同学' : song.requester_name || '一位同学') : (song.is_anonymous ? '匿名用户' : song.nickname || song.username || '同学');
            var recipient = recipientName(song.to_whom);
            var details = '';
            if (recipient) details += '<p style="margin:10px 0 0;color:' + v.accent + ';font-size:14px;font-weight:600;line-height:1.7;' + naturalWrap() + '">送给 ' + esc(recipient) + '</p>';
            if (song.message) details += '<p style="margin:7px 0 0;padding:8px 11px;background:' + v.soft + ';border-radius:8px;font-size:14.5px;line-height:1.85;color:' + v.body + ';' + naturalWrap() + '">' + esc(song.message).replace(/\r?\n/g, '<br>') + '</p>';
            var number = '<span style="display:inline-block;padding:1px 7px;margin-right:8px;vertical-align:2px;border-radius:999px;background:' + v.soft + ';border:1px solid ' + v.border + ';color:' + v.accent + ';font:700 11px/1.4 Georgia,serif;">' + String(index + 1).padStart(2, '0') + '</span>';
            var title = '<p style="margin:0;color:' + v.ink + ';font:700 ' + (compact ? '17px' : '19px') + '/1.45 ' + v.display + ';' + naturalWrap() + '">' + number + '<span>' + esc(song.song_name || (weekly ? '未命名歌曲' : '')) + '</span></p>';
            var credit = [song.artist, requester + ' 点歌'].filter(Boolean).map(esc).join(' · ');
            var byline = '<p style="margin:5px 0 0;color:' + v.muted + ';font-size:12px;line-height:1.7;' + naturalWrap() + '">' + credit + '</p>';
            return '<section style="margin:' + (index ? (compact ? '10px' : '12px') : '0') + ' 0 0;padding:' + (compact ? '12px 14px' : '14px 16px') + ';background:' + v.card + ';border:1px solid ' + v.border + ';border-radius:12px;' + naturalWrap() + '">' + title + byline + details + '</section>';
        }).join('');
    }

    function recentSongs(theme, songs, esc, secondary) {
        var list = songList(theme, songs, false, esc, true);
        return secondary ? moduleFrame(theme, '最近点歌', list) : sectionHeading(theme, '最近点歌', true) + list;
    }

    function weeklySongs(theme, data, esc, standalone) {
        var songs = data && Array.isArray(data.songs) ? data.songs : [];
        if (!songs.length) return '';
        var v = get(theme);
        var title = esc(data.period_label || '本周') + '审核通过歌单';
        var heading = standalone ? '' : sectionHeading(theme, title);
        var dates = !standalone && data.week_label ? esc(data.week_label) + ' · ' : '';
        var caption = '<p style="margin:4px 0 12px;font-size:12px;line-height:1.75;color:' + v.muted + ';">' + dates + '审核通过 ' + songs.length + ' 首</p>';
        var note = '<p style="margin:14px 0 0;font-size:12px;line-height:1.7;color:' + v.muted + ';">具体播放日期和时段不另行通知，请留意校园广播。</p>';
        return '<section style="margin:' + (standalone ? '15px' : '0') + ' 0 0;' + naturalWrap() + '">' + heading + caption + songList(theme, songs, true, esc) + note + '</section>';
    }

    function dailyHeading(theme, count) {
        var v = get(theme);
        return sectionHeading(theme, '每日推歌', true) + '<p style="margin:0;font-size:12px;line-height:1.6;color:' + v.muted + ';">本期推荐 ' + count + ' 首</p>';
    }

    function dailySong(theme, html, index) {
        var v = get(theme);
        return '<section style="margin:' + (index ? '16px' : '14px') + ' 0 0;padding:18px;background:' + v.card + ';border:1px solid ' + v.border + ';border-radius:14px;box-shadow:0 2px 10px rgba(60,45,38,0.035);color:' + v.ink + ';box-sizing:border-box;' + naturalWrap() + '">' + html + '</section>';
    }

    function sample(theme) {
        var v = get(theme);
        var isDark = theme.id === 'blue-screening' || theme.id === 'blackboard-notes' || theme.id === 'moon-radio' || theme.id === 'library-bookmark';
        var bg = isDark ? v.accent : v.paper;
        var style = 'background:' + bg + ';border-top-color:' + v.accent + ';--edition-accent:' + v.accent + ';--edition-border:' + v.border + ';';
        style += 'background-image:url(/images/mp-' + v.campus + '.jpg);background-position:center top;background-size:100% auto;background-repeat:no-repeat;padding-top:20px;';
        return '<span class="preview-edition-sample" aria-hidden="true" style="' + style + '"><span></span><i></i><i></i></span>';
    }

    function swatch(theme) {
        var v = get(theme);
        return 'background:' + v.paper + ';--edition-accent:' + v.accent + ';--edition-border:' + v.border + ';';
    }

    return { get: get, dailySongTitle: dailySongTitle, dailySongStory: dailySongStory, recipientName: recipientName, songTemplateKey: songTemplateKey, coverImage: coverImage, article: article, header: header, swatch: swatch, layout: layout, sectionHeading: sectionHeading, postOpen: postOpen, postDetails: postDetails, bodyStyle: bodyStyle, paragraphs: paragraphs, sample: sample, weather: weather, quote: quote, stars: stars, footer: footer, editorSignature: editorSignature, readingStats: readingStats, campusStats: campusStats, campusNotes: campusNotes, categories: categories, history: history, countdown: countdown, songPalette: songPalette, recentSongs: recentSongs, weeklySongs: weeklySongs, dailyHeading: dailyHeading, dailySong: dailySong };
}));
