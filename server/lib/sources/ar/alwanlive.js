'use strict';
/**
 * AlwanLive — قنوات مباشرة (m3u8).
 * تُقرأ القنوات من app.js (قائمة id/name/url + خريطة سيرفرات لكل قناة).
 */
const { getText, clean, matches } = require('./fetch');

const BASE = (process.env.AR_ALWAN_BASE || 'https://alwanlive.stream').replace(/\/+$/, '');
const APP = `${BASE}/app.js?v=20261009-PREMIUM`;

module.exports = {
  id: 'alwanlive',
  name: 'AlwanLive',
  short: 'AL',
  desc: 'قنوات تلفزيونية مباشرة تعمل عبر HLS مع أكثر من سيرفر لكل قناة.',
  kinds: ['live'],
  defaultCat: '',

  categories: async () => [],

  async channels(cache) {
    return cache.wrap('ar:alwan:channels', 1000 * 60 * 30, async () => {
      const raw = await getText(APP, { referer: BASE + '/', timeout: 15000 });
      const servers = new Map();
      for (const m of raw.matchAll(/^\s*(\d+)\s*:\s*\[([\s\S]*?)\]/gm)) {
        servers.set(Number(m[1]), [...m[2].matchAll(/["'](https?:\/\/[^"']+)["']/g)].map(x => x[1]));
      }
      const items = [];
      const seen = new Set();
      for (const m of raw.matchAll(/id\s*:\s*(\d+)\s*,\s*name\s*:\s*["']([^"']+)["']\s*,\s*url\s*:\s*["']([^"']+)["']/g)) {
        const id = Number(m[1]);
        if (seen.has(id)) continue;
        seen.add(id);
        const urls = [...new Set([...(servers.get(id) || []), m[3]])].filter(Boolean);
        items.push({ id: String(id), title: clean(m[2]), poster: '', kind: 'live', urls });
      }
      return items;
    });
  },

  async list(cache, { page = 1, q = '', perPage = 48 } = {}) {
    const all = await this.channels(cache);
    const filtered = q ? all.filter(c => c.title.toLowerCase().includes(String(q).toLowerCase())) : all;
    const start = (page - 1) * perPage;
    return {
      items: filtered.slice(start, start + perPage).map(({ urls, ...rest }) => rest),
      page,
      maxPage: Math.max(1, Math.ceil(filtered.length / perPage)),
      total: filtered.length,
    };
  },

  /** بحث بأسماء القنوات. */
  async search(cache, { q } = {}) {
    const all = await this.channels(cache);
    const items = all.filter(c => matches(c.title, q)).slice(0, 60).map(({ urls, ...rest }) => rest);
    return { items, page: 1, maxPage: 1 };
  },

  async resolve(cache, { id } = {}) {
    const all = await this.channels(cache);
    const ch = all.find(c => String(c.id) === String(id));
    if (!ch) return { ok: false, error: 'قناة غير موجودة', sources: [] };
    if (!ch.urls.length) return { ok: false, error: 'لا يوجد رابط بث لهذه القناة', sources: [] };
    return {
      ok: true,
      sources: ch.urls.map((u, i) => ({
        url: u,
        label: 'سيرفر ' + (i + 1),
        type: /\.m3u8/i.test(u) ? 'hls' : 'mp4',
        referer: BASE + '/',
      })),
    };
  },

  async health() {
    const t0 = Date.now();
    try {
      const raw = await getText(APP, { timeout: 9000, retries: 0 });
      const n = [...raw.matchAll(/name\s*:\s*["'][^"']+["']/g)].length;
      return { ok: raw.length > 1000, ms: Date.now() - t0, channels: n };
    } catch (e) {
      return { ok: false, ms: Date.now() - t0, error: e.message };
    }
  },
};
