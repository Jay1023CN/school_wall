'use strict';
const express = require('express');
const { registerMiddlewares } = require('./http/middleware');
const { registerStaticPages } = require('./http/static-pages');
const { registerApiRoutes } = require('./http/routes');

function createApp({ middleware, staticPages, resolveRouter } = {}) {
  const app = express();
  registerMiddlewares(app, middleware);
  registerStaticPages(app, staticPages);
  registerApiRoutes(app, { resolveRouter });
  app.use('/api', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.status(404).json({ code: 404, message: '接口不存在' });
  });
  app.use('/api', (error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
    if (status === 500) console.error('[API] 请求处理失败:', error.code || error.name);
    res.set('Cache-Control', 'no-store');
    res.status(status).json({ code: status, message: status === 500 ? '服务器错误' : '请求无法处理' });
  });

  return app;
}

module.exports = { createApp };
