'use strict';
const log = require('./logger');
const UA = 'SawadMovies/5.1 (+dev: Hasan Ali Al-Rakabi)';

/** يخفي المفاتيح من الروابط قبل كتابتها في السجل (api_key / token / key). */
const redact = u => String(u)
  .replace(/([?&](?:api_key|key|token|access_token)=)[^&]+/gi, '$1***')
  .replace(/(Bearer\s+)[\w.\-]+/gi, '$1***');

/* دعم البروكسي اختياريًا (شبكات الشركات): يُفعّل تلقائيًا إذا وُجد undici وHTTPS_PROXY. */
let dispatcher;
(function initProxy() {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  if (!proxy) return;
  try {
    const { ProxyAgent } = require('undici');
    dispatcher = new ProxyAgent(proxy);
    log.info('يستخدم بروكسي خارجي للطلبات');
  } catch { /* بلا undici: اتصال مباشر */ }
})();

/** fetch مع مهلة وإعادة محاولة واحدة وفشل واضح. */
async function fetchJSON(url, opts = {}) {
  const { timeout = 15000, retries = 1, headers = {} } = opts;
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch(url, {
        signal: ctl.signal,
        method: (typeof arguments !== 'undefined' && opts && opts.method) ? opts.method : 'GET',
        ...(opts && opts.body ? { body: opts.body } : {}),
        headers: { 'User-Agent': UA, 'Accept': 'application/json', ...headers },
        ...(dispatcher ? { dispatcher } : {}),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) {
      lastErr = e.name === 'AbortError' ? new Error('انتهت المهلة') : e;
      if (attempt < retries) await new Promise(r => setTimeout(r, 600));
    } finally { clearTimeout(t); }
  }
  log.warn('fetch failed', redact(url).slice(0, 90), lastErr.message);
  throw lastErr;
}
/** fetch يمرّ عبر البروكسي إن وُجد (يستخدمه بث الفيديو أيضًا). */
function proxyFetch(url, opt = {}) {
  return fetch(url, { ...opt, ...(dispatcher ? { dispatcher } : {}) });
}

module.exports = { fetchJSON, proxyFetch, UA, redact };
