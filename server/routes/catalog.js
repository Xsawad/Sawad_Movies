'use strict';
const { sendJSON, fail } = require('../lib/http');
const archive = require('../lib/sources/archive');
const { proxyFetch } = require('../lib/fetchjson');
const tvmaze = require('../lib/sources/tvmaze');
const tmdb = require('../lib/sources/tmdb');
const arSources = require('../lib/sources/ar');

const HOME_ROWS = [
  { key: 'curated', note: 'مُتحقَّق ✓', rows: 0 },
  { key: 'features', note: 'Internet Archive', rows: 16 },
  { key: 'cartoons', note: 'Internet Archive', rows: 14 },
  { key: 'tv', note: 'Internet Archive', rows: 14 },
  { key: 'docs', note: 'Internet Archive', rows: 14 },
  { key: 'action', note: 'Internet Archive', rows: 14 },
];
const HOME_TTL = 1000 * 60 * 30;

module.exports = (ctx) => {
  const { router, cache } = ctx;

  /** صفوف الصفحة الرئيسية — تُبنى بالتوازي وتُخزَّن في الكاش. */
  router.get('/api/home', async (req, res) => {
    const rows = await Promise.all(HOME_ROWS.map(async def => {
      if (def.key === 'curated') {
        return { key: 'curated', title: 'تعمل الآن — مُتحقَّق منها', note: def.note, items: archive.curatedItems() };
      }
      const col = archive.COLLECTIONS[def.key];
      try {
        const ck = 'home:' + def.key;
        let data = cache.get(ck, HOME_TTL);
        if (!data) {
          // مهلة صارمة لكل صف: مصدر بطيء لا يوقف الصفحة
          data = await Promise.race([
            archive.search(col.q, { rows: def.rows }),
            new Promise(r => setTimeout(() => r({ items: [], total: 0, timeout: true }), 13000)),
          ]);
          if (data.items.length) cache.set(ck, data);
        }
        return { key: def.key, title: col.title, note: def.note, items: data.items };
      } catch (e) {
        return { key: def.key, title: col.title, note: def.note, items: [], error: e.message };
      }
    }));
    sendJSON(res, 200, { ok: true, rows, generated: new Date().toISOString() });
  });

  /** بحث موحّد في المصدرين. */
  router.get('/api/search', async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const q = (url.searchParams.get('q') || '').trim();
    const type = url.searchParams.get('type') || 'all';
    if (q.length < 2) return fail(res, 400, 'اكتب حرفين على الأقل');
    const key = 'search:' + q.toLowerCase() + ':' + type;
    let data = cache.get(key, 1000 * 60 * 20);
    if (!data) {
      const jobs = [
        archive.search(`(title:(${JSON.stringify(q)}) OR ${JSON.stringify(q)}) AND mediatype:movies` + archive.MODERN + archive.PLAYABLE, { rows: 20 }),
        tvmaze.search(q),
      ];
      if (tmdb.configured()) jobs.push(tmdb.search(q, cache));
      const [ia, tv, tm] = await Promise.allSettled(jobs);
      // كل المصادر فشلت؟ لا نقول «لا نتائج» — نقول تعذّر الاتصال
      if (ia.status === 'rejected' && tv.status === 'rejected' && (!tm || tm.status === 'rejected')) {
        return fail(res, 502, 'تعذّر الوصول إلى المصادر — تحقّق من الشبكة أو حاول لاحقًا');
      }
      // TMDB أولًا: أفلام ومسلسلات حديثة، ثم الأرشيف وTVMaze
      data = []
        .concat(tm && tm.status === 'fulfilled' ? tm.value : [])
        .concat(ia.status === 'fulfilled' ? ia.value.items : [])
        .concat(tv.status === 'fulfilled' ? tv.value : []);
      if (data.length) cache.set(key, data);   // نتيجة فارغة = لا تُخزَّن
    }
    const filtered = type === 'all' ? data : data.filter(i => i.type === type);
    sendJSON(res, 200, { ok: true, q, count: filtered.length, items: filtered });
  });

  /** تفاصيل عنصر + حلقاته. */
  router.get('/api/items/:id', async (req, res) => {
    const { id } = req.params;
    try {
      if (id.startsWith('ia:')) {
        const data = await cache.wrap('item:' + id, 1000 * 60 * 60 * 12,
          () => archive.meta(id.slice(3)));
        return sendJSON(res, 200, { ok: true, item: data });
      }
      if (id.startsWith('tm:')) {
        const raw = id.slice(3);                       // mv123 | tv456
        const kind = raw.startsWith('tv') ? 'tv' : 'movie';
        const num = raw.replace(/^(tv|mv)/, '');
        if (!/^\d+$/.test(num)) return fail(res, 400, 'معرّف TMDB غير صالح');
        if (!tmdb.configured()) return fail(res, 503, 'TMDB غير مهيّأ — أضف TMDB_API_KEY');
        const item = await cache.wrap(`tmdb:d:${kind}:${num}`, 1000 * 60 * 60 * 12,
          () => tmdb.details(kind, num, cache));
        return sendJSON(res, 200, { ok: true, item });
      }
      if (id.startsWith('tv:')) {
        const showId = id.slice(3);
        const show = await cache.wrap('tvshow:' + showId, 1000 * 60 * 60 * 6, async () => {
          const r = await tvmaze.search(String(showId));
          return r[0] || null;
        });
        if (!show) return fail(res, 404, 'غير موجود');
        return sendJSON(res, 200, { ok: true, item: show });
      }
      return fail(res, 400, 'معرّف غير معروف');
    } catch (e) {
      return fail(res, 502, 'تعذّر جلب التفاصيل: ' + e.message);
    }
  });

  router.get('/api/items/:id/episodes', async (req, res) => {
    const { id } = req.params;
    try {
      if (id.startsWith('tv:')) {
        const eps = await cache.wrap('tveps:' + id, 1000 * 60 * 60 * 6, () => tvmaze.episodes(id.slice(3)));
        return sendJSON(res, 200, { ok: true, episodes: eps });
      }
      if (id.startsWith('tm:tv')) {
        const num = id.slice(5);
        if (!/^\d+$/.test(num)) return fail(res, 400, 'معرّف TMDB غير صالح');
        if (!tmdb.configured()) return fail(res, 503, 'TMDB غير مهيّأ — أضف TMDB_API_KEY');
        const eps = await cache.wrap('tmdb:eps:' + num, 1000 * 60 * 60 * 6,
          () => tmdb.allEpisodes(num, cache));
        return sendJSON(res, 200, { ok: true, episodes: eps, playable: false });
      }
      if (id.startsWith('ia:')) {
        const item = await cache.wrap('item:' + id, 1000 * 60 * 60 * 12, () => archive.meta(id.slice(3)));
        return sendJSON(res, 200, { ok: true, episodes: item.episodes || [] });
      }
      return fail(res, 400, 'معرّف غير معروف');
    } catch (e) {
      return fail(res, 502, e.message);
    }
  });

  /**
   * بروكسي صور: يمرّر بوسترات المصادر عبر السيرفر.
   * يحل مشكلة الحجب وCORS ويسمح بتخزين مؤقت.
   */
  router.get('/api/img', async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const target = url.searchParams.get('u') || '';
    let host = '';
    try { host = new URL(target).hostname; } catch { return fail(res, 400, 'رابط غير صالح'); }
    const allowed = /(^|\.)archive\.org$|(^|\.)tvmaze\.com$|(^|\.)tmdb\.org$|(^|\.)anilist\.co$|(^|\.)myanimelist\.net$/i;
    if (!allowed.test(host)) return fail(res, 403, 'مضيف غير مسموح');
    try {
      const up = await proxyFetch(target, { headers: { 'User-Agent': 'SawadMovies/5.1' } });
      if (!up.ok || !up.body) return fail(res, 502, 'تعذّر جلب الصورة');
      const type = up.headers.get('content-type') || 'image/jpeg';
      if (!/^image\//.test(type)) return fail(res, 415, 'ليس صورة');
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' });
      const reader = up.body.getReader();
      const pump = () => reader.read().then(({ done, value }) => {
        if (done) return res.end();
        if (!res.write(Buffer.from(value))) return res.once('drain', pump);
        pump();
      }).catch(() => res.end());
      pump();
    } catch (e) { fail(res, 502, e.message); }
  });

  /** مصادر متاحة للمستخدم. */
  router.get('/api/sources', async (req, res) => {
    sendJSON(res, 200, {
      ok: true,
      sources: [
        { id: 'archive', name: 'Internet Archive', free: true, key: false, playable: true,
          desc: 'أفلام ومسلسلات ملكية عامة مع ملفات MP4 جاهزة للتشغيل.' },
        { id: 'tvmaze', name: 'TVMaze', free: true, key: false, playable: false,
          desc: 'بيانات المسلسلات والحلقات وتواريخ البث.' },
        { id: 'tmdb', name: 'TMDB', free: true, key: true, playable: false,
          desc: 'كتالوج حديث: أفلام ومسلسلات، تقييمات، إعلانات، وروابط منصات المشاهدة الرسمية.' },
        // المصادر العربية الستة (نسخة Node من unified.py)
        ...arSources.publicList().map(s => ({
          id: s.id, name: s.name, short: s.short, free: true, key: false, playable: true, ar: true, desc: s.desc,
        })),
      ],
    });
  });
};
