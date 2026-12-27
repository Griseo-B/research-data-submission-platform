'use strict';

const db = require('../db');
const access = require('../access');
const papersDao = require('../dao/papers');
const materialsDao = require('../dao/materials');
const experimentsDao = require('../dao/experiments');
const dao = require('../dao/batches');
const audit = require('../dao/audit');
const { AppError } = require('../errors');
const utils = require('../utils');

const PAPER_TYPES = ['PAPER_DRAFT', 'PAPER_SUBMITTED', 'PAPER_REVISED', 'PAPER_ACCEPTED', 'PAPER_PUBLISHED'];
const REQUIRED_TYPES = ['CODE', 'RAW_DATA', 'CONFIG', 'LOG', 'RESULT'];
const TYPE_LABELS = {
  PAPER_DRAFT: '论文初稿', PAPER_SUBMITTED: '投稿稿', PAPER_REVISED: '修改稿',
  PAPER_ACCEPTED: '录用稿', PAPER_PUBLISHED: '最终发表稿', CODE: '代码', RAW_DATA: '原始数据',
  DATA_DICT: '数据字典', CONFIG: '配置', LOG: '日志', RESULT: '实验结果', FIGURE: '图表', README: '说明'
};
const CONFIRMABLE_STATUSES = ['PENDING_AUTHORS', 'AUTHORS_CONFIRMED'];

function nowText() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
    pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}

function truncateText(text, max) {
  return Array.from(String(text || '')).slice(0, max).join('');
}

function isPaperType(type) {
  return PAPER_TYPES.includes(type);
}

function batchPaperObject(batchRow) {
  return {
    paper_id: batchRow.paper_id,
    institute_id: batchRow.institute_id,
    owner_person_id: batchRow.owner_person_id,
    public_level: batchRow.public_level
  };
}

function addMeta(map, meta) {
  const id = Number(meta.version_id);
  if (!map.has(id)) {
    map.set(id, {
      version_id: id,
      material_id: Number(meta.material_id),
      material_type: meta.material_type,
      version_no: Number(meta.version_no)
    });
  }
}

async function requireVersion(conn, versionId, paperId) {
  const meta = await materialsDao.getVersionMeta(conn, versionId);
  if (!meta) throw new AppError('E4004', '引用的材料版本不存在。', 409);
  if (Number(meta.paper_id) !== Number(paperId)) {
    throw new AppError('E4004', '引用的材料版本不属于本论文。', 409);
  }
  return meta;
}

async function assertReady(conn, batchId) {
  const snapshot = await dao.getSnapshot(conn, batchId);
  if (!snapshot) throw new AppError('E4002', '批次缺少论文快照，不能发起确认。', 409);
  const authors = await dao.listBatchAuthors(conn, batchId);
  if (!authors.length) throw new AppError('E4001', '批次作者名单为空，不能发起确认。', 409);
  const materials = await dao.listBatchMaterials(conn, batchId);
  const types = new Set(materials.map((m) => m.material_type));
  const missing = [];
  if (!PAPER_TYPES.some((t) => types.has(t))) missing.push('论文版本');
  for (const type of REQUIRED_TYPES) if (!types.has(type)) missing.push(TYPE_LABELS[type] || type);
  if (missing.length) {
    throw new AppError('E4002', '批次材料清单不完整，缺少：' + missing.join('、') + '。', 409);
  }
  const paperVersion = materials.find((m) => Number(m.version_id) === Number(snapshot.paper_version_id));
  if (!paperVersion || !isPaperType(paperVersion.material_type)) {
    throw new AppError('E4002', '批次论文快照引用的版本不在材料清单中或类型不正确。', 409);
  }
  const runs = await dao.listBatchExperiments(conn, batchId);
  if (!runs.length) {
    throw new AppError('E4002', '批次至少需要关联一次实验运行。', 409);
  }
  for (const run of runs) {
    if (!String(run.params_snapshot || '').trim() ||
        !String(run.hw_env_snapshot || '').trim() ||
        !String(run.sw_env_snapshot || '').trim()) {
      throw new AppError('E4002', '实验运行的参数、硬件环境和软件环境快照必须完整。', 409);
    }
  }
}

async function loadBatchPaper(conn, batchId) {
  const full = await dao.getBatchWithPaper(conn, batchId);
  if (!full) throw new AppError('E4040', '批次不存在。', 404);
  return full;
}

async function createBatch(actor, paperId, body) {
  const payload = body || {};
  const batchId = await db.withTransaction(actor.account_id, async (conn) => {
    const paper = await papersDao.lockPaper(conn, paperId);
    if (!paper) throw new AppError('E4040', '论文不存在。', 404);
    if (!access.canManagePaper(actor, paper)) {
      throw new AppError('E4003', '只有论文负责人可以发起新的汇交批次。', 403);
    }
    const active = await dao.getActiveBatch(conn, paperId, true);
    if (active) {
      throw new AppError('E4002', '该论文已有未结束批次（第 ' + active.batch_no + ' 批，状态 ' +
        active.status + '），请先完成或撤回后再新建批次。', 409);
    }
    const paperAuthors = await papersDao.listAuthors(conn, paperId);
    if (!paperAuthors.length) throw new AppError('E4001', '作者名单为空，不能建立批次。', 409);
    if (paperAuthors.some((a) => a.person_status !== 'ACTIVE')) {
      throw new AppError('E4002', '作者名单中存在已离所人员，请先调整作者名单。', 409);
    }

    let requestedIds;
    if (payload.version_ids !== undefined) {
      if (!Array.isArray(payload.version_ids) || !payload.version_ids.length) {
        throw new AppError('E4000', '材料版本清单不能为空数组。', 400);
      }
      requestedIds = payload.version_ids.map((v) => utils.parseId(v, '材料版本'));
    } else {
      const latest = await materialsDao.latestVersionsForPaper(conn, paperId);
      requestedIds = latest.map((v) => Number(v.version_id));
    }
    const uniqueIds = [...new Set(requestedIds)];
    if (uniqueIds.length > 200) throw new AppError('E4000', '单批次材料版本数量过多。', 400);
    if (!uniqueIds.length) throw new AppError('E4002', '论文尚未上传任何材料版本。', 409);
    const versionMap = new Map();
    for (const id of uniqueIds) addMeta(versionMap, await requireVersion(conn, id, paperId));

    let paperVersionId = payload.paper_version_id
      ? utils.parseId(payload.paper_version_id, '论文版本') : null;
    let paperVersionMeta;
    if (paperVersionId) {
      paperVersionMeta = await requireVersion(conn, paperVersionId, paperId);
    } else {
      const last = await materialsDao.lastVersionOfType(conn, paperId, PAPER_TYPES);
      if (!last) throw new AppError('E4002', '尚未上传论文稿件版本。', 409);
      paperVersionId = Number(last.version_id);
      paperVersionMeta = await requireVersion(conn, paperVersionId, paperId);
    }
    if (!isPaperType(paperVersionMeta.material_type)) {
      throw new AppError('E4004', '论文快照引用的版本必须是论文稿件类型。', 409);
    }
    addMeta(versionMap, paperVersionMeta);

    let selectedRuns;
    if (payload.run_ids !== undefined) {
      if (!Array.isArray(payload.run_ids) || !payload.run_ids.length) {
        throw new AppError('E4000', '实验运行清单不能为空。', 400);
      }
      const runIds = [...new Set(payload.run_ids.map((v) => utils.parseId(v, '实验运行')))];
      selectedRuns = [];
      for (const runId of runIds) {
        const run = await experimentsDao.getRun(conn, runId);
        if (!run || Number(run.paper_id) !== Number(paperId)) {
          throw new AppError('E4004', '引用的实验运行不存在或不属于本论文。', 409);
        }
        selectedRuns.push(run);
      }
    } else {
      const allRuns = await experimentsDao.listRunsForPaper(conn, paperId);
      selectedRuns = allRuns.filter((r) => r.ended_at && r.run_status !== 'RUNNING' &&
        String(r.param_text || '').trim() && String(r.hw_env || '').trim() &&
        String(r.sw_env || '').trim());
    }
    if (!selectedRuns.length) {
      throw new AppError('E4002', '至少需要选择一次已结束且参数、软硬件环境完整的实验运行。', 409);
    }
    for (const run of selectedRuns) {
      if (!run.ended_at || run.run_status === 'RUNNING') {
        throw new AppError('E4002', '实验运行尚未结束，不能纳入汇交批次。', 409);
      }
      if (!String(run.param_text || '').trim() || !String(run.hw_env || '').trim() ||
          !String(run.sw_env || '').trim()) {
        throw new AppError('E4002', '实验运行的参数、硬件环境和软件环境不能为空。', 409);
      }
      for (const [versionId, type] of [[run.code_version_id, 'CODE'], [run.data_version_id, 'RAW_DATA'],
        [run.log_version_id, 'LOG']]) {
        if (!versionId) {
          throw new AppError('E4004', '实验运行缺少实际使用的 ' + TYPE_LABELS[type] + ' 版本。', 409);
        }
        const meta = await requireVersion(conn, versionId, paperId);
        if (meta.material_type !== type) {
          throw new AppError('E4004', '实验运行引用的版本类型不正确，应为 ' + TYPE_LABELS[type] + '。', 409);
        }
        addMeta(versionMap, meta);
      }
      const results = await experimentsDao.listResultsByRun(conn, run.run_id);
      for (const result of results) {
        const meta = await requireVersion(conn, result.result_version_id, paperId);
        if (meta.material_type !== 'RESULT') {
          throw new AppError('E4004', '实验结果关联的版本类型不正确。', 409);
        }
        addMeta(versionMap, meta);
      }
    }

    const types = new Set(Array.from(versionMap.values()).map((v) => v.material_type));
    const missing = [];
    if (!PAPER_TYPES.some((t) => types.has(t))) missing.push('论文版本');
    for (const type of REQUIRED_TYPES) if (!types.has(type)) missing.push(TYPE_LABELS[type] || type);
    if (missing.length) {
      throw new AppError('E4002', '批次材料清单不完整，缺少：' + missing.join('、') + '。', 409);
    }

    const batchNo = await dao.nextBatchNo(conn, paperId);
    const newBatchId = await dao.insertBatch(conn, {
      paper_id: paperId, batch_no: batchNo, initiator_person_id: actor.person_id
    });
    await dao.insertSnapshot(conn, {
      batch_id: newBatchId, title: paper.title, abstract: paper.abstract,
      keywords: paper.keywords, venue: paper.venue, doi: paper.doi,
      public_level: paper.public_level, paper_version_id: paperVersionId
    });
    for (const author of paperAuthors) {
      await dao.insertBatchAuthor(conn, {
        batch_id: newBatchId, person_id: author.person_id, author_order: author.author_order,
        is_corresponding: author.is_corresponding ? 1 : 0, author_type: author.author_type,
        affiliation: author.affiliation
      });
    }
    for (const meta of versionMap.values()) {
      await dao.insertBatchMaterial(conn, {
        batch_id: newBatchId, material_id: meta.material_id, version_id: meta.version_id,
        material_type: meta.material_type, version_no: meta.version_no
      });
    }
    for (const run of selectedRuns) {
      await dao.insertBatchExperiment(conn, {
        batch_id: newBatchId, run_id: run.run_id, params_snapshot: run.param_text,
        hw_env_snapshot: run.hw_env, sw_env_snapshot: run.sw_env
      });
    }
    await audienceLog(conn, actor, newBatchId, 'BATCH_CREATE', {
      paper_id: paperId, batch_no: batchNo, version_count: versionMap.size,
      run_count: selectedRuns.length, mode: payload.mode === 'draft' ? 'DRAFT' : 'OPEN'
    });
    await assertReady(conn, newBatchId);
    if (payload.mode !== 'draft') {
      const opened = await dao.openBatch(conn, newBatchId);
      if (opened !== 1) throw new AppError('E4091', '并发冲突：批次状态已变化，请刷新后重试。', 409);
    }
    return newBatchId;
  });
  return getBatchDetail(actor, batchId);
}

async function audienceLog(conn, actor, batchId, action, detail) {
  await audit.insertOperationLog(conn, {
    actorAccountId: actor.account_id, actorPersonId: actor.person_id,
    targetType: 'SUBMISSION_BATCH', targetId: batchId, action, detail
  });
}

async function openDraftBatch(actor, batchId) {
  await db.withTransaction(actor.account_id, async (conn) => {
    const batch = await dao.lockBatch(conn, batchId);
    if (!batch) throw new AppError('E4040', '批次不存在。', 404);
    const full = await loadBatchPaper(conn, batchId);
    if (!access.ownerOf(actor, batchPaperObject(full))) {
      throw new AppError('E4003', '只有论文负责人可以发起确认。', 403);
    }
    if (batch.status !== 'DRAFT') {
      throw new AppError('E4002', '只有 DRAFT 草稿批次可以发起确认。', 409);
    }
    await assertReady(conn, batchId);
    const opened = await dao.openBatch(conn, batchId);
    if (opened !== 1) throw new AppError('E4091', '并发冲突：批次状态已变化，请刷新后重试。', 409);
  });
  return getBatchDetail(actor, batchId);
}

async function deleteDraftBatch(actor, batchId) {
  const result = await db.withTransaction(actor.account_id, async (conn) => {
    const batch = await dao.lockBatch(conn, batchId);
    if (!batch) throw new AppError('E4040', '批次不存在。', 404);
    const full = await loadBatchPaper(conn, batchId);
    if (!access.ownerOf(actor, batchPaperObject(full))) {
      throw new AppError('E4003', '只有论文负责人可以删除草稿批次。', 403);
    }
    if (batch.status !== 'DRAFT') {
      throw new AppError('E4002', '只有 DRAFT 草稿批次可以删除。', 409);
    }
    const confirmations = await dao.countAuthors(conn, batchId);
    const totalConf = await dao.countConfirmations(conn, batchId, 'CONFIRMED');
    if (totalConf > 0) throw new AppError('E4002', '批次已有确认记录，不能删除。', 409);
    await dao.deleteDraftChildren(conn, batchId);
    const deleted = await dao.deleteBatch(conn, batchId);
    if (deleted !== 1) throw new AppError('E4091', '并发冲突：批次状态已变化，请刷新后重试。', 409);
    await audienceLog(conn, actor, batchId, 'BATCH_DELETE', {
      paper_id: batch.paper_id, batch_no: batch.batch_no, author_count: confirmations
    });
    return { deleted: true, batch_id: batchId };
  });
  return result;
}

async function confirmAuthorship(actor, batchId, body) {
  const payload = body || {};
  await db.withTransaction(actor.account_id, async (conn) => {
    const batch = await dao.lockBatch(conn, batchId);
    if (!batch) throw new AppError('E4040', '批次不存在。', 404);
    const author = await dao.getBatchAuthor(conn, batchId, actor.person_id);
    if (!author) throw new AppError('E4003', '只有本批次名单中的作者本人可以确认。', 403);
    if (!CONFIRMABLE_STATUSES.includes(batch.status)) {
      throw new AppError('E4002', '当前批次状态不允许作者确认。', 409);
    }
    const current = await dao.getConfirmation(conn, batchId, actor.person_id);
    if (current && current.status === 'CONFIRMED') return;
    if (batch.status === 'AUTHORS_CONFIRMED') {
      throw new AppError('E4002', '批次已全员确认，不能修改确认状态。', 409);
    }
    const remark = utils.optionalText(payload.remark, '确认意见', 500);
    if (current) await dao.updateConfirmation(conn, batchId, actor.person_id, 'CONFIRMED', remark);
    else await dao.insertConfirmation(conn, batchId, actor.person_id, 'CONFIRMED', remark);
    const totalAuthors = await dao.countAuthors(conn, batchId);
    const confirmed = await dao.countConfirmations(conn, batchId, 'CONFIRMED');
    if (totalAuthors > 0 && confirmed === totalAuthors) {
      await dao.updateBatchStatus(conn, batchId, { status: 'AUTHORS_CONFIRMED' });
    }
  });
  return getBatchDetail(actor, batchId);
}

async function withdrawOwnConfirmation(actor, batchId, body) {
  const payload = body || {};
  await db.withTransaction(actor.account_id, async (conn) => {
    const batch = await dao.lockBatch(conn, batchId);
    if (!batch) throw new AppError('E4040', '批次不存在。', 404);
    const author = await dao.getBatchAuthor(conn, batchId, actor.person_id);
    if (!author) throw new AppError('E4003', '只有本批次名单中的作者本人可以撤回确认。', 403);
    if (!CONFIRMABLE_STATUSES.includes(batch.status)) {
      throw new AppError('E4002', '当前批次状态不允许撤回确认。', 409);
    }
    const current = await dao.getConfirmation(conn, batchId, actor.person_id);
    if (!current || current.status !== 'CONFIRMED') {
      throw new AppError('E4002', '本人尚未确认，无法撤回。', 409);
    }
    const remark = utils.optionalText(payload.remark, '撤回原因', 500) || '本人撤回确认';
    await dao.updateConfirmation(conn, batchId, actor.person_id, 'WITHDRAWN', remark);
    if (batch.status === 'AUTHORS_CONFIRMED') {
      await dao.updateBatchStatus(conn, batchId, { status: 'PENDING_AUTHORS' });
    }
  });
  return getBatchDetail(actor, batchId);
}

async function raiseObjection(actor, batchId, body) {
  const payload = body || {};
  await db.withTransaction(actor.account_id, async (conn) => {
    const batch = await dao.lockBatch(conn, batchId);
    if (!batch) throw new AppError('E4040', '批次不存在。', 404);
    const author = await dao.getBatchAuthor(conn, batchId, actor.person_id);
    if (!author) throw new AppError('E4003', '只有本批次名单中的作者本人可以提出异议。', 403);
    if (!CONFIRMABLE_STATUSES.includes(batch.status)) {
      throw new AppError('E4002', '当前批次状态不允许提出异议。', 409);
    }
    const reason = utils.requiredText(payload.reason, '异议理由', 500);
    const current = await dao.getConfirmation(conn, batchId, actor.person_id);
    if (current) {
      await dao.updateConfirmation(conn, batchId, actor.person_id, 'OBJECTION', reason);
    } else {
      if (batch.status !== 'PENDING_AUTHORS') {
        throw new AppError('E4002', '当前批次状态不允许新增异议记录。', 409);
      }
      await dao.insertConfirmation(conn, batchId, actor.person_id, 'OBJECTION', reason);
    }
    const closeReason = truncateText('作者提出异议：' + reason, 200);
    await dao.updateBatchStatus(conn, batchId, {
      status: 'OBJECTION', closed_at: nowText(), close_reason: closeReason
    });
  });
  return getBatchDetail(actor, batchId);
}

async function submitBatch(actor, batchId) {
  await db.withConnection(actor.account_id, async (conn) => {
    await conn.query(
      'CALL sp_submit_batch_for_review(?, @srhd_out_ok, @srhd_out_code, @srhd_out_message, @srhd_out_submission_id)',
      [batchId]
    );
    const [rows] = await conn.query(
      'SELECT @srhd_out_ok AS ok, @srhd_out_code AS code, @srhd_out_message AS message, ' +
      '@srhd_out_submission_id AS submission_id'
    );
    const out = rows[0] || {};
    if (Number(out.ok) !== 1) {
      throw new AppError(out.code || 'E5000', out.message || '提交送审失败。');
    }
  });
  return getBatchDetail(actor, batchId);
}

async function withdrawBatch(actor, batchId, body) {
  const payload = body || {};
  await db.withTransaction(actor.account_id, async (conn) => {
    const batch = await dao.lockBatch(conn, batchId);
    if (!batch) throw new AppError('E4040', '批次不存在。', 404);
    const full = await loadBatchPaper(conn, batchId);
    if (!access.ownerOf(actor, batchPaperObject(full))) {
      throw new AppError('E4003', '只有论文负责人可以整体撤回批次。', 403);
    }
    if (!['PENDING_AUTHORS', 'AUTHORS_CONFIRMED', 'PENDING_REVIEW'].includes(batch.status)) {
      throw new AppError('E4002', '当前批次状态不允许负责人撤回；进入 IN_REVIEW 后须由管理员退回。', 409);
    }
    const reason = utils.optionalText(payload.reason, '撤回原因', 200) || '论文负责人整体撤回批次';
    await dao.updateBatchStatus(conn, batchId, {
      status: 'WITHDRAWN', closed_at: nowText(), close_reason: reason
    });
  });
  return getBatchDetail(actor, batchId);
}

async function acceptSubmission(actor, batchId) {
  await db.withTransaction(actor.account_id, async (conn) => {
    const batch = await dao.lockBatch(conn, batchId);
    if (!batch) throw new AppError('E4040', '批次不存在。', 404);
    const full = await loadBatchPaper(conn, batchId);
    if (!access.adminOf(actor, full.institute_id)) {
      throw new AppError('E4003', '只有本研究所管理员可以受理送审。', 403);
    }
    if (batch.status !== 'PENDING_REVIEW') {
      throw new AppError('E4002', '只有 PENDING_REVIEW 批次可以受理。', 409);
    }
    const submission = await dao.getSubmissionByBatch(conn, batchId, true);
    if (!submission || submission.status !== 'SUBMITTED') {
      throw new AppError('E4002', '批次没有待受理的送审单。', 409);
    }
    const accepted = await dao.acceptSubmission(conn, submission.submission_id, actor.person_id);
    if (accepted !== 1) throw new AppError('E4091', '并发冲突：请刷新后重试。', 409);
    await dao.updateBatchStatus(conn, batchId, { status: 'IN_REVIEW' });
  });
  return getBatchDetail(actor, batchId);
}

async function decideSubmission(actor, batchId, body) {
  const payload = body || {};
  await db.withTransaction(actor.account_id, async (conn) => {
    const batch = await dao.lockBatch(conn, batchId);
    if (!batch) throw new AppError('E4040', '批次不存在。', 404);
    const full = await loadBatchPaper(conn, batchId);
    if (!access.adminOf(actor, full.institute_id)) {
      throw new AppError('E4003', '只有本研究所管理员可以给出审核结论。', 403);
    }
    if (batch.status !== 'IN_REVIEW') {
      throw new AppError('E4002', '只有 IN_REVIEW 批次可以给出审核结论。', 409);
    }
    const decision = utils.requireEnum(payload.decision, ['APPROVE', 'REJECT'], '审核结论');
    const comment = decision === 'REJECT'
      ? utils.requiredText(payload.comment, '审核意见', 500)
      : utils.optionalText(payload.comment, '审核意见', 500);
    const submission = await dao.getSubmissionByBatch(conn, batchId, true);
    if (!submission || submission.status !== 'ACCEPTED') {
      throw new AppError('E4002', '批次没有已受理的送审单。', 409);
    }
    const decided = await dao.decideSubmission(conn, submission.submission_id, {
      reviewer_person_id: actor.person_id, decision, comment
    });
    if (decided !== 1) throw new AppError('E4091', '并发冲突：请刷新后重试。', 409);
    const newStatus = decision === 'APPROVE' ? 'ARCHIVED' : 'REJECTED';
    const closeReason = decision === 'APPROVE'
      ? truncateText('审核通过归档' + (comment ? '：' + comment : ''), 200)
      : truncateText('审核退回：' + comment, 200);
    await dao.updateBatchStatus(conn, batchId, {
      status: newStatus, closed_at: nowText(), close_reason: closeReason
    });
  });
  return getBatchDetail(actor, batchId);
}

async function remindBatch(actor, batchId) {
  const result = await db.withTransaction(actor.account_id, async (conn) => {
    const batch = await dao.lockBatch(conn, batchId);
    if (!batch) throw new AppError('E4040', '批次不存在。', 404);
    const full = await loadBatchPaper(conn, batchId);
    if (!access.adminOf(actor, full.institute_id)) {
      throw new AppError('E4003', '只有本研究所管理员可以发送提醒。', 403);
    }
    let kind;
    let recipients;
    if (full.status === 'PENDING_AUTHORS') {
      kind = 'CONFIRM';
      const authors = await dao.listBatchAuthors(conn, batchId);
      recipients = authors
        .filter((author) => author.confirmation_status !== 'CONFIRMED')
        .map((author) => ({ person_id: Number(author.person_id), name: author.name }));
    } else if (full.status === 'AUTHORS_CONFIRMED') {
      kind = 'SUBMIT';
      recipients = [{ person_id: Number(full.owner_person_id), name: full.owner_name }];
    } else {
      throw new AppError('E4002', '只有待作者确认或待负责人提交的批次可以发送提醒。', 409);
    }
    if (!recipients.length) {
      throw new AppError('E4002', '当前没有需要提醒的作者。', 409);
    }
    const message = kind === 'CONFIRM'
      ? '管理员提醒您尽快确认第 ' + full.batch_no + ' 批次。'
      : '管理员提醒您尽快提交第 ' + full.batch_no + ' 批次送审。';
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id,
      actorPersonId: actor.person_id,
      targetType: 'SUBMISSION_BATCH',
      targetId: Number(full.batch_id),
      action: 'BATCH_REMIND',
      detail: {
        batch_id: Number(full.batch_id),
        paper_id: Number(full.paper_id),
        batch_no: Number(full.batch_no),
        kind,
        recipient_person_ids: recipients.map((recipient) => recipient.person_id),
        recipient_names: recipients.map((recipient) => recipient.name),
        message
      }
    });
    return {
      batch_id: Number(full.batch_id),
      kind,
      recipient_count: recipients.length,
      recipients,
      message
    };
  });
  return result;
}

async function getBatchDetail(actor, batchId) {
  const full = await dao.getBatchWithPaper(null, batchId);
  if (!full) throw new AppError('E4040', '批次不存在。', 404);
  const paper = batchPaperObject(full);
  const ctx = await papersDao.getPaperContext(null, full.paper_id, actor.person_id);
  const myAuthor = await dao.getBatchAuthor(null, batchId, actor.person_id);
  const isBatchAuthor = Boolean(myAuthor);
  if (!access.canViewBatch(actor, paper, ctx, isBatchAuthor)) {
    throw new AppError('E4003', '无权查看该批次。', 403);
  }
  const isOwner = access.ownerOf(actor, paper);
  const isAdmin = access.adminOf(actor, paper.institute_id);
  const snapshot = await dao.getSnapshot(null, batchId);
  const authors = (await dao.listBatchAuthors(null, batchId)).map((a) => ({
    ...a, confirmation_status: a.confirmation_status || 'PENDING'
  }));
  const materials = (await dao.listBatchMaterials(null, batchId)).map((row) => {
    const { storage_key, ...safe } = row;
    const hasGrant = ctx.grantVersionIds.has(Number(safe.version_id));
    return {
      ...safe, has_active_grant: hasGrant,
      download_allowed: access.canDownloadVersion(actor, paper,
        { version_id: safe.version_id, access_level: safe.access_level, has_active_grant: hasGrant }, ctx)
    };
  });
  const experiments = await dao.listBatchExperiments(null, batchId);
  const results = (await dao.getBatchResults(null, batchId)).map((result) => {
    const hasGrant = ctx.grantVersionIds.has(Number(result.result_version_id));
    return {
      ...result, has_active_grant: hasGrant,
      download_allowed: access.canDownloadVersion(actor, paper,
        { version_id: result.result_version_id, access_level: result.access_level,
          has_active_grant: hasGrant }, ctx)
    };
  });
  const submission = await dao.getSubmissionByBatch(null, batchId, false);
  const confirmation = await dao.getConfirmation(null, batchId, actor.person_id);
  const history = await audit.listConfirmationHistory(null, batchId);
  const logs = await audit.listBatchLogs(null, batchId, submission ? submission.submission_id : null);
  const myStatus = confirmation ? confirmation.status : 'PENDING';
  const status = full.status;
  const permissions = {
    is_owner: isOwner,
    is_admin: isAdmin,
    is_batch_author: isBatchAuthor,
    my_confirmation_status: myStatus,
    can_confirm: isBatchAuthor && status === 'PENDING_AUTHORS' && myStatus !== 'CONFIRMED',
    can_withdraw_own: isBatchAuthor && CONFIRMABLE_STATUSES.includes(status) && myStatus === 'CONFIRMED',
    can_object: isBatchAuthor && CONFIRMABLE_STATUSES.includes(status) && myStatus !== 'OBJECTION',
    can_open: isOwner && status === 'DRAFT',
    can_delete_draft: isOwner && status === 'DRAFT',
    can_submit: isOwner && status === 'AUTHORS_CONFIRMED',
    can_withdraw_batch: isOwner && ['PENDING_AUTHORS', 'AUTHORS_CONFIRMED', 'PENDING_REVIEW'].includes(status),
    can_accept: isAdmin && status === 'PENDING_REVIEW',
    can_decide: isAdmin && status === 'IN_REVIEW',
    can_remind: isAdmin && ['PENDING_AUTHORS', 'AUTHORS_CONFIRMED'].includes(status)
  };
  return {
    batch: full,
    snapshot,
    authors,
    materials,
    experiments,
    results,
    submission,
    confirmation_history: history,
    logs,
    my_confirmation: { status: myStatus, remark: confirmation ? confirmation.remark : null,
      last_action_at: confirmation ? confirmation.last_action_at : null },
    permissions
  };
}

module.exports = {
  PAPER_TYPES, REQUIRED_TYPES, CONFIRMABLE_STATUSES,
  createBatch, openDraftBatch, deleteDraftBatch, confirmAuthorship,
  withdrawOwnConfirmation, raiseObjection, submitBatch, withdrawBatch,
  acceptSubmission, decideSubmission, remindBatch, getBatchDetail
};
