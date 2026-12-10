'use strict';
/**
 * Shoffree — أفلام ومسلسلات.
 * القائمة من صفحات /movies و /series، والتشغيل عبر /streem/sources/<path> (POST بمفتاح عام).
 */
const { getText, postForm, clean, posterUrl, absUrl, matches } = require('./fetch');

const BASE = (process.env.AR_SHOF_BASE || 'https://shoffree.cc').replace(/\/+$/, '');
const KEY = process.env.AR_SHOF_KEY || 'b3ad5e429ee8fc4f4d0654dbd214e851';
const SERVERS = [1, 2, 3, 4];

const IMG = /data-src=["']([^"']+)["']/i;
const SRC = /src=["'](https?:\/\/[^"']+)["']/i;
const ALT = /alt=["']([^"']+)["']/i;

function anchorRx(section) {
  const seg = section === 'series' ? 'serie' : 'movie';
  return new RegExp(
    '<a[^>]+href=["\'](' + BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/' + seg + '/[^"\'#?]+)["\'][^>]*>([\\s\\S]*?)</a>',
    'gi'
  );
}

module.exports = {
  id: 'shoffree',
  name: 'Shoffree',
  short: 'SF',
  desc: 'مكتبة أفلام ومسلسلات مدبلجة/مترجمة بسيرفرات متعددة.',
  kinds: ['movie', 'series'],
  defaultCat: '',

  async categories(cache, kind = 'movie') {
    const section = kind === 'series' ? 'series' : 'movies';
    return cache.wrap(`ar:shof:cats:${section}`, 1000 * 60 * 60 * 6, async () => {
      const raw = await getText(`${BASE}/${section}`);
      const rx = new RegExp(
        '<a[^>]+href=["\']' + BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/' + section + '/([^"\'/]+)["\'][^>]*>([^<]+)</a>',
        'gi'
      );
      const out = [];
      const seen = new Set();
      let m;
      while ((m = rx.exec(raw))) {
        const slug = m[1].trim();
        const label = clean(m[2]);
        if (!slug || /^\d+$/.test(slug) || slug === 'page' || seen.has(slug)) continue;
        seen.add(slug);
        out.push({ slug, label: label || slug });
      }
      return out;
    });
  },

  async list(cache, { kind = 'movie', cat = '', page = 1 } = {}) {
    const section = kind === 'series' ? 'series' : 'movies';
    const base = cat ? `${BASE}/${section}/${cat}` : `${BASE}/${section}`;
    const url = page > 1 ? `${base}/page/${page}` : base;
    return cache.wrap(`ar:shof:list:${section}:${cat}:${page}`, 1000 * 60 * 10, async () => {
      const raw = await getText(url);
      const rx = anchorRx(section);
      const items = [];
      const seen = new Set();
      let m;
      while ((m = rx.exec(raw))) {
        const u = m[1].trim();
        if (seen.has(u)) continue;
        seen.add(u);
        const inner = m[2];
        const im = IMG.exec(inner) || SRC.exec(inner);
        const tm = ALT.exec(inner) || ALT.exec(m[0]);
        items.push({
          id: u,
          title: tm ? clean(tm[1]) : decodeURIComponent(u.split('/').pop() || ''),
          poster: im ? posterUrl(BASE, im[1]) : '',
          kind: section === 'series' ? 'series' : 'movie',
        });
      }
      const pages = [...raw.matchAll(/\/page\/(\d+)/g)].map(x => Number(x[1]));
      return { items, page, maxPage: pages.length ? Math.max(...pages) : 1 };
    });
  },

  /** بحث بالعنوان في القسمين (الموقع لا يوفّر بحثًا في الـAPI). */
  async search(cache, { q, kind = 'movie' } = {}) {
    const kinds = kind === 'movie' ? ['movie', 'series'] : ['series', 'movie'];
    const seen = new Set();
    const items = [];
    for (const k of kinds) {
      const r = await this.list(cache, { kind: k, cat: '', page: 1 }).catch(() => ({ items: [] }));
      for (const it of r.items) {
        if (seen.has(it.id) || !matches(it.title, q)) continue;
        seen.add(it.id);
        items.push(it);
      }
    }
    return { items, page: 1, maxPage: 1 };
  },

  /** يستخرج مسار streem من معرّف المستخدم: صفحة كاملة أو movie/123 أو serie/123/4 */
  async _streamPath(id) {
    const t = String(id || '').trim();
    if (/^(movie|serie)\//.test(t)) return t;
    if (!/^https?:/i.test(t)) return '';
    const page = await getText(t, { referer: BASE + '/' });
    const m = page.match(new RegExp(BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/streem/watch/(serie/\\d+/\\d+|movie/\\d+)'));
    return m ? m[1] : '';
  },

  async resolve(cache, { id } = {}) {
    const path = await this._streamPath(id);
    if (!path) return { ok: false, error: 'لم أجد مشغّل streem في الصفحة', sources: [] };
    const sourcesUrl = `${BASE}/streem/sources/${path}`;
    const referer = `${BASE}/streem/watch/${path}`;

    // كل السيرفرات بالتوازي — أول سيرفر يعيد مصادر يفوز (كانت متسلسلة وقد تستغرق 100 ثانية)
    const tries = await Promise.allSettled(SERVERS.map(n =>
      postForm(sourcesUrl, referer, { key: KEY, server: String(n) }, { timeout: 9000, retries: 0 })
    ));
    for (const t of tries) {
      if (t.status !== 'fulfilled') continue;
      const data = t.value || {};
      if (String(data.server_status || '').toLowerCase() !== 'online') continue;
      const parsed = (data.sources || [])
        .map(item => {
          const file = String(item.file || '').trim();
          if (!file) return null;
          const hls = /\.m3u8/i.test(file) || /mpegurl/i.test(String(item.type || ''));
          return {
            url: absUrl(sourcesUrl, file),
            label: String(item.label || '').trim() || (hls ? 'HLS' : 'MP4'),
            type: hls ? 'hls' : 'mp4',
            referer,
          };
        })
        .filter(Boolean);
      if (parsed.length) return { ok: true, sources: parsed };
    }
    return { ok: false, error: 'كل سيرفرات المصدر offline الآن', sources: [] };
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
