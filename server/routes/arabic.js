'use strict';
/**
 * واجهة المصادر العربية: تصنيفات، قوائم، استخراج روابط التشغيل، بروكسي للفيديو والصور.
 * كل عنصر يُعرَّف بـ ar:<source>:<rawId>
 */
const dns = require('dns').promises;
const net = require('net');
const { sendJSON, fail } = require('../lib/http');
const log = require('../lib/logger');
const ar = require('../lib/sources/ar');
const { request, isHttp } = require('../lib/sources/ar/fetch');

const ID_PREFIX = 'ar:';
const TTL = { cats: 1000 * 60 * 60 * 6, list: 1000 * 60 * 10, resolve: 1000 * 60 * 15, health: 1000 * 20 };
const ALLOW_LOCAL = process.env.AR_ALLOW_LOCAL === '1';

/**
 * قاطع دائرة لكل مصدر: إذا فشل اتصاله نُعيد الخطأ فورًا لمدة دقيقة
 * بدل أن ينتظر كل زائر 10 ثوانٍ ثم يفشل.
 */
const DOWN_MS = 60_000;
const DOWN = new Map();
const downFor = id => {
  const d = DOWN.get(id);
  if (!d) return null;
  if (Date.now() < d.until) return d;
  DOWN.delete(id);
  return null;
};
const markDown = (id, error) => DOWN.set(id, { until: Date.now() + DOWN_MS, error: error || '' });
const markUp = id => DOWN.delete(id);
const downBody = (src, kind, d) => ({
  ok: false, source: src.id, kind,
  error: `المصدر لا يستجيب الآن${d.error ? ' (' + d.error + ')' : ''} — نعيد المحاولة تلقائيًا بعد دقيقة`,
  items: [], maxPage: 1, page: 1, down: true,
});

const encodeId = (src, raw) => ID_PREFIX + src + ':' + raw;
const decodeId = id => {
  const s = String(id || '');
  if (!s.startsWith(ID_PREFIX)) return null;
  const rest = s.slice(ID_PREFIX.length);
  const i = rest.indexOf(':');
  if (i < 0) return null;
  return { src: rest.slice(0, i), raw: rest.slice(i + 1) };
};

const proxyUrl = (u, ref) =>
  '/api/ar/proxy?url=' + encodeURIComponent(u) + (ref ? '&ref=' + encodeURIComponent(ref) : '');

const shapeItem = (src, it, opts = {}) => ({
  id: encodeId(src, it.id),
  source: src,
  sourceName: it.sourceName || opts.name || src,
  title: it.title,
  poster: it.poster ? '/api/ar/img?u=' + encodeURIComponent(it.poster) : '',
  type: ar.KIND_LABEL[it.kind] || 'فيلم',
  kind: it.kind,
  year: it.year || '',
  date: it.date || '',
  rating: it.rating || null,
  desc: it.desc || '',
  link: it.link || '',
  playable: it.playable !== false && opts.playable !== false,
  live: it.kind === 'live',
});

/* ---------------- حماية من SSRF ---------------- */
const PRIVATE = [
  /^10\./, /^127\./, /^169\.254\./, /^0\./, /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^::1$/, /^f[cd][0-9a-f]{2}:/i, /^fe80:/i, /^::ffff:127\./i,
];

async function assertPublicHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (!host) throw new Error('مضيف فارغ');
  if (ALLOW_LOCAL && (host === 'localhost' || host === '127.0.0.1')) return;
  if (net.isIP(host)) {
    if (PRIVATE.some(rx => rx.test(host))) throw new Error('عنوان داخلي غير مسموح');
    return;
  }
  const addrs = await dns.lookup(host, { all: true });
  if (!addrs.length) throw new Error('تعذّر تحليل اسم النطاق');
  for (const a of addrs) if (PRIVATE.some(rx => rx.test(a.address))) throw new Error('النطاق يشير إلى عنوان داخلي');
}

module.exports = (ctx) => {
  const { router, cache } = ctx;

  /** قائمة المصادر وحالة دعمها. */
  router.get('/api/ar/sources', (req, res) => {
    sendJSON(res, 200, {
      ok: true,
      kinds: [
        { id: 'movie', label: 'أفلام' },
        { id: 'series', label: 'مسلسلات' },
        { id: 'live', label: 'قنوات مباشرة' },
      ],
      sources: ar.publicList(),
    });
  });

  /** تصنيفات مصدر معيّن. */
  router.get('/api/ar/cats', async (req, res) => {
    const src = ar.get(req.query.src);
    if (!src) return fail(res, 404, 'مصدر غير معروف');
    const kind = req.query.kind || (src.kinds[0] || 'movie');
    const down = downFor(src.id);
    if (down) return sendJSON(res, 200, { ok: false, source: src.id, kind, cats: [], error: 'المصدر لا يستجيب الآن', down: true });
    try {
      const cats = await cache.wrap(`ar:cats:${src.id}:${kind}`, TTL.cats, () => src.categories(cache, kind));
      markUp(src.id);
      sendJSON(res, 200, { ok: true, source: src.id, kind, cats: cats || [] });
    } catch (e) {
      markDown(src.id, e.message);
      sendJSON(res, 200, { ok: false, source: src.id, kind, cats: [], error: e.message });
    }
  });

  /** قائمة أعمال مصدر معيّن (بصفحات وبحث). */
  router.get('/api/ar/list', async (req, res) => {
    const src = ar.get(req.query.src);
    if (!src) return fail(res, 404, 'مصدر غير معروف');
    const kind = req.query.kind || (src.kinds[0] || 'movie');
    if (!src.kinds.includes(kind)) return fail(res, 400, 'هذا المصدر لا يدعم هذا النوع');
    const page = Math.max(1, Math.min(50, Number(req.query.page) || 1));
    const cat = String(req.query.cat || '').slice(0, 400);
    const q = String(req.query.q || '').slice(0, 80);
    const down = downFor(src.id);
    if (down) return sendJSON(res, 200, downBody(src, kind, down));
    try {
      const out = await src.list(cache, { kind, cat, page, q });
      markUp(src.id);
      sendJSON(res, 200, {
        ok: true, source: src.id, name: src.name, kind, page,
        maxPage: out.maxPage || 1, total: out.total || null,
        items: (out.items || []).map(it => shapeItem(src.id, it, { name: src.name, playable: src.playable !== false })),
      });
    } catch (e) {
      log.warn('ar list failed', src.id, e.message);
      markDown(src.id, e.message);
      sendJSON(res, 200, { ok: false, source: src.id, kind, page, maxPage: 1, items: [], error: 'تعذّر جلب القائمة: ' + e.message });
    }
  });

  /** بحث موحّد في كل المصادر العربية بالتوازي. */
  router.get('/api/ar/search', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 80);
    if (q.length < 2) return fail(res, 400, 'أدخل حرفين على الأقل');
    const kinds = String(req.query.kinds || '').split(',').map(x => x.trim()).filter(Boolean);
    const key = `ar:search:${q}:${kinds.join('|')}`;
    let out = cache.get(key, 1000 * 60 * 5);
    if (!out) {
      out = await ar.searchAll(cache, { q, kinds });
      if (out.items.length) cache.set(key, out);
    }
    const names = Object.fromEntries(ar.list.map(s => [s.id, s.name]));
    const playable = Object.fromEntries(ar.list.map(s => [s.id, s.playable !== false]));
    sendJSON(res, 200, {
      ok: true, q,
      groups: out.groups,
      items: out.items.map(it => shapeItem(it.source, it, { name: names[it.source], playable: playable[it.source] })),
    });
  });

  /** روابط التشغيل لعنصر. */
  router.get('/api/ar/resolve', async (req, res) => {
    const parsed = decodeId(req.query.id);
    const src = parsed && ar.get(parsed.src);
    if (!src) return fail(res, 400, 'معرّف غير صالح');
    const kind = req.query.kind || (src.kinds[0] || 'movie');
    try {
      // لا نُخزّن الفشل: انقطاع مؤقت في المصدر كان يبقى 15 دقيقة
      const ck = `ar:res:${src.id}:${kind}:${parsed.raw}`;
      let out = cache.get(ck, TTL.resolve);
      if (!out) {
        out = await src.resolve(cache, { id: parsed.raw, kind });
        if (out && out.ok && (out.sources || []).length) cache.set(ck, out);
      }
      if (!out || !out.ok) {
        return sendJSON(res, 200, { ok: false, source: src.id, error: (out && out.error) || 'لا يوجد رابط', sources: [] });
      }
      const sources = (out.sources || []).map(s => ({
        url: s.url,
        label: s.label || s.type || 'سيرفر',
        type: s.type || 'mp4',
        referer: s.referer || '',
        // iframe يُحمَّل كما هو، والباقي يمرّ عبر بروكسي السيرفر (Referer + CORS + تجاوز الحجب)
        playUrl: s.type === 'iframe' ? s.url : proxyUrl(s.url, s.referer || ''),
      }));
      sendJSON(res, 200, { ok: true, source: src.id, sources });
    } catch (e) {
      log.warn('ar resolve failed', src.id, e.message);
      sendJSON(res, 200, { ok: false, source: src.id, error: 'تعذّر استخراج الرابط: ' + e.message, sources: [] });
    }
  });

  /** فحص اتصال كل المصادر. */
  router.get('/api/ar/health', async (req, res) => {
    const cached = cache.get('ar:health', TTL.health);
    if (cached) return sendJSON(res, 200, { ok: true, cached: true, sources: cached });
    const results = await Promise.all(ar.list.map(async s => {
      const t0 = Date.now();
      try {
        const h = await s.health();
        return [s.id, { name: s.name, ok: !!h.ok, ms: h.ms || (Date.now() - t0), ...(h.error ? { error: h.error } : {}) }];
      } catch (e) {
        return [s.id, { name: s.name, ok: false, ms: Date.now() - t0, error: e.message }];
      }
    }));
    const sources = Object.fromEntries(results);
    cache.set('ar:health', sources);
    sendJSON(res, 200, { ok: true, sources });
  });

  /** بروكسي الصور (بوسترات المصادر). */
  router.get('/api/ar/img', async (req, res) => {
    const target = String(req.query.u || '');
    if (!isHttp(target)) return fail(res, 400, 'رابط غير صالح');
    let url;
    try { url = new URL(target); } catch { return fail(res, 400, 'رابط غير صالح'); }
    try { await assertPublicHost(url.hostname); } catch (e) { return fail(res, 403, e.message); }
    try {
      const up = await request(url.toString(), { headers: { Accept: 'image/*' }, timeout: 12000, retries: 0 });
      if (!up.ok || !up.body) return fail(res, 502, 'تعذّر جلب الصورة');
      const type = up.headers.get('content-type') || 'image/jpeg';
      if (!/^image\//i.test(type)) return fail(res, 415, 'ليس صورة');
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' });
      res.end(Buffer.from(await up.arrayBuffer()));
    } catch (e) { fail(res, 502, e.message); }
  });

  /**
   * بروكسي الفيديو: يمرّر Range كما هو، ويعيد كتابة m3u8 لتوجيه كل المقاطع عبر نفس المسار.
   */
  router.get('/api/ar/proxy', async (req, res) => {
    const target = String(req.query.url || '');
    const ref = String(req.query.ref || '');
    if (!isHttp(target)) return fail(res, 400, 'رابط غير صالح');
    let url;
    try { url = new URL(target); } catch { return fail(res, 400, 'رابط غير صالح'); }
    try { await assertPublicHost(url.hostname); } catch (e) { return fail(res, 403, e.message); }

    const headers = { Accept: '*/*' };
    if (ref && isHttp(ref)) headers.Referer = ref;
    if (req.headers.range) headers.Range = req.headers.range;

    const ctl = new AbortController();
    req.on('close', () => ctl.abort());

    try {
      const up = await request(url.toString(), { headers, timeout: 20000, retries: 0, signal: ctl.signal });
      const ctype = (up.headers.get('content-type') || '').toLowerCase();
      const isPlaylist = /mpegurl/.test(ctype) || /\.m3u8(\?|$)/i.test(url.pathname + url.search);

      if (isPlaylist) {
        const text = await up.text();
        const baseRef = ref || url.toString();
        const out = text.split('\n').map(line => {
          const s = line.trim();
          if (!s) return line;
          if (s.startsWith('#')) {
            return s.replace(/URI="([^"]+)"/g, (_, u) => 'URI="' + proxyUrl(new URL(u, url).toString(), baseRef) + '"');
          }
          return proxyUrl(new URL(s, url).toString(), baseRef);
        }).join('\n');
        res.writeHead(200, {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': 'no-cache',
        });
        return res.end(out);
      }

      const pass = {};
      ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']
        .forEach(h => { const v = up.headers.get(h); if (v) pass[h] = v; });
      res.writeHead(up.status, {
        ...pass,
        'Content-Type': pass['content-type'] || 'video/mp4',
        'Cache-Control': 'public, max-age=3600',
      });
      if (!up.body) return res.end();
      const reader = up.body.getReader();
      const pump = () => reader.read().then(({ done, value }) => {
        if (done) return res.end();
        if (!res.write(Buffer.from(value))) return res.once('drain', pump);
        pump();
      }).catch(err => { log.warn('ar proxy aborted', err.message); res.end(); });
      pump();
    } catch (e) {
      if (e.name === 'AbortError') return;
      log.warn('ar proxy failed', e.message);
      if (!res.headersSent) fail(res, 502, 'تعذّر جلب الملف: ' + e.message);
      else res.end();
    }
  });
};
