'use strict';

const assert = require('assert');
const CampusLinks = require('../frontend/js/content-links.js');

const links = (text, options) => CampusLinks.extract(text, options);
const hrefs = (text, options) => links(text, options).map(link => link.href);

// 裸域名也能识别，末尾孤立的 # 不算链接的一部分
assert.deepStrictEqual(hrefs('v.wjx.cn/vm/rZCxE7C.aspx#'), ['https://v.wjx.cn/vm/rZCxE7C.aspx']);
assert.deepStrictEqual(hrefs('填一下 www.baidu.com/s?wd=a'), ['https://www.baidu.com/s?wd=a']);

// 末尾的中文标点、英文标点和多余括号不进链接；链接自身的括号保留
assert.deepStrictEqual(hrefs('详见https://a.com/x，快来'), ['https://a.com/x']);
assert.deepStrictEqual(hrefs('（https://a.com/x）。'), ['https://a.com/x']);
assert.deepStrictEqual(hrefs('see (https://a.com/x).'), ['https://a.com/x']);
assert.deepStrictEqual(hrefs('https://en.wikipedia.org/wiki/A_(B)'), ['https://en.wikipedia.org/wiki/A_(B)']);
assert.deepStrictEqual(hrefs('**https://a.com/x**'), ['https://a.com/x']);

// 邮箱、文件名、其他协议都不是链接
assert.deepStrictEqual(hrefs('联系 abc@qq.com 或 abc@mail.example.com'), []);
assert.deepStrictEqual(hrefs('app.js 和 报告.pdf 以及 3.5 版本'), []);
assert.deepStrictEqual(hrefs('javascript:alert(1) ftp://a.com/x data:text/html,hi'), []);

// HTML 转义：查询串里的 & 只转义一次，标签与属性注入不能出现
const html = CampusLinks.render('<script>alert(1)</script> https://a.com/x?a=1&b=2 https://a.com/"onmouseover="x');
assert(!html.includes('<script'), '正文中的标签必须转义');
assert(html.includes('href="https://a.com/x?a=1&amp;b=2"'), 'href 中的 & 必须恰好转义一次');
assert(!html.includes('&amp;amp;'), '不得重复转义');
assert(!/onmouseover="x"/.test(html.replace(/&quot;/g, '')) || !html.includes(' onmouseover='), '不得生成事件属性');

// 分类与属性
const internal = links('https://campus.example.com/post/12', { host: 'campus.example.com' })[0];
assert.strictEqual(internal.kind, 'internal');
assert(!/target=/.test(CampusLinks.render('https://campus.example.com/post/12', { host: 'campus.example.com' })), '站内链接在当前页打开');
assert.strictEqual(links('https://mp.weixin.qq.com/s/abc')[0].kind, 'trusted');
assert.strictEqual(links('https://a.com')[0].kind, 'external');
assert.strictEqual(links('https://campus.example.com@evil.com/x', { host: 'campus.example.com' })[0].kind, 'external', '带账号信息的伪装链接必须按外链处理');
const external = CampusLinks.render('https://a.com/x');
assert(external.includes('target="_blank"') && external.includes('rel="noopener noreferrer nofollow ugc"') && external.includes('post-link-external'));

// 显示文本去掉协议并截断，完整地址保留在 title
const long = CampusLinks.render('https://example.com/' + 'a'.repeat(80));
assert(/>example\.com\/a+…<\/a>/.test(long) && long.includes('title="example.com/'), '长链接必须截断显示');

// 换行与简易 Markdown 只作用于普通文本
assert.strictEqual(CampusLinks.render('a\nb'), 'a<br>b');
const marked = CampusLinks.render('**重点** https://a.com', { markdown: true });
assert(marked.startsWith('<strong>重点</strong> <a '));
assert.strictEqual(CampusLinks.render('**x**'), '**x**');

// 公众号：只有微信自己的链接保留 <a>，其余显示为可复制的文字
const wechat = CampusLinks.renderWechat('看 https://mp.weixin.qq.com/s/abc 和 v.wjx.cn/vm/xx');
assert(wechat.includes('<a href="https://mp.weixin.qq.com/s/abc"'), '微信文章链接保留可点');
assert(wechat.includes('v.wjx.cn/vm/xx') && !/<a [^>]*wjx/.test(wechat), '外链在公众号里只展示文字');

// 评论：链接可点，@提及高亮，且两者互不干扰、不重复转义
const comment = CampusLinks.renderComment('@小明 来填 v.wjx.cn/vm/x?a=1&b=2 谢谢 <b>', { mentionData: true });
assert(comment.includes('<span class="mentioned-user" data-username="小明">@小明</span>'), '提及仍然高亮');
assert(comment.includes('href="https://v.wjx.cn/vm/x?a=1&amp;b=2"') && !comment.includes('&amp;amp;'), '评论里的链接可点且只转义一次');
assert(!comment.includes('<b>') && !/mentioned-user[^>]*>@[^<]*<a /.test(comment), '标签转义、链接内不会被当成提及');
assert(CampusLinks.renderComment('a\nb') === 'a<br>b');
assert(!CampusLinks.renderComment('@https://a.com/x').includes('mentioned-user"><a'), '提及不吞链接');

// 显示时解码中文，href 保持编码
const cjk = links('www.baidu.com/s?wd=校园墙')[0];
assert.strictEqual(cjk.full, 'baidu.com/s?wd=校园墙');
assert(cjk.href.includes('%E6%A0%A1'));

// 去重
assert.deepStrictEqual(hrefs('a.com/x a.com/x https://a.com/x'), ['https://a.com/x']);

console.log('[content-links] 通过：裸域名、标点边界、转义、分类与公众号输出');
