'use strict';
/**
 * AniList: أنمي (ومانغا) بلا مفتاح — GraphQL.
 * مجاني، 90 طلب/دقيقة. نستخدمه للكتالوج (بوسترات، تقييمات، عدد الحلقات).
 */
const fs = require('fs');
const path = require('path');
const { fetchJSON } = require('../fetchjson');
const log = require('../logger');

const ENDPOINT = 'https://graphql.anilist.co';
const FIX = path.join(__dirname, '__fixtures__', 'anilist');
const isMock = () => process.env.ANILIST_MOCK === '1';

const LISTS = {
  trending: { title: 'أنمي رائج', sort: 'TRENDING_DESC' },
  popular: { title: 'أنمي شائع', sort: 'POPULARITY_DESC' },
  top: { title: 'أفضل الأنمي', sort: 'SCORE_DESC' },
  airing: { title: 'يُعرض الآن', sort: 'POPULARITY_DESC', status: 'RELEASING' },
  movie: { title: 'أفلام أنمي', sort: 'POPULARITY_DESC', format: 'MOVIE' },
};

const QUERY = `query ($page:Int,$perPage:Int,$sort:[MediaSort],$status:MediaStatus,$format:MediaFormat){
  Page(page:$page, perPage:$perPage){
    media(type:ANIME, sort:$sort, status:$status, format:$format, isAdult:false){
      id title{ romaji english native } coverImage{ large extraLarge } bannerImage
      averageScore popularity startDate{ year } episodes duration genres
      description(asHtml:false) seasonYear format status
    }
  }
}`;

function mock(name) {
  const f = path.join(FIX, name + '.json');
  if (!fs.existsSync(f)) return { data: { Page: { media: [] } } };
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

function normalize(m) {
  const t = m.title || {};
  const score = m.averageScore ? Math.round(m.averageScore) / 10 : null;
  return {
    id: 'al:' + m.id, source: 'anilist', type: 'أنمي',
    title: t.english || t.romaji || t.native || '',
    original: t.native || t.romaji || '',
    year: String((m.startDate && m.startDate.year) || m.seasonYear || ''),
    rating: score, poster: (m.coverImage && (m.coverImage.extraLarge || m.coverImage.large)) || null,
    backdrop: m.bannerImage || null,
    desc: String(m.description || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 320),
    genre: (m.genres || [])[0] || '',
    minutes: m.duration || null,
    episodes: m.episodes || null,
    playable: false, license: 'بيانات أنمي',
  };
}

async function list(key, cache, page = 1, perPage = 20) {
  const def = LISTS[key];
  if (!def) throw new Error('قائمة أنمي غير معروفة: ' + key);
  const variables = { page, perPage, sort: [def.sort] };
  if (def.status) variables.status = def.status;
  if (def.format) variables.format = def.format;
  const ck = `anilist:${key}:${page}:${perPage}`;
  const run = async () => {
    if (isMock()) return mock(key);
    return fetchJSON(ENDPOINT, {
      timeout: 15000, retries: 0,
      method: 'POST',
      body: JSON.stringify({ query: QUERY, variables }),
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const data = cache ? await cache.wrap(ck, 1000 * 60 * 60 * 6, run) : await run();
  const media = (data && data.data && data.data.Page && data.data.Page.media) || [];
  return media.filter(m => m && (m.coverImage || m.bannerImage)).map(normalize);
}

/** أنمي حسب تصنيف (اسم تصنيف AniList). */
async function byGenre(genre, page, cache, perPage = 20) {
  const q = `query ($page:Int,$perPage:Int,$genre:String){
    Page(page:$page, perPage:$perPage){
      media(type:ANIME, genre:$genre, sort:POPULARITY_DESC, isAdult:false){
        id title{ romaji english native } coverImage{ large extraLarge } bannerImage
        averageScore startDate{ year } episodes duration genres description(asHtml:false) seasonYear format
      }
    }
  }`;
  const ck = `anilist:g:${genre}:${page}:${perPage}`;
  const run = async () => {
    if (isMock()) return mock('trending');
    return fetchJSON(ENDPOINT, { timeout: 15000, retries: 0, method: 'POST',
      body: JSON.stringify({ query: q, variables: { page: page || 1, perPage, genre } }),
      headers: { 'Content-Type': 'application/json' } });
  };
  const data = cache ? await cache.wrap(ck, 1000 * 60 * 60 * 6, run) : await run();
  const media = (data && data.data && data.data.Page && data.data.Page.media) || [];
  return media.filter(m => m && (m.coverImage || m.bannerImage)).map(normalize);
}

async function allRows(cache) {
  const keys = Object.keys(LISTS);
  return Promise.all(keys.map(async k => {
    try { return { key: k, title: LISTS[k].title, items: await list(k, cache) }; }
    catch (e) { log.warn('anilist failed', k, e.message); return { key: k, title: LISTS[k].title, items: [], error: e.message }; }
  }));
}

async function health(cache) {
  const t0 = Date.now();
  try { const r = await list('trending', cache, 1, 3); return { ok: r.length > 0, ms: Date.now() - t0, count: r.length }; }
  catch (e) { return { ok: false, ms: Date.now() - t0, error: e.message }; }
}

module.exports = { list, byGenre, allRows, health, LISTS, normalize, isMock };
