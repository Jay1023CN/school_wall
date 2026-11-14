"""Campus room theme switch. Local pages and mocked APIs, without production writes."""
import functools
import json
import os
import threading
from http.server import ThreadingHTTPServer
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get('WALL_GLASS_OUTPUT', '/tmp/campus-room-qa'))
OUT.mkdir(parents=True, exist_ok=True)
spec = spec_from_file_location('workflow', ROOT / 'scripts/test-campus-ui-workflow-browser.py')
workflow = module_from_spec(spec)
spec.loader.exec_module(workflow)
server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(workflow.Static, directory=str(ROOT / 'public')))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = os.environ.get('WALL_GLASS_ORIGIN', f'http://127.0.0.1:{server.server_port}')
results = []

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='msedge', headless=True)

    def setup(width=390, theme='light', motion='reduce', fallback=False, dpr=2, mobile=False, role=None):
        context = browser.new_context(
            viewport={'width': width, 'height': 844}, device_scale_factor=dpr,
            reduced_motion=motion, is_mobile=mobile, has_touch=mobile,
        )
        context.add_init_script('if(!localStorage.getItem("theme"))localStorage.setItem("theme",' + json.dumps(theme) + ');')
        if role:
            context.add_init_script('sessionStorage.setItem("token","fixture");sessionStorage.setItem("user",JSON.stringify({id:99881,nickname:"测试",role:' + json.dumps(role) + '}));')
        context.add_init_script("""
            window.glassUploads = {allocations: 0, updates: 0, maxPixels: 0};
            for (const name of ['texImage2D', 'texSubImage2D']) {
                const original = WebGL2RenderingContext.prototype[name];
                WebGL2RenderingContext.prototype[name] = function(...args) {
                    const source = args[args.length - 1];
                    if (source instanceof HTMLCanvasElement) {
                        const stats = window.glassUploads;
                        stats[name === 'texImage2D' ? 'allocations' : 'updates']++;
                        stats.maxPixels = Math.max(stats.maxPixels, source.width * source.height);
                    }
                    return original.apply(this, args);
                };
            }
        """)
        if fallback:
            context.add_init_script("""
                const get = HTMLCanvasElement.prototype.getContext;
                HTMLCanvasElement.prototype.getContext = function(type, ...args) {
                    return type.startsWith('webgl') ? null : get.call(this, type, ...args);
                };
            """)
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda message: errors.append(message.text) if message.type == 'error' and '[Campus room]' in message.text else None)

        def api(route):
            path = route.request.url.split('/api/')[-1].split('?')[0]
            data = {'site_name': '校园墙', 'posts': [], 'notifications': [], 'count': 0}
            if path == 'auth/me':
                data = {'id': 99881, 'nickname': '测试', 'role': role or 'user'}
            elif path == 'notices':
                data = []
            elif path == 'weather':
                route.fulfill(json={'city': '上海', 'current': {'temperature_2m': 21, 'relative_humidity_2m': 61, 'weather_code': 2, 'wind_speed_10m': 3}})
                return
            route.fulfill(json={'code': 200, 'data': data})

        page.route('**/api/**', api)
        if not os.environ.get('WALL_GLASS_ORIGIN'):
            page.route('https://**/*', lambda route: route.abort())
        return context, page, errors

    def theme(page):
        return page.evaluate('document.documentElement.dataset.theme || "light"')

    def wait_theme(page, wanted):
        page.wait_for_function('(document.documentElement.dataset.theme || "light") === ' + json.dumps(wanted))

    def check(page, errors, name):
        assert not errors, (name, errors)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), name
        box = page.locator('#themeSwitch').bounding_box()
        assert box and box['x'] >= 0 and box['y'] >= 0 and box['x'] + box['width'] <= page.viewport_size['width'], (name, box)
        results.append(name)
        print('PASS', name, flush=True)

    def drag(page, start, end, steps=12):
        button = page.locator('#themeSwitch')
        box = button.bounding_box()
        y = box['y'] + box['height'] / 2
        page.mouse.move(box['x'] + box['width'] * start, y)
        page.mouse.down()
        page.mouse.move(box['x'] + box['width'] * end, y, steps=steps)

    def wait_position(button, wanted):
        button.page.wait_for_function('(p) => Math.abs(Number(document.querySelector("#themeSwitch").dataset.glassPosition) - p) < .003', arg=wanted)

    if not os.environ.get('WALL_GLASS_CONTINUITY_ONLY'):
        for width in [360, 390, 768, 769, 1440]:
            for initial in ['light', 'dark']:
                context, page, errors = setup(width, initial, motion='no-preference')
                page.goto(origin + '/', wait_until='networkidle')
                button = page.locator('#themeSwitch')
                expect(button).to_have_attribute('data-glass-renderer', 'webgl2')
                expect(button).to_have_attribute('role', 'switch')
                page.screenshot(path=str(OUT / f'home-{width}-{initial}.png'))
                page.evaluate('window.switchChanges=0;document.querySelector("#themeSwitch").addEventListener("change",()=>switchChanges++)')
                button.click()
                wanted = 'dark' if initial == 'light' else 'light'
                wait_theme(page, wanted)
                page.wait_for_function('!document.documentElement.classList.contains("theme-revealing")')
                wait_position(button, 1 if wanted == 'dark' else 0)
                expect(button).to_have_attribute('aria-checked', str(wanted == 'dark').lower())
                assert page.evaluate('switchChanges') == 1
                page.reload(wait_until='networkidle')
                assert theme(page) == wanted
                check(page, errors, f'{width}-{initial}-webgl-click-persistence')
                context.close()

        for path in ['/', '/login', '/register', '/radio', '/new-post', '/profile', '/feedback', '/post/214', '/edit-profile', '/edit-post/214']:
            context, page, errors = setup()
            page.goto(origin + path, wait_until='networkidle')
            button = page.locator('#themeSwitch')
            button.focus()
            page.keyboard.press('Enter')
            wait_theme(page, 'dark')
            page.keyboard.press('Space')
            wait_theme(page, 'light')
            page.keyboard.press('End')
            wait_theme(page, 'dark')
            page.keyboard.press('Home')
            wait_theme(page, 'light')
            page.wait_for_timeout(700)
            before = button.get_attribute('data-glass-frames')
            page.wait_for_timeout(180)
            assert button.get_attribute('data-glass-frames') == before, 'reduced motion must stop at rest'
            check(page, errors, 'keyboard-reduced-' + path)
            context.close()

        context, page, errors = setup()
        page.goto(origin + '/login', wait_until='networkidle')
        button = page.locator('#themeSwitch')
        button.focus()
        page.keyboard.press('ArrowRight')
        wait_position(button, .04)
        assert theme(page) == 'light'
        for _ in range(12):
            page.keyboard.press('ArrowRight')
        wait_position(button, .52)
        wait_theme(page, 'dark')
        assert button.get_attribute('data-glass-stage') == '进入专注'
        page.keyboard.press('End')
        wait_position(button, 1)
        expect(button).to_have_attribute('data-glass-stage', '专注')
        page.keyboard.press('Home')
        wait_position(button, 0)
        expect(button).to_have_attribute('data-glass-stage', '可以打扰')
        check(page, errors, 'four-percent-arrows-live-stage')
        context.close()

        for reduced in ['reduce', 'no-preference']:
            for fallback in [False, True]:
                context, page, errors = setup(motion=reduced, fallback=fallback)
                page.goto(origin + '/login', wait_until='networkidle')
                button = page.locator('#themeSwitch')
                expect(button).to_have_attribute('data-glass-renderer', 'canvas2d' if fallback else 'webgl2')
                drag(page, .24, .83)
                page.wait_for_timeout(100)
                page.mouse.up()
                wait_theme(page, 'dark')
                wait_position(button, 1)
                drag(page, .76, .17)
                page.wait_for_timeout(100)
                page.mouse.up()
                wait_theme(page, 'light')
                wait_position(button, 0)
                drag(page, .24, .83)
                button.dispatch_event('pointercancel', {'pointerId': 1})
                page.mouse.up()
                wait_position(button, 0)
                assert theme(page) == 'light'
                if fallback:
                    page.screenshot(path=str(OUT / ('fallback-' + reduced + '.png')))
                check(page, errors, 'drag-cancel-' + reduced + '-' + ('canvas2d' if fallback else 'webgl2'))
                context.close()

        context, page, errors = setup()
        page.goto(origin + '/login', wait_until='networkidle')
        page.evaluate('document.querySelector("#themeSwitch canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()')
        button = page.locator('#themeSwitch')
        expect(button).to_have_attribute('data-glass-renderer', 'canvas2d')
        button.click()
        wait_theme(page, 'dark')
        check(page, errors, 'context-loss-canvas-room')
        context.close()

        context, page, errors = setup(dpr=1)
        page.goto(origin + '/login', wait_until='networkidle')
        page.screenshot(path=str(OUT / 'compact-1x.png'))
        check(page, errors, 'compact-1x-pixel-grid')
        page.emulate_media(forced_colors='active')
        expect(page.locator('.glass-theme-fallback')).to_be_visible()
        button = page.locator('#themeSwitch')
        button.focus()
        page.keyboard.press('Enter')
        wait_theme(page, 'dark')
        check(page, errors, 'forced-colors-native-switch')
        context.close()

        context, page, errors = setup(motion='no-preference', mobile=True)
        page.goto(origin + '/login', wait_until='networkidle')
        button = page.locator('#themeSwitch')
        box = button.bounding_box()
        cdp = context.new_cdp_session(page)
        x, y = box['x'] + box['width'] * .2, box['y'] + box['height'] / 2
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        for i in range(1, 9):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x + box['width'] * .6 * i / 8, 'y': y}]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        wait_theme(page, 'dark')
        wait_position(button, 1)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y + 70}]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        assert theme(page) == 'dark'
        check(page, errors, 'mobile-touch-drag-and-vertical-pan')
        context.close()

    context, page, errors = setup(motion='no-preference')
    page.goto(origin + '/login', wait_until='networkidle')
    button = page.locator('#themeSwitch')
    box = button.bounding_box()
    x, y = box['x'] + box['width'] * .25, box['y'] + box['height'] / 2
    colors = [page.evaluate('getComputedStyle(document.body).backgroundColor')]
    page.mouse.move(x, y)
    page.mouse.down()
    for progress in [.25, .5, .75]:
        page.mouse.move(x + 42 * progress, y, steps=5)
        page.wait_for_timeout(150)
        colors.append(page.evaluate('getComputedStyle(document.body).backgroundColor'))
        assert theme(page) == 'light', 'preview committed before release'
    assert len(set(colors)) == 4, 'the page did not follow the held drag'
    page.mouse.up()
    wait_theme(page, 'dark')
    page.wait_for_function('!document.documentElement.classList.contains("theme-scrubbing")')
    check(page, errors, 'held-drag-gradually-colors-page-before-release')
    context.close()

    for width in [360, 769, 1440]:
        for role in ['user', 'super_admin']:
            context, page, errors = setup(width, role=role)
            page.goto(origin + '/', wait_until='networkidle')
            check(page, errors, 'navigation-space-' + role + '-' + str(width))
            context.close()

    for width in [390, 768, 769, 1440]:
        context, page, errors = setup(width, motion='no-preference')
        page.goto(origin + '/login', wait_until='networkidle')
        button = page.locator('#themeSwitch')
        for start, end, wanted in [(.24, .83, 'dark'), (.76, .17, 'light')]:
            drag(page, start, end)
            page.wait_for_timeout(100)
            allocated = page.evaluate('glassUploads.allocations')
            before = int(button.get_attribute('data-glass-frames'))
            page.wait_for_timeout(300)
            assert int(button.get_attribute('data-glass-frames')) - before >= 3, 'held endpoint stopped drawing'
            page.wait_for_timeout(1400)
            assert page.evaluate('glassUploads.allocations') == allocated, 'textures reallocated during a hold'
            assert page.evaluate('glassUploads.maxPixels') <= 30800, 'world upload exceeded its fixed pixel budget'
            page.mouse.up()
            wait_theme(page, wanted)
            assert not page.evaluate('document.documentElement.classList.contains("theme-revealing")')
            wait_position(button, 1 if wanted == 'dark' else 0)
        for _ in range(2):
            for start, end, wanted in [(.24, .83, 'dark'), (.76, .17, 'light')]:
                drag(page, start, end, steps=4)
                page.mouse.up()
                wait_theme(page, wanted)
                wait_position(button, 1 if wanted == 'dark' else 0)
        check(page, errors, 'held-endpoints-release-reverse-texture-budget-' + str(width))
        context.close()

    context, page, errors = setup(motion='no-preference')
    page.goto(origin + '/login', wait_until='networkidle')
    button = page.locator('#themeSwitch')
    button.click()
    page.wait_for_function('document.documentElement.classList.contains("theme-revealing")')
    button.press('Home')
    wait_theme(page, 'light')
    page.wait_for_function('!document.documentElement.classList.contains("theme-revealing")')
    wait_position(button, 0)
    check(page, errors, 'keyboard-interrupts-click-reveal')
    context.close()

    context, page, errors = setup(motion='no-preference')
    page.goto(origin + '/login', wait_until='networkidle')
    button = page.locator('#themeSwitch')
    button.press('End')
    wait_position(button, 1)
    page.wait_for_timeout(1000)
    assert float(button.get_attribute('data-glass-hour')) > 21.5, 'the focus evening clock did not advance'
    before = int(button.get_attribute('data-glass-frames'))
    page.wait_for_timeout(300)
    assert int(button.get_attribute('data-glass-frames')) > before
    button.evaluate('element => element.style.transform = "translateY(-2000px)"')
    page.wait_for_timeout(120)
    before = button.get_attribute('data-glass-frames')
    page.wait_for_timeout(200)
    assert button.get_attribute('data-glass-frames') == before
    button.evaluate('element => element.style.transform = ""')
    page.wait_for_timeout(200)
    assert button.get_attribute('data-glass-frames') != before
    check(page, errors, 'offscreen-pause-and-resume')
    context.close()
    browser.close()

server.shutdown()
result_file = 'results-continuity.json' if os.environ.get('WALL_GLASS_CONTINUITY_ONLY') else 'results.json'
(OUT / result_file).write_text(json.dumps(results, ensure_ascii=False, indent=2) + '\n')
print('PASS', len(results), 'cases', flush=True)
