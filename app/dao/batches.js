'use strict';

const db = require('../db');

function q(conn) { return conn || db.pool; }

const ACTIVE_STATUSES = ['DRAFT', 'PENDING_AUTHORS', 'AUTHORS_CONFIRMED', 'PENDING_REVIEW', 'IN_REVIEW'];

async function listBatchesByPaper(conn, paperId) {
  const [rows] = await q(conn).execute(
    `SELECT b.batch_id, b.paper_id, b.batch_no, b.initiator_person_id, b.status,
            b.opened_at, b.submitted_at, b.closed_at, b.close_reason, b.created_at, b.updated_at,
            ini.name AS initiator_name,
            COALESCE(v.author_total, 0) AS author_total,
            COALESCE(v.confirmed_total, 0) AS confirmed_total,
            COALESCE(v.objection_total, 0) AS objection_total,
            COALESCE(v.pending_total, 0) AS pending_total,
            s.submission_id, s.status AS submission_status, s.decision AS review_decision
       FROM submission_batch b
       JOIN person ini ON ini.person_id = b.initiator_person_id
       LEFT JOIN v_batch_confirmation_progress v ON v.batch_id = b.batch_id
       LEFT JOIN submission s ON s.batch_id = b.batch_id
      WHERE b.paper_id = ?
      ORDER BY b.batch_no DESC`, [paperId]
  );
  return rows;
}

async function getActiveBatch(conn, paperId, forUpdate) {
  const [rows] = await q(conn).execute(
    `SELECT * FROM submission_batch
      WHERE paper_id = ? AND status IN ('DRAFT','PENDING_AUTHORS','AUTHORS_CONFIRMED','PENDING_REVIEW','IN_REVIEW')
      ORDER BY batch_no DESC LIMIT 1${forUpdate ? ' FOR UPDATE' : ''}`, [paperId]
  );
  return rows[0] || null;
}

async function getBatchRow(conn, batchId) {
  const [rows] = await q(conn).execute('SELECT * FROM submission_batch WHERE batch_id = ?', [batchId]);
  return rows[0] || null;
}

async function lockBatch(conn, batchId) {
  const [rows] = await q(conn).execute('SELECT * FROM submission_batch WHERE batch_id = ? FOR UPDATE', [batchId]);
  return rows[0] || null;
}

async function getBatchWithPaper(conn, batchId) {
  const [rows] = await q(conn).execute(
    `SELECT b.*, p.institute_id, p.owner_person_id, p.title AS paper_title,
            p.public_level, i.name AS institute_name, o.name AS owner_name
       FROM submission_batch b
       JOIN paper p ON p.paper_id = b.paper_id
       JOIN institute i ON i.institute_id = p.institute_id
       JOIN person o ON o.person_id = p.owner_person_id
      WHERE b.batch_id = ?`, [batchId]
  );
  return rows[0] || null;
}

async function nextBatchNo(conn, paperId) {
  const [rows] = await q(conn).execute(
    'SELECT COALESCE(MAX(batch_no), 0) AS max_no FROM submission_batch WHERE paper_id = ?', [paperId]
  );
  return Number(rows[0].max_no) + 1;
}

async function insertBatch(conn, data) {
  const [result] = await q(conn).execute(
    `INSERT INTO submission_batch (paper_id, batch_no, initiator_person_id, status)
     VALUES (?, ?, ?, 'DRAFT')`, [data.paper_id, data.batch_no, data.initiator_person_id]
  );
  return result.insertId;
}

async function openBatch(conn, batchId) {
  const [result] = await q(conn).execute(
    "UPDATE submission_batch SET status = 'PENDING_AUTHORS', opened_at = NOW() WHERE batch_id = ? AND status = 'DRAFT'",
    [batchId]
  );
  return result.affectedRows;
}

async function insertSnapshot(conn, data) {
  await q(conn).execute(
    `INSERT INTO batch_paper_snapshot
       (batch_id, title, abstract, keywords, venue, doi, public_level, paper_version_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [data.batch_id, data.title, data.abstract, data.keywords, data.venue, data.doi,
      data.public_level, data.paper_version_id]
  );
}

async function getSnapshot(conn, batchId) {
  const [rows] = await q(conn).execute(
    `SELECT s.*, mv.file_name AS paper_version_file, mv.sha256 AS paper_version_sha256,
            mv.version_no AS paper_version_no
       FROM batch_paper_snapshot s
       LEFT JOIN material_version mv ON mv.version_id = s.paper_version_id
      WHERE s.batch_id = ?`, [batchId]
  );
  return rows[0] || null;
}

async function listBatchAuthors(conn, batchId) {
  const [rows] = await q(conn).execute(
    `SELECT ba.batch_id, ba.person_id, ba.author_order, ba.is_corresponding, ba.author_type, ba.affiliation,
            p.name, p.person_type, p.title, p.status AS person_status,
            ac.status AS confirmation_status, ac.last_action_at, ac.remark,
            ac.created_at AS confirmation_created_at
       FROM batch_author ba
       JOIN person p ON p.person_id = ba.person_id
       LEFT JOIN author_confirmation ac ON ac.batch_id = ba.batch_id AND ac.person_id = ba.person_id
      WHERE ba.batch_id = ?
      ORDER BY ba.author_order`, [batchId]
  );
  return rows;
}

async function getBatchAuthor(conn, batchId, personId) {
  const [rows] = await q(conn).execute(
    `SELECT ba.*, p.name FROM batch_author ba JOIN person p ON p.person_id = ba.person_id
      WHERE ba.batch_id = ? AND ba.person_id = ?`, [batchId, personId]
  );
  return rows[0] || null;
}

async function insertBatchAuthor(conn, data) {
  await q(conn).execute(
    `INSERT INTO batch_author (batch_id, person_id, author_order, is_corresponding, author_type, affiliation)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [data.batch_id, data.person_id, data.author_order, data.is_corresponding, data.author_type, data.affiliation]
  );
}

async function countAuthors(conn, batchId) {
  const [rows] = await q(conn).execute('SELECT COUNT(*) AS total FROM batch_author WHERE batch_id = ?', [batchId]);
  return Number(rows[0].total);
}

async function getConfirmation(conn, batchId, personId) {
  const [rows] = await q(conn).execute(
    'SELECT * FROM author_confirmation WHERE batch_id = ? AND person_id = ?', [batchId, personId]
  );
  return rows[0] || null;
}

async function countConfirmations(conn, batchId, status) {
  const [rows] = await q(conn).execute(
    'SELECT COUNT(*) AS total FROM author_confirmation WHERE batch_id = ? AND status = ?', [batchId, status]
  );
  return Number(rows[0].total);
}

async function insertConfirmation(conn, batchId, personId, status, remark) {
  await q(conn).execute(
    `INSERT INTO author_confirmation (batch_id, person_id, status, last_action_at, remark)
     VALUES (?, ?, ?, NOW(), ?)`, [batchId, personId, status, remark || null]
  );
}

async function updateConfirmation(conn, batchId, personId, status, remark) {
  await q(conn).execute(
    `UPDATE author_confirmation SET status = ?, last_action_at = NOW(), remark = ?
      WHERE batch_id = ? AND person_id = ?`, [status, remark || null, batchId, personId]
  );
}

async function listBatchMaterials(conn, batchId) {
  const [rows] = await q(conn).execute(
    `SELECT bm.batch_material_id, bm.batch_id, bm.material_id, bm.version_id, bm.material_type, bm.version_no,
            mv.file_name, mv.file_format, mv.file_size, mv.storage_key, mv.sha256,
            mv.uploaded_at, mv.access_level, mv.change_note,
            m.name AS material_name, m.description AS material_description, up.name AS uploader_name
       FROM batch_material bm
       JOIN material_version mv ON mv.version_id = bm.version_id
       JOIN material m ON m.material_id = bm.material_id
       JOIN person up ON up.person_id = mv.uploader_person_id
      WHERE bm.batch_id = ?
      ORDER BY bm.material_type, bm.version_no`, [batchId]
  );
  return rows;
}

async function insertBatchMaterial(conn, data) {
  await q(conn).execute(
    `INSERT INTO batch_material (batch_id, material_id, version_id, material_type, version_no)
     VALUES (?, ?, ?, ?, ?)`,
    [data.batch_id, data.material_id, data.version_id, data.material_type, data.version_no]
  );
}

async function listBatchExperiments(conn, batchId) {
  const [rows] = await q(conn).execute(
    `SELECT be.batch_experiment_id, be.batch_id, be.run_id, be.params_snapshot, be.hw_env_snapshot,
            be.sw_env_snapshot, r.experiment_id, r.code_version_id, r.data_version_id, r.log_version_id,
            r.param_text, r.hw_env, r.sw_env, r.started_at, r.ended_at, r.run_status,
            e.title AS experiment_title, e.purpose, e.plan, e.metrics, op.name AS operator_name
       FROM batch_experiment be
       JOIN experiment_run r ON r.run_id = be.run_id
       JOIN experiment e ON e.experiment_id = r.experiment_id
       JOIN person op ON op.person_id = r.operator_person_id
      WHERE be.batch_id = ?
      ORDER BY r.started_at, r.run_id`, [batchId]
  );
  return rows;
}

async function getBatchResults(conn, batchId) {
  const [rows] = await q(conn).execute(
    `SELECT er.result_id, er.run_id, er.result_version_id, er.metric_summary, er.figure_no,
            er.conclusion, mv.file_name, mv.version_no, mv.sha256, mv.access_level, m.name AS material_name
       FROM batch_experiment be
       JOIN experiment_result er ON er.run_id = be.run_id
       JOIN material_version mv ON mv.version_id = er.result_version_id
       JOIN material m ON m.material_id = mv.material_id
      WHERE be.batch_id = ?
      ORDER BY er.result_id`, [batchId]
  );
  return rows;
}

async function insertBatchExperiment(conn, data) {
  await q(conn).execute(
    `INSERT INTO batch_experiment (batch_id, run_id, params_snapshot, hw_env_snapshot, sw_env_snapshot)
     VALUES (?, ?, ?, ?, ?)`,
    [data.batch_id, data.run_id, data.params_snapshot, data.hw_env_snapshot, data.sw_env_snapshot]
  );
}

async function getSubmissionByBatch(conn, batchId, forUpdate) {
  const [rows] = await q(conn).execute(
    'SELECT * FROM submission WHERE batch_id = ?' + (forUpdate ? ' FOR UPDATE' : ''), [batchId]
  );
  return rows[0] || null;
}

async function getSubmissionById(conn, submissionId) {
  const [rows] = await q(conn).execute('SELECT * FROM submission WHERE submission_id = ?', [submissionId]);
  return rows[0] || null;
}

async function acceptSubmission(conn, submissionId, personId) {
  const [result] = await q(conn).execute(
    `UPDATE submission SET status = 'ACCEPTED', accepted_by_person_id = ?, accepted_at = NOW()
      WHERE submission_id = ? AND status = 'SUBMITTED'`, [personId, submissionId]
  );
  return result.affectedRows;
}

async function decideSubmission(conn, submissionId, data) {
  const [result] = await q(conn).execute(
    `UPDATE submission
        SET status = 'DECIDED', reviewer_person_id = ?, decision = ?, comment = ?, decided_at = NOW()
      WHERE submission_id = ? AND status = 'ACCEPTED'`,
    [data.reviewer_person_id, data.decision, data.comment || null, submissionId]
  );
  return result.affectedRows;
}

async function updateBatchStatus(conn, batchId, data) {
  const sets = ['status = ?'];
  const params = [data.status];
  if (data.submitted_at !== undefined) { sets.push('submitted_at = ?'); params.push(data.submitted_at); }
  if (data.closed_at !== undefined) { sets.push('closed_at = ?'); params.push(data.closed_at); }
  if (data.close_reason !== undefined) { sets.push('close_reason = ?'); params.push(data.close_reason); }
  params.push(batchId);
  const [result] = await q(conn).execute(
    'UPDATE submission_batch SET ' + sets.join(', ') + ' WHERE batch_id = ?', params
  );
  return result.affectedRows;
}

async function deleteDraftChildren(conn, batchId) {
  await q(conn).execute('DELETE FROM batch_experiment WHERE batch_id = ?', [batchId]);
  await q(conn).execute('DELETE FROM batch_material WHERE batch_id = ?', [batchId]);
  await q(conn).execute('DELETE FROM batch_paper_snapshot WHERE batch_id = ?', [batchId]);
  await q(conn).execute('DELETE FROM batch_author WHERE batch_id = ?', [batchId]);
}

async function deleteBatch(conn, batchId) {
  const [result] = await q(conn).execute('DELETE FROM submission_batch WHERE batch_id = ?', [batchId]);
  return result.affectedRows;
}

module.exports = {
  ACTIVE_STATUSES, listBatchesByPaper, getActiveBatch, getBatchRow, lockBatch, getBatchWithPaper,
  nextBatchNo, insertBatch, openBatch, insertSnapshot, getSnapshot, listBatchAuthors,
  getBatchAuthor, insertBatchAuthor, countAuthors, getConfirmation, countConfirmations,
  insertConfirmation, updateConfirmation, listBatchMaterials, insertBatchMaterial,
  listBatchExperiments, getBatchResults, insertBatchExperiment, getSubmissionByBatch,
  getSubmissionById, acceptSubmission, decideSubmission, updateBatchStatus,
  deleteDraftChildren, deleteBatch
};
