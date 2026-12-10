'use strict';
/**
 * فحص طبقة TMDB بلا إنترنت:
 *  1) مفتاح مرفوض (401) → تُعطّل الطبقة تلقائيًا وترجع للأرشيف.
 *  2) الوضع التجريبي (TMDB_MOCK=1) → تعمل القوائم من fixtures.
 * التشغيل: node test/tmdb.js
 */
process.env.TMDB_MOCK = '0';
process.env.TMDB_API_KEY = '0123456789abcdef0123456789abcdef';   // مفتاح شكله صحيح لكنه مرفوض
process.env.TMDB_TOKEN = '';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };

(async () => {
  const tmdb = require('../server/lib/sources/tmdb');

  console.log('[1] مفتاح مرفوض');
  ok(tmdb.configured() === true, 'يبدأ مفعّلًا (المفتاح موجود)');
  global.fetch = async () => ({ ok: false, status: 401, json: async () => ({}), headers: new Map() });
  let threw = false;
  try { await tmdb.list('trending'); } catch { threw = true; }
  ok(threw, 'الطلب يفشل بسبب 401');
  ok(tmdb.configured() === false, 'TMDB عُطّل تلقائيًا بعد 401');
  ok(/401/.test(tmdb.authError()), 'رسالة السبب واضحة');
  const h = await tmdb.health();
  ok(h.ok === false && h.auth === false, 'health يبلّغ عن مشكلة المصادقة');

  console.log('[2] الوضع التجريبي (fixtures)');
  delete require.cache[require.resolve('../server/lib/sources/tmdb')];
  process.env.TMDB_MOCK = '1';
  const mock = require('../server/lib/sources/tmdb');
  ok(mock.configured() === true, 'المفعّل في وضع MOCK');
  const rows = await mock.allRows(null, ['trending', 'popular']);
  ok(Array.isArray(rows) && rows.length === 2, 'allRows يرجّع صفين');
  ok((rows[0].items || []).length > 0, 'صف trending فيه عناصر من fixtures');
  const one = rows[0].items[0];
  ok(!!(one.id && one.title), 'العنصر مُطبَّع (id + title)');

  console.log('[3] خريطة القوائم');
  const keys = Object.keys(mock.LISTS || {});
  ok(keys.length >= 13, `كل قوائم TMDB متاحة (${keys.length})`);
  ok(keys.every(k => mock.LISTS[k].path && mock.LISTS[k].title), 'كل قائمة لها path وtitle');
  ok(!!mock.LISTS.arabic && /with_original_language/.test(JSON.stringify(mock.LISTS.arabic.params)),
    'قائمة عربية تستخدم with_original_language');

  console.log(`\nالنتيجة: ${pass} ناجح · ${fail} فاشل`);
  process.exit(fail ? 1 : 0);
})();
