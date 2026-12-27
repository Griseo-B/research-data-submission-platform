'use strict';

const bcrypt = require('bcryptjs');
const db = require('../db');
const daoAuth = require('../dao/auth');
const audit = require('../dao/audit');
const { AppError, fromDbError } = require('../errors');
const { loadActor } = require('../auth');

async function login(body) {
  const loginName = String(body && body.login_name || '').trim();
  const password = String(body && body.password || '');
  if (!loginName || !password) {
    throw new AppError('E4000', '请输入登录名和口令。', 400);
  }

  const account = await daoAuth.findAccountByLogin(null, loginName);
  if (!account) throw new AppError('E4011', '账号或口令错误。', 401);
  const ok = await bcrypt.compare(password, account.password_hash);
  if (!ok) throw new AppError('E4011', '账号或口令错误。', 401);
  if (account.account_status !== 'ENABLED') {
    throw new AppError('E4003', '账号已停用，请联系研究所管理员。', 403);
  }
  if (account.person_status !== 'ACTIVE') {
    throw new AppError('E4003', '人员已离所，账号不可登录。', 403);
  }

  try {
    await db.withTransaction(account.account_id, async (conn) => {
      await daoAuth.touchLogin(conn, account.account_id);
      await audit.insertOperationLog(conn, {
        actorAccountId: account.account_id,
        actorPersonId: account.person_id,
        targetType: 'ACCOUNT',
        targetId: account.account_id,
        action: 'LOGIN',
        detail: { login_name: account.login_name }
      });
    });
  } catch (err) {
    throw fromDbError(err);
  }

  const actor = await loadActor(account.account_id);
  if (!actor) throw new AppError('E4003', '账号或人员不可用。', 403);
  return actor;
}

async function logout(actor) {
  if (!actor) return;
  try {
    await db.withTransaction(actor.account_id, async (conn) => {
      await audit.insertOperationLog(conn, {
        actorAccountId: actor.account_id,
        actorPersonId: actor.person_id,
        targetType: 'ACCOUNT',
        targetId: actor.account_id,
        action: 'LOGOUT',
        detail: { login_name: actor.login_name }
      });
    });
  } catch (_) {
    // 退出登录不应因审计写失败而阻塞
  }
}

module.exports = { login, logout };
