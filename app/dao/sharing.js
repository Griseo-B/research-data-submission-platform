'use strict';

const db = require('../db');

function q(conn) { return conn || db.pool; }

async function listRequests(conn, filters, instituteId) {
  const where = [];
  const params = [];
  if (instituteId !== null && instituteId !== undefined) {
    where.push('p.institute_id = ?');
    params.push(instituteId);
  }
  if (filters.status) { where.push('r.status = ?'); params.push(filters.status); }
  if (filters.applicantPersonId) { where.push('r.applicant_person_id = ?'); params.push(filters.applicantPersonId); }
  if (filters.paperId) { where.push('m.paper_id = ?'); params.push(filters.paperId); }
  const sql = `SELECT r.request_id, r.applicant_person_id, r.version_id, r.reason, r.status,
                      r.created_at, r.decided_by_person_id, r.decided_at, r.decision_note,
                      ap.name AS applicant_name, dp.name AS decided_by_name,
                      mv.version_no, mv.file_name, mv.access_level,
                      m.material_id, m.name AS material_name, m.material_type, m.paper_id,
                      p.title AS paper_title, p.institute_id, p.owner_person_id,
                      g.grant_id, g.valid_from, g.valid_to, g.revoked_at, g.download_count
                 FROM access_request r
                 JOIN person ap ON ap.person_id = r.applicant_person_id
                 LEFT JOIN person dp ON dp.person_id = r.decided_by_person_id
                 JOIN material_version mv ON mv.version_id = r.version_id
                 JOIN material m ON m.material_id = mv.material_id
                 JOIN paper p ON p.paper_id = m.paper_id
                 LEFT JOIN access_grant g ON g.request_id = r.request_id
                ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
                ORDER BY r.created_at DESC, r.request_id DESC`;
  const [rows] = await q(conn).query(sql, params);
  return rows;
}

async function getRequest(conn, requestId) {
  const [rows] = await q(conn).execute(
    `SELECT r.*, ap.name AS applicant_name, mv.version_no, mv.file_name, mv.access_level,
            m.material_id, m.name AS material_name, m.paper_id, p.title AS paper_title,
            p.institute_id, p.owner_person_id, p.public_level
       FROM access_request r
       JOIN person ap ON ap.person_id = r.applicant_person_id
       JOIN material_version mv ON mv.version_id = r.version_id
       JOIN material m ON m.material_id = mv.material_id
       JOIN paper p ON p.paper_id = m.paper_id
      WHERE r.request_id = ?`, [requestId]
  );
  return rows[0] || null;
}

async function lockRequest(conn, requestId) {
  const [rows] = await q(conn).execute('SELECT * FROM access_request WHERE request_id = ? FOR UPDATE', [requestId]);
  return rows[0] || null;
}

async function findPendingRequest(conn, applicantPersonId, versionId) {
  const [rows] = await q(conn).execute(
    "SELECT * FROM access_request WHERE applicant_person_id = ? AND version_id = ? AND status = 'PENDING' LIMIT 1",
    [applicantPersonId, versionId]
  );
  return rows[0] || null;
}

async function findActiveGrant(conn, applicantPersonId, versionId) {
  const [rows] = await q(conn).execute(
    `SELECT * FROM access_grant
      WHERE granted_person_id = ? AND version_id = ? AND revoked_at IS NULL
        AND valid_from <= NOW() AND (valid_to IS NULL OR valid_to > NOW())
      ORDER BY grant_id DESC LIMIT 1`, [applicantPersonId, versionId]
  );
  return rows[0] || null;
}

async function insertRequest(conn, data) {
  const [result] = await q(conn).execute(
    `INSERT INTO access_request (applicant_person_id, version_id, reason, status)
     VALUES (?, ?, ?, 'PENDING')`, [data.applicant_person_id, data.version_id, data.reason]
  );
  return result.insertId;
}

async function updateRequestDecision(conn, requestId, data) {
  const [result] = await q(conn).execute(
    `UPDATE access_request
        SET status = ?, decided_by_person_id = ?, decided_at = NOW(), decision_note = ?
      WHERE request_id = ? AND status = 'PENDING'`,
    [data.status, data.decided_by_person_id, data.decision_note || null, requestId]
  );
  return result.affectedRows;
}

async function insertGrant(conn, data) {
  const [result] = await q(conn).execute(
    `INSERT INTO access_grant
       (request_id, version_id, granted_person_id, approved_by_person_id, approved_at, valid_from, valid_to)
     VALUES (?, ?, ?, ?, NOW(), NOW(), ?)`,
    [data.request_id, data.version_id, data.granted_person_id, data.approved_by_person_id, data.valid_to || null]
  );
  return result.insertId;
}

async function getGrant(conn, grantId) {
  const [rows] = await q(conn).execute(
    `SELECT g.*, r.applicant_person_id, ap.name AS granted_person_name, bp.name AS approved_by_name,
            mv.version_no, mv.file_name, mv.access_level, m.paper_id, m.material_id,
            m.name AS material_name, m.material_type, p.title AS paper_title,
            p.institute_id, p.owner_person_id
       FROM access_grant g
       JOIN access_request r ON r.request_id = g.request_id
       JOIN person ap ON ap.person_id = g.granted_person_id
       JOIN person bp ON bp.person_id = g.approved_by_person_id
       JOIN material_version mv ON mv.version_id = g.version_id
       JOIN material m ON m.material_id = mv.material_id
       JOIN paper p ON p.paper_id = m.paper_id
      WHERE g.grant_id = ?`, [grantId]
  );
  return rows[0] || null;
}

async function lockGrant(conn, grantId) {
  const [rows] = await q(conn).execute('SELECT * FROM access_grant WHERE grant_id = ? FOR UPDATE', [grantId]);
  return rows[0] || null;
}

async function revokeGrant(conn, grantId) {
  const [result] = await q(conn).execute(
    'UPDATE access_grant SET revoked_at = NOW() WHERE grant_id = ? AND revoked_at IS NULL', [grantId]
  );
  return result.affectedRows;
}

async function incrementDownload(conn, grantId) {
  await q(conn).execute('UPDATE access_grant SET download_count = download_count + 1 WHERE grant_id = ?', [grantId]);
}

async function listMyGrants(conn, personId, paperId) {
  const where = ["g.granted_person_id = ?", 'g.revoked_at IS NULL', 'g.valid_from <= NOW()',
    '(g.valid_to IS NULL OR g.valid_to > NOW())'];
  const params = [personId];
  if (paperId) { where.push('m.paper_id = ?'); params.push(paperId); }
  const [rows] = await q(conn).execute(
    `SELECT g.grant_id, g.request_id, g.version_id, g.approved_at, g.valid_from, g.valid_to,
            g.revoked_at, g.download_count, mv.version_no, mv.file_name, mv.access_level,
            m.paper_id, m.material_id, m.name AS material_name, m.material_type, p.title AS paper_title
       FROM access_grant g
       JOIN material_version mv ON mv.version_id = g.version_id
       JOIN material m ON m.material_id = mv.material_id
       JOIN paper p ON p.paper_id = m.paper_id
      WHERE ${where.join(' AND ')}
      ORDER BY g.grant_id DESC`, params
  );
  return rows;
}

async function findDownloadGrant(conn, personId, versionId) {
  const [rows] = await q(conn).execute(
    `SELECT * FROM access_grant
      WHERE granted_person_id = ? AND version_id = ? AND revoked_at IS NULL
        AND valid_from <= NOW() AND (valid_to IS NULL OR valid_to > NOW())
      ORDER BY grant_id DESC LIMIT 1`, [personId, versionId]
  );
  return rows[0] || null;
}

module.exports = {
  listRequests, getRequest, lockRequest, findPendingRequest, findActiveGrant, insertRequest,
  updateRequestDecision, insertGrant, getGrant, lockGrant, revokeGrant, incrementDownload,
  listMyGrants, findDownloadGrant
};
