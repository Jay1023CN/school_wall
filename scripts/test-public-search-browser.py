"""帖子新旧链接及首屏渲染回归；使用本地页面和模拟接口。"""
import functools
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if urlparse(self.path).path.startswith('/post/'):
            self.path = '/post-detail.html'
        try:
            return super().do_GET()
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            pass

def main():
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(ROOT / 'public')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}'
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=os.environ.get('WALL_BROWSER_CHANNEL', 'msedge'), headless=True)
        for width in [393, 768, 769, 1440]:
            for theme in ['light', 'dark']:
                for url in ['/post/42', '/post-detail.html?id=42']:
                    context = browser.new_context(viewport={'width': width, 'height': 900}, color_scheme=theme, reduced_motion='reduce')
                    context.add_init_script(f"localStorage.setItem('theme', '{theme}')")
                    page = context.new_page()
                    errors, paths = [], []
                    page.on('pageerror', lambda error: errors.append(str(error)))
                    page.route('**/*', lambda route: route.continue_() if urlparse(route.request.url).netloc == urlparse(origin).netloc else route.abort())
                    def api(route):
                        path = urlparse(route.request.url).path
                        paths.append(path)
                        if path == '/api/posts/42':
                            data = {'id': 42, 'title': '校园消息', 'content': '今天校园里发生的事', 'status': 'approved', 'is_anonymous': 1, 'images': [], 'comments': [], 'created_at': '2026-10-27'}
                        elif path == '/api/site-info':
                            data = {'anon_comment': False}
                        else:
                            data = {}
                        route.fulfill(json={'code': 200, 'data': data})
                    page.route('**/api/**', api)
                    page.goto(origin + url, wait_until='domcontentloaded')
                    expect(page.locator('#postDetail')).to_contain_text('校园消息')
                    expect(page.locator('#postDetail')).to_contain_text('今天校园里发生的事')
                    expect(page.locator('link[rel="canonical"]')).to_have_attribute('href', origin + '/post/42')
                    expect(page.locator('meta[property="og:url"]')).to_have_attribute('content', origin + '/post/42')
                    assert '/api/posts/42' in paths
                    assert not any('post-detail.html' in path for path in paths)
                    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (width, theme, url)
                    assert not errors, errors
                    print('PASS', width, theme, url, flush=True)
                    context.close()
        for state in ['pending', 'missing']:
            context = browser.new_context(viewport={'width': 393, 'height': 900})
            page = context.new_page()
            page.route('**/*', lambda route: route.continue_() if urlparse(route.request.url).netloc == urlparse(origin).netloc else route.abort())
            def unavailable(route):
                path = urlparse(route.request.url).path
                if path == '/api/posts/42':
                    if state == 'pending':
                        route.fulfill(json={'code': 200, 'data': {'id': 42, 'title': '待审核', 'content': '私有内容', 'status': 'pending', 'images': [], 'comments': []}})
                    else:
                        route.fulfill(json={'code': 404, 'message': '帖子不存在'})
                else:
                    route.fulfill(json={'code': 200, 'data': {}})
            page.route('**/api/**', unavailable)
            page.goto(origin + '/post-detail.html?id=42', wait_until='domcontentloaded')
            expect(page.locator('meta[name="robots"][data-detail-noindex]')).to_have_attribute('content', 'noindex, nofollow')
            assert page.locator('link[rel="canonical"]').count() == 0
            print('PASS', state, flush=True)
            context.close()
        browser.close()
    server.shutdown()

if __name__ == '__main__':
    main()
