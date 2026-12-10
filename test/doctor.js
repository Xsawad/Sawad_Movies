'use strict';
/** فحص سريع للبيئة قبل التشغيل: node، الشبكة، المصادر، ومفتاح TMDB. */
require('../server/lib/env').loadEnv();

const archive = require('../server/lib/sources/archive');
const tvmaze = require('../server/lib/sources/tvmaze');
const tmdb = require('../server/lib/sources/tmdb');

(async () => {
  const line = (ok, msg) => console.log((ok ? '✔' : '✘') + ' ' + msg);
  const note = msg => console.log('• ' + msg);

  line(Number(process.versions.node.split('.')[0]) >= 18, 'Node.js ' + process.version);

  for (const [name, mod] of [['Internet Archive', archive], ['TVMaze', tvmaze]]) {
    const t0 = Date.now();
    try {
      const r = await mod.health();
      line(r.ok, `${name}: ${r.ok ? 'متصل' : 'استجابة فارغة'} (${Date.now() - t0} مللي ثانية)`);
    } catch (e) { line(false, `${name}: ${e.message}`); }
  }

  // ─── TMDB: قلب الكتالوج الحديث ───
  if (!tmdb.configured()) {
    if (tmdb.hasPlaceholder()) line(false, 'TMDB: المفتاح في .env ما زال نصًا مؤقتًا');
    else line(false, 'TMDB: لا يوجد مفتاح');
    note('شغّل: node set-key.js   ثم أعد الفحص');
  } else if (tmdb.isMock()) {
    line(true, 'TMDB: وضع البيانات التجريبية (TMDB_MOCK=1)');
  } else {
    const t0 = Date.now();
    try {
      const r = await tmdb.health();
      if (r.ok) {
        line(true, `TMDB: متصل — ${r.count} عملًا في قائمة الرواج (${Date.now() - t0} مللي ثانية)`);
        note(`اللغة: ${process.env.TMDB_LANG || 'ar'} · المناطق: ${tmdb.REGIONS.join(' → ')}`);
      } else {
        line(false, 'TMDB: المفتاح موجود لكن الرد فارغ');
        note('تأكد أن المفتاح صحيح وغير مقيّد، ثم أعد المحاولة');
      }
    } catch (e) {
      const m = String(e.message || '');
      if (/HTTP (401|403)/.test(m)) {
        line(false, 'TMDB: المفتاح مرفوض (' + m + ') — أعد نسخه من themoviedb.org/settings/api');
        note('شغّل: node set-key.js  (يكتب المفتاح في .env بعد التحقق من صيغته)');
      } else if (/fetch failed|انتهت المهلة|ECONN|ENOTFOUND/i.test(m)) {
        line(false, 'TMDB: تعذّر الوصول إلى الشبكة (ليس خطأ في المفتاح)');
        note('السيرفر لا يصل إلى api.themoviedb.org — افتح المنفذ أو اضبط HTTPS_PROXY');
      } else {
        line(false, 'TMDB: ' + m);
      }
    }
  }

  console.log('\nإن ظهرت ✘ في الشبكة: تحقق من الاتصال أو اضبط HTTPS_PROXY.');
  console.log('للتشغيل: node server/index.js  →  http://localhost:8080\n');
})();
