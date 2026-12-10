'use strict';
const { sendJSON, fail } = require('../lib/http');
const tmdb = require('../lib/sources/tmdb');
const archive = require('../lib/sources/archive');

module.exports = (ctx) => {
  const { router, cache } = ctx;

  /** الصفحة الرئيسية السينمائية: شرائح هيرو + صفوف ديناميكية. */
  router.get('/api/featured', async (req, res) => {
    if (!tmdb.configured()) {
      return sendJSON(res, 200, {
        ok: true, configured: false,
        hero: archive.curatedItems().map(i => ({ ...i, backdrop: i.poster })),
        rows: [], note: 'أضف TMDB_API_KEY لتفعيل الشرائح السينمائية والتقييمات',
      });
    }
    try {
      const [hero, rows] = await Promise.all([tmdb.heroSlides(cache, 5), tmdb.allRows(cache)]);
      // اربط كل شريحة بما يمكن تشغيله فعليًا (بحث سريع في الأرشيف بالعنوان)
      sendJSON(res, 200, { ok: true, configured: true, hero, rows, generated: new Date().toISOString() });
    } catch (e) {
      fail(res, 502, 'تعذّر جلب المحتوى المميز: ' + e.message);
    }
  });

  /** تفاصيل عمل من TMDB (يستخدمها زر التفاصيل). */
  router.get('/api/tmdb/:type/:id', async (req, res) => {
    const { type, id } = req.params;
    if (!['movie', 'tv'].includes(type)) return fail(res, 400, 'نوع غير صالح');
    if (!tmdb.configured()) return fail(res, 503, 'TMDB غير مهيّأ');
    try {
      const item = await cache.wrap(`tmdb:d:${type}:${id}`, 1000 * 60 * 60 * 12, () => tmdb.details(type, id, cache));
      sendJSON(res, 200, { ok: true, item });
    } catch (e) { fail(res, 502, e.message); }
  });
  /** أعمال مشابهة (تظهر في صفحة التفاصيل). */
  router.get('/api/tmdb/:type/:id/similar', async (req, res) => {
    const { type, id } = req.params;
    if (!['movie', 'tv'].includes(type)) return fail(res, 400, 'نوع غير صالح');
    if (!/^\d+$/.test(id)) return fail(res, 400, 'معرّف غير صالح');
    if (!tmdb.configured()) return fail(res, 503, 'TMDB غير مهيّأ');
    try {
      const items = await cache.wrap(`tmdb:sim:${type}:${id}`, 1000 * 60 * 60 * 12,
        () => tmdb.similar(type, id, cache));
      sendJSON(res, 200, { ok: true, items });
    } catch (e) { fail(res, 502, e.message); }
  });
};
