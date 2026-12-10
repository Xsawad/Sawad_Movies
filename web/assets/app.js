/* Sawad Movies — واجهة التطبيق
 * يعمل بوضعين: api (سيرفر المنصة) أو direct (مصادر مباشرة) كاحتياطي.
 */
"use strict";
let VERSION = "13.1";                 // يُحدَّث تلقائيًا من /api/ping (نسخة السيرفر الحقيقية)
const BUILD = "2026-12-10 · build 13";
function setVersion(v) {
  if (!v) return;
  VERSION = String(v);
  const vp = $("#vpill"); if (vp) vp.textContent = "v" + VERSION;
  const st = $("#stamp2"); if (st) st.textContent = VERSION + " · " + BUILD;
}
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const strip = s => (Array.isArray(s) ? s.join(" ") : String(s == null ? "" : s)).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const toast = m => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 2400); };

/* ---------------- state ---------------- */
const LS = {
  get(k, d) { try { const v = localStorage.getItem("cn3_" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("cn3_" + k, JSON.stringify(v)); } catch {} },
};
const S = {
  mode: "local",
  theme: LS.get("theme", "dark"),            // api | direct | local
  view: "home",
  filter: "الكل",
  query: "",
  fav: LS.get("fav", []),
  later: LS.get("later", []),
  prog: LS.get("prog", {}),
  auto: LS.get("auto", true),
  proxy: LS.get("proxy", true),
  defQ: LS.get("defq", "تلقائي"),
  token: LS.get("token", null),
  user: LS.get("user", null),
  sources: [],
};
const saveLocal = () => { LS.set("fav", S.fav); LS.set("later", S.later); LS.set("prog", S.prog); };
const REG = new Map();
const REGX = LS.get("reg", {});          // لقطة محفوظة لعناصر المصادر العربية (تبقى بعد إعادة التحميل)
const reg = it => {
  if (it && it.id) {
    REG.set(it.id, it);
    if (String(it.id).startsWith("ar:")) {
      REGX[it.id] = it;
      const keys = Object.keys(REGX);
      if (keys.length > 300) delete REGX[keys[0]];
      LS.set("reg", REGX);
    }
  }
  return it;
};
const item = id => REG.get(id) || REGX[id] || S.fav.find(x => x.id === id) || S.later.find(x => x.id === id) || null;

/* ---------------- api client ---------------- */
async function apiGet(path, { timeout = 20000 } = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(path, {
      signal: ctl.signal,
      headers: { Accept: "application/json", ...(S.token ? { Authorization: "Bearer " + S.token } : {}) },
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || ("HTTP " + r.status));
    return j;
  } finally { clearTimeout(t); }
}
async function apiPost(path, body) {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(S.token ? { Authorization: "Bearer " + S.token } : {}) },
    body: JSON.stringify(body || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ("HTTP " + r.status));
  return j;
}

/* ---------------- direct source fallback ---------------- */
const ARCH = "https://archive.org", TVM = "https://api.tvmaze.com";
const BLOCK = /(sex|nudist|exploit|xxx|porn|adult film|molester|pedophil|nazi prop)/i;
async function jget(url, ms = 18000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
const licShort = u => !u ? "مصدر مفتوح" : (/publicdomain/i.test(u) ? "ملكية عامة" : "CC");
const firstSubject = s => { const a = Array.isArray(s) ? s : String(s || "").split(";"); const g = String(a[0] || "").trim(); return g.length > 2 && g.length < 28 ? g : ""; };

async function iaSearch(q, rows = 16, page = 1) {
  const p = new URLSearchParams({ q, rows: String(rows), page: String(page), output: "json" });
  ["identifier", "title", "year", "description", "licenseurl", "subject", "creator"].forEach(f => p.append("fl[]", f));
  p.append("sort[]", "downloads desc");
  const j = await jget(ARCH + "/advancedsearch.php?" + p);
  const docs = (j.response && j.response.docs) || [];
  // لا كلاسيكي ولا أبيض وأسود: سنة 1975 فأحدث فقط
  const modern = d => { const y = parseInt(String(d.year || "").slice(0, 4), 10); return y >= 1975; };
  return docs.filter(d => modern(d) && !BLOCK.test((d.title || "") + " " + strip(d.description)))
    .map(d => reg({
      id: "ia:" + d.identifier, source: "archive", ident: d.identifier,
      title: strip(d.title) || d.identifier, type: "فيلم",
      year: d.year ? String(d.year).slice(0, 4) : "", desc: strip(d.description).slice(0, 320),
      poster: ARCH + "/services/img/" + encodeURIComponent(d.identifier),
      genre: firstSubject(d.subject), creator: strip(d.creator),
      license: licShort(d.licenseurl), playable: true,
    }));
}
const iaFileUrl = (ident, name) => ARCH + "/download/" + encodeURIComponent(ident) + "/" + String(name).split("/").map(encodeURIComponent).join("/");
function parseEp(f, ident) {
  const p = String(f.name).replace(/\.(mp4|m4v)$/i, ""); const parts = p.split("/");
  const base = parts[parts.length - 1]; const folder = parts.length > 1 ? parts[0] : "";
  let season = 1, num = null, title = base;
  const se = base.match(/s(\d{1,2})[._-]?e(\d{1,3})[._\- ]*(.*)/i);
  if (se) { season = +se[1] || 1; num = +se[2] || null; title = se[3] || base; }
  else {
    const sm = folder.match(/season\s*(\d+)/i); if (sm) season = +sm[1] || 1;
    const t = base.replace(/^.*?\s[-\u2013]\s/, "").replace(/^\d+\s*[-\u2013.]\s*/, "").trim();
    const n = (t.match(/^\s*(\d{1,3})\b/) || [])[1]; if (n) num = +n;
    title = t || base;
  }
  title = title.replace(/_+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim();
  return { season, number: num, title: (title || base).slice(0, 72), file: f.name,
    minutes: f.length ? Math.round(parseFloat(f.length) / 60) : null, url: iaFileUrl(ident, f.name) };
}
async function iaMeta(ident) {
  const j = await jget(ARCH + "/metadata/" + encodeURIComponent(ident), 22000);
  const md = j.metadata || {}, files = j.files || [];
  const vids = files.filter(f => /\.(mp4|m4v)$/i.test(f.name || ""));
  if (!vids.length) throw new Error("لا يوجد ملف MP4 لهذا العنصر");
  const mains = vids.filter(f => !/512kb/i.test(f.name)); const pool = mains.length ? mains : vids;
  const small = vids.find(f => /512kb/i.test(f.name)) || pool.slice().sort((a, b) => (+a.size || 0) - (+b.size || 0))[0];
  const episodes = pool.length >= 3
    ? pool.map(f => parseEp(f, ident)).sort((a, b) => (a.season - b.season) || ((a.number || 0) - (b.number || 0)))
    : [];
  return reg({
    id: "ia:" + ident, source: "archive", ident,
    title: strip(md.title) || ident, desc: strip(md.description).slice(0, 900),
    year: md.year ? String(md.year).slice(0, 4) : "", creator: strip(md.creator),
    license: licShort(md.licenseurl), poster: ARCH + "/services/img/" + encodeURIComponent(ident),
    minutes: small.length ? Math.round(parseFloat(small.length) / 60) : null,
    type: episodes.length ? "مسلسل" : "فيلم", playable: true,
    videoUrl: iaFileUrl(ident, small.name), episodes,
    fileSize: small.size ? Math.round((+small.size) / 1048576) + " م.ب" : "",
    page: ARCH + "/details/" + encodeURIComponent(ident),
  });
}
async function tvSearch(q) {
  const j = await jget(TVM + "/search/shows?q=" + encodeURIComponent(q));
  return (Array.isArray(j) ? j : []).map(r => r && r.show).filter(Boolean).map(s => reg({
    id: "tv:" + s.id, source: "tvmaze", tvId: s.id, title: s.name, type: "مسلسل",
    year: (s.premiered || "").slice(0, 4), desc: strip(s.summary).slice(0, 320),
    poster: (s.image && (s.image.medium || s.image.original)) || null,
    genre: (s.genres || [])[0] || "", minutes: s.runtime || null,
    rating: (s.rating && s.rating.average) || null, playable: false, license: "بيانات فقط",
  }));
}
async function tvEpisodes(id) {
  const j = await jget(TVM + "/shows/" + id + "/episodes");
  return (Array.isArray(j) ? j : []).map(e => ({
    season: e.season, number: e.number, title: e.name, airdate: e.airdate,
    runtime: e.runtime, image: (e.image && e.image.medium) || null,
  }));
}

/* ---------------- local fallback catalog ---------------- */
const GV = "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/";
const LOCAL = [
  { id: "loc:bbb", title: "Big Buck Bunny", year: "2008", minutes: 10, genre: "أنيميشن", type: "فيلم", license: "CC BY", desc: "أرنب ضخم لطيف ينتقم من ثلاثة قوارض. فيلم مفتوح من Blender.", src: GV + "BigBuckBunny.mp4" },
  { id: "loc:sintel", title: "Sintel", year: "2010", minutes: 15, genre: "خيال", type: "فيلم", license: "CC BY", desc: "فتاة تبحث عن تنينها الصغير عبر أرض قاسية.", src: GV + "Sintel.mp4" },
  { id: "loc:tears", title: "Tears of Steel", year: "2012", minutes: 12, genre: "خيال علمي", type: "فيلم", license: "CC BY", desc: "أمستردام المستقبل: محاولة لمنع كارثة روبوتات.", src: GV + "TearsOfSteel.mp4" },
  { id: "loc:elephants", title: "Elephants Dream", year: "2006", minutes: 11, genre: "خيال", type: "فيلم", license: "CC BY", desc: "رجلان داخل آلة عملاقة غريبة.", src: GV + "ElephantsDream.mp4" },
].map(x => reg({ ...x, source: "local", playable: true, videoUrl: x.src, poster: null }));

/* ---------------- data layer ---------------- */
const HOME_DEFS = [
  { key: "curated", title: "تعمل الآن — مُتحقَّق منها ✓", q: null, n: 5 },
  { key: "features", title: "أفلام حديثة", q: "collection:feature_films AND mediatype:movies AND year:[1975 TO 2026]", n: 16 },
  { key: "cartoons", title: "رسوم متحركة", q: "collection:(animationandcartoons OR more_animation) AND mediatype:movies AND year:[1975 TO 2026]", n: 14 },
  { key: "tv", title: "مسلسلات", q: "collection:classic_tv AND mediatype:movies AND year:[1975 TO 2026]", n: 14 },
  { key: "docs", title: "وثائقيات وعلوم", q: "collection:(nasa OR computerchronicles) AND mediatype:movies AND year:[1975 TO 2026]", n: 14 },
];

async function fetchHome() {
  if (S.mode === "api") {
    const j = await apiGet("/api/home", { timeout: 45000 });
    (j.rows || []).forEach(r => (r.items || []).forEach(reg));
    return j.rows || [];
  }
  return Promise.all(HOME_DEFS.map(async d => {
    if (!d.q) return { key: d.key, title: d.title, note: "مُتحقَّق ✓", items: [] };
    try { return { key: d.key, title: d.title, note: "أرشيف الإنترنت", items: await iaSearch(d.q, d.n) }; }
    catch (e) { return { key: d.key, title: d.title, note: "", items: [], error: e.message }; }
  }));
}

async function fetchSearch(q) {
  if (S.mode === "api") {
    const j = await apiGet("/api/search?q=" + encodeURIComponent(q));
    (j.items || []).forEach(reg);
    return j.items || [];
  }
  const [a, b] = await Promise.allSettled([
    iaSearch(`(title:(${JSON.stringify(q)}) OR ${JSON.stringify(q)}) AND mediatype:movies`, 20),
    tvSearch(q),
  ]);
  return [].concat(a.status === "fulfilled" ? a.value : [], b.status === "fulfilled" ? b.value : []);
}

async function fetchItem(id) {
  const cached = REG.get(id);
  if (cached && (cached.source === "tv" || cached.source === "tvmaze" || cached.episodes || cached.videoUrl)) return cached;
  if (S.mode === "api") {
    const j = await apiGet("/api/items/" + encodeURIComponent(id), { timeout: 30000 });
    return reg(j.item);
  }
  if (id.startsWith("ia:")) return iaMeta(id.slice(3));
  return cached;
}

/* ---------------- theme ---------------- */
function applyTheme(t) {
  S.theme = t; LS.set("theme", t);
  document.documentElement.setAttribute("data-theme", t);
  const b = $("#themeBtn"); if (b) b.classList.toggle("on", t === "light");
}
applyTheme(S.theme);

/* ---------------- cards & rows ---------------- */
const GRAD = ["#2f7a56", "#7a4a2f", "#2f5c7a", "#5c4a7a", "#7a5c2f", "#4a7a2f", "#7a2f5c"];
const gradFor = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return GRAD[h % GRAD.length]; };
function posterSrc(url) {
  if (!url) return "";
  if (S.mode === "api" && /^https?:/i.test(url)) return "/api/img?u=" + encodeURIComponent(url);
  return url;
}
function posterHTML(it) {
  const g = gradFor(it.id || it.title);
  const src = posterSrc(it.poster);
  return `<div class="art" style="background:radial-gradient(120% 80% at 70% 15%,${g},transparent 62%),linear-gradient(165deg,${g}55,#0a0a0d 78%)"></div>` +
    (src ? `<img src="${esc(src)}" alt="" loading="lazy" onerror="this.style.display='none'">` : "");
}
function card(it) {
  const c = el("div", "card");
  const p = S.prog[it.id];
  const pct = p && p.pct > 2 && p.pct < 97 ? Math.round(p.pct) : 0;

  c.innerHTML = `
    <div class="poster">
      ${posterHTML(it)}
      <div class="shade"></div>
      <span class="badge type ${it.type === "مسلسل" ? "series" : ""}">${esc(it.type || "فيلم")}</span>
      <span class="badge dur">${it.minutes ? it.minutes + " د" : esc(it.year || "")}</span>
      ${it.rating ? `<span class="badge rate">★ ${it.rating}</span>` : ""}
      <div class="playdot"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></div>
      <div class="ptitle">${esc(it.title)}<span>${it._epLabel ? `<b class="epnote">${esc(it._epLabel)}</b>` : `${esc(it.year || "")}${it.genre ? " · " + esc(it.genre) : ""}`}</span></div>
      ${pct ? `<div class="pbar"><i style="width:${pct}%"></i></div>` : ""}
    </div>`;
  c.addEventListener("click", () => openDetail(it.id));
  return c;
}
const skelCard = () => el("div", "skelcard", "<div class='poster skel'></div><div class='l'></div>");
function rowNode(title, note, onMore) {
  const w = el("div", "row");
  w.innerHTML = `<div class="rowhead"><h2>${esc(title)}</h2>
    <span class="more">${esc(note || "")}${onMore ? ' <button class="chip" style="padding:5px 11px;font-size:11px">عرض الكل ›</button>' : ""}</span></div>`;
  const tr = el("div", "track"); w.appendChild(tr);
  if (onMore) { const b = w.querySelector(".rowhead .chip"); if (b) b.addEventListener("click", onMore); }
  return { node: w, track: tr };
}
function fillTrack(track, items) {
  track.innerHTML = "";
  if (!items.length) { track.innerHTML = `<div class="empty" style="padding:18px 6px">لا عناصر</div>`; return; }
  items.forEach(it => track.appendChild(card(it)));
}

/* ---------------- home ---------------- */
const HERO = { slides: [], i: 0, timer: null };

function heroSlideHTML(it, idx) {
  const rate = it.rating ? `<span class="rate">★ ${esc(it.rating)}</span>` : "";
  const meta = [it.year, it.genre, it.type, it.minutes ? it.minutes + " د" : null]
    .filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('<span class="dot"></span>');
  const bg = posterSrc(it.backdrop || it.poster);
  const primary = it.playable
    ? `<button class="btn primary" data-act="play">▶ شاهد الآن</button><button class="btn ghost" data-act="info">التفاصيل</button>`
    : `<button class="btn primary" data-act="info">▶ التفاصيل</button><button class="btn ghost" data-act="fav">♡ المفضلة</button>`;
  return `<div class="slide${idx === 0 ? " on" : ""}" data-i="${idx}">
    <div class="backdrop">${bg ? `<img src="${esc(bg)}" alt="" ${idx ? 'loading="lazy"' : ""} onerror="this.remove()">` : ""}</div>
    <div class="veil"></div>
    <div class="inner">
      <span class="tagline">${it.source === "tmdb" ? "مميز · TMDB" : "مصادر مفتوحة"}</span>
      <h1>${esc(it.title)}</h1>
      <div class="meta">${rate}${rate ? '<span class="dot"></span>' : ""}${meta}</div>
      <p>${esc(it.desc || "")}</p>
      <div class="btnrow">${primary}</div>
    </div>
  </div>`;
}

function renderHero(items) {
  if (!items || !items.length) return;
  items.forEach(reg);
  HERO.slides = items; HERO.i = 0;
  const wrap = $("#heroSlides");
  wrap.innerHTML = items.map(heroSlideHTML).join("");
  const dots = $("#heroDots"); dots.innerHTML = "";
  items.forEach((_, i) => {
    const b = el("button", i === 0 ? "on" : "");
    b.setAttribute("aria-label", "شريحة " + (i + 1));
    b.addEventListener("click", () => goSlide(i, true));
    dots.appendChild(b);
  });
  wrap.querySelectorAll(".slide").forEach(sl => {
    const it = items[+sl.dataset.i];
    const playBtn = sl.querySelector('[data-act="play"]');
    if (playBtn) playBtn.addEventListener("click", () => startPlay(it));
    const infoBtn = sl.querySelector('[data-act="info"]');
    if (infoBtn) infoBtn.addEventListener("click", () => openDetail(it.id));
    const favBtn = sl.querySelector('[data-act="fav"]');
    if (favBtn) favBtn.addEventListener("click", () => toggleFav(it));
  });
  bindSwipe(); startAuto();
}

function goSlide(n, manual) {
  if (!HERO.slides.length) return;
  HERO.i = (n + HERO.slides.length) % HERO.slides.length;
  $$("#heroSlides .slide").forEach((s, i) => s.classList.toggle("on", i === HERO.i));
  $$("#heroDots button").forEach((d, i) => d.classList.toggle("on", i === HERO.i));
  if (manual) startAuto();
}

function startAuto() {
  clearInterval(HERO.timer);
  if (HERO.slides.length < 2) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  HERO.timer = setInterval(() => goSlide(HERO.i + 1), 7000);
}

function bindSwipe() {
  const hero = $("#hero");
  if (!hero || hero._bound) return;
  hero._bound = true;
  let x0 = null;
  hero.addEventListener("pointerdown", e => { x0 = e.clientX; clearInterval(HERO.timer); });
  hero.addEventListener("pointerup", e => {
    if (x0 == null) return;
    const dx = e.clientX - x0; x0 = null;
    if (Math.abs(dx) > 45) goSlide(HERO.i + (dx > 0 ? -1 : 1), true);
    else startAuto();
  });
  hero.addEventListener("pointercancel", () => { x0 = null; startAuto(); });
  hero.addEventListener("mouseenter", () => clearInterval(HERO.timer));
  hero.addEventListener("mouseleave", startAuto);
}

async function renderHome() {
  const box = $("#rows"); box.innerHTML = "";

  // 1) الهيرو السينمائي
  let featured = null;
  if (S.mode === "api") {
    try { featured = await apiGet("/api/featured", { timeout: 40000 }); } catch (e) { featured = null; }
  }
  if (featured && featured.hero && featured.hero.length) {
    renderHero(featured.hero);
  } else {
    renderHero(LOCAL.slice(0, 3).map(x => ({ ...x, backdrop: x.poster, rating: null })));
  }

  // 2) صفوف مميزة ديناميكية (Trending / Popular / Top Rated ...)
  const modern = !!(featured && featured.configured);
  if (featured && featured.rows && featured.rows.length) {
    featured.rows.forEach(rw => {
      if (!rw.items || !rw.items.length) return;
      rw.items.forEach(reg);          // بلا هذا التسجيل لا تُفتح بطاقة العمل (openDetail يبحث في REG)
      const r = rowNode(rw.title, "TMDB", () => openBrowse("tm:" + rw.key, rw.title));
      fillTrack(r.track, rw.items);
      box.appendChild(r.node);
    });
  }

  const cont = historyEntries()
    .filter(e => e.p.pct > 2 && e.p.pct < 97)
    .map(e => {
      const it = item(e.key.split("|")[0]) || (e.p.it ? reg(e.p.it) : null);
      if (!it) return null;
      return { ...it, _epLabel: epLabel(e.p.ep), _resume: e };
    }).filter(Boolean).slice(0, 12);
  if (cont.length) { const r = rowNode("متابعة المشاهدة", ""); fillTrack(r.track, cont); box.appendChild(r.node); }

  // 3) كتالوج الأنمي (AniList — بلا مفتاح)
  let animeAnchor = null;
  if (S.mode === "api") {
    const animeRow = rowNode("أنمي", "محدّث");
    for (let i = 0; i < 6; i++) animeRow.track.appendChild(skelCard());
    box.appendChild(animeRow.node);
    animeAnchor = animeRow.node;
    apiGet("/api/anime", { timeout: 30000 }).then(j => {
      const rowsA = (j.rows || []).filter(r => (r.items || []).length);
      if (!rowsA.length) { animeRow.node.remove(); return; }
      animeRow.node.remove();
      // نضع صفوف الأنمي بعد آخر صف (أفلام ← مسلسلات ← أنمي)
      const rowsNow = [...box.querySelectorAll(":scope > .row")];
      let after = rowsNow.length ? rowsNow[rowsNow.length - 1].node || rowsNow[rowsNow.length - 1] : null;
      rowsA.forEach(r => {
        r.items.forEach(reg);
        const rn = rowNode(r.title, "أنمي");
        fillTrack(rn.track, r.items);
        if (after && after.parentNode === box) { box.insertBefore(rn.node, after.nextSibling); after = rn.node; }
        else { box.appendChild(rn.node); after = rn.node; }
      });
    }).catch(() => animeRow.node.remove());
  }

  // صفوف الأرشيف الكلاسيكي وTVMaze: تُعرض فقط إذا لم يكن TMDB مفعّلًا
  // (مع TMDB تكون الرئيسية حديثة بالكامل: أفلام/مسلسلات/عربي/أنمي)
  if (!modern) {
  const placeholders = HOME_DEFS.map(def => {
    const r = rowNode(def.title, "أرشيف الإنترنت", () => openBrowse(def.key, def.title));
    for (let i = 0; i < 6; i++) r.track.appendChild(skelCard());
    box.appendChild(r.node);
    return { def, r };
  });

  try {
    const rows = await fetchHome();
    placeholders.forEach(({ def, r }) => {
      const row = rows.find(x => x.key === def.key) || rows.find(x => x.title === def.title);
      if (!row) { r.node.remove(); return; }
      if (!(row.items || []).length && !row.error) { r.node.remove(); return; }
      if (row.error && !row.items.length) {
        r.track.innerHTML = `<div class="errbox" style="margin:0 6px">تعذّر تحميل هذا الصف: ${esc(row.error)}</div>`;
        return;
      }
      fillTrack(r.track, row.items || []);
    });
  } catch (e) {
    placeholders.forEach(({ r }) => {
      r.track.innerHTML = `<div class="errbox" style="margin:0 6px">تعذّر الاتصال بالمصادر — تحقق من الشبكة أو شغّل السيرفر</div>`;
    });
  }
  }

  // مسلسلات TVMaze (تعمل عبر السيرفر دائمًا؛ مباشرة قد تحجبها CORS)
  if (!modern) {
  const tv = rowNode("مسلسلات حديثة", "TVMaze");
  for (let i = 0; i < 6; i++) tv.track.appendChild(skelCard());
  box.appendChild(tv.node);
  const names = ["Severance", "The Last of Us", "Dark", "Chernobyl", "The Bear"];
  try {
    let shows = [];
    if (S.mode === "api") {
      const lists = await Promise.all(names.map(n => apiGet("/api/search?q=" + encodeURIComponent(n)).then(j => (j.items || []).filter(i => i.type === "مسلسل")[0]).catch(() => null)));
      shows = lists.filter(Boolean).map(reg);
    } else {
      const lists = await Promise.all(names.map(n => tvSearch(n).catch(() => [])));
      shows = lists.map(l => l[0]).filter(Boolean);
    }
    if (shows.length) fillTrack(tv.track, shows); else tv.node.remove();
  } catch { tv.node.remove(); }
  }

  const loc = rowNode("محتوى مفتوح يعمل دائمًا", "بلا إنترنت");
  fillTrack(loc.track, LOCAL); box.appendChild(loc.node);

  const f = el("footer");
  f.innerHTML = `<div><b>Sawad Movies</b> — أفلام ومسلسلات</div>
    <div>تطوير <b><bdi>Hasan Ali Al-Rakabi</bdi></b> · <span style="color:var(--gold)">Sawad</span></div>
    <div style="display:flex;gap:10px;justify-content:center;margin:8px 0">
      <a href="https://instagram.com/qgq.t" target="_blank" rel="noopener">إنستغرام <span dir="ltr">@qgq.t</span></a><span>·</span>
      <a href="https://t.me/B_Q_5" target="_blank" rel="noopener">تلجرام <span dir="ltr">@B_Q_5</span></a>
    </div>
    <div>الكتالوج من <b>Internet Archive</b> · بيانات المسلسلات من <b>TVMaze</b></div>
    <div>الوضع: <b>${S.mode === "api" ? "سيرفر المنصة" : S.mode === "direct" ? "مصادر مباشرة" : "محلي"}</b> · الإصدار <b>${VERSION}</b></div>`;
  box.appendChild(f);
  const st = $("#stamp2"); if (st) st.textContent = VERSION + " · " + BUILD;
  const vp = $("#vpill"); if (vp) vp.textContent = "v" + VERSION;
}

/* ---------------- browse ---------------- */
const SORTS = [["popular", "الأكثر شعبية"], ["recent", "الأحدث"], ["rating", "الأعلى تقييمًا"], ["title", "أبجديًا"], ["oldest", "الأقدم"]];
const B = { key: "features", title: "", page: 1, sort: "popular", total: 0, pages: 1, loading: false };
let LIB_COLS = null;            // أقسام مكتبة الأفلام (تُجلب مرة واحدة)
let LIB_KEY = "features";       // آخر قسم فتحه المستخدم

async function openBrowse(key, title) {
  B.key = key; B.title = title || "تصفّح"; B.page = 1;
  if (!String(key).startsWith("tm:")) LIB_KEY = key;
  go("browse");
  $("#browseTitle").textContent = B.title;
  await renderLibChips();
  const col = LIB_COLS && LIB_COLS.find(c => c.key === key);
  if (col) { B.title = col.title; $("#browseTitle").textContent = col.title; }
  renderSortBar();
  await loadBrowse();
}

/** تبويب «المكتبة»: يفتح مكتبة الأفلام على آخر قسم استخدمه المستخدم. */
function openLibrary() {
  const col = LIB_COLS && LIB_COLS.find(c => c.key === LIB_KEY);
  return openBrowse(LIB_KEY, col ? col.title : "مكتبة الأفلام");
}

/** شريط أقسام المكتبة (عربي، كلاسيكي، صامت، كرتون، وثائقيات…) */
async function renderLibChips() {
  const box = $("#libChips");
  if (!box) return;
  if (!LIB_COLS) {
    box.innerHTML = '<span class="lbl" style="font-size:11.5px;color:var(--muted);padding:4px 2px">تحميل الأقسام…</span>';
    try {
      const d = await apiGet("/api/collections", { timeout: 20000 });
      LIB_COLS = d.collections || [];          // أرشيف + قوائم TMDB (إن كان المفتاح مفعّلًا)
    } catch { LIB_COLS = []; }
  }
  box.innerHTML = "";
  if (!LIB_COLS.length) return;
  const archive = LIB_COLS.filter(c => !String(c.key).startsWith("tm:"));
  const modern = LIB_COLS.filter(c => String(c.key).startsWith("tm:"));
  const addChips = list => list.forEach(c => {
    const b = el("button", "chip" + (c.key === B.key ? " on" : ""), c.title);
    b.addEventListener("click", () => openBrowse(c.key, c.title));
    box.appendChild(b);
  });
  addChips(archive);
  if (modern.length) {                       // مجموعة ثانية: كتالوج TMDB الحديث (مطويّة افتراضيًا)
    const opened = String(B.key).startsWith("tm:");
    const wrap = el("span");
    wrap.style.cssText = "display:" + (opened ? "contents" : "none");
    const btn = el("button", "chip" + (opened ? " on" : ""), `حديث ${modern.length} ${opened ? "▴" : "▾"}`);
    btn.style.cssText = "background:transparent;border-style:dashed";
    btn.addEventListener("click", () => {
      const show = wrap.style.display === "none";
      wrap.style.display = show ? "contents" : "none";
      btn.classList.toggle("on", show);
      btn.textContent = `حديث ${modern.length} ${show ? "▴" : "▾"}`;
    });
    box.appendChild(btn);
    modern.forEach(c => {
      const b = el("button", "chip" + (c.key === B.key ? " on" : ""), c.title);
      b.addEventListener("click", () => openBrowse(c.key, c.title));
      wrap.appendChild(b);
    });
    box.appendChild(wrap);
  }
}
function renderSortBar() {
  const bar = $("#sortBar"); bar.innerHTML = '<span class="lbl">الترتيب:</span>';
  SORTS.forEach(([k, label]) => {
    const b = el("button", "chip" + (B.sort === k ? " on" : ""), label);
    b.addEventListener("click", () => { B.sort = k; B.page = 1; renderSortBar(); loadBrowse(); });
    bar.appendChild(b);
  });
}
async function loadBrowse() {
  if (B.loading) return;
  B.loading = true;
  const grid = $("#browseGrid"); grid.innerHTML = "";
  for (let i = 0; i < 12; i++) grid.appendChild(skelCard());
  $("#pager").innerHTML = "";
  try {
    let data;
    if (S.mode === "api") {
      data = await apiGet(`/api/browse?c=${encodeURIComponent(B.key)}&page=${B.page}&sort=${B.sort}`, { timeout: 45000 });
      (data.items || []).forEach(reg);
    } else {
      if (String(B.key).startsWith("tm:")) throw new Error("التصفّح الحديث يعمل عبر السيرفر فقط (شغّل المنصة بوضع API)");
      const col = HOME_DEFS.find(d => d.key === B.key) || HOME_DEFS[0];
      const items = await iaSearch(col.q, 24, B.page);
      data = { items, total: 999, pages: 40, title: col.title };
    }
    B.total = data.total || 0; B.pages = data.pages || 1;
    grid.innerHTML = "";
    (data.items || []).forEach(it => grid.appendChild(card(it)));
    $("#browseMeta").textContent = `${B.total.toLocaleString("ar")} عمل · صفحة ${B.page} من ${B.pages}`;
    renderPager();
  } catch (e) {
    grid.innerHTML = `<div class="errbox" style="grid-column:1/-1">تعذّر التحميل: ${esc(e.message)}
      <button class="btn ghost" style="padding:6px 12px;font-size:11.5px" id="bRetry">إعادة</button></div>`;
    const r = $("#bRetry"); if (r) r.addEventListener("click", loadBrowse);
  } finally { B.loading = false; }
}
function renderPager() {
  const p = $("#pager"); p.innerHTML = "";
  const mk = (label, page, on, disabled) => {
    const b = el("button", on ? "on" : "", label);
    if (disabled) b.disabled = true;
    else b.addEventListener("click", () => { B.page = page; loadBrowse(); window.scrollTo(0, 0); });
    p.appendChild(b);
  };
  mk("‹", Math.max(1, B.page - 1), false, B.page === 1);
  const around = [1, B.page - 2, B.page - 1, B.page, B.page + 1, B.page + 2, B.pages]
    .filter((n, i, a) => n >= 1 && n <= B.pages && a.indexOf(n) === i).sort((a, b) => a - b);
  let prev = 0;
  around.forEach(n => {
    if (prev && n - prev > 1) p.appendChild(el("span", "info", "…"));
    mk(String(n), n, n === B.page, false);
    prev = n;
  });
  mk("›", Math.min(B.pages, B.page + 1), false, B.page >= B.pages);
  p.appendChild(el("div", "info", `${B.total.toLocaleString("ar")} نتيجة`));
}

/* ---------------- search ---------------- */
const FILTERS = ["الكل", "فيلم", "مسلسل", "أنمي"];
function renderChips() {
  const c = $("#chips"); c.innerHTML = "";
  FILTERS.forEach(f => {
    const b = el("button", "chip" + (S.filter === f ? " on" : ""), f);
    b.addEventListener("click", () => { S.filter = f; renderChips(); renderSearch(); });
    c.appendChild(b);
  });
}
let searchSeq = 0, searchTimer = null;
async function renderSearch() {
  renderChips();
  const g = $("#results"), noRes = $("#noRes");
  const q = S.query.trim();
  if (q.length < 2) {
    g.innerHTML = "";
    noRes.classList.remove("hide");
    noRes.innerHTML = "<b>اكتب حرفين على الأقل</b>البحث يعمل بالإنجليزية على الأرشيف وTVMaze";
    return;
  }
  noRes.classList.add("hide");
  g.innerHTML = "";
  for (let i = 0; i < 8; i++) g.appendChild(skelCard());
  const seq = ++searchSeq;
  try {
    const list = await fetchSearch(q);
    if (seq !== searchSeq) return;
    const f = list.filter(it => S.filter === "الكل" || it.type === S.filter);
    g.innerHTML = "";
    f.forEach(it => g.appendChild(card(it)));
    noRes.classList.toggle("hide", f.length > 0);
  } catch (e) {
    if (seq !== searchSeq) return;
    g.innerHTML = `<div class="errbox">تعذّر البحث: ${esc(e.message)}</div>`;
  }
}

/* ---------------- library ---------------- */
function renderLibrary() {
  const box = $("#libRows"); box.innerHTML = "";
  const cont = historyEntries().filter(e => e.p.pct > 2 && e.p.pct < 97)
    .map(e => {
      const it = item(e.key.split("|")[0]) || (e.p.it ? reg(e.p.it) : null);
      return it ? { ...it, _epLabel: epLabel(e.p.ep), _resume: e } : null;
    }).filter(Boolean).slice(0, 12);
  const parts = [["متابعة المشاهدة", cont], ["المفضلة", S.fav], ["المشاهدة لاحقًا", S.later]].filter(([, a]) => a.length);
  if (!parts.length) {
    box.innerHTML = `<div class="empty"><b>مكتبتك فاضية</b>افتح أي عمل واضغط «المفضلة» أو «لاحقًا»${S.user ? "" : " — وسجّل الدخول لتُزامنها"}</div>`;
    return;
  }
  parts.forEach(([t, arr]) => { const r = rowNode(t, ""); fillTrack(r.track, arr); box.appendChild(r.node); });
}

/* ---------------- sections ---------------- */
const SEC = { type: "all", genre: "", page: 1, loading: false, title: "" };
const TYPES = [["all", "الكل"], ["movie", "أفلام"], ["tv", "مسلسلات"], ["anime", "أنمي"]];
const GENRES = [
  ["", "كل التصنيفات"], ["action", "أكشن"], ["romance", "رومانسية"], ["crime", "تحقيق وجرائم"],
  ["drama", "دراما"], ["comedy", "كوميديا"], ["horror", "رعب"], ["scifi", "خيال علمي"],
  ["thriller", "إثارة"], ["adventure", "مغامرة"], ["fantasy", "خيال"], ["animation", "أنيميشن"],
  ["documentary", "وثائقي"], ["family", "عائلي"], ["history", "تاريخي"], ["war", "حرب"],
];
function renderSections() {
  const tc = $("#typeChips"); if (!tc) return;
  tc.innerHTML = "";
  TYPES.forEach(([id, label]) => {
    const b = el("button", "chip" + (SEC.type === id ? " on" : ""), label);
    b.addEventListener("click", () => { SEC.type = id; SEC.page = 1; renderSections(); });
    tc.appendChild(b);
  });
  const gg = $("#genreGrid"); gg.innerHTML = "";
  GENRES.forEach(([id, label]) => {
    const b = el("button", SEC.genre === id ? "on" : "", label);
    b.addEventListener("click", () => {
      SEC.genre = id; SEC.page = 1;
      gg.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
      loadSections(true);
    });
    gg.appendChild(b);
  });
  loadSections(true);
}
async function loadSections(reset) {
  const grid = $("#sectionGrid"), pager = $("#sectionPager");
  if (!grid || SEC.loading) return;
  SEC.loading = true;
  if (reset) { SEC.page = 1; grid.innerHTML = ""; for (let i = 0; i < 10; i++) grid.appendChild(skelCard()); }
  pager.innerHTML = "";
  try {
    const q = `type=${SEC.type}&genre=${SEC.genre}&page=${SEC.page}`;
    const j = await apiGet("/api/sections?" + q, { timeout: 40000 });
    const items = j.items || [];
    if (reset) grid.innerHTML = "";
    items.forEach(it => { reg(it); grid.appendChild(card(it)); });
    grid.parentNode.querySelectorAll(".sectinfo").forEach(n => n.remove());
    const info = el("div", "sectinfo",
      `${esc(j.genre || "الكل")} · ${items.length} نتيجة` +
      (j.counts ? ` (أفلام ${j.counts.movies} · مسلسلات ${j.counts.tv} · أنمي ${j.counts.anime})` : ""));
    grid.parentNode.insertBefore(info, grid);
    if (items.length) {
      const more = el("button", "", "تحميل المزيد");
      more.addEventListener("click", () => { SEC.page++; loadSections(false); });
      pager.appendChild(more);
    }
  } catch (e) {
    grid.innerHTML = `<div class="errbox" style="grid-column:1/-1">${esc(e.message)}
      <button class="btn ghost" style="padding:6px 12px;font-size:11.5px" id="secRetry">إعادة</button></div>`;
    const r = $("#secRetry"); if (r) r.addEventListener("click", () => loadSections(true));
  } finally { SEC.loading = false; }
}

/* ---------------- history ---------------- */
function renderHistory() {
  const box = $("#histList"); if (!box) return;
  const list = historyEntries();
  if (!list.length) {
    box.innerHTML = `<div class="empty"><b>السجل فاضي</b>أي عمل تبدأه يظهر هنا ويكمل من نفس الثانية</div>`;
    return;
  }
  box.innerHTML = list.map(({ key, p }, i) => {
    const it = item(key.split("|")[0]) || (p.it ? reg(p.it) : null) || { title: "عمل", id: key };
    const pct = Math.min(100, Math.round(p.pct || 0));
    const left = Math.max(0, Math.round((p.dur || 0) - (p.t || 0)));
    const leftTxt = left > 60 ? `${Math.floor(left / 60)} د متبقية` : `${left} ث متبقية`;
    const date = new Date(p.at).toLocaleDateString("ar");
    return `<div class="hitem" data-i="${i}">
      <div class="hp">${it.poster ? `<img src="${esc(posterSrc(it.poster))}" alt="" loading="lazy" onerror="this.style.display='none'">` : ""}</div>
      <div class="hb">
        <b>${esc(it.title)}</b>
        <span>${p.ep ? esc(epLabel(p.ep)) + " · " : ""}${pct}% · ${leftTxt} · ${date}</span>
        <div class="hprog"><i style="width:${pct}%"></i></div>
      </div>
      <div class="ha">
        <button data-resume="${i}">${pct >= 97 ? "من جديد" : "متابعة"}</button>
        <button class="ghosty" data-drop="${i}">حذف</button>
      </div>
    </div>`;
  }).join("");

  box.querySelectorAll("[data-resume]").forEach(b => b.addEventListener("click", async () => {
    const e = list[+b.dataset.resume];
    const it = item(e.key.split("|")[0]) || (e.p.it ? reg(e.p.it) : null);
    if (!it) return toast("العمل غير متاح");
    await startPlay(it, e.p.ep);
  }));
  box.querySelectorAll("[data-drop]").forEach(b => b.addEventListener("click", () => {
    const e = list[+b.dataset.drop];
    delete S.prog[e.key]; saveLocal();
    if (S.user) apiPost("/api/me/progress", { key: e.key, t: 0, pct: 0 }).catch(() => {});
    renderHistory();
  }));
}

/* ---------------- sources ---------------- */
function renderSources() {
  const box = $("#srcList"); box.innerHTML = "";
  const list = S.sources.length ? S.sources : [
    { id: "archive", name: "Internet Archive", short: "IA", desc: "أفلام ومسلسلات ملكية عامة مع ملفات MP4 جاهزة.", playable: true },
    { id: "tvmaze", name: "TVMaze", short: "TV", desc: "بيانات المسلسلات والحلقات وتواريخ البث.", playable: false },
  ];
  list.forEach(s => {
    const n = el("div", "srcrow");
    n.innerHTML = `<div class="ic">${esc(s.short || s.name.slice(0, 2).toUpperCase())}</div>
      <div class="tx"><b>${esc(s.name)}</b><span>${esc(s.desc)}</span>
        <span style="margin-top:6px"><i class="dot chk" id="d_${esc(s.id)}"></i><span id="t_${esc(s.id)}">جارٍ التحقق…</span></span></div>
      <button class="btn ghost" style="padding:8px 12px;font-size:11.5px" data-src="${esc(s.id)}">تحقّق</button>`;
    box.appendChild(n);
  });
  box.querySelectorAll("[data-src]").forEach(b => b.addEventListener("click", () => checkSource(b.dataset.src)));
  if (S.mode === "api") checkAllViaHealth();
  else list.forEach(s => checkSource(s.id));
}
async function checkAllViaHealth() {
  try {
    const h = await apiGet("/api/health", { timeout: 25000 });
    Object.entries(h.sources || {}).forEach(([k, v]) => {
      const d = $("#d_" + k), t = $("#t_" + k);
      if (!d) return;
      d.className = "dot " + (v.ok ? "on" : "off");
      t.textContent = v.ok ? `متصل · ${v.ms} مللي ثانية` : "غير متاح";
    });
    // المصادر العربية لها فحص مستقل (قد يستغرق ثوانٍ)
    try {
      const a = await apiGet("/api/ar/health", { timeout: 25000 });
      Object.entries(a.sources || {}).forEach(([k, v]) => {
        const d = $("#d_" + k), t = $("#t_" + k);
        if (!d) return;
        d.className = "dot " + (v.ok ? "on" : "off");
        t.textContent = v.ok ? `متصل · ${v.ms} مللي ثانية` : "غير متاح" + (v.error ? ": " + v.error : "");
      });
    } catch {}
  } catch { toast("تعذّر الوصول للسيرفر"); }
}
async function checkSource(id) {
  const d = $("#d_" + id), t = $("#t_" + id);
  if (!d) return;
  d.className = "dot chk"; t.textContent = "جارٍ التحقق…";
  const t0 = performance.now();
  try {
    if (S.mode === "api") return checkAllViaHealth();
    if (id === "archive") { const r = await iaSearch("collection:feature_films AND mediatype:movies", 1); }
    else { const r = await tvSearch("dark"); if (!r.length) throw new Error("استجابة فارغة"); }
    d.className = "dot on";
    t.textContent = "متصل · " + Math.round(performance.now() - t0) + " مللي ثانية";
  } catch (e) {
    d.className = "dot off";
    t.textContent = "غير متاح: " + (e.message || "خطأ شبكة");
  }
}

/* ---------------- detail ---------------- */
let current = null;
async function openDetail(id) {
  const it = item(id);
  if (!it) return;
  // عناصر المصادر العربية تُشغَّل بمشغّلها الخاص بدل صفحة التفاصيل
  if (String(id).startsWith("ar:")) return openArPlay(it);
  current = it; go("detail");
  renderDetailShell(it);
  fillSocial(it);
  fillSimilar(it);
  try {
    const full = await fetchItem(id);
    if (full && full.id === id) { current = full; renderDetailShell(full); fillEpisodes(full); fillSocial(full); fillSimilar(full); }
  } catch (e) {
    const info = $("#dinfo");
    if (info) info.innerHTML += `<div><span>الحالة</span><span style="color:#ffb0b0">${esc(e.message)}</span></div>`;
    const btn = $("#dplay");
    if (btn) { btn.disabled = true; btn.textContent = "لا يوجد فيديو متاح"; }
  }
}
function renderDetailShell(it) {
  const isFav = S.fav.some(x => x.id === it.id), isLat = S.later.some(x => x.id === it.id);
  const p = S.prog[it.id];
  const trailerUrl = it.trailer && it.trailer.url ? it.trailer.url : "";
  const d = $("#detail");
  d.innerHTML = `
    <div class="dback">${it.poster ? `<img src="${esc(posterSrc(it.poster))}" alt="" onerror="this.style.display='none'">` : ""}
      <div class="fade"></div>
      <div class="top"><button class="iconbtn" id="dback"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 6l6 6-6 6"/></svg></button></div>
    </div>
    <div class="dbody">
      <div class="dtop">
        <div class="dposter">${it.poster ? `<img src="${esc(posterSrc(it.poster))}" alt="" onerror="this.style.display='none'">` : ""}</div>
        <div class="dmeta">
          <h1>${esc(it.title)}</h1>
          <div class="sub">
            <span class="pill">${esc(it.type || "فيلم")}</span>
            ${it.year ? `<span class="pill">${esc(it.year)}</span>` : ""}
            ${it.minutes ? `<span class="pill">${it.minutes} دقيقة</span>` : ""}
            ${it.license ? `<span class="pill gold">${esc(it.license)}</span>` : ""}
            ${it.rating ? `<span class="pill ok">★ ${it.rating}</span>` : ""}
          </div>
        </div>
      </div>
      <div class="dactions">
        ${it.playable
          ? `<button class="btn primary" id="dplay">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          ${p && p.pct > 2 && p.pct < 97 ? "متابعة من " + fmt(p.t) : "تشغيل"}
        </button>`
          : (trailerUrl
            ? `<button class="btn primary" id="dtrailer">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          الإعلان الرسمي
        </button>`
            : `<button class="btn primary" id="dplay" disabled>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          لا يوجد فيديو من هذا المصدر
        </button>`)}
        ${it.playable ? "" : `<button class="btn ghost small" id="dfind">🔍 ابحث في الأرشيف</button>`}
        <button class="btn ghost small" id="dfav">${isFav ? "♥" : "♡"} المفضلة</button>
        <button class="btn ghost small" id="dlat">${isLat ? "✓" : "+"} لاحقًا</button>
      </div>
      <p style="color:#b9c0cc;font-size:13.5px;margin:14px 0 0">${esc(it.desc || "لا يوجد وصف.")}</p>
      <div class="dinfo" id="dinfo">${infoHTML(it)}</div>
      <div id="dextra"></div>
      <div id="dsimilar"></div>
      <div id="dsocial"></div>
      <div style="height:16px"></div>
    </div>`;
  $("#dback").addEventListener("click", () => go("home"));
  const dp = $("#dplay"); if (dp) dp.addEventListener("click", () => startPlay(current || it));
  const dt = $("#dtrailer");
  if (dt) dt.addEventListener("click", () => window.open(trailerUrl, "_blank", "noopener"));
  const dfind = $("#dfind");
  if (dfind) dfind.addEventListener("click", () => {
    S.query = it.title; $("#q").value = it.title; go("search"); renderSearch();
  });
  $("#dfav").addEventListener("click", () => toggleFav(it));
  $("#dlat").addEventListener("click", () => toggleLater(it));
}
function infoHTML(it) {
  const rows = [];

  if (it.creator) rows.push(["الإنتاج", it.creator]);
  if (it.network) rows.push(["القناة", it.network]);
  if (it.minutes) rows.push(["المدة", it.minutes + " دقيقة"]);
  if (it.seasons) rows.push(["المواسم", it.seasons + (it.episodesCount ? " · " + it.episodesCount + " حلقة" : "")]);
  if (it.director) rows.push(["المخرج", it.director]);
  if (it.cast && it.cast.length) rows.push(["التمثيل", it.cast.join(" · ")]);
  if (it.genres && it.genres.length) rows.push(["التصنيف", it.genres.join(" · ")]);
  if (it.status) rows.push(["الحالة", it.status]);
  if (it.fileSize) rows.push(["حجم الملف", it.fileSize]);
  if (it.license) rows.push(["الترخيص", it.license]);
  if (it.episodes && it.episodes.length) rows.push(["الحلقات", it.episodes.length + " حلقة"]);
  if (it.trailer && it.trailer.url) {
    rows.push(["الإعلان", { html: `<a class="pill gold" href="${esc(it.trailer.url)}" target="_blank" rel="noopener">شاهد على يوتيوب</a>` }]);
  }
  if (it.providers && it.providers.items && it.providers.items.length) {
    const links = it.providers.items.map(pv =>
      `<a class="pill gold" href="${esc(it.providers.link || "#")}" target="_blank" rel="noopener" style="margin:2px 4px 2px 0;display:inline-block">${esc(pv.name)}</a>`
    ).join("");
    rows.push(["أين أشاهد", { html: links }]);
  }

  return rows.map(([k, v]) => {
    const val = v && typeof v === "object" && v.html ? v.html : esc(v);
    return `<div><span>${esc(k)}</span><span>${val}</span></div>`;
  }).join("");
}
async function fillEpisodes(it) {
  const extra = $("#dextra");
  if (!extra) return;
  let eps = it.episodes || [];
  const isTmdbSeries = it.source === "tmdb" && it.type === "مسلسل";
  if ((it.source === "tvmaze" || it.source === "tv" || isTmdbSeries) && !eps.length) {
    if (isTmdbSeries && S.mode !== "api") return;   // حلقات TMDB تُجلب عبر السيرفر فقط
    extra.innerHTML = `<div class="eps"><h3>الحلقات <em>جارٍ التحميل…</em></h3><div id="eplist"></div></div>`;
    try {
      eps = S.mode === "api"
        ? (await apiGet("/api/items/" + encodeURIComponent(it.id) + "/episodes")).episodes
        : await tvEpisodes(it.tvId || String(it.id).slice(3));
    } catch (e) {
      $("#eplist").innerHTML = `<div class="errbox">${esc(e.message)}</div>`;
      return;
    }
  }
  if (!eps.length) { extra.innerHTML = ""; return; }
  const upcoming = eps.filter(e => e.airdate && new Date(e.airdate) > new Date())[0];
  const bySeason = {};
  eps.forEach(e => { (bySeason[e.season || 1] = bySeason[e.season || 1] || []).push(e); });
  const seasons = Object.keys(bySeason).map(Number).sort((a, b) => a - b);
  let html = `<div class="eps"><h3>الحلقات <em>${eps.length} حلقة · ${seasons.length} موسم</em></h3>`;
  seasons.slice(0, 3).forEach(sn => {
    html += `<div class="season"><b>الموسم ${sn}</b>`;
    bySeason[sn].slice(0, 40).forEach((e, i) => {
      const isNext = upcoming && e.airdate === upcoming.airdate && e.title === upcoming.title;
      const meta = e.airdate ? (isNext ? "الحلقة القادمة · " : "بث ") + e.airdate : (e.minutes ? e.minutes + " دقيقة" : "حلقة");
      html += `<div class="ep" data-i="${seasons.indexOf(sn)}:${i}">
        <div class="thumb">${e.image ? `<img src="${esc(posterSrc(e.image))}" alt="" loading="lazy">` : ""}<span class="n">${e.number || ""}</span></div>
        <div class="txt"><b>${esc(e.title || "حلقة " + e.number)}</b><span>${esc(meta)}</span></div>
        <div class="go"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></div>
      </div>`;
    });
    html += `</div>`;
  });
  if (seasons.length > 3) html += `<div class="hintline">+ ${seasons.length - 3} مواسم أخرى في المصدر</div>`;
  html += `</div>`;
  extra.innerHTML = html;
  extra.querySelectorAll(".ep").forEach(n => n.addEventListener("click", () => {
    const [si, i] = n.dataset.i.split(":").map(Number);
    const ep = bySeason[seasons[si]][i];
    if (!ep || !ep.url) {
      toast(isTmdbSeries ? "هذه الحلقة بيانات فقط — شغّلها من منصة رسمية (انظر «أين أشاهد»)" : "هذا المصدر لا يوفّر ملف فيديو للحلقات");
      return;
    }
    const src = (S.mode === "api" && S.proxy && it.ident)
      ? `/api/stream/${encodeURIComponent(it.ident)}/${encodeURIComponent(ep.file)}`
      : ep.url;
    const epObj = { season: ep.season || seasons[si], number: ep.number, title: ep.title, file: ep.file };
    play({ src, directSrc: ep.url, title: `${it.title} — ${ep.title}`, sub: epLabel(epObj),
      key: epKey(it.id, epObj), poster: it.poster, item: it, ep: epObj });
  }));
}
/* أعمال مشابهة من TMDB (صف إضافي في صفحة التفاصيل) */
async function fillSimilar(it) {
  const box = $("#dsimilar");
  if (!box || !it || it.source !== "tmdb" || S.mode !== "api") return;
  const kind = it.tmdbType || (String(it.id).startsWith("tm:tv") ? "tv" : "movie");
  const num = it.tmdbId || String(it.id).replace(/^tm:(tv|mv)/, "");
  if (!/^\d+$/.test(String(num))) return;
  try {
    const j = await apiGet(`/api/tmdb/${kind}/${num}/similar`, { timeout: 20000 });
    const items = (j.items || []).filter(x => x.id !== it.id);
    if (!items.length) return;
    items.forEach(reg);
    const r = rowNode("أعمال مشابهة", "TMDB");
    fillTrack(r.track, items);
    if (box.isConnected) box.appendChild(r.node);
  } catch (e) {
    console.warn("similar failed", e.message);
  }
}
function toggleFav(it) {
  const i = S.fav.findIndex(x => x.id === it.id);
  if (i < 0) { S.fav.unshift(it); toast("أُضيف إلى المفضلة"); } else { S.fav.splice(i, 1); toast("أُزيل من المفضلة"); }
  saveLocal(); renderDetailShell(current); if (S.user) syncFav(it, i >= 0);
}
function toggleLater(it) {
  const i = S.later.findIndex(x => x.id === it.id);
  if (i < 0) { S.later.unshift(it); toast("أُضيف إلى المشاهدة لاحقًا"); } else { S.later.splice(i, 1); toast("أُزيل"); }
  saveLocal(); renderDetailShell(current);
}
async function syncFav(it, removed) {
  try { await apiPost("/api/me/favorites", { item: it, remove: removed }); } catch (e) { /* صامت */ }
}

/* ---------------- progress helpers ---------------- */
const epKey = (itemId, ep) => ep ? `${itemId}|s${ep.season || 1}e${ep.number || 0}` : itemId;
const epLabel = ep => ep ? `الموسم ${ep.season || 1} · الحلقة ${ep.number || "?"}` : "";
function historyEntries() {
  return Object.entries(S.prog)
    .map(([key, p]) => ({ key, p }))
    .filter(x => x.p && x.p.at && x.p.t > 3)
    .sort((a, b) => b.p.at - a.p.at);
}
function lastProgressFor(itemId) {
  const hit = historyEntries().filter(e => e.key === itemId || e.key.startsWith(itemId + "|"));
  return hit[0] || null;
}

/* ---------------- playback ---------------- */
async function startPlay(it, epRef) {
  if (!it.playable) { toast("هذا المصدر لا يوفّر ملف فيديو"); return; }
  toast("جارٍ تجهيز الرابط…");
  try {
    const full = await fetchItem(it.id);
    if (!full) throw new Error("عنصر غير متاح");
    let first = full.episodes && full.episodes.length ? full.episodes[0] : null;
    // استكمال: لو عندك تقدّم محفوظ على حلقة معينة، ارجع لنفس الحلقة
    if (full.episodes && full.episodes.length) {
      let target = null;
      if (epRef) target = full.episodes.find(e => (e.season || 1) === (epRef.season || 1) && e.number === epRef.number);
      if (!target) {
        const last = lastProgressFor(full.id);
        if (last && last.p.ep) target = full.episodes.find(e => (e.season || 1) === (last.p.ep.season || 1) && e.number === last.p.ep.number);
      }
      if (target) first = target;
    }
    const direct = first ? first.url : full.videoUrl;          // رابط الأرشيف المباشر
    let src = direct;
    if (S.mode === "api" && S.proxy && full.ident) {
      src = first
        ? `/api/stream/${encodeURIComponent(full.ident)}/${encodeURIComponent(first.file)}`
        : (full.streamPath || direct);
    }
    if (!src) throw new Error("لا يوجد ملف MP4");
    const epObj = first ? { season: first.season || 1, number: first.number || null, title: first.title, file: first.file } : null;
    play({ src, directSrc: direct, title: first ? `${full.title} — ${first.title}` : full.title,
      sub: first ? epLabel(epObj) : `${full.year || ""}`, key: epKey(full.id, epObj),
      poster: full.poster, item: full, ep: epObj,
      subs: full.subtitles || [], quals: full.qualities || [] });
  } catch (e) {
    toast("تعذّر التشغيل: " + e.message);
  }
}
const P = { root: null, hideT: null, q: "تلقائي", rate: 1, sub: false, meta: null, lastSync: 0,
  fit: LS.get("fit", "ملاءمة") };
const FITS = ["ملاءمة", "ملء", "16:9", "4:3", "أصلي"];
const FIT_CLASS = { "ملاءمة": "fit-contain", "ملء": "fit-cover", "16:9": "fit-169", "4:3": "fit-43", "أصلي": "fit-orig" };
function applyFit(name) {
  const st = $("#stage"); if (!st) return;
  P.fit = FITS.includes(name) ? name : "ملاءمة";
  LS.set("fit", P.fit);
  st.classList.remove("fit-contain", "fit-cover", "fit-169", "fit-43", "fit-orig");
  st.classList.add(FIT_CLASS[P.fit]);
}
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2], QUALS = ["تلقائي", "1080p", "720p", "480p", "360p"];
/* الترجمات الحقيقية تأتي من السيرفر: /api/subs?u=… (SRT → VTT) */
function play(meta) {
  P.meta = meta;
  P.root = $("#player");
  const saved = S.prog[meta.key];
  P.root.classList.remove("hide");
  P.root.innerHTML = `
    <div class="stage" id="stage">
      <video id="vid" playsinline preload="metadata" src="${esc(meta.src)}"></video>
      <div class="ptop" id="ptop">
        <button class="iconbtn" id="pclose" style="background:rgba(0,0,0,.45)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 6l6 6-6 6"/></svg></button>
        <div class="ttl"><b>${esc(meta.title)}</b><span>${esc(meta.sub || "")}</span></div>
        <span class="pill gold" style="background:rgba(0,0,0,.5)">MP4 · ${P.q}</span>
      </div>
      <div class="note" id="pnote">ملف واحد للمعاينة — تعدد الجودات يتطلب خط معالجة</div>
      <button class="centerplay hide" id="cplay"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></button>
      <button class="skipintro hide" id="skip">تخطّي المقدمة +10ث</button>
      <button class="nextup hide" id="nextup" style="inset-inline-end:16px;bottom:150px">الحلقة التالية ›</button>
      <button class="lockfab hide" id="unlock" title="إلغاء القفل"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg></button>
      <div class="flash hide" id="flash"></div>
      <div class="volbar" id="volbar"><i></i></div>
      <div class="hintbar hide" id="hint">انقر مرتين يمين/يسار للتقديم · اسحب فوق/تحت للصوت والإضاءة</div>
      <div class="ctrl" id="ctrl">
        <div class="seekwrap">
          <span id="tcur">0:00</span>
          <div class="seek" id="seek"><div class="rail"><div class="buf" id="buf"></div><div class="fill" id="fill"></div></div><div class="knob" id="knob"></div></div>
          <span id="tdur">0:00</span>
        </div>
        <div class="ctrls">
          <button class="cbtn" id="b10"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M11 5 4 12l7 7"/><path d="M20 5l-7 7 7 7"/></svg></button>
          <button class="cbtn big" id="pp"></button>
          <button class="cbtn" id="f10"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M13 5l7 7-7 7"/><path d="M4 5l7 7-7 7"/></svg></button>
          <div class="sp"></div>
          <div class="menuwrap"><button class="cbtn" id="bq" title="الجودة"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 12h8"/></svg></button></div>
          <div class="menuwrap"><button class="cbtn" id="bsub" title="الترجمة"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 14h4M13 14h4"/></svg></button></div>
          <div class="menuwrap"><button class="cbtn" id="bspd" title="السرعة"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg></button></div>
          <button class="cbtn" id="bchat" title="دردشة الغرفة"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z"/></svg></button>
          <button class="cbtn" id="brot" title="تدوير الشاشة"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8"/><path d="M20 4v4h-4"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 16"/><path d="M4 20v-4h4"/></svg></button>
          <button class="cbtn" id="block" title="قفل الشاشة"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></button>
          <button class="cbtn" id="bpip" title="صورة داخل صورة"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11" width="7" height="6" rx="1"/></svg></button>
          <button class="cbtn" id="bsize" title="حجم الشاشة"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 5v14M16 5v14"/></svg></button>
          <button class="cbtn" id="bfs" title="ملء الشاشة"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
        </div>
      </div>
    </div>`;
  const v = $("#vid");
  const SUBS = (meta.subs || []).filter(x => x && x.path);
  SUBS.forEach((sb, i) => {
    const tr = document.createElement("track");
    tr.kind = "subtitles"; tr.label = sb.label || "العربية";
    tr.srclang = sb.lang || "ar"; tr.src = sb.path;
    if (i === 0) tr.default = true;
    v.appendChild(tr);
  });
  if (SUBS.length && P.sub) {
    v.addEventListener("loadedmetadata", () => {
      const t = v.textTracks[0]; if (t) t.mode = "showing";
    }, { once: true });
  }
  v.addEventListener("loadedmetadata", () => {
    $("#tdur").textContent = fmt(v.duration);
    if (saved && saved.t > 5 && saved.pct < 97) { v.currentTime = saved.t; toast("متابعة من " + fmt(saved.t)); }
  }, { once: true });
  bindPlayer(v, meta.key);
  updatePP();
  v.play().catch(() => {});
  autoHide();
}
function updatePP() {
  const v = $("#vid"); if (!v || !$("#pp")) return;
  $("#pp").innerHTML = v.paused
    ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="5" width="3.6" height="14" rx="1"/><rect x="13.4" y="5" width="3.6" height="14" rx="1"/></svg>';
  const c = $("#cplay"); if (c) c.classList.toggle("hide", !v.paused);
}
function bindPlayer(v, key) {
  const seek = $("#seek"), fill = $("#fill"), buf = $("#buf"), knob = $("#knob");
  const setPos = () => {
    if (!document.body.contains(v) || !$("#tcur") || !$("#tdur")) return;
    const d = v.duration || 0, p = d ? v.currentTime / d : 0;
    fill.style.width = (p * 100) + "%"; knob.style.insetInlineStart = (p * 100) + "%";
    $("#tcur").textContent = fmt(v.currentTime);
    if (v.buffered.length && d) buf.style.width = ((v.buffered.end(v.buffered.length - 1) / d) * 100) + "%";
    const sk = $("#skip"); if (sk) sk.classList.toggle("hide", !(v.currentTime > 0.4 && v.currentTime < 25));
  };
  v.addEventListener("timeupdate", () => {
    setPos();
    if (Math.floor(v.currentTime) % 4 === 0) {
      const snap = P.meta && P.meta.item ? P.meta.item : null;
      const ep = P.meta && P.meta.ep ? P.meta.ep : null;
      S.prog[key] = { t: v.currentTime, pct: (v.currentTime / (v.duration || 1)) * 100, at: Date.now(),
        it: snap, ep, dur: Math.round(v.duration || 0) };
      saveLocal();
      if (S.user && Date.now() - P.lastSync > 12000) {
        P.lastSync = Date.now();
        apiPost("/api/me/progress", { key, t: v.currentTime, pct: S.prog[key].pct, item: snap, ep, dur: S.prog[key].dur }).catch(() => {});
      }
    }
  });
  v.addEventListener("progress", setPos);
  v.addEventListener("play", updatePP);
  v.addEventListener("pause", updatePP);
  v.addEventListener("error", () => {
    const m = P.meta || {};
    if (m.directSrc && !m._triedDirect && m.directSrc !== v.getAttribute("src")) {
      m._triedDirect = true;
      toast("تعذّر البث عبر السيرفر — تجربة الرابط المباشر…");
      v.src = m.directSrc; v.load(); v.play().catch(() => {});
      return;
    }
    toast("تعذّر تشغيل الملف — قد يكون الرابط بطيئًا أو محجوبًا");
  });
  v.addEventListener("ended", () => {
    S.prog[key] = { ...(S.prog[key] || {}), t: v.duration, pct: 100 }; saveLocal(); updatePP();
    if (S.auto) nextEpisode();
  });
  const seekTo = e => {
    const r = seek.getBoundingClientRect();
    const ratio = 1 - ((e.clientX - r.left) / r.width);
    v.currentTime = Math.min(Math.max(ratio, 0), 1) * (v.duration || 0); setPos();
  };
  let drag = false;
  seek.addEventListener("pointerdown", e => { drag = true; seek.setPointerCapture(e.pointerId); seekTo(e); });
  seek.addEventListener("pointermove", e => { if (drag) seekTo(e); });
  seek.addEventListener("pointerup", e => { drag = false; seek.releasePointerCapture(e.pointerId); });
  $("#pp").addEventListener("click", () => v.paused ? v.play() : v.pause());
  $("#cplay").addEventListener("click", () => v.play());
  $("#b10").addEventListener("click", () => v.currentTime = Math.max(0, v.currentTime - 10));
  $("#f10").addEventListener("click", () => v.currentTime = Math.min(v.duration || 0, v.currentTime + 10));
  $("#skip").addEventListener("click", () => v.currentTime = Math.min(v.duration || 0, v.currentTime + 10));
  $("#pclose").addEventListener("click", closePlayer);
  const nxBtn = $("#nextup");
  if (nxBtn) {
    const it = P.meta && P.meta.item;
    const cur = String(P.meta.key || "").split("|").pop();
    const i = it && it.episodes ? it.episodes.findIndex(e => e.file === cur) : -1;
    if (i >= 0 && i + 1 < it.episodes.length) {
      nxBtn.classList.remove("hide");
      nxBtn.addEventListener("click", nextEpisode);
    }
  }
  $("#bpip").addEventListener("click", async () => {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (v.requestPictureInPicture) await v.requestPictureInPicture();
      else toast("المتصفح لا يدعم صورة داخل صورة");
    } catch { toast("تعذّر تفعيل صورة داخل صورة"); }
  });
  $("#bfs").addEventListener("click", () => {
    const st = $("#stage");
    if (!document.fullscreenElement) (st.requestFullscreen || st.webkitRequestFullscreen).call(st).catch(() => {});
    else document.exitFullscreen();
  });
  applyFit(P.fit);
  $("#bsize").addEventListener("click", e => {
    e.stopPropagation();
    openMenu($("#bsize"), "حجم الشاشة", FITS, P.fit, x => { applyFit(x); toast("العرض: " + x); }, true);
  });
  $("#bq").addEventListener("click", e => {
    e.stopPropagation();
    const QUAL = (meta.quals || []).filter(x => x && (x.streamPath || x.url));
    const list = QUAL.length ? ["تلقائي", ...QUAL.map(x => x.label)] : QUALS;
    openMenu($("#bq"), "الجودة", list, P.q, x => {
      P.q = x;
      const pick = QUAL.find(v2 => v2.label === x);
      if (pick) {
        const at = v.currentTime, wasPlaying = !v.paused;
        v.src = (S.mode === "api" && S.proxy) ? pick.streamPath : pick.url;
        v.addEventListener("loadedmetadata", () => { v.currentTime = at; if (wasPlaying) v.play().catch(() => {}); }, { once: true });
      }
      toast("الجودة: " + x);
    }, true);
  });
  $("#bspd").addEventListener("click", e => { e.stopPropagation(); openMenu($("#bspd"), "سرعة التشغيل", SPEEDS.map(s => s + "×"), P.rate + "×", x => { P.rate = parseFloat(x); v.playbackRate = P.rate; }); });
  $("#bsub").addEventListener("click", e => {
    e.stopPropagation();
    if (!v.textTracks.length) { toast("لا توجد ترجمة متاحة لهذا العمل"); return; }
    P.sub = !P.sub;
    for (const t of v.textTracks) t.mode = P.sub ? "showing" : "hidden";
    const name = SUBS[0] ? SUBS[0].label : "العربية";
    toast(P.sub ? `الترجمة ${name}: مفعّلة` : "الترجمة: مغلقة");
  });
  // ---------- قفل الشاشة ----------
  const lockFab = $("#unlock");
  const setLocked = on => {
    P.locked = on;
    $("#player").classList.toggle("locked", on);
    if (lockFab) lockFab.classList.toggle("hide", !on);
    if (!on) autoHide();
  };
  $("#block").addEventListener("click", () => { setLocked(true); toast("قُفلت الشاشة"); });
  if (lockFab) lockFab.addEventListener("click", () => setLocked(false));

  // ---------- تدوير ----------
  /* تدوير: يفتح ملء الشاشة أفقيًا، والضغط مرة أخرى يعيد الوضع الطبيعي */
  $("#brot").addEventListener("click", async () => {
    const st = $("#stage");
    const inFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    if (!inFs) {
      try {
        const target = st.requestFullscreen ? st : $("#player");
        await (target.requestFullscreen || target.webkitRequestFullscreen).call(target);
      } catch { toast("ملء الشاشة غير مدعوم — استخدم زر التكبير"); }
      try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock("landscape"); } catch {}
      toast("وضع أفقي");
    } else {
      try { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch {}
      try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch {}
      toast("عاد للوضع الطبيعي");
    }
  });
  const onFsChange = () => {
    const inFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    P.root.classList.toggle("fs", inFs);
    applyFit(P.fit);
    setTimeout(() => { const v = $("#vid"); if (v) v.play().catch(() => {}); }, 120);
  };
  document.addEventListener("fullscreenchange", onFsChange);
  document.addEventListener("webkitfullscreenchange", onFsChange);

  // ---------- إيماءات ----------
  const stage = $("#stage"), flash = $("#flash"), volbar = $("#volbar");
  let lastTap = 0, dragY = null, baseVol = 1, baseBright = 1, side = "";
  const showFlash = (text, cls) => {
    flash.textContent = text; flash.className = "flash " + cls;
    clearTimeout(flash._t); flash._t = setTimeout(() => flash.classList.add("hide"), 700);
  };
  stage.addEventListener("pointerdown", e => {
    if (P.locked) return;
    dragY = e.clientY; baseVol = v.volume; baseBright = P.bright || 1;
    const r = stage.getBoundingClientRect();
    side = (e.clientX - r.left) < r.width / 2 ? "l" : "r";
  });
  stage.addEventListener("pointermove", e => {
    if (P.locked || dragY == null) return;
    const dy = dragY - e.clientY;
    if (Math.abs(dy) < 26) return;
    if (side === "r") {
      v.volume = Math.min(1, Math.max(0, baseVol + dy / 220));
      volbar.classList.add("on");
      volbar.querySelector("i").style.height = Math.round(v.volume * 100) + "%";
      clearTimeout(volbar._t); volbar._t = setTimeout(() => volbar.classList.remove("on"), 800);
    } else {
      P.bright = Math.min(1.4, Math.max(0.35, baseBright + dy / 260));
      v.style.filter = "brightness(" + P.bright + ")";
    }
    dragY = null;
  });
  stage.addEventListener("pointerup", e => {
    if (P.locked) return;
    dragY = null;
    const now = Date.now(), r = stage.getBoundingClientRect(), x = e.clientX - r.left;
    if (now - lastTap < 320) {
      if (x < r.width * 0.4) { v.currentTime = Math.max(0, v.currentTime - 10); showFlash("-10 ث", "l"); }
      else if (x > r.width * 0.6) { v.currentTime = Math.min(v.duration || 0, v.currentTime + 10); showFlash("+10 ث", "r"); }
      lastTap = 0;
    } else lastTap = now;
  });
  if (!sessionStorage.getItem("cn_hint")) {
    const hint = $("#hint");
    if (hint) { hint.classList.remove("hide"); setTimeout(() => hint.classList.add("hide"), 6000); }
    sessionStorage.setItem("cn_hint", "1");
  }

  if (P.meta.party) setupParty(P.meta.party);
  ["pointermove", "touchstart", "click"].forEach(ev => stage.addEventListener(ev, autoHide));
  autoHide();
}
function openMenu(anchor, label, options, cur, onPick, showNote) {
  $$(".menu").forEach(m => m.remove());
  const m = el("div", "menu");
  m.innerHTML = `<div class="lbl">${esc(label)}</div>`;
  options.forEach(o => {
    const b = el("button", o === cur ? "on" : "", `<span>${esc(o)}</span>${o === cur ? "<span>✓</span>" : ""}`);
    b.addEventListener("click", e => { e.stopPropagation(); onPick(o); m.remove(); });
    m.appendChild(b);
  });
  if (showNote) m.insertAdjacentHTML("beforeend", `<div class="sep"></div><div class="lbl" style="white-space:normal;max-width:190px">ملف واحد للمعاينة — بقية الجودات عند ربط خط المعالجة</div>`);
  anchor.parentElement.appendChild(m);
  setTimeout(() => document.addEventListener("click", function h() { m.remove(); document.removeEventListener("click", h); }), 0);
}
/* ================= watch party ================= */
function setupParty(cfg) {
  const stage = $("#stage");
  if (!stage) return;
  stage.insertAdjacentHTML("beforeend", `
    <div class="partybadge">غرفة <b id="pcode">${esc(cfg.code)}</b> · <span id="pguests">1</span> 👥</div>
    <div class="chatbox" id="chatbox">
      <header><span>دردشة الغرفة</span><button id="cclose" style="color:#9aa1b1">✕</button></header>
      <div class="msgs" id="msgs"></div>
      <div class="send"><input id="cmsg" placeholder="اكتب رسالة…" maxlength="300"><button class="cbtn" id="csend" style="width:38px;height:38px">➤</button></div>
    </div>`);
  const box = $("#chatbox"), msgs = $("#msgs");
  const addMsg = m => {
    const n = el("div", "msg" + (m.sys ? " sys" : ""), `<b>${esc(m.name)}</b>${esc(m.text)}`);
    msgs.appendChild(n); msgs.scrollTop = msgs.scrollHeight;
  };
  $("#bchat").addEventListener("click", () => box.classList.toggle("on"));
  $("#cclose").addEventListener("click", () => box.classList.remove("on"));
  const send = async () => {
    const input = $("#cmsg"), text = input.value.trim();
    if (!text) return;
    input.value = "";
    try { await apiPost(`/api/party/${cfg.code}/action`, { type: "chat", text, name: cfg.name || "ضيف" }); }
    catch (e) { toast(e.message); }
  };
  $("#csend").addEventListener("click", send);
  $("#cmsg").addEventListener("keydown", e => { if (e.key === "Enter") send(); });

  // SSE
  try {
    const es = new EventSource(`/api/party/${cfg.code}/stream`);
    P.es = es;
    es.addEventListener("state", ev => {
      const st = JSON.parse(ev.data);
      const v = $("#vid"); if (!v) return;
      $("#pguests").textContent = st.guests || 1;
      if (Math.abs(v.currentTime - st.t) > 2.5) v.currentTime = st.t;
      if (st.playing && v.paused) v.play().catch(() => {});
      if (!st.playing && !v.paused) v.pause();
    });
    es.addEventListener("chat", ev => addMsg(JSON.parse(ev.data)));
    es.addEventListener("presence", ev => { const d = JSON.parse(ev.data); const g = $("#pguests"); if (g) g.textContent = d.guests || 1; });
    es.addEventListener("closed", () => { toast("أُغلقت الغرفة"); try { es.close(); } catch {} });
  } catch { toast("تعذّر الاتصال بالغرفة"); }

  // المضيف يبثّ حالته
  if (cfg.isHost) {
    const v = $("#vid");
    let last = 0;
    const push = (type, extra = {}) => {
      const now = Date.now(); if (now - last < 350) return; last = now;
      apiPost(`/api/party/${cfg.code}/action`, { type, token: cfg.token, t: v.currentTime, ...extra }).catch(() => {});
    };
    v.addEventListener("play", () => push("play"));
    v.addEventListener("pause", () => push("pause"));
    v.addEventListener("seeked", () => push("seek"));
    toast("أنت المضيف — تحكّمك ينتقل للجميع");
  } else {
    toast("انضممت للغرفة — المضيف يتحكم بالتشغيل");
  }
}

async function startParty(it) {
  try {
    const full = await fetchItem(it.id);
    if (!full) throw new Error("عنصر غير متاح");
    const first = full.episodes && full.episodes.length ? full.episodes[0] : null;
    const direct = first ? first.url : full.videoUrl;
    if (!direct) throw new Error("لا يوجد فيديو لهذا العمل");
    const src = (S.mode === "api" && S.proxy && full.ident)
      ? (first ? `/api/stream/${encodeURIComponent(full.ident)}/${encodeURIComponent(first.file)}` : (full.streamPath || direct))
      : direct;
    const name = (S.user && (S.user.name || S.user.email.split("@")[0])) || "المضيف";
    const j = await apiPost("/api/party", { itemId: full.id, title: full.title, src, hostName: name });
    toast("الغرفة: " + j.code);
    play({ src, directSrc: direct, title: full.title, sub: "غرفة مشاهدة · " + j.code,
      key: full.id, poster: full.poster, item: full,
      party: { code: j.code, token: j.token, isHost: true, name } });
    if (navigator.clipboard) navigator.clipboard.writeText(j.code).catch(() => {});
  } catch (e) { toast(e.message); }
}

async function joinParty(code) {
  try {
    const j = await apiGet("/api/party/" + encodeURIComponent(code.trim().toUpperCase()));
    const p = j.party;
    const name = (S.user && (S.user.name || S.user.email.split("@")[0])) || "ضيف";
    play({ src: p.src, directSrc: p.src, title: p.title, sub: "غرفة مشاهدة · " + p.code,
      key: p.itemId, poster: null, item: { id: p.itemId, title: p.title, type: "فيلم" },
      party: { code: p.code, token: null, isHost: false, name } });
  } catch (e) { toast(e.message); }
}

function nextEpisode() {
  const it = P.meta && P.meta.item;
  if (!it || !it.episodes || !it.episodes.length) return false;
  const cur = P.meta.ep;
  const i = cur ? it.episodes.findIndex(e => (e.season || 1) === (cur.season || 1) && e.number === cur.number) : -1;
  if (i < 0 || i + 1 >= it.episodes.length) { toast("نهاية الحلقات المتاحة"); return false; }
  const nx = it.episodes[i + 1];
  const src = (S.mode === "api" && S.proxy && it.ident)
    ? `/api/stream/${encodeURIComponent(it.ident)}/${encodeURIComponent(nx.file)}`
    : nx.url;
  const epObj = { season: nx.season || 1, number: nx.number, title: nx.title, file: nx.file };
  play({ src, directSrc: nx.url, title: `${it.title} — ${nx.title}`, sub: epLabel(epObj),
    key: epKey(it.id, epObj), poster: it.poster, item: it, ep: epObj });
  return true;
}

function autoHide() {
  const c = $("#ctrl"), t = $("#ptop"), n = $("#pnote"); if (!c) return;
  c.style.opacity = 1; t.style.opacity = 1; if (n) n.style.opacity = 1;
  clearTimeout(P.hideT);
  P.hideT = setTimeout(() => {
    const v = $("#vid");
    if (v && !v.paused) { c.style.opacity = 0; t.style.opacity = 0; if (n) n.style.opacity = 0; }
  }, 3200);
}
function closePlayer() {
  const v = $("#vid");
  if (v) { v.pause(); v.removeAttribute("src"); v.load(); }
  $("#player").classList.add("hide"); $("#player").innerHTML = "";
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (S.view === "detail" && current) renderDetailShell(current); else renderHome();
}
document.addEventListener("keydown", e => {
  if ($("#player").classList.contains("hide")) { if (e.key === "Escape" && S.view === "detail") go("home"); return; }
  const v = $("#vid"); if (!v) return;
  if (e.key === " ") { e.preventDefault(); v.paused ? v.play() : v.pause(); }
  if (e.key === "ArrowLeft") v.currentTime += 10;
  if (e.key === "ArrowRight") v.currentTime -= 10;
  if (e.key === "f") $("#bfs").click();
  if (e.key === "Escape") closePlayer();
});

/* ---------------- auth (نسخة 13: تبويبات + قوة كلمة المرور + دور المالك) ---------------- */
const AUTH = { tab: "login" };

function authSetTab(tab) {
  AUTH.tab = tab;
  $$("#authTabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  const isReg = tab === "register";
  $("#fldName").classList.toggle("hide", !isReg);
  $("#authSubmit").textContent = isReg ? "إنشاء الحساب" : "دخول";
  $("#authPass").setAttribute("autocomplete", isReg ? "new-password" : "current-password");
  $("#authPass").placeholder = isReg ? "8 أحرف على الأقل — حروف وأرقام" : "كلمة المرور";
  $("#authAlt").classList.toggle("hide", false);
  $("#authStrength").classList.toggle("hide", !isReg || !$("#authPass").value);
  authError("");
}

function authError(msg) {
  const el = $("#authErr");
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("hide", !msg);
  if (msg) { el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); }
}

function passScore(v) {
  let n = 0;
  if (v.length >= 8) n++;
  if (v.length >= 12) n++;
  if (/[A-Za-z\u0600-\u06FF]/.test(v) && /\d/.test(v)) n++;
  if (/[^A-Za-z0-9\u0600-\u06FF]/.test(v)) n++;
  return Math.min(4, n);
}

function renderWho() {
  const logged = !!S.user;
  $("#authForm").classList.toggle("hide", logged);
  $("#authTabs").classList.toggle("hide", logged);
  $("#authWho").classList.toggle("hide", !logged);
  $("#authLogout").classList.toggle("hide", !logged);
  $("#authNote").classList.toggle("hide", logged);
  if (!logged) return;
  const name = S.user.name || S.user.email || "?";
  $("#authAvatar").textContent = (name.trim()[0] || "S").toUpperCase();
  $("#authWhoName").textContent = name;
  $("#authWhoMail").textContent = S.user.email || "";
  $("#authOwnerBadge").classList.toggle("hide", !S.user.owner);
  $("#authTitle").textContent = S.user.owner ? "مرحبًا بك أيها المالك" : "حسابك";
  $("#authHint").textContent = S.user.owner
    ? "لديك صلاحيات المالك: لوحة الإدارة، المصادر، والإحصاءات."
    : "مفضلتك وتقدّمك محفوظة على حسابك في كل الأجهزة.";
}

function openAuth() {
  $("#authModal").classList.remove("hide");
  authSetTab(S.user ? "login" : AUTH.tab);
  renderWho();
  authError("");
  if (!S.user) setTimeout(() => $("#authEmail").focus(), 120);
}
function closeAuth() { $("#authModal").classList.add("hide"); }

function applyOwnerUI() {
  const owner = !!(S.user && S.user.owner);
  $$(".owneronly").forEach(el => el.classList.toggle("hide", !owner));
  $("#accountBtn").classList.toggle("on", !!S.user);
  $("#accountBtn").title = S.user ? (S.user.name || S.user.email) + (owner ? " · مالك" : "") : "الحساب";
}

async function afterLogin(j) {
  S.token = j.token; S.user = j.user;
  LS.set("token", S.token); LS.set("user", S.user);
  applyOwnerUI(); renderWho();
  closeAuth();
  toast((j.user.owner ? "أهلًا بك أيها المالك، " : "مرحبًا ") + (j.user.name || j.user.email));
  try {
    const me = await apiGet("/api/me");
    if (me.favorites && me.favorites.length) {
      const ids = new Set(S.fav.map(x => x.id));
      me.favorites.forEach(f => { if (!ids.has(f.id)) S.fav.push(reg(f)); });
    }
    if (me.progress) S.prog = { ...me.progress, ...S.prog };
    saveLocal(); renderHome();
  } catch {}
}

$$("#authTabs button").forEach(b => b.addEventListener("click", () => authSetTab(b.dataset.tab)));
$("#authPass").addEventListener("input", e => {
  if (AUTH.tab !== "register") return;
  const v = e.target.value, score = passScore(v);
  const box = $("#authStrength");
  box.classList.toggle("hide", !v);
  const fill = box.querySelector("i"), lbl = box.querySelector("span");
  fill.style.width = (score / 4 * 100) + "%";
  fill.dataset.score = String(score);
  lbl.textContent = !v ? "" : score <= 1 ? "ضعيفة" : score === 2 ? "متوسطة" : score === 3 ? "جيدة" : "قوية";
});
$("#authEye").addEventListener("click", () => {
  const i = $("#authPass");
  i.type = i.type === "password" ? "text" : "password";
  $("#authEye").textContent = i.type === "password" ? "عرض" : "إخفاء";
});
$("#authForm").addEventListener("submit", async e => {
  e.preventDefault();
  const email = $("#authEmail").value.trim();
  const password = $("#authPass").value;
  const name = $("#authName").value.trim();
  authError("");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return authError("البريد الإلكتروني غير صحيح");
  if (AUTH.tab === "register") {
    if (password.length < 8) return authError("كلمة المرور 8 أحرف على الأقل");
    if (!/[A-Za-z\u0600-\u06FF]/.test(password) || !/\d/.test(password)) return authError("اجعل كلمة المرور حروفًا وأرقامًا");
  } else if (!password) return authError("اكتب كلمة المرور");

  const btn = $("#authSubmit");
  btn.disabled = true; btn.textContent = AUTH.tab === "register" ? "جارٍ الإنشاء…" : "جارٍ الدخول…";
  try {
    const url = AUTH.tab === "register" ? "/api/auth/register" : "/api/auth/login";
    const j = await apiPost(url, { email, password, name });
    await afterLogin(j);
  } catch (err) {
    authError(err.message || "تعذّر إكمال الطلب");
  } finally {
    btn.disabled = false;
    btn.textContent = AUTH.tab === "register" ? "إنشاء الحساب" : "دخول";
  }
});
$("#authForgot").addEventListener("click", () => {
  authError("");
  $("#authHint").textContent = "لا يوجد بريد آلي في المنصة بعد، لذلك الاستعادة تتم عبر المالك: أرسل له بريدك ليصفّر كلمة المرور من لوحة الإدارة.";
});
$("#authGuest").addEventListener("click", () => { closeAuth(); toast("تتصفح كضيف — مفضلتك محفوظة على هذا الجهاز"); });
$("#accountBtn").addEventListener("click", openAuth);
$("#themeBtn").addEventListener("click", () => { applyTheme(S.theme === "light" ? "dark" : "light"); });
$("#authClose").addEventListener("click", closeAuth);
$("#authModal").addEventListener("click", e => { if (e.target.id === "authModal") closeAuth(); });
$("#authLogout").addEventListener("click", () => {
  S.token = null; S.user = null;
  localStorage.removeItem("cn3_token"); localStorage.removeItem("cn3_user");
  applyOwnerUI(); closeAuth(); toast("تم تسجيل الخروج");
});

/* ================= المصادر العربية v2 (بحث موحّد + مشغّل متقدم) ================= */
const AR = {
  src: LS.get("arSrc", "cimawbas"),
  kind: LS.get("arKind", "movie"),
  cat: "",
  page: 1,
  q: "",
  all: LS.get("arAll", true),
  srcs: [],
  loading: false,
  hls: null,
  cur: null,
  io: null,
  ctlTimer: null,
};

const ICON = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 7 6 12l5 5"/><path d="M18 7v10"/></svg>',
  fwd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m13 7 5 5-5 5"/><path d="M6 7v10"/></svg>',
  vol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9.5a4 4 0 0 1 0 5"/></svg>',
  mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9 4 6M21 9l-4 6"/></svg>',
  pip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="12" width="6" height="4.5" rx="1"/></svg>',
  full: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 9V4h5M20 15v5h-5M20 9V4h-5M4 15v5h5"/></svg>',
};

async function arSources() {
  if (AR.srcs.length) return AR.srcs;
  try {
    const j = await apiGet("/api/ar/sources", { timeout: 12000 });
    AR.srcs = j.sources || [];
  } catch { AR.srcs = []; }
  return AR.srcs;
}

const arChip = (box, label, active, onPick, title) => {
  const b = el("button", "chip" + (active ? " on" : ""), label);
  if (title) b.title = title;
  b.addEventListener("click", onPick);
  box.appendChild(b);
  return b;
};

function renderArabic() {
  const srcBox = $("#arSrcChips");
  if (!srcBox) return;
  arSources().then(list => {
    if (!list.length) {
      srcBox.innerHTML = `<div class="errbox">تعذّر تحميل قائمة المصادر — تأكد أن السيرفر يعمل.</div>`;
      return;
    }
    if (!list.some(s => s.id === AR.src)) AR.src = list[0].id;
    const cur = list.find(s => s.id === AR.src) || list[0];
    if (!cur.kinds.includes(AR.kind)) AR.kind = cur.kinds[0] || "movie";

    srcBox.innerHTML = "";
    list.forEach(s => arChip(srcBox, s.name, !AR.all && s.id === cur.id, () => {
      AR.src = s.id;
      AR.kind = s.kinds[0] || "movie";
      AR.cat = "";
      AR.page = 1;
      AR.all = false;
      LS.set("arSrc", AR.src);
      LS.set("arAll", false);
      renderArabic();
    }, s.desc));

    const kindBox = $("#arKindChips");
    kindBox.innerHTML = "";
    const KIND_AR = { movie: "أفلام", series: "مسلسلات", live: "قنوات مباشرة" };
    const kinds = AR.all ? ["movie", "series", "live"] : cur.kinds;
    kinds.forEach(k => arChip(kindBox, KIND_AR[k] || k, k === AR.kind, () => {
      AR.kind = k;
      AR.cat = "";
      AR.page = 1;
      LS.set("arKind", k);
      renderArabic();
    }));

    const allBtn = $("#arAllBtn");
    if (allBtn) allBtn.classList.toggle("on", AR.all);

    loadArCats(cur).then(() => loadAr(true));
  });
}

async function loadArCats(cur) {
  const box = $("#arCatChips");
  box.innerHTML = "";
  if (AR.all || !cur || AR.kind === "live") { AR.cat = ""; return; }
  arChip(box, "كل التصنيفات", AR.cat === "", () => { AR.cat = ""; AR.page = 1; renderArabic(); });
  try {
    const j = await apiGet(`/api/ar/cats?src=${encodeURIComponent(cur.id)}&kind=${encodeURIComponent(AR.kind)}`, { timeout: 20000 });
    (j.cats || []).slice(0, 40).forEach(c => arChip(box, c.label, AR.cat === c.slug, () => {
      AR.cat = c.slug; AR.page = 1; renderArabic();
    }));
    if (j.error) box.appendChild(el("span", "hintline", "تعذّر جلب التصنيفات"));
  } catch {
    box.appendChild(el("span", "hintline", "تعذّر جلب التصنيفات"));
  }
}

/** بطاقة بلون المصدر وزر مفضلة — تفتح المشغّل مباشرة. */
function arCard(it) {
  const c = card(it);
  c.classList.add("arcard");
  if (it.sourceName) {
    const b = el("span", "badge src", esc(it.sourceName));
    const poster = c.querySelector(".poster");
    if (poster) poster.appendChild(b);
  }
  if (!it.playable) c.classList.add("explore");
  const fav = el("button", "favbtn" + (S.fav.some(x => x.id === it.id) ? " on" : ""));
  fav.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 20.3 4.9 13a4.6 4.6 0 0 1 6.5-6.5l.6.6.6-.6A4.6 4.6 0 1 1 19.1 13z"/></svg>';
  fav.addEventListener("click", e => {
    e.stopPropagation();
    toggleFavAr(it);
    fav.classList.toggle("on", S.fav.some(x => x.id === it.id));
  });
  const poster = c.querySelector(".poster");
  if (poster) poster.appendChild(fav);

  const clone = c.cloneNode(true);
  clone.addEventListener("click", () => openArPlay(it));
  const cf = clone.querySelector(".favbtn");
  if (cf) cf.addEventListener("click", e => {
    e.stopPropagation();
    toggleFavAr(it);
    cf.classList.toggle("on", S.fav.some(x => x.id === it.id));
  });
  return clone;
}

function toggleFavAr(it) {
  const i = S.fav.findIndex(x => x.id === it.id);
  if (i >= 0) { S.fav.splice(i, 1); toast("أُزيلت من المفضلة"); }
  else { S.fav.unshift(it); toast("أُضيفت إلى المفضلة"); }
  saveLocal();
  syncFav(it, i >= 0);
  if (AR.cur && AR.cur.id === it.id) $("#arpFav").classList.toggle("on", i < 0);
}

function arStopIo() {
  if (AR.io) { AR.io.disconnect(); AR.io = null; }
}

async function loadAr(reset) {
  const grid = $("#arGrid"), pager = $("#arPager"), info = $("#arInfo");
  if (!grid || AR.loading) return;
  AR.loading = true;
  arStopIo();
  if (reset) {
    AR.page = 1;
    grid.innerHTML = "";
    for (let i = 0; i < 10; i++) grid.appendChild(skelCard());
  }
  pager.innerHTML = "";
  info.textContent = "جارٍ التحميل…";

  try {
    let j;
    if (AR.all && AR.q) {
      j = await apiGet(`/api/ar/search?q=${encodeURIComponent(AR.q)}&kinds=${encodeURIComponent(AR.kind)}`, { timeout: 45000 });
    } else {
      const qs = new URLSearchParams({ src: AR.src, kind: AR.kind, page: String(AR.page), cat: AR.cat || "", q: AR.q || "" });
      j = await apiGet("/api/ar/list?" + qs.toString(), { timeout: 40000 });
    }
    const items = j.items || [];
    if (reset) grid.innerHTML = "";
    items.forEach(it => { reg(it); grid.appendChild(arCard(it)); });

    if (AR.all && AR.q && j.groups) {
      const ok = j.groups.filter(g => g.count).map(g => `${g.name} ${g.count}`);
      info.innerHTML = `<b>بحث في كل المصادر</b> · ${items.length} نتيجة${ok.length ? " — " + esc(ok.join(" · ")) : ""}`;
    } else {
      info.innerHTML = j.ok
        ? `<b>${esc(j.name || AR.src)}</b> · ${items.length} عنصر${j.total ? " من " + j.total : ""}${j.maxPage > 1 ? " · صفحة " + j.page + "/" + j.maxPage : ""}`
        : `<span style="color:#ffb0b0">${esc(j.error || "تعذّر جلب القائمة")}</span>`;
    }

    if (!items.length && j.ok) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1"><b>لا عناصر</b>${AR.q ? "جرّب كلمة أخرى أو أطفئ «كل المصادر»" : "جرّب تصنيفًا آخر أو صفحة أخرى"}</div>`;
    }
    if (!j.ok) {
      grid.innerHTML = `<div class="errbox" style="grid-column:1/-1">${esc(j.error || "تعذّر جلب القائمة")}
        <button class="btn ghost" style="padding:6px 12px;font-size:11.5px;margin-inline-start:8px" id="arRetry">إعادة المحاولة</button></div>`;
      const rb = $("#arRetry");
      if (rb) rb.addEventListener("click", () => loadAr(true));
    }

    // تمرير لا نهائي بدل زر «المزيد»
    if (j.maxPage > AR.page && !(AR.all && AR.q)) {
      const more = el("div", "arsentinel", "جارٍ تحميل المزيد…");
      pager.appendChild(more);
      AR.io = new IntersectionObserver(es => {
        if (es.some(e => e.isIntersecting) && !AR.loading) {
          AR.page++;
          arStopIo();
          loadAr(false);
        }
      }, { rootMargin: "400px" });
      AR.io.observe(more);
    }
  } catch (e) {
    grid.innerHTML = `<div class="errbox" style="grid-column:1/-1">${esc(e.message)}</div>`;
    info.textContent = "";
  } finally { AR.loading = false; }
}

/* ---------- المشغّل ---------- */
function arStop() {
  if (AR.hls) { try { AR.hls.destroy(); } catch {} AR.hls = null; }
  const v = $("#arpVideo");
  if (v) { try { v.pause(); v.removeAttribute("src"); v.load(); } catch {} }
  $("#arpStage").innerHTML = "";
  $("#arpCtl").classList.add("hide");
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

function closeArPlayer() {
  arStop();
  AR.cur = null;
  $("#arPlayer").classList.add("hide");
  document.body.classList.remove("arp-open");
  document.body.style.overflow = "";
}

function arSaveProgress(t, d) {
  if (!AR.cur || !d || !isFinite(d) || d < 30) return;
  const pct = Math.min(100, Math.round((t / d) * 100));
  if (pct < 1 || pct > 99) return;
  S.prog[AR.cur.id] = { pct, t: Math.round(t), d: Math.round(d), at: Date.now(), it: AR.cur };
  saveLocal();
}

function arResumeAt(id) {
  const p = S.prog[id];
  return p && p.t > 10 && p.pct < 97 ? p.t : 0;
}

async function openArPlay(it) {
  AR.cur = it;
  $("#arpTitle").textContent = it.title || "—";
  $("#arpOpen").dataset.url = it.link || "";
  $("#arpOpen").classList.toggle("hide", !it.link);
  $("#arpFav").classList.toggle("on", S.fav.some(x => x.id === it.id));
  $("#arpSrcs").innerHTML = "";
  $("#arpNote").textContent = "";
  $("#arpStage").innerHTML = `<div class="arp-load"><div class="spin"></div><span>جارٍ استخراج رابط التشغيل من ${esc(it.sourceName || it.source || "المصدر")}…</span></div>`;
  $("#arPlayer").classList.remove("hide");
  document.body.classList.add("arp-open");
  document.body.style.overflow = "hidden";

  if (it.playable === false) {
    $("#arpStage").innerHTML = `<div class="arp-load">
      <span>هذا العمل من كتالوج TMDB للاستكشاف فقط (بلا رابط تشغيل).</span>
      <button class="btn primary" id="arpFind">ابحث عنه في المصادر العربية</button>
      <button class="btn ghost" id="arpTmdb">صفحته على TMDB</button></div>`;
    const f = $("#arpFind");
    if (f) f.addEventListener("click", () => {
      closeArPlayer();
      AR.q = it.title;
      AR.all = true;
      const qi = $("#arQ");
      if (qi) qi.value = it.title;
      go("arabic");
      loadAr(true);
    });
    const t = $("#arpTmdb");
    if (t && it.link) t.addEventListener("click", () => window.open(it.link, "_blank", "noopener"));
    return;
  }

  try {
    const j = await apiGet(`/api/ar/resolve?id=${encodeURIComponent(it.id)}&kind=${encodeURIComponent(it.kind || "movie")}`, { timeout: 60000 });
    if (!j.ok || !(j.sources || []).length) {
      $("#arpStage").innerHTML = `<div class="arp-load"><span>${esc(j.error || "لا يوجد رابط تشغيل لهذا العمل")}</span>
        <button class="btn ghost" id="arpRetry">إعادة المحاولة</button></div>`;
      const r = $("#arpRetry");
      if (r) r.addEventListener("click", () => openArPlay(it));
      return;
    }
    const box = $("#arpSrcs");
    box.innerHTML = "";
    j.sources.forEach((s, i) => {
      const b = el("button", "chip" + (i === 0 ? " on" : ""), esc(s.label || ("سيرفر " + (i + 1))));
      b.addEventListener("click", () => {
        box.querySelectorAll(".chip").forEach(x => x.classList.remove("on"));
        b.classList.add("on");
        arPlaySource(s);
      });
      box.appendChild(b);
    });
    arPlaySource(j.sources[0]);
  } catch (e) {
    $("#arpStage").innerHTML = `<div class="arp-load"><span>${esc(e.message)}</span></div>`;
  }
}

function arCtlShow() {
  const c = $("#arpCtl");
  if (!c || c.classList.contains("hide")) return;
  c.classList.add("on");
  clearTimeout(AR.ctlTimer);
  AR.ctlTimer = setTimeout(() => {
    const v = $("#arpVideo");
    if (v && !v.paused) c.classList.remove("on");
  }, 3200);
}

function arPlaySource(s) {
  arStop();
  const stage = $("#arpStage");
  const openBtn = $("#arpOpen");
  openBtn.dataset.url = s.url || "";
  openBtn.classList.toggle("hide", !s.url);

  if (s.type === "iframe") {
    stage.innerHTML = `<iframe id="arpFrame" src="${esc(s.url)}" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="no-referrer"></iframe>`;
    let host = "";
    try { host = new URL(s.url).host; } catch {}
    $("#arpNote").innerHTML = `سيرفر مضمّن من <b dir="ltr">${esc(host)}</b> — إذا ظهرت رسالة حجب استخدم زر الفتح الخارجي ↗`;
    return;
  }

  stage.innerHTML = `<video id="arpVideo" playsinline preload="metadata"></video>`;
  const v = $("#arpVideo");
  const src = s.playUrl || s.url;
  const ctl = $("#arpCtl");
  ctl.classList.remove("hide");
  ctl.classList.add("on");
  // أيقونات أزرار التحكم (تُضبط مرة واحدة عند بناء المشغّل)
  $("#arpPlay").innerHTML = ICON.play;
  $("#arpBack").innerHTML = ICON.back;
  $("#arpFwd").innerHTML = ICON.fwd;
  $("#arpMute").innerHTML = ICON.vol;
  $("#arpPip").innerHTML = ICON.pip;
  $("#arpFs").innerHTML = ICON.full;
  arCtlShow();
  $("#arpQual").classList.add("hide");
  $("#arpQual").innerHTML = "";

  if (s.type === "hls") {
    if (window.Hls && window.Hls.isSupported()) {
      AR.hls = new window.Hls({ maxBufferLength: 30, enableWorker: true });
      AR.hls.loadSource(src);
      AR.hls.attachMedia(v);
      AR.hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        const levels = (AR.hls.levels || []).filter(l => l.height);
        if (levels.length > 1) {
          const sel = $("#arpQual");
          sel.innerHTML = '<option value="-1">تلقائي</option>' +
            levels.map((l, i) => `<option value="${i}">${l.height}p</option>`).join("");
          sel.classList.remove("hide");
        }
        v.play().catch(() => {});
      });
      AR.hls.on(window.Hls.Events.ERROR, (_, data) => {
        if (data && data.fatal) {
          $("#arpNote").innerHTML = `<span style="color:#ffb0b0">تعذّر تشغيل البث (${esc(data.details || "خطأ")})</span> — جرّب سيرفرًا آخر أو الفتح الخارجي ↗`;
        }
      });
    } else if (v.canPlayType("application/vnd.apple.mpegurl")) {
      v.src = src;
    } else {
      $("#arpNote").textContent = "المتصفح لا يدعم HLS — استخدم زر الفتح الخارجي ↗";
    }
  } else {
    v.src = src;
  }

  const resume = arResumeAt(AR.cur.id);
  if (resume) v.addEventListener("loadedmetadata", () => { if (v.duration > resume) v.currentTime = resume; }, { once: true });

  const play = $("#arpPlay"), seek = $("#arpSeek"), time = $("#arpTime");
  const paint = () => {
    play.innerHTML = v.paused ? ICON.play : ICON.pause;
    const d = v.duration || 0;
    if (d) seek.value = String(Math.round((v.currentTime / d) * 1000));
    time.textContent = fmt(v.currentTime) + " / " + (d ? fmt(d) : "مباشر");
    seek.style.setProperty("--p", (d ? (v.currentTime / d) * 100 : 0) + "%");
  };
  play.onclick = () => { v.paused ? v.play().catch(() => {}) : v.pause(); };
  $("#arpBack").onclick = () => { v.currentTime = Math.max(0, v.currentTime - 10); };
  $("#arpFwd").onclick = () => { v.currentTime = Math.min(v.duration || 1e9, v.currentTime + 10); };
  seek.oninput = () => { if (v.duration) v.currentTime = (Number(seek.value) / 1000) * v.duration; };
  $("#arpMute").onclick = () => { v.muted = !v.muted; $("#arpMute").innerHTML = v.muted ? ICON.mute : ICON.vol; };
  $("#arpRate").onchange = e => { v.playbackRate = Number(e.target.value); };
  $("#arpQual").onchange = e => { if (AR.hls) AR.hls.currentLevel = Number(e.target.value); };
  $("#arpPip").onclick = () => { if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {}); else v.requestPictureInPicture && v.requestPictureInPicture().catch(() => {}); };
  $("#arpFs").onclick = () => {
    const box = $("#arPlayer");
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else box.requestFullscreen && box.requestFullscreen().catch(() => {});
  };

  v.addEventListener("timeupdate", paint);
  v.addEventListener("play", () => { paint(); arCtlShow(); });
  v.addEventListener("pause", () => { paint(); $("#arpCtl").classList.add("on"); });
  v.addEventListener("loadedmetadata", paint);
  v.addEventListener("click", () => { v.paused ? v.play().catch(() => {}) : v.pause(); });
  v.addEventListener("error", () => {
    $("#arpNote").innerHTML = `<span style="color:#ffb0b0">تعذّر تشغيل هذا السيرفر</span> — جرّب سيرفرًا آخر أو الفتح الخارجي ↗`;
  });
  v.addEventListener("timeupdate", () => arSaveProgress(v.currentTime, v.duration));
  stage.addEventListener("mousemove", arCtlShow);
  stage.addEventListener("touchstart", arCtlShow, { passive: true });
  paint();

  $("#arpNote").innerHTML = `تشغيل مباشر (${esc(String(s.type).toUpperCase())}) عبر بروكسي السيرفر · السرعة والجودة من الأزرار بالأسفل`;
}

(function bindArUi() {
  const close = $("#arpClose");
  if (close) close.addEventListener("click", closeArPlayer);
  const open = $("#arpOpen");
  if (open) open.addEventListener("click", () => {
    const u = open.dataset.url;
    if (u) window.open(u, "_blank", "noopener");
  });
  const fav = $("#arpFav");
  if (fav) fav.addEventListener("click", () => { if (AR.cur) toggleFavAr(AR.cur); });
  document.addEventListener("keydown", e => {
    const open2 = !$("#arPlayer").classList.contains("hide");
    if (!open2) return;
    const v = $("#arpVideo");
    if (e.key === "Escape") return closeArPlayer();
    if (!v) return;
    if (e.key === " " || e.code === "Space") { e.preventDefault(); v.paused ? v.play() : v.pause(); }
    if (e.key === "ArrowRight") v.currentTime += 10;
    if (e.key === "ArrowLeft") v.currentTime = Math.max(0, v.currentTime - 10);
    if (e.key.toLowerCase() === "m") { v.muted = !v.muted; $("#arpMute").innerHTML = v.muted ? ICON.mute : ICON.vol; }
    if (e.key.toLowerCase() === "f") $("#arpFs").click();
    arCtlShow();
  });

  const q = $("#arQ"), btn = $("#arSearchBtn");
  const doSearch = () => {
    AR.q = (q.value || "").trim();
    AR.page = 1;
    loadAr(true);
  };
  if (btn) btn.addEventListener("click", doSearch);
  if (q) q.addEventListener("keydown", e => { if (e.key === "Enter") doSearch(); });

  const all = $("#arAllBtn");
  if (all) all.addEventListener("click", () => {
    AR.all = !AR.all;
    LS.set("arAll", AR.all);
    AR.q = AR.all ? (q ? (q.value || "").trim() : "") : "";
    renderArabic();
  });
})();

/* ---------------- navigation ---------------- */
const VIEWS = ["home", "search", "library", "browse", "sections", "history", "sources", "arabic", "detail", "settings"];
function go(v) {
  S.view = v;
  VIEWS.forEach(x => { const n = $("#view-" + x); if (n) n.classList.toggle("hide", x !== v); });
  $$("#tabs button, #deskNav button").forEach(b => b.classList.toggle("on", b.dataset.go === v));
  window.scrollTo(0, 0);
  if (v === "search") renderSearch();
  if (v === "library") renderLibrary();
  if (v === "sources") renderSources();
  if (v === "history") renderHistory();
  if (v === "sections") renderSections();
  if (v === "arabic") renderArabic();
}
document.addEventListener("click", e => { if (e.target.closest("#browseBack")) go("home"); });
$$("#tabs button, #deskNav button").forEach(b => b.addEventListener("click", () => {
  if (b.dataset.go === "browse") return openLibrary();   // تبويب المكتبة
  go(b.dataset.go);
}));

/* ---------------- settings ---------------- */
$("#swAuto").classList.toggle("on", S.auto);
$("#swAuto").addEventListener("click", () => {
  S.auto = !S.auto; LS.set("auto", S.auto);
  $("#swAuto").classList.toggle("on", S.auto);
  toast(S.auto ? "التشغيل التلقائي: مفعّل" : "التشغيل التلقائي: مغلق");
});
$("#swProxy").classList.toggle("on", S.proxy);
$("#swProxy").addEventListener("click", () => {
  S.proxy = !S.proxy; LS.set("proxy", S.proxy);
  $("#swProxy").classList.toggle("on", S.proxy);
  toast(S.proxy ? "البث عبر السيرفر" : "البث المباشر من المصدر");
});
(function renderDefQ() {
  const box = $("#defQ");
  QUALS.slice(0, 3).forEach(q => {
    const b = el("button", "chip" + (S.defQ === q ? " on" : ""), q);
    b.style.padding = "6px 10px"; b.style.fontSize = "11.5px";
    b.addEventListener("click", () => {
      S.defQ = q; LS.set("defq", q);
      box.querySelectorAll(".chip").forEach(x => x.classList.toggle("on", x.textContent === q));
    });
    box.appendChild(b);
  });
})();
const ch = $("#clearHistory");
if (ch) ch.addEventListener("click", () => {
  S.prog = {}; saveLocal();
  toast("تم مسح السجل"); renderHistory();
});
const os = $("#openSources");
if (os) os.addEventListener("click", () => go("sources"));

const oh = $("#openHistory");
if (oh) oh.addEventListener("click", () => go("history"));

$("#clearData").addEventListener("click", () => {
  S.fav = []; S.later = []; S.prog = {}; saveLocal();
  Object.keys(localStorage).filter(k => k.startsWith("cn3_") && !["cn3_token", "cn3_user"].includes(k))
    .forEach(k => localStorage.removeItem(k));
  toast("تم مسح البيانات المحلية"); renderHome();
});

/* ---------------- boot ---------------- */
$("#q").addEventListener("input", e => {
  S.query = e.target.value;
  clearTimeout(searchTimer);
  if (S.view !== "search") go("search");
  searchTimer = setTimeout(renderSearch, 420);
});
$("#heroPrev").addEventListener("click", () => goSlide(HERO.i - 1, true));
$("#heroNext").addEventListener("click", () => goSlide(HERO.i + 1, true));

async function detectMode() {
  if (location.protocol === "file:") return "direct";
  // ثلاث محاولات: السيرفر المحلي يرد فورًا، لكن أول تحميل قد يكون مشغولًا
  for (const ms of [2500, 4000, 7000]) {
    try {
      const h = await apiGet("/api/ping", { timeout: ms });
      if (h && h.ok) { S.mode = "api"; setVersion(h.version); return "api"; }
    } catch { await new Promise(r => setTimeout(r, 400)); }
  }
  return "direct";
}
window.Cinema = { S, REG, version: VERSION };   // للتشخيص من الكونسول

/* ---------------- روابط مباشرة ---------------- */
/* #library يفتح مكتبة الأفلام، و#browse=arabic يفتح قسماً محدداً — مفيد للتحديث والمشاركة */
/** يفتح رابطاً مباشراً بعد جهوزية الواجهة: #library · #browse=key · #item=id · #play=id */
async function openDeepLink() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  if (!h) return;
  if (h === "library") return openLibrary();
  if (h === "login") return openAuth();
  if (h === "signup") { openAuth(); return authSetTab("register"); }
  if (h.startsWith("browse=")) return openBrowse(h.slice(7), "");
  if (h.startsWith("item=") || h.startsWith("play=")) {
    const play = h.startsWith("play=");
    const id = h.slice(play ? 5 : 5);
    if (!item(id)) {                       // العمل غير مسجّل بعد (رابط خارجي) → اجلبه
      try { const full = await fetchItem(id); if (full) reg(full); } catch { return toast("تعذّر جلب هذا العمل"); }
    }
    await openDetail(id);
    if (play) setTimeout(() => { const b = $("#dplay"); if (b && !b.disabled) b.click(); }, 700);
  }
}

(async function boot() {
  S.mode = await detectMode();
  applyOwnerUI();
  if (S.mode === "api") {
    try { const s = await apiGet("/api/sources"); S.sources = (s.sources || []).map(x => ({ ...x, short: x.short || (x.id === "archive" ? "IA" : "TV") })); } catch {}
  }
  renderHome();
  renderChips();
  openDeepLink();
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
})();

/* ================= social UI (تقييم · تعليقات · غرفة) ================= */
async function fillSocial(it) {
  const box = $("#dsocial");
  if (!box || !it) return;
  box.innerHTML = `<div class="social">
    <div class="ratebox">
      <h3>قيّم هذا العمل <em id="rateAvg">—</em></h3>
      <div class="stars" id="stars">${[1, 2, 3, 4, 5].map(n => `<span data-v="${n}">★</span>`).join("")}</div>
      <div class="rateinfo" id="rateInfo">جارٍ التحميل…</div>
    </div>
    <div class="partybox">
      <h3>غرفة مشاهدة <em>شاهدوا معًا بتزامن</em></h3>
      <div class="row2">
        <button class="btn primary" id="partyNew" style="flex:1">إنشاء غرفة</button>
        <input class="inp" id="partyCode" placeholder="رمز الغرفة" maxlength="6">
        <button class="btn ghost" id="partyJoin">دخول</button>
      </div>
      <div class="rateinfo">شارك الرمز مع أصدقائك — التشغيل يتزامن عند الجميع، والمضيف فقط يتحكم.</div>
    </div>
    <div class="comments">
      <h3>التعليقات <em id="cCount">0</em></h3>
      <div class="cbox"><input id="cInput" placeholder="اكتب تعليقًا…" maxlength="600"><button class="btn primary" id="cSend" style="padding:0 16px">إرسال</button></div>
      <div id="cList"></div>
    </div>
  </div>`;

  const paintStars = (mine, avg) => {
    $$("#stars span").forEach(sp => sp.classList.toggle("on", +sp.dataset.v <= (mine || Math.round(avg || 0))));
  };
  try {
    const r = await apiGet("/api/items/" + encodeURIComponent(it.id) + "/rating");
    paintStars(r.mine, r.avg);
    const avgEl = $("#rateAvg"); if (avgEl) avgEl.textContent = r.count ? `★ ${r.avg} (${r.count})` : "لا تقييمات";
    const infoEl = $("#rateInfo"); if (infoEl) infoEl.textContent = r.mine ? `تقييمك: ${r.mine} من 5` : "اضغط نجمة للتقييم";
  } catch {}
  $$("#stars span").forEach(sp => sp.addEventListener("click", async () => {
    if (!S.user) { openAuth(); return; }
    try {
      const r = await apiPost("/api/items/" + encodeURIComponent(it.id) + "/rating", { value: +sp.dataset.v });
      paintStars(r.mine, r.avg);
      $("#rateAvg").textContent = `★ ${r.avg} (${r.count})`;
      $("#rateInfo").textContent = `شكرًا — تقييمك ${r.mine} من 5`;
      toast("تم حفظ تقييمك");
    } catch (e) { toast(e.message); }
  }));

  const pn = $("#partyNew"); if (pn) pn.addEventListener("click", () => startParty(it));
  const pj = $("#partyJoin"); if (pj) pj.addEventListener("click", () => {
    const c = $("#partyCode").value.trim();
    if (c.length < 4) { toast("أدخل رمز الغرفة"); return; }
    joinParty(c);
  });

  const paint = list => {
    const cnt = $("#cCount"); if (cnt) cnt.textContent = list.length;
    const box2 = $("#cList"); if (!box2) return;
    box2.innerHTML = list.length ? list.map(c => `
      <div class="citem" data-c="${esc(c.id)}">
        <div class="cav">${esc((c.name || "?").slice(0, 1).toUpperCase())}</div>
        <div class="cbody">
          <b>${esc(c.name)} <span>${new Date(c.at).toLocaleDateString("ar")}</span></b>
          <p>${esc(c.text)}</p>
          <div class="cact">
            <button data-like="${esc(c.id)}">♥ ${(c.likes || []).length}</button>
            ${S.user && (S.user.id === c.uid || S.user.admin) ? `<button data-del="${esc(c.id)}">حذف</button>` : ""}
          </div>
        </div>
      </div>`).join("") : `<div class="empty" style="padding:16px 0">لا تعليقات بعد — كن الأول</div>`;
    $$("#cList [data-like]").forEach(b => b.addEventListener("click", async () => {
      if (!S.user) { openAuth(); return; }
      try { const r = await apiPost("/api/comments/" + b.dataset.like + "/like", {}); b.textContent = "♥ " + r.likes; b.classList.toggle("on", r.liked); }
      catch (e) { toast(e.message); }
    }));
    $$("#cList [data-del]").forEach(b => b.addEventListener("click", async () => {
      try { await apiPost("/api/comments/" + b.dataset.del + "/delete", {}); loadComments(); }
      catch (e) { toast(e.message); }
    }));
  };
  const loadComments = async () => {
    try { const r = await apiGet("/api/items/" + encodeURIComponent(it.id) + "/comments"); paint(r.comments || []); }
    catch { paint([]); }
  };
  const cs = $("#cSend"); if (cs) cs.addEventListener("click", async () => {
    if (!S.user) { openAuth(); return; }
    const input = $("#cInput"), text = input.value.trim();
    if (text.length < 2) { toast("التعليق قصير"); return; }
    try {
      await apiPost("/api/items/" + encodeURIComponent(it.id) + "/comments", { text });
      input.value = ""; loadComments(); toast("نُشر تعليقك");
    } catch (e) { toast(e.message); }
  });
  const ci = $("#cInput"); if (ci) ci.addEventListener("keydown", e => { if (e.key === "Enter") $("#cSend").click(); });
  loadComments();
}
