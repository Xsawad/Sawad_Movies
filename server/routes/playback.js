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

/** تحويل SRT إلى WebVTT (بدون مكتبات). */
function srtToVtt(txt) {
  const body = String(txt).replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '')
    .split('\n')
    .filter(l => !/^\d+\s*$/.test(l))
    .map(l => l.replace(/(\d{2}:\d{2}:\d{2})[,.](\d{1,3})/g, (m, a, b) => a + '.' + (b + '00').slice(0, 3)))
    .join('\n');
  return 'WEBVTT\n\n' + body;
}

const _subCache = new Map();   // url → { vtt, ts }

/** /api/subs?u=<archive srt/vtt url> — ترجمة جاهزة للمشغّل (VTT) مع كاش ساعة. */
async function subsHandler(req, res) {
  const url = new URL(req.url, 'http://x').searchParams.get('u') || '';
  if (!/^https:\/\/archive\.org\/download\//.test(url)) return fail(res, 400, 'رابط ترجمة غير صالح');
  const hit = _subCache.get(url);
  if (hit && Date.now() - hit.ts < 3600_000) {
    res.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=3600' });
    return res.end(hit.vtt);
  }
  try {
    const up = await proxyFetch(url, { headers: { 'User-Agent': 'SawadMovies/12' }, signal: AbortSignal.timeout(20000) });
    if (!up.ok) return fail(res, 502, 'تعذّر جلب الترجمة');
    const raw = await up.text();
    const vtt = /\.vtt$/i.test(url) ? (raw.startsWith('WEBVTT') ? raw : 'WEBVTT\n\n' + raw) : srtToVtt(raw);
    if (_subCache.size > 300) _subCache.clear();
    _subCache.set(url, { vtt, ts: Date.now() });
    res.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=3600' });
    res.end(vtt);
  } catch (e) {
    log.warn('subs failed', e.message);
    fail(res, 502, 'تعذّر جلب الترجمة');
  }
}

module.exports = { streamHandler, subsHandler };
