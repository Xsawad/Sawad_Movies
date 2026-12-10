'use strict';
/**
 * CimaWbas — أفلام أونلاين (هندية/تركية).
 * الصفحات: /category.php?cat=<slug>&page=<n> — والمشاهدة /watch.php?vid=<hex>
 */
const { getText, clean, posterUrl, absUrl, matches } = require('./fetch');

const BASE = (process.env.AR_CIMA_BASE || 'https://cimawbas.sbs').replace(/\/+$/, '');
const CATS = [
  { slug: 'online-movies3', label: 'أفلام أونلاين' },
  { slug: 'indian-movies1', label: 'هندية' },
  { slug: 'turkish-movies', label: 'تركية' },
];

const ANCHOR = /<a[^>]+href=["']([^"']*watch\.php\?vid=([a-f0-9]+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
const IMG = /<img[^>]+src=["']([^"']+)["']/i;
const TITLE_ATTR = /title=["']([^"']+)["']/i;
const ALT_ATTR = /alt=["']([^"']+)["']/i;

module.exports = {
  id: 'cimawbas',
  name: 'CimaWbas',
  short: 'CW',
  desc: 'أفلام أونلاين عربية وهندية وتركية مع سيرفرات HLS/MP4 مباشرة.',
  kinds: ['movie'],
  defaultCat: CATS[0].slug,

  categories: async () => CATS.map(c => ({ ...c })),

  async list(cache, { cat = '', page = 1 } = {}) {
    const slug = cat || CATS[0].slug;
    const key = `ar:cima:list:${slug}:${page}`;
    return cache.wrap(key, 1000 * 60 * 10, async () => {
      const raw = await getText(`${BASE}/category.php?cat=${encodeURIComponent(slug)}&page=${page}`, { referer: BASE + '/' });
      const items = [];
      const seen = new Set();
      ANCHOR.lastIndex = 0;
      let m;
      while ((m = ANCHOR.exec(raw))) {
        const vid = m[2];
        if (seen.has(vid)) continue;
        seen.add(vid);
        const inner = m[3];
        const tm = TITLE_ATTR.exec(inner) || ALT_ATTR.exec(inner);
        const im = IMG.exec(inner);
        items.push({
          id: vid,
          title: (tm ? clean(tm[1]) : '') || 'فيلم ' + vid,
          poster: im ? posterUrl(BASE, im[1]) : '',
          kind: 'movie',
        });
      }
      const pages = [...raw.matchAll(/page=(\d+)/g)].map(x => Number(x[1]));
      return { items, page, maxPage: pages.length ? Math.max(...pages) : 1 };
    });
  },

  /** بحث بالعنوان داخل تصنيفات الموقع (لا يملك الموقع بحثًا خاصًا). */
  async search(cache, { q, kind = 'movie' } = {}) {
    const pages = await Promise.allSettled(CATS.map(c => this.list(cache, { cat: c.slug, page: 1 })));
    const seen = new Set();
    const items = [];
    for (const p of pages) {
      if (p.status !== 'fulfilled') continue;
      for (const it of p.value.items) {
        if (seen.has(it.id) || !matches(it.title, q)) continue;
        seen.add(it.id);
        items.push(it);
      }
    }
    return { items, page: 1, maxPage: 1 };
  },

  async resolve(cache, { id } = {}) {
    const vid = String(id || '').trim();
    if (!/^[a-f0-9]+$/i.test(vid)) return { ok: false, error: 'معرّف غير صالح', sources: [] };
    const pageUrl = `${BASE}/watch.php?vid=${vid}`;
    const raw = await getText(pageUrl, { referer: BASE + '/' });
    let urls = [...raw.matchAll(/https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)[^\s"'<>]*/gi)].map(m => m[0]);
    if (!urls.length) {
      const pm = raw.match(/pm_video_data\s*=\s*\{([^}]+)\}/);
      if (pm) urls = [...pm[1].matchAll(/https?:\/\/[^\s"'<>\\]+/g)].map(m => m[0]);
    }
    urls = [...new Set(urls.map(u => u.replace(/\\\//g, '/').replace(/&amp;/g, '&')))];
    if (!urls.length) return { ok: false, error: 'لا يوجد فيديو مباشر لهذا العمل', sources: [] };
    return {
      ok: true,
      sources: urls.slice(0, 8).map((u, i) => ({
        url: absUrl(pageUrl, u),
        label: /\.m3u8(\?|$)/i.test(u) ? 'HLS' : 'MP4 ' + (i + 1),
        type: /\.m3u8(\?|$)/i.test(u) ? 'hls' : 'mp4',
        referer: BASE + '/',
      })),
    };
  },

  async health() {
    const t0 = Date.now();
    try {
      const raw = await getText(BASE + '/', { timeout: 9000, retries: 0 });
      return { ok: raw.length > 500, ms: Date.now() - t0 };
    } catch (e) {
      return { ok: false, ms: Date.now() - t0, error: e.message };
    }
  },
};
