'use strict';

const db = require('../db');

function q(conn) { return conn || db.pool; }

async function listExperiments(conn, paperId) {
  const [rows] = await q(conn).execute(
    `SELECT e.*, p.name AS created_by_name
       FROM experiment e JOIN person p ON p.person_id = e.created_by_person_id
      WHERE e.paper_id = ? ORDER BY e.experiment_id DESC`, [paperId]
  );
  return rows;
}

async function listRunsForPaper(conn, paperId) {
  const [rows] = await q(conn).execute(
    `SELECT r.run_id, r.experiment_id, r.code_version_id, r.data_version_id, r.log_version_id,
            r.param_text, r.hw_env, r.sw_env, r.started_at, r.ended_at, r.run_status,
            r.operator_person_id, e.paper_id, e.title AS experiment_title, e.purpose, e.plan, e.metrics,
            op.name AS operator_name,
            cv.file_name AS code_file_name, cv.version_no AS code_version_no,
            dv.file_name AS data_file_name, dv.version_no AS data_version_no,
            lv.file_name AS log_file_name, lv.version_no AS log_version_no
       FROM experiment_run r
       JOIN experiment e ON e.experiment_id = r.experiment_id
       JOIN person op ON op.person_id = r.operator_person_id
       LEFT JOIN material_version cv ON cv.version_id = r.code_version_id
       LEFT JOIN material_version dv ON dv.version_id = r.data_version_id
       LEFT JOIN material_version lv ON lv.version_id = r.log_version_id
      WHERE e.paper_id = ? ORDER BY r.started_at DESC, r.run_id DESC`, [paperId]
  );
  return rows;
}

async function listResultsForPaper(conn, paperId) {
  const [rows] = await q(conn).execute(
    `SELECT er.result_id, er.run_id, er.result_version_id, er.metric_summary, er.figure_no,
            er.conclusion, mv.file_name, mv.version_no, mv.sha256, mv.storage_key,
            mv.access_level, mv.uploaded_at, m.name AS material_name
       FROM experiment_result er
       JOIN experiment_run r ON r.run_id = er.run_id
       JOIN experiment e ON e.experiment_id = r.experiment_id
       JOIN material_version mv ON mv.version_id = er.result_version_id
       JOIN material m ON m.material_id = mv.material_id
      WHERE e.paper_id = ? ORDER BY er.result_id DESC`, [paperId]
  );
  return rows;
}

async function listResultsByRun(conn, runId) {
  const [rows] = await q(conn).execute(
    `SELECT er.result_id, er.run_id, er.result_version_id, er.metric_summary, er.figure_no,
            er.conclusion, mv.file_name, mv.version_no, mv.sha256, mv.access_level,
            m.name AS material_name, m.material_type, m.paper_id
       FROM experiment_result er
       JOIN material_version mv ON mv.version_id = er.result_version_id
       JOIN material m ON m.material_id = mv.material_id
      WHERE er.run_id = ?
      ORDER BY er.result_id`, [runId]
  );
  return rows;
}

async function getExperiment(conn, experimentId) {
  const [rows] = await q(conn).execute('SELECT * FROM experiment WHERE experiment_id = ?', [experimentId]);
  return rows[0] || null;
}

async function insertExperiment(conn, data) {
  const [result] = await q(conn).execute(
    `INSERT INTO experiment (paper_id, title, purpose, plan, metrics, created_by_person_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [data.paper_id, data.title, data.purpose, data.plan, data.metrics, data.created_by_person_id]
  );
  return result.insertId;
}

async function getRun(conn, runId) {
  const [rows] = await q(conn).execute(
    `SELECT r.*, e.paper_id, e.title AS experiment_title
       FROM experiment_run r JOIN experiment e ON e.experiment_id = r.experiment_id
      WHERE r.run_id = ?`, [runId]
  );
  return rows[0] || null;
}

async function getRunForUpdate(conn, runId) {
  const [rows] = await q(conn).execute(
    `SELECT r.*, e.paper_id FROM experiment_run r JOIN experiment e ON e.experiment_id = r.experiment_id
      WHERE r.run_id = ? FOR UPDATE`, [runId]
  );
  return rows[0] || null;
}

async function insertRun(conn, data) {
  const [result] = await q(conn).execute(
    `INSERT INTO experiment_run
       (experiment_id, code_version_id, data_version_id, log_version_id, param_text, hw_env, sw_env,
        started_at, ended_at, run_status, operator_person_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [data.experiment_id, data.code_version_id, data.data_version_id, data.log_version_id,
      data.param_text, data.hw_env, data.sw_env, data.started_at, data.ended_at,
      data.run_status, data.operator_person_id]
  );
  return result.insertId;
}

async function getResultByRunAndVersion(conn, runId, versionId) {
  const [rows] = await q(conn).execute(
    'SELECT * FROM experiment_result WHERE run_id = ? AND result_version_id = ?', [runId, versionId]
  );
  return rows[0] || null;
}

async function insertResult(conn, data) {
  const [result] = await q(conn).execute(
    `INSERT INTO experiment_result (run_id, result_version_id, metric_summary, figure_no, conclusion)
     VALUES (?, ?, ?, ?, ?)`,
    [data.run_id, data.result_version_id, data.metric_summary, data.figure_no, data.conclusion]
  );
  return result.insertId;
}

module.exports = {
  listExperiments, listRunsForPaper, listResultsForPaper, listResultsByRun, getExperiment, insertExperiment,
  getRun, getRunForUpdate, insertRun, getResultByRunAndVersion, insertResult
};
