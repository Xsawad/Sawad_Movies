'use strict';
const { sendJSON, fail } = require('../lib/http');
const archive = require('../lib/sources/archive');
const tmdb = require('../lib/sources/tmdb');

const SORTS = {
  popular: 'downloads desc',
  recent: 'addeddate desc',
  title: 'titleSorter asc',
  oldest: 'year asc',
  rating: 'avg_rating desc',
};

module.exports = (ctx) => {
  const { router, cache } = ctx;

  /** قائمة المجموعات المتاحة للتصفح. */
  router.get('/api/collections', async (req, res) => {
    const items = Object.entries(archive.COLLECTIONS).map(([key, c]) => ({
      key, title: c.title, query: c.q,
    }));
    // قوائم TMDB الحديثة تظهر بنفس شكل المجموعات (مفتاحها يبدأ بـ tm:)
    if (tmdb.configured()) {
      // كل قوائم TMDB (لا قوائم الرئيسية فقط) حتى تكون قابلة للتصفح والربط المباشر
      Object.keys(tmdb.LISTS).forEach(k => items.push({
        key: 'tm:' + k, title: tmdb.LISTS[k].title, query: 'tmdb',
        kind: tmdb.LISTS[k].type,
      }));
    }
    sendJSON(res, 200, { ok: true, collections: items, modern: tmdb.configured() });
  });

  /** تصفّح مجموعة مع صفحات وترتيب. */
  router.get('/api/browse', async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const key = url.searchParams.get('c') || 'features';
    const page = Math.max(1, Math.min(50, Number(url.searchParams.get('page')) || 1));
    const sortKey = url.searchParams.get('sort') || 'popular';

    // تصفّح كتالوج TMDB الحديث (tm:trending ، tm:popular_tv ...)
    if (key.startsWith('tm:')) {
      const listKey = key.slice(3);
      if (!tmdb.configured()) return fail(res, 503, 'TMDB غير مهيّأ — أضف TMDB_API_KEY في .env');
      if (!tmdb.LISTS[listKey]) return fail(res, 404, 'قائمة غير معروفة');
      try {
        const out = await tmdb.browse(listKey, page, sortKey, cache);
        return sendJSON(res, 200, {
          ok: true, key, title: out.title, page: out.page, sort: sortKey,
          total: out.total, pages: out.pages, items: out.items, modern: true,
        });
      } catch (e) {
        return fail(res, 502, 'تعذّر جلب القائمة: ' + e.message);
      }
    }

    const sort = SORTS[sortKey] || SORTS.popular;
    const col = archive.COLLECTIONS[key];
    if (!col) return fail(res, 404, 'مجموعة غير معروفة');
    const ck = `browse:${key}:${page}:${sort}`;
    try {
      let data = cache.get(ck, 1000 * 60 * 30);
      if (!data) {
        data = await archive.search(col.q, { rows: 24, page, sort });
        if (data.items.length) cache.set(ck, data);
      }
      sendJSON(res, 200, {
        ok: true, key, title: col.title, page, sort: sortKey,
        total: data.total, pages: Math.min(50, Math.ceil(data.total / 24) || 1),
        items: data.items,
      });
    } catch (e) { fail(res, 502, 'تعذّر جلب المجموعة: ' + e.message); }
  });
};
