'use strict';
/**
 * أفلام عربية (TMDB) — مصدر استكشاف: كتالوج حديث بالعربية مع تقييمات وقصص،
 * بلا رابط تشغيل مباشر. عند الفتح يُقترح البحث عنه في المصادر العربية الستة.
 */
const tmdb = require('../tmdb');

const BASE_URL = 'https://www.themoviedb.org';

module.exports = {
  id: 'tmdb-ar',
  name: 'أفلام عربية',
  short: 'AR',
  desc: 'كتالوج TMDB للأفلام والمسلسلات العربية: تقييمات وقصص وبوسترات — للاستكشاف ثم البحث عنها في المصادر.',
  kinds: ['movie', 'series'],
  defaultCat: '',
  discovery: true,
  playable: false,

  categories: async () => [
    { slug: 'arabic', label: 'أفلام عربية حديثة' },
    { slug: 'arabic_tv', label: 'مسلسلات عربية' },
    { slug: 'arabic_top', label: 'الأعلى تقييمًا' },
  ],

  async list(cache, { kind = 'movie', cat = '', page = 1 } = {}) {
    if (!tmdb.configured()) {
      throw new Error('TMDB غير مهيّأ — أضف TMDB_API_KEY في .env لتفعيل هذا المصدر');
    }
    const key = cat || (kind === 'series' ? 'arabic_tv' : 'arabic');
    const out = await cache.wrap(`ar:tmdb:${key}:${page}`, 1000 * 60 * 60 * 6, () => this._fetch(key, page, cache));
    return { items: out, page, maxPage: 5 };
  },

  async _fetch(key, page, cache) {
    if (key === 'arabic_top') {
      const items = await tmdb.discover('movie', null, page, cache, {
        with_original_language: 'ar', sort_by: 'vote_average.desc', 'vote_count.gte': '50',
      });
      return items.map(toItem);
    }
    const type = key === 'arabic_tv' ? 'tv' : 'movie';
    const items = await tmdb.discover(type, null, page, cache, {
      with_original_language: 'ar', sort_by: 'popularity.desc',
    });
    return items.map(toItem);
  },

  async search(cache, { q, kind = 'movie' } = {}) {
    if (!tmdb.configured()) return { items: [], page: 1, maxPage: 1 };
    const items = await tmdb.search(q, cache).catch(() => []);
    return { items: items.map(toItem), page: 1, maxPage: 1 };
  },

  /** لا رابط تشغيل — الواجهة تعرض «ابحث عنه في المصادر». */
  async resolve() {
    return { ok: false, error: 'مصدر استكشاف فقط — استخدم «ابحث في المصادر العربية» بنفس العنوان', sources: [] };
  },

  async health() {
    if (!tmdb.configured()) return { ok: false, ms: 0, error: 'TMDB غير مهيّأ' };
    const t0 = Date.now();
    try {
      const r = await tmdb.health();
      return { ok: !!r.ok, ms: r.ms || (Date.now() - t0), count: r.count };
    } catch (e) {
      return { ok: false, ms: Date.now() - t0, error: e.message };
    }
  },
};

function toItem(r) {
  return {
    id: String(r.tmdbId || r.id || '').replace(/^tm:(mv|tv)/, ''),
    title: r.title,
    poster: r.poster || '',
    kind: r.type === 'مسلسل' ? 'series' : 'movie',
    year: r.year,
    rating: r.rating,
    desc: r.desc,
    playable: false,
    link: r.tmdbId ? `${BASE_URL}/${r.tmdbType === 'tv' ? 'tv' : 'movie'}/${r.tmdbId}` : '',
  };
}
