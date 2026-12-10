'use strict';
/**
 * سجلّ المصادر العربية (نسخة Node من unified.py) + بحث موحّد.
 * كل مصدر يصدّر: id, name, short, desc, kinds, categories(), list(), search(), resolve(), health()
 */
const list = [
  require('./cimawbas'),
  require('./shoffree'),
  require('./shooflive'),
  require('./aloytv'),
  require('./akwams'),
  require('./alwanlive'),
  require('./tmdb-ar'),
];

const byId = new Map(list.map(s => [s.id, s]));

const get = id => byId.get(String(id || '').trim().toLowerCase()) || null;

/** بيانات عامة للواجهة (بلا دوال). */
const publicList = () => list.map(s => ({
  id: s.id, name: s.name, short: s.short, desc: s.desc,
  kinds: s.kinds, defaultCat: s.defaultCat || '',
  playable: s.playable !== false,
}));

const KIND_LABEL = { movie: 'فيلم', series: 'مسلسل', live: 'قناة' };

/** مهلة لكل مصدر حتى لا يبطئ مصدر واحد البحث كله. */
function race(promise, ms, fallback) {
  let t;
  const clock = new Promise(resolve => {
    t = setTimeout(() => resolve(fallback), ms);
    if (typeof t.unref === 'function') t.unref();
  });
  return Promise.race([promise.catch(() => fallback), clock]).finally(() => clearTimeout(t));
}

/**
 * بحث موحّد: يضرب كل المصادر القابلة للبحث بالتوازي،
 * يدمج النتائج، ويحذف التكرار بالعنوان المطبَّع.
 */
async function searchAll(cache, { q, kinds = [], limit = 60 } = {}) {
  const query = String(q || '').trim();
  if (query.length < 2) return { items: [], groups: [] };

  const wanted = kinds.length ? kinds : ['movie', 'series', 'live'];
  const jobs = list.map(async src => {
    const kind = src.kinds.find(k => wanted.includes(k)) || src.kinds[0];
    const t0 = Date.now();
    try {
      const out = await race(src.search(cache, { q: query, kind }), 9000, null);
      if (!out) return { src, items: [], ms: Date.now() - t0, timedOut: true };
      return { src, items: out.items || [], ms: Date.now() - t0 };
    } catch (e) {
      return { src, items: [], ms: Date.now() - t0, error: e.message };
    }
  });

  const results = await Promise.all(jobs);
  const { norm } = require('./fetch');

  const seen = new Set();
  const items = [];
  const groups = [];
  for (const r of results) {
    groups.push({
      id: r.src.id, name: r.src.name, count: r.items.length, ms: r.ms,
      ...(r.error ? { error: r.error } : {}),
      ...(r.timedOut ? { timedOut: true } : {}),
    });
    for (const it of r.items) {
      const key = norm(it.title);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      items.push({ ...it, source: r.src.id, sourceName: r.src.name });
      if (items.length >= limit) break;
    }
  }
  return { items, groups };
}

module.exports = { list, get, publicList, searchAll, KIND_LABEL };
