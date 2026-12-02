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
        def page_for(width=393,theme='light',role='user',state=None,motion='reduce',touch=False):
            state=state if state is not None else {};writes=[];errors=[]
            user={'id':99881,'username':'fixture','nickname':'体验巡检','role':role or 'user','avatar':'','created_at':'2026-06-04','post_count':1,'comment_count':0,'likes_count':0,'followers_count':0,'following_count':0}
            if state.get('email'):user['email']=state['email']
            post={'id':214,'user_id':99881,'actual_user_id':99881,'author_id':99881,'author_name':'体验巡检','author_avatar':'','title':'今天校园里的小事','content':'放学后和朋友听了一首喜欢的歌。','images':[],'created_at':'2026-10-25','time_ago':'昨天','likes_count':0,'comments_count':0,'views':12,'status':state.get('postStatus','approved'),'reject_reason':'请补充具体内容。','comments':[]}
            post.update({'author_role':role or 'user','author_titles':state.get('titles',[]),'is_anonymous':state.get('anonymous',0)})
            notification={'id':92,'title':'收到评论','content':'同学回复了你的帖子。','created_at':'2026-10-25','type':'comment','related_type':'post','related_id':214,'is_read':0}
            context=browser.new_context(viewport={'width':width,'height':900},color_scheme=theme,reduced_motion=motion,has_touch=touch,is_mobile=touch)
            init="if(!localStorage.getItem('theme'))localStorage.setItem('theme',"+json.dumps(theme)+");localStorage.setItem('admin-theme',"+json.dumps(theme)+");"
            if state.get('followSystem'):
                init="localStorage.setItem('admin-theme',"+json.dumps(theme)+");"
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
                    elif path=='/api/auth/profile':
                        if state.get('profileHtml'):
                            route.fulfill(content_type='text/html',body='<html>service unavailable</html>');return
                        if state.get('profileSaveError'):
                            route.fulfill(json={'code':409,'message':'昵称已被使用'});return
                        user.update(json.loads(route.request.post_data));data=user
                    elif path=='/api/auth/notify-settings':
                        if state.get('notifySaveError'):route.abort();return
                        state.setdefault('notifySettings',{}).update(json.loads(route.request.post_data));data={}
                    elif path=='/api/checkin':
                        if state.get('checkinWriteError'):
                            route.fulfill(status=503,json={'code':503,'message':'签到暂时不可用'});return
                        state['checkedIn']=True
                        state['checkinStreak']+=1
                        data={'points_earned':10,'bonus':0}
                    elif path=='/api/notifications/read-all':
                        data={'updated':state.get('unread',1)}
                        state['unread']=0
                    elif path=='/api/notifications' and method=='DELETE':
                        if state.get('clearFailure'):
                            route.fulfill(json={'code':500,'message':'清空失败，请重试'});return
                        state.update(notifications=[],unread=0)
                        data={}
                    elif path.endswith('/read'):data={}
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
                elif path=='/api/checkin/status':
                    if state.get('holdCheckin'):
                        state['checkinRoute']=route;return
                    streak=state.get('checkinStreak',1)
                    data={'date':'2026-11-23','total_points':95,'streak':streak,'checked_in':state.get('checkedIn',True),'level':{'title_name':'校园达人'},'next_level':{'title_name':'人气之星','min_points':100}}
                    if state.get('checkinMilestone'):
                        milestone=state.get('checkinTargetDays',3)
                        data['streak_goal']={'target_days':milestone,'days_remaining':milestone-streak}
                    if state.get('checkinNextTitle'):
                        data['next_checkin_title']={'days_remaining':2,'title_name':'校园达人'}
                elif path=='/api/auth/notify-settings':
                    if state.get('notifyHold'):state['notifyRoute']=route;return
                    if state.get('notifyLoadError'):route.fulfill(status=503,json={'code':503,'message':'fixture'});return
                    data=state.get('notifySettings',{})
                elif path=='/api/wechat/status':data={'bound':True}
                elif path=='/api/feedback/my':data=[]
                elif path=='/api/notifications':
                    rows=state.get('notifications',[notification])
                    unread=state.get('unread',1)
                    data={'notifications':rows if unread else [dict(row,is_read=1) for row in rows],'total':len(rows),'unread':unread}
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

        if os.environ.get('WALL_BROWSER_NOTIFICATIONS'):
            for width,theme in [(393,'dark'),(768,'light'),(769,'dark'),(1440,'light')]:
                state={'unread':3}
                context,page,writes,record=page_for(width,theme,'user',state)
                native_dialogs=[]
                page.on('dialog',lambda dialog:(native_dialogs.append(dialog.type),dialog.dismiss()))
                desktop=width>768
                page.goto(origin+('/radio' if desktop else '/profile?tab=notifications'),wait_until='networkidle')
                trigger=page.locator('#navNotification')
                if desktop:trigger.click()
                scope=page.get_by_role('dialog',name='通知',exact=True) if desktop else page.locator('#tabContent')
                action=scope.get_by_role('button',name='全部标为已读')
                status=scope.locator('.notification-status')
                expect(status).to_have_text('3 条未读')
                expect(scope.locator('.notification-item.unread a')).to_have_attribute('href','/post/214#comments')
                assert scope.locator('.notification-item').evaluate('el => getComputedStyle(el).borderRadius')=='0px'

                pending=[]
                page.route('**/api/notifications/read-all',lambda r:pending.append(r))
                action.press('Enter')
                expect(scope.get_by_role('button',name='正在标记…')).to_be_disabled()
                pending.pop().fulfill(json={'code':500})
                toast_scope=scope if desktop else page
                expect(toast_scope.get_by_role('alert')).to_have_text('标记失败，请重试')
                expect(scope.locator('.notification-item.unread')).to_have_count(1)
                page.unroute('**/api/notifications/read-all')
                action.click()
                expect(toast_scope.locator('.toast-success.show')).to_have_text('已将 3 条通知标为已读')
                if desktop:
                    assert toast_scope.locator('.toast-success').evaluate('el => {const r=el.getBoundingClientRect(),d=el.closest("dialog").getBoundingClientRect();return r.left>=d.left&&r.right<=d.right&&r.top>=d.top&&r.bottom<=d.bottom&&Math.abs(d.right-innerWidth)<1}')
                expect(action).to_be_hidden()
                expect(status).to_have_text('通知已全部读完')
                expect(scope.locator('.notification-item.unread')).to_have_count(0)
                record('notification-drawer' if desktop else 'notification-profile')

                if desktop:
                    page.keyboard.press('Escape')
                    expect(trigger).to_be_focused()
                    state['notifications']=[{'id':93,'type':'follow','title':'新粉丝','related_type':'user','related_id':33}]
                    trigger.click()
                    expect(scope.get_by_role('link',name=re.compile('新粉丝'))).to_have_attribute('href','/profile?user_id=33')
                    scope.get_by_role('link',name='查看全部').click()
                    expect(page.locator('.profile-tab[data-tab="notifications"]')).to_have_class('profile-tab active')

                clear=page.get_by_role('button',name='清空通知',exact=True)
                clear.click()
                confirmation=page.get_by_role('dialog',name='清空通知？')
                expect(confirmation.get_by_role('button',name='取消')).to_be_focused()
                page.keyboard.press('Escape')
                expect(clear).to_be_focused()
                assert not [w for w in writes if w['method']=='DELETE']
                state['clearFailure']=True
                clear.click()
                confirmation.get_by_role('button',name='确认清空').click()
                expect(page.get_by_role('alert',name=re.compile('清空失败'))).to_have_text('清空失败，请重试')
                expect(page.locator('.notification-item')).to_have_count(1)
                state['clearFailure']=False
                clear.click()
                record('notification-confirmation')
                confirmation.get_by_role('button',name='确认清空').click()
                expect(page.get_by_text('暂无通知',exact=True)).to_be_visible()
                assert sum(w['method']=='DELETE' for w in writes)==2
                assert not native_dialogs,native_dialogs
                context.close()
            context,page,writes,record=page_for()
            page.goto(origin+'/profile',wait_until='networkidle')
            page.evaluate('window.showExternalLinkWarning("https://example.com/link")')
            confirmation=page.get_by_role('dialog',name='即将离开校园墙')
            expect(confirmation.get_by_text('https://example.com/link')).to_be_visible()
            expect(confirmation.get_by_role('button',name='复制链接')).to_be_visible()
            confirmation.get_by_role('button',name='取消').click()
            expect(confirmation).to_be_hidden()
            context.close()
            browser.close()
            if server:server.shutdown()
            return

        if os.environ.get('WALL_BROWSER_CHECKIN'):
            for width,theme in [(320,'dark'),(393,'light'),(768,'dark'),(769,'light'),(1440,'dark'),(1600,'light'),(1920,'dark')]:
                initial_streak=0 if width==320 else 1
                state={'checkedIn':False,'checkinStreak':initial_streak,'checkinMilestone':True}
                context,page,writes,record=page_for(width,theme,'user',state)
                page.goto(origin+'/',wait_until='domcontentloaded')
                card=page.get_by_role('region',name='每日签到')
                expect(card).to_be_visible()
                expect(card.locator('time')).to_have_attribute('datetime','2026-11-23')
                expect(card.locator('time')).to_have_text('11.23')
                expect(card.locator('.checkin-streak-text')).to_have_text(f'连签 {initial_streak} 天')
                expect(card.locator('.checkin-goal')).to_have_text(f'再签 {3-initial_streak} 天满 3 天')
                expect(card.get_by_role('progressbar')).to_have_count(0)
                slot=('#mobileCheckinSlot' if width<=768 else '#desktopCheckinSlot') if width<1600 else '.side-cards-left'
                expect(page.locator(slot+' #sideCheckin')).to_have_count(1)
                assert card.evaluate('el => el.scrollWidth <= el.clientWidth'),width
                if width>=1600:
                    box=card.bounding_box()
                    assert box['x']+box['width']<=page.locator('.main-content').bounding_box()['x'],box
                    assert card.locator('.checkin-streak-text').evaluate("el => getComputedStyle(el).textAlign") == 'start'
                if width in [393,1600,1920]:
                    card.screenshot(path=str(OUT/f'checkin-card-{width}-{theme}.png'),animations='disabled')
                    page.screenshot(path=str(OUT/f'checkin-home-{width}-{theme}.png'),animations='disabled')
                if width==1920:
                    state['checkinWriteError']=True
                    failed_action=card.get_by_role('button',name='签到',exact=True)
                    failed_action.focus()
                    page.keyboard.press('Enter')
                    expect(page.locator('.toast-error')).to_contain_text('签到暂时不可用')
                    expect(failed_action).to_be_focused()
                    state['checkinWriteError']=False
                action=card.get_by_role('button',name='签到',exact=True)
                assert action.bounding_box()['height']>=44
                assert action.evaluate('''el => {
                    const middle=r=>r.y+r.height/2;
                    return Math.abs(middle(el.getBoundingClientRect())-middle(el.querySelector('span').getBoundingClientRect()))<2;
                }'''), width
                action.focus()
                page.keyboard.press('Enter')
                expect(card.locator('.checkin-done')).to_have_text('已签到')
                expect(card.locator('.checkin-done')).to_be_focused()
                expect(card.locator('.checkin-done[data-arriving]')).to_have_count(0)
                expect(card.locator('.checkin-streak-text')).to_have_text(f'连签 {initial_streak+1} 天')
                if width in [393,1920]:
                    card.locator('.checkin-done').evaluate('el => el.blur()')
                    card.screenshot(path=str(OUT/f'checkin-done-{width}-{theme}.png'),animations='disabled')
                assert any(write['path']=='/api/checkin' for write in writes)
                record('checkin');context.close()

            state={'checkedIn':True,'checkinStreak':93,'checkinMilestone':True,'checkinTargetDays':100}
            context,page,writes,record=page_for(1920,'dark','user',state)
            page.goto(origin+'/',wait_until='domcontentloaded')
            card=page.get_by_role('region',name='每日签到')
            expect(card.locator('.checkin-goal')).to_have_text('再签 7 天满 100 天')
            expect(card.locator('.checkin-streak-text')).to_have_text('连签 93 天')
            expect(card.locator('.checkin-done[data-arriving]')).to_have_count(0)
            expect(card.get_by_role('progressbar')).to_have_count(0)
            assert card.evaluate('el => el.scrollWidth <= el.clientWidth')
            record('checkin-long-milestone');context.close()

            state={'holdCheckin':True,'checkinStreak':61,'checkinNextTitle':True}
            context,page,writes,record=page_for(393,'dark','user',state)
            page.goto(origin+'/',wait_until='domcontentloaded')
            card=page.get_by_role('region',name='每日签到')
            expect(card.get_by_text('正在读取签到状态…')).to_be_visible()
            state['holdCheckin']=False
            state['checkinRoute'].fulfill(status=503,json={'code':503,'message':'读取签到状态失败'})
            expect(card.get_by_text('读取签到状态失败')).to_be_visible()
            card.get_by_role('button',name='重试').click()
            expect(card.locator('.checkin-goal')).to_have_text('再签 2 天解锁「校园达人」')
            expect(card.get_by_role('progressbar')).to_have_count(0)
            record('checkin-loading-error-retry');context.close()

            context,page,writes,record=page_for(1440,'light',None)
            page.goto(origin+'/',wait_until='networkidle')
            expect(page.get_by_role('region',name='每日签到')).to_have_count(0)
            record('checkin-guest');context.close()

            for motion,animation in [('no-preference','checkin-mark-in'),('reduce','checkin-mark-fade')]:
                state={'checkedIn':False,'checkinStreak':1,'checkinMilestone':True}
                context,page,writes,record=page_for(393,'light','user',state,motion=motion,touch=True)
                page.goto(origin+'/',wait_until='networkidle')
                quick=page.locator('#gaokaoCard')
                icon=quick.locator('.quick-card-icon').element_handle()
                bounds=quick.bounding_box()
                assert icon.evaluate("el => getComputedStyle(el).transform") == 'none'
                touch=context.new_cdp_session(page)
                point={'x':bounds['x']+bounds['width']/2,'y':bounds['y']+bounds['height']/2}
                touch.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[point]})
                expect(quick).to_have_attribute('data-pressed','')
                if motion=='no-preference':
                    page.wait_for_function("el => getComputedStyle(el).transform === 'matrix(0.95, 0, 0, 0.95, 0, 0)'",arg=icon)
                else:
                    assert icon.evaluate("el => getComputedStyle(el).transform") == 'none'
                assert quick.evaluate("el => getComputedStyle(el).transform") == 'none'
                touch.send('Input.dispatchTouchEvent',{'type':'touchCancel','touchPoints':[]})
                expect(page.locator('#gaokaoCard[data-pressed]')).to_have_count(0)
                page.wait_for_function("el => getComputedStyle(el).transform === 'none' || new DOMMatrix(getComputedStyle(el).transform).isIdentity",arg=icon)
                touch.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[point]})
                expect(quick).to_have_attribute('data-pressed','')
                touch.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
                expect(page.locator('#gaokaoCard[data-pressed]')).to_have_count(0)

                card=page.get_by_role('region',name='每日签到')
                card.get_by_role('button',name='签到',exact=True).tap()
                done=card.locator('.checkin-done[data-arriving]')
                expect(done).to_have_text('已签到')
                assert done.locator('svg').evaluate('el => getComputedStyle(el).animationName') == animation
                assert card.locator('.checkin-streak-text').inner_text() == '连签 2 天'
                record('checkin-touch-'+motion);context.close()

            browser.close()
            if server:server.shutdown()
            print('签到卡浏览器通过',counter[0],'组',flush=True)
            return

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
            state={'profileSaveError':True}
            context,page,writes,record=page_for(393,'light','user',state)
            page.goto(origin+'/profile')
            page.get_by_role('button',name='编辑资料').click()
            name=page.locator('#editNickname');save=page.locator('#saveProfileBtn')
            name.fill('巡检新昵称');name.press('Enter')
            expect(page.locator('.toast-error')).to_contain_text('昵称已被使用')
            expect(name).to_have_value('巡检新昵称');expect(save).to_be_enabled()
            state.update(profileSaveError=False,profileHtml=True);save.click()
            expect(page.locator('.toast-error').last).to_contain_text('服务器未返回确认')
            expect(save).to_be_enabled();expect(name).to_have_value('巡检新昵称')
            state['profileHtml']=False;save.click()
            page.wait_for_url('**/profile')
            expect(page.locator('.toast-success')).to_contain_text('个人资料已保存')
            page.reload(wait_until='networkidle');expect(page.locator('.toast-success')).to_have_count(0)
            assert len([w for w in writes if w['path']=='/api/auth/profile'])==3
            record('profile-save-return');context.close()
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
            expect(page.locator('.toast-error')).to_contain_text('网络错误，请稍后重试')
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
            for width in [320,393,768,769,1440]:
                for theme in ['light','dark']:
                    context,page,writes,record=page_for(width,theme,None,state={'followSystem':True})
                    page.goto(origin+'/',wait_until='networkidle')
                    control=page.get_by_role('group',name='外观主题')
                    light=control.get_by_role('button',name='浅色')
                    dark=control.get_by_role('button',name='深色')
                    expect(control.get_by_role('button')).to_have_count(2)
                    expect(control).to_have_attribute('data-current',theme)
                    expect(light).to_have_attribute('aria-pressed','false')
                    expect(dark).to_have_attribute('aria-pressed','false')
                    assert page.evaluate('localStorage.getItem("theme")') is None
                    bounds=control.bounding_box()
                    assert bounds['x']>=0 and bounds['x']+bounds['width']<=width, (width,bounds)
                    page.emulate_media(color_scheme='dark')
                    expect(control).to_have_attribute('data-current','dark')
                    light.focus()
                    page.keyboard.press('Enter')
                    expect(light).to_have_attribute('aria-pressed','true')
                    expect(control).to_have_attribute('data-current','light')
                    assert control.get_attribute('data-motion') is None
                    assert page.evaluate('localStorage.getItem("theme")')=='light'
                    page.reload(wait_until='domcontentloaded')
                    expect(light).to_have_attribute('aria-pressed','true')
                    if width==1440:
                        other=context.new_page()
                        other.emulate_media(color_scheme='dark')
                        other.goto(origin+'/agreement.html',wait_until='domcontentloaded')
                        expect(other.locator('html')).not_to_have_attribute('data-theme','dark')
                    light.click()
                    expect(light).to_have_attribute('aria-pressed','false')
                    expect(control).to_have_attribute('data-current','dark')
                    assert page.evaluate('localStorage.getItem("theme")')=='system'
                    assert control.evaluate("e => parseFloat(getComputedStyle(e,'::after').transitionDuration)") < .001
                    if width==1440:
                        expect(other.locator('html')).to_have_attribute('data-theme','dark')
                        other.close()
                    page.emulate_media(color_scheme=theme)
                    expect(control).to_have_attribute('data-current',theme)
                    page.reload(wait_until='domcontentloaded')
                    page.mouse.move(0,0)
                    record('theme-modes');context.close()
            context,page,writes,record=page_for(1440,'light',None,motion='no-preference')
            page.goto(origin+'/',wait_until='networkidle')
            control=page.get_by_role('group',name='外观主题')
            result=control.evaluate("""el => new Promise(resolve => {
                function press(mode) {
                    el.querySelector('[value="'+mode+'"]').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));
                }
                function indicator() {
                    return el.getAnimations({subtree:true}).find(a=>a.transitionProperty==='transform'&&a.effect.pseudoElement==='::after');
                }
                press('dark');
                const first=indicator();
                const duration=first.effect.getTiming().duration;
                first.pause();
                first.currentTime=72;
                const mid=new DOMMatrix(getComputedStyle(el,'::after').transform).m41;
                press('light');
                const reverse=indicator();
                const frame=reverse.effect.getKeyframes()[0].transform;
                const reverseStart=new DOMMatrix(frame==='none'?undefined:frame).m41;
                reverse.finish();
                const end=getComputedStyle(el,'::after').transform;
                resolve({duration,mid,reverseStart,end});
            })""")
            assert result['duration']==180 and 0<result['mid']<36 and abs(result['reverseStart']-result['mid'])<1 and result['end']=='none',result
            record('theme-motion-reversal');context.close()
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
            print('主题和天气浏览器通过',counter[0],'组',flush=True)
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
        expect(page.locator('#notificationSidebar')).to_be_visible();expect(page.locator('#notificationSidebar .notification-content')).to_contain_text('同学回复了你的帖子。')
        expect(page.locator('#notificationSidebar .notification-content')).to_have_attribute('href','/post/214#comments')
        page.keyboard.press('Escape');expect(page.locator('#navNotification')).to_be_focused()
        page.locator('#navNotification').click();page.locator('#notificationSidebar .btn-mark-all').click()
        assert any(w['path']=='/api/notifications/read-all' for w in writes)
        record('notification-drawer');context.close()

        state={'closed':True};context,page,writes,record=page_for(state=state)
        page.goto(origin+'/radio',wait_until='networkidle');expect(page.locator('#submitSong')).to_be_disabled();expect(page.locator('#songName')).to_be_disabled()
        state['closed']=False;page.reload(wait_until='networkidle')
        page.locator('[data-slot-id="4"]').click();page.locator('#dateCardsGrid input[value="71"]').check();page.locator('#songName').fill('想点的歌');page.locator('#songArtist').fill('喜欢的歌手')
        page.reload(wait_until='networkidle');expect(page.locator('#songName')).to_have_value('想点的歌');expect(page.locator('#dateCardsGrid input[value="71"]')).to_be_checked()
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
        page.goto(origin+'/profile?feedback=1',wait_until='networkidle');page.wait_for_url('**/feedback#myFeedback');expect(page.locator('#feedbackForm')).to_be_visible()
        page.locator('input[name="type"][value="suggest"]').check();page.locator('#feedbackTitle').fill('功能建议');page.locator('#feedbackContent').fill('这里是一条模拟反馈');page.locator('#submitBtn').click()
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
