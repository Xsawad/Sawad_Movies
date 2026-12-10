'use strict';
const { sendJSON, fail } = require('../lib/http');
const tmdb = require('../lib/sources/tmdb');
const anilist = require('../lib/sources/anilist');
const archive = require('../lib/sources/archive');

/** التصنيفات المعروضة في صفحة الأقسام (عربي + خرائط لكل مصدر). */
const GENRES = [
  { id: 'action',      ar: 'أكشن',        tmdb: 28,    al: 'Action',      sub: 'subject:"action"' },
  { id: 'romance',     ar: 'رومانسية',    tmdb: 10749, al: 'Romance' },
  { id: 'crime',       ar: 'تحقيق وجرائم', tmdb: 80,    al: 'Mystery',     sub: 'subject:"crime"' },
  { id: 'drama',       ar: 'دراما',       tmdb: 18,    al: 'Drama' },
  { id: 'comedy',      ar: 'كوميديا',     tmdb: 35,    al: 'Comedy',      sub: 'subject:"comedy"' },
  { id: 'horror',      ar: 'رعب',         tmdb: 27,    al: 'Horror',      sub: 'subject:"horror"' },
  { id: 'scifi',       ar: 'خيال علمي',   tmdb: 878,   al: 'Sci-Fi',      sub: 'subject:"science fiction"' },
  { id: 'thriller',    ar: 'إثارة',       tmdb: 53,    al: 'Thriller',    sub: 'subject:"thriller"' },
  { id: 'adventure',   ar: 'مغامرة',      tmdb: 12,    al: 'Adventure' },
  { id: 'fantasy',     ar: 'خيال',        tmdb: 14,    al: 'Fantasy' },
  { id: 'animation',   ar: 'أنيميشن',     tmdb: 16,    al: 'Slice of Life' },
  { id: 'documentary', ar: 'وثائقي',      tmdb: 99,    al: null },
  { id: 'family',      ar: 'عائلي',       tmdb: 10751, al: null },
  { id: 'history',     ar: 'تاريخي',      tmdb: 36,    al: null },
  { id: 'war',         ar: 'حرب',         tmdb: 10752, al: 'Military' },
];

/** لا نترك مصدرًا بطيئًا يعطّل الصفحة كلها. */
const withTimeout = (p, ms, fallback) => Promise.race([
  p.catch(() => fallback),
  new Promise(res => setTimeout(() => res(fallback), ms)),
]);

const TYPES = [
  { id: 'all', ar: 'الكل' },
  { id: 'movie', ar: 'أفلام' },
  { id: 'tv', ar: 'مسلسلات' },
  { id: 'anime', ar: 'أنمي' },
];

module.exports = (ctx) => {
  const { router, cache } = ctx;

  router.get('/api/categories', (req, res) => {
    sendJSON(res, 200, { ok: true, types: TYPES, genres: GENRES.map(({ id, ar }) => ({ id, ar })) });
  });

  /**
   * أقسام: نوع + تصنيف + صفحة.
   * يدمج المصادر المتاحة فقط، ويتجاوز أي مصدر فاشل.
   */
  router.get('/api/sections', async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const type = url.searchParams.get('type') || 'all';
    const genreId = url.searchParams.get('genre') || '';
    const page = Math.max(1, Math.min(20, Number(url.searchParams.get('page')) || 1));
    const genre = GENRES.find(g => g.id === genreId) || null;

    const wantMovie = type === 'all' || type === 'movie';
    const wantTv = type === 'all' || type === 'tv';
    const wantAnime = type === 'all' || type === 'anime';

    const jobs = [];
    if (tmdb.configured() && genre && genre.tmdb) {
      if (wantMovie) jobs.push(withTimeout(tmdb.discover('movie', genre.tmdb, page, cache), 8000, []).then(x => ['movie', x]));
      if (wantTv) jobs.push(withTimeout(tmdb.discover('tv', genre.tmdb, page, cache), 8000, []).then(x => ['tv', x]));
    }
    if (wantAnime && (!genre || genre.al)) {
      jobs.push(withTimeout(anilist.byGenre(genre ? genre.al : 'Action', page, cache), 8000, []).then(x => ['anime', x]));
    }
    // الأرشيف الكلاسيكي يُستخدم فقط إذا لم يكن TMDB مفعّلًا (وإلا صارت الأقسام حديثة بالكامل)
    if (!tmdb.configured() && wantMovie && genre && genre.sub) {
      jobs.push(withTimeout(archive.bySubject(genre.sub, { rows: 12, page }).then(r => r.items), 6000, []).then(x => ['archive', x]));
    }

    const results = await Promise.all(jobs);
    const buckets = { movie: [], tv: [], anime: [], archive: [] };
    results.forEach(([k, items]) => { buckets[k] = items || []; });

    // ترتيب العرض: أفلام ثم مسلسلات ثم أنمي ثم أرشيف (المحتوى القابل للتشغيل)
    const ordered = []
      .concat(buckets.movie)
      .concat(buckets.tv)
      .concat(buckets.anime)
      .concat(buckets.archive);

    if (!ordered.length) {
      return fail(res, 502, 'لا توجد نتائج الآن — تحقّق من المصادر أو أضف مفتاح TMDB');
    }
    sendJSON(res, 200, {
      ok: true, type, genre: genre ? genre.ar : 'الكل', page,
      counts: { movies: buckets.movie.length, tv: buckets.tv.length, anime: buckets.anime.length, archive: buckets.archive.length },
      items: ordered,
    });
  });
};
