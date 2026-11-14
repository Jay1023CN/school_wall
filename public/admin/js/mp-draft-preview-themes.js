(function (window) {
    'use strict';
    window.MPDraftPreviewThemes = [
            {
                id: 'morning-edition',
                name: '晨读校刊', kicker: 'CAMPUS MORNING EDITION',
                gradient: 'radial-gradient(circle at 14% 18%, rgba(255,255,255,.26) 0 3px, transparent 4px), radial-gradient(circle at 84% 28%, rgba(255,255,255,.2) 0 5px, transparent 6px), linear-gradient(135deg,#8d4167 0%,#be668a 48%,#667fae 100%)',
                canvas: 'repeating-linear-gradient(0deg, transparent 0 27px, rgba(126,92,121,.065) 28px), linear-gradient(135deg,#fffafb 0%,#f5f8ff 100%)',
                tagBg: 'rgba(255,255,255,.16)', tagBorder: 'rgba(255,255,255,.55)', tagText: '#ffffff', rule: 'rgba(255,255,255,.72)',
                weatherBg: 'linear-gradient(135deg,#e7f0ff 0%,#f4eaff 100%)', weatherBorder: '#b9cdec', weatherAccent: '#315f9d', weatherCard: '#ffffff', weatherMutedCard: 'rgba(255,255,255,.76)', weatherText: '#24344d', weatherMuted: '#586779', weatherShadow: 'rgba(49,95,157,.14)'
            },
            {
                id: 'club-noticeboard',
                name: '社团布告栏', kicker: 'CAMPUS NOTICEBOARD',
                gradient: 'linear-gradient(90deg,rgba(255,255,255,.09) 1px,transparent 1px), linear-gradient(0deg,rgba(255,255,255,.07) 1px,transparent 1px), linear-gradient(135deg,#5b315d 0%,#823f54 52%,#b5683e 100%)',
                canvas: 'repeating-linear-gradient(135deg,rgba(99,67,75,.04) 0 1px,transparent 1px 9px), linear-gradient(180deg,#fffaf4 0%,#fff7f8 100%)',
                tagBg: 'rgba(28,16,30,.2)', tagBorder: 'rgba(255,235,210,.7)', tagText: '#fff8ee', rule: 'rgba(255,240,215,.72)',
                weatherBg: 'linear-gradient(135deg,#fff0d6 0%,#f8e8ee 100%)', weatherBorder: '#dfb894', weatherAccent: '#8a4c35', weatherCard: '#fffdfa', weatherMutedCard: 'rgba(255,255,255,.72)', weatherText: '#462d29', weatherMuted: '#705c56', weatherShadow: 'rgba(138,76,53,.14)'
            },
            {
                id: 'library-bookmark',
                name: '图书馆书签', kicker: 'LIBRARY READING LIST',
                gradient: 'repeating-linear-gradient(90deg,rgba(255,255,255,.07) 0 2px,transparent 2px 11px), linear-gradient(135deg,#365f5a 0%,#5f8068 46%,#aa8452 100%)',
                canvas: 'radial-gradient(circle at 10% 0%,rgba(214,190,143,.19),transparent 30%), repeating-linear-gradient(0deg,transparent 0 25px,rgba(102,83,55,.055) 26px), #fffdf7',
                tagBg: 'rgba(19,50,44,.25)', tagBorder: 'rgba(249,235,195,.72)', tagText: '#fffdf6', rule: 'rgba(249,235,195,.76)',
                weatherBg: 'linear-gradient(135deg,#e3f2e9 0%,#f5ecd9 100%)', weatherBorder: '#afc9b7', weatherAccent: '#31665b', weatherCard: '#fffef9', weatherMutedCard: 'rgba(255,254,249,.74)', weatherText: '#263f38', weatherMuted: '#5d6f67', weatherShadow: 'rgba(49,102,91,.14)'
            },
            {
                id: 'field-notes',
                name: '操场天空', kicker: 'FIELD NOTES · CAMPUS SKY',
                gradient: 'radial-gradient(ellipse at 22% 15%,rgba(255,255,255,.3) 0 7%,transparent 8%), radial-gradient(ellipse at 80% 32%,rgba(255,255,255,.16) 0 8%,transparent 9%), linear-gradient(135deg,#256b96 0%,#408eb6 48%,#5c9d78 100%)',
                canvas: 'linear-gradient(115deg,rgba(119,190,224,.14) 25%,transparent 25%) 0 0/26px 26px, linear-gradient(180deg,#f6fcff 0%,#f5fff8 100%)',
                tagBg: 'rgba(15,65,91,.24)', tagBorder: 'rgba(225,248,255,.75)', tagText: '#f7fdff', rule: 'rgba(232,250,255,.78)',
                weatherBg: 'linear-gradient(135deg,#d9f3ff 0%,#e6f8ea 100%)', weatherBorder: '#9fc9d9', weatherAccent: '#1e6c8f', weatherCard: '#fbfeff', weatherMutedCard: 'rgba(251,254,255,.76)', weatherText: '#1d3c4b', weatherMuted: '#52707b', weatherShadow: 'rgba(30,108,143,.14)'
            },
            {
                id: 'evening-journal',
                name: '晚自习手账', kicker: 'EVENING STUDY JOURNAL',
                gradient: 'repeating-linear-gradient(45deg,rgba(255,255,255,.06) 0 2px,transparent 2px 12px), radial-gradient(circle at 86% 15%,rgba(255,230,173,.28) 0 5%,transparent 6%), linear-gradient(135deg,#463861 0%,#6a527d 50%,#a77963 100%)',
                canvas: 'radial-gradient(circle at 88% 0%,rgba(255,222,168,.18),transparent 28%), repeating-linear-gradient(90deg,transparent 0 31px,rgba(105,78,120,.05) 32px), #fcfaff',
                tagBg: 'rgba(26,18,45,.25)', tagBorder: 'rgba(255,234,199,.7)', tagText: '#fffaf1', rule: 'rgba(255,235,205,.76)',
                weatherBg: 'linear-gradient(135deg,#ece6fb 0%,#f8ece4 100%)', weatherBorder: '#c5b8dd', weatherAccent: '#584777', weatherCard: '#fffdfc', weatherMutedCard: 'rgba(255,253,252,.76)', weatherText: '#352c48', weatherMuted: '#675f70', weatherShadow: 'rgba(88,71,119,.14)'
            },
            {
                id: 'rainy-letter',
                name: '雨天信笺', kicker: 'RAINY DAY LETTER',
                gradient: 'radial-gradient(circle at 16% 18%,rgba(255,255,255,.20) 0 3px,transparent 4px), repeating-linear-gradient(112deg,transparent 0 16px,rgba(255,255,255,.08) 17px 18px), linear-gradient(135deg,#415777 0%,#647da0 52%,#9a7591 100%)',
                canvas: 'repeating-linear-gradient(0deg,transparent 0 29px,rgba(86,108,137,.055) 30px), linear-gradient(135deg,#f5f8fc 0%,#fdf7fa 100%)',
                tagBg: 'rgba(255,255,255,.14)', tagBorder: 'rgba(237,246,255,.70)', tagText: '#f9fcff', rule: 'rgba(237,246,255,.75)',
                weatherBg: 'linear-gradient(135deg,#e5eef8 0%,#f4eaf1 100%)', weatherBorder: '#aec3d9', weatherAccent: '#4b668b', weatherCard: '#fcfdff', weatherMutedCard: 'rgba(255,255,255,.72)', weatherText: '#2e4059', weatherMuted: '#617083', weatherShadow: 'rgba(75,102,139,.14)'
            },
            {
                id: 'campus-lab',
                name: '实验室周报', kicker: 'CAMPUS LAB NOTES',
                gradient: 'linear-gradient(90deg,rgba(255,255,255,.10) 1px,transparent 1px), linear-gradient(0deg,rgba(255,255,255,.08) 1px,transparent 1px), linear-gradient(135deg,#185a64 0%,#267c7a 50%,#5c8f74 100%)',
                canvas: 'radial-gradient(circle at 88% 8%,rgba(103,182,174,.17),transparent 25%), repeating-linear-gradient(90deg,transparent 0 24px,rgba(50,113,111,.045) 25px), #f8fffc',
                tagBg: 'rgba(12,64,69,.22)', tagBorder: 'rgba(222,255,248,.72)', tagText: '#f2fffb', rule: 'rgba(226,255,249,.78)',
                weatherBg: 'linear-gradient(135deg,#e0f5ef 0%,#eef7df 100%)', weatherBorder: '#a7cebf', weatherAccent: '#28746f', weatherCard: '#fcfffd', weatherMutedCard: 'rgba(252,255,253,.74)', weatherText: '#274c49', weatherMuted: '#5b7570', weatherShadow: 'rgba(40,116,111,.14)'
            },
            {
                id: 'yearbook',
                name: '毕业纪念册', kicker: 'YEARBOOK MEMORIES',
                gradient: 'radial-gradient(circle at 16% 22%,rgba(255,255,255,.22) 0 5px,transparent 6px), radial-gradient(circle at 84% 18%,rgba(255,244,210,.18) 0 8px,transparent 9px), linear-gradient(135deg,#8a5f49 0%,#b8865d 48%,#83739a 100%)',
                canvas: 'repeating-linear-gradient(135deg,rgba(135,103,78,.04) 0 1px,transparent 1px 10px), linear-gradient(180deg,#fffdf8 0%,#fbf8ff 100%)',
                tagBg: 'rgba(81,49,37,.21)', tagBorder: 'rgba(255,242,210,.72)', tagText: '#fffaf0', rule: 'rgba(255,240,205,.76)',
                weatherBg: 'linear-gradient(135deg,#fff0db 0%,#eee9fa 100%)', weatherBorder: '#dbc0ab', weatherAccent: '#8a604d', weatherCard: '#fffdf9', weatherMutedCard: 'rgba(255,253,249,.75)', weatherText: '#4d382f', weatherMuted: '#76675f', weatherShadow: 'rgba(138,96,77,.14)'
            },
            {
                id: 'cherry-mailbox',
                name: '樱花信箱', kicker: 'A LETTER FROM CAMPUS',
                gradient: 'radial-gradient(circle at 20% 20%,rgba(255,255,255,.3) 0 5px,transparent 6px), radial-gradient(circle at 82% 26%,rgba(255,255,255,.18) 0 8px,transparent 9px), linear-gradient(135deg,#b45e7c 0%,#dd8c9a 48%,#8f7db7 100%)',
                canvas: 'repeating-linear-gradient(135deg,rgba(190,103,132,.04) 0 1px,transparent 1px 11px), linear-gradient(180deg,#fff8fb 0%,#f9f5ff 100%)',
                tagBg: 'rgba(100,38,63,.18)', tagBorder: 'rgba(255,238,245,.76)', tagText: '#fff9fc', rule: 'rgba(255,239,247,.78)',
                weatherBg: 'linear-gradient(135deg,#ffe8ee 0%,#eee9ff 100%)', weatherBorder: '#e4b4c6', weatherAccent: '#a14d70', weatherCard: '#fffdfd', weatherMutedCard: 'rgba(255,253,253,.76)', weatherText: '#503542', weatherMuted: '#806674', weatherShadow: 'rgba(161,77,112,.14)'
            },
            {
                id: 'blue-screening',
                name: '蓝调放映室', kicker: 'CAMPUS SCREENING ROOM',
                gradient: 'radial-gradient(circle at 76% 18%,rgba(255,255,255,.22) 0 5px,transparent 6px), linear-gradient(135deg,#263b70 0%,#3d6ca1 52%,#6d8ac1 100%)',
                canvas: 'repeating-linear-gradient(0deg,transparent 0 25px,rgba(55,91,146,.05) 26px), linear-gradient(135deg,#f5f8ff 0%,#f8fbff 100%)',
                tagBg: 'rgba(18,34,74,.24)', tagBorder: 'rgba(230,241,255,.74)', tagText: '#f8fbff', rule: 'rgba(230,242,255,.78)',
                weatherBg: 'linear-gradient(135deg,#e1edff 0%,#e6f6ff 100%)', weatherBorder: '#a9c4e7', weatherAccent: '#315f9f', weatherCard: '#fbfdff', weatherMutedCard: 'rgba(251,253,255,.76)', weatherText: '#263a5b', weatherMuted: '#607594', weatherShadow: 'rgba(49,95,159,.14)'
            },
            {
                id: 'cream-zine',
                name: '奶油社刊', kicker: 'THE CAMPUS ZINE',
                gradient: 'linear-gradient(135deg,#9a7049 0%,#c59663 48%,#d8a6a0 100%)',
                canvas: 'radial-gradient(circle at 8% 5%,rgba(221,182,126,.18),transparent 28%), linear-gradient(180deg,#fffdf6 0%,#fff8f0 100%)',
                tagBg: 'rgba(73,45,25,.18)', tagBorder: 'rgba(255,244,216,.76)', tagText: '#fffaf0', rule: 'rgba(255,240,207,.78)',
                weatherBg: 'linear-gradient(135deg,#fff0d9 0%,#ffece5 100%)', weatherBorder: '#dfc09d', weatherAccent: '#95643f', weatherCard: '#fffefa', weatherMutedCard: 'rgba(255,254,250,.76)', weatherText: '#523c2e', weatherMuted: '#7b6a5e', weatherShadow: 'rgba(149,100,63,.14)'
            },
            {
                id: 'blackboard-notes',
                name: '黑板手记', kicker: 'NOTES FROM THE CLASSROOM',
                gradient: 'linear-gradient(135deg,#263d3a 0%,#416357 52%,#7c906c 100%)',
                canvas: 'repeating-linear-gradient(0deg,transparent 0 29px,rgba(61,94,76,.055) 30px), #f9fff9',
                tagBg: 'rgba(14,42,35,.25)', tagBorder: 'rgba(231,255,232,.72)', tagText: '#f3fff4', rule: 'rgba(227,255,230,.76)',
                weatherBg: 'linear-gradient(135deg,#e2f2e3 0%,#eef3dc 100%)', weatherBorder: '#b7cfb4', weatherAccent: '#3c7152', weatherCard: '#fcfffb', weatherMutedCard: 'rgba(252,255,251,.76)', weatherText: '#2d4938', weatherMuted: '#657b68', weatherShadow: 'rgba(60,113,82,.14)'
            },
            {
                id: 'moon-radio',
                name: '月光电台', kicker: 'CAMPUS RADIO AFTER DARK',
                gradient: 'radial-gradient(circle at 76% 18%,rgba(255,238,188,.28) 0 8px,transparent 9px), linear-gradient(135deg,#30264f 0%,#594d85 52%,#9e7190 100%)',
                canvas: 'radial-gradient(circle at 90% 0%,rgba(147,116,187,.16),transparent 30%), linear-gradient(180deg,#faf8ff 0%,#fff8fb 100%)',
                tagBg: 'rgba(32,21,61,.25)', tagBorder: 'rgba(245,235,255,.72)', tagText: '#fffaff', rule: 'rgba(243,232,255,.78)',
                weatherBg: 'linear-gradient(135deg,#ebe7ff 0%,#f8eaf3 100%)', weatherBorder: '#c2b7dd', weatherAccent: '#5c4c88', weatherCard: '#fffdfd', weatherMutedCard: 'rgba(255,253,253,.76)', weatherText: '#39304f', weatherMuted: '#6d6580', weatherShadow: 'rgba(92,76,136,.14)'
            }
        ];
}(window));
