'use strict';
const crypto = require('crypto');
const { fail, sendJSON } = require('./http');

const SECRET = process.env.SECRET || 'dev-secret-change-me';
if (SECRET === 'dev-secret-change-me') console.warn('[warn] SECRET غير مضبوط — استخدم .env في الإنتاج');

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const unb64 = s => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 32);
  return 'scrypt$' + salt.toString('base64') + '$' + hash.toString('base64');
}
function verifyPassword(pw, stored) {
  try {
    const [, s, h] = String(stored).split('$');
    const hash = crypto.scryptSync(pw, Buffer.from(s, 'base64'), 32);
    return crypto.timingSafeEqual(hash, Buffer.from(h, 'base64'));
  } catch { return false; }
}

function signToken(payload, days = 30) {
  const body = b64({ ...payload, exp: Date.now() + days * 864e5 });
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return body + '.' + sig;
}
function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const want = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (sig.length !== want.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { const p = unb64(body); return p.exp > Date.now() ? p : null; } catch { return null; }
}

function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}
function currentUser(req, store) {
  const p = verifyToken(bearer(req));
  if (!p) return null;
  return store.data.users.find(u => u.id === p.uid) || null;
}
function requireUser(req, res, store) {
  const u = currentUser(req, store);
  if (!u) { fail(res, 401, 'يجب تسجيل الدخول'); return null; }
  return u;
}
/** مالك المنصة: مستخدم بدور owner، أو توكن الإدارة في الهيدر. */
function roleOf(u) { return (u && (u.role || (u.admin ? 'owner' : 'user'))) || 'user'; }
function isOwner(u) { return roleOf(u) === 'owner'; }
function requireOwner(req, res, store) {
  const u = store ? currentUser(req, store) : null;
  if (u && isOwner(u)) return u;
  const token = req.headers['x-admin-token'] || '';
  const want = process.env.ADMIN_TOKEN || '';
  if (want && token === want) return { id: 'admin', email: '', name: 'الإدارة', role: 'owner' };
  fail(res, 403, 'هذا القسم للمالك فقط');
  return null;
}

function requireAdmin(req, res) {
  const token = req.headers['x-admin-token'] || '';
  const want = process.env.ADMIN_TOKEN || '';
  if (!want || token !== want) { fail(res, 403, 'admin token مطلوب'); return false; }
  return true;
}
module.exports = { hashPassword, verifyPassword, signToken, verifyToken, currentUser, requireUser, requireAdmin, requireOwner, roleOf, isOwner, sendJSON };
