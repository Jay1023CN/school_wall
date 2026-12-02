"""Build README graphics from project colors and example data.

Install Playwright, Pillow and a CJK system font. Run python3 -m playwright
install chromium, then python3 docs/readme_art.py. Set WALL_BROWSER_CHANNEL
to use an installed browser such as msedge.
"""

import base64
import io
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import subprocess
from threading import Thread
from urllib.parse import urlsplit
from xml.sax.saxutils import escape

from PIL import Image
from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs/public/readme"
COLORS = {
    "paper": "#faf6f0",
    "ink": "#3a2d28",
    "muted": "#574943",
    "pink": "#e8698a",
    "accent": "#a63458",
    "blush": "#f7e2e7",
    "line": "#e5d8ce",
    "grid": "#ded1c4",
    "night": "#181515",
}
FONT = "Google Sans, PingFang SC, Noto Sans SC, Microsoft YaHei, sans-serif"
ICONS = dict(re.findall(r'<symbol id="([^"]+)"[^>]*>(.*?)</symbol>',
                        (ROOT / "frontend/images/home-icons.svg").read_text(), re.S))


def svg(width, height, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">{body}</svg>'


def text(value, x, y, size, *, color="ink", weight=600, length=None):
    fit = f' textLength="{length}" lengthAdjust="spacingAndGlyphs"' if length else ""
    return (f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" font-weight="{weight}"'
            f' fill="{COLORS[color]}"{fit}>{escape(value)}</text>')


def icon(name, x, y, size, color="accent"):
    return (f'<g transform="translate({x} {y}) scale({size / 24})" fill="none" '
            f'stroke="{COLORS[color]}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'
            f'{ICONS[name]}</g>')


def hero():
    phone = base64.b64encode((OUT / "mobile.png").read_bytes()).decode()
    return svg(800, 302, f"""
      <defs>
        <pattern id="paper-grid" width="19" height="19" patternUnits="userSpaceOnUse">
          <path d="M19 0H0V19" fill="none" stroke="{COLORS['grid']}" stroke-opacity=".55"/>
        </pattern>
        <clipPath id="phone"><rect x="525" y="27" width="210" height="405" rx="17"/></clipPath>
      </defs>
      <rect width="800" height="302" fill="{COLORS['paper']}"/>
      <path d="M399 0H800V302H440Q495 246 480 174T399 0" fill="url(#paper-grid)"/>
      <path d="M563 302C449 258 409 148 470 70C537 -21 751 0 800 103V302Z" fill="{COLORS['blush']}"/>
      <path d="M440 222C492 132 627 88 784 114M466 261C553 180 682 159 795 182"
        fill="none" stroke="{COLORS['pink']}" stroke-opacity=".39"/>
      <g transform="rotate(8 635 167)">
        <rect x="525" y="27" width="210" height="405" rx="17" fill="{COLORS['night']}"/>
        <image href="data:image/png;base64,{phone}" x="525" y="27" width="210" height="454.46"
          preserveAspectRatio="xMinYMin meet" clip-path="url(#phone)"/>
        <rect x="525" y="27" width="210" height="405" rx="17" fill="none" stroke="{COLORS['night']}"/>
      </g>
      {icon('wall', 56, 50, 33)}
      <path d="M101 67H143" stroke="{COLORS['pink']}" stroke-width="2"/>
      {text('校园墙', 53, 183, 93, weight=680, length=274)}
      {text('Campus Wall', 58, 225, 26, color='muted', weight=550)}
    """)


def entry(title, description, symbol, fill):
    return svg(266, 86, f"""
      <rect x="2" y="3" width="262" height="80" rx="10" fill="{COLORS[fill]}" stroke="{COLORS['line']}"/>
      {icon(symbol, 17, 29, 24)}
      {text(title, 52, 36, 19, weight=670)}
      {text(description, 52, 59, 14, color='muted', weight=480)}
      <path d="M229 43h16m-6-6 6 6-6 6" fill="none" stroke="{COLORS['accent']}"
        stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"/>
    """)


def section(title, symbol):
    return svg(600, 72, f"""
      <rect x="0" y="1" width="600" height="70" rx="7" fill="{COLORS['paper']}"/>
      <path d="M0 63H600" stroke="{COLORS['line']}"/>
      <path d="M0 63H58" stroke="{COLORS['pink']}" stroke-width="3"/>
      {icon(symbol, 20, 23, 26)}
      {text(title, 62, 45, 31, weight=670)}
    """)


class DemoHandler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        return super().translate_path(path.removeprefix("/school_wall"))

    def log_message(self, *_):
        pass


def capture(browser, origin, filename, route, viewport, color_scheme="light"):
    page = browser.new_page(viewport=viewport, device_scale_factor=2,
                            color_scheme=color_scheme, reduced_motion="reduce")
    page.route("**/*", lambda request: request.continue_()
               if urlsplit(request.request.url).netloc == urlsplit(origin).netloc else request.abort())
    page.goto(origin + "/school_wall/" + route, wait_until="domcontentloaded")
    if route == "radio.html":
        page.locator(".slot-card-item").first.click()
        expect(page.locator("#dateCardsGrid")).to_be_visible()
    elif route == "admin/":
        expect(page.locator("#stat-total-posts")).to_contain_text("6")
        page.locator('.stat-more[data-panel="posts"]').first.click()
        expect(page.locator('#panel-posts [data-action-name="approvePost"]').first).to_be_visible()
    else:
        expect(page.locator(".post-card").first).to_be_visible()
        expect(page.locator("#sideCheckin time")).to_be_visible()
        expect(page.locator("#hitokotoText")).to_contain_text("把普通的日子")
        if viewport["width"] > 768:
            expect(page.locator("#weatherTemp")).to_contain_text("23")
    page.add_style_tag(content="#campus-demo-bar{display:none!important}.navbar{top:0!important}")
    page.evaluate("document.fonts.ready")
    page.evaluate("window.scrollTo(0,0)")
    image = Image.open(io.BytesIO(page.screenshot(animations="disabled")))
    image.thumbnail((1600, 2000), Image.Resampling.LANCZOS)
    image.save(OUT / filename, optimize=True)
    page.context.close()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run(["npm", "run", "build:demo"], cwd=ROOT, check=True)
    handler = partial(DemoHandler, directory=str(ROOT / ".pages-demo"))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as playwright:
        Thread(target=server.serve_forever, daemon=True).start()
        origin = f"http://127.0.0.1:{server.server_port}"
        browser = playwright.chromium.launch(channel=os.environ.get("WALL_BROWSER_CHANNEL"))
        try:
            desktop = {"width": 1440, "height": 970}
            capture(browser, origin, "home.png", "", desktop)
            capture(browser, origin, "radio.png", "radio.html", {"width": 1280, "height": 938})
            capture(browser, origin, "moderation.png", "admin/", desktop)
            capture(browser, origin, "mobile.png", "", {"width": 390, "height": 844}, "dark")
            assets = {
                "banner.png": (800, 302, hero()),
                "open-demo.png": (266, 86, entry("在线体验", "浏览校园动态", "wall", "blush")),
                "start-local.png": (266, 86, entry("本地启动", "搭建自己的校园墙", "settings", "paper")),
                "documentation.png": (266, 86, entry("项目文档", "查找功能与配置", "write", "paper")),
                "section-preview.png": (600, 72, section("界面预览", "eye")),
                "section-start.png": (600, 72, section("本地启动", "settings")),
                "section-architecture.png": (600, 72, section("架构与开发", "wall")),
            }
            base64_font = base64.b64encode(
                (ROOT / "frontend/fonts/google-sans/latin-v76.woff2").read_bytes()
            ).decode()
            render_style = (
                "<style>body{margin:0}svg{display:block}"
                '@font-face{font-family:"Google Sans";font-weight:400 700;'
                f'src:url(data:font/woff2;base64,{base64_font}) format("woff2")}}'
                "</style>"
            )
            for name, (width, height, markup) in assets.items():
                page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=2)
                page.set_content(render_style + markup)
                page.evaluate("document.fonts.ready")
                png = page.screenshot(omit_background=True)
                if not Image.open(io.BytesIO(png)).getbbox():
                    raise RuntimeError(f"PNG 内容为空：{name}")
                (OUT / name).write_bytes(png)
                page.context.close()
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    main()
