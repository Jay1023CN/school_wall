"""README 的横幅、章节条、按钮和功能卡（粉紫轻甜风，取自 docs/校墙整体视觉风格指南.md）。
截图（home / radio / mobile / moderation）仍由 docs/readme_art.py 生成，本脚本直接取用，不重拍。
用法：python3 docs/readme_style.py    需要 playwright（python3 -m playwright install chromium）和系统中文字体。"""
import base64, html, re
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs/public/readme"
PINK, PINK_D, PINK_L = "#FF6B9D", "#E5558A", "#FFE4EE"
VIO, VIO_L = "#A78BFA", "#EDE7FF"
YEL, YEL_L = "#F59E0B", "#FEF3C7"
GRN, GRN_L = "#10B981", "#D1FAE5"
BLU, BLU_L = "#3B82F6", "#DBEAFE"
BG, INK, MUTED, LINE = "#FAFBFE", "#1E293B", "#64748B", "#E2E8F0"
FONT = "'PingFang SC','Hiragino Sans GB','Noto Sans SC','Microsoft YaHei',-apple-system,sans-serif"
esc = html.escape

def uri(name):
    return "data:image/png;base64," + base64.b64encode((OUT / name).read_bytes()).decode()

def T(x, y, s, size=20, w=700, fill=INK, anchor="start", extra=""):
    return f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{w}" fill="{fill}" text-anchor="{anchor}" font-family="{FONT}" {extra}>{esc(s)}</text>'

DEFS = (f'<linearGradient id="gp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{PINK}"/><stop offset="1" stop-color="{VIO}"/></linearGradient>'
        f'<filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#6D4AFF" flood-opacity=".14"/></filter>'
        f'<filter id="sh2" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#6D4AFF" flood-opacity=".12"/></filter>'
        f'<pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.3" fill="{VIO}" fill-opacity=".22"/></pattern>')

def svg(w, h, body, title, bg=True):
    base = f'<rect width="{w}" height="{h}" fill="{BG}"/>' if bg else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="{esc(title)}">'
            f'<defs>{DEFS}</defs>{base}{body}</svg>')

def framed(name, x, y, w, rx=18, label="", bar=True, rot=0):
    """真实截图放进圆角窗口。返回 (svg 片段, 高度)。"""
    from PIL import Image
    iw, ih = Image.open(OUT / name).size
    h = round(w * ih / iw); top = 30 if bar else 0
    cid = "c" + re.sub(r"\W", "", f"{name}{x}{y}")
    g = (f'<g transform="rotate({rot} {x+w/2} {y+(h+top)/2})" filter="url(#sh)">'
         f'<clipPath id="{cid}"><rect x="{x}" y="{y}" width="{w}" height="{h+top}" rx="{rx}"/></clipPath>'
         f'<rect x="{x}" y="{y}" width="{w}" height="{h+top}" rx="{rx}" fill="#fff"/>'
         f'<g clip-path="url(#{cid})">')
    if bar:
        g += (f'<rect x="{x}" y="{y}" width="{w}" height="{top}" fill="#F1F5F9"/>'
              + "".join(f'<circle cx="{x+18+i*18}" cy="{y+15}" r="5" fill="{c}"/>' for i, c in enumerate(["#FF6B9D", "#F59E0B", "#10B981"])))
    g += (f'<image href="{uri(name)}" x="{x}" y="{y+top}" width="{w}" height="{h}" preserveAspectRatio="none"/></g>'
          f'<rect x="{x}" y="{y}" width="{w}" height="{h+top}" rx="{rx}" fill="none" stroke="{LINE}" stroke-width="1.5"/></g>')
    return g, h + top

files = {}

# ---------- 横幅 800×340（手机上约缩到 0.45，标题与标语仍可读）----------
b = f'<circle cx="640" cy="70" r="210" fill="{PINK_L}" opacity=".75"/><circle cx="760" cy="290" r="150" fill="{VIO_L}"/>'
b += f'<circle cx="30" cy="310" r="110" fill="{VIO_L}" opacity=".7"/><rect width="800" height="340" fill="url(#dots)" opacity=".7"/>'
b += T(40, 168, "校园墙", 100, 900, "url(#gp)", extra='textLength="300" lengthAdjust="spacingAndGlyphs"')
b += T(44, 206, "Campus Wall", 22, 700, MUTED, extra='letter-spacing="1.5"')
b += T(44, 262, "校园动态、广播点歌", 27, 800, INK) + T(44, 296, "和共建反馈。", 27, 800, INK)
d, dh = framed("home.png", 360, 62, 350, 14, rot=-3)
b += d
d2, _ = framed("mobile.png", 640, 100, 125, 22, bar=False, rot=5)
b += d2
files["banner"] = svg(800, 340, b, "校园墙 Campus Wall：校园动态、广播点歌和共建反馈，粉紫色首页预览")

# ---------- 章节条 ----------
def section(key, title, sub, glyph):
    w, h = 600, 92
    body = (f'<rect x="8" y="8" width="584" height="76" rx="24" fill="#fff" stroke="{LINE}" stroke-width="2" filter="url(#sh2)"/>'
            f'<rect x="24" y="22" width="48" height="48" rx="16" fill="url(#gp)"/>' + T(48, 56, glyph, 26, 900, "#fff", "middle")
            + T(92, 50, title, 32, 900) + T(92, 74, sub, 18, 600, MUTED))
    files[f"section-{key}"] = svg(w, h, body, title, bg=False)
section("preview", "界面预览", "公开演示里的真实页面", "◐")
section("features", "能做什么", "六件事，从发帖到上线", "✦")
section("start", "本地启动", "三步跑起来", "▶")
section("architecture", "架构与开发", "怎么连的、命令在哪", "◇")
section("docs", "文档与参与", "想改、想提问时看这里", "✎")

# ---------- 三个按钮 532×172 显示宽 266 ----------
def button(key, title, sub, glyph, primary=False):
    w, h = 266, 86
    fill = "url(#gp)" if primary else "#fff"
    tx = "#fff" if primary else INK; sx = "#fff" if primary else MUTED
    body = (f'<rect x="4" y="4" width="258" height="72" rx="22" fill="{fill}" stroke="{"none" if primary else LINE}" stroke-width="2" filter="url(#sh2)"/>'
            f'<circle cx="44" cy="40" r="20" fill="{"#ffffff40" if primary else PINK_L}"/>' + T(44, 48, glyph, 20, 900, "#fff" if primary else PINK_D, "middle")
            + T(78, 36, title, 20, 900, tx) + T(78, 58, sub, 14, 600, sx) + T(240, 48, "›", 30, 700, tx, "middle"))
    files[f"btn-{key}"] = svg(w, h, body, f"{title}，{sub}", bg=False)
button("demo", "在线体验", "浏览校园动态", "▶", True)
button("start", "本地启动", "搭建自己的校园墙", "⌘")
button("docs", "项目文档", "查找功能与配置", "✎")

# ---------- 功能卡 266×170 ----------
def feat(key, title, lines, col, light, glyph):
    w, h = 266, 176
    body = (f'<rect x="4" y="4" width="258" height="160" rx="24" fill="#fff" stroke="{LINE}" stroke-width="2" filter="url(#sh2)"/>'
            f'<rect x="22" y="22" width="44" height="44" rx="14" fill="{light}"/>' + T(44, 53, glyph, 22, 900, col, "middle")
            + T(80, 52, title, 21, 900))
    for i, l in enumerate(lines):
        body += T(24, 92 + i * 24, l, 15, 600, MUTED)
    files[f"feat-{key}"] = svg(w, h, body, f"{title}：{''.join(lines)}", bg=False)
feat("feed", "校园动态", ["发帖可带图片、投票", "或匿名；能评论、收藏", "和关注"], PINK_D, PINK_L, "✿")
feat("radio", "广播点歌", ["选时段和日期，看剩余", "名额，留一句祝福"], "#7C5CE6", VIO_L, "♪")
feat("mod", "内容审核", ["审核帖子与点歌，", "处理用户反馈"], "#B97700", YEL_L, "✓")
feat("co", "共建反馈", ["把采纳的建议登记到", "贡献墙"], "#0B8F65", GRN_L, "❤")
feat("wx", "公众号同步", ["选帖、预览图文，", "同步到草稿"], "#2563EB", BLU_L, "✉")
feat("self", "自行部署", ["Node.js + MySQL，写入", "走事务与幂等处理"], PINK_D, PINK_L, "⚙")

# ---------- 三步启动 ----------
def step(n, title, cmd, col, light):
    w, h = 266, 150
    body = (f'<rect x="4" y="4" width="258" height="134" rx="24" fill="#fff" stroke="{LINE}" stroke-width="2" filter="url(#sh2)"/>'
            f'<circle cx="42" cy="42" r="18" fill="{light}"/>' + T(42, 49, str(n), 20, 900, col, "middle") + T(70, 49, title, 20, 900)
            + f'<rect x="22" y="76" width="222" height="44" rx="12" fill="#F1F5F9"/>' + T(34, 104, cmd, 15, 700, INK, extra='font-family="SF Mono,Menlo,monospace"'))
    files[f"step-{n}"] = svg(w, h, body, f"第 {n} 步：{title}，{cmd}", bg=False)
step(1, "安装", "npm ci", PINK_D, PINK_L)
step(2, "配置", "cp config/env.example .env", "#7C5CE6", VIO_L)
step(3, "启动", "npm start", "#0B8F65", GRN_L)

# ---------- 架构小图 800×230 ----------
def node(x, y, w, t, sub, col, light):
    return (f'<rect x="{x}" y="{y}" width="{w}" height="86" rx="20" fill="#fff" stroke="{LINE}" stroke-width="2" filter="url(#sh2)"/>'
            f'<rect x="{x+14}" y="{y+14}" width="8" height="58" rx="4" fill="{col}"/>' + T(x + 36, y + 42, t, 20, 900) + T(x + 36, y + 66, sub, 14, 600, MUTED))
a = node(10, 24, 170, "前端", "原生 HTML、CSS、JS", PINK, PINK_L) + node(220, 24, 170, "Express", "页面与 API 路由", VIO, VIO_L)
a += node(430, 24, 170, "服务层", "业务逻辑与事务", YEL, YEL_L) + node(640, 24, 150, "MySQL", "业务数据", GRN, GRN_L)
for x in (184, 394, 604): a += T(x + 16, 74, "›", 34, 700, VIO, "middle")
a += node(430, 134, 360, "后台任务", "公众号同步和通知任务保存在数据库中", BLU, BLU_L)
a += f'<path d="M515 110V134" stroke="{VIO}" stroke-width="2.5" stroke-dasharray="5 5"/>'
files["arch"] = svg(800, 236, a, "架构：前端到 Express 路由、服务层、MySQL，后台任务保存在数据库", bg=False)


# ---------- 截图加窗口框（透明底，浅深色主题下都清楚）----------
for key, src, alt in [("home", "home.png", "桌面首页"), ("radio", "radio.png", "点歌页"), ("moderation", "moderation.png", "帖子审核")]:
    frag, hh = framed(src, 20, 10, 1000, 20)
    files[f"shot-{key}"] = svg(1040, hh + 50, frag, alt, bg=False)

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(device_scale_factor=2)
    for name, s in files.items():
        m = re.search(r'viewBox="0 0 (\d+) (\d+)"', s)
        pg.set_viewport_size({"width": int(m[1]), "height": int(m[2])})
        pg.set_content(f'<body style="margin:0;background:transparent">{s.replace("<svg ", "<svg style=display:block ", 1)}</body>')
        pg.wait_for_timeout(120)
        pg.screenshot(path=str(OUT / f"{name}.png"), omit_background=True)
        print("wrote", name)
    br.close()
