'use strict';

const crypto = require('crypto');
const config = require('./config');
const daoAuth = require('./dao/auth');
const { AppError } = require('./errors');

const sessions = new Map();

function cookieName() { return config.cookieName; }

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    let value = part.slice(idx + 1).trim();
    try { value = decodeURIComponent(value); } catch (_) { /* ignore */ }
    out[key] = value;
  }
  return out;
}

function serializeCookie(name, value, maxAgeSeconds) {
  const parts = [name + '=' + encodeURIComponent(value), 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (typeof maxAgeSeconds === 'number') parts.push('Max-Age=' + maxAgeSeconds);
  return parts.join('; ');
}

function cleanupSessions() {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (session.expiresAt <= now) sessions.delete(id);
  }
}

function createSession(accountId) {
  cleanupSessions();
  const id = crypto.randomBytes(32).toString('hex');
  sessions.set(id, { accountId: Number(accountId), expiresAt: Date.now() + config.sessionTtlMs });
  return id;
}

function destroySession(id) {
  if (id) sessions.delete(id);
}

function getSession(id) {
  if (!id) return null;
  const session = sessions.get(id);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(id);
    return null;
  }
  return session;
}

function revokeSessionsForAccount(accountId) {
  for (const [id, session] of sessions) {
    if (session.accountId === Number(accountId)) sessions.delete(id);
  }
}

function sessionIdFromRequest(req) {
  return parseCookies(req.headers.cookie)[cookieName()] || null;
}

function setSessionCookie(res, id) {
  res.setHeader('Set-Cookie', serializeCookie(cookieName(), id, Math.floor(config.sessionTtlMs / 1000)));
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', serializeCookie(cookieName(), '', 0));
}

async function loadActor(accountId) {
  const row = await daoAuth.findActorById(null, accountId);
  if (!row) return null;
  if (row.account_status !== 'ENABLED' || row.person_status !== 'ACTIVE') return null;
  const roles = await daoAuth.findRolesByPerson(null, row.person_id);
  return {
    account_id: row.account_id,
    person_id: row.person_id,
    login_name: row.login_name,
    name: row.name,
    person_type: row.person_type,
    title: row.title,
    email: row.email,
    institute_id: row.institute_id,
    institute_name: row.institute_name,
    institute_code: row.institute_code,
    roles
  };
}

async function requireAuth(req, res, next) {
  try {
    const id = sessionIdFromRequest(req);
    const session = getSession(id);
    if (!session) {
      if (id) clearSessionCookie(res);
      throw new AppError('E4010', '登录已失效，请重新登录。', 401);
    }
    const actor = await loadActor(session.accountId);
    if (!actor) {
      destroySession(id);
      clearSessionCookie(res);
      throw new AppError('E4010', '账号或人员已停用，登录已失效。', 401);
    }
    req.sessionId = id;
    req.actor = actor;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  sessions, parseCookies, createSession, destroySession, getSession,
  revokeSessionsForAccount, sessionIdFromRequest, setSessionCookie,
  clearSessionCookie, loadActor, requireAuth
};
