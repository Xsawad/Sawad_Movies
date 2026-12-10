'use strict';
/** تعليقات + تقييمات بالنجوم لكل عمل. */
const crypto = require('crypto');
const { sendJSON, fail, readBody } = require('../lib/http');
const { requireUser, currentUser } = require('../lib/auth');

const MAX_TEXT = 600;

module.exports = (ctx) => {
  const { router, store } = ctx;
  const db = () => store.data;
  const bucket = (map, id) => (db()[map][id] = db()[map][id] || {});

  // ---------- تعليقات ----------
  router.get('/api/items/:id/comments', (req, res) => {
    const list = (db().comments[req.params.id] || []).slice(-200).reverse();
    sendJSON(res, 200, { ok: true, count: list.length, comments: list });
  });

  router.post('/api/items/:id/comments', async (req, res) => {
    const user = requireUser(req, res, store); if (!user) return;
    const body = await readBody(req).catch(() => null);
    const text = String((body && body.text) || '').trim();
    if (text.length < 2) return fail(res, 400, 'التعليق قصير جدًا');
    if (text.length > MAX_TEXT) return fail(res, 400, `الحد ${MAX_TEXT} حرفًا`);

    const list = (db().comments[req.params.id] = db().comments[req.params.id] || []);
    const now = Date.now();
    if (list.filter(c => c.uid === user.id && now - c.at < 60000).length >= 5) {
      return fail(res, 429, 'هدّئ قليلًا — 5 تعليقات في الدقيقة كحد أقصى');
    }
    const c = {
      id: crypto.randomUUID(), uid: user.id,
      name: user.name || user.email.split('@')[0], text, at: now, likes: [],
    };
    list.push(c);
    if (list.length > 500) list.splice(0, list.length - 500);
    store.save();
    sendJSON(res, 201, { ok: true, comment: c });
  });

  router.post('/api/comments/:cid/like', async (req, res) => {
    const user = requireUser(req, res, store); if (!user) return;
    for (const itemId of Object.keys(db().comments)) {
      const c = db().comments[itemId].find(x => x.id === req.params.cid);
      if (!c) continue;
      c.likes = c.likes || [];
      const i = c.likes.indexOf(user.id);
      if (i >= 0) c.likes.splice(i, 1); else c.likes.push(user.id);
      store.save();
      return sendJSON(res, 200, { ok: true, likes: c.likes.length, liked: i < 0 });
    }
    fail(res, 404, 'التعليق غير موجود');
  });

  router.post('/api/comments/:cid/delete', async (req, res) => {
    const user = requireUser(req, res, store); if (!user) return;
    for (const itemId of Object.keys(db().comments)) {
      const list = db().comments[itemId];
      const i = list.findIndex(x => x.id === req.params.cid);
      if (i < 0) continue;
      if (list[i].uid !== user.id && !user.admin) return fail(res, 403, 'لا تملك هذا التعليق');
      list.splice(i, 1);
      store.save();
      return sendJSON(res, 200, { ok: true });
    }
    fail(res, 404, 'التعليق غير موجود');
  });

  // ---------- تقييمات ----------
  router.get('/api/items/:id/rating', (req, res) => {
    const r = db().ratings[req.params.id] || {};
    const values = Object.values(r).filter(v => v >= 1 && v <= 5);
    const avg = values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : 0;
    const me = currentUser(req, store);
    sendJSON(res, 200, { ok: true, avg, count: values.length, mine: me ? (r[me.id] || 0) : 0,
      histogram: [1, 2, 3, 4, 5].map(n => ({ n, c: values.filter(v => v === n).length })) });
  });

  router.post('/api/items/:id/rating', async (req, res) => {
    const user = requireUser(req, res, store); if (!user) return;
    const body = await readBody(req).catch(() => null);
    const value = Number(body && body.value);
    if (!(value >= 1 && value <= 5)) return fail(res, 400, 'التقييم من 1 إلى 5');
    const r = bucket('ratings', req.params.id);
    r[user.id] = Math.round(value);
    store.save();
    const values = Object.values(r);
    sendJSON(res, 200, {
      ok: true, mine: r[user.id], count: values.length,
      avg: Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10,
    });
  });

  /** أكثر الأعمال تقييمًا — لصف في الرئيسية. */
  router.get('/api/top-rated', (req, res) => {
    const out = Object.entries(db().ratings).map(([id, r]) => {
      const v = Object.values(r);
      return { id, count: v.length, avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0 };
    }).filter(x => x.count >= 1).sort((a, b) => (b.avg - a.avg) || (b.count - a.count)).slice(0, 12);
    sendJSON(res, 200, { ok: true, items: out });
  });
};
