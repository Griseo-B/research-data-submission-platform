'use strict';

const db = require('../db');

function q(conn) { return conn || db.pool; }

async function listPaperRows(conn, filters = {}) {
  const where = [];
  const params = [];
  if (filters.q) {
    where.push('(p.title LIKE ? OR p.keywords LIKE ? OR p.doi LIKE ?)');
    const like = '%' + filters.q + '%';
    params.push(like, like, like);
  }
  if (filters.ownerPersonId) { where.push('p.owner_person_id = ?'); params.push(filters.ownerPersonId); }
  if (filters.authorPersonId) {
    where.push('EXISTS (SELECT 1 FROM paper_author pa WHERE pa.paper_id = p.paper_id AND pa.person_id = ?)');
    params.push(filters.authorPersonId);
  }
  if (filters.batchStatus) {
    where.push("EXISTS (SELECT 1 FROM submission_batch b WHERE b.paper_id = p.paper_id AND b.status = ?)");
    params.push(filters.batchStatus);
  }
  const sql = `SELECT p.*, i.name AS institute_name, i.code AS institute_code,
                      op.name AS owner_name, op.status AS owner_status
                 FROM paper p
                 JOIN institute i ON i.institute_id = p.institute_id
                 JOIN person op ON op.person_id = p.owner_person_id
                ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
                ORDER BY p.updated_at DESC, p.paper_id DESC`;
  const [rows] = await q(conn).query(sql, params);
  return rows;
}

async function getPaper(conn, paperId) {
  const [rows] = await q(conn).execute(
    `SELECT p.*, i.name AS institute_name, i.code AS institute_code,
            op.name AS owner_name, op.status AS owner_status
       FROM paper p
       JOIN institute i ON i.institute_id = p.institute_id
       JOIN person op ON op.person_id = p.owner_person_id
      WHERE p.paper_id = ?`, [paperId]
  );
  return rows[0] || null;
}

async function lockPaper(conn, paperId) {
  const [rows] = await q(conn).execute('SELECT * FROM paper WHERE paper_id = ? FOR UPDATE', [paperId]);
  return rows[0] || null;
}

async function getPaperContext(conn, paperId, personId) {
  const [authorRows] = await q(conn).execute(
    'SELECT author_order, is_corresponding, author_type, affiliation FROM paper_author WHERE paper_id = ? AND person_id = ?',
    [paperId, personId]
  );
  const [maintRows] = await q(conn).execute(
    'SELECT paper_maintainer_id, scope, granted_at FROM paper_maintainer WHERE paper_id = ? AND person_id = ? AND revoked_at IS NULL LIMIT 1',
    [paperId, personId]
  );
  const [grantRows] = await q(conn).execute(
    `SELECT DISTINCT g.version_id
       FROM access_grant g
       JOIN material_version mv ON mv.version_id = g.version_id
       JOIN material m ON m.material_id = mv.material_id
      WHERE m.paper_id = ? AND g.granted_person_id = ?
        AND g.revoked_at IS NULL AND g.valid_from <= NOW()
        AND (g.valid_to IS NULL OR g.valid_to > NOW())`, [paperId, personId]
  );
  const grantVersionIds = new Set(grantRows.map((r) => Number(r.version_id)));
  return {
    isAuthor: authorRows.length > 0,
    authorRecord: authorRows[0] || null,
    isMaintainer: maintRows.length > 0,
    maintainerScope: maintRows.length ? maintRows[0].scope : null,
    grantVersionIds,
    hasActiveGrant: grantVersionIds.size > 0
  };
}

async function activeGrantVersionIds(conn, paperId, personId) {
  const [rows] = await q(conn).execute(
    `SELECT DISTINCT g.version_id
       FROM access_grant g
       JOIN material_version mv ON mv.version_id = g.version_id
       JOIN material m ON m.material_id = mv.material_id
      WHERE m.paper_id = ? AND g.granted_person_id = ?
        AND g.revoked_at IS NULL AND g.valid_from <= NOW()
        AND (g.valid_to IS NULL OR g.valid_to > NOW())`, [paperId, personId]
  );
  return new Set(rows.map((r) => Number(r.version_id)));
}

async function insertPaper(conn, data) {
  const [result] = await q(conn).execute(
    `INSERT INTO paper
       (institute_id, owner_person_id, title, abstract, keywords, research_field, venue,
        submission_status, doi, public_level)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [data.institute_id, data.owner_person_id, data.title, data.abstract, data.keywords,
      data.research_field, data.venue, data.submission_status, data.doi, data.public_level]
  );
  return result.insertId;
}

async function updatePaper(conn, paperId, data) {
  const sets = [];
  const params = [];
  for (const [key, value] of Object.entries(data)) {
    sets.push(key + ' = ?');
    params.push(value);
  }
  if (!sets.length) return;
  params.push(paperId);
  await q(conn).execute('UPDATE paper SET ' + sets.join(', ') + ' WHERE paper_id = ?', params);
}

async function listAuthors(conn, paperId) {
  const [rows] = await q(conn).execute(
    `SELECT pa.paper_author_id, pa.paper_id, pa.person_id, pa.author_order, pa.is_corresponding,
            pa.affiliation, pa.author_type, p.name, p.person_type, p.title, p.status AS person_status
       FROM paper_author pa
       JOIN person p ON p.person_id = pa.person_id
      WHERE pa.paper_id = ?
      ORDER BY pa.author_order`, [paperId]
  );
  return rows;
}

async function deleteAuthors(conn, paperId) {
  await q(conn).execute('DELETE FROM paper_author WHERE paper_id = ?', [paperId]);
}

async function insertAuthor(conn, paperId, author) {
  await q(conn).execute(
    `INSERT INTO paper_author
       (paper_id, person_id, author_order, is_corresponding, affiliation, author_type)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [paperId, author.person_id, author.author_order, author.is_corresponding ? 1 : 0,
      author.affiliation, author.author_type]
  );
}

async function listMaintainers(conn, paperId) {
  const [rows] = await q(conn).execute(
    `SELECT pm.paper_maintainer_id, pm.paper_id, pm.person_id, pm.scope, pm.granted_by_person_id,
            pm.granted_at, pm.revoked_at, p.name, p.status AS person_status, g.name AS granted_by_name
       FROM paper_maintainer pm
       JOIN person p ON p.person_id = pm.person_id
       LEFT JOIN person g ON g.person_id = pm.granted_by_person_id
      WHERE pm.paper_id = ?
      ORDER BY pm.revoked_at IS NOT NULL, pm.paper_maintainer_id`, [paperId]
  );
  return rows;
}

async function findMaintainer(conn, paperId, personId) {
  const [rows] = await q(conn).execute(
    'SELECT * FROM paper_maintainer WHERE paper_id = ? AND person_id = ? LIMIT 1', [paperId, personId]
  );
  return rows[0] || null;
}

async function insertMaintainer(conn, data) {
  const [result] = await q(conn).execute(
    `INSERT INTO paper_maintainer (paper_id, person_id, scope, granted_by_person_id)
     VALUES (?, ?, ?, ?)`, [data.paper_id, data.person_id, data.scope, data.granted_by_person_id]
  );
  return result.insertId;
}

async function reactivateMaintainer(conn, maintainerId, scope, grantedBy) {
  await q(conn).execute(
    `UPDATE paper_maintainer
        SET scope = ?, granted_by_person_id = ?, granted_at = NOW(), revoked_at = NULL
      WHERE paper_maintainer_id = ?`, [scope, grantedBy, maintainerId]
  );
}

async function revokeMaintainer(conn, paperId, personId) {
  await q(conn).execute(
    'UPDATE paper_maintainer SET revoked_at = NOW() WHERE paper_id = ? AND person_id = ? AND revoked_at IS NULL',
    [paperId, personId]
  );
}

async function lockMaintainer(conn, paperId, personId) {
  const [rows] = await q(conn).execute(
    'SELECT * FROM paper_maintainer WHERE paper_id = ? AND person_id = ? FOR UPDATE', [paperId, personId]
  );
  return rows[0] || null;
}

async function listInstitutePersons(conn, instituteId) {
  const [rows] = await q(conn).execute(
    `SELECT person_id, institute_id, staff_no, name, person_type, title, status
       FROM person WHERE institute_id = ? AND status = 'ACTIVE'
      ORDER BY person_id`, [instituteId]
  );
  return rows;
}

async function getInstitutionIdForPerson(conn, personId) {
  const [rows] = await q(conn).execute('SELECT person_id, institute_id, status FROM person WHERE person_id = ?', [personId]);
  return rows[0] || null;
}

module.exports = {
  listPaperRows, getPaper, lockPaper, getPaperContext, activeGrantVersionIds,
  insertPaper, updatePaper, listAuthors, deleteAuthors, insertAuthor,
  listMaintainers, findMaintainer, insertMaintainer, reactivateMaintainer,
  revokeMaintainer, lockMaintainer, listInstitutePersons, getInstitutionIdForPerson
};
