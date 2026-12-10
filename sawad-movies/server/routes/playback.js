'use strict';
const { fail } = require('../lib/http');
const log = require('../lib/logger');
const { proxyFetch } = require('../lib/fetchjson');

/**
 * بروكسي بث: يمرّر Range إلى الأرشيف ويعيد البايتات كما هي.
 * الفائدة: لا مشاكل CORS في المتصفح، وإمكانية إضافة تسجيل أو حدّ مشاهدة لاحقًا.
 */
function streamHandler(req, res) {
  const m = req.url.match(/^\/api\/stream\/([^/]+)\/(.+)$/);
  if (!m) return fail(res, 400, 'مسار غير صالح');
  const ident = decodeURIComponent(m[1]);
  const file = decodeURIComponent(m[2].split('?')[0]);
  if (!/^[\w.\-/ ()]+$/.test(file) || file.includes('..')) return fail(res, 400, 'اسم ملف غير صالح');

  const target = `https://archive.org/download/${encodeURIComponent(ident)}/${file.split('/').map(encodeURIComponent).join('/')}`;
  const headers = { 'User-Agent': 'SawadMovies/5.1' };
  if (req.headers.range) headers.Range = req.headers.range;

  const ctl = new AbortController();
  req.on('close', () => ctl.abort());

  proxyFetch(target, { headers, redirect: 'follow', signal: ctl.signal })
    .then(up => {
      const pass = {};
      ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']
        .forEach(h => { const v = up.headers.get(h); if (v) pass[h] = v; });
      res.writeHead(up.status, {
        ...pass,
        'Content-Type': pass['content-type'] || 'video/mp4',
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*',
      });
      if (!up.body) return res.end();
      const reader = up.body.getReader();
      const pump = () => reader.read().then(({ done, value }) => {
        if (done) return res.end();
        if (!res.write(Buffer.from(value))) return res.once('drain', pump);
        pump();
      }).catch(err => { log.warn('stream aborted', err.message); res.end(); });
      pump();
    })
    .catch(e => {
      if (e.name === 'AbortError') return;
      log.warn('stream failed', e.message);
      if (!res.headersSent) fail(res, 502, 'تعذّر جلب الملف');
      else res.end();
    });
}

module.exports = { streamHandler };
