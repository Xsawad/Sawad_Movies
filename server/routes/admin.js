'use strict';
const { sendJSON, fail } = require('../lib/http');
const { requireOwner } = require('../lib/auth');
const archive = require('../lib/sources/archive');

module.exports = (ctx) => {
  const { router, cache, store } = ctx;

  router.get('/api/admin/stats', async (req, res) => {
    if (!requireOwner(req, res, store)) return;
    sendJSON(res, 200, {
      ok: true,
      users: store.data.users.length,
      favorites: Object.values(store.data.favorites).reduce((a, b) => a + b.length, 0),
      progress: Object.values(store.data.progress).reduce((a, b) => a + Object.keys(b).length, 0),
      cache: cache.stats(), uptime: Math.round(process.uptime()),
    });
  });

  /** قائمة المستخدمين بلا كلمات مرور. */
  router.get('/api/admin/users', async (req, res) => {
    if (!requireOwner(req, res, store)) return;
    const users = store.data.users.map(u => ({
      id: u.id, email: u.email, name: u.name, createdAt: u.createdAt,
      favorites: (store.data.favorites[u.id] || []).length,
      progress: Object.keys(store.data.progress[u.id] || {}).length,
    }));
    sendJSON(res, 200, { ok: true, count: users.length, users });
  });

  router.post('/api/admin/users/:id/delete', async (req, res) => {
    if (!requireOwner(req, res, store)) return;
    const { id } = req.params;
    const i = store.data.users.findIndex(u => u.id === id);
    if (i < 0) return fail(res, 404, 'مستخدم غير موجود');
    store.data.users.splice(i, 1);
    delete store.data.favorites[id];
    delete store.data.progress[id];
    store.save();
    sendJSON(res, 200, { ok: true, deleted: id });
  });

  router.post('/api/admin/cache/clear', async (req, res) => {
    if (!requireOwner(req, res, store)) return;
    cache.clear();
    sendJSON(res, 200, { ok: true, cleared: true });
  });

  /** فحص مجموعة قبل إضافتها للواجهة. */
  router.get('/api/admin/ingest', async (req, res) => {
    if (!requireOwner(req, res, store)) return;
    const url = new URL(req.url, 'http://x');
    const q = url.searchParams.get('q');
    if (!q) return fail(res, 400, 'مرّر ?q=');
    try {
      const r = await archive.search(q, { rows: Number(url.searchParams.get('rows')) || 12 });
      sendJSON(res, 200, { ok: true, total: r.total, items: r.items });
    } catch (e) { fail(res, 502, e.message); }
  });
};
