'use strict';

const access = require('../access');
const daoDashboard = require('../dao/dashboard');
const daoPapers = require('../dao/papers');
const daoSharing = require('../dao/sharing');
const daoBatches = require('../dao/batches');
const paperService = require('./papers');

async function getTodo(actor) {
  const [confirmations, submits, pendingRequests, myGrants, reminderRows] = await Promise.all([
    daoDashboard.listConfirmationTodos(null, actor.person_id),
    daoDashboard.listSubmitTodos(null, actor.person_id, actor.institute_id),
    daoSharing.listRequests(null, { status: 'PENDING', applicantPersonId: actor.person_id }, null),
    daoSharing.listMyGrants(null, actor.person_id),
    daoDashboard.listBatchReminders(null, actor.person_id)
  ]);
  const isAdmin = Boolean(access.adminOf(actor, actor.institute_id));
  const [review, accessTodo] = isAdmin
    ? await Promise.all([
        daoDashboard.listAdminReviewTodos(null, actor.institute_id),
        daoDashboard.listPendingAccessTodos(null, actor.institute_id)
      ])
    : [[], []];
  const activeGrants = (myGrants || []).filter((g) => {
    if (g.revoked_at) return false;
    const now = Date.now();
    const from = g.valid_from ? new Date(String(g.valid_from).replace(' ', 'T')).getTime() : 0;
    const to = g.valid_to ? new Date(String(g.valid_to).replace(' ', 'T')).getTime() : null;
    return from <= now && (to === null || to > now);
  });
  const reminders = [];
  const seenReminders = new Set();
  for (const row of reminderRows || []) {
    const key = Number(row.batch_id) + ':' + row.reminder_kind;
    if (seenReminders.has(key)) continue;
    seenReminders.add(key);
    reminders.push({
      reminder_id: Number(row.log_id),
      batch_id: Number(row.batch_id),
      batch_no: Number(row.batch_no),
      paper_id: Number(row.paper_id),
      paper_title: row.paper_title,
      batch_status: row.batch_status,
      kind: row.reminder_kind,
      message: row.message,
      operator_name: row.operator_name,
      created_at: row.created_at
    });
  }
  return {
    confirmations,
    submits,
    reminders,
    review,
    access_approvals: accessTodo,
    my_requests: pendingRequests,
    my_grants: activeGrants,
    counts: {
      confirmations: confirmations.length,
      submits: submits.length,
      reminders: reminders.length,
      review: review.length,
      access_approvals: accessTodo.length,
      my_requests: pendingRequests.length,
      my_grants: activeGrants.length,
      total: confirmations.length + submits.length + review.length + accessTodo.length + pendingRequests.length
    }
  };
}

async function getOverview(actor, query = {}) {
  const rows = await daoDashboard.listOverview(null, actor.institute_id);
  const out = [];
  for (const row of rows) {
    const ctx = await daoPapers.getPaperContext(null, row.paper_id, actor.person_id);
    const paper = {
      paper_id: row.paper_id,
      institute_id: row.institute_id,
      owner_person_id: row.owner_person_id,
      public_level: row.public_level
    };
    if (!access.canSeePaper(actor, paper, ctx)) continue;
    let progress = null;
    if (row.batch_id) {
      const authors = await daoBatches.listBatchAuthors(null, row.batch_id);
      progress = {
        authors: (authors || []).map((a) => ({
          person_id: a.person_id,
          name: a.name,
          author_order: a.author_order,
          confirmation_status: a.confirmation_status || 'PENDING'
        })),
        pending_names: (authors || [])
          .filter((a) => !a.confirmation_status || a.confirmation_status === 'PENDING')
          .map((a) => a.name),
        objection_names: (authors || [])
          .filter((a) => a.confirmation_status === 'OBJECTION')
          .map((a) => a.name)
      };
    }
    if (query.batch_status && (row.batch_status || '') !== query.batch_status) continue;
    out.push({ ...row, progress });
  }
  return out;
}

async function getArchive(actor) {
  const papers = await paperService.listPapers(actor, {});
  const out = [];
  for (const paper of papers) {
    let detail;
    try {
      detail = await paperService.getPaperDetail(actor, paper.paper_id);
    } catch (err) {
      if (err && err.code === 'E4003') continue;
      throw err;
    }
    const archived = (detail.batches || []).filter((b) => b.status === 'ARCHIVED');
    if (archived.length) {
      out.push({
        paper_id: detail.paper.paper_id,
        paper_title: detail.paper.title,
        owner_name: detail.paper.owner_name,
        public_level: detail.paper.public_level,
        batches: archived
      });
    }
  }
  return out;
}

module.exports = { getTodo, getOverview, getArchive };
