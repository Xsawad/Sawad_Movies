'use strict';
const crypto = require('crypto');
const { sendJSON, fail, readBody } = require('../lib/http');
const { hashPassword, verifyPassword, signToken, requireUser, currentUser, roleOf } = require('../lib/auth');

/** حدّ صارم لمحاولات الدخول/التسجيل: 10 في الدقيقة لكل IP. */
const authHits = new Map();
function authGuard(req, res) {
  const ip = require('../lib/http').clientIp(req);
  const now = Date.now();
  const rec = authHits.get(ip) || { start: now, n: 0 };
  if (now - rec.start > 60000) { rec.start = now; rec.n = 0; }
  rec.n++; authHits.set(ip, rec);
  if (rec.n > 10) { fail(res, 429, 'محاولات كثيرة — انتظر دقيقة'); return false; }
  return true;
}
const fakeHash = hashPassword('x' + Math.random());

module.exports = (ctx) => {
  const { router, store } = ctx;
  const db = () => store.data;

  const publicUser = u => ({
    id: u.id, email: u.email, name: u.name || '', createdAt: u.createdAt,
    role: roleOf(u), owner: roleOf(u) === 'owner',
  });

  router.post('/api/auth/register', async (req, res) => {
    if (!authGuard(req, res)) return;
    const body = await readBody(req).catch(() => null);
    if (!body) return fail(res, 400, 'طلب غير صالح');
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(res, 400, 'بريد غير صالح');
    if (password.length < 8) return fail(res, 400, 'كلمة المرور 8 أحرف على الأقل');
    if (!/[A-Za-z\u0600-\u06FF]/.test(password) || !/\d/.test(password)) return fail(res, 400, 'اجعل كلمة المرور حروفًا وأرقامًا');
    if (db().users.some(u => u.email === email)) return fail(res, 409, 'تعذّر إنشاء الحساب بهذه البيانات');
    // أول حساب يُنشأ في المنصة يصبح المالك؛ البقية مستخدمون عاديون
    const first = db().users.length === 0;
    const user = {
      id: crypto.randomUUID(), email,
      name: String(body.name || '').trim().slice(0, 24) || email.split('@')[0],
      password: hashPassword(password), createdAt: new Date().toISOString(),
      role: first ? 'owner' : 'user', admin: first,
    };
    db().users.push(user); store.save();
    sendJSON(res, 201, { ok: true, token: signToken({ uid: user.id }), user: publicUser(user) });
  });

  router.post('/api/auth/login', async (req, res) => {
    if (!authGuard(req, res)) return;
    const body = await readBody(req).catch(() => null);
    if (!body) return fail(res, 400, 'طلب غير صالح');
    const email = String(body.email || '').trim().toLowerCase();
    const user = db().users.find(u => u.email === email);
    const pw = String(body.password || '');
    // مقارنة ثابتة الزمن حتى لو الحساب غير موجود (منع تخمين الإيميلات)
    const ok = user ? verifyPassword(pw, user.password) : (verifyPassword(pw, fakeHash), false);
    if (!ok) return fail(res, 401, 'بيانات الدخول غير صحيحة');
    sendJSON(res, 200, { ok: true, token: signToken({ uid: user.id }), user: publicUser(user) });
  });

  router.get('/api/me', async (req, res) => {
    const u = currentUser(req, store);
    if (!u) return fail(res, 401, 'غير مسجّل');
    const prog = db().progress[u.id] || {};
    sendJSON(res, 200, {
      ok: true, user: publicUser(u),
      favorites: db().favorites[u.id] || [],
      progress: prog,
      stats: {
        favorites: (db().favorites[u.id] || []).length,
        watched: Object.keys(prog).length,
        minutes: Math.round(Object.values(prog).reduce((a, p) => a + (Number(p.t) || 0), 0) / 60),
      },
    });
  });

  router.post('/api/me/favorites', async (req, res) => {
    const u = requireUser(req, res, store); if (!u) return;
    const body = await readBody(req).catch(() => null);
    if (!body || !body.item || !body.item.id) return fail(res, 400, 'عنصر غير صالح');
    const list = db().favorites[u.id] = db().favorites[u.id] || [];
    const i = list.findIndex(x => x.id === body.item.id);
    if (body.remove || i >= 0) { if (i >= 0) list.splice(i, 1); }
    else list.unshift({ ...body.item, addedAt: Date.now() });
    if (list.length > 200) list.length = 200;
    store.save();
    sendJSON(res, 200, { ok: true, favorites: list });
  });

  router.post('/api/me/progress', async (req, res) => {
    const u = requireUser(req, res, store); if (!u) return;
    const body = await readBody(req).catch(() => null);
    if (!body || !body.key) return fail(res, 400, 'مفتاح مطلوب');
    const p = db().progress[u.id] = db().progress[u.id] || {};
    p[body.key] = {
      t: Number(body.t) || 0,
      pct: Math.max(0, Math.min(100, Number(body.pct) || 0)),
      at: Date.now(),
      item: body.item || (p[body.key] && p[body.key].item),
      ep: body.ep || (p[body.key] && p[body.key].ep) || null,
      dur: Number(body.dur) || (p[body.key] && p[body.key].dur) || 0,
    };
    const keys = Object.keys(p);
    if (keys.length > 300) keys.slice(0, keys.length - 300).forEach(k => delete p[k]);
    store.save();
    sendJSON(res, 200, { ok: true, count: Object.keys(p).length });
  });

  /** تعديل الاسم. */
  router.post('/api/me/profile', async (req, res) => {
    const u = requireUser(req, res, store); if (!u) return;
    const body = await readBody(req).catch(() => null);
    const name = String((body && body.name) || '').trim().slice(0, 24);
    if (name.length < 2) return fail(res, 400, 'الاسم قصير جدًا');
    u.name = name; store.save();
    sendJSON(res, 200, { ok: true, user: publicUser(u) });
  });

  /** تغيير كلمة المرور (يتطلب الكلمة الحالية). */
  router.post('/api/me/password', async (req, res) => {
    const u = requireUser(req, res, store); if (!u) return;
    if (!authGuard(req, res)) return;
    const body = await readBody(req).catch(() => null);
    const cur = String((body && body.current) || '');
    const next = String((body && body.next) || '');
    if (!verifyPassword(cur, u.password)) return fail(res, 401, 'كلمة المرور الحالية غير صحيحة');
    if (next.length < 8) return fail(res, 400, 'كلمة المرور الجديدة 8 أحرف على الأقل');
    if (!/[A-Za-z\u0600-\u06FF]/.test(next) || !/\d/.test(next)) return fail(res, 400, 'اجعلها حروفًا وأرقامًا');
    u.password = hashPassword(next); store.save();
    sendJSON(res, 200, { ok: true, token: signToken({ uid: u.id }) });
  });
};
