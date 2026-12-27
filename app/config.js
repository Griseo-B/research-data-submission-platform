'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const envFile = path.join(ROOT, '.env');

if (fs.existsSync(envFile)) {
  try {
    process.loadEnvFile(envFile);
  } catch (err) {
    console.warn('[config] 读取 .env 失败：', err.message);
  }
}

function envInt(name, fallback) {
  const raw = process.env[name];
  const n = Number(raw);
  return Number.isFinite(n) && raw !== '' && raw !== undefined ? Math.trunc(n) : fallback;
}

function findMysqlClient() {
  if (process.env.SRHD_MYSQL_CLIENT) return process.env.SRHD_MYSQL_CLIENT;
  const candidates = [
    'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql.exe',
    'C:/Program Files/MySQL/MySQL Server 8.4/bin/mysql.exe',
    'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql',
    '/usr/bin/mysql',
    '/usr/local/bin/mysql'
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return 'mysql';
}

const config = {
  root: ROOT,
  envFile,
  port: envInt('SRHD_APP_PORT', envInt('PORT', 3000)),
  db: {
    host: process.env.SRHD_DB_HOST || '127.0.0.1',
    port: envInt('SRHD_DB_PORT', 3306),
    user: process.env.SRHD_DB_USER || 'srhd_app',
    password: process.env.SRHD_DB_PASSWORD || '',
    database: process.env.SRHD_DB_NAME || 'paper_submission',
    waitForConnections: true,
    connectionLimit: envInt('SRHD_DB_POOL', 10),
    queueLimit: 0,
    dateStrings: true,
    charset: 'utf8mb4',
    enableKeepAlive: true,
    allowPublicKeyRetrieval: true
  },
  adminDb: {
    host: process.env.SRHD_DB_HOST || '127.0.0.1',
    port: envInt('SRHD_DB_PORT', 3306),
    user: process.env.SRHD_DB_ADMIN_USER || 'root',
    password: process.env.SRHD_DB_ADMIN_PASSWORD || '',
    dateStrings: true,
    charset: 'utf8mb4',
    allowPublicKeyRetrieval: true
  },
  storageRoot: process.env.SRHD_STORAGE_DIR || path.join(ROOT, 'storage'),
  uploadDir: process.env.SRHD_UPLOAD_DIR || path.join(process.env.SRHD_STORAGE_DIR || path.join(ROOT, 'storage'), 'uploads'),
  mysqlClient: findMysqlClient(),
  maxUploadBytes: envInt('SRHD_MAX_UPLOAD_MB', 20) * 1024 * 1024,
  sessionTtlMs: envInt('SRHD_SESSION_HOURS', 8) * 60 * 60 * 1000,
  cookieName: 'srhd_session'
};

module.exports = config;
