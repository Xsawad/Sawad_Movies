'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.vtt': 'text/vtt; charset=utf-8',
};
const COMPRESSIBLE = /^(text\/|application\/(json|manifest\+json|javascript)|image\/svg)/;

function securityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=(), payment=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  // CSP: لا سكربتات خارجية، لا eval، صور من مصادرنا فقط
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob: data:",
    // مشغّلات المصادر العربية مضمّنة من نطاقاتها — الإطارات فقط، بلا سكربتات خارجية
    "frame-src 'self' https:",
    "connect-src 'self'",
    "font-src 'self' data:",
    "frame-ancestors 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; '));
  if (req && (req.headers['x-forwarded-proto'] === 'https' || (req.socket && req.socket.encrypted))) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

/** مسارات لا يجوز أن تُخدم أبدًا (كود، بيانات، إعدادات). */
const BLOCKED = /(^|\/)(\.env|server|data|\.git|node_modules|package(-lock)?\.json|Dockerfile|docker-compose\.yml|test|docs)(\/|$)/i;
function isBlockedPath(pathname) {
  const p = decodeURIComponent(pathname).replace(/\\/g, '/');
  if (p.includes('..')) return true;
  return BLOCKED.test(p);
}

function sendJSON(res, code, obj) {
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}
const fail = (res, code, message, extra) => sendJSON(res, code, { ok: false, error: message, ...extra });

function readBody(req, limit = 1024 * 256) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('invalid json')); }
    });
    req.on('error', reject);
  });
}

function etagFor(stat) {
  return '"' + crypto.createHash('sha1')
    .update(stat.size + ':' + stat.mtimeMs).digest('hex').slice(0, 20) + '"';
}

/** يخدم ملفات ثابتة مع ETag وgzip وRange (ضروري للفيديو). */
function serveStatic(req, res, rootDir, urlPath, { spa = false } = {}) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.join(rootDir, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(path.resolve(rootDir))) return fail(res, 403, 'forbidden');

  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      if (spa) return serveStatic(req, res, rootDir, '/index.html', { spa: false });
      return fail(res, 404, 'not found');
    }
    const ext = path.extname(file).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const etag = etagFor(st);
    const headers = {
      'Content-Type': type,
      'ETag': etag,
      'Last-Modified': new Date(st.mtimeMs).toUTCString(),
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      'Accept-Ranges': 'bytes',
    };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }

    const range = req.headers.range;
    if (range && /^bytes=/.test(range)) {
      const [s, e] = range.replace('bytes=', '').split('-');
      const start = s ? parseInt(s, 10) : 0;
      const end = e ? parseInt(e, 10) : st.size - 1;
      if (start >= st.size || end >= st.size || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
        return res.end();
      }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }

    const gz = COMPRESSIBLE.test(type) && /gzip/.test(req.headers['accept-encoding'] || '') && st.size > 1024;
    if (gz) {
      res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding' });
      return fs.createReadStream(file).pipe(zlib.createGzip({ level: 6 })).pipe(res);
    }
    res.writeHead(200, { ...headers, 'Content-Length': st.size });
    fs.createReadStream(file).pipe(res);
  });
}

function clientIp(req) {
  const xf = req.headers['x-forwarded-for'];
  return (xf ? String(xf).split(',')[0] : req.socket.remoteAddress || '0.0.0.0').trim();
}

/** حد بسيط للطلبات لكل IP. */
function rateLimit({ windowMs = 60_000, max = 120 } = {}) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (now - v.start > windowMs) hits.delete(k);
  }, windowMs).unref();
  return (req, res) => {
    const key = clientIp(req) + ':' + (req.url.split('?')[0].split('/')[2] || '');
    const now = Date.now();
    const rec = hits.get(key) || { start: now, n: 0 };
    if (now - rec.start > windowMs) { rec.start = now; rec.n = 0; }
    rec.n++; hits.set(key, rec);
    if (rec.n > max) {
      res.setHeader('Retry-After', Math.ceil((rec.start + windowMs - now) / 1000));
      fail(res, 429, 'too many requests');
      return false;
    }
    return true;
  };
}

module.exports = { sendJSON, fail, readBody, serveStatic, securityHeaders, isBlockedPath, clientIp, rateLimit, MIME };
