'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const access = require('../access');
const papersDao = require('../dao/papers');
const materialsDao = require('../dao/materials');
const sharingDao = require('../dao/sharing');
const audit = require('../dao/audit');
const { AppError } = require('../errors');
const utils = require('../utils');

const MATERIAL_TYPES = [
  'PAPER_DRAFT', 'PAPER_SUBMITTED', 'PAPER_REVISED', 'PAPER_ACCEPTED', 'PAPER_PUBLISHED',
  'CODE', 'RAW_DATA', 'DATA_DICT', 'CONFIG', 'LOG', 'RESULT', 'FIGURE', 'README'
];
const ACCESS_LEVELS = ['PUBLIC', 'RESTRICTED'];

async function hashFile(filePath) {
  const hash = crypto.createHash('sha256');
  const stream = fs.createReadStream(filePath);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}

function formatFromName(fileName) {
  const ext = path.extname(fileName || '').replace(/^\./, '').toLowerCase();
  return (ext || 'bin').slice(0, 20);
}

async function removeUploadedFile(file) {
  if (!file || !file.path) return;
  try {
    await fsp.unlink(file.path);
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('清理上传文件失败：' + err.message);
  }
}

async function assertManageMaterials(conn, actor, paperId) {
  const paper = await papersDao.getPaper(conn, paperId);
  if (!paper) throw new AppError('E4040', '论文不存在。', 404);
  const ctx = await papersDao.getPaperContext(conn, paperId, actor.person_id);
  if (!access.canManageMaterials(actor, paper, ctx)) {
    throw new AppError('E4003', '只有论文负责人或获授权的维护成员可以上传材料。', 403);
  }
  return { paper, ctx };
}

async function storeVersion(conn, actor, paperId, material, body, file) {
  if (!file) throw new AppError('E4000', '请选择要上传的文件。', 400);
  const accessLevel = body.access_level
    ? utils.requireEnum(body.access_level, ACCESS_LEVELS, '访问级别')
    : 'RESTRICTED';
  const changeNote = utils.optionalText(body.change_note, '修改说明', 500) ||
    (material._new ? '初始版本' : '');
  if (!material._new && !changeNote) {
    throw new AppError('E4000', '新版本必须填写修改说明。', 400);
  }
  const fileName = utils.decodeFileName(file.originalname) || 'upload.bin';
  const sha256 = await hashFile(file.path);
  const storageKey = path.relative(config.storageRoot, file.path).split(path.sep).join('/');
  if (!storageKey || storageKey.startsWith('..')) {
    throw new AppError('E5000', '上传文件保存路径异常。', 500);
  }
  const versionNo = material._new ? 1 : await materialsDao.nextVersionNo(conn, material.material_id);
  const versionId = await materialsDao.insertVersion(conn, {
    material_id: material.material_id,
    version_no: versionNo,
    file_name: fileName,
    file_format: formatFromName(fileName),
    file_size: file.size,
    storage_key: storageKey,
    sha256,
    uploader_person_id: actor.person_id,
    change_note: changeNote || null,
    access_level: accessLevel
  });
  return { version_id: versionId, version_no: versionNo, material_id: material.material_id,
    file_name: fileName, sha256, access_level: accessLevel };
}

async function createMaterial(actor, paperId, body, file) {
  try {
    return await db.withTransaction(actor.account_id, async (conn) => {
      const paper = await papersDao.lockPaper(conn, paperId);
      if (!paper) throw new AppError('E4040', '论文不存在。', 404);
      await assertManageMaterials(conn, actor, paperId);
      const materialType = utils.requireEnum(body.material_type, MATERIAL_TYPES, '材料类型');
      const name = utils.requiredText(body.name, '材料名称', 200);
      const description = utils.optionalText(body.description, '材料说明', 500);
      if (await materialsDao.findMaterialByName(conn, paperId, name)) {
        throw new AppError('E4002', '该论文下已存在同名材料。', 409);
      }
      const materialId = await materialsDao.insertMaterial(conn, {
        paper_id: paperId, material_type: materialType, name,
        description: description || null, created_by_person_id: actor.person_id
      });
      const material = { material_id: materialId, _new: true };
      const version = await storeVersion(conn, actor, paperId, material, body, file);
      await audit.insertOperationLog(conn, {
        actorAccountId: actor.account_id, actorPersonId: actor.person_id,
        targetType: 'MATERIAL', targetId: materialId, action: 'MATERIAL_CREATE',
        detail: { paper_id: paperId, material_type: materialType, name, version_id: version.version_id }
      });
      return { material_id: materialId, paper_id: paperId, material_type: materialType,
        name, description, ...version };
    });
  } catch (err) {
    await removeUploadedFile(file);
    throw err;
  }
}

async function createVersion(actor, materialId, body, file) {
  try {
    return await db.withTransaction(actor.account_id, async (conn) => {
      const material = await materialsDao.lockMaterial(conn, materialId);
      if (!material) throw new AppError('E4040', '材料不存在。', 404);
      const paper = await papersDao.lockPaper(conn, material.paper_id);
      if (!paper) throw new AppError('E4040', '论文不存在。', 404);
      await assertManageMaterials(conn, actor, paper.paper_id);
      const version = await storeVersion(conn, actor, material.paper_id, material, body, file);
      return { material_id: material.material_id, paper_id: material.paper_id,
        material_type: material.material_type, name: material.name, ...version };
    });
  } catch (err) {
    await removeUploadedFile(file);
    throw err;
  }
}

async function downloadVersion(actor, versionId) {
  return db.withTransaction(actor.account_id, async (conn) => {
    const version = await materialsDao.getVersionFull(conn, versionId);
    if (!version) throw new AppError('E4040', '材料版本不存在。', 404);
    const paper = {
      paper_id: version.paper_id,
      institute_id: version.institute_id,
      owner_person_id: version.owner_person_id,
      public_level: version.public_level
    };
    const ctx = await papersDao.getPaperContext(conn, version.paper_id, actor.person_id);
    if (!access.canSeePaper(actor, paper, ctx)) {
      throw new AppError('E4003', '无权访问该论文的材料。', 403);
    }
    const hasGrant = ctx.grantVersionIds.has(Number(version.version_id));
    const allowed = access.canDownloadVersion(actor, paper, {
      access_level: version.access_level, has_active_grant: hasGrant
    }, ctx);
    if (!allowed) {
      throw new AppError('E4005', '当前账号没有该材料版本的下载授权，或授权已过期/撤销。', 403);
    }
    const grant = await sharingDao.findActiveGrant(conn, actor.person_id, versionId);
    if (grant) await sharingDao.incrementDownload(conn, grant.grant_id);
    await audit.insertOperationLog(conn, {
      actorAccountId: actor.account_id, actorPersonId: actor.person_id,
      targetType: 'MATERIAL_VERSION', targetId: versionId, action: 'DOWNLOAD',
      detail: { paper_id: version.paper_id, material_id: version.material_id,
        version_no: version.version_no, access_level: version.access_level,
        via_grant: Boolean(grant), grant_id: grant ? grant.grant_id : null }
    });
    return {
      version_id: version.version_id, file_name: version.file_name,
      file_format: version.file_format, storage_key: version.storage_key,
      sha256: version.sha256, access_level: version.access_level
    };
  });
}

module.exports = { MATERIAL_TYPES, ACCESS_LEVELS, createMaterial, createVersion, downloadVersion };
