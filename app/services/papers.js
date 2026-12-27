'use strict';

const db = require('../db');
const access = require('../access');
const dao = require('../dao/papers');
const daoAdmin = require('../dao/admin');
const daoAuth = require('../dao/auth');
const materialsDao = require('../dao/materials');
const batchesDao = require('../dao/batches');
const audit = require('../dao/audit');
const experimentsService = require('./experiments');
const { AppError } = require('../errors');
const utils = require('../utils');

const MATERIAL_TYPES = ['PAPER_DRAFT', 'PAPER_SUBMITTED', 'PAPER_REVISED', 'PAPER_ACCEPTED',
  'PAPER_PUBLISHED', 'CODE', 'RAW_DATA', 'DATA_DICT', 'CONFIG', 'LOG', 'RESULT', 'FIGURE', 'README'];
const PUBLIC_LEVELS = ['PUBLIC', 'INSTITUTE', 'PROJECT', 'PRIVATE'];
const SUBMISSION_STATUSES = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED', 'PUBLISHED', 'REJECTED'];
const BATCH_STATUSES = ['DRAFT', 'PENDING_AUTHORS', 'AUTHORS_CONFIRMED', 'PENDING_REVIEW', 'IN_REVIEW',
  'OBJECTION', 'REJECTED', 'WITHDRAWN', 'ARCHIVED'];

function paperContextForAccess(actor, paper, ctx) {
  const isAdmin = access.adminOf(actor, paper.institute_id);
  const isOwner = access.ownerOf(actor, paper);
  return {
    is_admin: isAdmin,
    is_owner: isOwner,
    is_author: ctx.isAuthor,
    is_maintainer: ctx.isMaintainer,
    maintainer_scope: ctx.maintainerScope,
    has_active_grant: ctx.hasActiveGrant,
    normal_audience: access.paperAudience(actor, paper, ctx),
    can_manage_paper: access.canManagePaper(actor, paper),
    can_manage_materials: access.canManageMaterials(actor, paper, ctx),
    can_manage_experiments: access.canManageExperiments(actor, paper, ctx),
    can_apply_access: access.canApply(actor, paper) && access.sameInstitute(actor, paper.institute_id),
    can_review: access.canApproveAccess(actor, paper),
    can_view_audit: access.canViewAudit(actor)
  };
}

async function getPaperDetailInternal(conn, actor, paperId) {
  const paper = await dao.getPaper(conn, paperId);
  if (!paper) throw new AppError('E4040', '论文不存在。', 404);
  const ctx = await dao.getPaperContext(conn, paperId, actor.person_id);
  if (!access.canSeePaper(actor, paper, ctx)) {
    throw new AppError('E4003', '无权访问该论文。', 403);
  }
  const normalAudience = access.paperAudience(actor, paper, ctx);
  const isAdmin = access.adminOf(actor, paper.institute_id);
  const isOwner = access.ownerOf(actor, paper);

  const authors = normalAudience ? await dao.listAuthors(conn, paperId) : [];
  const maintainers = (isOwner || isAdmin) ? await dao.listMaintainers(conn, paperId) : [];
  const activeBatch = await batchesDao.getActiveBatch(conn, paperId, false);

  const materialRows = await materialsDao.listMaterials(conn, paperId);
  const materialMap = new Map();
  for (const row of materialRows) {
    if (!materialMap.has(row.material_id)) {
      materialMap.set(row.material_id, {
        material_id: row.material_id,
        paper_id: row.paper_id,
        material_type: row.material_type,
        name: row.name,
        description: row.description,
        created_by_name: row.created_by_name,
        created_at: row.created_at,
        updated_at: row.updated_at,
        versions: []
      });
    }
    if (!row.version_id) continue;
    const granted = ctx.grantVersionIds.has(Number(row.version_id));
    if (!normalAudience && !granted) continue;
    const version = {
      version_id: row.version_id,
      version_no: row.version_no,
      file_name: row.file_name,
      file_format: row.file_format,
      file_size: row.file_size === null || row.file_size === undefined ? null : String(row.file_size),
      sha256: row.sha256,
      uploader_name: row.uploader_name,
      uploaded_at: row.uploaded_at,
      change_note: row.change_note,
      access_level: row.access_level,
      has_active_grant: granted,
      download_allowed: access.canDownloadVersion(actor, paper,
        { version_id: row.version_id, access_level: row.access_level, has_active_grant: granted }, ctx)
    };
    materialMap.get(row.material_id).versions.push(version);
  }
  let materials = Array.from(materialMap.values());
  if (!normalAudience) materials = materials.filter((m) => m.versions.length > 0);

  const experiments = normalAudience ? await experimentsService.buildExperimentData(conn, paperId) : [];

  let batches = await batchesDao.listBatchesByPaper(conn, paperId);
  const visibleBatches = [];
  for (const batch of batches) {
    const isBatchAuthor = Boolean(await batchesDao.getBatchAuthor(conn, batch.batch_id, actor.person_id));
    if (isAdmin || isOwner || ctx.isMaintainer || isBatchAuthor) {
      if (access.canViewBatch(actor, paper, ctx, isBatchAuthor)) visibleBatches.push(batch);
    }
  }
  batches = normalAudience || isOwner || isAdmin ? visibleBatches : [];

  const permissions = paperContextForAccess(actor, paper, ctx);
  permissions.can_create_batch = isOwner && !activeBatch;
  permissions.can_manage_maintainers = isOwner;
  permissions.can_view_batches = isAdmin || isOwner || ctx.isMaintainer || visibleBatches.length > 0;

  return {
    paper,
    authors,
    maintainers,
    materials,
    experiments,
    batches,
    active_batch_id: activeBatch ? activeBatch.batch_id : null,
    permissions,
    restricted_view: !normalAudience,
    role_definitions: await daoAdmin.listRoleDefinitions(conn)
  };
}

async function listPapers(actor, query = {}) {
  const filters = {};
  if (query.q) {
    const q = utils.optionalText(query.q, '关键词', 100);
    if (q) filters.q = utils.escapeLike(q);
  }
  if (query.owner_person_id) filters.ownerPersonId = utils.parseId(query.owner_person_id, '负责人');
  if (query.author_person_id) filters.authorPersonId = utils.parseId(query.author_person_id, '作者');
  if (query.batch_status) filters.batchStatus = utils.requireEnum(query.batch_status, BATCH_STATUSES, '批次状态');
  const rows = await dao.listPaperRows(null, filters);
  const result = [];
  for (const paper of rows) {
    const ctx = await dao.getPaperContext(null, paper.paper_id, actor.person_id);
    if (!access.canSeePaper(actor, paper, ctx)) continue;
    const activeBatch = await batchesDao.getActiveBatch(null, paper.paper_id, false);
    result.push({
      ...paper,
      ...paperContextForAccess(actor, paper, ctx),
      active_batch_id: activeBatch ? activeBatch.batch_id : null,
      active_batch_status: activeBatch ? activeBatch.status : null,
      active_batch_no: activeBatch ? activeBatch.batch_no : null
    });
  }
  return result;
}

async function getPaperDetail(actor, paperId) {
  return getPaperDetailInternal(null, actor, paperId);
}

async function createPaper(actor, body) {
  if (!access.hasRole(actor, 'PAPER_OWNER', actor.institute_id)) {
    throw new AppError('E4003', '只有具有论文负责人角色的人员可以创建论文。', 403);
  }
  const data = {
    institute_id: actor.institute_id,
    owner_person_id: actor.person_id,
    title: utils.requiredText(body.title, '论文标题', 300),
    abstract: utils.optionalText(body.abstract, '摘要', 20000),
    keywords: utils.optionalText(body.keywords, '关键词', 300),
    research_field: utils.optionalText(body.research_field, '研究方向', 100),
    venue: utils.optionalText(body.venue, '期刊/会议', 200),
    submission_status: body.submission_status
      ? utils.requireEnum(body.submission_status, SUBMISSION_STATUSES, '投稿状态') : 'DRAFT',
    doi: utils.optionalText(body.doi, 'DOI', 100),
    public_level: body.public_level
      ? utils.requireEnum(body.public_level, PUBLIC_LEVELS, '公开级别') : 'INSTITUTE'
  };
  const id = await db.withTransaction(actor.account_id, async (conn) => {
    const newId = await dao.insertPaper(conn, data);
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'PAPER', targetId: newId, action: 'PAPER_CREATE',
      detail: { title: data.title, public_level: data.public_level }
    });
    return newId;
  });
  return getPaperDetailInternal(null, actor, id);
}

async function updatePaper(actor, paperId, body) {
  return db.withTransaction(actor.account_id, async (conn) => {
    const paper = await dao.lockPaper(conn, paperId);
    if (!paper) throw new AppError('E4040', '论文不存在。', 404);
    if (!access.canManagePaper(actor, paper)) {
      throw new AppError('E4003', '只有论文负责人可以修改论文信息。', 403);
    }
    const active = await batchesDao.getActiveBatch(conn, paperId, true);
    if (active) {
      throw new AppError('E4002', '存在未结束批次，论文信息已进入冻结流程；请先完成或撤回该批次。', 409);
    }
    const next = {};
    if (body.title !== undefined) next.title = utils.requiredText(body.title, '论文标题', 300);
    if (body.abstract !== undefined) next.abstract = utils.optionalText(body.abstract, '摘要', 20000);
    if (body.keywords !== undefined) next.keywords = utils.optionalText(body.keywords, '关键词', 300);
    if (body.research_field !== undefined) next.research_field = utils.optionalText(body.research_field, '研究方向', 100);
    if (body.venue !== undefined) next.venue = utils.optionalText(body.venue, '期刊/会议', 200);
    if (body.doi !== undefined) next.doi = utils.optionalText(body.doi, 'DOI', 100);
    if (body.submission_status !== undefined) {
      next.submission_status = utils.requireEnum(body.submission_status, SUBMISSION_STATUSES, '投稿状态');
    }
    if (body.public_level !== undefined) {
      next.public_level = utils.requireEnum(body.public_level, PUBLIC_LEVELS, '公开级别');
    }
    if (!Object.keys(next).length) throw new AppError('E4000', '没有可修改的论文信息。', 400);
    await dao.updatePaper(conn, paperId, next);
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'PAPER', targetId: paperId, action: 'PAPER_UPDATE', detail: next
    });
    return getPaperRowInTransaction(conn, actor, paperId);
  });
}

async function getPaperRowInTransaction(conn, actor, paperId) {
  const paper = await dao.getPaper(conn, paperId);
  return paper;
}

async function listPersonsForPaper(actor, paperId) {
  const paper = await dao.getPaper(null, paperId);
  if (!paper) throw new AppError('E4040', '论文不存在。', 404);
  const isOwner = access.canManagePaper(actor, paper);
  const isAdmin = access.adminOf(actor, paper.institute_id);
  if (!isOwner && !isAdmin) throw new AppError('E4003', '只有负责人或管理员可以查看候选人员。', 403);
  const persons = await dao.listInstitutePersons(null, paper.institute_id);
  for (const person of persons) {
    person.roles = await daoAuth.findRolesByPerson(null, person.person_id);
  }
  return persons;
}

async function setAuthors(actor, paperId, body) {
  if (!Array.isArray(body.authors) || body.authors.length === 0) {
    throw new AppError('E4001', '作者名单不能为空。', 409);
  }
  if (body.authors.length > 100) throw new AppError('E4000', '作者人数过多。', 400);
  return db.withTransaction(actor.account_id, async (conn) => {
    const paper = await dao.lockPaper(conn, paperId);
    if (!paper) throw new AppError('E4040', '论文不存在。', 404);
    if (!access.canManagePaper(actor, paper)) {
      throw new AppError('E4003', '只有论文负责人可以调整作者名单。', 403);
    }
    const active = await batchesDao.getActiveBatch(conn, paperId, true);
    if (active) {
      throw new AppError('E4002', '存在未结束批次，不能修改作者名单；请先撤回或完成当前批次，再新建批次。', 409);
    }
    const authors = [];
    const personIds = new Set();
    const orders = new Set();
    let corresponding = 0;
    for (const item of body.authors) {
      const personId = utils.parseId(item.person_id, '作者');
      const order = utils.parseId(item.author_order, '作者顺序');
      if (personIds.has(personId)) throw new AppError('E4000', '作者名单中存在重复人员。', 400);
      if (orders.has(order)) throw new AppError('E4000', '作者顺序不能重复。', 400);
      personIds.add(personId); orders.add(order);
      const person = await daoAdmin.getPerson(conn, personId);
      if (!person) throw new AppError('E4000', '作者人员不存在。', 400);
      if (Number(person.institute_id) !== Number(paper.institute_id)) {
        throw new AppError('E4003', '只能添加本研究所人员（含登记的外部作者）。', 403);
      }
      if (person.status !== 'ACTIVE') throw new AppError('E4002', '离所人员不能新增为作者。', 409);
      const isCorresponding = utils.parseBool(item.is_corresponding);
      if (isCorresponding) corresponding += 1;
      authors.push({
        person_id: personId,
        author_order: order,
        is_corresponding: isCorresponding,
        affiliation: utils.optionalText(item.affiliation, '作者单位', 200),
        author_type: person.person_type
      });
    }
    if (corresponding === 0) throw new AppError('E4000', '至少需要指定一位通讯作者。', 400);
    authors.sort((a, b) => a.author_order - b.author_order);
    await dao.deleteAuthors(conn, paperId);
    for (const author of authors) await dao.insertAuthor(conn, paperId, author);
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'PAPER', targetId: paperId, action: 'PAPER_AUTHORS_UPDATE',
      detail: { authors: authors.map((a) => ({ person_id: a.person_id, author_order: a.author_order,
        is_corresponding: a.is_corresponding, author_type: a.author_type })) }
    });
    return dao.listAuthors(conn, paperId);
  });
}

async function addMaintainer(actor, paperId, body) {
  const scope = body.scope ? utils.requireEnum(body.scope, ['MATERIAL', 'EXPERIMENT', 'ALL'], '授权范围') : 'ALL';
  const personId = utils.parseId(body.person_id, '维护成员');
  return db.withTransaction(actor.account_id, async (conn) => {
    const paper = await dao.lockPaper(conn, paperId);
    if (!paper) throw new AppError('E4040', '论文不存在。', 404);
    if (!access.canManagePaper(actor, paper)) {
      throw new AppError('E4003', '只有论文负责人可以授予维护权限。', 403);
    }
    if (Number(personId) === Number(paper.owner_person_id)) {
      throw new AppError('E4002', '论文负责人已具备全部维护权限。', 409);
    }
    const person = await daoAdmin.getPerson(conn, personId);
    if (!person) throw new AppError('E4040', '人员不存在。', 404);
    if (Number(person.institute_id) !== Number(paper.institute_id)) {
      throw new AppError('E4003', '只能授予本研究所人员维护权限。', 403);
    }
    if (person.status !== 'ACTIVE') throw new AppError('E4002', '离所人员不能被授予维护权限。', 409);
    const roles = await daoAuth.findRolesByPerson(conn, personId);
    if (!roles.some((r) => r.role_code === 'MAINTAINER')) {
      throw new AppError('E4002', '该人员尚未获得“授权维护成员”角色，请先由管理员分配角色。', 409);
    }
    const existing = await dao.lockMaintainer(conn, paperId, personId);
    let maintainerId;
    if (existing && !existing.revoked_at) {
      throw new AppError('E4002', '该人员已是本论文的有效维护成员。', 409);
    } else if (existing) {
      await dao.reactivateMaintainer(conn, existing.paper_maintainer_id, scope, actor.person_id);
      maintainerId = existing.paper_maintainer_id;
    } else {
      maintainerId = await dao.insertMaintainer(conn, {
        paper_id: paperId, person_id: personId, scope, granted_by_person_id: actor.person_id
      });
    }
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'PAPER_MAINTAINER', targetId: maintainerId, action: 'MAINTAINER_GRANT',
      detail: { paper_id: paperId, person_id: personId, scope }
    });
    return { paper_maintainer_id: maintainerId, person_id: personId, scope };
  });
}

async function revokeMaintainer(actor, paperId, personId) {
  return db.withTransaction(actor.account_id, async (conn) => {
    const paper = await dao.lockPaper(conn, paperId);
    if (!paper) throw new AppError('E4040', '论文不存在。', 404);
    if (!access.canManagePaper(actor, paper)) {
      throw new AppError('E4003', '只有论文负责人可以撤销维护权限。', 403);
    }
    const existing = await dao.lockMaintainer(conn, paperId, personId);
    if (!existing) throw new AppError('E4040', '维护成员授权不存在。', 404);
    if (existing.revoked_at) return { already_revoked: true, paper_maintainer_id: existing.paper_maintainer_id };
    await dao.revokeMaintainer(conn, paperId, personId);
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'PAPER_MAINTAINER', targetId: existing.paper_maintainer_id, action: 'MAINTAINER_REVOKE',
      detail: { paper_id: paperId, person_id: personId }
    });
    return { already_revoked: false, paper_maintainer_id: existing.paper_maintainer_id };
  });
}

module.exports = {
  MATERIAL_TYPES, PUBLIC_LEVELS, SUBMISSION_STATUSES, BATCH_STATUSES,
  listPapers, getPaperDetail, createPaper, updatePaper, listPersonsForPaper,
  setAuthors, addMaintainer, revokeMaintainer, paperContextForAccess
};
