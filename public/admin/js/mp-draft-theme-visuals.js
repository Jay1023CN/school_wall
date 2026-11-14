/* 推送版式的展示层；不参与内容选择、模板存储或同步 payload。 */
window.MpDraftThemeVisuals = (function() {
    'use strict';
    var serif = 'Songti SC,STSong,SimSun,serif';
    var sans = '-apple-system,BlinkMacSystemFont,PingFang SC,Microsoft YaHei,sans-serif';
    var editions = {
        'morning-edition': ['晨间阅读 · 玫瑰墨色', '#85435f', '#fff9fa', 'left', serif, 'double'],
        'club-noticeboard': ['社团消息 · 暖红布告', '#823f54', '#fffaf4', 'left', sans, 'dashed'],
        'library-bookmark': ['阅读摘录 · 松绿书签', '#365f5a', '#fffdf7', 'left', serif, 'solid'],
        'field-notes': ['校园日常 · 晴空蓝', '#256b96', '#f6fcff', 'center', sans, 'solid'],
        'evening-journal': ['晚间随笔 · 暖紫手账', '#59466f', '#fcfaff', 'left', serif, 'dashed'],
        'rainy-letter': ['写给同学 · 灰蓝信笺', '#415777', '#f5f8fc', 'left', serif, 'double'],
        'campus-lab': ['每周发现 · 青绿笔记', '#185a64', '#f8fffc', 'left', sans, 'solid'],
        'yearbook': ['校园回忆 · 胡桃相册', '#80553f', '#fffdf8', 'center', serif, 'double'],
        'cherry-mailbox': ['心事来信 · 樱花粉', '#984461', '#fff8fb', 'center', serif, 'dashed'],
        'blue-screening': ['光影故事 · 深海蓝', '#263b70', '#f5f8ff', 'center', sans, 'double'],
        'cream-zine': ['校园小刊 · 奶油焦糖', '#795237', '#fffaf0', 'left', serif, 'solid'],
        'blackboard-notes': ['课间记录 · 黑板绿', '#263d3a', '#f9fff9', 'left', sans, 'double'],
        'moon-radio': ['夜间来信 · 月光紫', '#443660', '#faf8ff', 'center', serif, 'solid']
    };

    function get(theme) {
        var edition = editions[theme.id] || editions['morning-edition'];
        return {
            description: edition[0], accent: edition[1], paper: edition[2],
            align: edition[3], font: edition[4], rule: edition[5],
            ink: theme.weatherText, muted: theme.weatherMuted,
            soft: theme.weatherMutedCard, border: theme.weatherBorder,
            surface: theme.weatherCard, secondary: theme.weatherAccent
        };
    }

    // 所有文章样式均为内联；复制、下载和同步沿用相同结构。
    function layout(theme) {
        var v = get(theme);
        var layouts = {
            'morning-edition': ['报刊通栏 / 双线报眉', 'border-top:4px double @;', 'padding:20px 0;', 'font-size:24px;', 'padding:12px 0;border-top:1px solid ~;', '本期阅读'],
            'club-noticeboard': ['钉贴布告 / 方形通知', 'border:1px solid ~;border-top:8px solid @;box-shadow:4px 4px 0 ~;', 'padding:22px 18px;', 'font-size:21px;', 'padding:14px;border:1px dashed ~;', '校园布告'],
            'library-bookmark': ['侧栏书签 / 纵向阅读', 'border-left:8px solid @;', 'padding:24px 18px;', 'font-size:23px;font-family:' + serif + ';', 'padding:4px 0 4px 14px;border-left:1px solid ~;', '书页之间'],
            'field-notes': ['开阔天空 / 圆弧卡片', 'border-radius:36px 36px 4px 4px;border-bottom:4px solid @;', 'padding:28px 20px;', 'font-size:24px;text-align:center;', 'padding:18px 0;', '操场见闻'],
            'evening-journal': ['装订手账 / 页边批注', 'border-left:5px dotted @;border-bottom:1px solid ~;', 'padding:22px 16px 22px 24px;', 'font-size:22px;font-family:' + serif + ';', 'padding:8px 0;line-height:2.2;', '课后手记'],
            'rainy-letter': ['展开信笺 / 信首落款', 'border-top:3px double @;border-bottom:3px double @;', 'padding:28px 22px;', 'font-size:21px;font-family:' + serif + ';', 'padding:12px 0;text-indent:2em;', '今日来信'],
            'campus-lab': ['实验记录 / 标签分区', 'border:1px solid @;border-radius:0;', 'padding:0 18px 20px;', 'font-size:21px;padding-top:16px;', 'padding:14px;border:1px solid ~;', '观察记录'],
            'yearbook': ['纪念相册 / 双层相框', 'border:7px solid ~;outline:1px solid ~;', 'padding:22px 16px;', 'font-size:23px;text-align:center;font-family:' + serif + ';', 'padding:18px 0;border-top:1px solid ~;', '留在这一页'],
            'cherry-mailbox': ['信封折页 / 居中信题', 'border:1px solid ~;border-radius:0 0 28px 28px;', 'padding:24px 20px;', 'font-size:22px;text-align:center;font-family:' + serif + ';', 'padding:16px 0;', '打开信箱'],
            'blue-screening': ['电影票根 / 齿孔分隔', 'border-top:7px dashed @;border-bottom:7px dashed @;', 'padding:24px 18px;', 'font-size:25px;font-weight:800;', 'padding:18px 0;border-top:1px dashed ~;', '校园放映'],
            'cream-zine': ['社刊跨页 / 大字篇首', 'border-bottom:1px solid @;', 'padding:26px 18px;', 'font-size:27px;font-family:' + serif + ';', 'padding:10px 0;', '社刊选读'],
            'blackboard-notes': ['板书框线 / 课堂摘记', 'border:3px double @;', 'padding:22px 18px;', 'font-size:22px;border-bottom:2px solid @;padding-bottom:12px;', 'padding:12px 0;', '黑板上的话'],
            'moon-radio': ['电台节目 / 圆点时间轴', 'border-left:2px solid @;border-radius:0 24px 24px 0;', 'padding:24px 20px;', 'font-size:23px;', 'padding:16px 0;border-top:1px dotted ~;', '今晚收听']
        };
        var x = layouts[theme.id] || layouts['morning-edition'];
        function css(text) { return text.replace(/@/g, v.accent).replace(/~/g, v.border); }
        return { description: x[0], card: css(x[1]), inner: css(x[2]), title: css(x[3]), body: css(x[4]), label: x[5] };
    }

    function header(theme, dateInfo, escapeHtml) {
        var v = get(theme), l = layout(theme);
        var date = escapeHtml(dateInfo.date || '') + '　' + escapeHtml(dateInfo.week || '');
        var name = escapeHtml(theme.name);
        var title = '<h2 style="margin:12px 0;font-family:' + v.font + ';font-size:30px;line-height:1.45;font-weight:700;">今日校园精选</h2>';
        var meta = '<p style="margin:12px 0 0;font-size:12px;line-height:1.8;">' + date + '</p>';
        var label = '<p style="margin:0;font-size:13px;line-height:1.8;">校园墙 / ' + name + '</p>';
        var body, style = 'padding:32px 24px;background:' + v.paper + ';color:' + v.ink + ';';
        switch (theme.id) {
        case 'morning-edition':
            body = meta + '<section style="border-top:4px double ' + v.accent + ';border-bottom:1px solid ' + v.accent + ';margin:14px 0;padding:12px 0;">' + title + '</section>' + label; break;
        case 'club-noticeboard':
            body = '<p style="margin:0 auto 18px;width:12px;height:12px;border-radius:50%;background:' + v.accent + ';"></p><section style="border:2px solid ' + v.accent + ';padding:22px 16px;">' + label + title + meta + '</section>'; break;
        case 'library-bookmark':
            body = '<table role="presentation" style="width:100%;border-collapse:collapse;"><tr><td style="width:30px;background:' + v.accent + ';color:#fff;text-align:center;font-size:15px;line-height:2;padding:10px 4px;">图<br>书<br>馆</td><td style="padding:14px 0 14px 18px;">' + label + title + meta + '</td></tr></table>'; break;
        case 'field-notes':
            style += 'text-align:center;padding-top:48px;border-radius:0 0 64px 64px;border-bottom:3px solid ' + v.border + ';'; body = label + title + '<p style="margin:18px auto;width:50px;border-top:2px solid ' + v.accent + ';"></p>' + meta; break;
        case 'evening-journal':
            style += 'margin:16px;border-left:6px dotted ' + v.accent + ';'; body = meta + title + '<p style="margin:20px 0 0;border-bottom:1px solid ' + v.border + ';padding-bottom:12px;">' + name + ' / 课后翻开这一页</p>'; break;
        case 'rainy-letter':
            style += 'border-top:5px double ' + v.accent + ';'; body = '<p style="margin:0 0 24px;">亲爱的同学：</p>' + title + label + '<section style="text-align:right;margin-top:26px;">' + meta + '</section>'; break;
        case 'campus-lab':
            body = '<p style="display:inline-block;margin:0;padding:6px 12px;background:' + v.accent + ';color:#fff;">' + name + '</p>' + title + '<table role="presentation" style="width:100%;border-collapse:collapse;font-size:12px;"><tr><td style="border:1px solid ' + v.border + ';padding:8px;">校园观察记录</td><td style="border:1px solid ' + v.border + ';padding:8px;">' + date + '</td></tr></table>'; break;
        case 'yearbook':
            style += 'margin:18px;border:8px solid ' + v.border + ';text-align:center;'; body = '<p style="margin:4px 0 28px;font-family:' + serif + ';">' + name + '</p>' + title + '<section style="margin-top:28px;border-top:1px solid ' + v.border + ';">' + meta + '</section>'; break;
        case 'cherry-mailbox':
            style += 'text-align:center;border-top:18px solid ' + v.border + ';border-radius:0 0 40px 40px;'; body = '<p style="margin:0 0 22px;">寄给每一位同学</p>' + title + label + meta; break;
        case 'blue-screening':
            style += 'background:' + v.accent + ';color:#fff;border-top:8px dashed ' + v.border + ';border-bottom:8px dashed ' + v.border + ';'; body = label + '<section style="padding:24px 0;">' + title + '</section><section style="border-top:1px dashed ' + v.border + ';">' + meta + '</section>'; break;
        case 'cream-zine':
            body = '<p style="margin:0;font-size:36px;font-family:' + serif + ';font-weight:700;">' + name + '</p><section style="margin-top:20px;padding-top:16px;border-top:1px solid ' + v.accent + ';">' + title + label + meta + '</section>'; break;
        case 'blackboard-notes':
            style += 'background:' + v.accent + ';color:#fff;margin:16px;border:6px double ' + v.border + ';text-align:center;'; body = label + title + '<section style="border-top:2px solid ' + v.border + ';margin-top:22px;">' + meta + '</section>'; break;
        case 'moon-radio':
            style += 'background:' + v.accent + ';color:#fff;padding-top:44px;padding-bottom:40px;'; body = '<p style="margin:0;font-size:13px;">●　' + name + '</p>' + title + '<section style="border-left:2px solid ' + v.border + ';padding-left:14px;margin-top:24px;">' + label + meta + '</section>'; break;
        default: body = label + title + meta;
        }
        return '<section style="' + style + '">' + body + '</section>';
    }

    function sectionHeading(theme) {
        var v = get(theme), l = layout(theme);
        return '<section style="margin:30px 16px 8px;padding:12px 0;color:' + v.accent + ';font-family:' + v.font + ';font-size:18px;font-weight:700;text-align:' + v.align + ';border-bottom:2px ' + v.rule + ' ' + v.border + ';">' + l.label + '</section>';
    }

    function postOpen(theme, post, index, escapeHtml) {
        var v = get(theme), l = layout(theme);
        var labelStyle = 'margin:0 0 12px;font-size:12px;color:' + v.accent + ';';
        if (theme.id === 'campus-lab') labelStyle += 'background:' + v.accent + ';color:#fff;padding:8px 12px;display:inline-block;';
        if (theme.id === 'cream-zine') labelStyle += 'font-size:36px;font-family:' + serif + ';line-height:1;';
        if (theme.id === 'moon-radio') labelStyle += 'border-bottom:1px dotted ' + v.border + ';padding-bottom:12px;';
        var label = theme.id === 'cream-zine' ? String(index + 1).padStart(2, '0') : l.label + ' / ' + (index + 1);
        return '<div style="margin:24px 16px 0;background:' + v.surface + ';' + l.card + '"><div style="' + l.inner + '">' +
            '<p style="' + labelStyle + '">' + label + '</p>' +
            '<h3 style="margin:0 0 18px;color:' + v.ink + ';line-height:1.6;overflow-wrap:break-word;' + l.title + '">' + escapeHtml(post.title || '无标题') + '</h3>';
    }

    function bodyStyle(theme) { return layout(theme).body; }

    function moduleLayout(theme) {
        // 天气结构、之星列数、一言结构、页脚结构；边框与正文共用。
        var modes = {
            'morning-edition': ['columns', 2, 'editorial', 'colophon'],
            'club-noticeboard': ['rows', 1, 'notice', 'notice'],
            'library-bookmark': ['rows', 1, 'margin', 'side'],
            'field-notes': ['hero', 2, 'center', 'center'],
            'evening-journal': ['rows', 1, 'journal', 'signed'],
            'rainy-letter': ['rows', 1, 'letter', 'signed'],
            'campus-lab': ['columns', 2, 'record', 'side'],
            'yearbook': ['columns', 2, 'caption', 'center'],
            'cherry-mailbox': ['hero', 1, 'letter', 'center'],
            'blue-screening': ['columns', 2, 'caption', 'ticket'],
            'cream-zine': ['hero', 2, 'editorial', 'colophon'],
            'blackboard-notes': ['rows', 1, 'notice', 'notice'],
            'moon-radio': ['hero', 1, 'margin', 'ticket']
        };
        var m = modes[theme.id] || modes['morning-edition'];
        return { weather: m[0], columns: m[1], quote: m[2], footer: m[3] };
    }

    function moduleFrame(theme, title, content) {
        var v = get(theme), l = layout(theme);
        return '<section style="margin:22px 16px 0;background:' + v.surface + ';color:' + v.ink + ';box-sizing:border-box;overflow-wrap:break-word;' + l.card + '"><section style="' + l.inner + '">' +
            '<h3 style="margin:0 0 16px;padding-bottom:10px;border-bottom:1px ' + v.rule + ' ' + v.border + ';font-family:' + v.font + ';font-size:16px;line-height:1.7;color:' + v.accent + ';text-align:' + v.align + ';">' + title + '</h3>' + content + '</section></section>';
    }

    function weather(theme, data, esc) {
        var v = get(theme), m = moduleLayout(theme);
        function day(label, item, tomorrow, large) {
            if (!item) return '<p style="margin:12px 0;color:' + v.muted + ';font-size:12px;">明日预报暂未更新</p>';
            var details = [item.wind ? '风向风力 ' + item.wind : '', item.humidity ? '湿度 ' + item.humidity : ''].filter(Boolean);
            return '<section style="padding:12px 6px;text-align:' + (m.weather === 'columns' ? 'center' : v.align) + ';">' +
                '<p style="margin:0 0 8px;font-size:12px;color:' + v.muted + ';">' + esc(label) + '</p>' +
                '<p style="margin:0;font-size:' + (large ? '34' : '22') + 'px;line-height:1.5;font-weight:700;color:' + v.accent + ';">' + esc(item.icon || (tomorrow ? '☀️' : '🌤️')) + ' ' + esc(tomorrow ? item.tempRange || '' : item.temperature || '') + '</p>' +
                '<p style="margin:6px 0;font-size:14px;">' + esc(item.weather || '') + '</p>' +
                '<p style="margin:0;font-size:11px;line-height:1.8;color:' + v.muted + ';">' + details.map(esc).join('<br>') + '</p></section>';
        }
        var today = day('今日', data, false, m.weather === 'hero');
        var tomorrow = day(data.tomorrow && data.tomorrow.week || '明天', data.tomorrow, true, false);
        var body;
        if (m.weather === 'columns') {
            body = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;border-collapse:collapse;"><tr><td style="width:50%;vertical-align:top;overflow-wrap:break-word;border-right:1px ' + v.rule + ' ' + v.border + ';">' + today + '</td><td style="width:50%;vertical-align:top;overflow-wrap:break-word;">' + tomorrow + '</td></tr></table>';
        } else {
            body = today + '<section style="border-top:1px ' + v.rule + ' ' + v.border + ';' + (m.weather === 'rows' ? 'margin-left:10px;padding-left:12px;border-left:2px solid ' + v.border + ';' : '') + '">' + tomorrow + '</section>';
        }
        return moduleFrame(theme, esc(data.city || '') + ' 天气预报', body);
    }

    function quote(theme, data, esc) {
        var v = get(theme), m = moduleLayout(theme);
        var styles = {
            editorial: 'font-size:23px;font-family:' + v.font + ';line-height:1.9;',
            notice: 'padding:16px;border:1px dashed ' + v.accent + ';font-size:17px;',
            margin: 'padding:4px 0 4px 18px;border-left:3px solid ' + v.accent + ';font-size:18px;',
            center: 'text-align:center;font-size:21px;padding:16px 0;',
            journal: 'padding:12px 0;border-top:1px solid ' + v.border + ';border-bottom:1px solid ' + v.border + ';font-size:17px;',
            letter: 'font-family:' + serif + ';text-indent:2em;font-size:18px;padding:12px 0;',
            record: 'padding:14px;background:' + v.paper + ';border:1px solid ' + v.border + ';font-size:16px;',
            caption: 'text-align:center;font-family:' + serif + ';font-size:20px;padding:22px 4px;'
        };
        var source = data.from_who || data.from || '';
        var text = '<blockquote style="margin:0;color:' + v.ink + ';line-height:2;overflow-wrap:break-word;' + styles[m.quote] + '">' + esc(data.text || '') + '</blockquote>';
        var by = '<p style="margin:14px 0 0;font-size:12px;color:' + v.muted + ';text-align:' + (m.quote === 'caption' || m.quote === 'center' ? 'center' : 'right') + ';">' + (source ? '—— ' + esc(source) : '') + '</p>';
        return moduleFrame(theme, '每日一言', text + by);
    }

    function stars(theme, entries, esc) {
        var v = get(theme), m = moduleLayout(theme), list = Array.isArray(entries) ? entries : [];
        var body = '';
        function person(w, index) {
            return '<p style="margin:0 0 6px;font-size:13px;color:' + v.accent + ';">' + String(index + 1).padStart(2, '0') + '</p><p style="margin:0;font-family:' + v.font + ';font-size:17px;font-weight:700;overflow-wrap:anywhere;word-break:break-all;">' + esc(w.nickname || w.username || '同学') + '</p><p style="margin:8px 0 0;font-size:11px;line-height:1.8;color:' + v.muted + ';">帖子 ' + esc(String(w.post_count || 0)) + ' / 评论 ' + esc(String(w.comment_count || 0)) + '</p>';
        }
        for (var i = 0; i < list.length; i += m.columns) {
            if (m.columns === 1) {
                body += '<section style="padding:16px 0 16px 14px;border-left:2px ' + v.rule + ' ' + v.accent + ';border-bottom:1px solid ' + v.border + ';margin-bottom:10px;">' + person(list[i] || {}, i) + '</section>';
            } else {
                body += '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;border-collapse:collapse;margin-bottom:12px;"><tr>';
                for (var j = i; j < Math.min(i + m.columns, list.length); j++) {
                    body += '<td style="width:50%;padding:14px 8px;vertical-align:top;text-align:' + v.align + ';border:1px ' + v.rule + ' ' + v.border + ';">' + person(list[j] || {}, j) + '</td>';
                }
                if (i + 1 === list.length) body += '<td style="width:50%;"></td>';
                body += '</tr></table>';
            }
        }
        return moduleFrame(theme, '每周之星', body || '<p style="margin:0;color:' + v.muted + ';">本周之星暂未更新</p>');
    }

    function footer(theme, dateInfo, editor, esc) {
        var v = get(theme), m = moduleLayout(theme);
        var qr = '<img src="https://campus.example.com/images/gzh.jpg" width="144" height="144" style="width:144px;max-width:100%;height:auto;display:block;margin:0 auto;background:#fff;padding:5px;box-sizing:border-box;" alt="校园墙二维码" loading="eager" data-wechat-qr="true">';
        var copy = '<p style="margin:0 0 10px;font-family:' + v.font + ';font-size:21px;font-weight:700;">校园墙</p><p style="margin:0;font-size:13px;line-height:1.9;">扫码关注，分享身边的美好<br>点赞、收藏，或分享给朋友</p>';
        var sign = '<p style="margin:18px 0 0;padding-top:12px;border-top:1px ' + v.rule + ' ' + v.border + ';font-size:12px;line-height:1.9;color:' + v.muted + ';">' + (editor ? '本期编辑：' + esc(editor) + '<br>' : '') + esc(String(dateInfo.year || '')) + ' 校园墙<br>感谢阅读 · 期待下次相见</p>';
        var link = '<p style="margin:14px 0 0;font-size:12px;overflow-wrap:anywhere;word-break:break-all;color:' + v.accent + ';">https://campus.example.com</p>';
        var content;
        if (m.footer === 'side' || m.footer === 'colophon') {
            content = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;border-collapse:collapse;"><tr><td style="width:43%;padding-right:12px;vertical-align:top;">' + qr + '</td><td style="vertical-align:top;">' + copy + '</td></tr></table>' + link + sign;
        } else if (m.footer === 'signed') {
            content = copy + '<section style="margin:22px 0;text-align:center;">' + qr + link + '</section><section style="text-align:right;">' + sign + '</section>';
        } else if (m.footer === 'ticket') {
            content = copy + '<section style="margin:20px 0;padding:20px 0;border-top:2px dashed ' + v.border + ';border-bottom:2px dashed ' + v.border + ';">' + qr + link + '</section>' + sign;
        } else {
            content = '<section style="text-align:center;">' + copy + '<section style="margin-top:22px;">' + qr + '</section>' + link + sign + '</section>';
        }
        return moduleFrame(theme, theme.name + ' / 本期结束', content);
    }

    function factList(theme, items, esc) {
        var v = get(theme), m = moduleLayout(theme);
        function value(item) {
            return '<strong style="display:block;font-family:' + v.font + ';font-size:' + (m.weather === 'hero' ? '28' : '21') + 'px;line-height:1.6;color:' + v.accent + ';overflow-wrap:anywhere;">' + esc(String(item[1])) + '</strong><span style="font-size:12px;color:' + v.muted + ';">' + esc(item[0]) + '</span>';
        }
        if (m.weather === 'rows') {
            return items.map(function(item) {
                return '<section style="padding:10px 0 10px 14px;border-left:2px ' + v.rule + ' ' + v.accent + ';border-bottom:1px solid ' + v.border + ';margin-bottom:8px;">' + value(item) + '</section>';
            }).join('');
        }
        return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;border-collapse:collapse;"><tr>' + items.map(function(item) {
            return '<td style="width:' + (100 / items.length) + '%;padding:10px 4px;vertical-align:top;text-align:' + v.align + ';border-bottom:2px ' + v.rule + ' ' + v.border + ';">' + value(item) + '</td>';
        }).join('') + '</tr></table>';
    }

    function readingStats(theme, minutes, posts, esc) {
        return '<!-- mp-text-stats-start -->' + moduleFrame(theme, '阅读统计', factList(theme, [['全文字数', '__MP_VISIBLE_TEXT_COUNT__'], ['阅读分钟', minutes], ['精选帖子', posts]], esc)) + '<!-- mp-text-stats-end -->';
    }

    function campusStats(theme, total, esc) {
        return moduleFrame(theme, '今日校园', factList(theme, [['篇新帖子', total]], esc));
    }

    function categories(theme, entries, esc) {
        var v = get(theme), m = moduleLayout(theme);
        var names = { daily: '日常', confession: '表白', help: '求助', secondhand: '二手', club: '社团', other: '其他' };
        var body = entries.map(function(entry) {
            var name = names[entry.category] || entry.category || '其他';
            var text = '<span style="font-family:' + v.font + ';font-size:15px;">' + esc(String(name)) + '</span><strong style="margin-left:12px;font-size:16px;color:' + v.accent + ';">' + esc(String(entry.cnt == null ? 0 : entry.cnt)) + '</strong>';
            var style = m.weather === 'rows'
                ? 'display:block;padding:12px 0;border-bottom:1px ' + v.rule + ' ' + v.border + ';'
                : 'display:inline-block;vertical-align:top;margin:0 8px 10px 0;padding:9px 12px;border:1px ' + v.rule + ' ' + v.border + ';background:' + v.paper + ';';
            return '<section style="' + style + 'overflow-wrap:anywhere;max-width:100%;box-sizing:border-box;">' + text + '</section>';
        }).join('');
        return moduleFrame(theme, '热门分类', body);
    }

    function history(theme, data, esc) {
        var v = get(theme), m = moduleLayout(theme);
        var parts = String(data.title || '').split(' ');
        var date = parts.length > 1 ? parts[0] : '';
        var event = parts.length > 1 ? parts.slice(1).join(' ') : data.title;
        var dateHtml = '<p style="margin:0 0 12px;font-family:' + v.font + ';font-size:' + (m.weather === 'hero' ? '28' : '16') + 'px;color:' + v.accent + ';">' + esc(date) + '</p>';
        var text = '<p style="margin:0;font-size:15px;line-height:2;overflow-wrap:break-word;">' + esc(event || '') + '</p>';
        var style = m.weather === 'rows' ? 'border-left:2px ' + v.rule + ' ' + v.accent + ';padding-left:16px;' : 'text-align:' + v.align + ';padding:12px 0;border-top:1px ' + v.rule + ' ' + v.border + ';';
        return moduleFrame(theme, '历史上的今天', '<section style="' + style + '">' + dateHtml + text + '</section>');
    }

    function countdown(theme, days, percent, esc) {
        var v = get(theme);
        var body = factList(theme, [['距离高考 / 天', days], ['备考进度', percent + '%']], esc);
        body += '<section style="height:4px;margin-top:18px;background:' + v.border + ';"><section style="height:4px;width:' + Math.max(0, Math.min(100, Number(percent) || 0)) + '%;background:' + v.accent + ';"></section></section><p style="margin:10px 0 0;font-size:12px;text-align:' + v.align + ';color:' + v.muted + ';">继续加油</p>';
        return moduleFrame(theme, '高考倒计时', body);
    }

    function songPalette(theme) {
        var v = get(theme);
        return { accent: v.accent, bg: v.paper, light: v.border, border: v.border, text: v.ink };
    }

    function songList(theme, songs, weekly, esc) {
        var v = get(theme), l = layout(theme), m = moduleLayout(theme);
        return songs.map(function(song, index) {
            var requester = weekly
                ? (song.is_anonymous ? '匿名同学' : song.requester_name || '一位同学')
                : (song.is_anonymous ? '匿名用户' : song.nickname || song.username || '同学');
            var heading = '<p style="margin:0 0 4px;font-family:' + v.font + ';font-size:18px;font-weight:700;line-height:1.7;">' + esc(song.song_name || (weekly ? '未命名歌曲' : '')) + '</p>';
            var artist = song.artist || (weekly ? '未知歌手' : '');
            if (artist) heading += '<p style="margin:0 0 10px;font-size:12px;color:' + v.muted + ';">' + esc(artist) + '</p>';
            var detail = '<p style="margin:0;font-size:12px;line-height:1.9;color:' + v.muted + ';">' + (weekly ? '点歌：' : '审核通过 / ') + esc(requester) + '</p>';
            if (!weekly && song.to_whom) detail += '<p style="margin:8px 0 0;font-size:13px;">送给 ' + esc(song.to_whom) + '</p>';
            if (!weekly && song.message) detail += '<p style="margin:8px 0 0;font-size:13px;line-height:1.9;">' + esc(song.message.length > 30 ? song.message.substring(0, 30) + '...' : song.message) + '</p>';
            var number = '<span style="font-family:' + v.font + ';font-size:22px;color:' + v.accent + ';">' + String(index + 1).padStart(2, '0') + '</span>';
            if (m.weather === 'rows') {
                return '<section style="margin:16px 0;padding:12px 0 12px 14px;border-left:2px ' + v.rule + ' ' + v.accent + ';overflow-wrap:anywhere;">' + number + heading + detail + '</section>';
            }
            if (m.weather === 'hero') {
                return '<section style="margin-top:18px;padding:18px 0;text-align:' + v.align + ';border-top:2px ' + v.rule + ' ' + v.border + ';overflow-wrap:anywhere;">' + number + heading + detail + '</section>';
            }
            return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;border-collapse:collapse;margin-top:16px;"><tr><td style="width:38px;vertical-align:top;border-top:1px solid ' + v.border + ';padding-top:12px;">' + number + '</td><td style="vertical-align:top;padding:12px 0;border-top:1px solid ' + v.border + ';overflow-wrap:anywhere;">' + heading + detail + '</td></tr></table>';
        }).join('');
    }

    function recentSongs(theme, songs, esc) {
        return moduleFrame(theme, '最近点歌', songList(theme, songs, false, esc));
    }

    function weeklySongs(theme, data, esc) {
        var songs = data && Array.isArray(data.songs) ? data.songs : [];
        if (!songs.length) return '';
        var v = get(theme);
        var caption = '<p style="margin:0;font-size:12px;line-height:1.8;color:' + v.muted + ';">' + esc(data.week_label || '') + ' / 审核通过 ' + songs.length + ' 首</p>';
        var note = '<p style="margin:16px 0 0;font-size:11px;line-height:1.8;color:' + v.muted + ';">具体播放日期和时段不另行通知，请留意校园广播。</p>';
        return moduleFrame(theme, esc(data.period_label || '本周') + '审核通过歌单', caption + songList(theme, songs, true, esc) + note);
    }

    function dailyHeading(theme, count) {
        return moduleFrame(theme, '每日推歌', '<p style="margin:0;font-size:13px;">本期共 ' + count + ' 首</p>');
    }

    function dailySong(theme, html, index) {
        var v = get(theme), l = layout(theme);
        // 保留所选歌曲卡的结构、内容及音乐占位；外层沿用整篇刊物版式。
        return '<section style="margin:24px 16px 0;background:' + v.surface + ';color:' + v.ink + ';' + l.card + '"><section style="' + l.inner + '"><p style="margin:0 0 14px;padding-bottom:10px;border-bottom:1px ' + v.rule + ' ' + v.border + ';font-family:' + v.font + ';font-size:13px;text-align:' + v.align + ';color:' + v.accent + ';">第 ' + (index + 1) + ' 首</p>' + html + '</section></section>';
    }

    function sample(theme) {
        var v = get(theme), l = layout(theme);
        // 与正文复用边框结构，缩略图只压缩尺寸，不使用另一个随机色块。
        return '<span class="preview-edition-sample" aria-hidden="true" style="background:' + v.paper + ';' + l.card + ';padding:7px 4px;--edition-accent:' + v.accent + ';--edition-border:' + v.border + ';"><span></span><i></i><i></i></span>';
    }

    function swatch(theme) {
        var v = get(theme);
        return 'background:' + v.paper + ';--edition-accent:' + v.accent + ';--edition-border:' + v.border + ';';
    }

    return { get: get, header: header, swatch: swatch, layout: layout, sectionHeading: sectionHeading, postOpen: postOpen, bodyStyle: bodyStyle, sample: sample, weather: weather, quote: quote, stars: stars, footer: footer, readingStats: readingStats, campusStats: campusStats, categories: categories, history: history, countdown: countdown, songPalette: songPalette, recentSongs: recentSongs, weeklySongs: weeklySongs, dailyHeading: dailyHeading, dailySong: dailySong };
})();
