'use strict';
/**
 * AloyTV — أفلام ومسلسلات على WordPress.
 * القائمة من /wp-json/wp/v2/posts، والسيرفرات من /watch/<slug>/servers/.
 * يدعم تفكيك ok.ru إلى MP4/HLS مباشر بدل الاكتفاء بالإطار.
 */
const { getText, getJSONPaged, clean, absUrl, isHttp } = require('./fetch');

const BASE = (process.env.AR_ALOY_BASE || 'https://aloytv.co').replace(/\/+$/, '');
const API = `${BASE}/wp-json/wp/v2`;
const SKIP = /aloytv\.co|fonts\.|api\.w\.org|googleapis|gstatic|google-analytics|googletagmanager|wp\.com|gravatar|jquery|bootstrap|cdnjs/i;

/** ok.ru: يقرأ flashvars.metadata ويستخرج MP4 + HLS. */
async function fromOkRu(url) {
  try {
    const raw = await getText(url, { referer: url, timeout: 10000, retries: 0 });
    const m = raw.match(/data-options="([^"]+)"/);
    if (!m) return [];
    const opts = JSON.parse(clean(m[1]).replace(/&quot;/g, '"'));
    let meta = opts && opts.flashvars && opts.flashvars.metadata;
    if (typeof meta === 'string') meta = JSON.parse(meta);
    if (!meta || typeof meta !== 'object') return [];
    const out = (meta.videos || [])
      .filter(v => v && v.url)
      .map(v => ({ url: v.url, label: v.name || 'MP4', type: 'mp4', referer: url }));
    if (meta.hlsManifestUrl) out.push({ url: meta.hlsManifestUrl, label: 'HLS', type: 'hls', referer: url });
    return out;
  } catch { return []; }
}

module.exports = {
  id: 'aloytv',
  name: 'AloyTV',
  short: 'AT',
  desc: 'أفلام ومسلسلات حديثة مع فكّ روابط ok.ru إلى ملفات مباشرة.',
  kinds: ['movie', 'series'],
  defaultCat: '',

  async categories(cache) {
    return cache.wrap('ar:aloy:cats', 1000 * 60 * 60 * 6, async () => {
      const { data } = await getJSONPaged(`${API}/categories?per_page=100&orderby=count&order=desc`);
      return (Array.isArray(data) ? data : [])
        .filter(c => Number(c.count) > 0)
        .map(c => ({ slug: String(c.id), label: clean(c.name) }));
    });
  },

  async list(cache, { kind = 'movie', cat = '', page = 1, q = '' } = {}) {
    const perPage = 24;
    const params = new URLSearchParams({ page: String(page), per_page: String(perPage), _embed: 'wp:featuredmedia' });
    if (q) params.set('search', q);
    if (cat) params.set('categories', cat);
    const key = `ar:aloy:list:${cat}:${page}:${q}`;
    return cache.wrap(key, 1000 * 60 * 10, async () => {
      const { data, totalPages } = await getJSONPaged(`${API}/posts?${params}`);
      const items = (Array.isArray(data) ? data : []).map(it => {
        const media = (it._embedded && it._embedded['wp:featuredmedia']) || [];
        const first = Array.isArray(media) ? media[0] : media;
        const cats = (it._embedded && it._embedded['wp:term']) || [];
        const flat = Array.isArray(cats) ? cats.flat() : [];
        const isSeries = flat.some(t => /مسلسل|series|حلقات/i.test(clean(t && t.name)));
        return {
          id: it.slug,
          title: clean(it.title && it.title.rendered),
          poster: (first && first.source_url) || '',
          kind: kind === 'series' || isSeries ? 'series' : 'movie',
          date: it.date || '',
        };
      });
      return { items, page, maxPage: Math.min(50, totalPages) };
    });
  },

  /** بحث WordPress (يمتد للمسلسلات إن لم يجد في الأفلام). */
  async search(cache, { q, kind = 'movie' } = {}) {
    const first = await this.list(cache, { kind, q, page: 1 });
    if (first.items.length) return first;
    const other = await this.list(cache, { kind: 'series', q, page: 1 }).catch(() => ({ items: [] }));
    return { items: other.items, page: 1, maxPage: 1 };
  },

  async resolve(cache, { id } = {}) {
    const slug = String(id || '').trim().replace(/^\/+|\/+$/g, '');
    if (!slug) return { ok: false, error: 'معرّف غير صالح', sources: [] };
    const pageUrl = `${BASE}/watch/${slug}/`;
    const raw = await getText(`${pageUrl}servers/`, { referer: pageUrl });
    const urls = [...new Set([...raw.matchAll(/https?:\/\/[^\s"'<>\\]+/g)]
      .map(x => x[0].replace(/\\\//g, '/').replace(/&amp;/g, '&'))
      .filter(u => isHttp(u) && !SKIP.test(u)))];

    // ok.ru أولًا: يعطي ملفًا مباشرًا يعمل داخل المشغّل
    const okRu = urls.filter(u => /ok\.ru\/videoembed/i.test(u)).slice(0, 2);
    for (const u of okRu) {
      const direct = await fromOkRu(u);
      if (direct.length) return { ok: true, sources: direct };
    }
    const sources = urls.slice(0, 15).map(u => ({
      url: absUrl(pageUrl, u),
      label: /ok\.ru/i.test(u) ? 'ok.ru' : 'iframe',
      type: 'iframe',
      referer: pageUrl,
    }));
    if (!sources.length) return { ok: false, error: 'لا توجد سيرفرات في صفحة المشاهدة', sources: [] };
    return { ok: true, sources };
  },

  async health() {
    const t0 = Date.now();
    try {
      const raw = await getText(API, { timeout: 9000, retries: 0 });
      return { ok: raw.includes('wp/v2'), ms: Date.now() - t0 };
    } catch (e) {
      return { ok: false, ms: Date.now() - t0, error: e.message };
    }
  },
};
