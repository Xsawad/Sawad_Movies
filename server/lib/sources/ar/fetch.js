'use strict';
/**
 * طبقة HTTP لمصادر المواقع العربية (HTML + JSON + POST).
 * تعمل بـ fetch المدمج في Node 18+، مع مهلة وإعادة محاولة واحدة.
 */
const log = require('../../logger');

const BROWSER_UA = process.env.AR_UA ||
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const DEFAULT_HEADERS = {
  'User-Agent': BROWSER_UA,
  'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
  'Accept-Language': 'ar,en;q=0.8',
};

/** طلب خام يعيد Response (لا يرمي على 4xx/5xx — المصدر يقرر). */
async function request(url, opts = {}) {
  const {
    referer, headers = {}, timeout = 10000, retries = 0,
    method = 'GET', body, redirect = 'follow', signal,
  } = opts;
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    const onAbort = () => ctl.abort();
    if (signal) {
      if (signal.aborted) { clearTimeout(timer); throw new Error('أُلغي الطلب'); }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    try {
      return await fetch(url, {
        method,
        body,
        redirect,
        signal: ctl.signal,
        headers: {
          ...DEFAULT_HEADERS,
          ...(referer ? { Referer: referer } : {}),
          ...headers,
        },
      });
    } catch (e) {
      lastErr = e.name === 'AbortError' ? new Error('انتهت المهلة') : e;
      if (attempt < retries) await new Promise(r => setTimeout(r, 400));
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  }
  throw lastErr;
}

async function getText(url, opts = {}) {
  const res = await request(url, opts);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.text();
}

async function getJSON(url, opts = {}) {
  const res = await request(url, { ...opts, headers: { Accept: 'application/json', ...(opts.headers || {}) } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

/** JSON من WordPress REST مع عدد الصفحات (X-WP-TotalPages). */
async function getJSONPaged(url, opts = {}) {
  const res = await request(url, { ...opts, headers: { Accept: 'application/json', ...(opts.headers || {}) } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  const total = Number(res.headers.get('x-wp-totalpages') || 1);
  return { data, totalPages: Number.isFinite(total) && total > 0 ? total : 1 };
}

async function postForm(url, referer, data, opts = {}) {
  const body = new URLSearchParams(data).toString();
  const res = await request(url, {
    ...opts,
    referer,
    method: 'POST',
    body,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-Requested-With': 'XMLHttpRequest',
      Accept: 'application/json',
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const text = await res.text();
  try { return JSON.parse(text); } catch { throw new Error('استجابة غير JSON'); }
}

/* ---------------- أدوات نص ---------------- */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** يفكّ ترميز HTML ويعيد النص نظيفًا. */
function clean(s) {
  return String(s == null ? '' : s)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, e) => (ENTITIES[e.toLowerCase()] !== undefined ? ENTITIES[e.toLowerCase()] : m))
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function absUrl(base, href) {
  if (!href) return '';
  try { return new URL(String(href).trim(), base).toString(); } catch { return ''; }
}

function firstMatch(text, rx) {
  const m = rx.exec(text);
  return m ? m[1] : '';
}

/** يبني رابطًا مطلقًا من src نسبي، ويرفض data: و svg الفارغة. */
function posterUrl(base, src) {
  const u = absUrl(base, src);
  return /^https?:/i.test(u) ? u : '';
}

const isHttp = u => /^https?:\/\//i.test(String(u || ''));

/** مهلة لمصدر بطيء حتى لا يعطّل الصفحة كلها. */
function withTimeout(promise, ms, fallback) {
  let timer;
  const clock = new Promise(resolve => {
    timer = setTimeout(() => resolve(fallback), ms);
    if (typeof timer.unref === 'function') timer.unref();
  });
  return Promise.race([promise.catch(() => fallback), clock]).finally(() => clearTimeout(timer));
}

module.exports = {
  request, getText, getJSON, getJSONPaged, postForm,
  clean, absUrl, firstMatch, posterUrl, isHttp, withTimeout, BROWSER_UA,
  log,
};

/** تطبيع عربي للبحث: همزات، تشكيل، تاء مربوطة، ياء. */
function norm(s) {
  return String(s == null ? '' : s)
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

/** هل النص يطابق كلمة البحث (تطبيع + كل الكلمات موجودة)؟ */
function matches(title, q) {
  const t = norm(title);
  return norm(q).split(' ').filter(Boolean).every(w => t.includes(w));
}

module.exports.norm = norm;
module.exports.matches = matches;
