'use strict';

const bcrypt = require('bcryptjs');
const db = require('../db');
const access = require('../access');
const dao = require('../dao/admin');
const audit = require('../dao/audit');
const { AppError, fromDbError } = require('../errors');
const { revokeSessionsForAccount } = require('../auth');
const utils = require('../utils');

function assertAdmin(actor) {
  if (!access.adminOf(actor, actor.institute_id)) {
    throw new AppError('E4003', '需要本研究所管理员角色。', 403);
  }
}

function todayString() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

async function writeLog(conn, actor, targetType, targetId, action, detail) {
  await audit.insertOperationLog(conn, {
    actorAccountId: actor.account_id,
    actorPersonId: actor.person_id,
    targetType,
    targetId,
    action,
    detail
  });
}

async function getInstitute(actor) {
  assertAdmin(actor);
  return dao.getInstitute(null, actor.institute_id);
}

async function updateInstitute(actor, body) {
  assertAdmin(actor);
  try {
    return await db.withTransaction(actor.account_id, async (conn) => {
      await dao.lockInstitute(conn, actor.institute_id);
      const current = await dao.getInstitute(conn, actor.institute_id);
      if (!current) throw new AppError('E4040', '研究所不存在。', 404);

      const name = body.name !== undefined ? utils.requiredText(body.name, '研究所名称', 100) : current.name;
      const intro = body.intro !== undefined ? utils.optionalText(body.intro, '简介', 500) : current.intro;
      let leaderId = current.leader_person_id;
      if (Object.prototype.hasOwnProperty.call(body, 'leader_person_id')) {
        leaderId = body.leader_person_id === null || body.leader_person_id === '' || body.leader_person_id === undefined
          ? null : utils.parseId(body.leader_person_id, '研究所负责人');
        if (leaderId !== null) {
          const leader = await dao.getPerson(conn, leaderId);
          if (!leader || Number(leader.institute_id) !== Number(actor.institute_id)) {
            throw new AppError('E4000', '研究所负责人必须是本所在册人员。', 400);
          }
          if (leader.status !== 'ACTIVE') {
            throw new AppError('E4000', '研究所负责人必须为在职人员。', 400);
          }
        }
      }
      await dao.updateInstitute(conn, actor.institute_id, {
        name, intro, leader_person_id: leaderId
      });
      await writeLog(conn, actor, 'INSTITUTE', actor.institute_id, 'INSTITUTE_UPDATE', {
        name, intro, leader_person_id: leaderId
      });
      return dao.getInstitute(conn, actor.institute_id);
    });
  } catch (err) {
    throw fromDbError(err);
  }
}

async function listPersons(actor) {
  assertAdmin(actor);
  const raw = await dao.listPersons(null, actor.institute_id);
  const definitions = await dao.listRoleDefinitions(null);
  const accountsByPerson = new Map();
  for (const account of raw.accounts) accountsByPerson.set(Number(account.person_id), account);
  const rolesByPerson = new Map();
  for (const role of raw.roles) {
    const id = Number(role.person_id);
    if (!rolesByPerson.has(id)) rolesByPerson.set(id, []);
    rolesByPerson.get(id).push(role);
  }
  const persons = raw.persons.map((person) => {
    const allRoles = rolesByPerson.get(Number(person.person_id)) || [];
    return {
      ...person,
      account: accountsByPerson.get(Number(person.person_id)) || null,
      roles: allRoles.filter((r) => r.revoked_at === null),
      role_history: allRoles
    };
  });
  return { persons, role_definitions: definitions };
}

async function createPerson(actor, body) {
  assertAdmin(actor);
  const fields = {
    institute_id: actor.institute_id,
    staff_no: utils.requiredText(body.staff_no, '工号/学号', 32),
    name: utils.requiredText(body.name, '姓名', 50),
    person_type: utils.requireEnum(body.person_type || 'INTERNAL', ['INTERNAL', 'EXTERNAL'], '人员类别'),
    title: utils.optionalText(body.title, '职称/年级', 50),
    email: utils.optionalText(body.email, '邮箱', 120),
    phone: utils.optionalText(body.phone, '电话', 30),
    join_date: utils.toDateOnly(body.join_date, '加入日期')
  };
  try {
    const id = await db.withTransaction(actor.account_id, async (conn) => {
      await dao.lockInstitute(conn, actor.institute_id);
      const newId = await dao.insertPerson(conn, fields);
      await writeLog(conn, actor, 'PERSON', newId, 'PERSON_CREATE', fields);
      return newId;
    });
    return dao.getPerson(null, id);
  } catch (err) {
    throw fromDbError(err);
  }
}

async function updatePerson(actor, personId, body) {
  assertAdmin(actor);
  let disabledAccountId = null;
  try {
    const result = await db.withTransaction(actor.account_id, async (conn) => {
      await dao.lockInstitute(conn, actor.institute_id);
      const target = await dao.getPerson(conn, personId);
      if (!target) throw new AppError('E4040', '人员不存在。', 404);
      if (Number(target.institute_id) !== Number(actor.institute_id)) {
        throw new AppError('E4003', '只能维护本研究所人员。', 403);
      }

      const next = {
        staff_no: body.staff_no !== undefined
          ? utils.requiredText(body.staff_no, '工号/学号', 32) : target.staff_no,
        name: body.name !== undefined
          ? utils.requiredText(body.name, '姓名', 50) : target.name,
        person_type: body.person_type !== undefined
          ? utils.requireEnum(body.person_type, ['INTERNAL', 'EXTERNAL'], '人员类别') : target.person_type,
        title: body.title !== undefined ? utils.optionalText(body.title, '职称/年级', 50) : target.title,
        email: body.email !== undefined ? utils.optionalText(body.email, '邮箱', 120) : target.email,
        phone: body.phone !== undefined ? utils.optionalText(body.phone, '电话', 30) : target.phone,
        join_date: body.join_date !== undefined
          ? utils.toDateOnly(body.join_date, '加入日期') : target.join_date,
        status: body.status !== undefined
          ? utils.requireEnum(body.status, ['ACTIVE', 'LEFT'], '在所状态') : target.status
      };

      if (next.status === 'LEFT') {
        if (Number(target.person_id) === Number(actor.person_id)) {
          throw new AppError('E4002', '不能将当前登录人员设为离所，请由其他管理员操作。', 409);
        }
        if (target.status !== 'LEFT') {
          const isAdmin = await dao.findActiveRole(conn, target.person_id, 'INSTITUTE_ADMIN');
          if (isAdmin) {
            const others = await dao.countUsableAdmins(conn, actor.institute_id, target.person_id);
            if (others === 0) throw new AppError('E4002', '不能移走最后一位可用管理员。', 409);
          }
        }
        let leaveDate = body.leave_date !== undefined
          ? utils.toDateOnly(body.leave_date, '离所日期') : target.leave_date;
        if (!leaveDate) leaveDate = todayString();
        next.leave_date = leaveDate;
      } else {
        next.leave_date = null;
      }

      if (next.join_date && next.leave_date && next.leave_date < next.join_date) {
        throw new AppError('E4000', '离所日期不能早于加入日期。', 400);
      }

      await dao.updatePerson(conn, personId, next);

      let account = await dao.getAccountByPerson(conn, personId);
      if (next.status === 'LEFT' && target.status !== 'LEFT') {
        const revokedRoles = await dao.revokeAllActiveRoles(conn, personId, '人员离所自动撤销');
        if (account && account.status !== 'DISABLED') {
          await dao.updateAccountStatus(conn, account.account_id, 'DISABLED');
          disabledAccountId = account.account_id;
          account = { ...account, status: 'DISABLED' };
        }
        await writeLog(conn, actor, 'PERSON', personId, 'PERSON_LEAVE', {
          status: 'LEFT', leave_date: next.leave_date, revoked_roles: revokedRoles,
          disabled_account_id: account ? account.account_id : null
        });
      } else {
        await writeLog(conn, actor, 'PERSON', personId, 'PERSON_UPDATE', next);
      }
      return dao.getPerson(conn, personId);
    });
    if (disabledAccountId) revokeSessionsForAccount(disabledAccountId);
    return result;
  } catch (err) {
    throw fromDbError(err);
  }
}

async function assignRole(actor, personId, body) {
  assertAdmin(actor);
  const roleCode = utils.requiredText(body.role_code, '角色', 32);
  try {
    const result = await db.withTransaction(actor.account_id, async (conn) => {
      await dao.lockInstitute(conn, actor.institute_id);
      const target = await dao.getPerson(conn, personId);
      if (!target) throw new AppError('E4040', '人员不存在。', 404);
      if (Number(target.institute_id) !== Number(actor.institute_id)) {
        throw new AppError('E4003', '只能为本研究所人员分配角色。', 403);
      }
      if (target.status !== 'ACTIVE') {
        throw new AppError('E4002', '离所人员不能分配角色。', 409);
      }
      const role = await dao.getRoleDefinition(conn, roleCode);
      if (!role) throw new AppError('E4000', '角色代码不存在。', 400);
      const existing = await dao.findActiveRole(conn, personId, roleCode);
      if (existing) return { person_role_id: existing.person_role_id, already_assigned: true };
      const id = await dao.insertPersonRole(conn, {
        person_id: personId,
        role_code: roleCode,
        institute_id: actor.institute_id,
        granted_by_person_id: actor.person_id
      });
      await writeLog(conn, actor, 'PERSON_ROLE', id, 'ROLE_GRANT', {
        person_id: personId, role_code: roleCode, role_name: role.role_name
      });
      return { person_role_id: id, already_assigned: false };
    });
    return result;
  } catch (err) {
    throw fromDbError(err);
  }
}

async function revokeRole(actor, personRoleId, body) {
  assertAdmin(actor);
  const reason = utils.optionalText(body && body.reason, '撤销原因', 200) || '管理员撤销角色';
  try {
    return await db.withTransaction(actor.account_id, async (conn) => {
      await dao.lockInstitute(conn, actor.institute_id);
      const role = await dao.getPersonRole(conn, personRoleId);
      if (!role) throw new AppError('E4040', '角色记录不存在。', 404);
      if (Number(role.person_institute_id) !== Number(actor.institute_id)) {
        throw new AppError('E4003', '只能维护本研究所人员角色。', 403);
      }
      if (role.revoked_at) return { already_revoked: true, person_role_id: role.person_role_id };
      if (role.role_code === 'INSTITUTE_ADMIN') {
        const others = await dao.countUsableAdmins(conn, actor.institute_id, role.person_id);
        if (others === 0) throw new AppError('E4002', '不能撤销最后一位可用管理员的管理角色。', 409);
      }
      await dao.revokePersonRole(conn, role.person_role_id, reason);
      await writeLog(conn, actor, 'PERSON_ROLE', role.person_role_id, 'ROLE_REVOKE', {
        person_id: role.person_id, role_code: role.role_code, role_name: role.role_name, reason
      });
      return { already_revoked: false, person_role_id: role.person_role_id };
    });
  } catch (err) {
    throw fromDbError(err);
  }
}

async function createAccount(actor, personId, body) {
  assertAdmin(actor);
  const loginName = utils.requiredText(body.login_name, '登录名', 64);
  if (/\s/.test(loginName)) throw new AppError('E4000', '登录名不能包含空白字符。', 400);
  if (loginName.length < 3) throw new AppError('E4000', '登录名至少 3 个字符。', 400);
  const password = utils.requiredPassword(body.password);
  try {
    const hash = await bcrypt.hash(password, 10);
    const id = await db.withTransaction(actor.account_id, async (conn) => {
      await dao.lockInstitute(conn, actor.institute_id);
      const target = await dao.getPerson(conn, personId);
      if (!target) throw new AppError('E4040', '人员不存在。', 404);
      if (Number(target.institute_id) !== Number(actor.institute_id)) {
        throw new AppError('E4003', '只能为本研究所人员创建账号。', 403);
      }
      if (target.status !== 'ACTIVE') {
        throw new AppError('E4002', '离所人员不能创建账号。', 409);
      }
      const existing = await dao.getAccountByPerson(conn, personId);
      if (existing) throw new AppError('E4002', '该人员已绑定账号。', 409);
      const duplicate = await dao.findAccountByLoginName(conn, loginName);
      if (duplicate) throw new AppError('E4002', '登录名已被占用。', 409);
      const newId = await dao.insertAccount(conn, {
        person_id: personId, login_name: loginName, password_hash: hash, status: 'ENABLED'
      });
      await writeLog(conn, actor, 'ACCOUNT', newId, 'ACCOUNT_CREATE', {
        person_id: personId, login_name: loginName
      });
      return newId;
    });
    return dao.getAccount(null, id);
  } catch (err) {
    throw fromDbError(err);
  }
}

async function setAccountStatus(actor, accountId, body) {
  assertAdmin(actor);
  const status = utils.requireEnum(body.status, ['ENABLED', 'DISABLED'], '账号状态');
  let revoke = false;
  try {
    const result = await db.withTransaction(actor.account_id, async (conn) => {
      await dao.lockInstitute(conn, actor.institute_id);
      const account = await dao.getAccount(conn, accountId);
      if (!account) throw new AppError('E4040', '账号不存在。', 404);
      if (Number(account.institute_id) !== Number(actor.institute_id)) {
        throw new AppError('E4003', '只能维护本研究所账号。', 403);
      }
      if (account.status === status) return { account, changed: false };
      if (status === 'DISABLED') {
        if (Number(account.account_id) === Number(actor.account_id)) {
          throw new AppError('E4002', '不能停用当前登录账号。', 409);
        }
        const isAdmin = await dao.findActiveRole(conn, account.person_id, 'INSTITUTE_ADMIN');
        if (isAdmin) {
          const others = await dao.countUsableAdmins(conn, actor.institute_id, account.person_id);
          if (others === 0) throw new AppError('E4002', '不能停用最后一位可用管理员的账号。', 409);
        }
        revoke = true;
      } else if (account.person_status !== 'ACTIVE') {
        throw new AppError('E4002', '离所人员的账号不能启用。', 409);
      }
      await dao.updateAccountStatus(conn, accountId, status);
      await writeLog(conn, actor, 'ACCOUNT', accountId, 'ACCOUNT_STATUS', {
        person_id: account.person_id, login_name: account.login_name, status
      });
      return { account: { ...account, status }, changed: true };
    });
    if (revoke) revokeSessionsForAccount(accountId);
    return result;
  } catch (err) {
    throw fromDbError(err);
  }
}

async function resetPassword(actor, accountId, body) {
  assertAdmin(actor);
  const password = utils.requiredPassword(body.password);
  try {
    const hash = await bcrypt.hash(password, 10);
    const result = await db.withTransaction(actor.account_id, async (conn) => {
      await dao.lockInstitute(conn, actor.institute_id);
      const account = await dao.getAccount(conn, accountId);
      if (!account) throw new AppError('E4040', '账号不存在。', 404);
      if (Number(account.institute_id) !== Number(actor.institute_id)) {
        throw new AppError('E4003', '只能维护本研究所账号。', 403);
      }
      await dao.updatePassword(conn, accountId, hash);
      await writeLog(conn, actor, 'ACCOUNT', accountId, 'ACCOUNT_PASSWORD_RESET', {
        person_id: account.person_id, login_name: account.login_name
      });
      return { account, reloginRequired: Number(accountId) === Number(actor.account_id) };
    });
    revokeSessionsForAccount(accountId);
    return { account_id: accountId, relogin_required: result.reloginRequired };
  } catch (err) {
    throw fromDbError(err);
  }
}

async function listAudit(actor, query) {
  assertAdmin(actor);
  const filters = {
    targetType: utils.optionalText(query.target_type, '对象类型', 50),
    targetId: query.target_id ? utils.parseId(query.target_id, '对象ID') : null,
    action: utils.optionalText(query.action, '操作类型', 50),
    operatorPersonId: query.operator_person_id ? utils.parseId(query.operator_person_id, '操作人') : null,
    from: utils.toDateTime(query.from, '起始时间'),
    to: utils.toDateTime(query.to, '结束时间'),
    limit: query.limit ? Number(query.limit) : 100,
    offset: query.offset ? Number(query.offset) : 0
  };
  const rows = await audit.listOperationLogs(null, filters, actor.institute_id);
  return rows.map((row) => ({ ...row, detail: utils.parseJson(row.detail, row.detail) }));
}

module.exports = {
  assertAdmin, todayString, getInstitute, updateInstitute, listPersons, createPerson,
  updatePerson, assignRole, revokeRole, createAccount, setAccountStatus, resetPassword,
  listAudit
};