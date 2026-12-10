'use strict';
/**
 * طبقة TMDB: كتالوج حديث (أفلام/مسلسلات) + صور + تقييمات + إعلانات + مواسم وحلقات
 * + مزوّدو المشاهدة القانونيين (Watch Providers).
 *
 * المفتاح: TMDB_API_KEY (v3) أو TMDB_TOKEN (v4 Bearer) — كلاهما مجاني.
 * المنطقة: TMDB_REGION (افتراضي IQ، ثم IN، ثم US كاحتياط).
 * TMDB_MOCK=1 يشغّل بيانات تجريبية من __fixtures__ (للاختبار بلا شبكة).
 */
const fs = require('fs');
const path = require('path');
const { fetchJSON } = require('../fetchjson');
const log = require('../logger');

const BASE = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p';
const LANG = process.env.TMDB_LANG || 'ar';
const REGIONS = (process.env.TMDB_REGION || 'IQ,IN,US').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);

/** نص مؤقت (Placeholder) يُعامل كأنه فارغ — حتى لا يتعطل التشغيل إذا نسي المستخدم استبداله. */
const PLACEHOLDER = /^(put_|ضع_|your_|change|xxx|test_key)/i;
const clean = v => {
  const s = String(v || '').trim();
  if (!s) return '';
  if (PLACEHOLDER.test(s) || /هنا/.test(s) || s.length < 12) return '';
  return s;
};
const apiKey = () => clean(process.env.TMDB_API_KEY);
const token = () => clean(process.env.TMDB_TOKEN);
const isMock = () => process.env.TMDB_MOCK === '1';

/** مفتاح مرفوض (401/403) → نُعطّل TMDB تلقائيًا ونرجع للأرشيف بدل صفوف فارغة. */
let _authFailed = false;
let _authMsg = '';
const configured = () => !_authFailed && (isMock() || !!(apiKey() || token()));
const authError = () => (_authFailed ? _authMsg : '');
/** هل يوجد مفتاح مكتوب لكنه ما زال نصًا مؤقتًا؟ (لرسالة تشخيص واضحة) */
const hasPlaceholder = () => {
  const raw = String(process.env.TMDB_API_KEY || process.env.TMDB_TOKEN || '').trim();
  return !!raw && !clean(raw);
};

const GENRES = {
  28: 'أكشن', 12: 'مغامرة', 16: 'أنيميشن', 35: 'كوميديا', 80: 'جريمة', 99: 'وثائقي',
  18: 'دراما', 10751: 'عائلي', 14: 'خيال', 36: 'تاريخي', 27: 'رعب', 10402: 'موسيقى',
  9648: 'غموض', 10749: 'رومانسي', 878: 'خيال علمي', 53: 'إثارة', 10752: 'حرب', 37: 'غربي',
  10759: 'أكشن ومغامرة', 10765: 'خيال علمي', 10768: 'حرب وسياسة', 10764: 'واقعي', 10767: 'حوار',
};

const img = (p, size) => !p ? null : (/^https?:/i.test(p) ? p : `${IMG}/${size}${p}`);

const FIX = path.join(__dirname, '__fixtures__', 'tmdb');
function mock(name) {
  const f = path.join(FIX, name + '.json');
  if (!fs.existsSync(f)) return { results: [] };
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

async function get(endpoint, params = {}, cache) {
  const qs = new URLSearchParams({ language: LANG, ...params }).toString();
  const key = 'tmdb:' + endpoint + ':' + qs;
  const run = async () => {
    if (isMock()) {
      const name = endpoint.replace(/^\//, '').replace(/\//g, '_')
        + (params.with_genres ? '_g' + params.with_genres : '');
      return mock(name);
    }
    // v4 Bearer أولًا، وإلا v3 api_key في الرابط
    const auth = token()
      ? { headers: { Authorization: 'Bearer ' + token() } }
      : null;
    const url = auth
      ? `${BASE}${endpoint}?${qs}`
      : `${BASE}${endpoint}?api_key=${encodeURIComponent(apiKey())}&${qs}`;
    try {
      return await fetchJSON(url, { timeout: 15000, ...(auth || {}) });
    } catch (e) {
      const msg = String(e && e.message || '');
      if (/HTTP (401|403)/.test(msg) && !_authFailed) {
        _authFailed = true;
        _authMsg = 'مفتاح TMDB مرفوض (' + msg.replace('HTTP ', '') + ') — تم تعطيله والرجوع إلى الأرشيف';
        log.warn(_authMsg);
        log.warn('تحقّق من المفتاح: node set-key.js  (أو TMDB_API_KEY في .env)');
      }
      throw e;
    }
  };
  if (cache) return cache.wrap(key, 1000 * 60 * 60 * 6, run);
  return run();
}

function normalize(r, type) {
  const isTv = type === 'tv' || !!r.first_air_date || r.media_type === 'tv';
  const date = r.release_date || r.first_air_date || '';
  const genre = (r.genre_ids || []).map(g => GENRES[g]).filter(Boolean)[0]
    || (r.genres && r.genres[0] && r.genres[0].name) || '';
  return {
    id: 'tm:' + (isTv ? 'tv' : 'mv') + r.id,
    source: 'tmdb',
    tmdbId: r.id,
    tmdbType: isTv ? 'tv' : 'movie',
    type: isTv ? 'مسلسل' : 'فيلم',
    title: r.title || r.name || '',
    original: r.original_title || r.original_name || '',
    year: String(date).slice(0, 4),
    rating: r.vote_average ? Math.round(r.vote_average * 10) / 10 : null,
    votes: r.vote_count || 0,
    desc: (r.overview || '').trim(),
    genre,
    poster: img(r.poster_path, 'w500'),
    backdrop: img(r.backdrop_path, 'w1280'),
    playable: false,
    license: 'بيانات TMDB',
  };
}

/* ------------------------------- القوائم ------------------------------- */
const LISTS = {
  trending: { path: '/trending/movie/week', title: 'الأكثر رواجًا الآن', type: 'movie' },
  popular: { path: '/movie/popular', title: 'أفلام شائعة', type: 'movie' },
  now_playing: { path: '/movie/now_playing', title: 'في السينما الآن', type: 'movie' },
  upcoming: { path: '/movie/upcoming', title: 'قادم قريبًا', type: 'movie' },
  top_rated: { path: '/movie/top_rated', title: 'الأعلى تقييمًا', type: 'movie' },
  trending_tv: { path: '/trending/tv/week', title: 'مسلسلات رائجة', type: 'tv' },
  popular_tv: { path: '/tv/popular', title: 'أفضل المسلسلات', type: 'tv' },
  airing_today: { path: '/tv/airing_today', title: 'يُعرض اليوم', type: 'tv' },
  top_rated_tv: { path: '/tv/top_rated', title: 'أعلى المسلسلات تقييمًا', type: 'tv' },
  arabic: { path: '/discover/movie', title: 'أفلام عربية حديثة', type: 'movie',
    params: { with_original_language: 'ar', sort_by: 'popularity.desc', 'vote_count.gte': '10' } },
  action: { path: '/discover/movie', title: 'أفلام الأكشن', type: 'movie', params: { with_genres: '28', sort_by: 'popularity.desc' } },
  horror: { path: '/discover/movie', title: 'أفلام الرعب', type: 'movie', params: { with_genres: '27', sort_by: 'popularity.desc' } },
  scifi: { path: '/discover/movie', title: 'خيال علمي', type: 'movie', params: { with_genres: '878', sort_by: 'popularity.desc' } },
};

/** الصفوف التي تُعرض في الرئيسية (الأحدث أولًا). */
const HOME_KEYS = ['trending', 'now_playing', 'trending_tv', 'arabic', 'popular', 'popular_tv', 'upcoming', 'top_rated'];

async function list(key, cache, page = 1) {
  const def = LISTS[key];
  if (!def) throw new Error('قائمة غير معروفة: ' + key);
  const data = await get(def.path, { page: String(page), ...(def.params || {}) }, cache);
  return (data.results || []).filter(r => r.poster_path || r.backdrop_path).map(r => normalize(r, def.type));
}

/** كل الصفوف بالتوازي — فشل صف لا يُسقط الباقي. */
async function allRows(cache, keys) {
  const use = keys || HOME_KEYS;
  const out = await Promise.all(use.map(async k => {
    try {
      const items = await list(k, cache);
      return { key: k, title: LISTS[k].title, items };
    } catch (e) {
      log.warn('tmdb list failed', k, e.message);
      return { key: k, title: LISTS[k].title, items: [], error: e.message };
    }
  }));
  return out.filter(r => r.items.length);
}

/** شرائح الهيرو: رواج + أعلى تقييم، تفضيل من يملك Backdrop. */
async function heroSlides(cache, count = 6) {
  const pool = [];
  for (const key of ['trending', 'top_rated', 'trending_tv', 'now_playing']) {
    try { pool.push(...await list(key, cache)); } catch (e) { log.warn('hero list failed', key, e.message); }
  }
  const seen = new Set();
  return pool
    .filter(i => i.backdrop && !seen.has(i.id) && seen.add(i.id))
    .sort((a, b) => (b.rating || 0) - (a.rating || 0))
    .slice(0, count);
}

/* ------------------------------ مزوّدو المشاهدة ------------------------------ */
/** يرجّع أين يُشاهد العمل قانونيًا (اشتراك/مجاني/إيجار/شراء) حسب المنطقة. */
function pickProviders(block) {
  if (!block) return { region: null, link: null, items: [] };
  const buckets = [['flatrate', 'اشتراك'], ['free', 'مجاني'], ['ads', 'مجاني بإعلانات'], ['rent', 'إيجار'], ['buy', 'شراء']];
  const items = [];
  const seen = new Set();
  buckets.forEach(([k, label]) => {
    (block[k] || []).forEach(p => {
      const key = p.provider_name + '|' + label;
      if (seen.has(key)) return;
      seen.add(key);
      items.push({
        name: p.provider_name,
        kind: label,
        logo: img(p.logo_path, 'w92'),
      });
    });
  });
  return { region: block.__region || null, link: block.link || null, items: items.slice(0, 8) };
}

async function providersFor(type, id, cache) {
  for (const region of REGIONS) {
    try {
      const data = await get(`/${type}/${id}/watch/providers`, {}, cache);
      const block = ((data.results || {})[region]) || null;
      if (block && (block.flatrate || block.free || block.ads || block.rent || block.buy)) {
        return pickProviders({ ...block, __region: region });
      }
    } catch (e) {
      log.warn('providers failed', type, id, region, e.message);
    }
  }
  return { region: null, link: null, items: [] };
}

/* ------------------------------- التفاصيل ------------------------------- */
function pickTrailer(r) {
  const vids = ((r.videos && r.videos.results) || []).filter(v => v.site === 'YouTube' && v.key);
  const order = ['Trailer', 'Teaser', 'Clip', 'Featurette'];
  for (const t of order) {
    const v = vids.find(x => x.type === t && x.official) || vids.find(x => x.type === t);
    if (v) return { key: v.key, name: v.name || '', type: v.type, url: 'https://www.youtube.com/watch?v=' + v.key };
  }
  return null;
}

async function details(type, id, cache) {
  const path = type === 'tv' ? `/tv/${id}` : `/movie/${id}`;
  const r = await get(path, { append_to_response: 'videos,credits,watch/providers' }, cache);
  const item = normalize(r, type);
  item.desc = (r.overview || '').trim() || item.desc;
  item.runtime = r.runtime || (r.episode_run_time && r.episode_run_time[0]) || null;
  if (type !== 'tv' && item.runtime) item.minutes = item.runtime;
  item.seasons = r.number_of_seasons || null;
  item.episodesCount = r.number_of_episodes || null;
  item.status = r.status || '';
  item.genres = (r.genres || []).map(g => g.name);
  item.cast = ((r.credits && r.credits.cast) || []).slice(0, 8).map(c => c.name);
  item.director = (((r.credits && r.credits.crew) || []).find(c => c.job === 'Director') || {}).name || '';
  item.network = ((r.networks && r.networks[0] && r.networks[0].name)
    || (r.production_companies && r.production_companies[0] && r.production_companies[0].name) || '');
  item.trailer = pickTrailer(r);
  item.seasonsList = (r.seasons || []).filter(s => s.season_number > 0)
    .map(s => ({ season: s.season_number, episodes: s.episode_count || 0, name: s.name || '', year: String(s.air_date || '').slice(0, 4) }));
  item.providers = await providersFor(type, id, cache);
  return item;
}

/* ------------------------------- الحلقات ------------------------------- */
async function seasonEpisodes(tvId, seasonNumber, cache) {
  const data = await get(`/tv/${tvId}/season/${seasonNumber}`, {}, cache);
  return (data.episodes || []).map(e => ({
    season: e.season_number || Number(seasonNumber),
    number: e.episode_number,
    title: e.name || 'حلقة ' + e.episode_number,
    desc: (e.overview || '').trim(),
    airdate: e.air_date || '',
    minutes: e.runtime || null,
    image: img(e.still_path, 'w300'),
    rating: e.vote_average ? Math.round(e.vote_average * 10) / 10 : null,
  }));
}

/** كل حلقات المسلسل (أول seasons مواسم كحد أقصى لتجنّب طلبات كثيرة). */
async function allEpisodes(tvId, cache, seasons = 4) {
  let listMeta = [];
  try {
    const d = await get(`/tv/${tvId}`, {}, cache);
    listMeta = (d.seasons || []).filter(s => s.season_number > 0)
      .sort((a, b) => a.season_number - b.season_number).slice(0, seasons);
  } catch (e) {
    log.warn('tv seasons failed', tvId, e.message);
    return [];
  }
  const out = [];
  for (const s of listMeta) {
    try {
      out.push(...await seasonEpisodes(tvId, s.season_number, cache));
    } catch (e) { log.warn('season failed', tvId, s.season_number, e.message); }
  }
  return out.sort((a, b) => (a.season - b.season) || (a.number - b.number));
}

/* ------------------------------- البحث ------------------------------- */
async function search(q, cache, page = 1) {
  const data = await get('/search/multi', { query: q, page: String(page), include_adult: 'false' }, cache);
  return (data.results || [])
    .filter(r => (r.media_type === 'movie' || r.media_type === 'tv') && (r.poster_path || r.backdrop_path))
    .map(r => normalize(r, r.media_type));
}

/* ------------------------------ التصفح ------------------------------ */
const SORT_MAP = {
  popular: { movie: 'popularity.desc', tv: 'popularity.desc' },
  recent: { movie: 'primary_release_date.desc', tv: 'first_air_date.desc' },
  oldest: { movie: 'primary_release_date.asc', tv: 'first_air_date.asc' },
  title: { movie: 'original_title.asc', tv: 'original_name.asc' },
  rating: { movie: 'vote_average.desc', tv: 'vote_average.desc' },
};

/**
 * تصفّح قائمة TMDB بصفحات وترتيب.
 * sort=popular يستخدم مسار القائمة الأصلي (Trending/Popular/…)،
 * وأي ترتيب آخر ينتقل إلى discover ليدعم الفرز فعليًا.
 */
async function browse(key, page = 1, sort = 'popular', cache) {
  const def = LISTS[key];
  if (!def) throw new Error('قائمة غير معروفة: ' + key);
  const p = Math.max(1, Math.min(500, Number(page) || 1));
  const isTv = def.type === 'tv';
  let path, params;
  if (sort === 'popular' || !SORT_MAP[sort]) {
    path = def.path;
    params = { page: String(p), ...(def.params || {}) };
  } else {
    path = isTv ? '/discover/tv' : '/discover/movie';
    params = { page: String(p), sort_by: SORT_MAP[sort][isTv ? 'tv' : 'movie'], ...(def.params || {}) };
    params.sort_by = SORT_MAP[sort][isTv ? 'tv' : 'movie'];
  }
  const data = await get(path, params, cache);
  const items = (data.results || []).filter(r => r.poster_path || r.backdrop_path).map(r => normalize(r, def.type));
  const total = data.total_results || items.length;
  const pages = Math.max(1, Math.min(500, data.total_pages || Math.ceil(total / 20) || 1));
  return { key, title: def.title, items, total, pages, page: p };
}

/** أعمال مشابهة/مقترحة لنفس العمل. */
async function similar(type, id, cache) {
  const t = type === 'tv' ? 'tv' : 'movie';
  let data = null;
  try { data = await get(`/${t}/${id}/recommendations`, {}, cache); } catch (e) { log.warn('recommendations failed', id, e.message); }
  if (!data || !(data.results || []).length) {
    try { data = await get(`/${t}/${id}/similar`, {}, cache); } catch (e) { log.warn('similar failed', id, e.message); }
  }
  return ((data && data.results) || []).filter(r => r.poster_path).map(r => normalize(r, t)).slice(0, 14);
}

/** أفلام/مسلسلات حسب التصنيف (رقم TMDB). */
async function discover(kind, genreId, page, cache, extra = {}) {
  const path = kind === 'tv' ? '/discover/tv' : '/discover/movie';
  const params = { page: String(page || 1), sort_by: 'popularity.desc', ...extra };
  if (genreId) params.with_genres = String(genreId);
  const data = await get(path, params, cache);
  return (data.results || []).filter(r => r.poster_path || r.backdrop_path).map(r => normalize(r, kind));
}

async function health() {
  if (_authFailed) return { ok: false, ms: 0, error: _authMsg, auth: false };
  const t0 = Date.now();
  if (!configured()) return { ok: false, ms: 0, configured: false, error: 'لا يوجد مفتاح TMDB' };
  const r = await list('trending');
  return { ok: r.length > 0, ms: Date.now() - t0, configured: true, count: r.length };
}

module.exports = {
  authError,
  configured, isMock, hasPlaceholder, list, allRows, heroSlides, details, discover, search, browse, similar,
  seasonEpisodes, allEpisodes, providersFor, health, LISTS, HOME_KEYS, GENRES, REGIONS, normalize,
};
