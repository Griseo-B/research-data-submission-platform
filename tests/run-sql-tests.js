'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const mysql = require('mysql2/promise');
const config = require('../app/config');
const { resetDatabase } = require('../scripts/reset-db');

const DB = config.db.database;
let passed = 0;
let failed = 0;

function check(name, ok, detail) {
  if (ok) {
    passed += 1;
    console.log('[PASS] ' + name);
  } else {
    failed += 1;
    console.log('[FAIL] ' + name + (detail ? ' — ' + detail : ''));
  }
}

function equal(name, actual, expected) {
  check(name + '（实际 ' + actual + '）', actual === expected, '期望 ' + expected);
}

function triggerNames(relativePath) {
  const text = fs.readFileSync(path.resolve(config.root, relativePath), 'utf8');
  return Array.from(text.matchAll(/CREATE TRIGGER\s+(\w+)/g)).map((m) => m[1]);
}

function planText(rows) {
  return rows.map((r) => r.table + ':' + r.type + (r.key ? ':' + r.key : '') + (r.rows != null ? ':' + r.rows : '')).join(' | ');
}

function runAppSql(sql) {
  const args = ['--protocol=tcp', '-h', config.db.host, '-P', String(config.db.port),
    '-u', config.db.user, '--default-character-set=utf8mb4', '--batch', DB];
  const env = { ...process.env };
  if (config.db.password) env.MYSQL_PWD = config.db.password;
  else delete env.MYSQL_PWD;
  const result = spawnSync(config.mysqlClient, args, {
    input: sql, encoding: 'utf8', env, cwd: config.root, maxBuffer: 64 * 1024 * 1024
  });
  if (result.error) throw result.error;
  return result;
}

async function triggerError(conn, sql, expectedCode) {
  let err = null;
  try {
    await conn.query(sql);
  } catch (e) {
    err = e;
  }
  if (!err) return { ok: false, detail: '语句未报错' };
  const message = String(err.sqlMessage || err.message || '');
  return {
    ok: message.includes(expectedCode),
    detail: (err.code || '') + ' / ' + message
  };
}

async function main() {
  await resetDatabase();
  const root = await mysql.createConnection({
    host: config.adminDb.host, port: config.adminDb.port, user: config.adminDb.user,
    password: config.adminDb.password, database: DB, charset: 'utf8mb4'
  });
  const app = await mysql.createConnection({
    host: config.db.host, port: config.db.port, user: config.db.user,
    password: config.db.password, database: DB, charset: 'utf8mb4', allowPublicKeyRetrieval: true
  });

  try {
    const [tableRows] = await root.query("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'", [DB]);
    equal('基表 24 张', Number(tableRows[0].n), 24);

    const [viewRows] = await root.query("SELECT COUNT(*) AS n FROM information_schema.VIEWS WHERE TABLE_SCHEMA = ?", [DB]);
    equal('视图 2 个', Number(viewRows[0].n), 2);

    const [procRows] = await root.query("SELECT COUNT(*) AS n FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = ? AND ROUTINE_TYPE = 'PROCEDURE'", [DB]);
    equal('存储过程 1 个', Number(procRows[0].n), 1);

    const [fkRows] = await root.query("SELECT COUNT(*) AS n FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = ?", [DB]);
    equal('外键 53 个', Number(fkRows[0].n), 53);

    const [fkRuleRows] = await root.query("SELECT COUNT(*) AS n FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = ? AND (DELETE_RULE <> 'RESTRICT' OR UPDATE_RULE <> 'RESTRICT')", [DB]);
    equal('外键删除/更新规则均为 RESTRICT', Number(fkRuleRows[0].n), 0);

    const [checkRows] = await root.query("SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = ? AND CONSTRAINT_TYPE = 'CHECK'", [DB]);
    equal('CHECK 约束 28 条', Number(checkRows[0].n), 28);

    const [roleRows] = await root.query("SELECT COUNT(*) AS n FROM role", [DB]);
    equal('角色参考数据 5 条', Number(roleRows[0].n), 5);

    const [triggerRows] = await root.query("SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = ?", [DB]);
    equal('触发器 32 个（20 P0 + 9 P1 + 3 审计）', triggerRows.length, 32);
    const present = new Set(triggerRows.map((r) => r.TRIGGER_NAME));
    const p0 = triggerNames('sql/04-trigger.sql');
    const p1 = triggerNames('sql/04-trigger-p1.sql');
    const audit = triggerNames('sql/04-trigger-audit.sql');
    check('全部 20 个 P0 触发器已安装', p0.length === 20 && p0.every((n) => present.has(n)), p0.filter((n) => !present.has(n)).join(','));
    check('全部 9 个 P1 触发器已安装', p1.length === 9 && p1.every((n) => present.has(n)), p1.filter((n) => !present.has(n)).join(','));
    check('全部 3 个审计触发器已安装', audit.length === 3 && audit.every((n) => present.has(n)), audit.filter((n) => !present.has(n)).join(','));

    const [overview] = await app.query("SELECT batch_id, batch_no, batch_status, author_total, confirmed_total, objection_total FROM v_submission_overview WHERE paper_id = 1");
    check('v_submission_overview 可查询且种子批次一致', overview.length === 1 && Number(overview[0].batch_id) === 1 && overview[0].batch_status === 'PENDING_AUTHORS' && Number(overview[0].author_total) === 4 && Number(overview[0].confirmed_total) === 3, JSON.stringify(overview));

    const [progress] = await app.query("SELECT batch_status, author_total, confirmed_total, pending_total FROM v_batch_confirmation_progress WHERE batch_id = 1");
    check('v_batch_confirmation_progress 可查询且为 3/4', progress.length === 1 && Number(progress[0].author_total) === 4 && Number(progress[0].confirmed_total) === 3 && Number(progress[0].pending_total) === 1, JSON.stringify(progress));

    const [versions] = await root.query("SELECT version_id, storage_key FROM material_version ORDER BY version_id");
    const missingFiles = versions.filter((v) => !fs.existsSync(path.join(config.storageRoot, v.storage_key))).map((v) => v.version_id);
    equal('全部材料版本在 storage/ 有对应文件', missingFiles.length, 0);

    const opError = await triggerError(root, "UPDATE operation_log SET action = action WHERE log_id = 1", 'E4102');
    check('P0：operation_log 禁止 UPDATE（E4102）', opError.ok, opError.detail);
    const histError = await triggerError(root, "DELETE FROM confirmation_history WHERE history_id = 1", 'E4101');
    check('P0：confirmation_history 禁止 DELETE（E4101）', histError.ok, histError.detail);
    const confirmError = await triggerError(root, "DELETE FROM author_confirmation WHERE batch_id = 1 AND person_id = 2", 'E4103');
    check('P0：author_confirmation 禁止 DELETE（E4103）', confirmError.ok, confirmError.detail);

    let versionUpdateError = null;
    try {
      await app.query("UPDATE material_version SET access_level = access_level WHERE version_id = 1");
    } catch (e) {
      versionUpdateError = e;
    }
    check('应用账号无 material_version UPDATE 权限（版本只追加）', !!versionUpdateError && (versionUpdateError.errno === 1142 || versionUpdateError.code === 'ER_TABLEACCESS_DENIED_ERROR'), versionUpdateError ? versionUpdateError.code + ' / ' + versionUpdateError.sqlMessage : '更新意外成功');

    await app.query('SET @srhd_actor_account_id = 2');
    await app.query('CALL sp_submit_batch_for_review(1, @ok, @code, @msg, @sid)');
    const [spOut] = await app.query('SELECT @ok AS ok, @code AS code, @msg AS msg, @sid AS sid');
    equal('存储过程拒绝 3/4 批次提交（p_ok）', Number(spOut[0].ok), 0);
    equal('存储过程返回 E4001', String(spOut[0].code), 'E4001');
    check('存储过程失败消息含未确认人数', /还有 1 位作者未确认/.test(String(spOut[0].msg)), String(spOut[0].msg));
    equal('存储过程失败不生成送审单（p_submission_id）', spOut[0].sid, null);

    const [subCount] = await root.query("SELECT COUNT(*) AS n FROM submission WHERE batch_id = 1");
    equal('失败提交不留下 submission 行', Number(subCount[0].n), 0);

    await app.query('SET @srhd_actor_account_id = 1');
    await app.query('CALL sp_submit_batch_for_review(1, @ok, @code, @msg, @sid)');
    const [spOutAdmin] = await app.query('SELECT @ok AS ok, @code AS code, @msg AS msg');
    equal('管理员调用提交过程返回 E4003', String(spOutAdmin[0].code), 'E4003');

    const [batchAfter] = await root.query("SELECT status FROM submission_batch WHERE batch_id = 1");
    equal('失败提交后批次仍为 PENDING_AUTHORS', batchAfter[0].status, 'PENDING_AUTHORS');

    const queryFile = fs.readFileSync(path.resolve(config.root, 'sql/02-query.sql'), 'utf8');
    const cli = runAppSql(queryFile);
    check('02-query.sql 可由应用账号只读执行', cli.status === 0, (cli.stderr || '').trim().slice(0, 400));
    const out = cli.stdout || '';
    check('Q1 输出作者确认明细且含未确认作者', out.includes('author_name') && out.includes('confirmation_status') && out.includes('周文彬'), '缺少 Q1 关键列或未确认作者');
    check('Q2 输出研究所未完成确认论文', out.includes('pending_total') && out.includes('unconfirmed_names') && out.includes('周文彬'), '缺少 Q2 关键列或待确认名单');
    check('Q3 输出结果反向追溯（含代码/数据/日志版本）', out.includes('code_version_id') && out.includes('data_version_id') && out.includes('log_version_id') && out.includes('result_sha256'), '缺少 Q3 关联版本列');

    const [plan1] = await app.query("EXPLAIN SELECT b.batch_id, b.batch_no, p.title, b.status FROM batch_author ba JOIN submission_batch b ON b.batch_id = ba.batch_id JOIN paper p ON p.paper_id = b.paper_id WHERE ba.person_id = 2 AND b.status IN ('PENDING_AUTHORS', 'AUTHORS_CONFIRMED') ORDER BY b.updated_at DESC");
    console.log('  EXPLAIN 作者待办：' + planText(plan1));
    check('EXPLAIN 作者待办可执行', plan1.length > 0);
    check('作者待办执行计划使用索引', plan1.some((r) => !!r.key), planText(plan1));

    const [plan2] = await app.query("EXPLAIN SELECT er.result_id, run.run_id, run.param_text, run.hw_env, run.sw_env, cv.version_id AS code_version_id, dv.version_id AS data_version_id FROM experiment_result er JOIN experiment_run run ON run.run_id = er.run_id LEFT JOIN material_version cv ON cv.version_id = run.code_version_id LEFT JOIN material_version dv ON dv.version_id = run.data_version_id WHERE er.result_version_id = 7");
    console.log('  EXPLAIN 结果反向追溯：' + planText(plan2));
    check('EXPLAIN 结果反向追溯可执行', plan2.length > 0);
    check('结果反向追溯执行计划使用索引', plan2.some((r) => !!r.key), planText(plan2));
  } finally {
    await root.end();
    await app.end();
  }

  console.log('\nSQL 测试汇总：共 ' + (passed + failed) + ' 项，通过 ' + passed + ' 项，失败 ' + failed + ' 项。');
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exitCode = 1;
});
