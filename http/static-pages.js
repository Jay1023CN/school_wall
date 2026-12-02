'use strict';
const express = require('express');
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/database');
const { postId, renderPublicPost, createSitemapHandler } = require('../services/public-search');

function registerStaticPages(app, { staticRoot = path.resolve(__dirname, '..', 'public'),
  searchPool = pool, siteUrl = process.env.SITE_URL || 'https://campus.example.com' } = {}) {
  const pageAliases = {
    '/radio': 'radio.html',
    '/profile': 'profile.html',
    '/login': 'login.html',
    '/register': 'register.html',
    '/new-post': 'new-post.html',
    '/edit-post': 'edit-post.html',
    '/edit-profile': 'edit-profile.html',
    '/feedback': 'feedback.html',
    '/agreement': 'agreement.html',
    '/privacy': 'privacy.html',
    '/admin/mp-draft': 'admin/mp-draft.html'
  };

  function setHtmlRevalidationHeaders(res) {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.setHeader('Surrogate-Control', 'no-cache');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }

  function setAdminHtmlCacheHeaders(res) {
    setHtmlRevalidationHeaders(res);
  }

  function sendHtmlPage(res, relativePath) {
    setHtmlRevalidationHeaders(res);
    return res.sendFile(path.join(staticRoot, relativePath));
  }

  Object.keys(pageAliases).forEach((route) => {
    app.get(route, (req, res) => {
      if (route === '/profile' && req.query.feedback === '1') {
        setHtmlRevalidationHeaders(res);
        return res.redirect('/feedback#myFeedback');
      }
      return sendHtmlPage(res, pageAliases[route]);
    });
  });
  app.get('/sitemap.xml', createSitemapHandler(searchPool, siteUrl));
  app.get('/post/:id', async (req, res) => {
    const id = postId(req.params.id);
    setHtmlRevalidationHeaders(res);
    if (!id) {
      res.set('X-Robots-Tag', 'noindex, nofollow');
      return sendHtmlPage(res, 'post-detail.html');
    }
    try {
      // Only the same approved, undeleted content available to anonymous visitors is rendered.
      const [rows] = await searchPool.execute(
        "SELECT id, title, content FROM posts WHERE id = ? AND status = 'approved' AND is_deleted = 0 LIMIT 1", [id]
      );
      if (!rows.length) {
        res.set('X-Robots-Tag', 'noindex, nofollow');
        return sendHtmlPage(res, 'post-detail.html');
      }
      const template = await fs.promises.readFile(path.join(staticRoot, 'post-detail.html'), 'utf8');
      return res.type('html').send(renderPublicPost(template, siteUrl, rows[0]));
    } catch (error) {
      console.error('[search] 帖子页面暂不可用:', error.code || error.message);
      res.set('X-Robots-Tag', 'noindex, nofollow');
      res.set('Retry-After', '60');
      return res.status(503).send('页面暂时不可用，请稍后重试');
    }
  });

  app.get('/uploads/avatars/default.png', (req, res) => {
    res.sendFile(path.join(staticRoot, 'images', 'default-avatar.png'));
  });

  app.use(express.static(staticRoot, {
    setHeaders: (res, filePath) => {
      if (/[\\/]admin[\\/]index\.html$/i.test(filePath)) {
        setAdminHtmlCacheHeaders(res);
      } else if (/\.html$/i.test(filePath)) {
        setHtmlRevalidationHeaders(res);
      }

      if (/\.(css|js)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=86400');
        res.setHeader('Surrogate-Control', 'public, max-age=300, stale-while-revalidate=86400');
      }

      if (/\.(jpg|jpeg|png|gif|webp|svg|ico)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
      }

      if (/\.(mp4|webm|ogv)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
        res.setHeader('Accept-Ranges', 'bytes');
      }
    }
  }));
}

module.exports = { registerStaticPages };
