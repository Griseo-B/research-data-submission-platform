'use strict';

const db = require('../db');
const config = require('../config');
const access = require('../access');
const papersDao = require('../dao/papers');
const materialsDao = require('../dao/materials');
const dao = require('../dao/sharing');
const audit = require('../dao/audit');
const { AppError } = require('../errors');
const utils = require('../utils');

const REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];

function nowText() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
    pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}

function versionPaper(version) {
  return {
    paper_id: version.paper_id,
    institute_id: version.institute_id,
    owner_person_id: version.owner_person_id,
    public_level: version.public_level
  };
}

function normalizeValidTo(value) {
  if (value === undefined || value === null || value === '') return null;
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text + ' 23:59:59';
  return utils.toDateTime(text, '授权截止时间');
}

async function createRequest(actor, versionId, body) {
  const payload = body || {};
  return db.withTransaction(actor.account_id, async (conn) => {
    const version = await materialsDao.getVersionFull(conn, versionId);
    if (!version) throw new AppError('E4040', '材料版本不存在。', 404);
    const paper = versionPaper(version);
    if (!access.sameInstitute(actor, paper.institute_id)) {
      throw new AppError('E4003', '不能申请其他研究所的材料。', 403);
    }
    const ctx = await papersDao.getPaperContext(conn, paper.paper_id, actor.person_id);
    if (!access.canSeePaper(actor, paper, ctx)) {
      throw new AppError('E4003', '无权访问该论文的材料。', 403);
    }
    if (!access.canApply(actor, paper)) {
      throw new AppError('E4003', '只有具有数据使用者角色的人员可以提交共享申请。', 403);
    }
    if (version.access_level === 'PUBLIC') {
      throw new AppError('E4201', '公开版本无需申请访问授权。', 409);
    }
    const reason = utils.requiredText(payload.reason, '申请理由', 500);
    // material_version 是追加式版本表，应用账号只有 SELECT/INSERT 权限，
    // 不能对版本行做 FOR UPDATE；锁定其所属的 material 行来串行化同一材料的申请。
    await materialsDao.lockMaterial(conn, version.material_id);
    const existingGrant = await dao.findActiveGrant(conn, actor.person_id, versionId);
    if (existingGrant) {
      throw new AppError('E4002', '当前账号已拥有该版本的阅读授权，无需重复申请。', 409);
    }
    const pending = await dao.findPendingRequest(conn, actor.person_id, versionId);
    if (pending) {
      return { request_id: pending.request_id, status: pending.status, duplicate: true };
    }
    const requestId = await dao.insertRequest(conn, {
      applicant_person_id: actor.person_id, version_id: versionId, reason
    });
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'ACCESS_REQUEST', targetId: requestId, action: 'ACCESS_REQUEST_CREATE',
      detail: { paper_id: paper.paper_id, version_id: versionId, reason }
    });
    return { request_id: requestId, status: 'PENDING', duplicate: false };
  }, { readCommitted: true });
}

async function cancelRequest(actor, requestId) {
  await db.withTransaction(actor.account_id, async (conn) => {
    const request = await dao.lockRequest(conn, requestId);
    if (!request) throw new AppError('E4040', '访问申请不存在。', 404);
    if (Number(request.applicant_person_id) !== Number(actor.person_id)) {
      throw new AppError('E4003', '只能取消本人提交的访问申请。', 403);
    }
    if (request.status === 'CANCELLED') return;
    if (request.status !== 'PENDING') {
      throw new AppError('E4002', '只能取消处于 PENDING 的访问申请。', 409);
    }
    const affected = await dao.updateRequestDecision(conn, requestId, {
      status: 'CANCELLED', decided_by_person_id: actor.person_id, decision_note: '申请人取消申请'
    });
    if (affected !== 1) throw new AppError('E4091', '并发冲突：请刷新后重试。', 409);
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'ACCESS_REQUEST', targetId: requestId, action: 'ACCESS_REQUEST_CANCEL',
      detail: { version_id: request.version_id }
    });
  });
  return { request_id: requestId, status: 'CANCELLED' };
}

function parseAdminFilters(query) {
  const filters = {};
  if (query.status) filters.status = utils.requireEnum(query.status, REQUEST_STATUSES, '申请状态');
  if (query.paper_id) filters.paperId = utils.parseId(query.paper_id, '论文');
  return filters;
}

async function listMyRequests(actor, query = {}) {
  const filters = { applicantPersonId: actor.person_id };
  if (query.status) filters.status = utils.requireEnum(query.status, REQUEST_STATUSES, '申请状态');
  if (query.paper_id) filters.paperId = utils.parseId(query.paper_id, '论文');
  return dao.listRequests(null, filters, null);
}

async function listInstituteRequests(actor, query = {}) {
  if (!access.adminOf(actor, actor.institute_id)) {
    throw new AppError('E4003', '只有研究所管理员可以查看共享申请审批列表。', 403);
  }
  return dao.listRequests(null, parseAdminFilters(query), actor.institute_id);
}

async function approveRequest(actor, requestId, body) {
  const payload = body || {};
  const result = await db.withTransaction(actor.account_id, async (conn) => {
    const request = await dao.lockRequest(conn, requestId);
    if (!request) throw new AppError('E4040', '访问申请不存在。', 404);
    const detail = await dao.getRequest(conn, requestId);
    if (!access.adminOf(actor, detail.institute_id)) {
      throw new AppError('E4003', '只有本研究所管理员可以审批共享申请。', 403);
    }
    if (request.status !== 'PENDING') {
      throw new AppError('E4002', '该访问申请已处理，不能重复审批。', 409);
    }
    const validTo = normalizeValidTo(payload.valid_to);
    if (validTo && validTo <= nowText()) {
      throw new AppError('E4000', '授权截止时间必须晚于当前时间。', 400);
    }
    const note = utils.optionalText(payload.decision_note, '审批意见', 500);
    const affected = await dao.updateRequestDecision(conn, requestId, {
      status: 'APPROVED', decided_by_person_id: actor.person_id, decision_note: note
    });
    if (affected !== 1) throw new AppError('E4091', '并发冲突：请刷新后重试。', 409);
    const grantId = await dao.insertGrant(conn, {
      request_id: requestId, version_id: request.version_id,
      granted_person_id: request.applicant_person_id,
      approved_by_person_id: actor.person_id, valid_to: validTo
    });
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'ACCESS_REQUEST', targetId: requestId, action: 'ACCESS_REQUEST_APPROVE',
      detail: { grant_id: grantId, version_id: request.version_id, valid_to: validTo, note }
    });
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'ACCESS_GRANT', targetId: grantId, action: 'ACCESS_GRANT_CREATE',
      detail: { request_id: requestId, version_id: request.version_id,
        granted_person_id: request.applicant_person_id, valid_to: validTo }
    });
    return { request_id: requestId, status: 'APPROVED', grant_id: grantId, valid_to: validTo };
  });
  return result;
}

async function rejectRequest(actor, requestId, body) {
  const payload = body || {};
  await db.withTransaction(actor.account_id, async (conn) => {
    const request = await dao.lockRequest(conn, requestId);
    if (!request) throw new AppError('E4040', '访问申请不存在。', 404);
    const detail = await dao.getRequest(conn, requestId);
    if (!access.adminOf(actor, detail.institute_id)) {
      throw new AppError('E4003', '只有本研究所管理员可以审批共享申请。', 403);
    }
    if (request.status !== 'PENDING') {
      throw new AppError('E4002', '该访问申请已处理，不能重复审批。', 409);
    }
    const note = utils.requiredText(payload.decision_note, '拒绝理由', 500);
    const affected = await dao.updateRequestDecision(conn, requestId, {
      status: 'REJECTED', decided_by_person_id: actor.person_id, decision_note: note
    });
    if (affected !== 1) throw new AppError('E4091', '并发冲突：请刷新后重试。', 409);
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'ACCESS_REQUEST', targetId: requestId, action: 'ACCESS_REQUEST_REJECT',
      detail: { version_id: request.version_id, decision_note: note }
    });
  });
  return { request_id: requestId, status: 'REJECTED' };
}

async function revokeGrant(actor, grantId) {
  await db.withTransaction(actor.account_id, async (conn) => {
    const grant = await dao.lockGrant(conn, grantId);
    if (!grant) throw new AppError('E4040', '访问授权不存在。', 404);
    const detail = await dao.getGrant(conn, grantId);
    if (!access.adminOf(actor, detail.institute_id)) {
      throw new AppError('E4003', '只有本研究所管理员可以撤销访问授权。', 403);
    }
    if (grant.revoked_at) return;
    const affected = await dao.revokeGrant(conn, grantId);
    if (affected !== 1) throw new AppError('E4091', '并发冲突：请刷新后重试。', 409);
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'ACCESS_GRANT', targetId: grantId, action: 'ACCESS_GRANT_REVOKE',
      detail: { request_id: grant.request_id, version_id: grant.version_id,
        granted_person_id: grant.granted_person_id }
    });
  });
  return { grant_id: grantId, status: 'REVOKED' };
}

async function listMyGrants(actor, query = {}) {
  let paperId = null;
  if (query.paper_id) paperId = utils.parseId(query.paper_id, '论文');
  return dao.listMyGrants(null, actor.person_id, paperId);
}

module.exports = {
  REQUEST_STATUSES, createRequest, cancelRequest, listMyRequests, listInstituteRequests,
  approveRequest, rejectRequest, revokeGrant, listMyGrants
};
