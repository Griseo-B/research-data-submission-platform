'use strict';

const db = require('../db');

function q(conn) { return conn || db.pool; }

async function listMaterials(conn, paperId) {
  const [rows] = await q(conn).execute(
    `SELECT m.material_id, m.paper_id, m.material_type, m.name, m.description,
            m.created_by_person_id, m.created_at, m.updated_at, cp.name AS created_by_name,
            mv.version_id, mv.version_no, mv.file_name, mv.file_format, mv.file_size,
            mv.storage_key, mv.sha256, mv.uploader_person_id, mv.uploaded_at,
            mv.change_note, mv.access_level, up.name AS uploader_name
       FROM material m
       JOIN person cp ON cp.person_id = m.created_by_person_id
       LEFT JOIN material_version mv ON mv.material_id = m.material_id
       LEFT JOIN person up ON up.person_id = mv.uploader_person_id
      WHERE m.paper_id = ?
      ORDER BY m.material_id, mv.version_no DESC`, [paperId]
  );
  return rows;
}

async function getMaterial(conn, materialId) {
  const [rows] = await q(conn).execute(
    `SELECT m.*, p.name AS created_by_name
       FROM material m JOIN person p ON p.person_id = m.created_by_person_id
      WHERE m.material_id = ?`, [materialId]
  );
  return rows[0] || null;
}

async function lockMaterial(conn, materialId) {
  const [rows] = await q(conn).execute('SELECT * FROM material WHERE material_id = ? FOR UPDATE', [materialId]);
  return rows[0] || null;
}

async function findMaterialByName(conn, paperId, name) {
  const [rows] = await q(conn).execute(
    'SELECT * FROM material WHERE paper_id = ? AND name = ? LIMIT 1', [paperId, name]
  );
  return rows[0] || null;
}

async function insertMaterial(conn, data) {
  const [result] = await q(conn).execute(
    `INSERT INTO material (paper_id, material_type, name, description, created_by_person_id)
     VALUES (?, ?, ?, ?, ?)`, [data.paper_id, data.material_type, data.name, data.description, data.created_by_person_id]
  );
  return result.insertId;
}

async function nextVersionNo(conn, materialId) {
  const [rows] = await q(conn).execute(
    'SELECT COALESCE(MAX(version_no), 0) AS max_no FROM material_version WHERE material_id = ?', [materialId]
  );
  return Number(rows[0].max_no) + 1;
}

async function insertVersion(conn, data) {
  const [result] = await q(conn).execute(
    `INSERT INTO material_version
       (material_id, version_no, file_name, file_format, file_size, storage_key, sha256,
        uploader_person_id, uploaded_at, change_note, access_level)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?)`,
    [data.material_id, data.version_no, data.file_name, data.file_format, data.file_size,
      data.storage_key, data.sha256, data.uploader_person_id, data.change_note, data.access_level]
  );
  return result.insertId;
}

async function getVersionFull(conn, versionId) {
  const [rows] = await q(conn).execute(
    `SELECT mv.*, m.paper_id, m.material_type, m.name AS material_name, m.description AS material_description,
            p.title AS paper_title, p.institute_id, p.owner_person_id, p.public_level,
            up.name AS uploader_name
       FROM material_version mv
       JOIN material m ON m.material_id = mv.material_id
       JOIN paper p ON p.paper_id = m.paper_id
       JOIN person up ON up.person_id = mv.uploader_person_id
      WHERE mv.version_id = ?`, [versionId]
  );
  return rows[0] || null;
}

async function getVersionMeta(conn, versionId) {
  const [rows] = await q(conn).execute(
    `SELECT mv.version_id, mv.material_id, mv.version_no, mv.file_name, mv.file_format, mv.file_size,
            mv.storage_key, mv.sha256, mv.access_level, mv.uploader_person_id, mv.uploaded_at,
            m.paper_id, m.material_type, m.name AS material_name, m.description AS material_description
       FROM material_version mv
       JOIN material m ON m.material_id = mv.material_id
      WHERE mv.version_id = ?`, [versionId]
  );
  return rows[0] || null;
}

async function lastVersionOfType(conn, paperId, types) {
  const placeholders = types.map(() => '?').join(',');
  const [rows] = await q(conn).execute(
    `SELECT mv.version_id, mv.version_no, mv.material_id, m.material_type
       FROM material_version mv
       JOIN material m ON m.material_id = mv.material_id
      WHERE m.paper_id = ? AND m.material_type IN (${placeholders})
      ORDER BY mv.uploaded_at DESC, mv.version_id DESC
      LIMIT 1`, [paperId, ...types]
  );
  return rows[0] || null;
}

async function latestVersionsForPaper(conn, paperId) {
  const [rows] = await q(conn).execute(
    `SELECT mv.*, m.material_type, m.name AS material_name
       FROM material_version mv
       JOIN material m ON m.material_id = mv.material_id
      WHERE m.paper_id = ?
        AND mv.version_no = (SELECT MAX(v2.version_no) FROM material_version v2 WHERE v2.material_id = mv.material_id)
      ORDER BY m.material_id, mv.version_no`, [paperId]
  );
  return rows;
}

async function getVersionsByIds(conn, ids) {
  if (!ids.length) return [];
  const placeholders = ids.map(() => '?').join(',');
  const [rows] = await q(conn).execute(
    `SELECT mv.*, m.paper_id, m.material_type, m.name AS material_name
       FROM material_version mv JOIN material m ON m.material_id = mv.material_id
      WHERE mv.version_id IN (${placeholders})`, ids
  );
  return rows;
}

async function getLatestVersionForType(conn, paperId, materialType) {
  const [rows] = await q(conn).execute(
    `SELECT mv.version_id, mv.material_id, mv.version_no, m.material_type
       FROM material_version mv JOIN material m ON m.material_id = mv.material_id
      WHERE m.paper_id = ? AND m.material_type = ?
      ORDER BY mv.version_no DESC LIMIT 1`, [paperId, materialType]
  );
  return rows[0] || null;
}

module.exports = {
  listMaterials, getMaterial, lockMaterial, findMaterialByName, insertMaterial,
  nextVersionNo, insertVersion, getVersionFull, getVersionMeta, lastVersionOfType,
  latestVersionsForPaper, getVersionsByIds, getLatestVersionForType
};
