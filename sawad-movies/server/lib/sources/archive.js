'use strict';
const { fetchJSON } = require('../fetchjson');

const BASE = 'https://archive.org';
const BLOCK = /(sex|nudist|exploit|xxx|porn|adult film|molester|pedophil|nazi prop|birth of a nation)/i;

/** كل استعلام يُلزم بوجود نسخة MP4 — وإلا واجه المستخدم «لا يوجد فيديو». */
const PLAYABLE = ' AND format:(MPEG4)';

const COLLECTIONS = {
  features: { q: 'collection:feature_films AND mediatype:movies' + PLAYABLE, title: 'أفلام كلاسيكية' },
  silent: { q: 'collection:silent_films AND mediatype:movies' + PLAYABLE, title: 'سينما صامتة' },
  cartoons: { q: 'collection:classic_cartoons AND mediatype:movies' + PLAYABLE, title: 'رسوم متحركة' },
  tv: { q: 'collection:classic_tv AND mediatype:movies' + PLAYABLE, title: 'مسلسلات كلاسيكية' },
  scifi: { q: 'collection:SciFi_Horror AND mediatype:movies' + PLAYABLE, title: 'خيال علمي ورعب' },
};

/** قائمة مُتحقَّق منها يدويًا: كل عنصر يملك ملف MP4 شغّال. */
const CURATED = [
  { ident: 'house_on_haunted_hill_ipod', title: 'House on Haunted Hill', year: '1959', minutes: 75 },
  { ident: 'his_girl_friday', title: 'His Girl Friday', year: '1940', minutes: 92 },
  { ident: 'the_stranger_1946', title: 'The Stranger', year: '1946', minutes: 94 },
  { ident: 'carnival_of_souls', title: 'Carnival of Souls', year: '1962', minutes: 83 },
  { ident: 'popeye_patriotic_popeye', title: 'Patriotic Popeye', year: '1957', minutes: 6 },
];

function curatedItems() {
  return CURATED.map(c => ({
    id: 'ia:' + c.ident, source: 'archive', ident: c.ident,
    title: c.title, type: 'فيلم', year: c.year, minutes: c.minutes,
    desc: 'مُتحقَّق: يملك ملف فيديو MP4 جاهز للتشغيل.',
    poster: BASE + '/services/img/' + encodeURIComponent(c.ident),
    genre: '', creator: '', license: 'ملكية عامة', playable: true, verified: true,
  }));
}

const stripTags = s => (Array.isArray(s) ? s.join(' ') : String(s == null ? '' : s))
  .replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

const licShort = u => {
  if (!u) return 'مصدر مفتوح';
  if (/publicdomain|public-domain/i.test(u)) return 'ملكية عامة';
  if (/creativecommons/i.test(u)) return 'CC';
  return 'مصدر مفتوح';
};
const firstSubject = s => {
  if (!s) return '';
  const a = Array.isArray(s) ? s : String(s).split(';');
  const g = String(a[0] || '').trim();
  return g.length > 2 && g.length < 28 ? g : '';
};
const okItem = d => !BLOCK.test((d.title || '') + ' ' + stripTags(d.description)) && (d.title || '').length > 1;

function normalize(d) {
  return {
    id: 'ia:' + d.identifier, source: 'archive', ident: d.identifier,
    title: stripTags(d.title) || d.identifier, type: 'فيلم',
    year: d.year ? String(d.year).slice(0, 4) : '',
    desc: stripTags(d.description).slice(0, 320),
    poster: BASE + '/services/img/' + encodeURIComponent(d.identifier),
    genre: firstSubject(d.subject), creator: stripTags(d.creator),
    license: licShort(d.licenseurl), playable: true,
  };
}

async function search(q, { rows = 16, page = 1, sort = 'downloads desc' } = {}) {
  const p = new URLSearchParams({ q, rows: String(rows), page: String(page), output: 'json' });
  ['identifier', 'title', 'year', 'description', 'downloads', 'licenseurl', 'subject', 'creator']
    .forEach(f => p.append('fl[]', f));
  p.append('sort[]', sort);
  const j = await fetchJSON(`${BASE}/advancedsearch.php?${p}`);
  const docs = (j.response && j.response.docs) || [];
  return {
    total: (j.response && j.response.numFound) || 0,
    items: docs.filter(okItem).map(normalize),
  };
}

function fileUrl(ident, name) {
  return `${BASE}/download/${encodeURIComponent(ident)}/${String(name).split('/').map(encodeURIComponent).join('/')}`;
}

function parseEpisode(f) {
  const p = String(f.name).replace(/\.(mp4|m4v)$/i, '');
  const parts = p.split('/');
  const base = parts[parts.length - 1];
  const folder = parts.length > 1 ? parts[0] : '';
  let season = 1, num = null, title = base;
  const se = base.match(/s(\d{1,2})[._-]?e(\d{1,3})[._\- ]*(.*)/i);
  if (se) { season = parseInt(se[1], 10) || 1; num = parseInt(se[2], 10) || null; title = se[3] || base; }
  else {
    const sm = folder.match(/season\s*(\d+)/i);
    if (sm) season = parseInt(sm[1], 10) || 1;
    let t = base.replace(/^.*?\s[-\u2013]\s/, '').replace(/^\d+\s*[-\u2013.]\s*/, '').trim();
    const n = (t.match(/^\s*(\d{1,3})\b/) || [])[1];
    if (n) num = parseInt(n, 10);
    title = t || base;
  }
  title = title.replace(/_+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ').replace(/^[-\u2013.\s]+|[-\u2013.\s]+$/g, '').trim();
  return {
    season, number: num, title: (title || base).slice(0, 72),
    minutes: f.length ? Math.round(parseFloat(f.length) / 60) : null,
    file: f.name,
  };
}

/** يجلب بيانات عنصر واحد: الوصف، الملفات، وقائمة الحلقات إن كان مسلسلًا. */
async function meta(ident) {
  const j = await fetchJSON(`${BASE}/metadata/${encodeURIComponent(ident)}`, { timeout: 20000 });
  if (!j || !j.files) throw new Error('العنصر غير متاح');
  const md = j.metadata || {}, files = j.files || [];
  const vids = files.filter(f => /\.(mp4|m4v|webm|ogv)$/i.test(f.name || ''));
  if (!vids.length) throw new Error('لا يوجد ملف فيديو صالح لهذا العنصر');
  const mains = vids.filter(f => !/512kb/i.test(f.name));
  const pool = mains.length ? mains : vids;
  const byPref = arr => arr.slice().sort((a, b) => {
    const rank = f => /\.mp4$/i.test(f.name) ? 0 : /\.m4v$/i.test(f.name) ? 1 : /\.webm$/i.test(f.name) ? 2 : 3;
    return (rank(a) - rank(b)) || ((+a.size || 0) - (+b.size || 0));
  });
  const small = vids.find(f => /512kb/i.test(f.name)) || byPref(pool)[0];
  const episodes = pool.length >= 3
    ? pool.map(parseEpisode).sort((a, b) => (a.season - b.season) || ((a.number || 0) - (b.number || 0)))
        .map(e => ({
          ...e,
          url: fileUrl(ident, e.file),
          streamPath: `/api/stream/${encodeURIComponent(ident)}/${encodeURIComponent(e.file)}`,
        }))
    : [];
  return {
    id: 'ia:' + ident, source: 'archive', ident,
    title: stripTags(md.title) || ident,
    desc: stripTags(md.description).slice(0, 900),
    year: md.year ? String(md.year).slice(0, 4) : (md.date ? String(md.date).slice(0, 4) : ''),
    creator: stripTags(md.creator), license: licShort(md.licenseurl),
    minutes: small.length ? Math.round(parseFloat(small.length) / 60) : null,
    poster: BASE + '/services/img/' + encodeURIComponent(ident),
    type: episodes.length ? 'مسلسل' : 'فيلم',
    playable: true,
    videoUrl: fileUrl(ident, small.name),
    streamPath: `/api/stream/${encodeURIComponent(ident)}/${encodeURIComponent(small.name)}`,
    fileSize: small.size ? Math.round((+small.size) / 1048576) + ' م.ب' : '',
    page: `${BASE}/details/${encodeURIComponent(ident)}`,
    episodes,
  };
}

/** عناصر حسب موضوع (subject) — كلها بصيغة MP4. */
async function bySubject(subject, { rows = 18, page = 1 } = {}) {
  const q = `mediatype:movies AND ${subject}` + PLAYABLE;
  return search(q, { rows, page });
}

async function health() {
  const t0 = Date.now();
  const r = await search(COLLECTIONS.features.q, { rows: 1 });
  return { ok: r.items.length > 0, ms: Date.now() - t0, total: r.total };
}

module.exports = { search, meta, bySubject, health, fileUrl, COLLECTIONS, CURATED, curatedItems, normalize, PLAYABLE };
