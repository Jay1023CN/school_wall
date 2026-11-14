"""管理功能搜索：真实页面、模拟 API，验证独立入口、键盘和角色可见范围。"""
import functools
import json
import os
import threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'output' / 'admin-function-search'

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    server = None
    origin = os.environ.get('WALL_CHECK_ORIGIN')
    if not origin:
        server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT / 'public')))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_port}'
    url = origin + '/admin/index.html' + os.environ.get('WALL_CHECK_QUERY', '')
    results = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel='msedge', headless=True)
            for role, width in [(r, 1440) for r in ['super_admin', 'admin', 'reviewer', 'radio_admin', 'user', None]] + [('super_admin', 1025)]:
                page = browser.new_page(viewport={'width': width, 'height': 900})
                if role:
                    page.add_init_script("localStorage.setItem('token','fixture');localStorage.setItem('user',JSON.stringify(" + json.dumps({'id': 999, 'role': role, 'nickname': '搜索验收'}) + "));localStorage.setItem('admin_last_panel','posts');")
                def api(route):
                    data = [] if '/mp/hot-posts' in route.request.url else {'posts': [], 'users': [], 'songs': [], 'total': 0, 'totalPages': 0}
                    route.fulfill(json={'code': 200, 'data': data})
                page.route('**/api/**', api)
                page.goto(url, wait_until='networkidle')
                search = page.locator('#topbar-search-input')
                if width == 1025: page.evaluate("document.documentElement.dataset.theme='dark'")
                if role in ['user', None]:
                    assert not search.is_visible()
                    results.append({'role': role, 'result': 'PASS: login gate'})
                    page.close()
                    continue
                search.fill('推送')
                if role != 'super_admin':
                    assert page.locator('#topbar-search-empty').is_visible()
                    assert page.locator('#topbar-search-results button').count() == 0
                else:
                    assert page.get_by_role('option', name='公众号推送', exact=True).is_visible()
                    popup = page.locator('#topbar-search-popup').bounding_box()
                    assert popup['x'] >= 0 and popup['x'] + popup['width'] <= width
                    page.screenshot(path=str(OUT / f'search-push-{width}.png'))
                    page.locator('#panel-title').click()
                    assert search.get_attribute('aria-expanded') == 'false'
                    search.fill(''); search.fill('推送')
                    search.dispatch_event('keydown', {'key': 'Enter', 'isComposing': True})
                    assert page.url == url, '输入法确认不应触发跳转'
                    search.press('Escape')
                    assert search.get_attribute('aria-expanded') == 'false'
                    search.fill('不可能存在的功能')
                    assert page.locator('#topbar-search-empty').is_visible()
                    search.press('Enter')
                    assert page.url == url
                    search.fill('管理')
                    options = page.get_by_role('option')
                    assert options.count() > 1
                    search.press('ArrowDown')
                    assert search.get_attribute('aria-activedescendant') == options.nth(1).get_attribute('id')
                    search.press('ArrowUp')
                    assert search.get_attribute('aria-activedescendant') == options.first.get_attribute('id')
                    search.fill('用户')
                    page.get_by_role('option', name='用户管理', exact=True).click()
                    assert page.locator('#panel-title').inner_text() == '用户管理'
                    search.fill('用户'); search.press('Escape')
                    search.fill('点歌'); search.press('Enter')
                    assert page.locator('#panel-title').inner_text() == '点歌管理'
                    search.fill('积分')
                    assert page.get_by_role('option', name='积分运营', exact=True).is_visible()
                    search.fill('推送')
                    page.route('**/admin/mp-draft', lambda route: route.fulfill(body='<main>推送入口验收</main>', content_type='text/html'))
                    search.press('Enter')
                    page.wait_for_url('**/admin/mp-draft')
                if role != 'super_admin':
                    search.fill('用户')
                    assert page.locator('#topbar-search-results button').count() == (1 if role == 'admin' else 0)
                    search.fill('点歌' if role == 'radio_admin' else '帖子')
                    search.press('Enter')
                    assert page.locator('#panel-title').inner_text() == ('点歌管理' if role == 'radio_admin' else '帖子管理')
                results.append({'role': role, 'width': width, 'result': 'PASS'})
                page.close()
            browser.close()
        (OUT / ('online.json' if server is None else 'local.json')).write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
        print(json.dumps(results, ensure_ascii=False))
    finally:
        if server: server.shutdown(); server.server_close()

if __name__ == '__main__': main()
