'use strict';

const db = require('../db');

function q(conn) { return conn || db.pool; }

async function insertOperationLog(conn, entry) {
  const detail = entry.detail === undefined || entry.detail === null
    ? null
    : JSON.stringify(entry.detail);
  await q(conn).execute(
    `INSERT INTO operation_log
       (operator_account_id, operator_person_id, target_type, target_id, action, detail)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      entry.actorAccountId || null,
      entry.actorPersonId || null,
      entry.targetType,
      entry.targetId === undefined ? null : entry.targetId,
      entry.action,
      detail
    ]
  );
}

async function listOperationLogs(conn, filters, instituteId) {
  const where = [];
  const params = [];
  if (instituteId !== null && instituteId !== undefined) {
    where.push('(op.institute_id = ? OR l.operator_person_id IS NULL)');
    params.push(instituteId);
  }
  if (filters.targetType) { where.push('l.target_type = ?'); params.push(filters.targetType); }
  if (filters.targetId) { where.push('l.target_id = ?'); params.push(filters.targetId); }
  if (filters.action) { where.push('l.action = ?'); params.push(filters.action); }
  if (filters.operatorPersonId) { where.push('l.operator_person_id = ?'); params.push(filters.operatorPersonId); }
  if (filters.from) { where.push('l.created_at >= ?'); params.push(filters.from); }
  if (filters.to) { where.push('l.created_at <= ?'); params.push(filters.to); }
  const limit = Math.max(1, Math.min(Number(filters.limit) || 100, 500));
  const offset = Math.max(0, Number(filters.offset) || 0);
  const sql = `SELECT l.log_id, l.operator_account_id, l.operator_person_id,
                       l.target_type, l.target_id, l.action, l.detail, l.created_at,
                       op.name AS operator_name, op.institute_id AS operator_institute_id,
                       ac.login_name AS operator_login_name
                  FROM operation_log l
                  LEFT JOIN person op ON op.person_id = l.operator_person_id
                  LEFT JOIN account ac ON ac.account_id = l.operator_account_id
                 ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
                 ORDER BY l.log_id DESC
                 LIMIT ? OFFSET ?`;
  const [rows] = await q(conn).query(sql, [...params, limit, offset]);
  return rows;
}

async function listBatchLogs(conn, batchId, submissionId) {
  const [rows] = await q(conn).execute(
    `SELECT l.log_id, l.operator_account_id, l.operator_person_id,
            l.target_type, l.target_id, l.action, l.detail, l.created_at,
            op.name AS operator_name, ac.login_name AS operator_login_name
       FROM operation_log l
       LEFT JOIN person op ON op.person_id = l.operator_person_id
       LEFT JOIN account ac ON ac.account_id = l.operator_account_id
      WHERE (l.target_type IN ('SUBMISSION_BATCH', 'BATCH_AUTHOR') AND l.target_id = ?)
         OR (l.target_type = 'SUBMISSION' AND l.target_id = ?)
      ORDER BY l.log_id ASC`,
    [batchId, submissionId || -1]
  );
  return rows;
}

async function listConfirmationHistory(conn, batchId) {
  const [rows] = await q(conn).execute(
    `SELECT ch.history_id, ch.batch_id, ch.person_id, p.name AS person_name,
            ch.action, ch.action_at, ch.remark
       FROM confirmation_history ch
       JOIN person p ON p.person_id = ch.person_id
      WHERE ch.batch_id = ?
      ORDER BY ch.history_id ASC`, [batchId]
  );
  return rows;
}

module.exports = {
  insertOperationLog, listOperationLogs, listBatchLogs, listConfirmationHistory
};
