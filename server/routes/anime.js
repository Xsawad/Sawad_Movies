'use strict';
const { sendJSON, fail } = require('../lib/http');
const anilist = require('../lib/sources/anilist');

module.exports = (ctx) => {
  const { router, cache } = ctx;

  /** كتالوج الأنمي: صفوف (رائج/شائع/أفضل/يُعرض الآن/أفلام). */
  router.get('/api/anime', async (req, res) => {
    try {
      const rows = await anilist.allRows(cache);
      const usable = rows.filter(r => (r.items || []).length);
      if (!usable.length) return fail(res, 502, 'تعذّر الوصول إلى كتالوج الأنمي');
      sendJSON(res, 200, { ok: true, rows, generated: new Date().toISOString() });
    } catch (e) { fail(res, 502, 'تعذّر جلب الأنمي: ' + e.message); }
  });

  router.get('/api/anime/:list', async (req, res) => {
    const { list } = req.params;
    const page = Math.max(1, Math.min(20, Number(req.query.page) || 1));
    try {
      const items = await anilist.list(list, cache, page);
      sendJSON(res, 200, { ok: true, list, page, title: (anilist.LISTS[list] || {}).title || list, items });
    } catch (e) { fail(res, 502, e.message); }
  });
};
