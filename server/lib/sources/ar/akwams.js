'use strict';
/**
 * Akwams — أفلام ومسلسلات (تصنيفات عربية).
 * السيرفرات عبر Mixdrop، ويُفكّ التشفير بـ Packer (eval(function(p,a,c,k,e,d))).
 */
const { getText, clean, posterUrl, absUrl, isHttp, matches } = require('./fetch');

const BASE = (process.env.AR_AKW_BASE || 'https://akwams.org').replace(/\/+$/, '');
const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

const enc = (n, b) => {
  if (n === 0) return '0';
  let out = '';
  while (n) { out = ABC[n % b] + out; n = Math.floor(n / b); }
  return out;
};

/** فكّ Packer — نفس خوارزمية النسخة القديمة لكن بمطابقة كلمات JS بدقة. */
function unpack(p, a, c, k) {
  const map = new Map();
  for (let i = c - 1; i >= 0; i--) {
    const key = a <= 36 ? enc(i, a) : String(i);
    map.set(key, k[i] ? k[i] : key);
  }
  return String(p).replace(/\b\w+\b/g, w => (map.has(w) ? map.get(w) : w));
}

module.exports = {
  id: 'akwams',
  name: 'Akwams',
  short: 'AK',
  desc: 'أفلام ومسلسلات بتصنيفات عربية وسيرفرات Mixdrop مفكوكة إلى MP4.',
  kinds: ['movie', 'series'],
  defaultCat: '',

  async categories(cache, kind = 'movie') {
    const section = kind === 'series' ? 'series' : 'movies';
    return cache.wrap(`ar:akw:cats:${section}`, 1000 * 60 * 60 * 6, async () => {
      const raw = await getText(`${BASE}/${section}`);
      const rx = new RegExp('<a[^>]+href=["\'](' + BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/category/[^"\']+)["\'][^>]*>([^<]+)<', 'gi');
      const out = [];
      const seen = new Set();
      let m;
      while ((m = rx.exec(raw))) {
        const url = m[1].trim();
        const label = clean(m[2]);
        if (!label || seen.has(url)) continue;
        const isSeries = /مسلسلات|انمي|رمضان/.test(label);
        if (kind === 'series' && !isSeries) continue;
        if (kind !== 'series' && isSeries && !/افلام/.test(label)) continue;
        seen.add(url);
        out.push({ slug: url, label });
      }
      return out;
    });
  },

  async list(cache, { kind = 'movie', cat = '', page = 1 } = {}) {
    let url;
    if (cat) url = page > 1 ? `${cat.replace(/\/+$/, '')}/page/${page}/` : cat;
    else {
      url = kind === 'series' ? `${BASE}/category/مسلسلات/` : `${BASE}/category/أفلام-اجنبية/`;
      if (page > 1) url = `${url.replace(/\/+$/, '')}/page/${page}/`;
    }
    return cache.wrap(`ar:akw:list:${kind}:${cat}:${page}`, 1000 * 60 * 10, async () => {
      const raw = await getText(url);
      const blocks = raw.split(/<div[^>]*class=["'][^"']*entry-box[^"']*["'][^>]*>/i).slice(1);
      const items = [];
      const seen = new Set();
      for (const blk of blocks) {
        const chunk = blk.slice(0, 2500);
        const am = chunk.match(new RegExp('href=["\'](' + BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/[^"\'#?]+)["\']', 'i'));
        if (!am) continue;
        const u = am[1].trim();
        if (/\/category\/|\/actor\//.test(u) || seen.has(u)) continue;
        seen.add(u);
        const im = chunk.match(/data-src=["']([^"']+)["']/i) || chunk.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
        const tm = chunk.match(/class=["'][^"']*entry-title[^"']*["'][^>]*>[\s\S]*?<a[^>]*>([^<]+)/i);
        items.push({
          id: u,
          title: tm ? clean(tm[1]) : decodeURIComponent(u.split('/').filter(Boolean).pop() || ''),
          poster: im ? posterUrl(BASE, im[1]) : '',
          kind: /\/series\//.test(u) ? 'series' : 'movie',
        });
      }
      const pages = [...raw.matchAll(/\/page\/(\d+)/g)].map(x => Number(x[1]));
      return { items, page, maxPage: pages.length ? Math.max(...pages) : 1 };
    });
  },

  /** بحث بالعنوان داخل قسم الأفلام والمسلسلات. */
  async search(cache, { q, kind = 'movie' } = {}) {
    const seen = new Set();
    const items = [];
    for (const k of kind === 'series' ? ['series'] : ['movie', 'series']) {
      const r = await this.list(cache, { kind: k, cat: '', page: 1 }).catch(() => ({ items: [] }));
      for (const it of r.items) {
        if (seen.has(it.id) || !matches(it.title, q)) continue;
        seen.add(it.id);
        items.push(it);
      }
    }
    return { items, page: 1, maxPage: 1 };
  },

  async resolve(cache, { id } = {}) {
    const page = String(id || '').trim().replace(/\/+$/, '');
    if (!isHttp(page)) return { ok: false, error: 'معرّف غير صالح', sources: [] };
    const raw = await getText(`${page}/watch`, { referer: page + '/' });

    // 1) روابط Mixdrop المباشرة إن وُجدت
    const embeds = [...new Set([...raw.matchAll(/["'](https?:\/\/(?:mixdrop|mxdrop)\.[^"']+\/e\/[^"']+)["']/gi)].map(x => x[1]))].slice(0, 3);
    const sources = [];
    for (let i = 0; i < embeds.length; i++) {
      try {
        const em = await getText(embeds[i], { referer: BASE, timeout: 10000, retries: 0 });
        for (const sm of em.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)) {
          const sc = sm[1];
          if (!sc.includes('eval(function(p,a,c,k,e,d)')) continue;
          const pm = sc.match(/return p\}\('((?:\\.|[^'\\])*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:\\.|[^'\\])*)'\.split\('\|'\)/);
          if (!pm) continue;
          const pStr = pm[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
          const decoded = unpack(pStr, Number(pm[2]), Number(pm[3]), pm[4].split('|'));
          const wm = decoded.match(/wurl\s*=\s*["']([^"']+)["']/);
          if (wm) {
            let u = wm[1].trim();
            if (u.startsWith('//')) u = 'https:' + u;
            sources.push({ url: u, label: `Mixdrop ${i + 1}`, type: /\.m3u8/i.test(u) ? 'hls' : 'mp4', referer: 'https://mxdrop.click/' });
            break;
          }
        }
      } catch { /* سيرفر تالف — نكمل */ }
    }
    if (sources.length) return { ok: true, sources };

    // 2) احتياطي: ملف مباشر أو إطار مضمّن في الصفحة
    const direct = [...new Set([...raw.matchAll(/https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)[^\s"'<>]*/gi)].map(x => x[0]))];
    if (direct.length) {
      return {
        ok: true,
        sources: direct.slice(0, 5).map(u => ({ url: absUrl(page, u), label: /\.m3u8/i.test(u) ? 'HLS' : 'MP4', type: /\.m3u8/i.test(u) ? 'hls' : 'mp4', referer: page + '/' })),
      };
    }
    const iframes = [...new Set([...raw.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)].map(x => absUrl(page, x[1])))]
      .filter(u => isHttp(u));
    if (iframes.length) return { ok: true, sources: iframes.slice(0, 10).map(u => ({ url: u, label: 'iframe', type: 'iframe', referer: page + '/' })) };
    return { ok: false, error: 'تعذّر استخراج MP4 من هذا العمل', sources: [] };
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
