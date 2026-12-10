'use strict';
/**
 * فحص مكتبة الأفلام (11 قسماً) + فلتر «لا كلاسيكي» + الترجمات.
 * يعمل بلا إنترنت (يفحص البنية)، وعند توفر الشبكة يفحص النتائج الحقيقية.
 * التشغيل: node test/library.js
 */
const { spawn } = require('child_process');
const path = require('path');

const PORT = 8611;
const BASE = `http://127.0.0.1:${PORT}`;
let pass = 0, fail = 0, skip = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const sk = m => { skip++; console.log('  ⊘ ' + m); };

const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], {
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', LOG_LEVEL: 'error' },
  stdio: 'ignore',
});

const get = async (u, ms = 60000) => {
  const r = await fetch(BASE + u, { signal: AbortSignal.timeout(ms) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch {}
  return { status: r.status, headers: r.headers, txt, j };
};

(async () => {
  await new Promise(r => setTimeout(r, 2500));

  console.log('[1] الأقسام');
  const { j: cols } = await get('/api/collections');
  const keys = (cols.collections || []).map(c => c.key).filter(k => !k.startsWith('tm:'));
  ok(keys.length === 11, `11 قسماً (${keys.length})`);
  ok(!keys.includes('silent') && !keys.includes('noir'), 'لا يوجد قسم صامت/نوار');
  ok(keys.includes('features') && keys.includes('cartoons') && keys.includes('tv') && keys.includes('docs'),
    'الأقسام الأساسية موجودة');
  const titles = (cols.collections || []).map(c => c.title).join(' ');
  ok(!/كلاسيك|صامت|نوار/.test(titles), 'لا عنوان قسم كلاسيكي/صامت');

  console.log('[2] فلتر الحداثة (شبكة)');
  let net = true;
  try {
    const { j } = await get('/api/browse?c=features', 70000);
    if (!j || !j.items || !j.items.length) { sk('لا نتائج (بلا شبكة؟)'); net = false; }
    else {
      const years = j.items.map(i => parseInt(i.year, 10)).filter(Boolean);
      ok(years.length > 0 && Math.min(...years) >= 1975, `أصغر سنة = ${Math.min(...years)} (≥1975)`);
      ok(j.items.every(i => !/black[ -]and[ -]white|silent/i.test((i.title || '') + (i.desc || ''))),
        'لا عناوين أبيض وأسود/صامتة');
    }
  } catch { sk('تعذّر جلب الأرشيف'); net = false; }

  console.log('[3] صفوف الرئيسية');
  try {
    const { j } = await get('/api/home', 70000);
    ok(j.rows.length === 6, `6 صفوف (${j.rows.length})`);
    ok(!j.rows.some(r => /صامت|كلاسيك/.test(r.title || '')), 'لا صف كلاسيكي/صامت');
  } catch { sk('تعذّر جلب الرئيسية'); }

  console.log('[4] الترجمات');
  const bad = await get('/api/subs?u=http://evil.example/x.srt');
  ok(bad.status === 400, 'رفض رابط ترجمة غير تابع للأرشيف');
  if (net) {
    try {
      const { j } = await get('/api/items/ia%3ATheGhoul', 70000);
      const subs = (j.item && j.item.subtitles) || [];
      ok(Array.isArray(subs), 'الحقل subtitles موجود');
      if (subs.length) {
        const v = await get(subs[0].path, 40000);
        ok(v.status === 200 && /^WEBVTT/.test(v.txt), 'الترجمة تُخدم كـ WebVTT');
        ok(/^\d{2}:\d{2}:\d{2}\.\d{3} --> /m.test(v.txt), 'توقيتات WebVTT صحيحة');
      } else sk('لا ترجمة لهذا العمل');
    } catch { sk('تعذّر جلب العمل'); }
  }

  console.log(`\nالنتيجة: ${pass} ناجح · ${fail} فاشل · ${skip} متجاوز`);
  srv.kill('SIGKILL');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); srv.kill('SIGKILL'); process.exit(1); });
