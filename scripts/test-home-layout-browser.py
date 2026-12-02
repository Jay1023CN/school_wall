"""首页布局、图标及互动专项，使用本地页面和模拟 API。"""
from __future__ import annotations

import functools
import json
import os
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "output" / "home-icons"
VIEWPORTS = [390, 768, 769, 1440, 1536, 1920, 2048]
THEMES = ["light", "dark"]
ROLES = {
    "guest": None,
    "user": {"id": 7, "username": "student", "nickname": "普通同学", "role": "user", "avatar": "/uploads/avatars/default.png"},
    "admin": {"id": 8, "username": "admin", "nickname": "管理员", "role": "admin", "avatar": "/uploads/avatars/default.png"},
}
LOCAL_IMAGE = "/images/mp-campus-cover-2026.png"
PORTRAIT_IMAGE = "/test/portrait.svg"
PORTRAIT_SVG = """<svg xmlns="http://www.w3.org/2000/svg" width="320" height="480" viewBox="0 0 320 480"><rect width="320" height="480" fill="#e8f1ed"/><rect x="24" y="28" width="272" height="424" rx="18" fill="#fff"/><circle cx="160" cy="150" r="62" fill="#a6cabb"/><path d="M104 232h112v18H104zM88 276h144v16H88zM110 326h100v14H110z" fill="#47776b"/><text x="160" y="395" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#a74466">校园活动海报</text></svg>"""


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def make_posts(category: str = "全部"):
    posts = [
        {
            "id": 101,
            "title": "给准备期中考试的同学",
            "content": "整理了一份期中复习笔记，给最近在准备考试的同学参考。语文先按课本目录梳理重点篇目，数学把错题按知识点重新归类，英语每天留出时间复盘阅读和作文。\n\n我把容易混淆的公式、常见失分点和一周复习安排都写在里面了，建议先挑自己最薄弱的一科试试，不用一开始就把计划排得太满。复习时也别忘了留一点休息时间，稳定完成每天的小目标，比临时熬夜更有效。\n\n如果你也在整理资料，欢迎在评论里补充，大家一起把它做得更好。",
            "is_anonymous": False,
            "author_id": 7,
            "author_name": "林同学",
            "author_avatar": "/uploads/avatars/default.png",
            "author_role": "user",
            "time_ago": "12分钟前",
            "ip_region": "上海",
            "likes_count": 12,
            "comments_count": 3,
            "views": 88,
            "is_liked": False,
            "is_favorited": False,
            "images": [PORTRAIT_IMAGE],
            "preview_comments": [
                {"is_anonymous": True, "content": "已收藏，感谢整理。"},
                {"is_anonymous": False, "author_id": 7, "author_name": "小周", "content": "这份资料太有用了！"},
            ],
        },
        {
            "id": 102,
            "title": "失物招领：教学楼门口的水杯",
            "content": "拾到一个蓝色水杯，已经交到一楼值班室。",
            "is_anonymous": True,
            "time_ago": "35分钟前",
            "likes_count": 2,
            "comments_count": 0,
            "views": 20,
            "is_liked": False,
            "is_favorited": False,
            "images": [PORTRAIT_IMAGE, LOCAL_IMAGE, PORTRAIT_IMAGE, LOCAL_IMAGE],
            "preview_comments": [],
        },
    ]
    if category == "help":
        return [posts[0]]
    if category not in ("全部", "daily"):
        return []
    return posts


def run_page(browser, port, width, theme):
    page = browser.new_page(viewport={'width': width, 'height': 1000})
    user = ROLES['admin']
    page.add_init_script('localStorage.setItem("theme", '+json.dumps(theme)+');localStorage.setItem("token","fixture");localStorage.setItem("user",'+json.dumps(json.dumps(user, ensure_ascii=False))+');')
    state = {'fail': False}
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    def handle(route):
        path = urlparse(route.request.url).path
        if urlparse(route.request.url).hostname != '127.0.0.1':
            route.abort(); return
        if path == PORTRAIT_IMAGE:
            route.fulfill(body=PORTRAIT_SVG, content_type='image/svg+xml'); return
        if not path.startswith('/api/'):
            route.continue_(); return
        data = {}
        if path == '/api/posts': data = {'posts': make_posts(), 'total': 2, 'has_more': False}
        elif path.endswith('/like'):
            route.fulfill(status=500 if state['fail'] else 200, json={'code':500 if state['fail'] else 200,'data':{'liked':True,'likes_count':13}}); return
        elif path.endswith('/favorite'): data = {'favorited':True}
        elif path == '/api/notices': data = [{'id':1,'title':'秋季运动会安排','content':'请参赛同学按班级通知时间到场检录。','is_top':1}]
        elif path == '/api/songs/list': data = []
        elif path == '/api/checkin/status': data = {'date':'2026-11-23','checked_in':True,'streak':2}
        elif path == '/api/proxy/hitokoto': data = {'hitokoto':'生活明朗，万物可爱','from':'校园墙'}
        elif path == '/api/hotsearch': data = ['2025年10月25日 秋季运动会']
        elif path == '/api/weather':
            route.fulfill(json={'city':'Shanghai','current':{'temperature_2m':22,'weather_code':2,'relative_humidity_2m':58,'wind_speed_10m':2}}); return
        route.fulfill(json={'code':200,'data':data})
    page.route('**/*',handle)
    page.goto(f'http://127.0.0.1:{port}/index.html',wait_until='networkidle')
    page.wait_for_selector('.post-card')
    page.evaluate('theme=>document.documentElement.setAttribute("data-theme",theme)',theme)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), (width, theme)
    assert page.locator('.side-cards-container').is_visible() == (width >= 1600)
    assert page.locator('#sideHotsearch').count() == 0
    bounds=page.locator('#themeSwitch').bounding_box()
    assert bounds['x']>=0 and bounds['x']+bounds['width']<=width, (width,bounds)
    if width >= 1600:
        assert page.locator('.side-cards-left #sideGaokao').is_visible()
        assert page.locator('.side-cards-right #sideWeather').is_visible()
        weather_y = page.locator('#sideWeather').bounding_box()['y']
        page.evaluate('window.scrollTo({top:650,behavior:"instant"})')
        assert page.evaluate('scrollY') > 0
        assert abs(page.locator('#sideWeather').bounding_box()['y'] - weather_y) < 2
        page.evaluate('window.scrollTo({top:0,behavior:"instant"})')
    assert page.locator('.home-icon use').count()>15
    assert page.request.get(f'http://127.0.0.1:{port}/images/home-icons.svg').ok
    if width >= 769:
        for selector in ['.nav-notification', '.nav-logout']:
            control = page.locator(selector).first
            for interaction in ['default', 'hover', 'focus']:
                if interaction == 'hover': control.hover()
                if interaction == 'focus': control.focus()
                box = control.locator('.nav-control-icon').evaluate("el => {const s=getComputedStyle(el);return [s.borderWidth,s.borderRadius,s.backgroundColor,s.boxShadow,s.width]}")
                assert box == ['0px','0px','rgba(0, 0, 0, 0)','none','22px'], (width, theme, selector, interaction, box)
            control.evaluate('el=>el.blur()')
    page.mouse.move(0,0)
    page.screenshot(path=str(OUTPUT/f'{width}-{theme}.png'))
    like=page.locator('.post-card').first.locator('[onclick*="toggleLike"]')
    like.click(); page.wait_for_timeout(100)
    assert 'liked' in like.get_attribute('class') and like.locator('svg').count()==1
    state['fail']=True
    like.click(); page.wait_for_timeout(100)
    assert 'liked' in like.get_attribute('class') and like.locator('svg').count()==1
    fav=page.locator('.post-card').first.locator('[onclick*="toggleFavorite"]')
    fav.click(); page.wait_for_timeout(100)
    assert 'favorited' in fav.get_attribute('class')
    calendar = page.locator('#gaokaoCard') if page.locator('#gaokaoCard').is_visible() else page.locator('#sideGaokao')
    if calendar.is_visible():
        calendar.click()
        assert calendar.locator('.home-icon').count()==1
    assert not errors, errors
    page.close()


def main():
    OUTPUT.mkdir(parents=True,exist_ok=True)
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(QuietHandler,directory=str(ROOT/'public')))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    report=[]
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(channel=os.environ.get('WALL_BROWSER_CHANNEL','msedge'),headless=True)
            for width in VIEWPORTS:
                for theme in THEMES:
                    run_page(browser,server.server_port,width,theme)
                    report.append({'width':width,'theme':theme,'status':'PASS'})
                    print(f'[home-icons] PASS {width}/{theme}: layout fits; SVG interactions work',flush=True)
            browser.close()
    finally:
        server.shutdown();server.server_close()
    (OUTPUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')

if __name__=='__main__':main()
