'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const config = require('../app/config');
const { writeSeedFiles } = require('./seed-files');

const DB_NAME = config.db.database;

function mysqlBaseArgs() {
  const args = ['--protocol=tcp', '-h', config.adminDb.host, '-P', String(config.adminDb.port),
    '-u', config.adminDb.user, '--default-character-set=utf8mb4', '--batch'];
  return args;
}

function runSqlText(sql, options = {}) {
  const args = mysqlBaseArgs();
  if (options.force) args.push('--force');
  if (options.database) args.push(options.database);
  const env = { ...process.env };
  if (config.adminDb.password) env.MYSQL_PWD = config.adminDb.password;
  else delete env.MYSQL_PWD;
  const result = spawnSync(config.mysqlClient, args, {
    input: sql, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || '').trim();
    throw new Error('MySQL 执行失败' + (options.label ? '（' + options.label + '）' : '') + '：' + detail);
  }
  if (options.label) {
    const errText = (result.stderr || '').trim();
    if (errText) console.log(errText.split('\n').slice(0, 3).join('\n'));
  }
  return result;
}

function runSqlFile(relativePath, options = {}) {
  const file = path.resolve(config.root, relativePath);
  const sql = fs.readFileSync(file, 'utf8');
  return runSqlText(sql, { ...options, label: relativePath });
}

async function resetDatabase() {
  const dbName = String(DB_NAME).replace(/[^A-Za-z0-9_]/g, '');
  if (!dbName) throw new Error('数据库名不合法：' + DB_NAME);

  fs.rmSync(config.uploadDir, { recursive: true, force: true });
  fs.mkdirSync(config.uploadDir, { recursive: true });
  writeSeedFiles();

  console.log('重置数据库 ' + dbName + ' …');
  runSqlText(
    'DROP DATABASE IF EXISTS `' + dbName + '`;\n' +
    'CREATE DATABASE `' + dbName + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;\n' +
    'USE `' + dbName + '`;\n',
    { label: 'create-database' }
  );

  const common = { database: dbName };
  runSqlFile('sql/01-schema.sql', common);
  runSqlFile('sql/04-trigger.sql', common);
  runSqlFile('sql/04-trigger-p1.sql', common);
  runSqlFile('sql/04-trigger-audit.sql', common);
  runSqlFile('sql/03-proc.sql', common);
  runSqlFile('sql/05-test.sql', common);
  console.log('初始化权限（首次 REVOKE 报 1141 由 --force 跳过，属预期）…');
  const perm = runSqlFile('sql/06-permission.sql', { database: dbName, force: true });
  const permErr = (perm.stderr || '').trim();
  if (permErr) console.log(permErr.split('\n').filter((l) => !l.includes('1141')).slice(0, 5).join('\n'));

  console.log('数据库重置完成。种子文件已写入 storage/，演示数据已载入。');
}

if (require.main === module) {
  resetDatabase().then(() => process.exit(0)).catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}

module.exports = { resetDatabase, runSqlFile, runSqlText, mysqlBaseArgs };
