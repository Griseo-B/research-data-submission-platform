'use strict';

class AppError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status || statusForCode(code);
  }
}

function statusForCode(code) {
  if (/^E401/.test(code)) return 401;
  if (code === 'E4003' || code === 'E4005') return 403;
  if (code === 'E4040') return 404;
  if (code === 'E4000') return 400;
  if (code === 'E5000') return 500;
  if (/^E4/.test(code)) return 409;
  return 400;
}

const DB_CODE_MESSAGES = {
  E4101: '确认历史与操作日志为只追加审计记录，不能修改或删除。',
  E4102: '操作日志为只追加审计记录，不能修改或删除。',
  E4103: '当前作者确认记录不能删除，请使用撤回确认。',
  E4105: '该批次名单已冻结，不能修改。',
  E4106: '作者名单已存在确认记录，不能删除。',
  E4107: '仅 DRAFT 草稿批次可以删除。',
  E4108: '批次已存在确认记录，不能删除。',
  E4109: '批次仍包含作者、材料、实验或送审记录，不能删除。',
  E4110: '结束批次必须记录结束时间与原因。',
  E4116: '当前批次状态不允许修改作者名单。',
  E4117: '作者名单的身份列不可修改。',
  E4118: '仅 PENDING_AUTHORS 批次可以新增作者确认。',
  E4119: '批次确认已冻结，不能修改作者确认。',
  E4130: '批次快照只能在 DRAFT 阶段维护。',
  E4131: '批次快照只能在 DRAFT 阶段维护。',
  E4132: '批次材料清单只能在 DRAFT 阶段维护。',
  E4133: '批次材料清单只能在 DRAFT 阶段维护。',
  E4134: '批次材料清单只能在 DRAFT 阶段维护。',
  E4135: '批次实验快照只能在 DRAFT 阶段维护。',
  E4136: '批次实验快照只能在 DRAFT 阶段维护。',
  E4137: '批次实验快照只能在 DRAFT 阶段维护。',
  E4138: '批次快照主键不可修改。',
  E4201: '公开版本无需申请访问授权。',
  E4202: '访问授权必须基于已批准的访问申请。',
  E4203: '授权版本必须与申请版本一致。',
  E4204: '授权人员必须与申请申请人一致。',
  E4205: '访问申请的版本与申请人不可修改。',
  E4206: '访问授权的身份信息不可修改。'
};

function codeFromDbMessage(message) {
  const text = String(message || '');
  const match = text.match(/\b(E4\d{3})\b/);
  return match ? match[1] : null;
}

function triggerMessage(code, fallback) {
  if (DB_CODE_MESSAGES[code]) return DB_CODE_MESSAGES[code];
  const text = String(fallback || '').trim();
  return text || '数据库约束拒绝了本次操作。';
}

function fromDbError(err) {
  if (err instanceof AppError) return err;

  const rawMessage = String(err.sqlMessage || err.message || '');
  const code = codeFromDbMessage(rawMessage);

  if (code) {
    return new AppError(code, triggerMessage(code, rawMessage), statusForCode(code));
  }

  if (err.code === 'ER_LOCK_DEADLOCK' || err.errno === 1213 ||
      err.code === 'ER_LOCK_WAIT_TIMEOUT' || err.errno === 1205) {
    return new AppError('E4091', '并发冲突：请刷新后重试。', 409);
  }

  if (err.code === 'ER_DUP_ENTRY') {
    return new AppError('E4002', '数据已存在或违反唯一约束。', 409);
  }

  if (err.code === 'ER_ROW_IS_REFERENCED_2') {
    return new AppError('E4002', '该记录存在关联数据，不能删除。', 409);
  }

  if (err.code === 'ER_NO_REFERENCED_ROW_2') {
    return new AppError('E4000', '关联记录不存在，操作被拒绝。', 400);
  }

  if (err.code === 'ER_CHECK_CONSTRAINT_VIOLATED' || err.errno === 3819) {
    return new AppError('E4000', '数据不满足完整性约束：' + rawMessage, 400);
  }

  if (err.code === 'ER_DATA_TOO_LONG' || err.code === 'ER_WARN_DATA_OUT_OF_RANGE' ||
      err.code === 'ER_TRUNCATED_WRONG_VALUE' || err.code === 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD') {
    return new AppError('E4000', '字段内容超出长度或格式不正确。', 400);
  }

  if (err.code === 'ER_ACCESS_DENIED_ERROR' || err.code === 'ER_DBACCESS_DENIED_ERROR' ||
      err.code === 'ER_TABLEACCESS_DENIED_ERROR') {
    return new AppError('E5000', '数据库权限不足，请联系管理员检查数据库授权。', 500);
  }

  return new AppError('E5000', '服务器内部错误，请稍后重试。', 500);
}

module.exports = { AppError, statusForCode, fromDbError, codeFromDbMessage, DB_CODE_MESSAGES };