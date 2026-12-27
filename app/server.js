'use strict';

const config = require('./config');
const db = require('./db');
const { createApp } = require('./app');

const app = createApp();
const server = app.listen(config.port, () => {
  console.log('SRHD 科研论文数据汇交平台已启动：http://127.0.0.1:' + config.port);
  console.log('数据库：' + config.db.host + ':' + config.db.port + '/' + config.db.database);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('收到 ' + signal + '，正在停止服务…');
  server.close(async () => {
    try { await db.end(); } catch (err) { /* ignore */ }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

module.exports = server;
