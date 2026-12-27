'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const config = require('../config');
const { AppError } = require('../errors');
const { requireAuth, createSession, destroySession, clearSessionCookie, setSessionCookie } = require('../auth');
const utils = require('../utils');

const authService = require('../services/auth');
const adminService = require('../services/admin');
const paperService = require('../services/papers');
const materialService = require('../services/materials');
const experimentService = require('../services/experiments');
const batchService = require('../services/batches');
const sharingService = require('../services/sharing');
const dashboardService = require('../services/dashboard');

const router = express.Router();
fs.mkdirSync(config.uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, config.uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').slice(0, 20);
    cb(null, Date.now() + '-' + crypto.randomBytes(8).toString('hex') + ext);
  }
});
const uploader = multer({ storage, limits: { fileSize: config.maxUploadBytes, files: 1 } });

function ah(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}
function ok(res, data, status = 200) {
  res.status(status).json({ ok: true, data: data === undefined ? null : data });
}
function uploadSingle(req, res, next) {
  uploader.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return next(new AppError('E4000', '文件大小超过限制（最多 ' + Math.floor(config.maxUploadBytes / 1024 / 1024) + ' MB）。'));
    }
    return next(new AppError('E4000', '文件上传失败：' + (err.message || err.code || '未知错误')));
  });
}
function idParam(req, name) {
  return utils.parseId(req.params[name]);
}

router.get('/health', (req, res) => ok(res, { status: 'ok' }));

router.post('/auth/login', ah(async (req, res) => {
  const actor = await authService.login(req.body || {});
  const sid = createSession(actor.account_id);
  setSessionCookie(res, sid);
  ok(res, actor);
}));

router.use(requireAuth);

router.get('/auth/me', ah(async (req, res) => ok(res, req.actor)));
router.post('/auth/logout', ah(async (req, res) => {
  await authService.logout(req.actor);
  destroySession(req.sessionId);
  clearSessionCookie(res);
  ok(res, { logged_out: true });
}));

router.get('/todo', ah(async (req, res) => ok(res, await dashboardService.getTodo(req.actor))));
router.get('/overview', ah(async (req, res) => ok(res, await dashboardService.getOverview(req.actor, req.query || {}))));
router.get('/archive', ah(async (req, res) => ok(res, await dashboardService.getArchive(req.actor))));

// ---------- Admin ----------
router.get('/admin/institute', ah(async (req, res) => ok(res, await adminService.getInstitute(req.actor))));
router.put('/admin/institute', ah(async (req, res) => ok(res, await adminService.updateInstitute(req.actor, req.body || {}))));
router.get('/admin/persons', ah(async (req, res) => ok(res, await adminService.listPersons(req.actor))));
router.post('/admin/persons', ah(async (req, res) => ok(res, await adminService.createPerson(req.actor, req.body || {}), 201)));
router.put('/admin/persons/:id', ah(async (req, res) => ok(res, await adminService.updatePerson(req.actor, idParam(req, 'id'), req.body || {}))));
router.post('/admin/persons/:id/roles', ah(async (req, res) => ok(res, await adminService.assignRole(req.actor, idParam(req, 'id'), req.body || {}))));
router.post('/admin/person-roles/:id/revoke', ah(async (req, res) => ok(res, await adminService.revokeRole(req.actor, idParam(req, 'id'), req.body || {}))));
router.post('/admin/persons/:id/account', ah(async (req, res) => ok(res, await adminService.createAccount(req.actor, idParam(req, 'id'), req.body || {}), 201)));
router.put('/admin/accounts/:id/status', ah(async (req, res) => ok(res, await adminService.setAccountStatus(req.actor, idParam(req, 'id'), req.body || {}))));
router.post('/admin/accounts/:id/password', ah(async (req, res) => ok(res, await adminService.resetPassword(req.actor, idParam(req, 'id'), req.body || {}))));
router.get('/admin/audit', ah(async (req, res) => ok(res, await adminService.listAudit(req.actor, req.query || {}))));

// ---------- Papers ----------
router.get('/papers', ah(async (req, res) => ok(res, await paperService.listPapers(req.actor, req.query || {}))));
router.post('/papers', ah(async (req, res) => ok(res, await paperService.createPaper(req.actor, req.body || {}), 201)));
router.get('/papers/:id', ah(async (req, res) => ok(res, await paperService.getPaperDetail(req.actor, idParam(req, 'id')))));
router.put('/papers/:id', ah(async (req, res) => ok(res, await paperService.updatePaper(req.actor, idParam(req, 'id'), req.body || {}))));
router.get('/papers/:id/persons', ah(async (req, res) => ok(res, await paperService.listPersonsForPaper(req.actor, idParam(req, 'id')))));
router.put('/papers/:id/authors', ah(async (req, res) => ok(res, await paperService.setAuthors(req.actor, idParam(req, 'id'), req.body || {}))));
router.post('/papers/:id/maintainers', ah(async (req, res) => ok(res, await paperService.addMaintainer(req.actor, idParam(req, 'id'), req.body || {}))));
router.delete('/papers/:id/maintainers/:personId', ah(async (req, res) => ok(res, await paperService.revokeMaintainer(req.actor, idParam(req, 'id'), idParam(req, 'personId')))));

// ---------- Materials ----------
router.post('/papers/:id/materials', uploadSingle, ah(async (req, res) => ok(res, await materialService.createMaterial(req.actor, idParam(req, 'id'), req.body || {}, req.file), 201)));
router.post('/materials/:id/versions', uploadSingle, ah(async (req, res) => ok(res, await materialService.createVersion(req.actor, idParam(req, 'id'), req.body || {}, req.file), 201)));
router.get('/versions/:id/download', ah(async (req, res, next) => {
  const versionId = idParam(req, 'id');
  const info = await materialService.downloadVersion(req.actor, versionId);
  const root = path.resolve(config.storageRoot);
  const absolute = path.resolve(root, info.storage_key || '');
  if (absolute !== root && !absolute.startsWith(root + path.sep)) {
    throw new AppError('E4040', '文件存储标识非法。');
  }
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
    throw new AppError('E4040', '文件不存在，可能尚未生成或已被移除。');
  }
  res.download(absolute, info.file_name, (err) => { if (err && !res.headersSent) next(err); });
}));

// ---------- Experiments ----------
router.get('/papers/:id/experiments', ah(async (req, res) => ok(res, await experimentService.listExperiments(req.actor, idParam(req, 'id')))));
router.post('/papers/:id/experiments', ah(async (req, res) => ok(res, await experimentService.createExperiment(req.actor, idParam(req, 'id'), req.body || {}), 201)));
router.post('/papers/:id/experiments/:experimentId/runs', ah(async (req, res) => ok(res, await experimentService.createRun(req.actor, idParam(req, 'id'), idParam(req, 'experimentId'), req.body || {}), 201)));
router.post('/papers/:id/runs/:runId/results', ah(async (req, res) => ok(res, await experimentService.createResult(req.actor, idParam(req, 'id'), idParam(req, 'runId'), req.body || {}), 201)));

// ---------- Batches ----------
router.post('/papers/:id/batches', ah(async (req, res) => ok(res, await batchService.createBatch(req.actor, idParam(req, 'id'), req.body || {}), 201)));
router.get('/batches/:id', ah(async (req, res) => ok(res, await batchService.getBatchDetail(req.actor, idParam(req, 'id')))));
router.post('/batches/:id/open', ah(async (req, res) => ok(res, await batchService.openDraftBatch(req.actor, idParam(req, 'id')))));
router.delete('/batches/:id', ah(async (req, res) => ok(res, await batchService.deleteDraftBatch(req.actor, idParam(req, 'id')))));
router.post('/batches/:id/confirm', ah(async (req, res) => ok(res, await batchService.confirmAuthorship(req.actor, idParam(req, 'id'), req.body || {}))));
router.post('/batches/:id/withdraw-confirmation', ah(async (req, res) => ok(res, await batchService.withdrawOwnConfirmation(req.actor, idParam(req, 'id'), req.body || {}))));
router.post('/batches/:id/object', ah(async (req, res) => ok(res, await batchService.raiseObjection(req.actor, idParam(req, 'id'), req.body || {}))));
router.post('/batches/:id/submit', ah(async (req, res) => ok(res, await batchService.submitBatch(req.actor, idParam(req, 'id')))));
router.post('/batches/:id/withdraw', ah(async (req, res) => ok(res, await batchService.withdrawBatch(req.actor, idParam(req, 'id'), req.body || {}))));
router.post('/batches/:id/accept', ah(async (req, res) => ok(res, await batchService.acceptSubmission(req.actor, idParam(req, 'id')))));
router.post('/batches/:id/decide', ah(async (req, res) => ok(res, await batchService.decideSubmission(req.actor, idParam(req, 'id'), req.body || {}))));
router.post('/batches/:id/remind', ah(async (req, res) => ok(res, await batchService.remindBatch(req.actor, idParam(req, 'id')))));

// ---------- Sharing ----------
router.post('/versions/:id/access-requests', ah(async (req, res) => ok(res, await sharingService.createRequest(req.actor, idParam(req, 'id'), req.body || {}), 201)));
router.get('/access-requests/my', ah(async (req, res) => ok(res, await sharingService.listMyRequests(req.actor, req.query || {}))));
router.post('/access-requests/:id/cancel', ah(async (req, res) => ok(res, await sharingService.cancelRequest(req.actor, idParam(req, 'id')))));
router.get('/admin/access-requests', ah(async (req, res) => ok(res, await sharingService.listInstituteRequests(req.actor, req.query || {}))));
router.post('/admin/access-requests/:id/approve', ah(async (req, res) => ok(res, await sharingService.approveRequest(req.actor, idParam(req, 'id'), req.body || {}))));
router.post('/admin/access-requests/:id/reject', ah(async (req, res) => ok(res, await sharingService.rejectRequest(req.actor, idParam(req, 'id'), req.body || {}))));
router.post('/admin/access-grants/:id/revoke', ah(async (req, res) => ok(res, await sharingService.revokeGrant(req.actor, idParam(req, 'id')))));
router.get('/access-grants/my', ah(async (req, res) => ok(res, await sharingService.listMyGrants(req.actor, req.query || {}))));

module.exports = router;
