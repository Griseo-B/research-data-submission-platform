'use strict';

const db = require('../db');
const access = require('../access');
const papersDao = require('../dao/papers');
const materialsDao = require('../dao/materials');
const dao = require('../dao/experiments');
const audit = require('../dao/audit');
const { AppError } = require('../errors');
const utils = require('../utils');

function nowText() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
    pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}

async function loadPaperAccess(conn, actor, paperId) {
  const paper = await papersDao.getPaper(conn, paperId);
  if (!paper) throw new AppError('E4040', '论文不存在。', 404);
  const ctx = await papersDao.getPaperContext(conn, paperId, actor.person_id);
  if (!access.canSeePaper(actor, paper, ctx)) {
    throw new AppError('E4003', '无权访问该论文。', 403);
  }
  return { paper, ctx };
}

async function assertManage(conn, actor, paper) {
  const ctx = await papersDao.getPaperContext(conn, paper.paper_id, actor.person_id);
  if (!access.canManageExperiments(actor, paper, ctx)) {
    throw new AppError('E4003', '只有论文负责人或获授权的维护成员可以登记实验。', 403);
  }
  return ctx;
}

async function buildExperimentData(conn, paperId) {
  const experiments = await dao.listExperiments(conn, paperId);
  const runs = await dao.listRunsForPaper(conn, paperId);
  const results = await dao.listResultsForPaper(conn, paperId);
  const resultsByRun = new Map();
  for (const result of results) {
    const key = Number(result.run_id);
    if (!resultsByRun.has(key)) resultsByRun.set(key, []);
    const { storage_key, ...safe } = result;
    resultsByRun.get(key).push(safe);
  }
  const runsByExp = new Map();
  for (const run of runs) {
    const key = Number(run.experiment_id);
    if (!runsByExp.has(key)) runsByExp.set(key, []);
    runsByExp.get(key).push({ ...run, results: resultsByRun.get(Number(run.run_id)) || [] });
  }
  return experiments.map((exp) => ({ ...exp, runs: runsByExp.get(Number(exp.experiment_id)) || [] }));
}

async function listExperiments(actor, paperId) {
  const conn = null;
  const { paper, ctx } = await loadPaperAccess(conn, actor, paperId);
  if (!access.paperAudience(actor, paper, ctx) && !access.canManageExperiments(actor, paper, ctx)) {
    throw new AppError('E4003', '当前账号仅获授权访问指定材料版本，无权查看实验信息。', 403);
  }
  return buildExperimentData(conn, paperId);
}

async function validateVersion(conn, versionId, expectedType, paperId) {
  if (versionId === null || versionId === undefined) return null;
  const meta = await materialsDao.getVersionMeta(conn, versionId);
  if (!meta) throw new AppError('E4004', '实验引用的材料版本不存在。', 409);
  if (Number(meta.paper_id) !== Number(paperId)) {
    throw new AppError('E4004', '实验引用的材料版本不属于本论文。', 409);
  }
  if (meta.material_type !== expectedType) {
    throw new AppError('E4004', '实验引用的版本类型不正确，应为 ' + expectedType + '。', 409);
  }
  return meta;
}

async function createExperiment(actor, paperId, body) {
  return db.withTransaction(actor.account_id, async (conn) => {
    const paper = await papersDao.lockPaper(conn, paperId);
    if (!paper) throw new AppError('E4040', '论文不存在。', 404);
    await assertManage(conn, actor, paper);
    const data = {
      paper_id: paperId,
      title: utils.requiredText(body.title, '实验名称', 200),
      purpose: utils.optionalText(body.purpose, '实验目的', 5000),
      plan: utils.optionalText(body.plan, '实验方案', 5000),
      metrics: utils.optionalText(body.metrics, '评价指标', 500),
      created_by_person_id: actor.person_id
    };
    if (!data.purpose) throw new AppError('E4000', '实验目的不能为空。', 400);
    const id = await dao.insertExperiment(conn, data);
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'EXPERIMENT', targetId: id, action: 'EXPERIMENT_CREATE',
      detail: { paper_id: paperId, title: data.title }
    });
    return { experiment_id: id, ...data };
  });
}

async function createRun(actor, paperId, experimentId, body) {
  return db.withTransaction(actor.account_id, async (conn) => {
    const paper = await papersDao.lockPaper(conn, paperId);
    if (!paper) throw new AppError('E4040', '论文不存在。', 404);
    await assertManage(conn, actor, paper);
    const exp = await dao.getExperiment(conn, experimentId);
    if (!exp || Number(exp.paper_id) !== Number(paperId)) {
      throw new AppError('E4040', '实验任务不存在或不属于该论文。', 404);
    }
    const codeId = body.code_version_id ? utils.parseId(body.code_version_id, '代码版本') : null;
    const dataId = body.data_version_id ? utils.parseId(body.data_version_id, '数据版本') : null;
    const logId = body.log_version_id ? utils.parseId(body.log_version_id, '日志版本') : null;
    if (!codeId) throw new AppError('E4000', '必须选择实验实际使用的代码版本。', 400);
    if (!dataId) throw new AppError('E4000', '必须选择实验实际使用的数据版本。', 400);
    if (!logId) throw new AppError('E4000', '必须选择实验实际使用的日志版本。', 400);
    await validateVersion(conn, codeId, 'CODE', paperId);
    await validateVersion(conn, dataId, 'RAW_DATA', paperId);
    await validateVersion(conn, logId, 'LOG', paperId);

    const paramText = utils.requiredText(body.param_text, '运行参数', 5000);
    const hwEnv = utils.requiredText(body.hw_env, '硬件环境', 300);
    const swEnv = utils.requiredText(body.sw_env, '软件环境', 300);
    const startedAt = body.started_at ? utils.toDateTime(body.started_at, '开始时间') : nowText();
    const endedAt = body.ended_at ? utils.toDateTime(body.ended_at, '结束时间') : null;
    let runStatus = body.run_status ? utils.requireEnum(body.run_status, ['RUNNING', 'SUCCESS', 'FAILED'], '运行状态')
      : (endedAt ? 'SUCCESS' : 'RUNNING');
    if (runStatus === 'RUNNING' && endedAt) {
      throw new AppError('E4000', '运行中的实验不能填写结束时间。', 400);
    }
    if (runStatus !== 'RUNNING' && !endedAt) {
      throw new AppError('E4000', '已结束的实验必须填写结束时间。', 400);
    }
    if (endedAt && endedAt < startedAt) {
      throw new AppError('E4000', '结束时间不能早于开始时间。', 400);
    }
    const data = {
      experiment_id: experimentId, code_version_id: codeId, data_version_id: dataId,
      log_version_id: logId, param_text: paramText, hw_env: hwEnv, sw_env: swEnv,
      started_at: startedAt, ended_at: endedAt, run_status: runStatus,
      operator_person_id: actor.person_id
    };
    const runId = await dao.insertRun(conn, data);
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'EXPERIMENT_RUN', targetId: runId, action: 'EXPERIMENT_RUN_CREATE',
      detail: { paper_id: paperId, experiment_id: experimentId, code_version_id: codeId,
        data_version_id: dataId, log_version_id: logId, run_status: runStatus }
    });
    return { run_id: runId, ...data };
  });
}

async function createResult(actor, paperId, runId, body) {
  return db.withTransaction(actor.account_id, async (conn) => {
    const paper = await papersDao.lockPaper(conn, paperId);
    if (!paper) throw new AppError('E4040', '论文不存在。', 404);
    await assertManage(conn, actor, paper);
    const run = await dao.getRun(conn, runId);
    if (!run || Number(run.paper_id) !== Number(paperId)) {
      throw new AppError('E4040', '实验运行不存在或不属于该论文。', 404);
    }
    const resultVersionId = utils.parseId(body.result_version_id, '结果文件版本');
    await validateVersion(conn, resultVersionId, 'RESULT', paperId);
    if (await dao.getResultByRunAndVersion(conn, runId, resultVersionId)) {
      throw new AppError('E4002', '该运行已登记过这个结果版本。', 409);
    }
    const data = {
      run_id: runId,
      result_version_id: resultVersionId,
      metric_summary: utils.optionalText(body.metric_summary, '指标摘要', 300),
      figure_no: utils.optionalText(body.figure_no, '图表编号', 50),
      conclusion: utils.optionalText(body.conclusion, '结论', 500)
    };
    if (!data.conclusion) throw new AppError('E4000', '结果结论不能为空。', 400);
    const id = await dao.insertResult(conn, data);
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'EXPERIMENT_RESULT', targetId: id, action: 'EXPERIMENT_RESULT_CREATE',
      detail: { paper_id: paperId, run_id: runId, result_version_id: resultVersionId, figure_no: data.figure_no }
    });
    return { result_id: id, ...data };
  });
}

module.exports = {
  buildExperimentData, loadPaperAccess, validateVersion, listExperiments,
  createExperiment, createRun, createResult
};
