'use strict';

const express = require('express');
const path = require('path');
const config = require('./config');
const { AppError, fromDbError } = require('./errors');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use('/api', require('./routes'));

  const publicDir = path.join(config.root, 'public');
  app.use(express.static(publicDir, { index: 'index.html' }));
  app.get('/', (req, res) => res.sendFile(path.join(publicDir, 'index.html')));

  app.use('/api', (req, res) => {
    res.status(404).json({ ok: false, error: { code: 'E4040', message: '接口不存在。' } });
  });
  app.use((req, res) => {
    res.status(404).type('text/plain; charset=utf-8').send('未找到页面。');
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    let appError;
    if (err instanceof AppError) appError = err;
    else if (err && err.type === 'entity.parse.failed') appError = new AppError('E4000', '请求体不是合法 JSON。');
    else appError = fromDbError(err);
    if (appError.status >= 500) console.error('[' + appError.code + ']', err);
    res.status(appError.status).json({ ok: false, error: { code: appError.code, message: appError.message } });
  });

  return app;
}

module.exports = { createApp };
