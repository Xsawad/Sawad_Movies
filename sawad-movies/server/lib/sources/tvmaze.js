'use strict';
const { fetchJSON } = require('../fetchjson');
const BASE = 'https://api.tvmaze.com';
const strip = s => String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

function normalize(s) {
  return {
    id: 'tv:' + s.id, source: 'tvmaze', tvId: s.id,
    title: s.name, type: 'مسلسل', year: (s.premiered || '').slice(0, 4),
    desc: strip(s.summary).slice(0, 320),
    poster: (s.image && (s.image.medium || s.image.original)) || null,
    genre: (s.genres || [])[0] || '', minutes: s.runtime || null,
    rating: (s.rating && s.rating.average) || null,
    network: (s.network && s.network.name) || (s.webChannel && s.webChannel.name) || '',
    playable: false, license: 'بيانات فقط',
  };
}

async function search(q) {
  const j = await fetchJSON(`${BASE}/search/shows?q=${encodeURIComponent(q)}`, { retries: 0 });
  return (Array.isArray(j) ? j : []).map(r => r && r.show).filter(Boolean).map(normalize);
}

async function episodes(id) {
  const j = await fetchJSON(`${BASE}/shows/${id}/episodes`, { retries: 0 });
  return (Array.isArray(j) ? j : []).map(e => ({
    season: e.season, number: e.number, title: e.name,
    airdate: e.airdate, airstamp: e.airstamp, runtime: e.runtime,
    image: (e.image && e.image.medium) || null,
  }));
}

async function health() {
  const t0 = Date.now();
  const r = await search('dark');
  return { ok: r.length > 0, ms: Date.now() - t0 };
}

module.exports = { search, episodes, health, normalize };
