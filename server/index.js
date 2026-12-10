'use strict';
/**
 * Sawad Movies — سيرفر بلا اعتماديات خارجية.
 * يعمل بـ: node server/index.js
 */
const http = require('http');
const path = require('path');
const fs = require('fs');

/* ---------- تحميل .env بسيط ---------- */
(function loadEnv() {
  const file = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
})();

const { Router } = require('./lib/router');
const { Store } = require('./lib/store');
const { Cache } = require('./lib/cache');
const httpLib = require('./lib/http');
const log = require('./lib/logger');
const { streamHandler, subsHandler } = require('./routes/playback');

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const VERSION = require('../package.json').version;

const store = new Store(path.join(ROOT, 'data', 'db.json'));
const cache = new Cache({ dir: path.join(ROOT, 'data', 'cache'), maxEntries: 600 });
const router = new Router();
const ctx = { router, store, cache, version: VERSION, root: ROOT, web: WEB };

['health', 'catalog', 'browse', 'featured', 'anime', 'sections', 'docs', 'diagnose', 'user', 'social', 'party', 'admin', 'arabic'].forEach(m => require('./routes/' + m)(ctx));

const limit = httpLib.rateLimit({ windowMs: 60_000, max: Number(process.env.RATE_MAX || 240) });

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const pathname = req.url.split('?')[0];
  httpLib.securityHeaders(req, res);

  res.on('finish', () => log.debug(req.method, pathname, res.statusCode, (Date.now() - started) + 'ms'));

  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Allow': 'GET,POST,OPTIONS' }); return res.end(); }

    // بث الفيديو قبل حدود المعدل (مشاهدة مستمرة)
    if (pathname.startsWith('/api/stream/')) return streamHandler(req, res);
    if (pathname === '/api/subs') return subsHandler(req, res);

    if (pathname.startsWith('/api/')) {
      // بروكسي الفيديو مثل البث: مقاطع HLS كثيرة ولا يصح حدّها مثل الـAPI
      const videoPath = pathname.startsWith('/api/ar/proxy');
      if (!videoPath && !limit(req, res)) return;
      const hit = router.match(req.method, pathname);
      if (!hit) return httpLib.fail(res, 404, 'مسار غير موجود');
      req.params = hit.params;
      req.query = Object.fromEntries(new URL(req.url, 'http://x').searchParams);
      return await hit.handler(req, res, hit.params);
    }

    // حجب أي محاولة للوصول إلى كود أو بيانات أو إعدادات
    if (httpLib.isBlockedPath(pathname)) return httpLib.fail(res, 404, 'غير موجود');

    // الملفات الثابتة + SPA
    return httpLib.serveStatic(req, res, WEB, pathname, { spa: true });
  } catch (err) {
    log.error('request failed', err.stack || err.message);
    if (!res.headersSent) httpLib.fail(res, 500, 'خطأ داخلي');
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  log.info(`Sawad Movies v${VERSION} يعمل على http://localhost:${PORT}`);
  log.info(`الواجهة: ${WEB} | البيانات: ${path.join(ROOT, 'data')}`);
  const tm = require('./lib/sources/tmdb');
  if (tm.configured()) {
    log.info(`TMDB: مفعّل${tm.isMock() ? ' (بيانات تجريبية)' : ''} — كتالوج حديث، لغة ${process.env.TMDB_LANG || 'ar'}، منطقة ${tm.REGIONS.join('→')}`);
  } else if (tm.hasPlaceholder()) {
    log.warn('TMDB: المفتاح في .env ما زال نصًا مؤقتًا — استبدله بمفتاحك الحقيقي ثم أعد التشغيل');
  } else {
    log.warn('TMDB غير مفعّل: أضف TMDB_API_KEY أو TMDB_TOKEN في .env لعرض أفلام ومسلسلات حديثة (بدونه تظهر أفلام الأرشيف الكلاسيكية فقط)');
  }
});

function shutdown(sig) {
  log.info('إيقاف…', sig);
  store.flush();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
module.exports = server;
