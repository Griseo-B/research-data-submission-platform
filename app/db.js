'use strict';

const mysql = require('mysql2/promise');
const config = require('./config');

const pool = mysql.createPool(config.db);

async function setActor(conn, accountId) {
  await conn.query('SET @srhd_actor_account_id = ?', [accountId ? Number(accountId) : null]);
}

async function withTransaction(accountId, work, options) {
  const conn = await pool.getConnection();
  try {
    // 需要读取其他事务刚提交的数据时，显式选择 READ COMMITTED；
    // SET TRANSACTION 必须在本事务开始之前执行，仅影响下一个事务。
    if (options && options.readCommitted) {
      await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    }
    await conn.beginTransaction();
    await setActor(conn, accountId);
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* ignore */ }
    throw err;
  } finally {
    try { await setActor(conn, null); } catch (_) { /* ignore */ }
    conn.release();
  }
}

async function withConnection(accountId, work) {
  const conn = await pool.getConnection();
  try {
    await setActor(conn, accountId);
    return await work(conn);
  } finally {
    try { await setActor(conn, null); } catch (_) { /* ignore */ }
    conn.release();
  }
}

async function end() {
  await pool.end();
}

module.exports = { pool, withTransaction, withConnection, setActor, end };
