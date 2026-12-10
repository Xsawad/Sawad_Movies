'use strict';
const { sendJSON } = require('../lib/http');
const archive = require('../lib/sources/archive');
const tmdb = require('../lib/sources/tmdb');
const { proxyFetch } = require('../lib/fetchjson');

/**
 * تشخيص البث — يفيد عند النشر (Railway/Render/VPS):
 * هل السيرفر يصل إلى الأرشيف؟ هل البث يعمل؟ كم الزمن؟
 */
module.exports = (ctx) => {
  ctx.router.get('/api/diagnose', async (req, res) => {
    const out = { ok: true, env: {
      node: process.version, uptime: Math.round(process.uptime()),
      proxy: !!(process.env.HTTPS_PROXY || process.env.https_proxy),
      host: req.headers.host || '',
    }, steps: [] };
    const step = async (name, fn) => {
      const t = Date.now();
      try { const v = await fn(); out.steps.push({ name, ok: true, ms: Date.now() - t, ...(v || {}) }); }
      catch (e) { out.steps.push({ name, ok: false, ms: Date.now() - t, error: e.message }); }
    };

    await step('search', async () => {
      const r = await archive.search(archive.COLLECTIONS.features.q, { rows: 2 });
      return { total: r.total, sample: r.items[0] && r.items[0].ident };
    });
    await step('metadata', async () => {
      const m = await archive.meta('house_on_haunted_hill_ipod');
      return { title: m.title, videoUrl: !!m.videoUrl };
    });
    await step('tmdb-key', async () => {
      if (!tmdb.configured()) {
        throw new Error(tmdb.hasPlaceholder()
          ? 'المفتاح في .env نص مؤقت — استبدله بمفتاحك الحقيقي'
          : 'لا يوجد مفتاح TMDB — أضف TMDB_API_KEY أو TMDB_TOKEN في .env');
      }
      const h = await tmdb.health();
      if (!h.ok) throw new Error(h.error || 'المفتاح موجود لكن الطلب فشل');
      return { items: h.count, lang: process.env.TMDB_LANG || 'ar', regions: tmdb.REGIONS.join('→') };
    });
    await step('range-fetch', async () => {
      const url = 'https://archive.org/download/house_on_haunted_hill_ipod/house_on_haunted_hill_512kb.mp4';
      const r = await proxyFetch(url, { headers: { Range: 'bytes=0-2047', 'User-Agent': 'SawadMovies/5.1' } });
      const buf = Buffer.from(await r.arrayBuffer());
      return { status: r.status, bytes: buf.length, type: r.headers.get('content-type') };
    });

    const core = out.steps.filter(s => s.name !== 'tmdb-key');
    out.verdict = core.every(s => s.ok) ? 'البث يعمل من هذا السيرفر' : 'هناك خطوة فاشلة — راجع التفاصيل';
    const tm = out.steps.find(s => s.name === 'tmdb-key');
    out.modern = tm && tm.ok ? 'كتالوج TMDB الحديث يعمل' : 'TMDB غير مفعّل — المكتبة ستكون أرشيفًا كلاسيكيًا فقط';
    sendJSON(res, 200, out);
  });
};
