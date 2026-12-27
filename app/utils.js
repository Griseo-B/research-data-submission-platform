'use strict';

const { AppError } = require('./errors');

function requiredText(value, field, maxLength) {
  const text = String(value ?? '').trim();
  if (!text) throw new AppError('E4000', field + '不能为空。', 400);
  if (maxLength && text.length > maxLength) {
    throw new AppError('E4000', field + '不能超过 ' + maxLength + ' 个字符。', 400);
  }
  return text;
}

function optionalText(value, field, maxLength) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  if (maxLength && text.length > maxLength) {
    throw new AppError('E4000', field + '不能超过 ' + maxLength + ' 个字符。', 400);
  }
  return text;
}

function requiredPassword(value) {
  const text = String(value ?? '');
  if (text.length < 8) throw new AppError('E4000', '口令至少需要 8 个字符。', 400);
  if (text.length > 100) throw new AppError('E4000', '口令过长。', 400);
  return text;
}

function parseId(value, field) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new AppError('E4000', (field || 'ID') + ' 必须是正整数。', 400);
  }
  return n;
}

function toDateOnly(value, field) {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw new AppError('E4000', field + ' 日期格式应为 YYYY-MM-DD。', 400);
  }
  const date = new Date(text + 'T00:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw new AppError('E4000', field + ' 不是有效日期。', 400);
  }
  return text;
}

function toDateTime(value, field) {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim();
  const m = text.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) throw new AppError('E4000', field + ' 日期时间格式不正确。', 400);
  const hour = m[2] || '00';
  const minute = m[3] || '00';
  const second = m[4] || '00';
  const iso = m[1] + 'T' + hour + ':' + minute + ':' + second + 'Z';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new AppError('E4000', field + ' 不是有效时间。', 400);
  return m[1] + ' ' + hour + ':' + minute + ':' + second;
}

function parseBool(value) {
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'on';
}

function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback === undefined ? null : fallback;
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch (_) { return fallback === undefined ? value : fallback; }
}

function escapeLike(value) {
  return String(value || '').replace(/[\\%_]/g, '\\$&');
}

function decodeFileName(value) {
  const text = String(value || 'file.bin');
  if (/[\u4e00-\u9fff]/.test(text)) return text;
  if (/[\u0080-\u00ff]/.test(text)) {
    try {
      const decoded = Buffer.from(text, 'latin1').toString('utf8');
      if (!decoded.includes('\ufffd')) return decoded;
    } catch (_) { /* ignore */ }
  }
  return text;
}

function normalizeOptionalEnum(value, allowed, field) {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value);
  if (!allowed.includes(text)) {
    throw new AppError('E4000', field + ' 取值不合法。', 400);
  }
  return text;
}

function requireEnum(value, allowed, field) {
  const text = String(value ?? '');
  if (!allowed.includes(text)) {
    throw new AppError('E4000', field + ' 取值不合法。', 400);
  }
  return text;
}

module.exports = {
  requiredText, optionalText, requiredPassword, parseId,
  toDateOnly, toDateTime, parseBool, parseJson, escapeLike,
  decodeFileName, normalizeOptionalEnum, requireEnum
};
