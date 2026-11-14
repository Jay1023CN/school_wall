"""公开页面排版及用户闭环：独立浏览器、模拟接口，不连接业务数据库。"""
import functools,json,os,re,threading
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect

ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'output/ui-workflow-release';OUT.mkdir(parents=True,exist_ok=True)
class Static(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_GET(self):
        path=urlparse(self.path).path
        names={'/':'index','/radio':'radio','/profile':'profile','/login':'login','/register':'register','/new-post':'new-post','/feedback':'feedback','/edit-profile':'edit-profile','/admin':'admin/index'}
        if path in names:self.path='/'+names[path]+'.html'
        elif path.startswith('/post/'):self.path='/post-detail.html'
        elif path.startswith('/edit-post/'):self.path='/edit-post.html'
        return super().do_GET()

def main():
    server=None;origin=os.environ.get('WALL_CHECK_ORIGIN')
    if not origin:
        server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Static,directory=str(ROOT/'public')))
        threading.Thread(target=server.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{server.server_port}'
    results=[];counter=[0]
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        def page_for(width=393,theme='light',role='user',state=None,motion='reduce'):
            state=state if state is not None else {};writes=[];errors=[]
            user={'id':99881,'username':'fixture','nickname':'体验巡检','role':role or 'user','avatar':'','created_at':'2026-06-04','post_count':1,'comment_count':0,'likes_count':0,'followers_count':0,'following_count':0}
            if state.get('email'):user['email']=state['email']
            post={'id':214,'user_id':99881,'actual_user_id':99881,'author_id':99881,'author_name':'体验巡检','author_avatar':'','title':'今天校园里的小事','content':'放学后和朋友听了一首喜欢的歌。','images':[],'created_at':'2026-10-25','time_ago':'昨天','likes_count':0,'comments_count':0,'views':12,'status':state.get('postStatus','approved'),'reject_reason':'请补充具体内容。','comments':[]}
            post.update({'author_role':role or 'user','author_titles':state.get('titles',[]),'is_anonymous':state.get('anonymous',0)})
            notification={'id':92,'title':'收到评论','content':'同学回复了你的帖子。','created_at':'2026-10-25','type':'comment','related_type':'post','related_id':214,'is_read':0}
            context=browser.new_context(viewport={'width':width,'height':900},color_scheme=theme,reduced_motion=motion)
            init="if(!localStorage.getItem('theme'))localStorage.setItem('theme',"+json.dumps(theme)+");localStorage.setItem('admin-theme',"+json.dumps(theme)+");"
            if role:init+="sessionStorage.setItem('token','fixture');sessionStorage.setItem('user',JSON.stringify("+json.dumps(user)+"));"
            context.add_init_script(init)
            if not os.environ.get('WALL_CHECK_ORIGIN'):
                context.route('**/*', lambda route: route.continue_() if urlparse(route.request.url).netloc == urlparse(origin).netloc else route.abort())
            page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
            def api(route):
                path=urlparse(route.request.url).path;method=route.request.method
                if method not in ['GET','HEAD']:
                    writes.append({'path':path,'method':method,'body':route.request.post_data})
                    if path=='/api/auth/login':data={'token':'fixture','user':user}
                    elif path=='/api/auth/notify-settings':
                        if state.get('notifySaveError'):route.abort();return
                        state.setdefault('notifySettings',{}).update(json.loads(route.request.post_data));data={}
                    elif path.endswith('/read') or path.endswith('/read-all'):data={}
                    else:data={'id':214}
                elif path=='/api/weather':
                    state['weatherRequests']=state.get('weatherRequests',0)+1
                    if state.get('weatherFailures',0)>0:
                        state['weatherFailures']-=1
                        route.fulfill(status=200,content_type='text/html',body='<script>function challenge(){}</script>');return
                    route.fulfill(json={'city':'上海','current':{'temperature_2m':21,'relative_humidity_2m':61,'weather_code':2,'wind_speed_10m':3}});return
                elif path=='/api/auth/me' or path.startswith('/api/profile/'):data=user
                elif path=='/api/site-info':data={'site_name':'校园墙','anon_post':False,'anon_comment':False,'anon_song':False}
                elif path=='/api/auth/login-status':data={'needCaptcha':False}
                elif path=='/api/auth/register-options':data={'emailVerificationEnabled':True}
                elif path=='/api/notices':data=[{'id':1,'title':'校园公告','content':'校园点歌开放信息，请查看点歌页面。','is_pinned':1}]
                elif path=='/api/posts':
                    query=parse_qs(urlparse(route.request.url).query)
                    if state.get('hotFixture') and query.get('sort')==['hot']:
                        state.setdefault('hotRequests',[]).append(query)
                        offset=int(query.get('offset',['0'])[0]);token=query.get('hot_snapshot',[''])[0]
                        if state.get('invalidateHot') and token:
                            state['invalidateHot']=False;state['hotGeneration']=1
                            route.fulfill(status=409,json={'code':409,'error':'hot_snapshot_expired'});return
                        start=101 if state.get('hotGeneration') else 1
                        data={'posts':[dict(post,id=start+i) for i in range(offset,min(offset+10,22))],
                              'total':22,'hot_snapshot':'fixture-b' if state.get('hotGeneration') else 'fixture-a',
                              'has_more':offset+10<22}
                    else:data={'posts':[post],'total':1}
                elif path in ['/api/posts/user/my','/api/posts/user/favorites']:data={'posts':[] if state.get('emptyPosts') else [post],'totalPages':1}
                elif path=='/api/posts/214':data=post
                elif path=='/api/checkin/status':data={'total_points':95,'streak':1,'checked_in':True,'level':{'title_name':'校园达人'},'next_level':{'title_name':'人气之星','min_points':100}}
                elif path=='/api/auth/notify-settings':
                    if state.get('notifyHold'):state['notifyRoute']=route;return
                    if state.get('notifyLoadError'):route.fulfill(status=503,json={'code':503,'message':'fixture'});return
                    data=state.get('notifySettings',{})
                elif path=='/api/wechat/status':data={'bound':True}
                elif path=='/api/feedback/my':data=[]
                elif path=='/api/notifications':data={'notifications':[notification],'total':1,'unread':1}
                elif path=='/api/notifications/unread-count':data={'count':1}
                elif path=='/api/songs/slots':
                    if state.get('slotError'):route.fulfill(status=500,json={'code':500,'message':'fixture'});return
                    dates=[] if state.get('closed') else [{'id':71,'date':'2026-11-02','week':'周一','remaining':2}]
                    data=[{'id':4,'name':'傍晚点歌','start_time':'17:00','end_time':'17:10','dates':dates}]
                elif path in ['/api/songs/my','/api/songs/list','/api/songs/hot']:data=[]
                elif path=='/api/songs/remaining':data={'remaining':3,'limit':3}
                elif path=='/api/admin/stats':data={'totalUsers':368,'totalPosts':100,'todayPosts':1,'pendingSongs':0,'pendingPosts':0,'todayPostViews':374}
                elif path=='/api/admin/badges':data={'pendingPosts':0,'pendingSongs':0,'pendingFeedbacks':1}
                elif path=='/api/admin/stats/trends':data={'users':[0]*7,'posts':[0]*7,'songs':[0]*7,'views':[0]*7}
                elif path=='/api/mp/hot-posts':data=[]
                elif path.startswith('/api/admin/'):data={'posts':[],'songs':[],'users':[],'feedbacks':[],'totalPages':1,'total':0}
                else:data={}
                route.fulfill(json={'code':200,'data':data})
            page.route('**/api/**',api)
            def record(name):
                assert not errors,(name,errors)
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),name
                results.append({'case':name,'width':width,'theme':theme,'result':'PASS','mockWrites':writes[:]})
                counter[0]+=1
                if width in [393,1440]:page.screenshot(path=str(OUT/f'{name}-{width}-{theme}.png'))
                print('PASS',name,width,theme,flush=True)
            return context,page,writes,record

        if os.environ.get('WALL_BROWSER_HOT'):
            for width in [393,768,769,1440]:
                state={'hotFixture':True};context,page,writes,record=page_for(width,'light',None,state)
                context.add_init_script('window.IntersectionObserver=class {observe(){} unobserve(){} disconnect(){}}')
                page.goto(origin+'/',wait_until='networkidle')
                page.locator('.sort-btn[data-sort="hot"]').click()
                expect(page.locator('.sort-btn[data-sort="hot"]')).to_have_attribute('aria-pressed','true')
                expect(page.locator('.sort-btn[data-sort="latest"]')).to_have_attribute('aria-pressed','false')
                expect(page.locator('#postList .post-card')).to_have_count(10)
                page.locator('#loadMoreBtn').evaluate('e=>e.click()')
                expect(page.locator('#postList .post-card')).to_have_count(20)
                assert state['hotRequests'][1].get('hot_snapshot')==['fixture-a']
                ids=page.locator('#postList .post-card').evaluate_all('es=>es.map(e=>e.dataset.id)')
                assert len(ids)==len(set(ids))==20
                state['invalidateHot']=True;page.locator('#loadMoreBtn').evaluate('e=>e.click()')
                page.wait_for_function("document.querySelector('#postList .post-card')?.dataset.id==='101'")
                expect(page.locator('#postList .post-card')).to_have_count(10)
                assert state['hotRequests'][2].get('hot_snapshot')==['fixture-a']
                assert state['hotRequests'][3].get('offset')==['0'] and 'hot_snapshot' not in state['hotRequests'][3]
                page.locator('.filter-tag[data-category="help"]').click()
                page.wait_for_timeout(150)
                assert state['hotRequests'][-1].get('category')==['help'] and 'hot_snapshot' not in state['hotRequests'][-1]
                record('hot-snapshot-pagination');context.close()
            browser.close()
            if server:server.shutdown()
            (OUT/'hot-browser.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
            print('热榜浏览器通过',counter[0],'组',flush=True)
            return

        if os.environ.get('WALL_BROWSER_PROFILE'):
            titles=[{'title_name':'校园达人','icon':'🌱','title_color':'#7859a6','title_bg':'#f3effb'},{'title_name':'校园住民','icon':'🏠','title_color':'#356b87','title_bg':'#eaf5fb'}]
            for width in [393,768,769,1440]:
                for theme in ['light','dark']:
                    state={'email':'fixture@example.invalid','titles':titles}
                    context,page,writes,record=page_for(width,theme,'super_admin',state)
                    page.goto(origin+'/profile',wait_until='networkidle')
                    card=page.locator('#notifySettingsCard');summary=card.locator('summary')
                    expect(card).to_be_visible();assert not card.evaluate('e=>e.open')
                    assert card.bounding_box()['height']<120
                    expect(card.locator('input')).to_have_count(11)
                    expect(card.locator('.notify-setting-item').first).not_to_be_visible()
                    if width in [393,1440]:card.screenshot(path=str(OUT/f'mail-collapsed-{width}-{theme}.png'))
                    summary.click();assert card.evaluate('e=>e.open')
                    expect(card.locator('.notify-setting-item').first).to_be_visible()
                    if width in [393,1440]:card.screenshot(path=str(OUT/f'mail-expanded-{width}-{theme}.png'))
                    card.locator('.notify-switch').first.click();page.wait_for_timeout(100)
                    assert any(w['path']=='/api/auth/notify-settings' and json.loads(w['body'])=={'notify_comment':0} for w in writes)
                    summary.focus();page.keyboard.press('Space');assert not card.evaluate('e=>e.open')
                    page.keyboard.press('Enter');assert card.evaluate('e=>e.open')
                    expect(card.locator('input').first).not_to_be_checked()
                    expect(page.locator('.profile-author-badges')).to_contain_text('校园达人')
                    expect(page.locator('.profile-author-badges')).to_contain_text('校园住民')
                    expect(page.locator('.profile-author-badges')).to_contain_text('超级管理员')
                    expect(page.locator('.profile-post-moderation')).to_have_count(0)
                    background=page.locator('.profile-tab.active').evaluate('e=>getComputedStyle(e).backgroundColor')
                    assert background not in ['rgb(28, 25, 23)','rgb(241, 245, 249)'],background
                    page.reload(wait_until='networkidle');assert not card.evaluate('e=>e.open')
                    summary.click();expect(card.locator('input').first).not_to_be_checked()
                    summary.click()
                    if width in [393,1440]:page.locator('.profile-tabs-section').screenshot(path=str(OUT/f'profile-post-badges-{width}-{theme}.png'))
                    record('profile-disclosure-badges');context.close()
            for status in ['pending','rejected']:
                context,page,writes,record=page_for(state={'postStatus':status})
                page.goto(origin+'/profile',wait_until='networkidle')
                expect(page.locator('.profile-post-moderation')).to_contain_text('待审核' if status=='pending' else '未通过')
                if status=='rejected':expect(page.locator('.profile-post-reject-reason')).to_contain_text('请补充具体内容。')
                record('profile-status-'+status);context.close()
            context,page,writes,record=page_for(state={'anonymous':1,'titles':titles})
            page.goto(origin+'/profile',wait_until='networkidle');expect(page.locator('.profile-author-badges')).to_have_count(0)
            page.locator('#notifySettingsCard summary').click()
            expect(page.locator('#notifySettingsList')).to_contain_text('你还没有绑定邮箱')
            expect(page.locator('#notifySettingsList input')).to_have_count(0)
            record('profile-anonymous-unbound');context.close()
            context,page,writes,record=page_for(state={'emptyPosts':True})
            page.goto(origin+'/profile',wait_until='networkidle');expect(page.locator('#tabContent')).to_contain_text('暂无内容')
            record('profile-empty');context.close()
            context,page,writes,record=page_for(state={'titles':[{'title_name':'<img src=x onerror=alert(1)>','icon':'<script>','title_color':'red;position:fixed','title_bg':'url(/bad)'}]})
            page.goto(origin+'/profile',wait_until='networkidle');expect(page.locator('.title-badge')).to_contain_text('<img src=x onerror=alert(1)>')
            expect(page.locator('.title-badge img,.title-badge script')).to_have_count(0)
            assert page.locator('.title-badge').evaluate('e=>getComputedStyle(e).position')=='static'
            record('profile-title-escaping');context.close()
            state={'email':'fixture@example.invalid','notifyLoadError':True}
            context,page,writes,record=page_for(state=state)
            page.goto(origin+'/profile',wait_until='networkidle');page.locator('#notifySettingsCard summary').click()
            expect(page.locator('.notify-settings-error')).to_be_visible()
            expect(page.locator('#notifySettingsList input')).to_have_count(0)
            state['notifyLoadError']=False;page.locator('.notify-settings-error button').click()
            expect(page.locator('#notifySettingsList input')).to_have_count(11)
            state['notifySaveError']=True;page.locator('.notify-switch').first.click()
            expect(page.locator('.toast-error')).to_contain_text('保存失败，请重试')
            expect(page.locator('#notifySettingsList input').first).to_be_checked()
            expect(page.locator('#notifySettingsList input').first).to_be_enabled()
            state['notifySaveError']=False;page.locator('.notify-switch').first.click()
            expect(page.locator('#notifySettingsList input').first).not_to_be_checked()
            record('profile-mail-error-retry');context.close()
            state={'email':'fixture@example.invalid','notifyHold':True}
            context,page,writes,record=page_for(state=state)
            page.goto(origin+'/profile',wait_until='domcontentloaded')
            page.locator('#notifySettingsCard summary').click()
            expect(page.locator('#notifySettingsList [role="status"]')).to_have_text('正在加载通知设置…')
            state['notifyRoute'].fulfill(json={'code':200,'data':{}})
            expect(page.locator('#notifySettingsList input')).to_have_count(11)
            record('profile-mail-loading');context.close()
            browser.close()
            if server:server.shutdown()
            (OUT/'profile-browser.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
            print('个人中心浏览器通过',counter[0],'组',flush=True)
            return

        if os.environ.get('WALL_BROWSER_EFFECTS'):
            for width in [393,768,769,1440]:
                for theme in ['light','dark']:
                    context,page,writes,record=page_for(width,theme,None,motion='no-preference')
                    page.goto(origin+'/',wait_until='networkidle')
                    page.add_style_tag(content='@keyframes theme-test-float {to {transform:translateY(4px)}} .theme-test-ambient {position:absolute;left:-100px;animation:theme-test-float 2s infinite linear}')
                    page.evaluate('document.body.insertAdjacentHTML("beforeend", "<span class=theme-test-ambient aria-hidden=true></span>")')
                    assert page.locator('.theme-test-ambient').evaluate('e=>getComputedStyle(e).animationPlayState')=='running'
                    button=page.locator('#themeSwitch');rect=button.bounding_box()
                    button.click()
                    page.wait_for_function("document.getAnimations().some(a=>a.effect&&a.effect.pseudoElement==='::view-transition-new(root)')")
                    animation=page.evaluate('''() => {
                        const a=document.getAnimations().find(a=>a.effect&&a.effect.pseudoElement==='::view-transition-new(root)');
                        window.testThemeAnimation=a;a.pause();a.currentTime=320;
                        return {frames:a.effect.getKeyframes().map(f=>f.clipPath),duration:a.effect.getTiming().duration};
                    }''')
                    assert animation['duration']==640
                    origin_xy=[float(v) for v in re.findall(r'([\d.]+)px',animation['frames'][0])][1:]
                    assert origin_xy==[rect['x']+rect['width']/2,rect['y']+rect['height']/2],animation
                    assert animation['frames'][0].startswith('circle(0px at ')
                    assert page.locator('.theme-test-ambient').evaluate('e=>getComputedStyle(e).animationPlayState')=='paused'
                    target='dark' if theme=='light' else 'light'
                    assert page.evaluate('localStorage.getItem("theme")')==target
                    page.evaluate('document.getElementById("themeSwitch").click();document.getElementById("themeSwitch").click()')
                    assert page.evaluate('localStorage.getItem("theme")')==target,'连续点击不可叠加切换'
                    if width in [393,1440]:page.screenshot(path=str(OUT/f'theme-reveal-middle-{width}-{theme}.png'))
                    page.evaluate('window.testThemeAnimation.finish()')
                    page.wait_for_function('!document.documentElement.classList.contains("theme-revealing")')
                    assert page.evaluate('(document.documentElement.dataset.theme||"light")')==target
                    assert page.locator('.theme-test-ambient').evaluate('e=>getComputedStyle(e).animationPlayState')=='running'
                    record('theme-reveal');context.close()
            for interruption in ['scroll','resize','motion','background']:
                context,page,writes,record=page_for(393,'light','user',motion='no-preference')
                page.goto(origin+'/new-post',wait_until='networkidle')
                page.locator('#postTitle').fill('切换主题时保留的草稿')
                page.locator('#postContentEditor').fill('正文和滚动位置都应该保留。')
                page.evaluate('window.scrollTo({top:400,behavior:"instant"})');scroll_y=page.evaluate('scrollY')
                assert scroll_y>0
                page.locator('#themeSwitch').click()
                page.wait_for_function("document.getAnimations().some(a=>a.effect&&a.effect.pseudoElement==='::view-transition-new(root)')")
                page.evaluate("window.testThemeAnimation=document.getAnimations().find(a=>a.effect&&a.effect.pseudoElement==='::view-transition-new(root)');window.testThemeAnimation.pause()")
                if interruption=='resize':page.set_viewport_size({'width':844,'height':393})
                elif interruption=='motion':page.emulate_media(reduced_motion='reduce')
                elif interruption=='background':page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))")
                else:page.evaluate('window.testThemeAnimation.finish()')
                page.wait_for_function('!document.documentElement.classList.contains("theme-revealing")',timeout=1500)
                assert page.evaluate('document.documentElement.dataset.theme')=='dark'
                expect(page.locator('#postTitle')).to_have_value('切换主题时保留的草稿')
                expect(page.locator('#postContentEditor')).to_have_text('正文和滚动位置都应该保留。')
                if interruption!='resize':assert abs(page.evaluate('scrollY')-scroll_y)<2
                page.emulate_media(reduced_motion='reduce');page.locator('#themeSwitch').click()
                assert page.evaluate('(document.documentElement.dataset.theme||"light")')=='light'
                record('theme-interruption-'+interruption);context.close()
            for path in ['/login','/register','/radio','/new-post','/profile','/feedback','/post/214','/edit-profile','/edit-post/214']:
                context,page,writes,record=page_for(393,'light',None if path in ['/login','/register'] else 'user')
                page.goto(origin+path,wait_until='networkidle');page.locator('#themeSwitch').focus();page.keyboard.press('Enter')
                assert page.evaluate('document.documentElement.dataset.theme')=='dark',path
                assert not page.evaluate('document.documentElement.classList.contains("theme-revealing")')
                page.keyboard.press('Space');assert page.evaluate('(document.documentElement.dataset.theme||"light")')=='light',path
                record('theme-reduced-'+path.strip('/').replace('/','-'));context.close()
            context,page,writes,record=page_for(393,'light',None,motion='no-preference')
            page.add_init_script('document.startViewTransition=undefined')
            page.goto(origin+'/',wait_until='networkidle');page.locator('#themeSwitch').click()
            assert page.evaluate('document.documentElement.dataset.theme')=='dark'
            assert not page.evaluate('document.documentElement.classList.contains("theme-revealing")')
            page.reload(wait_until='networkidle');assert page.evaluate('document.documentElement.dataset.theme')=='dark'
            record('theme-no-api');context.close()
            for failures in [2,10]:
                state={'weatherFailures':failures};context,page,writes,record=page_for(1920,'light',None,state)
                page.goto(origin+'/',wait_until='networkidle')
                if failures==2:
                    expect(page.locator('#weatherTemp')).to_have_text('21°')
                    assert state['weatherRequests']==3
                else:
                    expect(page.locator('#weatherCondition')).to_have_text('天气暂时不可用，点击重试')
                    assert state['weatherRequests']==3
                    page.wait_for_timeout(600);assert state['weatherRequests']==3
                    state['weatherFailures']=0
                    page.locator('#sideWeather').focus();page.keyboard.press('Enter')
                    expect(page.locator('#weatherTemp')).to_have_text('21°')
                    assert state['weatherRequests']==4
                record('weather-recovery-'+str(failures));context.close()
            browser.close()
            if server:server.shutdown()
            (OUT/'effects-browser.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
            print('动效浏览器通过',counter[0],'组',flush=True)
            return

        matrix=[393,768,769,1440] if not os.environ.get('WALL_CHECK_ORIGIN') else [393,1440]
        if os.environ.get('WALL_BROWSER_SMOKE'):matrix=[]
        for width in matrix:
            for theme in ['light','dark']:
                context,page,writes,record=page_for(width,theme,None)
                page.goto(origin+'/',wait_until='networkidle');page.locator('.post-card').first.wait_for()
                if width==393:assert page.locator('.post-card').first.bounding_box()['y']<560
                expect(page.locator('.navbar .nav-logo svg')).to_have_count(1)
                if width<=768:assert page.locator('#bottomTabBar .tab-item').count()==4
                else:
                    assert not page.locator('#bottomTabBar').is_visible()
                    if width<1100:assert page.locator('#gaokaoCountdown').bounding_box()['width']>90
                record('home');context.close()
                for path,field in [('/login','#username'),('/radio','#songName'),('/new-post','#postTitle'),('/feedback','#feedbackTitle')]:
                    context,page,writes,record=page_for(width,theme,'user') if path!='/login' else page_for(width,theme,None)
                    page.goto(origin+path,wait_until='networkidle')
                    if path=='/radio':page.wait_for_function('document.querySelector("#submitSong").textContent!=="正在核对开放日期…"')
                    assert page.locator(field).evaluate('e=>getComputedStyle(e).fontSize')=='16px',(path,width)
                    if theme=='dark':
                        bg=page.locator(field).evaluate('e=>getComputedStyle(e).backgroundColor')
                        assert not bg.startswith('rgb(250') and bg!='rgb(255, 255, 255)',(path,bg)
                    record(path[1:]);context.close()

                context,page,writes,record=page_for(width,theme,'user')
                page.goto(origin+'/edit-profile',wait_until='networkidle')
                expect(page.locator('#editNickname')).to_have_value('体验巡检')
                page.locator('.edit-gender-tab[data-value="女"]').click()
                expect(page.locator('.edit-gender-tab[data-value="女"]')).to_have_class(re.compile(r'\bactive\b'))
                expect(page.locator('#saveProfileBtn')).to_be_visible()
                record('edit-profile');context.close()

        context,page,writes,record=page_for(1440,'light','user')
        page.goto(origin+'/radio',wait_until='networkidle');page.locator('#navNotification').click()
        expect(page.locator('#notificationSidebar')).to_be_visible();expect(page.locator('.drawer-notification')).to_contain_text('同学回复了你的帖子。')
        expect(page.locator('.drawer-notification')).to_have_attribute('href','/post/214#comments')
        page.keyboard.press('Escape');expect(page.locator('#navNotification')).to_be_focused()
        page.locator('#navNotification').click();page.locator('#drawerReadAll').click()
        assert any(w['path']=='/api/notifications/read-all' for w in writes)
        record('notification-drawer');context.close()

        state={'closed':True};context,page,writes,record=page_for(state=state)
        page.goto(origin+'/radio',wait_until='networkidle');expect(page.locator('#submitSong')).to_be_disabled();expect(page.locator('#songName')).to_be_disabled()
        state['closed']=False;page.reload(wait_until='networkidle')
        page.locator('[data-slot-id="4"]').click();page.locator('#dateSelect').select_option('71');page.locator('#songName').fill('想点的歌');page.locator('#songArtist').fill('喜欢的歌手')
        page.reload(wait_until='networkidle');expect(page.locator('#songName')).to_have_value('想点的歌');expect(page.locator('#dateSelect')).to_have_value('71')
        state['slotError']=True;page.reload(wait_until='networkidle');expect(page.locator('#submitSong')).to_be_disabled()
        state['slotError']=False;page.locator('#slotCardsGrid button').click();expect(page.locator('#submitSong')).to_be_enabled()
        record('radio-availability-draft');context.close()

        context,page,writes,record=page_for()
        page.goto(origin+'/new-post',wait_until='networkidle');page.locator('#postContentEditor').fill('字'*2001)
        expect(page.locator('#charCount')).to_have_text('2001');assert '5000' in page.locator('.word-counter').inner_text()
        page.locator('.category-tag[data-value="poll"]').focus();page.keyboard.press('Space');expect(page.locator('#pollGroup')).to_be_visible()
        page.locator('#postTitle').fill('草稿标题');page.wait_for_timeout(550);page.reload(wait_until='networkidle');page.wait_for_timeout(650)
        expect(page.locator('#postTitle')).to_have_value('草稿标题');expect(page.locator('#charCount')).to_have_text('2001')
        page.locator('.category-tag[data-value="daily"]').click();page.evaluate('window.getClientRealIP=async()=>"127.0.0.1"');page.locator('#publishBtn').click()
        page.wait_for_url('**/post/214');assert page.evaluate('localStorage.getItem("post_draft:99881")') is None
        record('post-editor-draft');context.close()

        context,page,writes,record=page_for(role=None)
        page.goto(origin+'/register',wait_until='networkidle');page.locator('#agreeTerms').focus();page.keyboard.press('Space');expect(page.locator('#agreeTerms')).to_be_checked()
        record('register-keyboard');context.close()

        context,page,writes,record=page_for(role=None)
        page.goto(origin+'/post/214',wait_until='networkidle');page.locator('#commentInput').fill('登录之后继续写的评论');page.locator('#submitComment').click()
        page.wait_for_url('**/login?redirect=*');assert '/post/214#comments' in page.evaluate('new URLSearchParams(location.search).get("redirect")')
        page.locator('#username').fill('fixture');page.locator('#password').fill('fixture-pass');page.locator('#loginBtn').click()
        page.wait_for_url('**/post/214#comments');expect(page.locator('#commentInput')).to_have_value('登录之后继续写的评论')
        assert not any(w['path'].endswith('/comments') for w in writes)
        record('comment-login-resume');context.close()

        context,page,writes,record=page_for(state={'postStatus':'rejected'})
        page.goto(origin+'/post/214',wait_until='networkidle');expect(page.locator('.detail-review-notice')).to_contain_text('请补充具体内容。');assert not page.locator('.comment-input-wrapper').is_visible()
        page.goto(origin+'/profile?tab=notifications',wait_until='networkidle');expect(page.locator('.profile-tabs [data-tab="notifications"]')).to_have_class('profile-tab active')
        expect(page.locator('#tabContent')).to_contain_text('同学回复了你的帖子。')
        page.goto(origin+'/profile?feedback=1',wait_until='networkidle');expect(page.locator('#feedbackInlineForm')).to_be_visible()
        page.locator('#fbTitle').fill('功能建议');page.locator('#fbContent').fill('这里是一条模拟反馈');page.locator('#fbSubmitBtn').click()
        page.wait_for_timeout(200);assert any(w['path']=='/api/feedback' and json.loads(w['body'])['type']=='suggest' for w in writes)
        record('profile-review-feedback');context.close()

        context,page,writes,record=page_for(1440,'light','super_admin')
        page.goto(origin+'/admin',wait_until='networkidle');expect(page.locator('#badge-pending-feedbacks')).to_have_text('1');page.locator('#topbar-bell').click();expect(page.locator('#panel-title')).to_have_text('反馈管理')
        record('admin-feedback-bell');context.close()
        browser.close()
    if server:server.shutdown()
    (OUT/('online-browser.json' if os.environ.get('WALL_CHECK_ORIGIN') else 'browser.json')).write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
    print('浏览器通过',counter[0],'组',flush=True)

if __name__=='__main__':main()
