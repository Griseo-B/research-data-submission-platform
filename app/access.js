'use strict';

function sameInstitute(actor, instituteId) {
  return Number(actor.institute_id) === Number(instituteId);
}

function hasRole(actor, roleCode, instituteId) {
  if (!actor || !Array.isArray(actor.roles)) return false;
  return actor.roles.some((r) => r.role_code === roleCode &&
    (r.institute_id === null || r.institute_id === undefined || instituteId === null || instituteId === undefined ||
      Number(r.institute_id) === Number(instituteId)));
}

function adminOf(actor, instituteId) {
  return sameInstitute(actor, instituteId) && hasRole(actor, 'INSTITUTE_ADMIN', instituteId);
}

function ownerOf(actor, paper) {
  return sameInstitute(actor, paper.institute_id) && Number(actor.person_id) === Number(paper.owner_person_id) &&
    hasRole(actor, 'PAPER_OWNER', paper.institute_id);
}

function activeMaintainer(actor, paper, ctx) {
  if (!ctx || !ctx.isMaintainer) return false;
  return sameInstitute(actor, paper.institute_id) && hasRole(actor, 'MAINTAINER', paper.institute_id);
}

function projectMember(actor, paper, ctx) {
  if (ownerOf(actor, paper)) return true;
  if (ctx && ctx.isAuthor) return true;
  return activeMaintainer(actor, paper, ctx);
}

function paperAudience(actor, paper, ctx) {
  if (adminOf(actor, paper.institute_id)) return true;
  if (ownerOf(actor, paper)) return true;
  switch (paper.public_level) {
    case 'PUBLIC': return true;
    case 'INSTITUTE': return sameInstitute(actor, paper.institute_id);
    case 'PROJECT': return projectMember(actor, paper, ctx);
    case 'PRIVATE': return false;
    default: return false;
  }
}

function canSeePaper(actor, paper, ctx) {
  return paperAudience(actor, paper, ctx) || Boolean(ctx && ctx.hasActiveGrant);
}

function canDownloadVersion(actor, paper, version, ctx) {
  if (ownerOf(actor, paper) || adminOf(actor, paper.institute_id)) return true;
  const normal = paperAudience(actor, paper, ctx);
  if (!normal) return Boolean(version.has_active_grant);
  if (version.access_level === 'PUBLIC') return true;
  return Boolean(version.has_active_grant);
}

function canManagePaper(actor, paper) {
  return ownerOf(actor, paper);
}

function canManageMaterials(actor, paper, ctx) {
  if (ownerOf(actor, paper)) return true;
  if (!activeMaintainer(actor, paper, ctx)) return false;
  const scope = ctx && ctx.maintainerScope;
  return scope === 'MATERIAL' || scope === 'ALL';
}

function canManageExperiments(actor, paper, ctx) {
  if (ownerOf(actor, paper)) return true;
  if (!activeMaintainer(actor, paper, ctx)) return false;
  const scope = ctx && ctx.maintainerScope;
  return scope === 'EXPERIMENT' || scope === 'ALL';
}

function canViewBatch(actor, paper, ctx, isBatchAuthor) {
  if (ownerOf(actor, paper) || adminOf(actor, paper.institute_id)) return true;
  if (isBatchAuthor) return true;
  return activeMaintainer(actor, paper, ctx);
}

function canApply(actor, paper) {
  return hasRole(actor, 'DATA_USER', paper.institute_id);
}

function canApproveAccess(actor, paper) {
  return adminOf(actor, paper.institute_id);
}

function canViewAudit(actor) {
  return adminOf(actor, actor.institute_id);
}

module.exports = {
  sameInstitute, hasRole, adminOf, ownerOf, activeMaintainer, projectMember,
  paperAudience, canSeePaper, canDownloadVersion, canManagePaper,
  canManageMaterials, canManageExperiments, canViewBatch,
  canApply, canApproveAccess, canViewAudit
};
