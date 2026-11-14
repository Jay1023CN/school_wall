const https = require('https');
const http = require('http');
const { publicPostUrl } = require('./public-search');

const BAIDU_SITE_URL = process.env.BAIDU_SITE_URL || process.env.SITE_URL || 'https://campus.example.com';
const BAIDU_PUSH_TOKEN = process.env.BAIDU_PUSH_TOKEN || '';
const BAIDU_PUSH_API = process.env.BAIDU_PUSH_API || 'http://data.zz.baidu.com/urls';

function getBaiduApiUrl() {
  const url = new URL(BAIDU_PUSH_API);
  url.searchParams.set('site', BAIDU_SITE_URL);
  url.searchParams.set('token', BAIDU_PUSH_TOKEN);
  return url;
}

function pushToBaidu(urls) {
  if (!urls || urls.length === 0) return;
  if (!BAIDU_PUSH_TOKEN) {
    console.warn('[baidu-push] 未配置 BAIDU_PUSH_TOKEN，跳过推送');
    return;
  }
  const body = urls.join('\n');
  let apiUrl;
  try { apiUrl = getBaiduApiUrl(); } catch (_) {
    console.warn('[baidu-push] 推送地址无效，已跳过');
    return;
  }
  if (!['http:', 'https:'].includes(apiUrl.protocol)) {
    console.warn('[baidu-push] 推送地址协议无效，已跳过');
    return;
  }
  const client = apiUrl.protocol === 'https:' ? https : http;
  const req = client.request(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' }
  }, res => {
    let data = '';
    res.setEncoding('utf8');
    res.on('data', chunk => {
      data += chunk;
      if (data.length > 65536) req.destroy();
    });
    res.on('end', () => {
      try {
        const result = JSON.parse(data);
        if (res.statusCode >= 200 && res.statusCode < 300 && Number.isInteger(result.success)) {
          console.log(`[baidu-push] 成功提交 ${result.success} 条`);
        } else {
          console.warn(`[baidu-push] 提交未成功，HTTP ${res.statusCode}`);
        }
      } catch (_) { console.warn('[baidu-push] 推送服务返回了无效数据'); }
    });
  });
  req.setTimeout(10000, () => req.destroy());
  req.on('error', err => console.error('[baidu-push] 推送失败:', err.code || 'request_error'));
  req.write(body);
  req.end();
}

function pushPost(postId) {
  try { pushToBaidu([publicPostUrl(BAIDU_SITE_URL, postId)]); }
  catch (_) { console.warn('[baidu-push] 帖子地址无效，已跳过'); }
}

module.exports = { pushToBaidu, pushPost };
