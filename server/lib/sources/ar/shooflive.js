'use strict';
/**
 * Shooflive — أفلام وحلقات مسلسلات على WordPress REST API.
 * الترقيم الحقيقي من هيدر X-WP-TotalPages (النسخة القديمة كانت تثبّته على 1 فلا يعمل «المزيد»).
 */
const { getText, getJSONPaged, clean, absUrl, isHttp } = require('./fetch');

const BASE = (process.env.AR_SHOOFL_BASE || 'https://shooflive.watch').replace(/\/+$/, '');
const API = `${BASE}/wp-json/wp/v2`;

const EMBEDS = {
  'ok.ru': /ok\.ru\/videoembed/i,
  'vk.com': /vk\.com\/video_ext/i,
  dailymotion: /dailymotion\.com/i,
  youtube: /(?:youtube\.com\/embed\/|youtu\.be\/)/i,
  vimeo: /vimeo\.com/i,
  streamtape: /streamtape\.com/i,
  mixdrop: /mixdrop\./i,
  voe: /voe\./i,
  streamwish: /streamwish\./i,
  vidhide: /vidhide/i,
  filemoon: /filemoon/i,
};
const SKIP = ['shooflive', 'fonts.', 'api.w.org', 'googleapis', 'gstatic', 'google-analytics',
  'googletagmanager', 'facebook', 'twitter', 'telegram', 'whatsapp', 'jsdelivr', 'plyr',
  'jquery', 'wp.com', 'gravatar'];

const labelFor = u => {
  for (const [name, rx] of Object.entries(EMBEDS)) if (rx.test(u)) return name;
  return 'iframe';
};

const postType = kind => (kind === 'series' || kind === 'episodes' ? 'episodes' : 'movies');

module.exports = {
  id: 'shooflive',
  name: 'Shooflive',
  short: 'SL',
  desc: 'أفلام وحلقات مسلسلات بسيرفرات مضمّنة (ok.ru، vk، dailymotion…).',
  kinds: ['movie', 'series'],
  defaultCat: '',

  async categories(cache) {
    return cache.wrap('ar:shool:cats', 1000 * 60 * 60 * 6, async () => {
      const { data } = await getJSONPaged(`${API}/categories?per_page=100&orderby=count&order=desc`);
      return (Array.isArray(data) ? data : [])
        .filter(c => Number(c.count) > 0)
        .map(c => ({ slug: String(c.id), label: clean(c.name) }));
    });
  },

  async list(cache, { kind = 'movie', cat = '', page = 1, q = '' } = {}) {
    const type = postType(kind);
    const perPage = 24;
    const params = new URLSearchParams({ page: String(page), per_page: String(perPage), _embed: 'wp:featuredmedia' });
    if (q) params.set('search', q);
    if (cat) params.set('categories', cat);
    const key = `ar:shool:list:${type}:${cat}:${page}:${q}`;
    return cache.wrap(key, 1000 * 60 * 10, async () => {
      const { data, totalPages } = await getJSONPaged(`${API}/${type}?${params}`);
      const items = (Array.isArray(data) ? data : []).map(it => {
        const media = (it._embedded && it._embedded['wp:featuredmedia']) || [];
        const first = Array.isArray(media) ? media[0] : media;
        return {
          id: `${type}/${it.slug}`,
          title: clean(it.title && it.title.rendered),
          poster: (first && first.source_url) || '',
          kind: type === 'episodes' ? 'series' : 'movie',
          date: it.date || '',
        };
      });
      return { items, page, maxPage: Math.min(50, totalPages) };
    });
  },

  /** بحث WordPress داخل نوع واحد، ويمتد للنوع الآخر إن لم يجد. */
  async search(cache, { q, kind = 'movie' } = {}) {
    const first = await this.list(cache, { kind, q, page: 1 });
    if (first.items.length) return first;
    const other = await this.list(cache, { kind: kind === 'series' ? 'movie' : 'series', q, page: 1 }).catch(() => ({ items: [] }));
    return { items: other.items, page: 1, maxPage: 1 };
  },

  async resolve(cache, { id, kind = 'movie' } = {}) {
    let type = postType(kind);
    let slug = String(id || '').trim();
    const m = slug.match(/^(movies|episodes)\/(.+)$/);
    if (m) { type = m[1]; slug = m[2]; }
    if (!slug) return { ok: false, error: 'معرّف غير صالح', sources: [] };

    const pageUrl = `${BASE}/${type}/${encodeURIComponent(slug)}/`;
    const raw = await getText(pageUrl, { referer: BASE + '/' });
    const found = [
      ...[...raw.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)].map(x => x[1]),
      ...[...raw.matchAll(/data-(?:src|url|video|iframe)=["']([^"']+)["']/gi)].map(x => x[1]),
    ]
      .map(u => absUrl(pageUrl, clean(u)))
      .filter(u => isHttp(u) && !SKIP.some(s => u.includes(s)));

    const sources = [...new Set(found)].slice(0, 20).map(u => ({ url: u, label: labelFor(u), type: 'iframe', referer: pageUrl }));
    if (!sources.length) return { ok: false, error: 'لا توجد سيرفرات مضمّنة في الصفحة', sources: [] };
    return { ok: true, sources };
  },

  async health() {
    const t0 = Date.now();
    try {
      const raw = await getText(`${API}`, { timeout: 9000, retries: 0 });
      return { ok: raw.includes('wp/v2'), ms: Date.now() - t0 };
    } catch (e) {
      return { ok: false, ms: Date.now() - t0, error: e.message };
    }
  },
};
