'use strict';

const db = require('../db');

function q(conn) { return conn || db.pool; }

async function lockInstitute(conn, instituteId) {
  const [rows] = await q(conn).execute('SELECT institute_id FROM institute WHERE institute_id = ? FOR UPDATE', [instituteId]);
  return rows[0] || null;
}

async function getInstitute(conn, instituteId) {
  const [rows] = await q(conn).execute(
    `SELECT i.institute_id, i.code, i.name, i.intro, i.leader_person_id, i.status,
            i.created_at, i.updated_at, lp.name AS leader_name
       FROM institute i
       LEFT JOIN person lp ON lp.person_id = i.leader_person_id
      WHERE i.institute_id = ?`, [instituteId]
  );
  return rows[0] || null;
}

async function updateInstitute(conn, instituteId, fields) {
  await q(conn).execute(
    'UPDATE institute SET name = ?, intro = ?, leader_person_id = ? WHERE institute_id = ?',
    [fields.name, fields.intro, fields.leader_person_id, instituteId]
  );
}

async function listPersons(conn, instituteId) {
  const [persons] = await q(conn).execute(
    `SELECT person_id, institute_id, staff_no, name, person_type, title, email, phone,
            join_date, leave_date, status, created_at, updated_at
       FROM person WHERE institute_id = ? ORDER BY person_id`, [instituteId]
  );
  const [accounts] = await q(conn).execute(
    `SELECT a.account_id, a.person_id, a.login_name, a.status, a.last_login_at,
            a.created_at, a.updated_at
       FROM account a JOIN person p ON p.person_id = a.person_id
      WHERE p.institute_id = ? ORDER BY a.account_id`, [instituteId]
  );
  const [roles] = await q(conn).execute(
    `SELECT pr.person_role_id, pr.person_id, pr.role_code, pr.institute_id,
            pr.granted_by_person_id, pr.granted_at, pr.revoked_at, pr.revoke_reason,
            r.role_name, gp.name AS granted_by_name
       FROM person_role pr
       JOIN person p ON p.person_id = pr.person_id
       JOIN role r ON r.role_code = pr.role_code
       LEFT JOIN person gp ON gp.person_id = pr.granted_by_person_id
      WHERE p.institute_id = ?
      ORDER BY pr.person_id, (pr.revoked_at IS NULL) DESC, pr.person_role_id DESC`, [instituteId]
  );
  return { persons, accounts, roles };
}

async function getPerson(conn, personId) {
  const [rows] = await q(conn).execute(
    `SELECT person_id, institute_id, staff_no, name, person_type, title, email, phone,
            join_date, leave_date, status, created_at, updated_at
       FROM person WHERE person_id = ?`, [personId]
  );
  return rows[0] || null;
}

async function insertPerson(conn, fields) {
  const [result] = await q(conn).execute(
    `INSERT INTO person
       (institute_id, staff_no, name, person_type, title, email, phone, join_date, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`,
    [fields.institute_id, fields.staff_no, fields.name, fields.person_type, fields.title,
      fields.email, fields.phone, fields.join_date]
  );
  return result.insertId;
}

async function updatePerson(conn, personId, fields) {
  const map = {
    staff_no: 'staff_no', name: 'name', person_type: 'person_type', title: 'title',
    email: 'email', phone: 'phone', join_date: 'join_date', leave_date: 'leave_date',
    status: 'status'
  };
  const sets = [];
  const params = [];
  for (const [key, column] of Object.entries(map)) {
    if (Object.prototype.hasOwnProperty.call(fields, key)) {
      sets.push(column + ' = ?');
      params.push(fields[key]);
    }
  }
  if (!sets.length) return;
  params.push(personId);
  await q(conn).execute('UPDATE person SET ' + sets.join(', ') + ' WHERE person_id = ?', params);
}

async function listRoleDefinitions(conn) {
  const [rows] = await q(conn).execute('SELECT role_code, role_name, description FROM role ORDER BY role_code');
  return rows;
}

async function getRoleDefinition(conn, roleCode) {
  const [rows] = await q(conn).execute('SELECT role_code, role_name, description FROM role WHERE role_code = ?', [roleCode]);
  return rows[0] || null;
}

async function findAccountByLoginName(conn, loginName) {
  const [rows] = await q(conn).execute('SELECT account_id, login_name FROM account WHERE login_name = ?', [loginName]);
  return rows[0] || null;
}

async function getAccount(conn, accountId) {
  const [rows] = await q(conn).execute(
    `SELECT a.account_id, a.person_id, a.login_name, a.status, a.last_login_at,
            a.created_at, a.updated_at,
            p.name, p.institute_id, p.status AS person_status, p.person_type
       FROM account a JOIN person p ON p.person_id = a.person_id
      WHERE a.account_id = ?`, [accountId]
  );
  return rows[0] || null;
}

async function getAccountByPerson(conn, personId) {
  const [rows] = await q(conn).execute(
    `SELECT account_id, person_id, login_name, status, last_login_at, created_at, updated_at
       FROM account WHERE person_id = ?`, [personId]
  );
  return rows[0] || null;
}

async function insertAccount(conn, fields) {
  const [result] = await q(conn).execute(
    'INSERT INTO account (person_id, login_name, password_hash, status) VALUES (?, ?, ?, ?)',
    [fields.person_id, fields.login_name, fields.password_hash, fields.status || 'ENABLED']
  );
  return result.insertId;
}

async function updateAccountStatus(conn, accountId, status) {
  await q(conn).execute('UPDATE account SET status = ? WHERE account_id = ?', [status, accountId]);
}

async function updatePassword(conn, accountId, passwordHash) {
  await q(conn).execute('UPDATE account SET password_hash = ? WHERE account_id = ?', [passwordHash, accountId]);
}

async function getPersonRole(conn, personRoleId) {
  const [rows] = await q(conn).execute(
    `SELECT pr.person_role_id, pr.person_id, pr.role_code, pr.institute_id,
            pr.granted_by_person_id, pr.granted_at, pr.revoked_at, pr.revoke_reason,
            r.role_name, p.name AS person_name, p.institute_id AS person_institute_id,
            p.status AS person_status
       FROM person_role pr
       JOIN role r ON r.role_code = pr.role_code
       JOIN person p ON p.person_id = pr.person_id
      WHERE pr.person_role_id = ?`, [personRoleId]
  );
  return rows[0] || null;
}

async function findActiveRole(conn, personId, roleCode) {
  const [rows] = await q(conn).execute(
    'SELECT person_role_id, role_code, institute_id, granted_at FROM person_role WHERE person_id = ? AND role_code = ? AND revoked_at IS NULL LIMIT 1',
    [personId, roleCode]
  );
  return rows[0] || null;
}

async function insertPersonRole(conn, fields) {
  const [result] = await q(conn).execute(
    `INSERT INTO person_role (person_id, role_code, institute_id, granted_by_person_id, granted_at)
     VALUES (?, ?, ?, ?, NOW())`,
    [fields.person_id, fields.role_code, fields.institute_id, fields.granted_by_person_id]
  );
  return result.insertId;
}

async function revokePersonRole(conn, personRoleId, reason) {
  await q(conn).execute(
    'UPDATE person_role SET revoked_at = NOW(), revoke_reason = ? WHERE person_role_id = ? AND revoked_at IS NULL',
    [reason, personRoleId]
  );
}

async function revokeAllActiveRoles(conn, personId, reason) {
  const [result] = await q(conn).execute(
    'UPDATE person_role SET revoked_at = NOW(), revoke_reason = ? WHERE person_id = ? AND revoked_at IS NULL',
    [reason, personId]
  );
  return result.affectedRows;
}

async function countUsableAdmins(conn, instituteId, excludePersonId) {
  const [rows] = await q(conn).execute(
    `SELECT COUNT(DISTINCT pr.person_id) AS cnt
       FROM person_role pr
       JOIN person p ON p.person_id = pr.person_id AND p.status = 'ACTIVE'
       JOIN account a ON a.person_id = pr.person_id AND a.status = 'ENABLED'
      WHERE pr.role_code = 'INSTITUTE_ADMIN' AND pr.revoked_at IS NULL
        AND (pr.institute_id IS NULL OR pr.institute_id = ?)
        AND pr.person_id <> ?`,
    [instituteId, excludePersonId || 0]
  );
  return Number(rows[0].cnt);
}

module.exports = {
  lockInstitute, getInstitute, updateInstitute, listPersons, getPerson, insertPerson,
  updatePerson, listRoleDefinitions, getRoleDefinition, findAccountByLoginName,
  getAccount, getAccountByPerson, insertAccount, updateAccountStatus, updatePassword,
  getPersonRole, findActiveRole, insertPersonRole, revokePersonRole, revokeAllActiveRoles,
  countUsableAdmins
};
