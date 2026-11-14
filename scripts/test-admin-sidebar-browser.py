"""后台侧栏：响应式、深浅色、键盘和抽屉状态回归（本地模拟 API）。"""
import functools
import json
import threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'output' / 'admin-sidebar'
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

def fixture(route):
    route.fulfill(json={'code':200,'data':{'posts':[], 'users':[], 'songs':[], 'total':0, 'totalPages':0, 'pendingPosts':120, 'pendingSongs':39}})

def check_badges(page, collapsed=False):
    for name, text in [('songs','39'),('posts','99+')]:
        link=page.locator('.sidebar-link[data-panel="'+name+'"]')
        if not link.is_visible(): continue
        badge=link.locator('.link-badge')
        assert badge.is_visible() and badge.inner_text()==text
        box=badge.bounding_box(); icon=link.locator('.link-icon').bounding_box(); row=link.bounding_box()
        assert box['x']>=row['x'] and box['x']+box['width']<=row['x']+row['width']+1
        if collapsed:
            assert box['y']<icon['y'] and box['x']>icon['x']
            assert abs(icon['x']+icon['width']/2-(row['x']+row['width']/2))<=1
        else:
            assert box['x']>icon['x']+icon['width']
            assert abs(box['y']+box['height']/2-(row['y']+row['height']/2))<=1

def check(browser, origin, width, theme, role='super_admin'):
    page=browser.new_page(viewport={'width':width,'height':900},reduced_motion='reduce')
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("localStorage.setItem('admin-theme',"+json.dumps(theme)+");localStorage.setItem('token','fixture');localStorage.setItem('user',JSON.stringify("+json.dumps({'id':999,'role':role,'nickname':'校园管理员','avatar':'/uploads/avatars/default.png'})+"));localStorage.setItem('admin_last_panel','posts');")
    page.route('**/api/**',fixture)
    page.goto(origin+'/admin/index.html',wait_until='networkidle')
    page.locator('#adminApp').wait_for(state='visible')
    page.evaluate('(theme)=>document.documentElement.dataset.theme=theme',theme)
    sidebar=page.locator('#admin-sidebar')
    toggle=page.locator('#admin-mobile-toggle')
    if width<=768:
        assert sidebar.evaluate('el=>el.inert')
        assert sidebar.bounding_box()['x']+sidebar.bounding_box()['width']<=1
        toggle.click()
        assert sidebar.evaluate('el=>!el.inert')
        assert page.locator('.admin-main').evaluate('el=>el.inert')
        assert page.evaluate('getComputedStyle(document.body).overflow')=='hidden', page.evaluate('getComputedStyle(document.body).overflow')
        assert abs(sidebar.bounding_box()['x'])<=1
        assert sidebar.bounding_box()['width']<=width-48
        check_badges(page)
        close=page.locator('#sidebar-close-btn')
        assert close.evaluate('el=>document.activeElement===el')
        page.locator('#btn-logout').focus();page.keyboard.press('Tab')
        assert page.locator('.sidebar-logo').evaluate('el=>document.activeElement===el')
        page.evaluate('document.activeElement.blur()');page.screenshot(path=str(OUT/f'{width}-{theme}-{role}-open.png'))
        close.click()
        assert toggle.evaluate('el=>document.activeElement===el')
        assert not page.locator('.admin-main').evaluate('el=>el.inert')
        toggle.click();page.keyboard.press('Escape')
        assert toggle.get_attribute('aria-expanded')=='false'
        toggle.click();page.locator('#sidebar-overlay').click(position={'x':width-12,'y':100})
        assert toggle.get_attribute('aria-expanded')=='false'
        page.screenshot(path=str(OUT/f'{width}-{theme}-{role}-closed.png'))
        toggle.click();sidebar.locator('.sidebar-link[data-panel="songs"]').click()
        assert toggle.get_attribute('aria-expanded')=='false'
        assert page.locator('#panel-title').inner_text()=='点歌管理'
    else:
        assert sidebar.bounding_box()['width']==224
        assert not sidebar.evaluate('el=>el.inert')
        assert not toggle.is_visible()
        assert page.locator('.admin-main').bounding_box()['x']==224
        check_badges(page)
        page.screenshot(path=str(OUT/f'{width}-{theme}-{role}.png'))
        collapse=page.locator('#sidebar-collapse-btn');collapse.click()
        page.wait_for_function("document.querySelector('#admin-sidebar').getBoundingClientRect().width===72")
        assert page.locator('.admin-main').bounding_box()['x']==72
        assert collapse.get_attribute('aria-label')=='展开菜单'
        check_badges(page,collapsed=True)
        page.screenshot(path=str(OUT/f'{width}-{theme}-{role}-collapsed.png'))
        page.set_viewport_size({'width':390,'height':900});toggle.click()
        assert sidebar.locator('.sidebar-link:visible .link-text').first.is_visible()
        page.set_viewport_size({'width':width,'height':900})
        page.wait_for_function("!document.querySelector('.admin-main').inert")
        assert not page.locator('.admin-main').evaluate('el=>el.inert')
        assert not sidebar.evaluate('el=>el.inert')
        assert page.evaluate('getComputedStyle(document.body).overflow')!='hidden'
        collapse.click()
    assert page.locator('.sidebar-footer').bounding_box()['y']>=0
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not errors, errors
    if role!='super_admin':
        assert not sidebar.locator('[data-super-admin-only]').first.is_visible()
    result={'width':width,'theme':theme,'role':role,'status':'PASS'}
    print(result,flush=True);page.close();return result

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(QuietHandler,directory=str(ROOT/'public')))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(channel='msedge',headless=True)
            report=[check(browser,f'http://127.0.0.1:{server.server_port}',w,t) for w in [360,390,768,769,1440] for t in ['light','dark']]
            report.extend(check(browser,f'http://127.0.0.1:{server.server_port}',w,'light',r) for w in [390,1440] for r in ['admin','radio_admin'])
            browser.close()
            (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    finally:server.shutdown();server.server_close()
if __name__=='__main__':main()
