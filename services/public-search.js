'use strict';

const MAX_SITEMAP_URLS = 50000;
const PUBLIC_PAGES = ['/', '/radio', '/feedback', '/agreement', '/privacy'];

function postId(value) {
  const text = String(value ?? '');
  if (!/^\d+$/.test(text)) return null;
  const id = Number(text);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function publicPostUrl(siteUrl, value) {
  const id = postId(value);
  if (!id) throw new TypeError('Invalid public post ID');
  return `${String(siteUrl).replace(/\/+$/, '')}/post/${id}`;
}

function escapeMarkup(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function renderSitemap(siteUrl, posts) {
  const origin = String(siteUrl).replace(/\/+$/, '');
  const entries = PUBLIC_PAGES.map(page => `  <url><loc>${escapeMarkup(origin + page)}</loc></url>`);
  for (const post of posts) {
    const id = postId(post.id);
    if (!id) continue;
    entries.push(`  <url><loc>${escapeMarkup(publicPostUrl(origin, id))}</loc></url>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
}

function renderPublicPost(template, siteUrl, post) {
  const title = String(post.title || '帖子详情');
  const content = String(post.content || '');
  const fullTitle = `${title} - 校园墙`;
  const description = content.replace(/\s+/g, ' ').trim().slice(0, 160) || '查看校园墙上的帖子详情';
  const url = publicPostUrl(siteUrl, post.id);
  const html = template
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeMarkup(fullTitle)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${escapeMarkup(description)}">`)
    .replace(/<meta property="og:title" content="[^"]*">/, () => `<meta property="og:title" content="${escapeMarkup(fullTitle)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, () => `<meta property="og:description" content="${escapeMarkup(description)}">`)
    .replace('</head>', `  <link rel="canonical" href="${escapeMarkup(url)}">\n  <meta property="og:url" content="${escapeMarkup(url)}">\n</head>`)
    .replace('<div class="detail-card" id="postDetail">', () => `<div class="detail-card" id="postDetail"><h1 class="detail-title">${escapeMarkup(title)}</h1><div class="detail-content" style="white-space:pre-wrap">${escapeMarkup(content)}</div>`);
  return html;
}

function createSitemapHandler(pool, siteUrl) {
  return async function sitemap(req, res) {
    try {
      const [posts] = await pool.execute(
        `SELECT id FROM posts WHERE status = "approved" AND is_deleted = 0 ORDER BY id DESC LIMIT ${MAX_SITEMAP_URLS - PUBLIC_PAGES.length}`
      );
      res.set('Cache-Control', 'no-cache, must-revalidate');
      res.type('application/xml').send(renderSitemap(siteUrl, posts));
    } catch (error) {
      console.error('生成 sitemap 失败:', error.code || error.message);
      res.status(503).send('Sitemap temporarily unavailable');
    }
  };
}

module.exports = { MAX_SITEMAP_URLS, PUBLIC_PAGES, postId, publicPostUrl, renderSitemap, renderPublicPost, createSitemapHandler };
