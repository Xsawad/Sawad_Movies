'use strict';
const { fetchJSON } = require('../fetchjson');

const BASE = 'https://archive.org';
const BLOCK = /(sex|nudist|nude|erotic|striptease|exploit|xxx|porn|adult film|molester|pedophil|nazi prop|birth of a nation|sieg des glaubens|triumph des willens|jud suss|der ewige jude|black[ -]and[ -]white|b\s*&\s*w\b|monochrome|silent film|silent era|silent movie)/i;

/** كل استعلام يُلزم بوجود نسخة MP4 — وإلا واجه المستخدم «لا يوجد فيديو». */
const PLAYABLE = ' AND format:(MPEG4)';

/** حد الحداثة: لا أفلام قديمة/أبيض وأسود كلاسيكية في أي قسم. */
const MIN_YEAR = Math.max(1900, Number(process.env.LIB_MIN_YEAR || 1975));
const MODERN = ` AND year:[${MIN_YEAR} TO 2026]`;

/** الأقسام — مرتبة كما في الموقع الكامل، بلا كلاسيكي/صامت/نوار. */
const COLLECTIONS = {
  features: { q: 'collection:feature_films AND mediatype:movies' + MODERN + PLAYABLE, title: 'أفلام حديثة' },
  all:      { q: 'collection:(feature_films OR SciFi_Horror OR classic_tv OR animationandcartoons OR more_animation) AND mediatype:movies' + MODERN + PLAYABLE, title: 'كل المكتبة' },
  cartoons: { q: 'collection:(animationandcartoons OR more_animation) AND mediatype:movies' + MODERN + PLAYABLE, title: 'رسوم متحركة' },
  tv:       { q: 'collection:classic_tv AND mediatype:movies' + MODERN + PLAYABLE, title: 'مسلسلات' },
  docs:     { q: 'collection:(nasa OR computerchronicles) AND mediatype:movies' + MODERN + PLAYABLE, title: 'وثائقيات وعلوم' },
  action:   { q: 'collection:(feature_films OR SciFi_Horror) AND subject:action AND mediatype:movies' + MODERN + PLAYABLE, title: 'أكشن' },
  horror:   { q: 'collection:(feature_films OR SciFi_Horror) AND subject:horror AND mediatype:movies' + MODERN + PLAYABLE, title: 'رعب' },
  drama:    { q: 'collection:(feature_films OR SciFi_Horror) AND subject:drama AND mediatype:movies' + MODERN + PLAYABLE, title: 'دراما' },
  comedy:   { q: 'collection:(feature_films OR SciFi_Horror) AND subject:comedy AND mediatype:movies' + MODERN + PLAYABLE, title: 'كوميديا' },
  scifi:    { q: 'collection:SciFi_Horror AND mediatype:movies' + MODERN + PLAYABLE, title: 'خيال علمي' },
  world:    { q: 'collection:(feature_films OR SciFi_Horror OR classic_tv OR animationandcartoons OR more_animation) AND (language:French OR language:Spanish OR language:Italian OR language:German OR language:Russian OR language:Turkish OR language:Hindi OR language:Japanese OR language:Korean OR language:Portuguese) AND mediatype:movies' + MODERN + PLAYABLE, title: 'بلغات أخرى' },
};

/** قائمة مُتحقَّق منها: أعمال حديثة ملوّنة بملف MP4 شغّال (لا كلاسيكي). */
const CURATED = [
  { ident: 'ElephantsDream', title: 'Elephants Dream', year: '2006', minutes: 11 },
  { ident: 'Sintel', title: 'Sintel', year: '2010', minutes: 15 },
  { ident: 'Sita_Sings_the_Blues', title: 'Sita Sings the Blues', year: '2008', minutes: 82 },
  { ident: 'cosmos-laundromat', title: 'Cosmos Laundromat', year: '2015', minutes: 12 },
  { ident: 'BloodSpell_Feature_Film', title: 'BloodSpell', year: '2007', minutes: 85 },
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
const yearOf = d => {
  const y = String(d.year || d.date || '').match(/(19|20)\d{2}/);
  return y ? Number(y[0]) : 0;
};
/** يمرّ العنصر فقط إذا كان حديثًا (بعد MIN_YEAR) وليس كلاسيكيًا/أبيض وأسود. */
const okItem = d => {
  const y = yearOf(d);
  if (!y || y < MIN_YEAR) return false;                       // بلا سنة أو قديم → مرفوض
  if (BLOCK.test((d.title || '') + ' ' + stripTags(d.description) + ' ' + stripTags(d.subject))) return false;
  return (d.title || '').length > 1;
};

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
  const j = await fetchJSON(`${BASE}/advancedsearch.php?${p}`, { timeout: 12000, retries: 0 });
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
  // النسخة الرئيسية: ملف 512kb إن وُجد، وإلا الأطول مدةً (لا الأصغر حجمًا)
  const longest = arr => arr.slice().sort((a, b) =>
    (parseFloat(b.length || 0) - parseFloat(a.length || 0)) || ((+b.size || 0) - (+a.size || 0)))[0];
  const small = vids.find(f => /512kb/i.test(f.name)) || longest(pool) || byPref(pool)[0];
  // «مسلسل» فقط عند وجود علامات حلقات أو مجموعة تلفزيونية — وإلا فهي نسخ جودة لنفس الفيلم
  const colls = [].concat(md.collection || []).join(' ');
  const isTvColl = /classic_tv|television|tv_series/i.test(colls);
  const hasEpMarkers = pool.some(f => /s\d{1,2}[._-]?e\d{1,3}|\bep(isode)?[\s._-]*\d+|\bE\d{2,3}\b|season[\s._-]*\d+/i.test(f.name || ''));
  const episodic = hasEpMarkers || (isTvColl && pool.length >= 3);
  const episodes = episodic && pool.length >= 2
    ? pool.map(parseEpisode).sort((a, b) => (a.season - b.season) || ((a.number || 0) - (b.number || 0)))
        .map(e => ({
          ...e,
          url: fileUrl(ident, e.file),
          streamPath: `/api/stream/${encodeURIComponent(ident)}/${encodeURIComponent(e.file)}`,
        }))
    : [];
  // ---- ترجمات: ملفات .srt/.vtt التابعة لنفس النسخة الرئيسية ----
  const subFiles = files.filter(f => /\.(srt|vtt)$/i.test(f.name || '') && !/\//.test(f.name || ''));
  const mainBase = String(small.name).toLowerCase()
    .replace(/\.(mp4|m4v|ogv|webm)$/, '').replace(/_\d+kb$/, '');
  const baseOf = n => String(n).toLowerCase().replace(/\.(srt|vtt)$/, '').replace(/\.(asr|[a-z]{2,3})$/, '');
  const LANG = { ar: 'العربية', en: 'الإنجليزية', fr: 'الفرنسية', es: 'الإسبانية', de: 'الألمانية',
    it: 'الإيطالية', ru: 'الروسية', tr: 'التركية', hi: 'الهندية', fa: 'الفارسية', ur: 'الأردية', pt: 'البرتغالية' };
  const rank = lang => (lang === 'العربية' ? 0 : lang === 'الإنجليزية' ? 1 : 2);
  const subtitles = subFiles
    .filter(f => baseOf(f.name) === mainBase)
    .map(f => {
      let code = (String(f.name).match(/\.([a-z]{2,3})\.(?:srt|vtt)$/i) || [])[1] || '';
      const isAsr = /\.asr\./i.test(f.name) || code === 'asr';
      if (code === 'asr') code = 'und';
      if (!code) code = 'und';
      return {
        label: isAsr ? 'آلية (ASR)' : (LANG[code] || code.toUpperCase()),
        lang: code, asr: isAsr,
        path: '/api/subs?u=' + encodeURIComponent(fileUrl(ident, f.name)),
        url: fileUrl(ident, f.name),
      };
    })
    .sort((a, b) => (a.asr - b.asr) || (rank(a.label) - rank(b.label)));

  // ---- جودات: نسخ نفس الفيلم بدقات مختلفة ----
  const qseen = new Set(), qualities = [];
  vids.filter(f => baseOf(f.name).replace(/_?(\d{3,4})p.*$/, '') === mainBase.replace(/_?(\d{3,4})p.*$/, ''))
    .forEach(f => {
      const h = parseInt(f.height || '0', 10);
      if (!h || qseen.has(h)) return;
      qseen.add(h);
      qualities.push({
        label: h + 'p', height: h, size: f.size ? Math.round((+f.size) / 1048576) : 0,
        url: fileUrl(ident, f.name),
        streamPath: `/api/stream/${encodeURIComponent(ident)}/${encodeURIComponent(f.name)}`,
      });
    });
  qualities.sort((a, b) => b.height - a.height);

  return {
    id: 'ia:' + ident, source: 'archive', ident,
    subtitles: subtitles.slice(0, 6),
    qualities: qualities.slice(0, 5),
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
  const q = `mediatype:movies AND ${subject}` + MODERN + PLAYABLE;
  return search(q, { rows, page });
}

async function health() {
  const t0 = Date.now();
  const r = await search(COLLECTIONS.features.q, { rows: 1 });
  return { ok: r.items.length > 0, ms: Date.now() - t0, total: r.total };
}

module.exports = { search, meta, bySubject, health, fileUrl, COLLECTIONS, CURATED, curatedItems, normalize, PLAYABLE, MODERN, MIN_YEAR, okItem };
