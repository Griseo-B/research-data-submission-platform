'use strict';

const db = require('../db');

function q(conn) { return conn || db.pool; }

async function findAccountByLogin(conn, loginName) {
  const [rows] = await q(conn).execute(
    `SELECT a.account_id, a.person_id, a.login_name, a.password_hash,
            a.status AS account_status,
            p.name, p.person_type, p.title, p.email, p.institute_id,
            p.status AS person_status,
            i.name AS institute_name, i.code AS institute_code
       FROM account a
       JOIN person p ON p.person_id = a.person_id
       JOIN institute i ON i.institute_id = p.institute_id
      WHERE a.login_name = ?
      LIMIT 1`, [loginName]
  );
  return rows[0] || null;
}

async function findActorById(conn, accountId) {
  const [rows] = await q(conn).execute(
    `SELECT a.account_id, a.person_id, a.login_name,
            a.status AS account_status,
            p.name, p.person_type, p.title, p.email, p.institute_id,
            p.status AS person_status,
            i.name AS institute_name, i.code AS institute_code
       FROM account a
       JOIN person p ON p.person_id = a.person_id
       JOIN institute i ON i.institute_id = p.institute_id
      WHERE a.account_id = ?
      LIMIT 1`, [accountId]
  );
  return rows[0] || null;
}

async function findRolesByPerson(conn, personId) {
  const [rows] = await q(conn).execute(
    `SELECT pr.person_role_id, pr.role_code, r.role_name, pr.institute_id,
            pr.granted_at
       FROM person_role pr
       JOIN role r ON r.role_code = pr.role_code
      WHERE pr.person_id = ? AND pr.revoked_at IS NULL
      ORDER BY pr.role_code`, [personId]
  );
  return rows;
}

async function touchLogin(conn, accountId) {
  await q(conn).execute('UPDATE account SET last_login_at = NOW() WHERE account_id = ?', [accountId]);
}

module.exports = { findAccountByLogin, findActorById, findRolesByPerson, touchLogin };
