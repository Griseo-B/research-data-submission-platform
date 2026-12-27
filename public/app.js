'use strict';

// ============================================================
// 常量与标签
// ============================================================
const BATCH_STATUS_LABELS = {
  DRAFT: '草稿', PENDING_AUTHORS: '待作者确认', AUTHORS_CONFIRMED: '作者已全部确认',
  PENDING_REVIEW: '待管理员受理', IN_REVIEW: '审核中', OBJECTION: '作者异议',
  REJECTED: '审核退回', WITHDRAWN: '已撤回', ARCHIVED: '已归档'
};
const BATCH_STATUS_TONES = {
  DRAFT: 'muted', PENDING_AUTHORS: 'warn', AUTHORS_CONFIRMED: 'info',
  PENDING_REVIEW: 'info', IN_REVIEW: 'purple', OBJECTION: 'danger',
  REJECTED: 'danger', WITHDRAWN: 'muted', ARCHIVED: 'success'
};
const CONFIRMATION_LABELS = { CONFIRMED: '已确认', WITHDRAWN: '已撤回', OBJECTION: '有异议', PENDING: '未确认' };
const CONFIRMATION_TONES = { CONFIRMED: 'success', WITHDRAWN: 'warn', OBJECTION: 'danger', PENDING: 'muted' };
const REQUEST_LABELS = { PENDING: '待审批', APPROVED: '已批准', REJECTED: '已驳回', CANCELLED: '已取消' };
const REQUEST_TONES = { PENDING: 'warn', APPROVED: 'success', REJECTED: 'danger', CANCELLED: 'muted' };
const SUBMISSION_LABELS = { SUBMITTED: '已提交', ACCEPTED: '已受理', DECIDED: '已作出结论' };
const SUBMISSION_TONES = { SUBMITTED: 'info', ACCEPTED: 'purple', DECIDED: 'success' };
const DECISION_LABELS = { APPROVE: '审核通过', REJECT: '审核退回' };
const DECISION_TONES = { APPROVE: 'success', REJECT: 'danger' };
const LEVEL_LABELS = { PUBLIC: '公开', INSTITUTE: '研究所内部', PROJECT: '项目成员', PRIVATE: '私有' };
const LEVEL_TONES = { PUBLIC: 'success', INSTITUTE: 'info', PROJECT: 'accent', PRIVATE: 'muted' };
const MATERIAL_TYPE_LABELS = {
  PAPER_DRAFT: '论文初稿', PAPER_SUBMITTED: '论文投稿稿', PAPER_REVISED: '论文修改稿',
  PAPER_ACCEPTED: '论文录用稿', PAPER_PUBLISHED: '论文最终发表稿', CODE: '实验代码',
  RAW_DATA: '原始数据', DATA_DICT: '数据字典', CONFIG: '实验配置', LOG: '运行日志',
  RESULT: '实验结果', FIGURE: '图表', README: '环境与说明'
};
const MATERIAL_TYPE_KEYS = Object.keys(MATERIAL_TYPE_LABELS);
const PAPER_TYPES = ['PAPER_DRAFT', 'PAPER_SUBMITTED', 'PAPER_REVISED', 'PAPER_ACCEPTED', 'PAPER_PUBLISHED'];
const ACCESS_LEVEL_LABELS = { PUBLIC: '公开', RESTRICTED: '受限' };
const ACCESS_LEVEL_TONES = { PUBLIC: 'success', RESTRICTED: 'warn' };
const PERSON_TYPE_LABELS = { INTERNAL: '内部人员', EXTERNAL: '外部作者' };
const PERSON_STATUS_LABELS = { ACTIVE: '在职', LEFT: '已离所' };
const ACCOUNT_STATUS_LABELS = { ENABLED: '启用', DISABLED: '停用', NONE: '未开通' };
const SCOPE_LABELS = { MATERIAL: '材料维护', EXPERIMENT: '实验维护', ALL: '材料与实验' };
const RUN_STATUS_LABELS = { RUNNING: '运行中', SUCCESS: '成功', FAILED: '失败' };
const RUN_STATUS_TONES = { RUNNING: 'info', SUCCESS: 'success', FAILED: 'danger' };
const PAPER_SUBMISSION_LABELS = {
  DRAFT: '准备中', SUBMITTED: '已投稿', UNDER_REVIEW: '审稿中', ACCEPTED: '已录用',
  PUBLISHED: '已发表', REJECTED: '已拒稿'
};
const CONFIRMATION_ACTION_LABELS = { CONFIRM: '确认', WITHDRAW: '撤回确认', OBJECT: '提出异议' };
const DEMO_ACCOUNTS = [
  ['admin', '赵敏 · 研究所管理员'], ['limingyuan', '李明远 · 论文负责人'],
  ['zhangqian', '张倩 · 共同作者'], ['chenhao', '陈浩 · 共同作者/负责人'],
  ['zhouwenbin', '周文彬 · 外部作者'], ['wangxiao', '王晓 · 数据使用者'],
  ['liuqiang', '刘强 · 授权维护成员']
];

const state = {
  actor: null,
  view: 'overview',
  todo: null,
  overview: [],
  papersQuery: { q: '', batch_status: '' },
  papers: [],
  paperId: null,
  paper: null,
  paperTab: 'info',
  paperPersons: null,
  batchId: null,
  batch: null,
  experimentsByPaper: [],
  sharing: null,
  adminData: null,
  auditRows: [],
  auditFilter: { action: '', target_type: '' },
  archive: []
};

// ============================================================
// 基础工具
// ============================================================
function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
  });
}
function dash(value) {
  return value === null || value === undefined || value === '' ? '—' : esc(value);
}
function fmt(value) {
  return value === null || value === undefined || value === '' ? '—' : esc(value);
}
function shortHash(hash) {
  if (!hash) return '—';
  const text = String(hash);
  return esc(text.slice(0, 12)) + '…';
}
function badge(text, tone) {
  return '<span class="badge ' + (tone || 'muted') + '">' + esc(text) + '</span>';
}
function batchBadge(status) {
  if (!status) return badge('无进行中批次', 'outline');
  return badge(BATCH_STATUS_LABELS[status] || status, BATCH_STATUS_TONES[status] || 'muted');
}
function confirmationBadge(status) {
  const value = status || 'PENDING';
  return badge(CONFIRMATION_LABELS[value] || value, CONFIRMATION_TONES[value] || 'muted');
}
function requestBadge(status) {
  return badge(REQUEST_LABELS[status] || status, REQUEST_TONES[status] || 'muted');
}
function levelBadge(level) {
  return badge(LEVEL_LABELS[level] || level || '—', LEVEL_TONES[level] || 'muted');
}
function accessBadge(level) {
  return badge(ACCESS_LEVEL_LABELS[level] || level, ACCESS_LEVEL_TONES[level] || 'warn');
}
function roleBadges(roles) {
  if (!roles || !roles.length) return '<span class="soft small">未分配角色</span>';
  return roles.map(function (role) {
    return '<span class="pill">' + esc(role.role_name || role.role_code) + '</span>';
  }).join('');
}
function pageHead(title, subtitleHtml, actionsHtml) {
  return '<div class="page-head"><div><h1>' + esc(title) + '</h1>' +
    (subtitleHtml ? '<div class="sub">' + subtitleHtml + '</div>' : '') +
    '</div>' +
    (actionsHtml ? '<div class="page-actions">' + actionsHtml + '</div>' : '') +
    '</div>';
}
function emptyBox(title, text) {
  return '<div class="empty"><span class="big">◇</span><strong>' + esc(title) + '</strong>' +
    (text ? '<div class="small">' + esc(text) + '</div>' : '') + '</div>';
}
function noticeBox(html, tone) {
  return '<div class="notice ' + (tone || '') + '">' + html + '</div>';
}
function progressBar(confirmed, total) {
  const a = Number(confirmed || 0);
  const b = Number(total || 0);
  const pct = b > 0 ? Math.min(100, Math.round(a * 100 / b)) : 0;
  return '<div class="progress" title="' + a + ' / ' + b + '"><span style="width:' + pct + '%"></span></div>';
}
function isAdmin() {
  return !!(state.actor && (state.actor.roles || []).some(function (r) { return r.role_code === 'INSTITUTE_ADMIN'; }));
}
function hasRole(code) {
  return !!(state.actor && (state.actor.roles || []).some(function (r) { return r.role_code === code; }));
}
function actorRoleNames() {
  if (!state.actor) return '';
  return (state.actor.roles || []).map(function (r) { return r.role_name || r.role_code; }).join('、') || '未分配角色';
}
function routeError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}
function versionOptions(materials, types) {
  const options = [];
  (materials || []).forEach(function (material) {
    if (types.indexOf(material.material_type) === -1) return;
    (material.versions || []).forEach(function (version) {
      options.push('<option value="' + version.version_id + '">' + esc(material.name) + ' · v' +
        esc(version.version_no) + ' · ' + esc(version.file_name) +
        (version.access_level === 'RESTRICTED' ? '（受限）' : '') + '</option>');
    });
  });
  return options.join('');
}
function paperVersionLabel(materials, versionId) {
  let label = '#' + versionId;
  (materials || []).forEach(function (material) {
    (material.versions || []).forEach(function (version) {
      if (Number(version.version_id) === Number(versionId)) {
        label = material.name + ' v' + version.version_no + ' · ' + version.file_name;
      }
    });
  });
  return label;
}
function batchVersionLabel(materials, versionId) {
  for (const material of (materials || [])) {
    if (Number(material.version_id) === Number(versionId)) {
      return (material.material_name || MATERIAL_TYPE_LABELS[material.material_type] || material.material_type) +
        ' v' + material.version_no + ' · ' + (material.file_name || '文件');
    }
  }
  return '版本 #' + versionId;
}
function jsonText(value) {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value); } catch (err) { return String(value); }
}
function submitFormBlock(formHtml, checked) {
  return '<details' + (checked ? ' open' : '') + '><summary>展开填写</summary><div class="details-body">' +
    formHtml + '</div></details>';
}

// ============================================================
// API 与错误处理
// ============================================================
async function api(path, options) {
  const opts = options || {};
  const init = { method: opts.method || 'GET', credentials: 'same-origin', headers: {} };
  if (opts.form) {
    init.body = opts.form;
  } else if (opts.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  let response;
  try {
    response = await fetch('/api' + path, init);
  } catch (err) {
    throw routeError('NETWORK', '无法连接服务器，请确认平台服务正在运行。');
  }
  let payload = null;
  try { payload = await response.json(); } catch (err) { payload = null; }
  if (!response.ok || !payload || payload.ok !== true) {
    const code = payload && payload.error && payload.error.code ? payload.error.code : 'HTTP_' + response.status;
    const message = payload && payload.error && payload.error.message ? payload.error.message : '请求失败，请稍后重试。';
    const err = routeError(code, message);
    err.status = response.status;
    throw err;
  }
  return payload.data;
}

const $app = document.getElementById('app');
const $toast = document.getElementById('toast');

function showToast(message, type) {
  const node = document.createElement('div');
  node.className = 'toast ' + (type || 'info');
  node.textContent = message;
  $toast.appendChild(node);
  window.setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 4200);
}
function handleError(err) {
  const message = err && err.message ? err.message : '操作失败，请重试。';
  if (err && err.code === 'E4010') {
    state.actor = null;
    renderLogin('登录已失效，请重新登录。');
    return;
  }
  showToast(message + (err && err.code && String(err.code).charAt(0) === 'E' ? '（' + err.code + '）' : ''), 'error');
  const loginError = document.getElementById('login-error');
  if (loginError) {
    loginError.textContent = message;
    loginError.classList.add('show');
  }
}

// ============================================================
// 登录与主框架
// ============================================================
function renderLogin(message) {
  const demo = DEMO_ACCOUNTS.map(function (item) {
    return '<button type="button" class="demo-account" data-action="fill-login" data-login="' + item[0] + '">' + esc(item[1]) + '</button>';
  }).join('');
  $app.innerHTML = '<div class="login-page"><div class="login-card">' +
    '<div class="login-side">' +
      '<div class="login-brand"><div class="mark">🌿</div><div><div class="brand-title">科研数据汇交平台</div><div class="brand-sub">Research Data Submission</div></div></div>' +
      '<div><h1>科研论文原始数据<br>汇交管理平台</h1>' +
      '<p>面向研究所的论文、材料、作者确认、送审归档与实验追溯一体化管理。每一次确认、每一份版本、每一个实验运行都留有可回查的记录。</p>' +
      '<div class="side-points"><div><span>01</span>批次冻结与全程留痕</div><div><span>02</span>作者逐人确认与异议处理</div><div><span>03</span>实验版本精确追溯</div><div><span>04</span>材料共享按版本授权</div></div></div>' +
      '<div class="side-foot">数据库系统概论 · 2026-2027 学年大作业</div>' +
    '</div>' +
    '<div class="login-form-wrap">' +
      '<h2>登录工作台</h2><div class="sub">使用平台账号登录，账号由研究所管理员开通。</div>' +
      '<div id="login-error" class="login-error' + (message ? ' show' : '') + '">' + esc(message || '') + '</div>' +
      '<form data-form="login">' +
        '<div class="form-field"><label for="login_name">登录名</label><input id="login_name" name="login_name" autocomplete="username" placeholder="例如 limingyuan" required></div>' +
        '<div class="form-field"><label for="password">密码</label><input id="password" name="password" type="password" autocomplete="current-password" placeholder="请输入密码" required></div>' +
        '<button class="btn primary login-submit" type="submit">登录</button>' +
      '</form>' +
      '<div class="demo-box"><div class="title">演示账号（统一初始密码 Srhd#2026，点击账号可自动填入登录名）</div>' +
      '<div class="demo-accounts">' + demo + '</div>' +
      '<div class="demo-hint">赵敏：管理员；李明远：论文负责人；周文彬：待确认的外部作者；王晓：数据使用者。</div></div>' +
    '</div>' +
  '</div></div>';
}

function navItems() {
  const items = [
    { key: 'overview', href: '#/overview', label: '工作台', icon: '⌂', group: '业务' },
    { key: 'papers', href: '#/papers', label: '论文与材料', icon: '▤', group: '业务' },
    { key: 'experiments', href: '#/experiments', label: '实验追溯', icon: '◉', group: '业务' },
    { key: 'sharing', href: '#/sharing', label: '共享访问', icon: '⇄', group: '业务' },
    { key: 'archive', href: '#/archive', label: '归档查看', icon: '▣', group: '管理与追溯' }
  ];
  if (isAdmin()) {
    items.push({ key: 'reviewboard', href: '#/reviewboard', label: '审核看板', icon: '✓', group: '管理与追溯' });
    items.push({ key: 'admin', href: '#/admin', label: '人员与账号', icon: '☺', group: '管理与追溯' });
    items.push({ key: 'audit', href: '#/audit', label: '操作审计', icon: '≡', group: '管理与追溯' });
  }
  return items;
}

function renderShell(inner) {
  const activeKey = state.view === 'batches' ? 'papers' : (state.view === 'papers' ? 'papers' : state.view);
  const items = navItems();
  const groups = ['业务', '管理与追溯'];
  let navHtml = '';
  groups.forEach(function (group) {
    const groupItems = items.filter(function (item) { return item.group === group; });
    if (!groupItems.length) return;
    navHtml += '<div class="nav-label">' + group + '</div>';
    navHtml += groupItems.map(function (item) {
      return '<a href="' + item.href + '" class="' + (item.key === activeKey ? 'active' : '') + '">' +
        '<span class="ico">' + item.icon + '</span>' + esc(item.label) + '</a>';
    }).join('');
  });
  const actor = state.actor;
  const initial = actor && actor.name ? actor.name.slice(0, 1) : '?';
  $app.innerHTML = '<div class="layout">' +
    '<aside class="sidebar">' +
      '<div class="brand"><div class="brand-mark">🌿</div><div><div class="brand-title">科研数据汇交</div><div class="brand-sub">原始数据管理平台</div></div></div>' +
      '<nav class="nav">' + navHtml + '</nav>' +
      '<div class="side-foot"><div class="side-user"><div class="avatar">' + esc(initial) + '</div>' +
        '<div class="who"><strong>' + esc(actor.name) + '</strong><span>' + esc(actor.login_name) + ' · ' + esc(actorRoleNames()) + '</span></div></div></div>' +
    '</aside>' +
    '<div class="main">' +
      '<header class="topbar"><div class="org"><span class="dot"></span><div><strong>' + esc(actor.institute_name) + '</strong>' +
        '<div class="code">' + esc(actor.institute_code) + ' · ' + esc(actor.person_type === 'EXTERNAL' ? '外部作者' : '内部人员') + '</div></div></div>' +
        '<div class="topbar-right"><span class="role-chip">' + roleBadges(actor.roles) + '</span>' +
        '<button type="button" class="btn ghost small" data-action="logout">退出登录</button></div></header>' +
      '<main class="content">' + inner + '</main>' +
    '</div>' +
  '</div>';
}

function renderFatal(err) {
  if (!state.actor) { renderLogin(err && err.message ? err.message : ''); return; }
  const message = err && err.message ? err.message : '页面加载失败。';
  const code = err && err.code ? err.code : '';
  renderShell('<div class="fatal"><div class="icon">🍂</div><h1>无法打开该页面</h1>' +
    '<p class="muted">' + esc(message) + '</p>' +
    (code ? '<p class="soft small">错误码：' + esc(code) + '</p>' : '') +
    '<div class="spacer"></div><a class="btn primary" href="#/overview">返回工作台</a></div>');
}

// ============================================================
// 路由与数据加载
// ============================================================
async function route() {
  if (!state.actor) { renderLogin(); return; }
  let raw = location.hash || '';
  if (raw.charAt(0) === '#') raw = raw.slice(1);
  if (raw.charAt(0) === '/') raw = raw.slice(1);
  const parts = raw.split('/').filter(function (p) { return p.length > 0; }).map(function (p) {
    try { return decodeURIComponent(p); } catch (err) { return p; }
  });
  const view = parts[0] || 'overview';
  state.view = view;
  try {
    if (view === 'overview') {
      const results = await Promise.all([api('/todo'), api('/overview')]);
      state.todo = results[0];
      state.overview = results[1];
      renderOverview();
      return;
    }
    if (view === 'papers') {
      if (parts[1]) {
        const id = Number(parts[1]);
        if (!Number.isInteger(id) || id <= 0) throw routeError('E4000', '论文编号不合法。');
        state.paperId = id;
        state.paperTab = parts[2] || 'info';
        if (['info', 'authors', 'maintainers', 'materials', 'experiments', 'batches'].indexOf(state.paperTab) === -1) state.paperTab = 'info';
        state.paper = await api('/papers/' + id);
        state.paperPersons = null;
        if ((state.paperTab === 'authors' || state.paperTab === 'maintainers') &&
            state.paper.permissions.can_manage_paper && !state.paper.active_batch_id) {
          state.paperPersons = await api('/papers/' + id + '/persons');
        }
        renderPaperDetail();
        return;
      }
      const params = [];
      if (state.papersQuery.q) params.push('q=' + encodeURIComponent(state.papersQuery.q));
      if (state.papersQuery.batch_status) params.push('batch_status=' + encodeURIComponent(state.papersQuery.batch_status));
      state.papers = await api('/papers' + (params.length ? '?' + params.join('&') : ''));
      renderPapersList();
      return;
    }
    if (view === 'batches') {
      if (!parts[1]) { history.replaceState(null, '', '#/papers'); return route(); }
      const id = Number(parts[1]);
      if (!Number.isInteger(id) || id <= 0) throw routeError('E4000', '批次编号不合法。');
      state.batchId = id;
      state.batch = await api('/batches/' + id);
      renderBatchDetail();
      return;
    }
    if (view === 'experiments') {
      const papers = await api('/papers');
      const collected = [];
      for (const paper of papers) {
        try {
          const experiments = await api('/papers/' + paper.paper_id + '/experiments');
          collected.push({ paper_id: paper.paper_id, title: paper.title, experiments: experiments });
        } catch (err) {
          if (err.code !== 'E4003' && err.code !== 'E4010') throw err;
        }
      }
      state.experimentsByPaper = collected;
      renderExperimentsPage();
      return;
    }
    if (view === 'sharing') {
      if (!state.sharing) state.sharing = {};
      const adminRequests = isAdmin() ? await api('/admin/access-requests') : Promise.resolve([]);
      const results = await Promise.all([api('/access-requests/my'), api('/access-grants/my'), adminRequests]);
      state.sharing = { myRequests: results[0], myGrants: results[1], adminRequests: results[2] };
      renderSharingPage();
      return;
    }
    if (view === 'archive') {
      state.archive = await api('/archive');
      renderArchivePage();
      return;
    }
    if (view === 'reviewboard') {
      if (!isAdmin()) throw routeError('E4003', '仅研究所管理员可以查看审核看板。');
      state.overview = await api('/overview');
      renderReviewBoard();
      return;
    }
    if (view === 'admin') {
      if (!isAdmin()) throw routeError('E4003', '仅研究所管理员可以访问人员与账号管理。');
      const results = await Promise.all([api('/admin/institute'), api('/admin/persons')]);
      state.adminData = { institute: results[0], persons: results[1].persons, role_definitions: results[1].role_definitions };
      renderAdminPage();
      return;
    }
    if (view === 'audit') {
      if (!isAdmin()) throw routeError('E4003', '仅研究所管理员可以查看操作审计。');
      const params = ['limit=200'];
      if (state.auditFilter.action) params.push('action=' + encodeURIComponent(state.auditFilter.action));
      if (state.auditFilter.target_type) params.push('target_type=' + encodeURIComponent(state.auditFilter.target_type));
      state.auditRows = await api('/admin/audit?' + params.join('&'));
      renderAuditPage();
      return;
    }
    history.replaceState(null, '', '#/overview');
    return route();
  } catch (err) {
    if (err && err.code === 'E4010') {
      state.actor = null;
      renderLogin('登录已失效，请重新登录。');
      return;
    }
    renderFatal(err);
  }
}

// ============================================================
// 渲染辅助
// ============================================================
function kvItem(label, valueHtml, full) {
  return '<div class="kv' + (full ? ' full' : '') + '"><div class="k">' + esc(label) + '</div>' +
    '<div class="v">' + (valueHtml == null || valueHtml === '' ? '—' : valueHtml) + '</div></div>';
}
function selectOptions(labels, selected) {
  return Object.keys(labels).map(function (key) {
    return '<option value="' + key + '"' + (key === selected ? ' selected' : '') + '>' + esc(labels[key]) + '</option>';
  }).join('');
}
function statCard(label, value, tone) {
  return '<div class="stat"><div class="label">' + esc(label) + '</div><div class="value ' + (tone || '') + '">' + esc(value) + '</div></div>';
}
function todoLinkItem(title, sub, href, actionLabel) {
  return '<div class="list-item"><div class="info"><strong>' + title + '</strong><div class="sub">' + sub + '</div></div>' +
    '<a class="btn small primary" href="' + href + '">' + esc(actionLabel) + '</a></div>';
}
function paperLevelChip(level) {
  return levelBadge(level);
}

// ============================================================
// 工作台
// ============================================================
function renderOverview() {
  const actor = state.actor;
  const todo = state.todo || {};
  const counts = todo.counts || {};
  const parts = [];
  parts.push(pageHead('工作台', '当前账号：' + esc(actor.name) + '（' + esc(actorRoleNames()) + '）。这里汇总了待办、可见论文的当前批次与确认进度。',
    '<a class="btn" href="#/papers">浏览论文与材料</a><a class="btn" href="#/sharing">共享访问</a>'));
  parts.push('<div class="stat-grid">' +
    statCard('待我确认', counts.confirmations || 0) +
    statCard('管理员提醒', counts.reminders || 0, 'accent') +
    statCard('待提交送审', counts.submits || 0) +
    statCard('待受理/审核', counts.review || 0) +
    statCard('待审批访问', counts.access_approvals || 0, 'accent') +
    statCard('我的访问申请', counts.my_requests || 0, 'accent') +
    statCard('我的有效授权', counts.my_grants || 0) +
    '</div>');

  const sections = [];
  if ((todo.reminders || []).length) {
    sections.push('<div class="card todo-card"><div class="card-head"><div><div class="card-title">管理员提醒</div>' +
      '<div class="card-sub">管理员已提醒您处理以下批次；完成对应操作后，旧提醒将不再出现在待办中。</div></div>' +
      '<span class="badge accent">' + todo.reminders.length + ' 项</span></div><div class="todo-body"><div class="list">' +
      todo.reminders.map(function (item) {
        return todoLinkItem(esc(item.paper_title),
          '批次 #' + esc(item.batch_no) + ' · ' + esc(item.message || '请尽快处理。') +
          ' · ' + esc(item.operator_name || '研究所管理员') + ' · ' + esc(item.created_at || ''),
          '#/batches/' + item.batch_id, item.kind === 'SUBMIT' ? '去提交' : '去确认');
      }).join('') + '</div></div></div>');
  }
  if ((todo.confirmations || []).length) {
    sections.push('<div class="card todo-card"><div class="card-head"><div><div class="card-title">待我确认的作者批次</div>' +
      '<div class="card-sub">请在批次详情中逐人确认；如对内容有异议，可填写理由提出异议。</div></div>' +
      '<span class="badge warn">' + todo.confirmations.length + ' 项</span></div><div class="todo-body"><div class="list">' +
      todo.confirmations.map(function (item) {
        return todoLinkItem(esc(item.paper_title),
          '批次 #' + esc(item.batch_no) + ' · 已确认 ' + esc(item.confirmed_total) + '/' + esc(item.author_total) +
          ' · 我的状态：' + esc(CONFIRMATION_LABELS[item.my_status || 'PENDING'] || item.my_status),
          '#/batches/' + item.batch_id, '去确认');
      }).join('') + '</div></div></div>');
  }
  if ((todo.submits || []).length) {
    sections.push('<div class="card todo-card"><div class="card-head"><div><div class="card-title">待我提交送审</div>' +
      '<div class="card-sub">全部作者已确认，可提交管理员受理。</div></div><span class="badge info">' + todo.submits.length + ' 项</span></div>' +
      '<div class="todo-body"><div class="list">' + todo.submits.map(function (item) {
        return todoLinkItem(esc(item.paper_title), '批次 #' + esc(item.batch_no) + ' · 已确认 ' + esc(item.confirmed_total) + '/' + esc(item.author_total) +
          ' · 提交后将进入 PENDING_REVIEW', '#/batches/' + item.batch_id, '去提交');
      }).join('') + '</div></div></div>');
  }
  if ((todo.review || []).length) {
    sections.push('<div class="card todo-card"><div class="card-head"><div><div class="card-title">待我受理或审核的批次</div>' +
      '<div class="card-sub">受理后进入审核，可作出审核通过归档或审核退回结论。</div></div><span class="badge purple">' + todo.review.length + ' 项</span></div>' +
      '<div class="todo-body"><div class="list">' + todo.review.map(function (item) {
        return todoLinkItem(esc(item.paper_title), '批次 #' + esc(item.batch_no) + ' · ' + esc(item.owner_name) + ' · ' + (BATCH_STATUS_LABELS[item.status] || item.status) +
          ' · 提交单：' + (SUBMISSION_LABELS[item.submission_status] || '尚未生成'), '#/batches/' + item.batch_id, '去审核');
      }).join('') + '</div></div></div>');
  }
  if ((todo.access_approvals || []).length) {
    sections.push('<div class="card todo-card"><div class="card-head"><div><div class="card-title">待我审批的材料访问申请</div>' +
      '<div class="card-sub">请核对申请理由与材料版本，批准后仅对应版本获得下载授权。</div></div><span class="badge accent">' + todo.access_approvals.length + ' 项</span></div>' +
      '<div class="todo-body"><div class="list">' + todo.access_approvals.map(function (item) {
        return todoLinkItem(esc(item.applicant_name) + ' 申请 ' + esc(item.paper_title),
          esc(item.material_name) + ' v' + esc(item.version_no) + ' · ' + esc(item.file_name), '#/sharing', '去审批');
      }).join('') + '</div></div></div>');
  }
  if ((todo.my_requests || []).length) {
    sections.push('<div class="card todo-card"><div class="card-head"><div><div class="card-title">我提交的访问申请</div>' +
      '<div class="card-sub">审批通过后将在“我的有效授权”中出现，仅对应版本可下载。</div></div><span class="badge warn">' + todo.my_requests.length + ' 项</span></div>' +
      '<div class="todo-body"><div class="list">' + todo.my_requests.map(function (item) {
        return todoLinkItem(esc(item.paper_title), esc(item.material_name) + ' v' + esc(item.version_no) + ' · ' + esc(REQUEST_LABELS[item.status] || item.status),
          '#/sharing', '查看申请');
      }).join('') + '</div></div></div>');
  }
  if ((todo.my_grants || []).length) {
    sections.push('<div class="card todo-card"><div class="card-head"><div><div class="card-title">我获得的版本授权</div>' +
      '<div class="card-sub">授权精确到材料版本，不自动继承到后续新版本。</div></div><span class="badge success">' + todo.my_grants.length + ' 项</span></div>' +
      '<div class="todo-body"><div class="list">' + todo.my_grants.map(function (item) {
        return todoLinkItem(esc(item.paper_title), esc(item.material_name) + ' v' + esc(item.version_no) + ' · ' + esc(item.file_name),
          '#/sharing', '查看授权');
      }).join('') + '</div></div></div>');
  }

  parts.push('<div class="section-title">我的待办</div>');
  if (sections.length) {
    parts.push(sections.join(''));
  } else {
    parts.push(emptyBox('当前没有待办事项', '新任务出现时会显示在这里。'));
  }

  parts.push('<div class="section-title">论文与当前批次进度</div>');
  if ((state.overview || []).length) {
    const rows = state.overview.map(function (item) {
      let batchCell = '—';
      if (item.batch_id) {
        const progress = item.progress;
        const extra = [];
        if (progress) {
          if ((progress.pending_names || []).length) extra.push('未确认：' + esc(progress.pending_names.join('、')));
          if ((progress.objection_names || []).length) extra.push('异议：' + esc(progress.objection_names.join('、')));
        }
        batchCell = '<a href="#/batches/' + item.batch_id + '"><strong>批次 #' + esc(item.batch_no) + '</strong></a> ' + batchBadge(item.batch_status) +
          '<div class="flex small" style="margin-top:6px">' + progressBar(item.confirmed_total, item.author_total) +
          '<span>' + esc(item.confirmed_total || 0) + ' / ' + esc(item.author_total || 0) + ' 已确认</span></div>' +
          (extra.length ? '<div class="sub small" style="margin-top:4px">' + extra.join('<br>') + '</div>' : '');
      }
      let reviewCell = '—';
      if (item.submission_status) {
        reviewCell = badge(SUBMISSION_LABELS[item.submission_status] || item.submission_status, SUBMISSION_TONES[item.submission_status] || 'muted');
        if (item.review_decision) reviewCell += ' ' + badge(DECISION_LABELS[item.review_decision] || item.review_decision, DECISION_TONES[item.review_decision] || 'muted');
      }
      return '<tr>' +
        '<td><a href="#/papers/' + item.paper_id + '/info"><strong>' + esc(item.paper_title) + '</strong></a></td>' +
        '<td>' + esc(item.owner_name) + '</td>' +
        '<td>' + levelBadge(item.public_level) + '</td>' +
        '<td>' + batchCell + '</td>' +
        '<td>' + reviewCell + '</td>' +
        '<td><a class="btn small" href="#/papers/' + item.paper_id + '/info">查看论文</a></td>' +
        '</tr>';
    }).join('');
    parts.push('<div class="table-wrap"><table><thead><tr><th>论文</th><th>负责人</th><th>公开范围</th><th>当前批次</th><th>提交与审核</th><th>操作</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>');
  } else {
    parts.push(emptyBox('暂无可见论文', '使用论文负责人账号创建论文后，会出现在这里。'));
  }
  renderShell(parts.join(''));
}

// ============================================================
// 论文列表
// ============================================================
function renderPapersList() {
  const parts = [];
  parts.push(pageHead('论文与材料', '查看您有权访问的论文、作者、材料版本、实验记录与批次。公开范围与材料授权均在后端校验。',
    '<a class="btn" href="#/experiments">实验追溯</a>'));
  const q = state.papersQuery || { q: '', batch_status: '' };
  const statusOptions = Object.keys(BATCH_STATUS_LABELS).map(function (key) {
    return '<option value="' + key + '"' + (key === q.batch_status ? ' selected' : '') + '>' + esc(BATCH_STATUS_LABELS[key]) + '</option>';
  }).join('');
  parts.push('<div class="card flat"><form data-form="search-papers"><div class="form-inline">' +
    '<div class="form-field" style="flex:2"><label>关键词</label><input name="q" value="' + esc(q.q) + '" placeholder="标题、摘要、关键词或负责人"></div>' +
    '<div class="form-field"><label>当前批次状态</label><select name="batch_status"><option value="">全部</option>' + statusOptions + '</select></div>' +
    '<button class="btn primary" type="submit">筛选</button>' +
    '<button class="btn" type="button" data-action="reset-paper-filter">清空条件</button>' +
    '</div></form></div>');
  if (hasRole('PAPER_OWNER')) {
    parts.push(submitFormBlock(
      '<form data-form="create-paper"><div class="form-grid">' +
      '<div class="form-field span-2"><label class="required">论文标题</label><input name="title" maxlength="300" required placeholder="请输入论文中文或英文标题"></div>' +
      '<div class="form-field span-2"><label>摘要</label><textarea name="abstract" rows="3" placeholder="简要说明研究问题、方法与数据"></textarea></div>' +
      '<div class="form-field"><label>关键词</label><input name="keywords" placeholder="用分号分隔"></div>' +
      '<div class="form-field"><label>研究方向</label><input name="research_field"></div>' +
      '<div class="form-field"><label>期刊/会议</label><input name="venue"></div>' +
      '<div class="form-field"><label>DOI</label><input name="doi" placeholder="可留空"></div>' +
      '<div class="form-field"><label>投稿状态</label><select name="submission_status">' + selectOptions(PAPER_SUBMISSION_LABELS, 'DRAFT') + '</select></div>' +
      '<div class="form-field"><label>公开范围</label><select name="public_level">' + selectOptions(LEVEL_LABELS, 'INSTITUTE') + '</select>' +
      '<span class="hint">公开范围决定论文的发现上限；受限版本仍需按版本授权下载。</span></div>' +
      '</div><div class="form-actions"><button class="btn primary" type="submit">创建论文</button></div></form>', false));
  }
  if ((state.papers || []).length) {
    const rows = state.papers.map(function (paper) {
      const batchCell = paper.active_batch_id
        ? '<a href="#/batches/' + paper.active_batch_id + '">批次 #' + esc(paper.active_batch_no) + '</a> ' + batchBadge(paper.active_batch_status)
        : '—';
      return '<tr>' +
        '<td><a href="#/papers/' + paper.paper_id + '/info"><strong>' + esc(paper.title) + '</strong></a>' +
        '<div class="sub">' + esc(paper.research_field || '未填写研究方向') + (paper.venue ? ' · ' + esc(paper.venue) : '') + '</div></td>' +
        '<td>' + esc(paper.owner_name) + '</td>' +
        '<td>' + levelBadge(paper.public_level) + '</td>' +
        '<td>' + batchCell + '</td>' +
        '<td>' + esc(PAPER_SUBMISSION_LABELS[paper.submission_status] || paper.submission_status) + '</td>' +
        '<td><a class="btn small" href="#/papers/' + paper.paper_id + '/info">查看</a></td>' +
        '</tr>';
    }).join('');
    parts.push('<div class="table-wrap"><table><thead><tr><th>论文</th><th>负责人</th><th>公开范围</th><th>当前批次</th><th>投稿状态</th><th>操作</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>');
  } else {
    parts.push(emptyBox('没有符合条件的论文', q.q || q.batch_status ? '可尝试清空筛选条件。' : '使用论文负责人账号创建论文后显示。'));
  }
  renderShell(parts.join(''));
}

// ============================================================
// 论文详情
// ============================================================
function renderPaperDetail() {
  const pd = state.paper;
  if (!pd) { renderFatal(routeError('E4040', '论文数据尚未加载。')); return; }
  const paper = pd.paper;
  const perms = pd.permissions || {};
  const parts = [];
  parts.push('<div class="breadcrumb"><a href="#/papers">论文与材料</a><span class="sep">/</span><span>' + esc(paper.title) + '</span></div>');
  const actions = [];
  if (pd.active_batch_id) actions.push('<a class="btn primary" href="#/batches/' + pd.active_batch_id + '">当前批次</a>');
  actions.push('<a class="btn" href="#/papers/' + paper.paper_id + '/batches">批次记录（' + pd.batches.length + '）</a>');
  const sub = '<div class="flex">' + levelBadge(paper.public_level) +
    badge(PAPER_SUBMISSION_LABELS[paper.submission_status] || paper.submission_status, 'muted') +
    (pd.active_batch_id ? batchBadge(pd.batches.find(function (b) { return b.batch_id === pd.active_batch_id; })?.status || '') : '') +
    '<span class="small muted">负责人：' + esc(paper.owner_name) + ' · ' + esc(paper.institute_name) + '</span></div>' +
    (paper.abstract ? '<div style="margin-top:8px">' + esc(paper.abstract) + '</div>' : '');
  parts.push(pageHead(paper.title, sub, actions.join('')));
  if (pd.restricted_view) {
    parts.push(noticeBox('您当前仅通过指定材料版本的访问授权看到本论文。页面只展示被授权的版本，作者、批次与实验等非授权元数据不在此视图中展示。', 'info'));
  }
  const tabDefs = [
    ['info', '基本信息', null],
    ['authors', '作者名单', pd.authors ? pd.authors.length : 0],
    ['maintainers', '维护成员', (pd.maintainers || []).filter(function (m) { return !m.revoked_at; }).length],
    ['materials', '材料版本', pd.materials ? pd.materials.length : 0],
    ['experiments', '实验与追溯', (pd.experiments || []).length],
    ['batches', '批次记录', (pd.batches || []).length]
  ];
  parts.push('<div class="tabs">' + tabDefs.map(function (t) {
    return '<a class="tab ' + (state.paperTab === t[0] ? 'active' : '') + '" href="#/papers/' + paper.paper_id + '/' + t[0] + '">' +
      esc(t[1]) + (t[2] !== null ? '<span class="count">' + t[2] + '</span>' : '') + '</a>';
  }).join('') + '</div>');
  if (state.paperTab === 'authors') parts.push(renderPaperAuthorsTab(pd));
  else if (state.paperTab === 'maintainers') parts.push(renderPaperMaintainersTab(pd));
  else if (state.paperTab === 'materials') parts.push(renderPaperMaterialsTab(pd));
  else if (state.paperTab === 'experiments') parts.push('<div class="section-title">实验记录与结果追溯</div>' + renderExperimentArea(pd.experiments || [], pd.materials || [], perms.can_manage_experiments, paper.paper_id));
  else if (state.paperTab === 'batches') parts.push(renderPaperBatchesTab(pd, paper));
  else parts.push(renderPaperInfoTab(pd));
  renderShell(parts.join(''));
}

function renderPaperInfoTab(pd) {
  const paper = pd.paper;
  const perms = pd.permissions || {};
  const parts = [];
  parts.push('<div class="card"><div class="card-head"><div><div class="card-title">论文基本信息</div>' +
    '<div class="card-sub">修改论文信息不会回写已冻结的批次快照。</div></div></div>' +
    '<div class="kv-grid">' +
    kvItem('论文标题', esc(paper.title), true) +
    kvItem('摘要', esc(paper.abstract || '未填写'), true) +
    kvItem('关键词', esc(paper.keywords || '未填写')) +
    kvItem('研究方向', esc(paper.research_field || '未填写')) +
    kvItem('期刊/会议', esc(paper.venue || '未填写')) +
    kvItem('DOI', esc(paper.doi || '未填写')) +
    kvItem('投稿状态', badge(PAPER_SUBMISSION_LABELS[paper.submission_status] || paper.submission_status, 'muted')) +
    kvItem('公开范围', levelBadge(paper.public_level)) +
    kvItem('论文负责人', esc(paper.owner_name)) +
    kvItem('所属研究所', esc(paper.institute_name)) +
    kvItem('创建时间', esc(paper.created_at)) +
    kvItem('最近更新时间', esc(paper.updated_at)) +
    '</div></div>');
  if (perms.can_manage_paper && !pd.active_batch_id) {
    parts.push(submitFormBlock(
      '<form data-form="update-paper"><div class="form-grid">' +
      '<div class="form-field span-2"><label class="required">论文标题</label><input name="title" maxlength="300" required value="' + esc(paper.title) + '"></div>' +
      '<div class="form-field span-2"><label>摘要</label><textarea name="abstract" rows="4">' + esc(paper.abstract || '') + '</textarea></div>' +
      '<div class="form-field"><label>关键词</label><input name="keywords" value="' + esc(paper.keywords || '') + '"></div>' +
      '<div class="form-field"><label>研究方向</label><input name="research_field" value="' + esc(paper.research_field || '') + '"></div>' +
      '<div class="form-field"><label>期刊/会议</label><input name="venue" value="' + esc(paper.venue || '') + '"></div>' +
      '<div class="form-field"><label>DOI</label><input name="doi" value="' + esc(paper.doi || '') + '"></div>' +
      '<div class="form-field"><label>投稿状态</label><select name="submission_status">' + selectOptions(PAPER_SUBMISSION_LABELS, paper.submission_status) + '</select></div>' +
      '<div class="form-field"><label>公开范围</label><select name="public_level">' + selectOptions(LEVEL_LABELS, paper.public_level) + '</select>' +
      '<span class="hint">修改公开范围只影响之后的发现与访问，不追溯扩大既有版本授权。</span></div>' +
      '</div><div class="form-actions"><button class="btn primary" type="submit">保存论文信息</button></div></form>', false));
  } else if (perms.can_manage_paper && pd.active_batch_id) {
    parts.push(noticeBox('当前存在未结束批次，论文信息与作者名单已进入冻结流程；如需修改，请先撤回或完成当前批次。', 'warn'));
  } else if (!perms.can_manage_paper) {
    parts.push(noticeBox('只有论文负责人可以修改论文信息。', ''));
  }
  return parts.join('');
}

function renderPaperAuthorsTab(pd) {
  const perms = pd.permissions || {};
  const editable = !!(perms.can_manage_paper && !pd.active_batch_id);
  const parts = [];
  if (pd.restricted_view) {
    parts.push(emptyBox('作者信息不在当前授权视图中', '指定版本授权仅展示被授权的材料版本。'));
    return parts.join('');
  }
  if (!(pd.authors || []).length) {
    parts.push(emptyBox('尚未设置作者名单', '论文负责人可以在下方添加作者。'));
  } else {
    const rows = pd.authors.map(function (author) {
      return '<tr>' +
        '<td>' + esc(author.author_order) + '</td>' +
        '<td><strong>' + esc(author.name) + '</strong><div class="sub">' + esc(author.staff_no || '') + ' · ' + esc(PERSON_TYPE_LABELS[author.author_type] || author.author_type) + '</div></td>' +
        '<td>' + esc(author.title || '—') + '</td>' +
        '<td>' + esc(author.affiliation || '—') + '</td>' +
        '<td>' + (Number(author.is_corresponding) ? badge('通讯作者', 'accent') : '<span class="soft">—</span>') + '</td>' +
        '<td>' + badge(PERSON_STATUS_LABELS[author.person_status] || author.person_status, author.person_status === 'ACTIVE' ? 'success' : 'muted') + '</td>' +
        '</tr>';
    }).join('');
    parts.push('<div class="table-wrap"><table><thead><tr><th>顺序</th><th>作者</th><th>职称/年级</th><th>单位</th><th>通讯作者</th><th>在所状态</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>');
    parts.push('<div class="spacer"></div>');
  }
  if (editable) {
    const candidates = state.paperPersons || [];
    if (!candidates.length) {
      parts.push(noticeBox('当前研究所没有可在职作者候选。请管理员先在“人员与账号”中维护人员。', 'warn'));
    } else {
      const existingMap = {};
      pd.authors.forEach(function (author) { existingMap[author.person_id] = author; });
      const rows = candidates.map(function (person) {
        const existing = existingMap[person.person_id];
        const checked = existing ? ' checked' : '';
        const orderValue = existing ? esc(existing.author_order) : '';
        const corr = existing && Number(existing.is_corresponding) ? ' checked' : '';
        const aff = existing ? esc(existing.affiliation || '') : '';
        return '<tr>' +
          '<td><input type="checkbox" data-role="pick" data-person-id="' + person.person_id + '"' + checked + '></td>' +
          '<td><strong>' + esc(person.name) + '</strong><div class="sub">' + esc(person.staff_no) + ' · ' + esc(PERSON_TYPE_LABELS[person.person_type] || person.person_type) + ' · ' + esc(person.title || '—') + '</div></td>' +
          '<td>' + roleBadges(person.roles) + '</td>' +
          '<td><input class="cell-input num" type="number" min="1" data-role="order" data-person-id="' + person.person_id + '" value="' + orderValue + '" placeholder="顺序"></td>' +
          '<td><label class="checkbox-line"><input type="checkbox" data-role="corr" data-person-id="' + person.person_id + '"' + corr + '> 通讯</label></td>' +
          '<td><input class="cell-input" type="text" maxlength="200" data-role="affil" data-person-id="' + person.person_id + '" value="' + aff + '" placeholder="作者单位"></td>' +
          '</tr>';
      }).join('');
      parts.push('<div class="section-title">调整作者名单（新建批次前）</div>');
      parts.push('<form data-form="set-authors"><div class="table-wrap"><table><thead><tr><th>选用</th><th>人员</th><th>角色</th><th>顺序</th><th>通讯作者</th><th>单位</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table></div>' +
        '<div class="form-actions"><button class="btn primary" type="submit">保存作者名单</button>' +
        '<span class="small muted">至少选择一位作者并指定一位通讯作者；作者顺序不能重复。</span></div></form>');
      parts.push('<div class="spacer"></div>');
      parts.push(noticeBox('调整作者名单后不会自动改变任何已有批次。您需要回到“批次记录”新建批次，所有作者将在新批次中重新确认。', 'info'));
    }
  } else if (!pd.active_batch_id) {
    parts.push(noticeBox('只有论文负责人可以调整作者名单。', ''));
  } else {
    parts.push(noticeBox('当前存在未结束批次，作者名单已冻结。旧批次的确认记录与名单快照不会被覆盖；如需调整作者，请先撤回或完成当前批次，再新建批次。', 'warn'));
  }
  return parts.join('');
}

function renderPaperMaintainersTab(pd) {
  const perms = pd.permissions || {};
  const owner = !!(perms.can_manage_paper || perms.can_manage_maintainers);
  const parts = [];
  const maintainers = pd.maintainers || [];
  if (!maintainers.length) {
    parts.push(emptyBox('尚未授予维护成员', '负责人可在下方为具有“授权维护成员”角色的人员授予材料或实验维护权限。'));
  } else {
    const rows = maintainers.map(function (m) {
      const active = !m.revoked_at;
      return '<tr>' +
        '<td><strong>' + esc(m.name) + '</strong><div class="sub">' + esc(m.staff_no || '') + ' · ' + esc(PERSON_STATUS_LABELS[m.person_status] || m.person_status || '') + '</div></td>' +
        '<td>' + esc(SCOPE_LABELS[m.scope] || m.scope) + '</td>' +
        '<td>' + esc(m.granted_by_name || '—') + '<div class="sub">' + esc(m.granted_at || '') + '</div></td>' +
        '<td>' + (active ? badge('有效', 'success') : badge('已撤销', 'muted')) + (m.revoked_at ? '<div class="sub">' + esc(m.revoked_at) + '</div>' : '') + '</td>' +
        '<td>' + (owner && active ? '<button type="button" class="btn small danger" data-action="revoke-maintainer" data-person-id="' + m.person_id + '">撤销授权</button>' : '—') + '</td>' +
        '</tr>';
    }).join('');
    parts.push('<div class="table-wrap"><table><thead><tr><th>成员</th><th>授权范围</th><th>授予人 / 时间</th><th>状态</th><th>操作</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>');
    parts.push('<div class="spacer"></div>');
  }
  if (owner && !pd.restricted_view) {
    const candidates = (state.paperPersons || []).filter(function (person) {
      const active = (person.roles || []).some(function (r) { return r.role_code === 'MAINTAINER'; });
      const already = maintainers.some(function (m) { return m.person_id === person.person_id && !m.revoked_at; });
      return active && person.status === 'ACTIVE' && person.person_id !== Number(pd.paper.owner_person_id) && !already;
    });
    parts.push(submitFormBlock(
      '<form data-form="add-maintainer"><div class="form-inline">' +
      '<div class="form-field" style="flex:2"><label>维护成员</label><select name="person_id" required><option value="">请选择</option>' +
      candidates.map(function (p) {
        return '<option value="' + p.person_id + '">' + esc(p.name) + '（' + esc(p.staff_no) + '）</option>';
      }).join('') + '</select></div>' +
      '<div class="form-field"><label>授权范围</label><select name="scope">' + selectOptions(SCOPE_LABELS, 'ALL') + '</select></div>' +
      '<button class="btn primary" type="submit">授予维护权限</button>' +
      '</div>' +
      (candidates.length ? '' : '<div class="small muted" style="margin-top:8px">暂无候选人员：需先在“人员与账号”中为在职人员分配“授权维护成员”角色，且该人员尚未成为本论文的有效维护成员。</div>') +
      '</form>', false));
  } else if (pd.restricted_view) {
    parts.push(noticeBox('当前授权视图不展示维护成员信息。', ''));
  } else {
    parts.push(noticeBox('只有论文负责人可以授予或撤销维护权限。', ''));
  }
  parts.push(noticeBox('维护权限只用于协同维护材料与实验，不会自动赋予管理员审核权，也不会绕过受限材料版本的下载授权。', 'info'));
  return parts.join('');
}

function renderPaperMaterialsTab(pd) {
  const perms = pd.permissions || {};
  const paper = pd.paper;
  const parts = [];
  if (pd.restricted_view) {
    parts.push(noticeBox('您当前仅获得下述被授权材料版本的访问权限；其他版本及其他材料不可见，授权不会自动扩展到后续新版本。', 'info'));
  }
  if (perms.can_manage_materials) {
    parts.push(submitFormBlock(
      '<form data-form="new-material"><div class="form-grid">' +
      '<div class="form-field"><label class="required">材料类型</label><select name="material_type" required>' + selectOptions(MATERIAL_TYPE_LABELS, 'PAPER_DRAFT') + '</select></div>' +
      '<div class="form-field"><label class="required">材料名称</label><input name="name" maxlength="200" required placeholder="例如：论文修改稿"></div>' +
      '<div class="form-field"><label class="required">上传文件</label><input type="file" name="file" required></div>' +
      '<div class="form-field"><label>版本访问级别</label><select name="access_level">' + selectOptions(ACCESS_LEVEL_LABELS, 'RESTRICTED') + '</select>' +
      '<span class="hint">PUBLIC：论文可见受众可直接下载；RESTRICTED：需按版本授权。</span></div>' +
      '<div class="form-field span-2"><label>材料说明</label><textarea name="description" rows="2" maxlength="500"></textarea></div>' +
      '</div><div class="form-actions"><button class="btn primary" type="submit">创建材料并上传 V1</button></div></form>', false));
  }
  if (!(pd.materials || []).length) {
    parts.push(emptyBox('暂无可见材料版本', pd.restricted_view ? '您尚未获得该论文任何版本的访问授权。' : '上传材料后将显示在这里。'));
  }
  (pd.materials || []).forEach(function (material) {
    const versions = material.versions || [];
    const rows = versions.map(function (v) {
      let actionHtml = '';
      if (v.download_allowed) {
        actionHtml += '<a class="btn small" href="/api/versions/' + v.version_id + '/download">下载</a>';
      } else {
        actionHtml += badge('无下载权限', 'warn');
        if (perms.can_apply_access && v.access_level === 'RESTRICTED') {
          actionHtml += ' <button type="button" class="btn small accent" data-action="request-access" data-version-id="' + v.version_id + '" data-file-name="' + esc(v.file_name) + '">申请访问</button>';
        }
      }
      if (v.has_active_grant) actionHtml += ' ' + badge('已获版本授权', 'success');
      return '<div class="version-row"><div class="vmeta">' +
        '<div class="vtitle">' + badge('v' + v.version_no, 'outline') + esc(v.file_name) + accessBadge(v.access_level) + '</div>' +
        '<div class="vsub"><span>上传人：' + esc(v.uploader_name || '—') + '</span><span>' + esc(v.uploaded_at || '') + '</span>' +
        '<span>' + esc(v.file_format || '') + ' · ' + esc(v.file_size == null ? '—' : v.file_size) + ' B</span>' +
        '<span class="hash" title="' + esc(v.sha256 || '') + '">SHA-256 ' + shortHash(v.sha256) + '</span></div>' +
        '<div class="vsub">' + (v.change_note ? '修改说明：' + esc(v.change_note) : '未填写修改说明') + '</div>' +
        '</div><div class="vactions">' + actionHtml + '</div></div>';
    }).join('');
    parts.push('<div class="card material-card"><div class="card-head"><div><div class="card-title">' +
      esc(material.name) + ' ' + badge(MATERIAL_TYPE_LABELS[material.material_type] || material.material_type, 'muted') + '</div>' +
      '<div class="card-sub">' + esc(material.description || '无材料说明') + ' · 创建人 ' + esc(material.created_by_name || '—') + '</div></div>' +
      '<span class="badge outline">' + versions.length + ' 个版本</span></div>' +
      (rows || '<div class="soft small">暂无可见版本</div>') +
      (perms.can_manage_materials ? submitFormBlock(
        '<form data-form="new-version" data-material-id="' + material.material_id + '"><div class="form-grid">' +
        '<div class="form-field"><label class="required">新版本文件</label><input type="file" name="file" required></div>' +
        '<div class="form-field"><label>版本访问级别</label><select name="access_level">' + selectOptions(ACCESS_LEVEL_LABELS, 'RESTRICTED') + '</select></div>' +
        '<div class="form-field span-2"><label class="required">修改说明</label><input name="change_note" maxlength="500" required placeholder="说明本版本相对旧版本的修改内容"></div>' +
        '</div><div class="form-actions"><button class="btn primary" type="submit">上传新版本</button></div></form>', false) : '') +
      '</div>');
  });
  if (perms.can_manage_materials) {
    parts.push(noticeBox('新上传的材料版本不会自动加入已有批次或自动获得授权；如需进入一个新批次，请在“批次记录”中新建批次并通知作者重新确认。', 'info'));
  }
  return parts.join('');
}

function renderPaperBatchesTab(pd, paper) {
  const perms = pd.permissions || {};
  const parts = [];
  if (pd.active_batch_id) {
    parts.push(noticeBox('当前存在未结束批次（#' + esc((pd.batches.find(function (b) { return b.batch_id === pd.active_batch_id; }) || {}).batch_no || '') + '）。同一论文同时只能有一个未结束批次；完成或撤回后才能新建批次。', 'warn'));
  }
  if (perms.can_create_batch) {
    const paperVersions = versionOptions(pd.materials || [], PAPER_TYPES);
    parts.push(submitFormBlock(
      '<form data-form="create-batch"><div class="form-grid">' +
      '<div class="form-field"><label>创建方式</label><select name="mode"><option value="open">保存并立即发起作者确认</option><option value="draft">仅保存为草稿</option></select>' +
      '<span class="hint">草稿仍可删除；草稿不进入作者确认流程。</span></div>' +
      '<div class="form-field"><label>论文版本（用于批次快照）</label><select name="paper_version_id"><option value="">自动选择最新论文版本</option>' + paperVersions + '</select></div>' +
      '</div>' +
      '<div class="notice info" style="margin-top:4px">系统将按材料当前最新版本生成冻结清单，并自动纳入已完成运行的代码、数据、日志与结果版本。若缺少论文版本、代码、原始数据、配置、日志、结果或有效实验运行，将无法发起确认。</div>' +
      '<div class="form-actions"><button class="btn primary" type="submit">新建批次</button></div></form>', false));
  } else if (pd.active_batch_id) {
    parts.push(noticeBox('当前批次未结束，暂不能新建批次。', ''));
  } else if (!pd.permissions.is_owner) {
    parts.push(noticeBox('只有论文负责人可以新建批次。', ''));
  }
  if (!(pd.batches || []).length) {
    parts.push(emptyBox('尚未创建批次', '新建批次后，作者可在“待办”中逐人确认。'));
  } else {
    const rows = pd.batches.map(function (b) {
      let submission = '—';
      if (b.submission_status) submission = badge(SUBMISSION_LABELS[b.submission_status] || b.submission_status, SUBMISSION_TONES[b.submission_status] || 'muted');
      if (b.review_decision) submission += ' ' + badge(DECISION_LABELS[b.review_decision] || b.review_decision, DECISION_TONES[b.review_decision] || 'muted');
      return '<tr>' +
        '<td><a href="#/batches/' + b.batch_id + '"><strong>批次 #' + esc(b.batch_no) + '</strong></a><div class="sub">发起人：' + esc(b.initiator_name || '—') + '</div></td>' +
        '<td>' + batchBadge(b.status) + '</td>' +
        '<td><div class="flex">' + progressBar(b.confirmed_total, b.author_total) +
        '<span>' + esc(b.confirmed_total || 0) + ' / ' + esc(b.author_total || 0) + '</span></div>' +
        (Number(b.objection_total || 0) > 0 ? '<div class="sub">异议 ' + esc(b.objection_total) + ' 人</div>' : '') + '</td>' +
        '<td>' + submission + '</td>' +
        '<td>' + esc(b.opened_at || b.created_at || '—') + '</td>' +
        '<td><a class="btn small" href="#/batches/' + b.batch_id + '">查看批次</a></td>' +
        '</tr>';
    }).join('');
    parts.push('<div class="table-wrap"><table><thead><tr><th>批次</th><th>状态</th><th>确认进度</th><th>提交与审核</th><th>开启时间</th><th>操作</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>');
  }
  parts.push('<div class="spacer"></div>');
  parts.push(noticeBox('每个批次保存独立的论文、作者、材料版本与实验环境快照。修改作者或材料后，旧批次的快照与确认记录保持不变；新批次必须由全部作者重新确认。', 'info'));
  return parts.join('');
}

// ============================================================
// 实验追溯渲染
// ============================================================
function renderRunVersionLabel(run, field, fallbackId) {
  if (field === 'code' && run.code_file_name) return 'v' + (run.code_version_no || '?') + ' · ' + run.code_file_name;
  if (field === 'data' && run.data_file_name) return 'v' + (run.data_version_no || '?') + ' · ' + run.data_file_name;
  if (field === 'log' && run.log_file_name) return 'v' + (run.log_version_no || '?') + ' · ' + run.log_file_name;
  return fallbackId ? '版本 #' + fallbackId : '未关联';
}

function renderRunBlock(run, results, canManage, paperId, materials, resultAction) {
  const parts = [];
  const status = run.run_status || 'RUNNING';
  parts.push('<div class="run-card"><div class="run-head"><div><div class="name">运行 #' + esc(run.run_id) + ' · ' + esc(RUN_STATUS_LABELS[status] || status) + '</div>' +
    '<div class="sub small muted">操作人：' + esc(run.operator_name || ('人员 #' + (run.operator_person_id || '—'))) +
    ' · 开始：' + esc(run.started_at || '—') + ' · 结束：' + esc(run.ended_at || '—') + '</div></div>' +
    badge(RUN_STATUS_LABELS[status] || status, RUN_STATUS_TONES[status] || 'muted') + '</div>' +
    '<div class="kv-grid">' +
    kvItem('代码版本', esc(renderRunVersionLabel(run, 'code', run.code_version_id))) +
    kvItem('数据版本', esc(renderRunVersionLabel(run, 'data', run.data_version_id))) +
    kvItem('日志版本', esc(renderRunVersionLabel(run, 'log', run.log_version_id))) +
    kvItem('硬件环境', esc(run.hw_env || '未填写')) +
    kvItem('软件环境', esc(run.sw_env || '未填写')) +
    kvItem('参数（不可被最新版本替代）', '<pre class="param">' + esc(run.param_text || '未填写参数') + '</pre>', true) +
    '</div>');
  const resultList = results || run.results || [];
  parts.push('<div class="spacer"></div><div class="small muted" style="margin-bottom:2px">运行结果</div>');
  if (!resultList.length) {
    parts.push('<div class="small soft">尚未登记该运行的结果。</div>');
  } else {
    resultList.forEach(function (r) {
      let extra = '';
      if (resultAction) {
        extra = resultAction(r);
      } else if (paperId) {
        extra = '<a class="small" href="#/papers/' + paperId + '/materials">前往材料页下载结果版本</a>';
      }
      parts.push('<div class="result-line"><span class="fig">' + esc(r.figure_no || '结果') + '</span><div>' +
        '<strong>' + esc(r.file_name || ('结果版本 #' + r.result_version_id)) + '</strong> <span class="soft">v' + esc(r.version_no || '?') + '</span>' +
        (r.metric_summary ? '<div>指标摘要：' + esc(r.metric_summary) + '</div>' : '') +
        (r.conclusion ? '<div>结论：' + esc(r.conclusion) + '</div>' : '') +
        (extra ? '<div style="margin-top:4px">' + extra + '</div>' : '') +
        '</div></div>');
    });
  }
  if (canManage) {
    const resultOptions = versionOptions(materials || [], ['RESULT']);
    parts.push('<div class="spacer"></div>' + submitFormBlock(
      '<form data-form="create-result" data-run-id="' + run.run_id + '"><div class="form-grid">' +
      '<div class="form-field"><label class="required">结果材料版本</label><select name="result_version_id" required><option value="">请选择</option>' + resultOptions + '</select>' +
      (resultOptions ? '' : '<span class="hint">请先在“材料版本”中上传类型为“实验结果”的材料版本。</span>') + '</div>' +
      '<div class="form-field"><label>图表编号</label><input name="figure_no" maxlength="50" placeholder="例如 图1"></div>' +
      '<div class="form-field span-2"><label>指标摘要</label><input name="metric_summary" maxlength="300" placeholder="例如 Accuracy=0.912, F1=0.897"></div>' +
      '<div class="form-field span-2"><label class="required">结论</label><textarea name="conclusion" rows="2" maxlength="500" required placeholder="说明该运行结果支持或否定的结论"></textarea></div>' +
      '</div><div class="form-actions"><button class="btn primary" type="submit">登记结果</button></div></form>', false));
  }
  parts.push('</div>');
  return parts.join('');
}

function renderRunForm(experimentId, materials) {
  const codeOptions = versionOptions(materials || [], ['CODE']);
  const dataOptions = versionOptions(materials || [], ['RAW_DATA']);
  const logOptions = versionOptions(materials || [], ['LOG']);
  return submitFormBlock(
    '<form data-form="create-run" data-experiment-id="' + experimentId + '"><div class="form-grid">' +
    '<div class="form-field"><label class="required">实际使用的代码版本</label><select name="code_version_id" required><option value="">请选择</option>' + codeOptions + '</select></div>' +
    '<div class="form-field"><label class="required">实际使用的数据版本</label><select name="data_version_id" required><option value="">请选择</option>' + dataOptions + '</select></div>' +
    '<div class="form-field"><label class="required">实际使用的日志版本</label><select name="log_version_id" required><option value="">请选择</option>' + logOptions + '</select></div>' +
    '<div class="form-field"><label>运行状态</label><select name="run_status"><option value="">自动判断（填写结束时间则记为 SUCCESS）</option>' +
    '<option value="RUNNING">运行中（不可填写结束时间）</option><option value="SUCCESS">成功</option><option value="FAILED">失败</option></select></div>' +
    '<div class="form-field"><label>开始时间</label><input type="datetime-local" name="started_at"></div>' +
    '<div class="form-field"><label>结束时间</label><input type="datetime-local" name="ended_at"><span class="hint">SUCCESS / FAILED 必须填写结束时间。</span></div>' +
    '<div class="form-field span-2"><label class="required">实验参数</label><textarea name="param_text" rows="2" required placeholder="例如：seed=42, batch_size=64, epochs=10"></textarea></div>' +
    '<div class="form-field"><label class="required">硬件环境</label><input name="hw_env" maxlength="300" required placeholder="CPU / 内存 / GPU"></div>' +
    '<div class="form-field"><label class="required">软件环境（含关键软件版本）</label><input name="sw_env" maxlength="300" required placeholder="系统、Python、PyTorch、CUDA 等版本"></div>' +
    '</div><div class="form-actions"><button class="btn primary" type="submit">登记实验运行</button></div></form>', false);
}

function renderExperimentArea(experiments, materials, canManage, paperId) {
  const parts = [];
  if (canManage) {
    parts.push(submitFormBlock(
      '<form data-form="create-experiment"><div class="form-grid">' +
      '<div class="form-field"><label class="required">实验标题</label><input name="title" maxlength="200" required placeholder="例如：多模态时序建模对比实验"></div>' +
      '<div class="form-field"><label>评价指标</label><input name="metrics" maxlength="300" placeholder="例如：准确率、F1、运行时间"></div>' +
      '<div class="form-field span-2"><label class="required">实验目的</label><textarea name="purpose" rows="2" required></textarea></div>' +
      '<div class="form-field span-2"><label>实验方案</label><textarea name="plan" rows="2"></textarea></div>' +
      '</div><div class="form-actions"><button class="btn primary" type="submit">登记实验</button></div></form>', false));
  }
  if (!(experiments || []).length) {
    parts.push(emptyBox('尚未登记实验', '实验登记后，可继续登记运行并使用实际代码、数据、日志版本与结果进行追溯。'));
    return parts.join('');
  }
  experiments.forEach(function (exp) {
    const runs = exp.runs || [];
    parts.push('<div class="card"><div class="card-head"><div><div class="card-title">' + esc(exp.title || '未命名实验') + '</div>' +
      '<div class="card-sub">' + (exp.created_by_name ? '登记人：' + esc(exp.created_by_name) : '') +
      (exp.created_at ? ' · ' + esc(exp.created_at) : '') + '</div></div>' +
      '<span class="badge outline">' + runs.length + ' 次运行</span></div>' +
      '<div class="kv-grid">' +
      kvItem('实验目的', esc(exp.purpose || '—')) +
      kvItem('评价指标', esc(exp.metrics || '—')) +
      kvItem('实验方案', esc(exp.plan || '—'), true) +
      '</div>' +
      '<div class="section-title" style="margin-top:18px">运行记录与结果</div>');
    if (!runs.length) {
      parts.push('<div class="small soft">尚未登记运行。</div>');
    } else {
      runs.forEach(function (run) {
        parts.push(renderRunBlock(run, run.results || [], canManage, paperId, materials, null));
      });
    }
    if (canManage) parts.push(renderRunForm(exp.experiment_id, materials));
    parts.push('</div>');
  });
  return parts.join('');
}

function renderExperimentsPage() {
  const parts = [];
  parts.push(pageHead('实验追溯', '从结果反查运行、实际代码与数据版本、参数、软硬件环境和日志。不得以最新版本替代实际使用版本。',
    '<a class="btn" href="#/papers">论文与材料</a>'));
  let count = 0;
  (state.experimentsByPaper || []).forEach(function (item) {
    if (!(item.experiments || []).length) return;
    count += item.experiments.length;
    parts.push('<div class="section-title"><a href="#/papers/' + item.paper_id + '/experiments">' + esc(item.title) + '</a></div>');
    parts.push(renderExperimentArea(item.experiments, [], false, item.paper_id));
  });
  if (!count) parts.push(emptyBox('暂无可见的实验记录', '在论文详情的“实验与追溯”中可以登记实验、运行与结果。'));
  renderShell(parts.join(''));
}

// ============================================================
// 批次详情
// ============================================================
function batchActionButton(batchId, kind, label, tone) {
  return '<button type="button" class="btn ' + (tone || '') + '" data-action="batch-action" data-kind="' + kind + '" data-batch-id="' + batchId + '">' + esc(label) + '</button>';
}

function renderLogList(logs) {
  if (!logs || !logs.length) return emptyBox('暂无操作日志', '');
  return logs.map(function (log) {
    return '<div class="log-item"><div class="time">' + esc(log.created_at || '') + '</div>' +
      '<div class="action">' + badge(log.action || '操作', 'outline') +
      '<div class="sub">' + esc(log.operator_name || '系统') + (log.operator_login_name ? ' · ' + esc(log.operator_login_name) : '') + '</div></div>' +
      '<div class="detail">' + esc(jsonText(log.detail)) + '</div></div>';
  }).join('');
}

function renderBatchDetail() {
  const d = state.batch;
  if (!d) { renderFatal(routeError('E4040', '批次数据尚未加载。')); return; }
  const b = d.batch;
  const perm = d.permissions || {};
  const parts = [];
  parts.push('<div class="breadcrumb"><a href="#/papers">论文与材料</a><span class="sep">/</span>' +
    '<a href="#/papers/' + b.paper_id + '/batches">' + esc(b.paper_title) + '</a><span class="sep">/</span><span>批次 #' + esc(b.batch_no) + '</span></div>');
  const actionButtons = [];
  if (perm.can_open) actionButtons.push(batchActionButton(b.batch_id, 'open', '发起作者确认', 'primary'));
  if (perm.can_confirm) actionButtons.push(batchActionButton(b.batch_id, 'confirm', '本人确认本批次', 'primary'));
  if (perm.can_withdraw_own) actionButtons.push(batchActionButton(b.batch_id, 'withdraw-confirmation', '撤回我的确认', ''));
  if (perm.can_object) actionButtons.push(batchActionButton(b.batch_id, 'object', '提出异议', 'danger'));
  if (perm.can_submit) actionButtons.push(batchActionButton(b.batch_id, 'submit', '提交送审', 'primary'));
  if (perm.can_accept) actionButtons.push(batchActionButton(b.batch_id, 'accept', '受理送审', 'primary'));
  if (perm.can_decide) {
    actionButtons.push(batchActionButton(b.batch_id, 'approve', '审核通过并归档', 'primary'));
    actionButtons.push(batchActionButton(b.batch_id, 'reject', '审核退回', 'danger'));
  }
  if (perm.can_remind) actionButtons.push(batchActionButton(b.batch_id, 'remind',
    b.status === 'AUTHORS_CONFIRMED' ? '提醒负责人提交' : '发送确认提醒', 'accent'));
  if (perm.can_withdraw_batch) actionButtons.push(batchActionButton(b.batch_id, 'withdraw', '负责人整体撤回', 'danger'));
  if (perm.can_delete_draft) actionButtons.push(batchActionButton(b.batch_id, 'delete', '删除草稿', 'danger'));
  parts.push(pageHead('第 ' + b.batch_no + ' 批次汇交',
    '<div class="flex">' + batchBadge(b.status) +
    '<span class="small muted">论文：<a href="#/papers/' + b.paper_id + '/info">' + esc(b.paper_title) + '</a> · 负责人：' + esc(b.owner_name) +
    ' · 研究所：' + esc(b.institute_name) + '</span></div>',
    actionButtons.join('')));

  const confirmed = (d.authors || []).filter(function (a) { return a.confirmation_status === 'CONFIRMED'; }).length;
  const total = (d.authors || []).length;
  if (b.status === 'DRAFT') {
    parts.push(noticeBox('本批次为草稿，尚未发起作者确认。草稿可以删除；发起后所有作者将在新批次中逐人确认。', 'info'));
  } else if (b.status === 'PENDING_AUTHORS') {
    parts.push(noticeBox('本批次正在等待作者确认：已确认 ' + confirmed + ' / ' + total + '。全部作者确认后，负责人方可提交送审；管理员在提交前不得受理或作出审核结论。', 'warn'));
  } else if (b.status === 'AUTHORS_CONFIRMED') {
    parts.push(noticeBox('全部作者已确认，等待论文负责人提交送审。提交操作会锁定批次并校验全部作者确认状态。', 'info'));
  } else if (b.status === 'PENDING_REVIEW') {
    parts.push(noticeBox('批次已提交，等待研究所管理员受理。负责人仍可整体撤回，但管理员尚未受理前不得作出审核通过或退回结论。', 'info'));
  } else if (b.status === 'IN_REVIEW') {
    parts.push(noticeBox('管理员已受理，批次进入审核中。负责人不能整体撤回；只能由管理员作出审核通过归档或审核退回。', 'purple'));
  } else if (b.status === 'OBJECTION') {
    parts.push(noticeBox('作者提出异议，本轮确认已结束，批次关闭。异议理由：' + esc(b.close_reason || '—'), 'danger'));
  } else if (b.status === 'REJECTED') {
    parts.push(noticeBox('管理员审核退回，批次关闭。退回意见：' + esc(b.close_reason || '—') + '。如需继续汇交，请补充内容后新建批次并重新确认。', 'danger'));
  } else if (b.status === 'WITHDRAWN') {
    parts.push(noticeBox('本批次已被负责人整体撤回，批次关闭。撤回原因：' + esc(b.close_reason || '—'), ''));
  } else if (b.status === 'ARCHIVED') {
    parts.push(noticeBox('本批次审核通过并归档。归档不会自动公开材料；下载仍按论文公开范围与版本授权校验。归档批次不可再修改。', 'success'));
  }

  parts.push('<div class="card"><div class="card-head"><div><div class="card-title">批次概要与确认进度</div>' +
    '<div class="card-sub">批次快照、作者名单与确认记录独立保存，旧批次不随论文或材料后续修改而变化。</div></div></div>' +
    '<div class="flex" style="margin-bottom:14px">' + progressBar(confirmed, total) +
    '<strong>' + confirmed + ' / ' + total + '</strong><span class="muted">位作者已确认</span>' +
    (Number(b.batch_no) ? '<span class="badge outline">第 ' + esc(b.batch_no) + ' 批次</span>' : '') + '</div>' +
    '<div class="kv-grid">' +
    kvItem('批次状态', batchBadge(b.status)) +
    kvItem('论文', '<a href="#/papers/' + b.paper_id + '/info">' + esc(b.paper_title) + '</a>') +
    kvItem('发起人', esc(b.initiator_name || '—')) +
    kvItem('创建时间', esc(b.created_at || '—')) +
    kvItem('开启确认时间', esc(b.opened_at || '—')) +
    kvItem('提交时间', esc(b.submitted_at || '—')) +
    kvItem('关闭时间', esc(b.closed_at || '—')) +
    kvItem('关闭原因', esc(b.close_reason || '—')) +
    '</div></div>');

  // 作者名单
  parts.push('<div class="card"><div class="card-head"><div><div class="card-title">批次作者名单与确认状态</div>' +
    '<div class="card-sub">确认资格以本批次名单快照为准；作者本人确认、撤回或提出异议均记录在案。</div></div>' +
    '<span class="badge outline">' + total + ' 位作者</span></div>');
  if (!total) {
    parts.push(emptyBox('批次作者名单为空', '空作者名单不能通过全员确认，也不能提交送审。'));
  } else {
    const rows = d.authors.map(function (a) {
      const mine = Number(a.person_id) === Number(state.actor.person_id);
      return '<tr>' +
        '<td>' + esc(a.author_order) + '</td>' +
        '<td><strong>' + esc(a.name) + '</strong>' + (mine ? ' ' + badge('本人', 'accent') : '') +
        '<div class="sub">' + esc(PERSON_TYPE_LABELS[a.author_type] || a.author_type) + (Number(a.is_corresponding) ? ' · 通讯作者' : '') + '</div></td>' +
        '<td>' + esc(a.affiliation || '—') + '</td>' +
        '<td>' + confirmationBadge(a.confirmation_status) + '</td>' +
        '<td>' + esc(a.last_action_at || '—') + '</td>' +
        '<td>' + esc(a.remark || '—') + '</td>' +
        '</tr>';
    }).join('');
    parts.push('<div class="table-wrap"><table><thead><tr><th>顺序</th><th>作者</th><th>单位</th><th>确认状态</th><th>最近操作</th><th>意见</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>');
  }
  parts.push('</div>');

  // 快照
  const s = d.snapshot;
  parts.push('<div class="card"><div class="card-head"><div><div class="card-title">本批次冻结的论文快照</div>' +
    '<div class="card-sub">冻结时间：' + esc(s ? s.frozen_at : '—') + '</div></div></div>');
  if (!s) {
    parts.push(emptyBox('缺少论文快照', ''));
  } else {
    parts.push('<div class="kv-grid">' +
      kvItem('论文标题', esc(s.title), true) +
      kvItem('摘要', esc(s.abstract || '—'), true) +
      kvItem('关键词', esc(s.keywords || '—')) +
      kvItem('期刊/会议', esc(s.venue || '—')) +
      kvItem('DOI', esc(s.doi || '—')) +
      kvItem('公开范围', levelBadge(s.public_level)) +
      kvItem('冻结的论文版本', esc(paperVersionFromSnapshot(s))) +
      kvItem('论文版本 SHA-256', '<span class="hash">' + esc(s.paper_version_sha256 || '—') + '</span>') +
      '</div>');
  }
  parts.push('</div>');

  // 材料
  parts.push('<div class="card"><div class="card-head"><div><div class="card-title">本批次材料版本清单</div>' +
    '<div class="card-sub">清单记录材料版本号、文件与 SHA-256；授权精确到具体版本，不因材料更新自动扩大。</div></div>' +
    '<span class="badge outline">' + (d.materials || []).length + ' 个版本</span></div>');
  if (!(d.materials || []).length) {
    parts.push(emptyBox('本批次没有材料版本', ''));
  } else {
    const rows = d.materials.map(function (m) {
      let action = '—';
      if (m.download_allowed) {
        action = '<a class="btn small" href="/api/versions/' + m.version_id + '/download">下载</a>';
      } else {
        action = '<span class="badge warn">无下载权限</span> <a class="small" href="#/papers/' + b.paper_id + '/materials">前往论文材料页申请</a>';
      }
      return '<tr>' +
        '<td>' + badge(MATERIAL_TYPE_LABELS[m.material_type] || m.material_type, 'muted') + '</td>' +
        '<td>' + esc(m.material_name || '—') + '</td>' +
        '<td>v' + esc(m.version_no) + '</td>' +
        '<td>' + esc(m.file_name) + '<div class="sub">' + esc(m.file_format || '') + ' · ' + esc(m.file_size == null ? '—' : m.file_size) + ' B</div>' +
        '<div class="hash" title="' + esc(m.sha256 || '') + '">SHA-256 ' + shortHash(m.sha256) + '</div></td>' +
        '<td>' + accessBadge(m.access_level) + '</td>' +
        '<td>' + action + '</td>' +
        '</tr>';
    }).join('');
    parts.push('<div class="table-wrap"><table><thead><tr><th>类型</th><th>材料</th><th>版本</th><th>文件</th><th>访问级别</th><th>操作</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>');
  }
  parts.push('</div>');

  // 实验
  parts.push('<div class="card"><div class="card-head"><div><div class="card-title">本批次关联的实验、环境与结果</div>' +
    '<div class="card-sub">以下参数与软硬件环境为发起确认时冻结的快照，可据此复现实际运行。</div></div>' +
    '<span class="badge outline">' + (d.experiments || []).length + ' 次运行</span></div>');
  if (!(d.experiments || []).length) {
    parts.push(emptyBox('本批次未关联实验运行', ''));
  } else {
    (d.experiments || []).forEach(function (run) {
      const runResults = (d.results || []).filter(function (r) { return Number(r.run_id) === Number(run.run_id); });
      parts.push('<div class="run-card"><div class="run-head"><div><div class="name">运行 #' + esc(run.run_id) + ' · ' + esc(run.experiment_title || '实验') + '</div>' +
        '<div class="sub small muted">操作人：' + esc(run.operator_name || '—') + ' · 开始：' + esc(run.started_at || '—') + ' · 结束：' + esc(run.ended_at || '—') + '</div></div>' +
        badge(RUN_STATUS_LABELS[run.run_status] || run.run_status, RUN_STATUS_TONES[run.run_status] || 'muted') + '</div>' +
        '<div class="kv-grid">' +
        kvItem('代码版本', esc(batchVersionLabel(d.materials, run.code_version_id))) +
        kvItem('数据版本', esc(batchVersionLabel(d.materials, run.data_version_id))) +
        kvItem('日志版本', esc(batchVersionLabel(d.materials, run.log_version_id))) +
        kvItem('硬件环境（快照）', esc(run.hw_env_snapshot || run.hw_env || '未填写')) +
        kvItem('软件环境（快照）', esc(run.sw_env_snapshot || run.sw_env || '未填写')) +
        kvItem('参数（快照）', '<pre class="param">' + esc(run.params_snapshot || run.param_text || '未填写') + '</pre>', true) +
        '</div>');
      if (runResults.length) {
        parts.push('<div class="spacer"></div>');
        runResults.forEach(function (r) {
          const action = r.download_allowed
            ? '<a class="btn small" href="/api/versions/' + r.result_version_id + '/download">下载结果文件</a>'
            : '<span class="badge warn">无下载权限</span>';
          parts.push('<div class="result-line"><span class="fig">' + esc(r.figure_no || '结果') + '</span><div>' +
            '<strong>' + esc(r.file_name || '结果文件') + '</strong> <span class="soft">v' + esc(r.version_no || '?') + '</span>' +
            (r.metric_summary ? '<div>指标摘要：' + esc(r.metric_summary) + '</div>' : '') +
            (r.conclusion ? '<div>结论：' + esc(r.conclusion) + '</div>' : '') +
            '<div style="margin-top:4px">' + action + '</div></div></div>');
        });
      } else {
        parts.push('<div class="spacer"></div><div class="small soft">本运行未登记结果。</div>');
      }
      parts.push('</div>');
    });
  }
  parts.push('</div>');

  // 送审
  parts.push('<div class="card"><div class="card-head"><div><div class="card-title">送审与审核结论</div>' +
    '<div class="card-sub">提交送审、受理与审核结论均由服务端事务与状态校验保护。</div></div></div>');
  if (!d.submission) {
    parts.push(emptyBox('尚未提交送审', '全部作者确认后，由论文负责人提交。'));
  } else {
    const sub = d.submission;
    parts.push('<div class="kv-grid">' +
      kvItem('送审单', '#' + esc(sub.submission_id)) +
      kvItem('状态', badge(SUBMISSION_LABELS[sub.status] || sub.status, SUBMISSION_TONES[sub.status] || 'muted')) +
      kvItem('提交人', '人员 #' + esc(sub.submitter_person_id)) +
      kvItem('提交时间', esc(sub.submitted_at || '—')) +
      kvItem('受理人', sub.accepted_by_person_id ? '人员 #' + esc(sub.accepted_by_person_id) : '—') +
      kvItem('受理时间', esc(sub.accepted_at || '—')) +
      kvItem('审核人', sub.reviewer_person_id ? '人员 #' + esc(sub.reviewer_person_id) : '—') +
      kvItem('审核结论', sub.decision ? badge(DECISION_LABELS[sub.decision] || sub.decision, DECISION_TONES[sub.decision] || 'muted') : '—') +
      kvItem('审核意见', esc(sub.comment || '—'), true) +
      kvItem('审核时间', esc(sub.decided_at || '—')) +
      '</div>');
  }
  parts.push('</div>');

  // 历史
  parts.push('<div class="card"><div class="card-head"><div><div class="card-title">确认历史</div>' +
    '<div class="card-sub">每次确认、撤回、异议操作均追加记录，不覆盖旧记录。</div></div></div>');
  if (!(d.confirmation_history || []).length) {
    parts.push(emptyBox('暂无确认历史', ''));
  } else {
    const rows = d.confirmation_history.map(function (h) {
      return '<tr><td>' + esc(h.action_at || '') + '</td><td>' + esc(h.person_name || ('人员 #' + h.person_id)) + '</td>' +
        '<td>' + badge(CONFIRMATION_ACTION_LABELS[h.action] || h.action, h.action === 'CONFIRM' ? 'success' : (h.action === 'OBJECT' ? 'danger' : 'warn')) + '</td>' +
        '<td>' + esc(h.remark || '—') + '</td></tr>';
    }).join('');
    parts.push('<div class="table-wrap"><table><thead><tr><th>时间</th><th>作者</th><th>动作</th><th>说明</th></tr></thead><tbody>' + rows + '</tbody></table></div>');
  }
  parts.push('</div>');

  parts.push('<div class="card"><div class="card-head"><div><div class="card-title">批次阶段日志</div>' +
    '<div class="card-sub">由数据库触发器与应用写入，关键状态变化可审计。</div></div></div>' +
    renderLogList(d.logs || []) + '</div>');

  renderShell(parts.join(''));
}

function paperVersionFromSnapshot(s) {
  if (!s) return '—';
  return (s.paper_version_file || '论文版本') + ' v' + (s.paper_version_no || '?') +
    (s.paper_version_sha256 ? ' · SHA-256 ' + String(s.paper_version_sha256).slice(0, 12) + '…' : '');
}



// ============================================================
// 共享访问
// ============================================================
function renderSharingPage() {
  const sharing = state.sharing || {};
  const myGrants = sharing.myGrants || [];
  const myRequests = sharing.myRequests || [];
  const adminRequests = sharing.adminRequests || [];
  const parts = [];
  parts.push(pageHead('共享访问', '共享以材料版本为最小单位：申请、审批和下载都精确到具体版本；新版本不会自动继承旧版本授权。',
    '<a class="btn" href="#/papers">前往论文与材料</a>'));

  if (!hasRole('DATA_USER')) {
    parts.push(noticeBox('当前账号没有有效的“数据使用者”角色。如确需申请受限材料版本，请联系研究所管理员分配角色；已有版本授权仍可在本页下载。', ''));
  } else {
    parts.push(noticeBox('申请入口位于论文的“材料版本”页面：只有受限版本才会显示“申请访问”。获批后仅能下载被批准的这 1 个版本，其他版本和其他论文仍会被拒绝。', 'info'));
  }

  parts.push('<div class="section-title">我的有效授权</div>');
  if (!myGrants.length) {
    parts.push(emptyBox('暂无有效的版本授权', '在材料页面提交访问申请并经管理员批准后，授权会显示在这里。'));
  } else {
    const rows = myGrants.map(function (g) {
      return '<tr>' +
        '<td><a href="#/papers/' + g.paper_id + '/materials"><strong>' + esc(g.paper_title) + '</strong></a>' +
        '<div class="sub">' + esc(g.material_name) + ' v' + esc(g.version_no) + '</div></td>' +
        '<td>' + badge(MATERIAL_TYPE_LABELS[g.material_type] || g.material_type, 'muted') + ' ' + accessBadge(g.access_level) +
        '<div class="sub">' + esc(g.file_name) + '</div></td>' +
        '<td>' + esc(g.approved_at || '—') + '<div class="sub">' + esc(g.valid_from || '') + ' 至 ' + esc(g.valid_to || '长期有效') + '</div></td>' +
        '<td>' + esc(g.download_count || 0) + '</td>' +
        '<td><a class="btn small primary" href="/api/versions/' + g.version_id + '/download">下载该版本</a></td>' +
        '</tr>';
    }).join('');
    parts.push('<div class="table-wrap"><table><thead><tr><th>论文 / 材料版本</th><th>文件</th><th>授权时间与有效期</th><th>下载次数</th><th>操作</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>');
  }

  parts.push('<div class="section-title">我提交的访问申请</div>');
  if (!myRequests.length) {
    parts.push(emptyBox('尚未提交访问申请', '只有具有“数据使用者”角色、且能发现该论文的账号，才能对受限版本发起申请。'));
  } else {
    const rows = myRequests.map(function (r) {
      let result = '—';
      if (r.status === 'PENDING') result = '等待管理员审批';
      if (r.status === 'APPROVED') result = '已批准，授权有效';
      if (r.status === 'REJECTED') result = '已驳回：' + (r.decision_note || '未填写原因');
      if (r.status === 'CANCELLED') result = '申请人已取消';
      let action = '—';
      if (r.status === 'PENDING') {
        action = '<button type="button" class="btn small" data-action="cancel-request" data-request-id="' + r.request_id + '">取消申请</button>';
      }
      return '<tr>' +
        '<td><a href="#/papers/' + r.paper_id + '/materials"><strong>' + esc(r.paper_title) + '</strong></a>' +
        '<div class="sub">' + esc(r.material_name) + ' v' + esc(r.version_no) + ' · ' + esc(r.file_name) + '</div></td>' +
        '<td>' + esc(r.reason || '—') + '</td>' +
        '<td>' + requestBadge(r.status) + '</td>' +
        '<td>' + esc(r.created_at || '—') + '</td>' +
        '<td>' + esc(result) + (r.decided_by_name ? '<div class="sub">审批人：' + esc(r.decided_by_name) + ' · ' + esc(r.decided_at || '') + '</div>' : '') + '</td>' +
        '<td>' + action + '</td>' +
        '</tr>';
    }).join('');
    parts.push('<div class="table-wrap"><table><thead><tr><th>论文 / 材料版本</th><th>申请理由</th><th>状态</th><th>申请时间</th><th>审批结果</th><th>操作</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>');
  }

  if (isAdmin()) {
    parts.push('<div class="section-title">研究所共享申请审批</div>');
    parts.push(noticeBox('批准即创建与申请一一对应的版本授权；授权有效期可留空表示长期有效。驳回时必须填写审批意见。', 'info'));
    if (!adminRequests.length) {
      parts.push(emptyBox('暂无共享申请', '数据使用者在材料页面提交的申请会出现在这里。'));
    } else {
      const rows = adminRequests.map(function (r) {
        let manage = '';
        if (r.status === 'PENDING') {
          manage = '<form data-form="decide-access" data-request-id="' + r.request_id + '"><div class="form-inline">' +
            '<select name="decision" required><option value="APPROVE">批准并授权</option><option value="REJECT">驳回申请</option></select>' +
            '<input type="date" name="valid_to" title="授权有效期至；留空表示长期有效">' +
            '<input name="decision_note" maxlength="500" placeholder="审批意见（驳回必填）">' +
            '<button class="btn small primary" type="submit">提交</button>' +
            '</div><div class="hint">授权只覆盖本行材料版本，不继承到后续版本。</div></form>';
        } else {
          const bits = [];
          bits.push('<div>' + requestBadge(r.status) + '</div>');
          if (r.decided_by_name || r.decided_at) {
            bits.push('<div class="sub">' + esc(r.decided_by_name || '—') + ' · ' + esc(r.decided_at || '') + '</div>');
          }
          if (r.decision_note) bits.push('<div class="sub">意见：' + esc(r.decision_note) + '</div>');
          if (r.grant_id) {
            bits.push('<div class="sub">授权 ' + (r.revoked_at ? badge('已撤销', 'muted') : badge('有效', 'success')) +
              ' · 至 ' + esc(r.valid_to || '长期有效') + ' · 下载 ' + esc(r.download_count || 0) + ' 次</div>');
            if (!r.revoked_at) {
              bits.push('<button type="button" class="btn small danger" data-action="revoke-grant" data-grant-id="' + r.grant_id + '">撤销授权</button>');
            }
          }
          manage = bits.join('');
        }
        return '<tr>' +
          '<td><strong>' + esc(r.applicant_name) + '</strong><div class="sub">申请人 ID ' + esc(r.applicant_person_id) + '</div></td>' +
          '<td><a href="#/papers/' + r.paper_id + '/materials"><strong>' + esc(r.paper_title) + '</strong></a>' +
          '<div class="sub">' + esc(r.material_name) + ' v' + esc(r.version_no) + ' · ' + esc(r.file_name) + ' ' + accessBadge(r.access_level) + '</div></td>' +
          '<td>' + esc(r.reason || '—') + '</td>' +
          '<td>' + requestBadge(r.status) + '<div class="sub">' + esc(r.created_at || '') + '</div></td>' +
          '<td>' + manage + '</td>' +
          '</tr>';
      }).join('');
      parts.push('<div class="table-wrap"><table><thead><tr><th>申请人</th><th>材料版本</th><th>申请理由</th><th>状态</th><th>审批处理</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table></div>');
    }
  }
  renderShell(parts.join(''));
}

// ============================================================
// 归档查看
// ============================================================
function renderArchivePage() {
  const archive = state.archive || [];
  const parts = [];
  parts.push(pageHead('归档查看', '归档记录按批次冻结；归档不等于公开，下载仍受材料版本访问级别与授权控制。',
    '<a class="btn" href="#/papers">浏览论文与材料</a>'));
  parts.push(noticeBox('旧批次归档后仍可查看当时的论文快照、作者名单、材料版本、确认与审核结论；归档批次不可再修改。', 'info'));
  if (!archive.length) {
    parts.push(emptyBox('暂无已归档批次', '论文批次经管理员审核通过并归档后会显示在这里。'));
  } else {
    archive.forEach(function (item) {
      const rows = (item.batches || []).map(function (b) {
        return '<tr>' +
          '<td><a href="#/batches/' + b.batch_id + '"><strong>第 ' + esc(b.batch_no) + ' 批次</strong></a></td>' +
          '<td>' + batchBadge(b.status) + '</td>' +
          '<td>' + esc(b.closed_at || b.submitted_at || '—') + '</td>' +
          '<td>' + esc(b.close_reason || '—') + '</td>' +
          '<td><a class="btn small" href="#/batches/' + b.batch_id + '">查看归档批次</a></td>' +
          '</tr>';
      }).join('');
      parts.push('<div class="card"><div class="card-head"><div><div class="card-title">' + esc(item.paper_title) + '</div>' +
        '<div class="card-sub">负责人：' + esc(item.owner_name || '—') + ' · 论文公开范围：' + levelBadge(item.public_level) + '</div></div>' +
        '<a class="btn small" href="#/papers/' + item.paper_id + '/info">论文详情</a></div>' +
        (rows ? '<div class="table-wrap"><table><thead><tr><th>归档批次</th><th>状态</th><th>归档时间</th><th>结论说明</th><th>操作</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
          : emptyBox('该论文没有归档批次', '')) +
        '</div>');
    });
  }
  renderShell(parts.join(''));
}

// ============================================================
// 审核看板
// ============================================================
function reviewFilterOptions() {
  return [
    ['ALL', '全部在办批次'], ['DRAFT', '草稿'], ['PENDING_AUTHORS', '待作者确认'],
    ['AUTHORS_CONFIRMED', '作者已全部确认'], ['PENDING_REVIEW', '待管理员受理'], ['IN_REVIEW', '审核中']
  ];
}
function renderReviewBoard() {
  if (!state.reviewFilter) state.reviewFilter = 'ALL';
  const all = (state.overview || []).filter(function (item) { return !!item.batch_id; });
  const counts = { ALL: all.length };
  reviewFilterOptions().forEach(function (item) { counts[item[0]] = 0; });
  all.forEach(function (item) {
    counts[item.batch_status] = (counts[item.batch_status] || 0) + 1;
  });
  const filter = reviewFilterOptions().some(function (item) { return item[0] === state.reviewFilter; }) ? state.reviewFilter : 'ALL';
  state.reviewFilter = filter;
  const parts = [];
  parts.push(pageHead('审核看板', '管理员可在此查看本所论文当前在办批次的确认进度，并进入批次受理与审核。',
    '<a class="btn" href="#/overview">返回工作台</a>'));
  parts.push(noticeBox('看板展示由汇交总览视图汇总的当前批次与确认进度。负责人提交前，管理员不得受理；进入审核中后，只能由管理员作出通过或退回结论。', 'info'));
  parts.push('<div class="stat-grid">' +
    statCard('待受理', counts.PENDING_REVIEW || 0, 'warn') +
    statCard('审核中', counts.IN_REVIEW || 0, 'purple') +
    statCard('待作者确认', counts.PENDING_AUTHORS || 0) +
    statCard('作者已确认待提交', counts.AUTHORS_CONFIRMED || 0) +
    '</div>');
  parts.push('<div class="card flat"><div class="flex">' + reviewFilterOptions().map(function (item) {
    const active = item[0] === filter;
    return '<button type="button" class="btn small ' + (active ? 'primary' : '') + '" data-action="review-filter" data-status="' + item[0] + '">' +
      esc(item[1]) + '（' + esc(counts[item[0]] || 0) + '）</button>';
  }).join('') + '</div></div>');

  const rows = all.filter(function (item) { return filter === 'ALL' || item.batch_status === filter; });
  if (!rows.length) {
    parts.push(emptyBox('当前筛选下没有批次', '可以切换上方状态筛选查看其他在办批次。'));
  } else {
    const body = rows.map(function (item) {
      const progress = item.progress || { pending_names: [], objection_names: [] };
      const progressText = [];
      if ((progress.pending_names || []).length) progressText.push('<div class="sub">未确认：' + esc(progress.pending_names.join('、')) + '</div>');
      if ((progress.objection_names || []).length) progressText.push('<div class="sub">异议：' + esc(progress.objection_names.join('、')) + '</div>');
      let submission = '—';
      if (item.submission_status) {
        submission = badge(SUBMISSION_LABELS[item.submission_status] || item.submission_status, SUBMISSION_TONES[item.submission_status] || 'muted');
        if (item.review_decision) submission += ' ' + badge(DECISION_LABELS[item.review_decision] || item.review_decision, DECISION_TONES[item.review_decision] || 'muted');
      }
      return '<tr>' +
        '<td><a href="#/papers/' + item.paper_id + '/info"><strong>' + esc(item.paper_title) + '</strong></a></td>' +
        '<td>' + esc(item.owner_name) + '</td>' +
        '<td><a href="#/batches/' + item.batch_id + '"><strong>批次 #' + esc(item.batch_no) + '</strong></a></td>' +
        '<td>' + batchBadge(item.batch_status) + '</td>' +
        '<td><div class="flex">' + progressBar(item.confirmed_total, item.author_total) +
        '<span>' + esc(item.confirmed_total || 0) + ' / ' + esc(item.author_total || 0) + '</span></div>' + progressText.join('') + '</td>' +
        '<td>' + submission + '<div class="sub">' + esc(item.submitted_at || '') + '</div></td>' +
        '<td><a class="btn small" href="#/batches/' + item.batch_id + '">进入批次</a>' +
        (item.batch_status === 'PENDING_AUTHORS' || item.batch_status === 'AUTHORS_CONFIRMED'
          ? ' ' + batchActionButton(item.batch_id, 'remind',
            item.batch_status === 'PENDING_AUTHORS' ? '发送确认提醒' : '提醒负责人提交', 'accent')
          : '') + '</td>' +
        '</tr>';
    }).join('');
    parts.push('<div class="table-wrap"><table><thead><tr><th>论文</th><th>负责人</th><th>批次</th><th>状态</th><th>确认进度</th><th>提交与审核</th><th>操作</th></tr></thead>' +
      '<tbody>' + body + '</tbody></table></div>');
  }
  renderShell(parts.join(''));
}

// ============================================================
// 人员与账号管理（UI-12）
// ============================================================
function renderPersonCard(person, roleDefinitions) {
  const roles = person.roles || [];
  const history = person.role_history || [];
  const account = person.account;
  const isSelf = Number(person.person_id) === Number(state.actor.person_id);
  const parts = [];
  const topActions = [];
  if (person.status === 'ACTIVE') {
    if (isSelf) {
      topActions.push('<span class="small soft">当前登录人员</span>');
    } else {
      topActions.push('<button type="button" class="btn small danger" data-action="person-leave" data-person-id="' + person.person_id + '">办理离所</button>');
    }
  } else {
    topActions.push('<button type="button" class="btn small" data-action="person-active" data-person-id="' + person.person_id + '">恢复在职</button>');
  }
  parts.push('<div class="person-card"><div class="person-head">' +
    '<div class="who"><div class="avatar">' + esc((person.name || '?').slice(0, 1)) + '</div><div>' +
    '<h3>' + esc(person.name) + ' ' + badge(PERSON_TYPE_LABELS[person.person_type] || person.person_type, person.person_type === 'EXTERNAL' ? 'accent' : 'info') + ' ' +
    badge(PERSON_STATUS_LABELS[person.status] || person.status, person.status === 'ACTIVE' ? 'success' : 'muted') + '</h3>' +
    '<div class="sub">' + esc(person.staff_no) + ' · ' + esc(person.title || '未填写职称/年级') + ' · ' + esc(person.email || '未填写邮箱') + '</div></div></div>' +
    '<div class="flex">' + topActions.join('') + '</div></div>');
  parts.push('<div class="kv-grid" style="margin-top:12px">' +
    kvItem('加入日期', esc(person.join_date || '—')) +
    kvItem('离所日期', esc(person.leave_date || '—')) +
    kvItem('电话', esc(person.phone || '—')) +
    kvItem('人员类别', esc(PERSON_TYPE_LABELS[person.person_type] || person.person_type)) +
    '</div>');

  parts.push('<div class="section-title" style="font-size:13px">角色</div>');
  if (roles.length) {
    parts.push('<div class="tag-list">' + roles.map(function (role) {
      return '<span class="pill">' + esc(role.role_name || role.role_code) +
        ' <button type="button" class="link-button" data-action="revoke-role" data-person-role-id="' + role.person_role_id + '">撤销</button></span>';
    }).join('') + '</div>');
  } else {
    parts.push('<div class="soft small">当前没有有效角色。</div>');
  }
  if (person.status === 'ACTIVE') {
    const activeCodes = roles.map(function (role) { return role.role_code; });
    const available = (roleDefinitions || []).filter(function (def) { return activeCodes.indexOf(def.role_code) === -1; });
    if (available.length) {
      parts.push('<form data-form="assign-role" data-person-id="' + person.person_id + '"><div class="form-inline">' +
        '<div class="form-field" style="flex:2"><label>分配角色</label><select name="role_code" required>' +
        available.map(function (def) {
          return '<option value="' + esc(def.role_code) + '">' + esc(def.role_name) + '（' + esc(def.role_code) + '）</option>';
        }).join('') + '</select></div>' +
        '<button class="btn small" type="submit">分配角色</button>' +
        '</div></form>');
    } else {
      parts.push('<div class="soft small">已拥有全部可用角色。</div>');
    }
  } else {
    parts.push('<div class="soft small">离所人员不能分配角色；角色名称、授予人与撤销记录仍保留在历史中。</div>');
  }

  parts.push('<div class="section-title" style="font-size:13px">账号</div>');
  if (account) {
    parts.push('<div class="flex" style="justify-content:space-between"><div><strong>' + esc(account.login_name) + '</strong> ' +
      badge(ACCOUNT_STATUS_LABELS[account.status] || account.status, account.status === 'ENABLED' ? 'success' : 'muted') +
      '<div class="sub">最近登录：' + esc(account.last_login_at || '尚未登录') + '</div></div></div>');
    const buttons = [];
    if (person.status === 'ACTIVE') {
      if (account.status === 'ENABLED') {
        buttons.push('<button type="button" class="btn small danger" data-action="toggle-account" data-account-id="' + account.account_id + '" data-status="ENABLED"' +
          (isSelf ? ' disabled title="不能停用当前登录账号"' : '') + '>停用账号</button>');
      } else {
        buttons.push('<button type="button" class="btn small" data-action="toggle-account" data-account-id="' + account.account_id + '" data-status="DISABLED">启用账号</button>');
      }
    }
    buttons.push('<button type="button" class="btn small" data-action="reset-password" data-account-id="' + account.account_id + '">重置密码</button>');
    parts.push('<div class="form-actions">' + buttons.join('') + '</div>');
    if (isSelf) parts.push('<div class="hint">当前账号不能在这里停用；重置当前账号密码后需要重新登录。</div>');
    if (person.status === 'LEFT' && account.status !== 'DISABLED') {
      parts.push('<div class="hint">离所人员的账号应在离所时自动停用；如状态异常请联系管理员核查。</div>');
    }
  } else if (person.status === 'ACTIVE') {
    parts.push('<div class="soft small">该人员尚未绑定账号。</div>');
    parts.push(submitFormBlock(
      '<form data-form="create-account" data-person-id="' + person.person_id + '"><div class="form-grid">' +
      '<div class="form-field"><label class="required">登录名</label><input name="login_name" minlength="3" maxlength="64" required autocomplete="off" placeholder="不少于 3 个字符，不能含空白"></div>' +
      '<div class="form-field"><label class="required">初始密码</label><input type="password" name="password" minlength="8" maxlength="100" required autocomplete="new-password" placeholder="至少 8 个字符"></div>' +
      '</div><div class="form-actions"><button class="btn primary" type="submit">开通账号</button></div></form>', false));
  } else {
    parts.push('<div class="soft small">该人员已离所且未绑定账号。</div>');
  }

  parts.push(submitFormBlock(
    '<form data-form="update-person" data-person-id="' + person.person_id + '"><div class="form-grid">' +
    '<div class="form-field"><label class="required">工号/学号</label><input name="staff_no" maxlength="32" required value="' + esc(person.staff_no || '') + '"></div>' +
    '<div class="form-field"><label class="required">姓名</label><input name="name" maxlength="50" required value="' + esc(person.name || '') + '"></div>' +
    '<div class="form-field"><label>人员类别</label><select name="person_type">' + selectOptions(PERSON_TYPE_LABELS, person.person_type) + '</select></div>' +
    '<div class="form-field"><label>职称/年级</label><input name="title" maxlength="50" value="' + esc(person.title || '') + '"></div>' +
    '<div class="form-field"><label>邮箱</label><input type="email" name="email" maxlength="120" value="' + esc(person.email || '') + '"></div>' +
    '<div class="form-field"><label>电话</label><input name="phone" maxlength="30" value="' + esc(person.phone || '') + '"></div>' +
    '<div class="form-field"><label>加入日期</label><input type="date" name="join_date" value="' + esc(person.join_date || '') + '"></div>' +
    '</div><div class="form-actions"><button class="btn primary" type="submit">保存人员档案</button></div></form>', false));

  if (history.length) {
    parts.push('<details class="role-hist"><summary>角色与账号变更记录（' + history.length + ' 条）</summary>' +
      history.map(function (role) {
        return '<div class="line">' +
          badge(role.role_name || role.role_code, role.revoked_at ? 'muted' : 'success') +
          '<span>授予：' + esc(role.granted_by_name || '—') + ' · ' + esc(role.granted_at || '') + '</span>' +
          (role.revoked_at
            ? '<span>撤销：' + esc(role.revoked_at) + (role.revoke_reason ? ' · ' + esc(role.revoke_reason) : '') + '</span>'
            : '<span>当前有效</span>') +
          '</div>';
      }).join('') + '</details>');
  }
  parts.push('</div>');
  return parts.join('');
}

function renderAdminPage() {
  const data = state.adminData || {};
  const institute = data.institute || {};
  const persons = data.persons || [];
  const roleDefinitions = data.role_definitions || [];
  const activePersons = persons.filter(function (p) { return p.status === 'ACTIVE'; });
  const parts = [];
  parts.push(pageHead('人员与账号', '维护研究所人员档案、账号启停、角色分配与变更记录；人员、账号与角色分离，离所后保留历史。',
    '<a class="btn" href="#/audit">查看操作审计</a>'));
  parts.push(noticeBox('账号或人员离所/停用后，相关会话会立即失效。人员离所时会自动撤销有效角色并停用账号；角色历史不会被删除。', 'info'));

  const leaderOptions = '<option value="">不指定</option>' + activePersons.map(function (p) {
    return '<option value="' + p.person_id + '"' + (Number(institute.leader_person_id) === Number(p.person_id) ? ' selected' : '') + '>' +
      esc(p.name) + '（' + esc(p.staff_no) + '）</option>';
  }).join('');
  parts.push('<div class="card"><div class="card-head"><div><div class="card-title">研究所信息</div>' +
    '<div class="card-sub">研究所代码由平台分配，仅可维护名称、简介与负责人。</div></div></div>' +
    '<form data-form="update-institute"><div class="form-grid">' +
    '<div class="form-field"><label>研究所代码</label><input value="' + esc(institute.code || '') + '" readonly></div>' +
    '<div class="form-field"><label class="required">研究所名称</label><input name="name" maxlength="100" required value="' + esc(institute.name || '') + '"></div>' +
    '<div class="form-field span-2"><label>简介</label><textarea name="intro" rows="2" maxlength="500">' + esc(institute.intro || '') + '</textarea></div>' +
    '<div class="form-field"><label>研究所负责人</label><select name="leader_person_id">' + leaderOptions + '</select></div>' +
    '</div><div class="form-actions"><button class="btn primary" type="submit">保存研究所信息</button></div></form></div>');

  parts.push(submitFormBlock(
    '<form data-form="create-person"><div class="form-grid">' +
    '<div class="form-field"><label class="required">工号/学号</label><input name="staff_no" maxlength="32" required></div>' +
    '<div class="form-field"><label class="required">姓名</label><input name="name" maxlength="50" required></div>' +
    '<div class="form-field"><label>人员类别</label><select name="person_type">' + selectOptions(PERSON_TYPE_LABELS, 'INTERNAL') + '</select></div>' +
    '<div class="form-field"><label>职称/年级</label><input name="title" maxlength="50"></div>' +
    '<div class="form-field"><label>邮箱</label><input type="email" name="email" maxlength="120"></div>' +
    '<div class="form-field"><label>电话</label><input name="phone" maxlength="30"></div>' +
    '<div class="form-field"><label>加入日期</label><input type="date" name="join_date"></div>' +
    '</div><div class="form-actions"><button class="btn primary" type="submit">新增人员</button></div></form>', false));

  parts.push('<div class="section-title">人员档案（' + persons.length + '）</div>');
  if (!persons.length) {
    parts.push(emptyBox('暂无人员档案', '使用上方表单新增人员后，可为其分配角色并开通账号。'));
  } else {
    persons.forEach(function (person) {
      parts.push(renderPersonCard(person, roleDefinitions));
    });
  }
  renderShell(parts.join(''));
}

// ============================================================
// 操作审计
// ============================================================
function renderAuditPage() {
  const rows = state.auditRows || [];
  const filter = state.auditFilter || {};
  const parts = [];
  parts.push(pageHead('操作审计', '可审计的写操作按时间倒序展示；确认、材料新版本、提交和审核由数据库触发器自动留痕，其余管理操作由应用写入同一审计表。',
    '<a class="btn" href="#/overview">返回工作台</a>'));
  parts.push('<div class="card flat"><form data-form="audit-filter"><div class="form-inline">' +
    '<div class="form-field"><label>操作类型</label><input name="action" maxlength="50" value="' + esc(filter.action || '') + '" placeholder="例如 AUTHOR_CONFIRM"></div>' +
    '<div class="form-field"><label>对象类型</label><input name="target_type" maxlength="50" value="' + esc(filter.target_type || '') + '" placeholder="例如 PAPER / SUBMISSION_BATCH"></div>' +
    '<button class="btn primary" type="submit">筛选</button>' +
    '<button class="btn" type="button" data-action="reset-audit-filter">清空条件</button>' +
    '</div></form></div>');
  parts.push('<div class="section-title">操作日志（' + rows.length + ' 条）</div>');
  parts.push('<div class="card">' + renderLogList(rows) + '</div>');
  renderShell(parts.join(''));
}

// ============================================================
// 表单读取、操作与导航
// ============================================================
function formValues(form) {
  const values = {};
  const fd = new FormData(form);
  fd.forEach(function (value, key) {
    if (typeof value === 'string' && key !== 'password') values[key] = value.trim();
    else values[key] = value;
  });
  return values;
}
function optionalNumber(value) {
  const text = String(value == null ? '' : value).trim();
  if (text === '') return undefined;
  return Number(text);
}
function requiredInt(value, label) {
  const n = optionalNumber(value);
  if (n === undefined || !Number.isInteger(n) || n <= 0) {
    throw routeError('E4000', label + '无效。');
  }
  return n;
}
function currentPaperId() {
  if (state.paperId) return Number(state.paperId);
  if (state.paper && state.paper.paper) return Number(state.paper.paper.paper_id);
  throw routeError('E4000', '未选择论文项目。');
}
function todayLocalDate() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return now.getFullYear() + '-' + month + '-' + day;
}
function navigateTo(hash) {
  if (location.hash === hash) return route();
  location.hash = hash;
  return Promise.resolve();
}
function resetDataState() {
  state.todo = null;
  state.overview = null;
  state.papersQuery = { q: '', batch_status: '' };
  state.papers = null;
  state.paperId = null;
  state.paper = null;
  state.paperTab = 'info';
  state.paperPersons = null;
  state.batchId = null;
  state.batch = null;
  state.experimentsByPaper = null;
  state.sharing = null;
  state.adminData = null;
  state.auditRows = null;
  state.auditFilter = {};
  state.archive = null;
  state.reviewFilter = 'ALL';
}

async function handleForm(form) {
  const kind = form.dataset.form;
  const values = formValues(form);

  if (kind === 'login') {
    const actor = await api('/auth/login', {
      method: 'POST',
      body: { login_name: values.login_name || '', password: values.password || '' }
    });
    state.actor = actor;
    resetDataState();
    history.replaceState(null, '', '#/overview');
    showToast('欢迎，' + (actor.name || actor.login_name) + '。', 'success');
    await route();
    return;
  }
  if (kind === 'search-papers') {
    state.papersQuery = { q: values.q || '', batch_status: values.batch_status || '' };
    await route();
    return;
  }
  if (kind === 'create-paper') {
    const data = await api('/papers', {
      method: 'POST',
      body: {
        title: values.title || '',
        abstract: values.abstract || '',
        keywords: values.keywords || '',
        research_field: values.research_field || '',
        venue: values.venue || '',
        doi: values.doi || '',
        submission_status: values.submission_status || 'DRAFT',
        public_level: values.public_level || 'INSTITUTE'
      }
    });
    const id = data && data.paper ? data.paper.paper_id : data && data.paper_id;
    if (!id) throw routeError('E5000', '论文创建成功但未返回论文编号。');
    showToast('论文项目已创建。', 'success');
    await navigateTo('#/papers/' + id + '/info');
    return;
  }
  if (kind === 'update-paper') {
    await api('/papers/' + currentPaperId(), {
      method: 'PUT',
      body: {
        title: values.title || '',
        abstract: values.abstract || '',
        keywords: values.keywords || '',
        research_field: values.research_field || '',
        venue: values.venue || '',
        doi: values.doi || '',
        submission_status: values.submission_status || 'DRAFT',
        public_level: values.public_level || 'INSTITUTE'
      }
    });
    showToast('论文信息已保存。', 'success');
    await route();
    return;
  }
  if (kind === 'set-authors') {
    const picks = Array.prototype.slice.call(form.querySelectorAll('input[data-role="pick"]'));
    const selected = picks.filter(function (node) { return node.checked; });
    if (!selected.length) throw routeError('E4001', '作者名单不能为空。');
    const authors = selected.map(function (pick) {
      const personId = requiredInt(pick.dataset.personId, '人员');
      const orderNode = form.querySelector('input[data-role="order"][data-person-id="' + personId + '"]');
      const corrNode = form.querySelector('input[data-role="corr"][data-person-id="' + personId + '"]');
      const affNode = form.querySelector('input[data-role="affil"][data-person-id="' + personId + '"]');
      const order = requiredInt(orderNode ? orderNode.value : '', '作者顺序');
      const aff = affNode ? affNode.value.trim() : '';
      return {
        person_id: personId,
        author_order: order,
        is_corresponding: corrNode && corrNode.checked ? 1 : 0,
        affiliation: aff || null
      };
    });
    if (!authors.some(function (a) { return Number(a.is_corresponding) === 1; })) {
      throw routeError('E4000', '至少需要指定一位通讯作者。');
    }
    await api('/papers/' + currentPaperId() + '/authors', { method: 'PUT', body: { authors: authors } });
    showToast('作者名单已保存；如需汇交，请新建批次并由全部作者重新确认。', 'success');
    await route();
    return;
  }
  if (kind === 'add-maintainer') {
    await api('/papers/' + currentPaperId() + '/maintainers', {
      method: 'POST',
      body: {
        person_id: requiredInt(values.person_id, '维护成员'),
        scope: values.scope || 'ALL'
      }
    });
    showToast('维护授权已添加。', 'success');
    await route();
    return;
  }
  if (kind === 'new-material') {
    const fileNode = form.querySelector('input[type="file"][name="file"]');
    if (!fileNode || !fileNode.files || !fileNode.files.length) {
      throw routeError('E4000', '请选择要上传的材料文件。');
    }
    await api('/papers/' + currentPaperId() + '/materials', { method: 'POST', form: new FormData(form) });
    showToast('材料与 V1 版本已创建。新版本不会自动加入已有批次。', 'success');
    await route();
    return;
  }
  if (kind === 'new-version') {
    const materialId = requiredInt(form.dataset.materialId, '材料');
    const fileNode = form.querySelector('input[type="file"][name="file"]');
    if (!fileNode || !fileNode.files || !fileNode.files.length) {
      throw routeError('E4000', '请选择要上传的新版本文件。');
    }
    await api('/materials/' + materialId + '/versions', { method: 'POST', form: new FormData(form) });
    showToast('材料新版本已上传；已有批次与既有授权不受影响。', 'success');
    await route();
    return;
  }
  if (kind === 'create-experiment') {
    await api('/papers/' + currentPaperId() + '/experiments', {
      method: 'POST',
      body: {
        title: values.title || '',
        purpose: values.purpose || '',
        plan: values.plan || '',
        metrics: values.metrics || ''
      }
    });
    showToast('实验已登记。', 'success');
    await route();
    return;
  }
  if (kind === 'create-run') {
    const experimentId = requiredInt(form.dataset.experimentId, '实验');
    const body = {
      code_version_id: requiredInt(values.code_version_id, '代码版本'),
      data_version_id: requiredInt(values.data_version_id, '数据版本'),
      log_version_id: requiredInt(values.log_version_id, '日志版本'),
      param_text: values.param_text || '',
      hw_env: values.hw_env || '',
      sw_env: values.sw_env || ''
    };
    if (values.run_status) body.run_status = values.run_status;
    if (values.started_at) body.started_at = values.started_at;
    if (values.ended_at) body.ended_at = values.ended_at;
    await api('/papers/' + currentPaperId() + '/experiments/' + experimentId + '/runs', { method: 'POST', body: body });
    showToast('实验运行已登记，实际使用的版本已固定记录。', 'success');
    await route();
    return;
  }
  if (kind === 'create-result') {
    const runId = requiredInt(form.dataset.runId, '运行');
    await api('/papers/' + currentPaperId() + '/runs/' + runId + '/results', {
      method: 'POST',
      body: {
        result_version_id: requiredInt(values.result_version_id, '结果材料版本'),
        metric_summary: values.metric_summary || '',
        figure_no: values.figure_no || '',
        conclusion: values.conclusion || ''
      }
    });
    showToast('实验结果已登记并关联到本次运行。', 'success');
    await route();
    return;
  }
  if (kind === 'create-batch') {
    const body = { mode: values.mode || 'open' };
    if (values.paper_version_id) body.paper_version_id = requiredInt(values.paper_version_id, '论文版本');
    const data = await api('/papers/' + currentPaperId() + '/batches', { method: 'POST', body: body });
    const batchId = data && data.batch ? data.batch.batch_id : data && data.batch_id;
    if (!batchId) throw routeError('E5000', '批次创建成功但未返回批次编号。');
    showToast('新批次已创建；作者名单与材料版本已按当前状态冻结。', 'success');
    await navigateTo('#/batches/' + batchId);
    return;
  }
  if (kind === 'update-institute') {
    await api('/admin/institute', {
      method: 'PUT',
      body: {
        name: values.name || '',
        intro: values.intro || '',
        leader_person_id: values.leader_person_id ? requiredInt(values.leader_person_id, '研究所负责人') : null
      }
    });
    showToast('研究所信息已保存。', 'success');
    await route();
    return;
  }
  if (kind === 'create-person') {
    await api('/admin/persons', {
      method: 'POST',
      body: {
        staff_no: values.staff_no || '',
        name: values.name || '',
        person_type: values.person_type || 'INTERNAL',
        title: values.title || '',
        email: values.email || '',
        phone: values.phone || '',
        join_date: values.join_date || null
      }
    });
    showToast('人员档案已新增，可继续分配角色并开通账号。', 'success');
    await route();
    return;
  }
  if (kind === 'update-person') {
    const personId = requiredInt(form.dataset.personId, '人员');
    await api('/admin/persons/' + personId, {
      method: 'PUT',
      body: {
        staff_no: values.staff_no || '',
        name: values.name || '',
        person_type: values.person_type || 'INTERNAL',
        title: values.title || '',
        email: values.email || '',
        phone: values.phone || '',
        join_date: values.join_date || null
      }
    });
    showToast('人员档案已保存。', 'success');
    await route();
    return;
  }
  if (kind === 'assign-role') {
    const personId = requiredInt(form.dataset.personId, '人员');
    await api('/admin/persons/' + personId + '/roles', { method: 'POST', body: { role_code: values.role_code || '' } });
    showToast('角色已分配。', 'success');
    await route();
    return;
  }
  if (kind === 'create-account') {
    const personId = requiredInt(form.dataset.personId, '人员');
    await api('/admin/persons/' + personId + '/account', {
      method: 'POST',
      body: { login_name: values.login_name || '', password: values.password || '' }
    });
    showToast('账号已开通。', 'success');
    await route();
    return;
  }
  if (kind === 'decide-access') {
    const requestId = requiredInt(form.dataset.requestId, '共享申请');
    const decision = values.decision || '';
    const note = values.decision_note || '';
    if (decision === 'APPROVE') {
      const body = {};
      if (note) body.decision_note = note;
      if (values.valid_to) body.valid_to = values.valid_to;
      await api('/admin/access-requests/' + requestId + '/approve', { method: 'POST', body: body });
      showToast('共享申请已批准，版本级授权已生效。', 'success');
    } else if (decision === 'REJECT') {
      if (!note) throw routeError('E4000', '驳回申请时必须填写审批意见。');
      await api('/admin/access-requests/' + requestId + '/reject', { method: 'POST', body: { decision_note: note } });
      showToast('共享申请已驳回。', 'success');
    } else {
      throw routeError('E4000', '审批结论无效。');
    }
    await route();
    return;
  }
  if (kind === 'audit-filter') {
    state.auditFilter = { action: values.action || '', target_type: values.target_type || '' };
    await route();
    return;
  }
  throw routeError('E4000', '未知的表单操作。');
}

async function handleAction(target) {
  const action = target.dataset.action;

  if (action === 'fill-login') {
    const loginInput = document.querySelector('input[name="login_name"]');
    const passwordInput = document.querySelector('input[name="password"]');
    if (loginInput && passwordInput) {
      loginInput.value = target.dataset.login || '';
      passwordInput.value = 'Srhd#2026';
      passwordInput.focus();
    }
    return;
  }
  if (action === 'logout') {
    await api('/auth/logout', { method: 'POST' });
    state.actor = null;
    resetDataState();
    history.replaceState(null, '', '#/overview');
    renderLogin('');
    showToast('已退出登录。', 'info');
    return;
  }
  if (action === 'reset-paper-filter') {
    state.papersQuery = { q: '', batch_status: '' };
    await route();
    return;
  }
  if (action === 'request-access') {
    const versionId = requiredInt(target.dataset.versionId, '材料版本');
    const reason = window.prompt('请填写申请访问该材料版本的理由（必填）：' + (target.dataset.fileName || ''), '');
    if (reason === null) return;
    const text = reason.trim();
    if (!text) throw routeError('E4000', '申请理由不能为空。');
    await api('/versions/' + versionId + '/access-requests', { method: 'POST', body: { reason: text } });
    showToast('访问申请已提交，等待研究所管理员审批。', 'success');
    await route();
    return;
  }
  if (action === 'revoke-maintainer') {
    const personId = requiredInt(target.dataset.personId, '人员');
    if (!window.confirm('确认撤销该人员的维护授权？撤销后其将无法继续维护材料与实验，但历史操作仍保留。')) return;
    await api('/papers/' + currentPaperId() + '/maintainers/' + personId, { method: 'DELETE' });
    showToast('维护授权已撤销。', 'success');
    await route();
    return;
  }
  if (action === 'review-filter') {
    state.reviewFilter = target.dataset.status || 'ALL';
    await route();
    return;
  }
  if (action === 'reset-audit-filter') {
    state.auditFilter = {};
    await route();
    return;
  }
  if (action === 'cancel-request') {
    const requestId = requiredInt(target.dataset.requestId, '共享申请');
    if (!window.confirm('确认取消该共享申请？')) return;
    await api('/access-requests/' + requestId + '/cancel', { method: 'POST' });
    showToast('共享申请已取消。', 'success');
    await route();
    return;
  }
  if (action === 'revoke-grant') {
    const grantId = requiredInt(target.dataset.grantId, '授权');
    if (!window.confirm('确认撤销该版本授权？撤销后申请人将无法继续下载该版本。')) return;
    await api('/admin/access-grants/' + grantId + '/revoke', { method: 'POST' });
    showToast('版本授权已撤销。', 'success');
    await route();
    return;
  }
  if (action === 'revoke-role') {
    const personRoleId = requiredInt(target.dataset.personRoleId, '角色记录');
    if (!window.confirm('确认撤销该角色？')) return;
    const reason = window.prompt('请输入撤销原因（可选）：', '');
    if (reason === null) return;
    await api('/admin/person-roles/' + personRoleId + '/revoke', { method: 'POST', body: { reason: reason.trim() } });
    showToast('角色已撤销，历史记录已保留。', 'success');
    await route();
    return;
  }
  if (action === 'person-leave') {
    const personId = requiredInt(target.dataset.personId, '人员');
    const people = (state.adminData && state.adminData.persons) || [];
    const person = people.find(function (p) { return Number(p.person_id) === personId; });
    const name = person ? person.name : '该人员';
    if (!window.confirm('确认将' + name + '办理离所？系统将撤销其有效角色、停用账号并保留全部历史记录。')) return;
    const leaveDate = window.prompt('请输入离所日期（YYYY-MM-DD，留空使用今天）：', todayLocalDate());
    if (leaveDate === null) return;
    const body = { status: 'LEFT' };
    if (leaveDate.trim()) body.leave_date = leaveDate.trim();
    await api('/admin/persons/' + personId, { method: 'PUT', body: body });
    showToast(name + '已办理离所，角色与账号状态已同步处理。', 'success');
    await route();
    return;
  }
  if (action === 'person-active') {
    const personId = requiredInt(target.dataset.personId, '人员');
    if (!window.confirm('确认恢复该人员为在职？已撤销的角色和已停用的账号不会自动恢复，需要另行分配角色并启用账号。')) return;
    await api('/admin/persons/' + personId, { method: 'PUT', body: { status: 'ACTIVE' } });
    showToast('人员已恢复在职；请按需重新分配角色并启用账号。', 'success');
    await route();
    return;
  }
  if (action === 'toggle-account') {
    const accountId = requiredInt(target.dataset.accountId, '账号');
    const current = target.dataset.status;
    const next = current === 'ENABLED' ? 'DISABLED' : 'ENABLED';
    if (!window.confirm('确认' + (next === 'DISABLED' ? '停用' : '启用') + '该账号？')) return;
    await api('/admin/accounts/' + accountId + '/status', { method: 'PUT', body: { status: next } });
    showToast(dirLabel(next), 'success');
    await route();
    return;
  }
  if (action === 'reset-password') {
    const accountId = requiredInt(target.dataset.accountId, '账号');
    const password = window.prompt('请输入新口令（至少 8 个字符）：', '');
    if (password === null) return;
    if (password.length < 8) throw routeError('E4000', '口令至少需要 8 个字符。');
    if (!window.confirm('确认重置该账号口令？该账号所有现有会话将立即失效。')) return;
    const result = await api('/admin/accounts/' + accountId + '/password', { method: 'POST', body: { password: password } });
    if (result && result.relogin_required) {
      state.actor = null;
      resetDataState();
      history.replaceState(null, '', '#/overview');
      renderLogin('');
      showToast('口令已重置，请使用新口令重新登录。', 'success');
      return;
    }
    showToast('口令已重置，该账号的其他会话已失效。', 'success');
    await route();
    return;
  }
  if (action === 'batch-action') {
    const batchId = requiredInt(target.dataset.batchId, '批次');
    const kind = target.dataset.kind;
    let message = '操作成功。';

    if (kind === 'open') {
      if (!window.confirm('确认结束草稿并立即发起作者确认？发起后本批次的论文与材料快照将被冻结。')) return;
      await api('/batches/' + batchId + '/open', { method: 'POST' });
      message = '批次已发起，等待全部作者确认。';
    } else if (kind === 'confirm') {
      const remark = window.prompt('确认接受本批次冻结的论文与材料内容？可填写确认意见（留空可不填）：', '');
      if (remark === null) return;
      await api('/batches/' + batchId + '/confirm', { method: 'POST', body: { remark: remark.trim() } });
      message = '您已完成作者确认。';
    } else if (kind === 'withdraw-confirmation') {
      const remark = window.prompt('请输入撤回确认的说明（可选）：', '');
      if (remark === null) return;
      if (!window.confirm('确认撤回您的作者确认？')) return;
      await api('/batches/' + batchId + '/withdraw-confirmation', { method: 'POST', body: { remark: remark.trim() } });
      message = '作者确认已撤回。';
    } else if (kind === 'object') {
      const reason = window.prompt('请输入异议理由（必填）：', '');
      if (reason === null) return;
      const text = reason.trim();
      if (!text) throw routeError('E4000', '提出异议必须填写理由。');
      if (!window.confirm('提出异议后本轮确认将结束，批次进入 OBJECTION 状态。确认提交？')) return;
      await api('/batches/' + batchId + '/object', { method: 'POST', body: { reason: text } });
      message = '异议已提交，本轮确认已结束。';
    } else if (kind === 'submit') {
      if (!window.confirm('确认提交送审？将校验全部作者已确认，并由数据库存储过程原子完成投稿单创建与状态更新。')) return;
      await api('/batches/' + batchId + '/submit', { method: 'POST' });
      message = '批次已提交送审。';
    } else if (kind === 'accept') {
      if (!window.confirm('确认受理该送审？')) return;
      await api('/batches/' + batchId + '/accept', { method: 'POST' });
      message = '送审已受理，批次进入审核中。';
    } else if (kind === 'approve') {
      const comment = window.prompt('请输入审核通过意见（可选）：', '');
      if (comment === null) return;
      if (!window.confirm('确认审核通过并归档本批次？归档不等于自动公开，既有版本授权不会扩大。')) return;
      await api('/batches/' + batchId + '/decide', { method: 'POST', body: { decision: 'APPROVE', comment: comment.trim() } });
      message = '审核通过，批次已归档。';
    } else if (kind === 'reject') {
      const comment = window.prompt('请输入审核退回原因（必填）：', '');
      if (comment === null) return;
      const text = comment.trim();
      if (!text) throw routeError('E4000', '审核退回必须填写意见。');
      if (!window.confirm('确认退回该批次？')) return;
      await api('/batches/' + batchId + '/decide', { method: 'POST', body: { decision: 'REJECT', comment: text } });
      message = '审核退回已记录，批次已结束。';
    } else if (kind === 'withdraw') {
      const reason = window.prompt('请输入整体撤回原因（可选）：', '');
      if (reason === null) return;
      if (!window.confirm('确认整体撤回本批次？已进入 IN_REVIEW 的批次需由管理员退回，不能由负责人撤回。')) return;
      await api('/batches/' + batchId + '/withdraw', { method: 'POST', body: { reason: reason.trim() } });
      message = '批次已整体撤回。';
    } else if (kind === 'remind') {
      if (!window.confirm('确认发送站内提醒？提醒会出现在相关人员的待办中，并写入操作日志。')) return;
      const result = await api('/batches/' + batchId + '/remind', { method: 'POST' });
      message = '已向 ' + (result.recipient_count || 0) + ' 位人员发送站内提醒。';
    } else if (kind === 'delete') {
      if (!window.confirm('确认删除该草稿批次？此操作只允许在 DRAFT 状态且尚未产生确认/历史时进行。')) return;
      const paperId = state.batch && state.batch.batch ? state.batch.batch.paper_id : null;
      await api('/batches/' + batchId, { method: 'DELETE' });
      state.batch = null;
      showToast('草稿批次已删除。', 'success');
      if (paperId) await navigateTo('#/papers/' + paperId + '/batches');
      else await route();
      return;
    } else {
      throw routeError('E4000', '未知的批次操作。');
    }
    showToast(message, 'success');
    await route();
    return;
  }
  throw routeError('E4000', '未知的操作。');
}

function dirLabel(status) {
  return status === 'DISABLED' ? '账号已停用，相关会话已失效。' : '账号已启用。';
}

function bindGlobalEvents() {
  document.addEventListener('click', async function (event) {
    const target = event.target && event.target.closest ? event.target.closest('[data-action]') : null;
    if (!target) return;
    if (target.tagName === 'A') return;
    event.preventDefault();
    if (target.disabled) return;
    const wasDisabled = target.disabled;
    target.disabled = true;
    try {
      await handleAction(target);
    } catch (err) {
      handleError(err);
    } finally {
      if (target.isConnected) target.disabled = wasDisabled;
    }
  });
  document.addEventListener('submit', async function (event) {
    const form = event.target && event.target.closest ? event.target.closest('form[data-form]') : null;
    if (!form) return;
    event.preventDefault();
    const submitButton = form.querySelector('button[type="submit"]');
    if (submitButton && submitButton.disabled) return;
    if (submitButton) submitButton.disabled = true;
    try {
      await handleForm(form);
    } catch (err) {
      handleError(err);
    } finally {
      if (submitButton && submitButton.isConnected) submitButton.disabled = false;
    }
  });
  window.addEventListener('hashchange', function () {
    if (!state.actor) return;
    route().catch(function (err) { handleError(err); });
  });
}

async function boot() {
  bindGlobalEvents();
  try {
    state.actor = await api('/auth/me');
    if (!location.hash) history.replaceState(null, '', '#/overview');
    await route();
  } catch (err) {
    state.actor = null;
    if (err && err.code === 'NETWORK') {
      renderLogin(err.message);
    } else if (err && err.code === 'E4010') {
      renderLogin('');
    } else {
      renderLogin(err && err.message ? err.message : '');
    }
  }
}

boot();

