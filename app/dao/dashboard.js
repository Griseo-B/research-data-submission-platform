'use strict';

const db = require('../db');

function q(conn) { return conn || db.pool; }

async function listConfirmationTodos(conn, personId) {
  const [rows] = await q(conn).execute(
    `SELECT b.batch_id, b.batch_no, b.status, b.opened_at, p.paper_id, p.title AS paper_title,
            (SELECT COUNT(*) FROM batch_author ba2 WHERE ba2.batch_id = b.batch_id) AS author_total,
            (SELECT COUNT(*) FROM author_confirmation ac2 WHERE ac2.batch_id = b.batch_id AND ac2.status = 'CONFIRMED') AS confirmed_total,
            ac.status AS my_status
       FROM submission_batch b
       JOIN batch_author ba ON ba.batch_id = b.batch_id AND ba.person_id = ?
       JOIN paper p ON p.paper_id = b.paper_id
       LEFT JOIN author_confirmation ac ON ac.batch_id = b.batch_id AND ac.person_id = ?
      WHERE b.status = 'PENDING_AUTHORS'
        AND (ac.person_id IS NULL OR ac.status <> 'CONFIRMED')
      ORDER BY b.opened_at, b.batch_id`, [personId, personId]
  );
  return rows;
}

async function listSubmitTodos(conn, ownerPersonId, instituteId) {
  const [rows] = await q(conn).execute(
    `SELECT b.batch_id, b.batch_no, b.status, b.created_at, p.paper_id, p.title AS paper_title,
            (SELECT COUNT(*) FROM batch_author ba WHERE ba.batch_id = b.batch_id) AS author_total,
            (SELECT COUNT(*) FROM author_confirmation ac WHERE ac.batch_id = b.batch_id AND ac.status = 'CONFIRMED') AS confirmed_total
       FROM submission_batch b
       JOIN paper p ON p.paper_id = b.paper_id
      WHERE p.institute_id = ? AND p.owner_person_id = ? AND b.status = 'AUTHORS_CONFIRMED'
      ORDER BY b.batch_id`, [instituteId, ownerPersonId]
  );
  return rows;
}

async function listAdminReviewTodos(conn, instituteId) {
  const [rows] = await q(conn).execute(
    `SELECT b.batch_id, b.batch_no, b.status, b.submitted_at, p.paper_id, p.title AS paper_title,
            o.name AS owner_name, s.submission_id, s.status AS submission_status,
            (SELECT COUNT(*) FROM batch_author ba WHERE ba.batch_id = b.batch_id) AS author_total,
            (SELECT COUNT(*) FROM author_confirmation ac WHERE ac.batch_id = b.batch_id AND ac.status = 'CONFIRMED') AS confirmed_total
       FROM submission_batch b
       JOIN paper p ON p.paper_id = b.paper_id
       JOIN person o ON o.person_id = p.owner_person_id
       LEFT JOIN submission s ON s.batch_id = b.batch_id
      WHERE p.institute_id = ? AND b.status IN ('PENDING_REVIEW','IN_REVIEW')
      ORDER BY b.batch_id`, [instituteId]
  );
  return rows;
}

async function listPendingAccessTodos(conn, instituteId) {
  const [rows] = await q(conn).execute(
    `SELECT r.request_id, r.created_at, ap.name AS applicant_name, mv.version_no, mv.file_name,
            m.name AS material_name, m.material_type, m.paper_id, p.title AS paper_title, r.version_id
       FROM access_request r
       JOIN person ap ON ap.person_id = r.applicant_person_id
       JOIN material_version mv ON mv.version_id = r.version_id
       JOIN material m ON m.material_id = mv.material_id
       JOIN paper p ON p.paper_id = m.paper_id
      WHERE r.status = 'PENDING' AND p.institute_id = ?
      ORDER BY r.created_at, r.request_id`, [instituteId]
  );
  return rows;
}

async function listOverview(conn, instituteId) {
  const [rows] = await q(conn).execute(
    `SELECT ov.*, p.institute_id, p.owner_person_id, p.public_level
       FROM v_submission_overview ov
       JOIN paper p ON p.paper_id = ov.paper_id
      WHERE p.institute_id = ?
      ORDER BY ov.paper_id DESC`, [instituteId]
  );
  return rows;
}

async function listBatchReminders(conn, personId) {
  const [rows] = await q(conn).execute(
    `SELECT l.log_id, l.created_at, l.detail,
            b.batch_id, b.batch_no, b.paper_id, p.title AS paper_title,
            b.status AS batch_status, op.name AS operator_name,
            JSON_UNQUOTE(JSON_EXTRACT(l.detail, '$.kind')) AS reminder_kind,
            JSON_UNQUOTE(JSON_EXTRACT(l.detail, '$.message')) AS message
       FROM operation_log l
       JOIN submission_batch b ON b.batch_id = l.target_id
       JOIN paper p ON p.paper_id = b.paper_id
       JOIN batch_author ba ON ba.batch_id = b.batch_id AND ba.person_id = ?
       LEFT JOIN author_confirmation ac ON ac.batch_id = b.batch_id AND ac.person_id = ?
       LEFT JOIN person op ON op.person_id = l.operator_person_id
      WHERE l.target_type = 'SUBMISSION_BATCH'
        AND l.action = 'BATCH_REMIND'
        AND JSON_UNQUOTE(JSON_EXTRACT(l.detail, '$.kind')) = 'CONFIRM'
        AND b.status = 'PENDING_AUTHORS'
        AND (ac.person_id IS NULL OR ac.status <> 'CONFIRMED')
      UNION ALL
      SELECT l.log_id, l.created_at, l.detail,
             b.batch_id, b.batch_no, b.paper_id, p.title AS paper_title,
             b.status AS batch_status, op.name AS operator_name,
             JSON_UNQUOTE(JSON_EXTRACT(l.detail, '$.kind')) AS reminder_kind,
             JSON_UNQUOTE(JSON_EXTRACT(l.detail, '$.message')) AS message
        FROM operation_log l
        JOIN submission_batch b ON b.batch_id = l.target_id
        JOIN paper p ON p.paper_id = b.paper_id
        LEFT JOIN person op ON op.person_id = l.operator_person_id
       WHERE l.target_type = 'SUBMISSION_BATCH'
         AND l.action = 'BATCH_REMIND'
         AND JSON_UNQUOTE(JSON_EXTRACT(l.detail, '$.kind')) = 'SUBMIT'
         AND b.status = 'AUTHORS_CONFIRMED'
         AND p.owner_person_id = ?
      ORDER BY log_id DESC
      LIMIT 100`, [personId, personId, personId]
  );
  return rows;
}

module.exports = {
  listConfirmationTodos, listSubmitTodos, listAdminReviewTodos,
  listPendingAccessTodos, listOverview, listBatchReminders
};
