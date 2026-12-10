'use strict';
/**
 * اختبار المصادر العربية بلا إنترنت:
 * يشتغل سيرفر وهمي على 127.0.0.1:9090 يحاكي صفحات المواقع الستة،
 * ثم يشغّل سيرفر المنصة على 8099 ويختبر كل نقاط النهاية.
 * التشغيل: node test/ar.js
 */
const http = require('http');
const path = require('path');
const fs = require('fs');

const MOCK_PORT = 9090;
const APP_PORT = 8099;
const M = `http://127.0.0.1:${MOCK_PORT}`;

/* ---------------- صفحات وهمية ---------------- */
const pad = s => s + '<p>' + 'محتوى تجريبي '.repeat(60) + '</p>';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d1b2a90000000049454e44ae426082', 'hex');

const PAGES = {
  // CimaWbas
  '/cima/': { body: pad('<h1>CimaWbas</h1>') },
  '/cima/category.php?cat=online-movies3&page=1': {
    body: pad(`<a href="/watch.php?vid=abc123"><img src="/posters/1.jpg" alt="فيلم تجريبي 1"></a>
      <a href="/watch.php?vid=abc123"><img src="/posters/1.jpg" alt="مكرر"></a>
      <a href="/watch.php?vid=def456"><img src="/posters/2.jpg" title="فيلم تجريبي 2"></a>
      <a href="?cat=online-movies3&page=2">2</a><a href="?cat=online-movies3&page=3">3</a>`),
  },
  '/cima/watch.php?vid=abc123': {
    body: `<script>var s1="https://cdn.example.com/cima/abc/index.m3u8";var s2="https://cdn.example.com/cima/abc/720.mp4";</script>`,
  },

  // Shoffree
  '/shof/': { body: pad('<h1>Shoffree</h1>') },
  '/shof/movies': {
    body: pad(`<a href="${M}/shof/movie/123"><img data-src="https://img.example.com/shof1.jpg" alt="فيلم شوف 1"></a>
      <a href="${M}/shof/movie/456"><img data-src="https://img.example.com/shof2.jpg" alt="فيلم شوف 2"></a>
      <a href="${M}/shof/movies/page/2">2</a>`),
  },
  '/shof/movie/123': { body: `<a href="${M}/shof/streem/watch/movie/123">watch</a>` },

  // Shooflive (WordPress)
  '/shool/wp-json/wp/v2': { json: { namespaces: ['wp/v2'] } },
  '/shool/wp-json/wp/v2/categories': { json: [{ id: 5, name: 'أكشن', count: 12 }, { id: 6, name: 'فارغ', count: 0 }] },
  '/shool/wp-json/wp/v2/movies': {
    json: [{ slug: 'heat', title: { rendered: 'Heat &amp; Fire' }, _embedded: { 'wp:featuredmedia': [{ source_url: 'https://img.example.com/sl1.jpg' }] } }],
    headers: { 'X-WP-TotalPages': '3' },
  },
  '/shool/movies/heat/': {
    body: `<iframe src="https://ok.ru/videoembed/111"></iframe>
      <div data-src="https://www.youtube.com/embed/xyz"></div>
      <script src="https://fonts.googleapis.com/x.js"></script>`,
  },

  // AloyTV
  '/aloy/wp-json/wp/v2': { json: { namespaces: ['wp/v2'] } },
  '/aloy/wp-json/wp/v2/categories': { json: [{ id: 9, name: 'أفلام 2026', count: 40 }] },
  '/aloy/wp-json/wp/v2/posts': {
    json: [{
      slug: 'the-film', title: { rendered: 'الفيلم' }, date: '2026-01-02',
      _embedded: { 'wp:featuredmedia': [{ source_url: 'https://img.example.com/al1.jpg' }], 'wp:term': [[{ name: 'مسلسلات' }]] },
    }],
    headers: { 'X-WP-TotalPages': '7' },
  },
  '/aloy/watch/the-film/servers/': { body: `<a data-url="https://ok.ru/videoembed/222">ok</a><a data-url="https://vk.com/video_ext.php?oid=1">vk</a>` },
  '/videoembed/222': {
    body: `<div id="v" data-options="{&quot;flashvars&quot;:{&quot;metadata&quot;:&quot;{\\&quot;videos\\&quot;:[{\\&quot;name\\&quot;:\\&quot;720p\\&quot;,\\&quot;url\\&quot;:\\&quot;https://cdn.example.com/ok/720.mp4\\&quot;}],\\&quot;hlsManifestUrl\\&quot;:\\&quot;https://cdn.example.com/ok/live.m3u8\\&quot;}&quot;}}"></div>`,
  },

  // Akwams
  '/akw/': { body: pad('<h1>Akwams</h1>') },
  '/akw/movies': {
    body: pad(`<a href="${M}/akw/category/أفلام-اجنبية/">افلام اجنبية</a>
      <a href="${M}/akw/category/مسلسلات/">مسلسلات</a>`),
  },
  '/akw/category/أفلام-اجنبية/': {
    body: pad(`<div class="entry-box"><div class="entry-title"><a href="${M}/akw/movie/film-one/">فيلم وان</a></div>
      <img data-src="https://img.example.com/ak1.jpg"></div>
      <div class="entry-box"><div class="entry-title"><a href="${M}/akw/series/show-one/">مسلسل وان</a></div>
      <img data-src="https://img.example.com/ak2.jpg"></div>
      <a href="?page=2">2</a>`),
  },
  '/akw/movie/film-one/watch': {
    body: `<script>var x='https://mixdrop.ag/e/abc123';</script>`,
  },
  '/e/abc123': {
    body: `<script>eval(function(p,a,c,k,e,d){e=function(c){return c};if(!''.replace(/^/,String)){while(c--){d[c]=k[c]||c}k=[function(e){return d[e]}];e=function(){return'\\\\w+'};c=1};while(c--){if(k[c]){p=p.replace(new RegExp('\\\\b'+e(c)+'\\\\b','g'),k[c])}}return p}('wurl="0"',36,1,'https://cdn.example.com/akw/film.mp4'.split('|'),0,{}))</script>`,
  },

  // AlwanLive
  '/alwan/': { body: pad('<h1>AlwanLive</h1>') },
  '/alwan/app.js': {
    body: `var ch=[{id:1,name:"القناة الأولى",url:"https://cdn.example.com/ch1.m3u8"},{id:2,name:"القناة الثانية",url:"https://cdn.example.com/ch2.m3u8"}];
var srv={
1:["https://cdn.example.com/ch1-a.m3u8","https://cdn.example.com/ch1-b.m3u8"]
};`,
  },

  // وسائط
  '/media/poster.png': { png: true },
  '/media/index.m3u8': {
    body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXTINF:6,\nseg1.ts\n#EXTINF:6,\n/media/seg2.ts\n',
    headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
  },
  '/media/seg1.ts': { body: 'SEGMENT-ONE' },
};

function mockServer() {
  return http.createServer((req, res) => {
    const u = new URL(req.url, M);
    const key = decodeURIComponent(u.pathname) + (u.search || '');
    const page = PAGES[key] || PAGES[decodeURIComponent(u.pathname)];

    if (req.method === 'POST' && u.pathname === '/shof/streem/sources/movie/123') {
      let body = '';
      req.on('data', c => { body += c; });
      req.on('end', () => {
        const online = /server=2/.test(body);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(online
          ? { server_status: 'online', sources: [{ file: 'https://cdn.example.com/shof/123/index.m3u8', label: 'سيرفر 2', type: 'hls' }] }
          : { server_status: 'offline', sources: [] }));
      });
      return;
    }

    if (!page) { res.writeHead(404, { 'Content-Type': 'text/html' }); return res.end('not found'); }
    if (page.png) { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(PNG); }
    if (page.json) {
      res.writeHead(200, { 'Content-Type': 'application/json', ...(page.headers || {}) });
      return res.end(JSON.stringify(page.json));
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...(page.headers || {}) });
    res.end(page.body || '');
  });
}

/* ---------------- أدوات ---------------- */
let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name, extra ? '→ ' + JSON.stringify(extra).slice(0, 300) : ''); }
};
const get = async (p) => {
  const r = await fetch(`http://127.0.0.1:${APP_PORT}${p}`);
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, headers: r.headers };
};

/** تحويل نطاقات السيرفرات الخارجية إلى السيرفر الوهمي (ok.ru و mixdrop في اختبارنا). */
function shimFetch() {
  const real = global.fetch;
  global.fetch = (input, init) => {
    const u = typeof input === 'string' ? input : (input && input.url) || '';
    const m = u.match(/^https?:\/\/(?:www\.)?(?:ok\.ru|mixdrop\.ag|mxdrop\.click)(\/.*)$/i);
    return real(m ? M + m[1] : input, init);
  };
}

(async function main() {
  const mock = mockServer();
  await new Promise(r => mock.listen(MOCK_PORT, '127.0.0.1', r));
  shimFetch();

  process.env.AR_CIMA_BASE = M + '/cima';
  process.env.AR_SHOF_BASE = M + '/shof';
  process.env.AR_SHOOFL_BASE = M + '/shool';
  process.env.AR_ALOY_BASE = M + '/aloy';
  process.env.AR_AKW_BASE = M + '/akw';
  process.env.AR_ALWAN_BASE = M + '/alwan';
  process.env.AR_ALLOW_LOCAL = '1';
  process.env.PORT = String(APP_PORT);
  process.env.HOST = '127.0.0.1';
  process.env.LOG_LEVEL = 'error';
  process.env.RATE_MAX = '10000';

  const server = require(path.join(__dirname, '..', 'server', 'index.js'));
  if (!server.listening) await new Promise(r => server.once('listening', r));
  // لا نضرب الأرشيف الحقيقي في هذا الاختبار
  process.env.TMDB_MOCK = '1';

  try {
    console.log('\n[1] قائمة المصادر');
    const src = await get('/api/ar/sources');
    ok(src.json && src.json.ok && src.json.sources.length === 7, 'سبعة مصادر (الستة + كتالوج TMDB)', src.json);
    ok(src.json.sources.map(s => s.id).join(',') === 'cimawbas,shoffree,shooflive,aloytv,akwams,alwanlive,tmdb-ar', 'الترتيب والمعرّفات');

    console.log('\n[2] CimaWbas');
    let j = await get('/api/ar/list?src=cimawbas&kind=movie');
    ok(j.json.ok && j.json.items.length === 2, 'قائمة الأفلام (بلا تكرار)', j.json);
    ok(j.json.maxPage === 3, 'عدد الصفحات من الروابط', { maxPage: j.json.maxPage });
    ok(/^ar:cimawbas:abc123$/.test(j.json.items[0].id), 'ترميز المعرّف', j.json.items[0]);
    ok(j.json.items[0].poster.startsWith('/api/ar/img?u='), 'البوستر عبر بروكسي');
    j = await get('/api/ar/resolve?src=cimawbas&id=' + encodeURIComponent('ar:cimawbas:abc123'));
    ok(j.json.ok && j.json.sources.length === 2, 'استخراج m3u8 + mp4', j.json);
    ok(j.json.sources[0].playUrl.startsWith('/api/ar/proxy?url='), 'روابط التشغيل عبر البروكسي');

    console.log('\n[3] Shoffree');
    j = await get('/api/ar/list?src=shoffree&kind=movie');
    ok(j.json.ok && j.json.items.length === 2, 'قائمة الأفلام', j.json);
    ok(j.json.maxPage === 2, 'الترقيم', { maxPage: j.json.maxPage });
    const shofId = encodeURIComponent(j.json.items[0].id);
    j = await get('/api/ar/resolve?src=shoffree&id=' + shofId);
    ok(j.json.ok && j.json.sources[0].url.includes('/shof/123/'), 'POST على السيرفر المتاح (server=2)', j.json);
    ok(j.json.sources[0].type === 'hls', 'نوع HLS');

    console.log('\n[4] Shooflive');
    j = await get('/api/ar/cats?src=shooflive&kind=movie');
    ok(j.json.cats.length === 1 && j.json.cats[0].label === 'أكشن', 'تصنيفات بلا الفارغة', j.json);
    j = await get('/api/ar/list?src=shooflive&kind=movie');
    ok(j.json.ok && j.json.items[0].title === 'Heat & Fire', 'فكّ ترميز العنوان', j.json.items[0]);
    ok(j.json.maxPage === 3, 'الترقيم من X-WP-TotalPages (كان مثبتًا على 1)', { maxPage: j.json.maxPage });
    j = await get('/api/ar/resolve?src=shooflive&id=' + encodeURIComponent('ar:shooflive:movies/heat'));
    ok(j.json.ok && j.json.sources.length === 2, 'سيرفرات مضمّنة بلا ضوضاء (fonts محجوب)', j.json);
    ok(j.json.sources.every(s => s.type === 'iframe'), 'نوع iframe');

    console.log('\n[5] AloyTV');
    j = await get('/api/ar/list?src=aloytv&kind=movie');
    ok(j.json.ok && j.json.items.length === 1, 'قائمة posts', j.json);
    ok(j.json.maxPage === 7, 'الترقيم', { maxPage: j.json.maxPage });
    j = await get('/api/ar/resolve?src=aloytv&id=' + encodeURIComponent('ar:aloytv:the-film'));
    ok(j.json.ok && j.json.sources.length === 2, 'فكّ ok.ru إلى MP4 + HLS', j.json);
    ok(j.json.sources[0].url === 'https://cdn.example.com/ok/720.mp4', 'ملف MP4 مباشر');

    console.log('\n[6] Akwams');
    j = await get('/api/ar/cats?src=akwams&kind=movie');
    ok(j.json.cats.length === 1 && /افلام/.test(j.json.cats[0].label), 'تصنيفات الأفلام فقط', j.json);
    j = await get('/api/ar/list?src=akwams&kind=movie');
    ok(j.json.ok && j.json.items.length === 2, 'قائمة entry-box', j.json);
    ok(j.json.items[0].title === 'فيلم وان', 'عنوان من entry-title', j.json.items[0]);
    j = await get('/api/ar/resolve?src=akwams&id=' + encodeURIComponent('ar:akwams:' + M + '/akw/movie/film-one/'));
    ok(j.json.ok && j.json.sources[0].url === 'https://cdn.example.com/akw/film.mp4', 'فكّ Packer واستخراج wurl', j.json);

    console.log('\n[7] AlwanLive');
    j = await get('/api/ar/list?src=alwanlive&kind=live');
    ok(j.json.ok && j.json.items.length === 2, 'قنوات مباشرة', j.json);
    ok(j.json.items[0].type === 'قناة', 'نوع «قناة»', j.json.items[0]);
    j = await get('/api/ar/list?src=alwanlive&kind=live&q=' + encodeURIComponent('الثانية'));
    ok(j.json.items.length === 1, 'بحث داخل القنوات', j.json);
    j = await get('/api/ar/resolve?src=alwanlive&id=' + encodeURIComponent('ar:alwanlive:1'));
    ok(j.json.ok && j.json.sources.length === 3, 'سيرفرات القناة (خريطتان + الافتراضي)', j.json);

    console.log('\n[8] البروكسي');
    let r = await get('/api/ar/proxy?url=' + encodeURIComponent(M + '/media/index.m3u8'));
    ok(r.text.includes('#EXT-X-KEY:METHOD=AES-128,URI="/api/ar/proxy?url='), 'إعادة كتابة URI للمفتاح', r.text.slice(0, 200));
    ok(r.text.includes('/api/ar/proxy?url=' + encodeURIComponent(M + '/media/seg1.ts')), 'تحويل المقاطع النسبية', r.text.slice(0, 300));
    ok((r.headers.get('content-type') || '').includes('mpegurl'), 'نوع المحتوى m3u8');
    r = await get('/api/ar/proxy?url=' + encodeURIComponent('http://127.0.0.1:9090/media/seg1.ts'));
    ok(r.status === 200 && r.text === 'SEGMENT-ONE', 'تمرير مقطع TS', { status: r.status });
    r = await get('/api/ar/img?u=' + encodeURIComponent(M + '/media/poster.png'));
    ok(r.status === 200 && (r.headers.get('content-type') || '').includes('image/png'), 'بروكسي الصور', { status: r.status });
    r = await get('/api/ar/proxy?url=' + encodeURIComponent('http://169.254.169.254/latest/meta-data/'));
    ok(r.status === 403, 'رفض العنوان الداخلي (SSRF)', { status: r.status });

    console.log('\n[9] كتالوج TMDB العربي');
    j = await get('/api/ar/list?src=tmdb-ar&kind=movie');
    ok(j.json.ok && j.json.items.length === 2, 'قائمة الأفلام العربية من TMDB (mock)', j.json);
    ok(j.json.items[0].playable === false, 'مصدر استكشاف بلا تشغيل مباشر', j.json.items[0]);
    ok(j.json.items[0].rating === 7.4 && j.json.items[0].type === 'فيلم', 'التقييم والنوع', j.json.items[0]);
    j = await get('/api/ar/resolve?src=tmdb-ar&id=' + encodeURIComponent('ar:tmdb-ar:900001'));
    ok(j.json.ok === false && /استكشاف/.test(j.json.error), 'resolve يعيد سببًا واضحًا', j.json);

    console.log('\n[10] البحث الموحّد');
    j = await get('/api/ar/search?q=' + encodeURIComponent('فيلم'));
    ok(j.json.ok && j.json.groups.length === 7, 'سبع مجموعات', j.json.groups);
    ok(j.json.items.length >= 3, 'دمج النتائج من عدة مصادر', j.json.items.length);
    ok(j.json.items.every(i => i.source && i.sourceName), 'كل نتيجة تحمل مصدرها');
    ok(new Set(j.json.items.map(i => i.title)).size === j.json.items.length, 'بلا تكرار بالعنوان');
    const shofHit = j.json.items.find(i => i.source === 'shoffree');
    ok(!!shofHit, 'نتيجة من Shoffree (فلترة محلية)');
    j = await get('/api/ar/search?q=' + encodeURIComponent('القناة'));
    ok(j.json.items.some(i => i.kind === 'live'), 'البحث يغطي القنوات');
    j = await get('/api/ar/search?q=a');
    ok(j.status === 400, 'أقل من حرفين → 400', { status: j.status });

    console.log('\n[11] التحقق والفحص');
    j = await get('/api/ar/health');
    ok(j.json.ok && Object.keys(j.json.sources).length === 7, 'فحص السبعة', j.json);
    ok(j.json.sources.cimawbas.ok === true, 'cimawbas متصل في الوهمي');
    j = await get('/api/ar/list?src=nope');
    ok(j.status === 404, 'مصدر غير معروف → 404', { status: j.status });
    j = await get('/api/ar/list?src=alwanlive&kind=movie');
    ok(j.status === 400, 'نوع غير مدعوم → 400', { status: j.status });
    j = await get('/api/sources');
    ok(j.json.sources.filter(s => s.ar).length === 7, 'المصادر العربية تظهر في /api/sources');

    console.log('\n[12] الملفات الثابتة');
    r = await get('/assets/vendor/hls.min.js');
    ok(r.status === 200 && r.text.length > 100000, 'hls.js محلي', { status: r.status, len: r.text.length });
    r = await get('/');
    ok(r.text.includes('view-arabic') && r.text.includes('arpStage'), 'الواجهة تحتوي تبويب المصادر العربية');
  } finally {
    server.close();
    mock.close();
    try { fs.rmSync(path.join(__dirname, '..', 'data'), { recursive: true, force: true }); } catch {}
    console.log(`\nالنتيجة: ${pass} ناجح · ${fail} فاشل`);
    process.exit(fail ? 1 : 0);
  }
})().catch(e => { console.error('فشل الاختبار:', e); process.exit(1); });
