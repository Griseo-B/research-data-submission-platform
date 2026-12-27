'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');

const config = require('../app/config');
const db = require('../app/db');
const { createApp } = require('../app/app');
const { resetDatabase } = require('../scripts/reset-db');

const DEMO_PASSWORD = 'Srhd#2026';
const testResults = [];

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function listen(app) {
  return new Promise(function(resolve, reject) {
    const server = app.listen(0, '127.0.0.1', function() { resolve(server); });
    server.once('error', reject);
  });
}

class Client {
  constructor(baseUrl, loginName) {
    this.baseUrl = baseUrl;
    this.loginName = loginName;
    this.cookie = '';
  }

  updateCookie(response) {
    const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
    for (const raw of cookies) {
      const first = raw.split(';')[0];
      if (first.indexOf(config.cookieName + '=') === 0) {
        const value = first.slice(config.cookieName.length + 1);
        this.cookie = value ? first : '';
      }
    }
  }

  async request(method, pathname, body) {
    const headers = { Accept: 'application/json, text/plain, */*' };
    if (this.cookie) headers.Cookie = this.cookie;
    const options = { method, headers, redirect: 'manual' };
    if (body !== undefined && method !== 'GET' && method !== 'HEAD') {
      if (body instanceof FormData) {
        options.body = body;
      } else {
        headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(body);
      }
    }
    const response = await fetch(this.baseUrl + pathname, options);
    this.updateCookie(response);
    const buffer = Buffer.from(await response.arrayBuffer());
    const text = buffer.toString('utf8');
    let json = null;
    if (text) {
      try { json = JSON.parse(text); } catch (err) { json = null; }
    }
    return { status: response.status, headers: response.headers, body: json, text, buffer, method, pathname };
  }

  get(pathname) { return this.request('GET', pathname); }
  post(pathname, body) { return this.request('POST', pathname, body); }
  put(pathname, body) { return this.request('PUT', pathname, body); }
  delete(pathname, body) { return this.request('DELETE', pathname, body); }

  async login() {
    const response = await this.post('/api/auth/login', { login_name: this.loginName, password: DEMO_PASSWORD });
    if (response.status !== 200 || !response.body || response.body.ok !== true) {
      throw new Error('账号 ' + this.loginName + ' 登录失败：HTTP ' + response.status + ' ' + response.text.slice(0, 400));
    }
    return response.body.data;
  }

  download(versionId) {
    return this.request('GET', '/api/versions/' + versionId + '/download');
  }
}

function expectedStatusForCode(code) {
  if (code.indexOf('E401') === 0) return 401;
  if (code === 'E4003' || code === 'E4005') return 403;
  if (code === 'E4040') return 404;
  if (code === 'E4000') return 400;
  if (code === 'E5000') return 500;
  return 409;
}

function expectOk(response, expectedStatus, label) {
  if (response.status !== expectedStatus) {
    throw new Error(label + '：期望 HTTP ' + expectedStatus + '，实际 HTTP ' + response.status + '，响应 ' + response.text.slice(0, 600));
  }
  if (!response.body || response.body.ok !== true) {
    throw new Error(label + '：响应不是成功结构，响应 ' + response.text.slice(0, 600));
  }
  return response.body.data;
}

function expectError(response, code, label, messageIncludes) {
  const expectedStatus = expectedStatusForCode(code);
  if (response.status !== expectedStatus) {
    throw new Error(label + '：期望 HTTP ' + expectedStatus + ' / ' + code + '，实际 HTTP ' + response.status + '，响应 ' + response.text.slice(0, 600));
  }
  if (!response.body || response.body.ok !== false || !response.body.error) {
    throw new Error(label + '：响应不是错误结构，响应 ' + response.text.slice(0, 600));
  }
  const actual = response.body.error;
  if (actual.code !== code) {
    throw new Error(label + '：期望错误码 ' + code + '，实际 ' + actual.code + '（' + actual.message + '）');
  }
  if (messageIncludes && String(actual.message || '').indexOf(messageIncludes) < 0) {
    throw new Error(label + '：错误消息应包含“' + messageIncludes + '”，实际“' + actual.message + '”');
  }
  return actual;
}

function expectErrorCodes(response, codes, label, messageIncludes) {
  const actualCode = response.body && response.body.error ? response.body.error.code : null;
  if (!actualCode || codes.indexOf(actualCode) < 0) {
    throw new Error(label + '：期望错误码之一 ' + codes.join('/') + '，实际 ' + actualCode + '，响应 ' + response.text.slice(0, 600));
  }
  return expectError(response, actualCode, label, messageIncludes);
}

async function getBatch(client, batchId) {
  return expectOk(await client.get('/api/batches/' + batchId), 200, '读取批次 ' + batchId);
}

function versionIds(detail) {
  return detail.materials.map(function(m) { return Number(m.version_id); }).sort(function(a, b) { return a - b; });
}

function confirmedCount(detail) {
  return detail.authors.filter(function(a) { return a.confirmation_status === 'CONFIRMED'; }).length;
}

function snapshotAuthors(detail) {
  return detail.authors.map(function(a) {
    return {
      person_id: Number(a.person_id),
      author_order: Number(a.author_order),
      is_corresponding: Number(a.is_corresponding),
      confirmation_status: a.confirmation_status
    };
  });
}

function localDateAfterDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

async function waitForMarker(root, kind, batchId, timeoutMs) {
  const started = Date.now();
  const limit = timeoutMs || 5000;
  while (Date.now() - started < limit) {
    const [rows] = await root.query('SELECT COUNT(*) AS n FROM test_race_marker WHERE kind = ? AND batch_id = ?', [kind, batchId]);
    if (Number(rows[0].n) > 0) return;
    await new Promise(function(resolve) { setTimeout(resolve, 20); });
  }
  throw new Error('等待并发标记超时：' + kind + ' / batch ' + batchId);
}

async function check(name, fn) {
  try {
    const detail = await fn();
    testResults.push({ name, ok: true, detail });
    console.log('[PASS] ' + name + (detail ? ' — ' + detail : ''));
  } catch (err) {
    testResults.push({ name, ok: false, error: err });
    console.log('[FAIL] ' + name);
    console.log(String(err && err.stack ? err.stack : err));
  }
}

async function main() {
  console.log('============================================================');
  console.log(' 数据库系统概论大作业：自动化验收测试');
  console.log(' 测试范围：主流程、权限越权、重复操作、并发、事务回滚、版本级授权');
  console.log('============================================================');
  console.log('重置测试数据库并生成种子文件……');
  await resetDatabase();

  const app = createApp();
  const server = await listen(app);
  const baseUrl = 'http://127.0.0.1:' + server.address().port;
  console.log('测试 HTTP 服务：' + baseUrl);

  const root = await mysql.createConnection({
    host: config.adminDb.host,
    port: config.adminDb.port,
    user: config.adminDb.user,
    password: config.adminDb.password,
    database: config.db.database,
    charset: 'utf8mb4',
    dateStrings: true
  });

  let batch2Id = null;
  let batch3Id = null;
  let readmeVersionId = null;
  let rawV3VersionId = null;
  let rawV3Sha = null;
  let batch1SubmissionId = null;
  let batch2SubmissionId = null;
  let batch1RejectedSnapshot = null;
  let batch1RejectedVersionIds = null;
  let batch1RejectedAuthors = null;
  let batch1RejectedHistoryCount = 0;
  let batch2InitialVersionIds = null;
  let rawV2RequestId = null;
  let rawV2GrantId = null;

  try {
    const admin = new Client(baseUrl, 'admin');
    const owner = new Client(baseUrl, 'limingyuan');
    const zhang = new Client(baseUrl, 'zhangqian');
    const chenhao = new Client(baseUrl, 'chenhao');
    const zhou = new Client(baseUrl, 'zhouwenbin');
    const wang = new Client(baseUrl, 'wangxiao');
    const liu = new Client(baseUrl, 'liuqiang');
    const clients = [admin, owner, zhang, chenhao, zhou, wang, liu];
    for (const client of clients) await client.login();
    console.log('7 个演示账号登录成功。\n');

    await check('00 初始种子数据', async function() {
      const d = await getBatch(owner, 1);
      assert.equal(d.batch.status, 'PENDING_AUTHORS');
      assert.equal(Number(d.snapshot.paper_version_id), 1);
      assert.equal(d.materials.length, 8);
      assert.equal(d.authors.length, 4);
      assert.equal(confirmedCount(d), 3);
      const zhouRow = d.authors.find(function(a) { return Number(a.person_id) === 5; });
      assert.ok(zhouRow);
      assert.equal(zhouRow.confirmation_status, 'PENDING');
      assert.ok(!d.submission, '初始批次不应存在送审单');
      return 'batch1=PENDING_AUTHORS，作者4、已确认3、未确认周文彬，快照论文版本1，材料8项';
    });

    await check('A1 未全员确认时负责人提交送审被拒', async function() {
      const response = await owner.post('/api/batches/1/submit');
      const err = expectError(response, 'E4001', '未全员确认提交送审', '还有 1 位作者未确认');
      const d = await getBatch(owner, 1);
      assert.equal(d.batch.status, 'PENDING_AUTHORS');
      assert.ok(!d.submission);
      return err.code + '：' + err.message;
    });

    await check('A2 未送审时管理员可查看并发送提醒，不能受理/审核/确认', async function() {
      expectOk(await admin.get('/api/batches/1'), 200, '管理员查看批次');
      const acceptRes = await admin.post('/api/batches/1/accept');
      const acceptErr = expectError(acceptRes, 'E4002', '未送审管理员受理');
      const decideRes = await admin.post('/api/batches/1/decide', { decision: 'APPROVE' });
      const decideErr = expectError(decideRes, 'E4002', '未送审管理员审核');
      const ownerAcceptRes = await owner.post('/api/batches/1/accept');
      const ownerAcceptErr = expectError(ownerAcceptRes, 'E4003', '负责人受理送审');
      const ownerDecideRes = await owner.post('/api/batches/1/decide', { decision: 'APPROVE' });
      const ownerDecideErr = expectError(ownerDecideRes, 'E4003', '负责人审核送审');
      const adminConfirmRes = await admin.post('/api/batches/1/confirm', { remark: '管理员尝试确认' });
      const adminConfirmErr = expectError(adminConfirmRes, 'E4003', '管理员确认作者');
      const remind = expectOk(await admin.post('/api/batches/1/remind'), 200, '管理员发送作者确认提醒');
      assert.equal(remind.kind, 'CONFIRM');
      assert.equal(remind.recipient_count, 1);
      const zhouTodo = expectOk(await zhou.get('/api/todo'), 200, '未确认作者查看提醒待办');
      assert.ok((zhouTodo.reminders || []).some(function(r) { return Number(r.batch_id) === 1 && r.kind === 'CONFIRM'; }),
        '周文彬应看到管理员确认提醒');
      const ownerTodo = expectOk(await owner.get('/api/todo'), 200, '已确认作者查看待办');
      assert.ok(!(ownerTodo.reminders || []).some(function(r) { return Number(r.batch_id) === 1; }),
        '已确认作者不应看到本人已完成事项的提醒');
      const adminBatch = expectOk(await admin.get('/api/batches/1'), 200, '管理员查看批次提醒日志');
      assert.ok((adminBatch.logs || []).some(function(l) { return l.action === 'BATCH_REMIND'; }),
        '批次日志应包含管理员提醒记录');
      const ownerRemindErr = expectError(await owner.post('/api/batches/1/remind'), 'E4003', '负责人发送提醒');
      const d = await getBatch(owner, 1);
      assert.equal(d.batch.status, 'PENDING_AUTHORS');
      assert.equal(confirmedCount(d), 3);
      return '受理/审核返回 ' + acceptErr.code + '/' + decideErr.code + '，负责人受理/审核 ' + ownerAcceptErr.code + '/' + ownerDecideErr.code +
        '，管理员确认 ' + adminConfirmErr.code + '，管理员提醒 ' + remind.recipient_count + ' 人且周文彬待办可见，负责人提醒 ' + ownerRemindErr.code;
    });

    await check('A3 非名单人员携带他人 person_id 也不能代确认', async function() {
      const wangRes = await wang.post('/api/batches/1/confirm', { person_id: 5, remark: '尝试代周文彬确认' });
      const wangErr = expectError(wangRes, 'E4003', '数据使用者代确认');
      const liuRes = await liu.post('/api/batches/1/confirm', { person_id: 5, remark: '维护成员尝试代确认' });
      const liuErr = expectError(liuRes, 'E4003', '维护成员代确认');
      const adminRes = await admin.post('/api/batches/1/confirm', { person_id: 5 });
      const adminErr = expectError(adminRes, 'E4003', '管理员代确认');
      const d = await getBatch(owner, 1);
      assert.equal(confirmedCount(d), 3);
      const zhouRow = d.authors.find(function(a) { return Number(a.person_id) === 5; });
      assert.equal(zhouRow.confirmation_status, 'PENDING');
      return '王晓/刘强/赵敏均被拒：' + wangErr.code + '/' + liuErr.code + '/' + adminErr.code + '，确认仍为3/4，周文彬仍PENDING';
    });

    await check('A4 空作者名单不能建立批次或通过作者确认', async function() {
      const created = expectOk(await chenhao.post('/api/papers', {
        title: '空作者名单校验论文',
        abstract: '用于验证空作者名单无法进入汇交流程。',
        public_level: 'PRIVATE'
      }), 201, '创建空作者名单论文');
      const paperId = Number(created.paper.paper_id);
      const batchRes = await chenhao.post('/api/papers/' + paperId + '/batches', { mode: 'open' });
      const batchErr = expectError(batchRes, 'E4001', '空作者创建批次', '作者名单为空');
      const authorsRes = await chenhao.put('/api/papers/' + paperId + '/authors', { authors: [] });
      const authorsErr = expectError(authorsRes, 'E4001', '设置空作者名单', '作者名单不能为空');
      const detail = expectOk(await chenhao.get('/api/papers/' + paperId), 200, '查看空作者论文');
      assert.equal(detail.authors.length, 0);
      assert.equal(detail.batches.length, 0);
      return 'paper ' + paperId + '：建批次 ' + batchErr.code + '、空名单 ' + authorsErr.code + '，未生成批次';
    });

    await check('C1 角色边界与跨项目访问控制', async function() {
      const wangAdminRes = await wang.get('/api/admin/persons');
      const wangAdminErr = expectError(wangAdminRes, 'E4003', '数据使用者访问管理接口');
      const ownerAdminRes = await owner.get('/api/admin/persons');
      const ownerAdminErr = expectError(ownerAdminRes, 'E4003', '负责人访问管理接口');
      const ownerAuditRes = await owner.get('/api/admin/audit');
      const ownerAuditErr = expectError(ownerAuditRes, 'E4003', '负责人访问审计接口');
      const liuBatchRes = await liu.post('/api/papers/2/batches', { mode: 'draft' });
      const liuBatchErr = expectError(liuBatchRes, 'E4003', '维护成员创建批次');
      const crossPaperRes = await wang.get('/api/papers/2');
      const crossPaperErr = expectError(crossPaperRes, 'E4003', '跨项目查看论文');
      const crossFileRes = await wang.download(12);
      const crossFileErr = expectError(crossFileRes, 'E4003', '跨项目下载材料');
      return '管理接口 ' + wangAdminErr.code + '/' + ownerAdminErr.code + '，审计 ' + ownerAuditErr.code + '，非负责人建批次 ' + liuBatchErr.code + '，跨项目论文/文件 ' + crossPaperErr.code + '/' + crossFileErr.code;
    });

    await check('B1 活跃批次冻结论文信息与作者名单', async function() {
      const before = expectOk(await owner.get('/api/papers/1'), 200, '读取论文1');
      const authors = [
        { person_id: 2, author_order: 1, is_corresponding: 1, affiliation: '科研数据汇交示范研究所' },
        { person_id: 3, author_order: 2, is_corresponding: 0, affiliation: '科研数据汇交示范研究所' },
        { person_id: 4, author_order: 3, is_corresponding: 0, affiliation: '科研数据汇交示范研究所' },
        { person_id: 5, author_order: 4, is_corresponding: 0, affiliation: '外部合作单位' }
      ];
      const authorRes = await owner.put('/api/papers/1/authors', { authors: authors });
      const authorErr = expectError(authorRes, 'E4002', '活跃批次修改作者名单');
      const paperRes = await owner.put('/api/papers/1', { title: '批次进行中尝试修改标题' });
      const paperErr = expectError(paperRes, 'E4002', '活跃批次修改论文信息');
      const after = expectOk(await owner.get('/api/papers/1'), 200, '再次读取论文1');
      assert.equal(after.paper.title, before.paper.title);
      assert.equal(after.authors.length, 4);
      const d = await getBatch(owner, 1);
      assert.equal(d.authors.length, 4);
      assert.equal(d.materials.length, 8);
      assert.equal(Number(d.batch.batch_no), 1);
      return '作者修改 ' + authorErr.code + '、论文修改 ' + paperErr.code + '，标题与名单保持不变（4作者/8材料）';
    });

    await check('D1 重复确认不产生重复有效确认记录和确认历史', async function() {
      const before = await getBatch(owner, 1);
      const beforeHistory = before.confirmation_history.length;
      const response = await owner.post('/api/batches/1/confirm', { remark: '重复确认幂等测试' });
      expectOk(response, 200, '重复确认');
      const after = await getBatch(owner, 1);
      assert.equal(after.confirmation_history.length, beforeHistory);
      assert.equal(confirmedCount(after), 3);
      return '确认历史 ' + beforeHistory + ' → ' + after.confirmation_history.length + '，确认人数仍为3/4';
    });

    await check('主流程1 最后一位作者确认后进入 AUTHORS_CONFIRMED', async function() {
      const response = await zhou.post('/api/batches/1/confirm', { remark: '已阅读并确认本批次论文与材料版本' });
      const detail = expectOk(response, 200, '周文彬确认');
      assert.equal(detail.batch.status, 'AUTHORS_CONFIRMED');
      assert.equal(confirmedCount(detail), 4);
      assert.equal(detail.authors.length, 4);
      assert.equal(detail.confirmation_history.length, 4);
      return 'batch1=AUTHORS_CONFIRMED，4/4 已确认，确认历史4条';
    });

    await check('主流程2 负责人提交送审、管理员受理', async function() {
      const submitDetail = expectOk(await owner.post('/api/batches/1/submit'), 200, '负责人提交送审');
      assert.equal(submitDetail.batch.status, 'PENDING_REVIEW');
      assert.ok(submitDetail.submission);
      assert.equal(submitDetail.submission.status, 'SUBMITTED');
      batch1SubmissionId = Number(submitDetail.submission.submission_id);
      const acceptDetail = expectOk(await admin.post('/api/batches/1/accept'), 200, '管理员受理送审');
      assert.equal(acceptDetail.batch.status, 'IN_REVIEW');
      assert.equal(acceptDetail.submission.status, 'ACCEPTED');
      assert.equal(Number(acceptDetail.submission.accepted_by_person_id), 1);
      return 'submission ' + batch1SubmissionId + '：SUBMITTED→ACCEPTED，batch1 PENDING_REVIEW→IN_REVIEW';
    });

    await check('主流程3 管理员因环境信息不足退回；REJECT 必须填写意见', async function() {
      const noCommentRes = await admin.post('/api/batches/1/decide', { decision: 'REJECT' });
      const noCommentErr = expectError(noCommentRes, 'E4000', '退回不填意见');
      const still = await getBatch(admin, 1);
      assert.equal(still.batch.status, 'IN_REVIEW');
      const comment = '实验运行环境说明已填写，但缺少关键软件版本（PyTorch、CUDA）等必要信息，请补充后重新提交。';
      const detail = expectOk(await admin.post('/api/batches/1/decide', { decision: 'REJECT', comment: comment }), 200, '管理员退回');
      assert.equal(detail.batch.status, 'REJECTED');
      assert.equal(detail.submission.status, 'DECIDED');
      assert.equal(detail.submission.decision, 'REJECT');
      assert.ok(detail.batch.closed_at);
      assert.equal(detail.batch.close_reason.indexOf('审核退回'), 0);
      batch1RejectedSnapshot = detail.snapshot;
      batch1RejectedVersionIds = versionIds(detail);
      batch1RejectedAuthors = snapshotAuthors(detail);
      batch1RejectedHistoryCount = detail.confirmation_history.length;
      assert.equal(confirmedCount(detail), 4);
      assert.equal(detail.materials.length, 8);
      return noCommentErr.code + '（退回必须填意见）；退回后 batch1=REJECTED，submission=DECIDED/REJECT，快照与8项材料保留';
    });

    await check('主流程4 负责人上传实验环境说明新版本（README V2）', async function() {
      const demoPath = path.join(config.root, 'demo-files', 'README-env-v2.txt');
      assert.ok(fs.existsSync(demoPath), '缺少演示环境说明文件 ' + demoPath);
      const fileBuffer = fs.readFileSync(demoPath);
      const form = new FormData();
      form.append('change_note', '补充完整软件版本：PyTorch 2.2.1 / CUDA 12.1 / GPU 型号');
      form.append('access_level', 'PUBLIC');
      form.append('file', new Blob([fileBuffer], { type: 'text/plain' }), 'README-env-v2.txt');
      const response = await owner.post('/api/materials/8/versions', form);
      const data = expectOk(response, 201, '上传README V2');
      readmeVersionId = Number(data.version_id);
      assert.equal(Number(data.version_no), 2);
      assert.equal(data.file_name, 'README-env-v2.txt');
      assert.equal(data.access_level, 'PUBLIC');
      assert.equal(data.sha256, sha256(fileBuffer));
      const [auditRows] = await root.query("SELECT COUNT(*) AS n FROM operation_log WHERE target_type = 'MATERIAL_VERSION' AND target_id = ? AND action = 'MATERIAL_VERSION_CREATE'", [readmeVersionId]);
      assert.ok(Number(auditRows[0].n) >= 1, '材料新版本应有审计记录');
      return 'material 8 V2 → version ' + readmeVersionId + '，SHA-256 与上传文件一致，已生成 MATERIAL_VERSION_CREATE 审计';
    });

    await check('主流程5 新建第二批次并冻结当前论文、作者和材料版本', async function() {
      const detail = expectOk(await owner.post('/api/papers/1/batches', { mode: 'open' }), 201, '创建第二批次');
      batch2Id = Number(detail.batch.batch_id);
      assert.ok(batch2Id > 1);
      assert.equal(detail.batch.status, 'PENDING_AUTHORS');
      assert.equal(Number(detail.batch.batch_no), 2);
      assert.equal(detail.authors.length, 4);
      assert.equal(Number(detail.snapshot.paper_version_id), 1);
      assert.equal(detail.snapshot.public_level, 'INSTITUTE');
      batch2InitialVersionIds = versionIds(detail);
      assert.ok(batch2InitialVersionIds.indexOf(readmeVersionId) >= 0, '批次2应包含README V2');
      assert.ok(batch2InitialVersionIds.indexOf(9) >= 0, '批次2应包含代码V2');
      assert.ok(batch2InitialVersionIds.indexOf(10) >= 0, '批次2应包含原始数据V2');
      assert.ok(batch2InitialVersionIds.indexOf(2) >= 0, '批次2应包含运行实际使用的代码V1');
      assert.ok(batch2InitialVersionIds.indexOf(3) >= 0, '批次2应包含运行实际使用的数据V1');
      assert.equal(detail.materials.length, 10);
      assert.ok(!detail.submission);
      const old = await getBatch(owner, 1);
      assert.equal(old.batch.status, 'REJECTED');
      assert.equal(old.materials.length, 8);
      assert.equal(versionIds(old).indexOf(readmeVersionId), -1, '旧批次不应出现README V2');
      return 'batch2=' + batch2Id + '，PENDING_AUTHORS，作者4，材料版本 ' + batch2InitialVersionIds.join(',') + '；batch1 仍保留8项旧材料';
    });

    await check('主流程6 第二批次全部作者重新确认', async function() {
      const sequence = [
        { client: owner, name: '李明远' },
        { client: zhang, name: '张倩' },
        { client: chenhao, name: '陈浩' }
      ];
      let detail = null;
      for (let i = 0; i < sequence.length; i++) {
        detail = expectOk(await sequence[i].client.post('/api/batches/' + batch2Id + '/confirm', { remark: '批次2重新确认' }), 200, sequence[i].name + '确认批次2');
        assert.equal(detail.batch.status, 'PENDING_AUTHORS');
        assert.equal(confirmedCount(detail), i + 1);
      }
      detail = expectOk(await zhou.post('/api/batches/' + batch2Id + '/confirm', { remark: '批次2重新确认' }), 200, '周文彬确认批次2');
      assert.equal(detail.batch.status, 'AUTHORS_CONFIRMED');
      assert.equal(confirmedCount(detail), 4);
      assert.equal(detail.confirmation_history.length, 4);
      return '批次2 重新确认：4/4，历史4条，状态 AUTHORS_CONFIRMED';
    });

    await check('B2 活跃批次期间新增材料版本不自动进入当前批次', async function() {
      const content = ['sample_id,metric', 'S3,0.31', 'S4,0.42', ''].join(String.fromCharCode(10));
      const buffer = Buffer.from(content, 'utf8');
      const form = new FormData();
      form.append('change_note', '补充原始数据V3，验证新版本不自动进入已冻结批次');
      form.append('access_level', 'RESTRICTED');
      form.append('file', new Blob([buffer], { type: 'text/csv' }), 'raw-data-v3.csv');
      const response = await owner.post('/api/materials/3/versions', form);
      const data = expectOk(response, 201, '上传原始数据V3');
      rawV3VersionId = Number(data.version_id);
      rawV3Sha = data.sha256;
      assert.equal(Number(data.version_no), 3);
      assert.equal(rawV3Sha, sha256(buffer));
      const active = await getBatch(owner, batch2Id);
      assert.equal(versionIds(active).indexOf(rawV3VersionId), -1, '当前批次不应自动包含V3');
      assert.equal(active.materials.length, 10);
      assert.deepEqual(versionIds(active), batch2InitialVersionIds);
      const old = await getBatch(owner, 1);
      assert.equal(versionIds(old).indexOf(rawV3VersionId), -1);
      assert.equal(old.materials.length, 8);
      return '原始数据V3 → version ' + rawV3VersionId + '（RESTRICTED），batch2 仍为10项，batch1 仍为8项';
    });

    await check('F 提交事务中途失败后状态与业务记录完整回滚', async function() {
      await root.query('DROP TRIGGER IF EXISTS trg_test_fail_submission_insert');
      await root.query("CREATE TRIGGER trg_test_fail_submission_insert BEFORE INSERT ON submission FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TEST_INJECTED_SUBMISSION_FAILURE'");
      try {
        const response = await owner.post('/api/batches/' + batch2Id + '/submit');
        const err = expectError(response, 'E5000', '事务失败提交', '提交送审事务失败');
        assert.equal(response.status, 500);
        const detail = await getBatch(owner, batch2Id);
        assert.equal(detail.batch.status, 'AUTHORS_CONFIRMED');
        assert.ok(!detail.submission, '事务失败后不应留下送审单');
        const [rows] = await root.query('SELECT COUNT(*) AS n FROM submission WHERE batch_id = ?', [batch2Id]);
        assert.equal(Number(rows[0].n), 0);
        return err.code + '：' + err.message + '；batch2 仍 AUTHORS_CONFIRMED，submission 计数0';
      } finally {
        await root.query('DROP TRIGGER IF EXISTS trg_test_fail_submission_insert').catch(function() {});
      }
    });

    await check('E1 撤回确认先完成时提交送审被拒', async function() {
      await root.query('DROP TABLE IF EXISTS test_race_marker');
      await root.query('CREATE TABLE test_race_marker (id INT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(30) NOT NULL, batch_id BIGINT UNSIGNED NOT NULL) ENGINE=MyISAM');
      await root.query('DROP TRIGGER IF EXISTS trg_test_e_delay_confirm_update');
      await root.query("CREATE TRIGGER trg_test_e_delay_confirm_update BEFORE UPDATE ON author_confirmation FOR EACH ROW BEGIN INSERT INTO test_race_marker(kind, batch_id) VALUES ('withdraw', NEW.batch_id); DO SLEEP(1.0); END");
      let withdrawPromise = null;
      let submitPromise = null;
      let withdrawRes = null;
      let submitRes = null;
      try {
        withdrawPromise = zhang.post('/api/batches/' + batch2Id + '/withdraw-confirmation', { remark: '并发E1：撤回先到' });
        await waitForMarker(root, 'withdraw', batch2Id);
        submitPromise = owner.post('/api/batches/' + batch2Id + '/submit');
        const settled = await Promise.all([withdrawPromise, submitPromise]);
        withdrawRes = settled[0];
        submitRes = settled[1];
      } finally {
        await Promise.allSettled([withdrawPromise, submitPromise].filter(Boolean));
        await root.query('DROP TRIGGER IF EXISTS trg_test_e_delay_confirm_update').catch(function() {});
      }
      const withdrawDetail = expectOk(withdrawRes, 200, '张倩撤回确认');
      assert.equal(withdrawDetail.batch.status, 'PENDING_AUTHORS');
      assert.ok(!withdrawDetail.submission, '撤回先完成后不应有送审单');
      const submitErr = expectErrorCodes(submitRes, ['E4001', 'E4002'], '撤回先完成后提交送审必须被拒');
      const after = await getBatch(owner, batch2Id);
      assert.equal(after.batch.status, 'PENDING_AUTHORS');
      assert.ok(!after.submission);
      assert.equal(confirmedCount(after), 3);
      const restore = expectOk(await zhang.post('/api/batches/' + batch2Id + '/confirm', { remark: 'E1后恢复确认' }), 200, 'E1后恢复确认');
      assert.equal(restore.batch.status, 'AUTHORS_CONFIRMED');
      return '撤回成功→batch PENDING_AUTHORS；提交被拒 ' + submitErr.code + '（' + submitErr.message + '），无送审单；恢复确认后 AUTHORS_CONFIRMED';
    });

    await check('E2 提交送审先完成时撤回确认被拒', async function() {
      await root.query('DROP TRIGGER IF EXISTS trg_test_e_delay_submission_insert');
      await root.query("CREATE TRIGGER trg_test_e_delay_submission_insert BEFORE INSERT ON submission FOR EACH ROW BEGIN INSERT INTO test_race_marker(kind, batch_id) VALUES ('submit', NEW.batch_id); DO SLEEP(1.0); END");
      let submitPromise = null;
      let withdrawPromise = null;
      let submitRes = null;
      let withdrawRes = null;
      try {
        submitPromise = owner.post('/api/batches/' + batch2Id + '/submit');
        await waitForMarker(root, 'submit', batch2Id);
        withdrawPromise = zhang.post('/api/batches/' + batch2Id + '/withdraw-confirmation', { remark: '并发E2：送审先到' });
        const settled = await Promise.all([submitPromise, withdrawPromise]);
        submitRes = settled[0];
        withdrawRes = settled[1];
      } finally {
        await Promise.allSettled([submitPromise, withdrawPromise].filter(Boolean));
        await root.query('DROP TRIGGER IF EXISTS trg_test_e_delay_submission_insert').catch(function() {});
        await root.query('DROP TABLE IF EXISTS test_race_marker').catch(function() {});
      }
      const submitDetail = expectOk(submitRes, 200, '负责人提交送审');
      assert.equal(submitDetail.batch.status, 'PENDING_REVIEW');
      assert.equal(submitDetail.submission.status, 'SUBMITTED');
      const withdrawErr = expectError(withdrawRes, 'E4002', '送审先完成后撤回确认');
      const after = await getBatch(owner, batch2Id);
      assert.equal(after.batch.status, 'PENDING_REVIEW');
      assert.equal(confirmedCount(after), 4);
      return '提交成功→PENDING_REVIEW；撤回被拒 ' + withdrawErr.code + '，确认仍4/4';
    });

    await check('D2 重复提交送审不产生重复送审单', async function() {
      const response = await owner.post('/api/batches/' + batch2Id + '/submit');
      const err = expectError(response, 'E4002', '重复提交送审');
      const [rows] = await root.query('SELECT COUNT(*) AS n FROM submission WHERE batch_id = ?', [batch2Id]);
      assert.equal(Number(rows[0].n), 1);
      const detail = await getBatch(owner, batch2Id);
      assert.equal(detail.batch.status, 'PENDING_REVIEW');
      assert.equal(detail.submission.status, 'SUBMITTED');
      return err.code + '：' + err.message + '；提交单计数=1';
    });

    await check('主流程7 管理员受理第二批次并批准归档', async function() {
      const accepted = expectOk(await admin.post('/api/batches/' + batch2Id + '/accept'), 200, '管理员受理批次2');
      assert.equal(accepted.batch.status, 'IN_REVIEW');
      assert.equal(accepted.submission.status, 'ACCEPTED');
      const decided = expectOk(await admin.post('/api/batches/' + batch2Id + '/decide', { decision: 'APPROVE', comment: '环境说明已补充完整，审核通过并归档。' }), 200, '管理员批准批次2');
      batch2SubmissionId = Number(decided.submission.submission_id);
      assert.equal(decided.batch.status, 'ARCHIVED');
      assert.equal(decided.submission.status, 'DECIDED');
      assert.equal(decided.submission.decision, 'APPROVE');
      assert.ok(decided.batch.closed_at);
      const paperDetail = expectOk(await owner.get('/api/papers/1'), 200, '归档后查看论文');
      assert.equal(paperDetail.paper.public_level, 'INSTITUTE');
      assert.equal(paperDetail.active_batch_id, null);
      return 'batch2=ARCHIVED，submission ' + batch2SubmissionId + '=DECIDED/APPROVE；论文 public_level 仍 INSTITUTE，未自动公开';
    });

    await check('旧批次快照、确认与材料未被覆盖', async function() {
      const old = await getBatch(owner, 1);
      assert.equal(old.batch.status, 'REJECTED');
      assert.deepEqual(old.snapshot, batch1RejectedSnapshot);
      assert.deepEqual(versionIds(old), batch1RejectedVersionIds);
      assert.deepEqual(snapshotAuthors(old), batch1RejectedAuthors);
      assert.equal(old.confirmation_history.length, batch1RejectedHistoryCount);
      assert.equal(confirmedCount(old), 4);
      assert.equal(old.materials.length, 8);
      assert.equal(old.submission.decision, 'REJECT');
      const archived = await getBatch(owner, batch2Id);
      assert.equal(archived.batch.status, 'ARCHIVED');
      assert.deepEqual(versionIds(archived), batch2InitialVersionIds);
      assert.equal(archived.materials.length, 10);
      return 'batch1 仍 REJECTED，快照/8项材料/4位作者确认/确认历史均未变；batch2 归档后材料仍为创建时10项';
    });

    await check('触发器审计覆盖作者确认、材料新版本、送审与审核结论', async function() {
      const [materialAudit] = await root.query("SELECT COUNT(*) AS n FROM operation_log WHERE target_type = 'MATERIAL_VERSION' AND target_id = ? AND action = 'MATERIAL_VERSION_CREATE'", [readmeVersionId]);
      assert.ok(Number(materialAudit[0].n) >= 1);
      const [historyRows] = await root.query("SELECT COUNT(*) AS n FROM confirmation_history WHERE batch_id = 1 AND action = 'CONFIRM'", []);
      assert.equal(Number(historyRows[0].n), 4);
      const [authorAudit] = await root.query("SELECT COUNT(*) AS n FROM operation_log WHERE target_type = 'BATCH_AUTHOR' AND target_id = 1 AND action = 'AUTHOR_CONFIRM'", []);
      assert.ok(Number(authorAudit[0].n) >= 4);
      const [createRows] = await root.query("SELECT COUNT(*) AS n FROM operation_log WHERE target_type = 'SUBMISSION' AND target_id = ? AND action = 'SUBMISSION_CREATE'", [batch2SubmissionId]);
      assert.ok(Number(createRows[0].n) >= 1);
      const [approveRows] = await root.query("SELECT COUNT(*) AS n FROM operation_log WHERE target_type = 'SUBMISSION' AND target_id = ? AND action = 'SUBMISSION_APPROVE'", [batch2SubmissionId]);
      assert.ok(Number(approveRows[0].n) >= 1);
      const [rejectRows] = await root.query("SELECT COUNT(*) AS n FROM operation_log WHERE target_type = 'SUBMISSION' AND target_id = ? AND action = 'SUBMISSION_REJECT'", [batch1SubmissionId]);
      assert.ok(Number(rejectRows[0].n) >= 1);
      const [statusRows] = await root.query("SELECT COUNT(*) AS n FROM operation_log WHERE target_type = 'SUBMISSION_BATCH' AND target_id = ? AND action = 'BATCH_STATUS'", [batch2Id]);
      assert.ok(Number(statusRows[0].n) >= 1);
      return 'MATERIAL_VERSION_CREATE、AUTHOR_CONFIRM、SUBMISSION_CREATE/APPROVE/REJECT、BATCH_STATUS 均有记录；batch1确认历史4条';
    });

    await check('G1 数据使用者申请受限版本；公开版本无需申请；重复申请幂等', async function() {
      const publicRes = await wang.post('/api/versions/7/access-requests', { reason: '公开版本尝试申请' });
      const publicErr = expectError(publicRes, 'E4201', '申请公开版本');
      const reason = '用于第二章实验复现，需要核对原始数据V2。';
      const first = expectOk(await wang.post('/api/versions/10/access-requests', { reason: reason }), 201, '申请版本10');
      rawV2RequestId = Number(first.request_id);
      assert.equal(first.status, 'PENDING');
      const second = expectOk(await wang.post('/api/versions/10/access-requests', { reason: reason }), 201, '重复申请版本10');
      assert.equal(second.request_id, first.request_id);
      assert.equal(second.duplicate, true);
      const [rows] = await root.query('SELECT COUNT(*) AS n FROM access_request WHERE applicant_person_id = 6 AND version_id = 10', []);
      assert.equal(Number(rows[0].n), 1);
      return publicErr.code + '：' + publicErr.message + '；申请 version10 → 请求 ' + rawV2RequestId + '，重复申请返回同一请求且数据库仅1条';
    });

    await check('G2 管理员审批并记录审批人、时间、结论与获准范围', async function() {
      const validTo = localDateAfterDays(1);
      const detail = expectOk(await admin.post('/api/admin/access-requests/' + rawV2RequestId + '/approve', {
        valid_to: validTo,
        decision_note: '同意用于本项目数据复现，仅限该材料版本。'
      }), 200, '管理员批准访问申请');
      rawV2GrantId = Number(detail.grant_id);
      assert.equal(detail.status, 'APPROVED');
      const [requestRows] = await root.query('SELECT status, decided_by_person_id, decided_at, decision_note FROM access_request WHERE request_id = ?', [rawV2RequestId]);
      assert.equal(requestRows[0].status, 'APPROVED');
      assert.equal(Number(requestRows[0].decided_by_person_id), 1);
      assert.ok(requestRows[0].decided_at);
      assert.equal(requestRows[0].decision_note, '同意用于本项目数据复现，仅限该材料版本。');
      const [grantRows] = await root.query('SELECT version_id, granted_person_id, approved_by_person_id, valid_to, revoked_at FROM access_grant WHERE grant_id = ?', [rawV2GrantId]);
      assert.equal(Number(grantRows[0].version_id), 10);
      assert.equal(Number(grantRows[0].granted_person_id), 6);
      assert.equal(Number(grantRows[0].approved_by_person_id), 1);
      assert.ok(String(grantRows[0].valid_to).indexOf(validTo) === 0);
      assert.equal(grantRows[0].revoked_at, null);
      const grants = expectOk(await wang.get('/api/access-grants/my'), 200, '查看我的授权');
      assert.ok(Array.isArray(grants));
      assert.ok(grants.some(function(g) { return Number(g.version_id) === 10 && Number(g.grant_id) === rawV2GrantId; }));
      return 'request ' + rawV2RequestId + '=APPROVED，审批人赵敏；grant ' + rawV2GrantId + ' 仅 version10、有效期至 ' + validTo + '；我的授权列表可见';
    });

    await check('G3 授权精确到版本：可下载获批版本，其他受限版本与其他项目被拒', async function() {
      const [versionRows] = await root.query('SELECT file_name, sha256 FROM material_version WHERE version_id = 10', []);
      const download = await wang.download(10);
      if (download.status !== 200) {
        throw new Error('下载版本10失败：HTTP ' + download.status + '，响应 ' + download.text.slice(0, 500));
      }
      assert.equal(sha256(download.buffer), versionRows[0].sha256);
      assert.ok((download.headers.get('content-disposition') || '').indexOf(versionRows[0].file_name) >= 0);
      const v3Res = await wang.download(3);
      const v3Err = expectError(v3Res, 'E4005', '下载未获授权的原始数据V1');
      const newRes = await wang.download(rawV3VersionId);
      const newErr = expectError(newRes, 'E4005', '下载授权后新增的V3');
      const otherRes = await wang.download(12);
      const otherErr = expectError(otherRes, 'E4003', '下载其他项目材料');
      return '下载 version10 成功（SHA-256=' + versionRows[0].sha256.slice(0, 12) + '…，文件名=' + versionRows[0].file_name + '）；version3=' + v3Err.code + '，新版本V3=' + newErr.code + '，其他项目version12=' + otherErr.code;
    });

    await check('G4 申请被驳回不授予访问', async function() {
      const requestDetail = expectOk(await wang.post('/api/versions/9/access-requests', { reason: '申请代码V2用于核对实现细节' }), 201, '申请版本9');
      const requestId = Number(requestDetail.request_id);
      const noNoteRes = await admin.post('/api/admin/access-requests/' + requestId + '/reject', {});
      const noNoteErr = expectError(noNoteRes, 'E4000', '驳回不填意见');
      const rejected = expectOk(await admin.post('/api/admin/access-requests/' + requestId + '/reject', { decision_note: '该版本不属于本次获批范围。' }), 200, '管理员驳回访问申请');
      assert.equal(rejected.status, 'REJECTED');
      const download = await wang.download(9);
      const downloadErr = expectError(download, 'E4005', '驳回后下载版本9');
      return noNoteErr.code + '（驳回必须填意见）；请求 ' + requestId + '=REJECTED；下载版本9被拒 ' + downloadErr.code;
    });

    await check('G5 撤销授权后不能继续下载获批版本', async function() {
      const revoked = expectOk(await admin.post('/api/admin/access-grants/' + rawV2GrantId + '/revoke'), 200, '撤销访问授权');
      assert.equal(revoked.status, 'REVOKED');
      const download = await wang.download(10);
      const err = expectError(download, 'E4005', '撤销后下载版本10');
      const grants = expectOk(await wang.get('/api/access-grants/my'), 200, '撤销后查看我的授权');
      assert.ok(!grants.some(function(g) { return Number(g.grant_id) === rawV2GrantId; }));
      return 'grant ' + rawV2GrantId + '=REVOKED；再次下载 version10 返回 ' + err.code + '；我的授权列表不再显示该授权';
    });

    await check('B3/C2 作者名单变更后须新建批次；外部作者不能确认非本人批次', async function() {
      const updatedAuthors = [
        { person_id: 2, author_order: 1, is_corresponding: 1, affiliation: '科研数据汇交示范研究所' },
        { person_id: 3, author_order: 2, is_corresponding: 0, affiliation: '科研数据汇交示范研究所' },
        { person_id: 4, author_order: 3, is_corresponding: 0, affiliation: '科研数据汇交示范研究所' }
      ];
      expectOk(await owner.put('/api/papers/1/authors', { authors: updatedAuthors }), 200, '归档后调整作者名单');
      const paperDetail = expectOk(await owner.get('/api/papers/1'), 200, '查看调整后的论文');
      assert.equal(paperDetail.authors.length, 3);
      assert.ok(!paperDetail.authors.some(function(a) { return Number(a.person_id) === 5; }));
      const archived = await getBatch(owner, batch2Id);
      assert.equal(archived.authors.length, 4, '旧批次应保留原4位作者');
      assert.equal(confirmedCount(archived), 4);
      const draft = expectOk(await owner.post('/api/papers/1/batches', { mode: 'draft' }), 201, '创建作者调整后的草稿批次');
      batch3Id = Number(draft.batch.batch_id);
      assert.equal(draft.batch.status, 'DRAFT');
      assert.equal(draft.authors.length, 3);
      assert.ok(versionIds(draft).indexOf(rawV3VersionId) >= 0, '新批次应能纳入之后上传的原始数据V3');
      assert.ok(versionIds(draft).indexOf(readmeVersionId) >= 0);
      const zhouRes = await zhou.post('/api/batches/' + batch3Id + '/confirm', { remark: '外部作者尝试确认非本人批次' });
      const zhouErr = expectError(zhouRes, 'E4003', '外部作者确认非本人批次');
      const stillDraft = await getBatch(owner, batch3Id);
      assert.equal(stillDraft.batch.status, 'DRAFT');
      assert.equal(confirmedCount(stillDraft), 0);
      const deleted = expectOk(await owner.delete('/api/batches/' + batch3Id), 200, '删除草稿批次');
      assert.equal(deleted.deleted, true);
      expectError(await owner.get('/api/batches/' + batch3Id), 'E4040', '删除后读取草稿批次');
      const finalPaper = expectOk(await owner.get('/api/papers/1'), 200, '删除草稿后查看论文');
      assert.equal(finalPaper.active_batch_id, null);
      const old2 = await getBatch(owner, batch2Id);
      assert.equal(old2.authors.length, 4);
      return '论文当前作者3人；旧batch2仍4作者4确认；新建batch3=' + batch3Id + '（DRAFT，3作者，含V3）；周文彬确认被拒 ' + zhouErr.code + '；草稿删除后 E4040，论文无未结束批次';
    });

    await check('S1 前端入口与静态资源可访问', async function() {
      const page = await fetch(baseUrl + '/');
      assert.equal(page.status, 200);
      const html = await page.text();
      assert.ok(html.indexOf('/app.js') >= 0);
      assert.ok(html.indexOf('/styles.css') >= 0);
      const script = await fetch(baseUrl + '/app.js');
      assert.equal(script.status, 200);
      const scriptText = await script.text();
      assert.ok(scriptText.indexOf('data-action') >= 0);
      assert.ok(scriptText.indexOf('data-form') >= 0);
      const css = await fetch(baseUrl + '/styles.css');
      assert.equal(css.status, 200);
      return 'GET /、/app.js、/styles.css 均 HTTP 200；前端包含事件委托绑定';
    });

  } finally {
    await root.query('DROP TRIGGER IF EXISTS trg_test_fail_submission_insert').catch(function() {});
    await root.query('DROP TRIGGER IF EXISTS trg_test_e_delay_confirm_update').catch(function() {});
    await root.query('DROP TRIGGER IF EXISTS trg_test_e_delay_submission_insert').catch(function() {});
    await root.query('DROP TABLE IF EXISTS test_race_marker').catch(function() {});
    await root.end().catch(function() {});
    await new Promise(function(resolve) {
      server.close(resolve);
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    });
    await db.end().catch(function() {});
  }

  const failed = testResults.filter(function(t) { return !t.ok; });
  console.log('');
  console.log('============================================================');
  console.log('测试汇总：共 ' + testResults.length + ' 项，通过 ' + (testResults.length - failed.length) + ' 项，失败 ' + failed.length + ' 项');
  if (failed.length > 0) {
    console.log('失败项：' + failed.map(function(t) { return t.name; }).join('；'));
    process.exitCode = 1;
  } else {
    console.log('全部自动化验收用例通过。');
  }
  console.log('============================================================');
}

main().catch(function(err) {
  console.error('测试运行异常终止：');
  console.error(err && err.stack ? err.stack : err);
  process.exitCode = 1;
});
