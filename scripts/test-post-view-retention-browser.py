"""浏览记录设置与响应式回归；仅本地静态页面和合成接口，不操作线上记录。"""
import functools
import json
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT / 'public')))
thread = threading.Thread(target=server.serve_forever, daemon=True)
thread.start()
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=os.environ.get('WALL_BROWSER_CHANNEL', 'msedge'), headless=True)
        try:
            for width, theme in [(390, 'light'), (768, 'light'), (769, 'light'), (1440, 'light'), (390, 'dark'), (1440, 'dark')]:
                context = browser.new_context(viewport={'width': width, 'height': 1000}, reduced_motion='reduce')
                page = context.new_page()
                errors = []
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.add_init_script("localStorage.setItem('token','fixture');localStorage.setItem('user',JSON.stringify({id:999,role:'super_admin',nickname:'测试管理员'}));localStorage.setItem('admin_last_panel','postviews');localStorage.setItem('admin-theme'," + json.dumps(theme) + ");")
                state = {'config': {'enabled': True, 'days': 30}, 'hold': True, 'failGet': False, 'failPut': False, 'puts': [], 'deletes': [], 'empty': False}
                pending = []

                def api(route):
                    path = urlparse(route.request.url).path
                    method = route.request.method
                    if method == 'DELETE':
                        state['deletes'].append(path)
                    if path == '/api/admin/post-views/retention':
                        if method == 'PUT':
                            state['puts'].append(route.request.post_data_json)
                            if state['failPut']:
                                route.fulfill(json={'code': 500, 'message': '保存失败，请重试'})
                                return
                            state['config'] = route.request.post_data_json
                        elif state['hold']:
                            pending.append(route)
                            return
                        elif state['failGet']:
                            route.fulfill(json={'code': 500, 'message': '读取失败'})
                            return
                        route.fulfill(json={'code': 200, 'data': state['config']})
                        return
                    rows = [] if state['empty'] else [dict(id=i, post_id=200+i, post_title=title, user_id=i, viewer_nickname='校园同学', user_email='student@example.invalid', viewer_ip='192.0.2.12', ip_region='示例市', viewed_at='2026-10-25 13:20:00') for i, title in enumerate(['周末有人一起去图书馆吗', '失物招领：教学楼捡到一把雨伞', '社团活动照片整理好了'], 1)]
                    route.fulfill(json={'code': 200, 'data': {'records': rows, 'total': len(rows), 'totalPages': 1, 'pendingPosts': 0, 'pendingSongs': 0}})

                page.route('**/api/**', api)
                page.goto(f'http://127.0.0.1:{server.server_port}/admin/index.html', wait_until='domcontentloaded')
                page.locator('#postviews-list').get_by_text('校园同学').first.wait_for()
                assert page.locator('#retention-enabled').is_disabled(), '读取前不能误保存默认值'
                assert page.locator('#retention-save').is_disabled()
                for _ in range(50):
                    if pending:
                        break
                    page.wait_for_timeout(20)
                pending.pop().fulfill(json={'code': 200, 'data': state['config']})
                state['hold'] = False
                page.wait_for_function("!document.querySelector('#retention-enabled').disabled")
                assert page.locator('#retention-days').input_value() == '30'
                assert page.locator('#retention-save').is_disabled()
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), '页面横向溢出'
                toggle = page.locator('#retention-enabled')
                assert page.locator('#retention-days').evaluate("el => getComputedStyle(el).transitionDuration") == '0s', '尊重减少动画偏好'
                if os.environ.get('WALL_BROWSER_SCREENSHOT_DIR'):
                    dest = Path(os.environ['WALL_BROWSER_SCREENSHOT_DIR'])
                    dest.mkdir(parents=True, exist_ok=True)
                    page.screenshot(path=str(dest / f'view-retention-{width}-{theme}.png'), full_page=True)
                page.locator('#retention-days').fill('7')
                assert '未保存' in page.locator('#retention-status').inner_text()
                page.locator('#retention-save').click()
                page.get_by_text('已保存，下次自动清理时生效。', exact=True).wait_for()
                assert state['puts'][-1] == {'enabled': True, 'days': 7}
                assert not state['deletes'], '保存策略不能立即删除记录'
                page.locator('#retention-days').fill('0')
                page.locator('#retention-save').click()
                assert len(state['puts']) == 1, '非法天数不得发送请求'
                page.locator('#retention-days').fill('90')
                state['failPut'] = True
                page.locator('#retention-save').click()
                page.get_by_text('保存失败，请重试', exact=True).wait_for()
                assert page.locator('#retention-days').input_value() == '90', '失败应保留编辑值'
                state['failPut'] = False
                page.locator('#retention-save').click()
                page.get_by_text('已保存，下次自动清理时生效。', exact=True).wait_for()
                page.locator('#retention-days').fill('120')
                toggle.uncheck()
                assert page.locator('#retention-days').is_disabled()
                page.locator('#retention-save').click()
                page.get_by_text('已保存，自动清理已关闭。', exact=True).wait_for()
                assert state['config'] == {'enabled': False, 'days': 120}, '关闭时也应保留已编辑的有效天数'
                # Re-enter panel to verify persisted disabled state and read-error recovery.
                state['failGet'] = True
                page.locator('.sidebar-link[data-panel="postviews"]').evaluate('(el) => el.click()')
                page.locator('#retention-retry').wait_for(state='visible')
                assert toggle.is_disabled()
                state['failGet'] = False
                page.locator('#retention-retry').click()
                page.wait_for_function("!document.querySelector('#retention-enabled').disabled")
                assert not toggle.is_checked()
                assert page.locator('#retention-days').input_value() == '120'
                state['empty'] = True
                page.locator('#postviews-search').fill('无结果')
                page.locator('#postviews-search').press('Enter')
                page.get_by_text('暂无浏览记录', exact=True).wait_for()
                assert not errors, errors
                assert not state['deletes']
                print(json.dumps({'width': width, 'theme': theme, 'loading': 'pass', 'save': 'pass', 'retry': 'pass', 'disabled': 'pass', 'empty': 'pass', 'jsErrors': errors}, ensure_ascii=False), flush=True)
                context.close()
        finally:
            browser.close()
finally:
    server.shutdown()
    server.server_close()
    thread.join(timeout=2)
