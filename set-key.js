'use strict';
/**
 * set-key.js — يضع مفتاح TMDB في .env تلقائيًا.
 *
 *   node set-key.js
 *
 * يطلب منك لصق المفتاح، يتحقق من صيغته (v3 أو v4)، ويكتبه في المكان الصحيح.
 * المفتاح لا يُطبع على الشاشة ولا يُحفظ في أي مكان آخر.
 *
 * للتشغيل غير التفاعلي (سكربتات):  TMDB_KEY=... node set-key.js
 */
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { envPath, root } = require('./server/lib/env');

const FILE = envPath();

const isV4 = k => /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(k) && k.length > 60;
const isV3 = k => /^[a-f0-9]{32}$/i.test(k);

function validate(raw) {
  const k = String(raw || '').trim().replace(/^["']|["']$/g, '');
  if (!k) return { ok: false, msg: 'لم تُدخل أي شيء.' };
  if (/\s/.test(k)) return { ok: false, msg: 'المفتاح يحتوي مسافة — انسخه كاملًا مرة واحدة بلا فراغات.' };
  if (isV4(k)) return { ok: true, kind: 'token', key: k };
  if (isV3(k)) return { ok: true, kind: 'key', key: k };
  if (k.length > 60) return { ok: true, kind: 'token', key: k };   // توكن بصيغة مختلفة
  return {
    ok: false,
    msg: 'الصيغة غير معروفة. المتوقع: توكن v4 يبدأ بـ eyJ (طويل)، أو مفتاح v3 من 32 حرفًا.',
  };
}

/** يستبدل سطر المفتاح ويعلّق الآخر، ويحافظ على بقية الملف كما هو. */
function writeKey(kind, key) {
  let src = '';
  if (fs.existsSync(FILE)) src = fs.readFileSync(FILE, 'utf8');
  if (!src.trim()) {
    src = [
      'PORT=8080',
      'HOST=0.0.0.0',
      'SECRET=' + require('crypto').randomBytes(24).toString('hex'),
      'ADMIN_TOKEN=' + require('crypto').randomBytes(12).toString('hex'),
      'RATE_MAX=240',
      'LOG_LEVEL=info',
      'TMDB_REGION=IQ,IN,US',
      'TMDB_LANG=ar',
      'TMDB_MOCK=0',
      '',
    ].join('\n');
  }
  const lines = src.split(/\r?\n/);
  const setLine = (name, value) => {
    let found = false;
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^\s*#?\s*(TMDB_TOKEN|TMDB_API_KEY)\s*=/);
      if (!m || m[1] !== name) continue;
      lines[i] = `${name}=${value}`;
      found = true;
    }
    if (!found) lines.push(`${name}=${value}`);
  };
  const commentLine = name => {
    for (let i = 0; i < lines.length; i++) {
      if (new RegExp('^\\s*' + name + '\\s*=').test(lines[i])) lines[i] = '# ' + lines[i];
    }
  };
  if (kind === 'token') { setLine('TMDB_TOKEN', key); commentLine('TMDB_API_KEY'); }
  else { setLine('TMDB_API_KEY', key); commentLine('TMDB_TOKEN'); }

  // كتابة ذرّية: ملف مؤقت ثم إحلال
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, lines.join('\n').replace(/\n{3,}/g, '\n\n'), { mode: 0o600 });
  fs.renameSync(tmp, FILE);
  try { fs.chmodSync(FILE, 0o600); } catch { /* ويندوز لا يدعم */ }
}

function ask(question) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, ans => { rl.close(); resolve(ans); });
  });
}

(async () => {
  console.log('\n🎬 Sawad Movies — إعداد مفتاح TMDB');
  console.log('الملف: ' + path.relative(root(), FILE) + '\n');

  let input = process.env.TMDB_KEY || '';
  if (!input) {
    console.log('افتح https://www.themoviedb.org/settings/api وانسخ أحد السطرين:');
    console.log('  • API Read Access Token (v4) — يبدأ بـ eyJ');
    console.log('  • API Key (v3) — 32 حرفًا\n');
    input = await ask('الصق المفتاح ثم Enter (لن يظهر على الشاشة): ');
  }

  const v = validate(input);
  if (!v.ok) {
    console.error('\n✘ ' + v.msg);
    console.error('  لم يتم تغيير أي شيء. أعد المحاولة:  node set-key.js\n');
    process.exit(1);
  }

  writeKey(v.kind, v.key);
  console.log(`\n✔ حُفظ المفتاح (${v.kind === 'token' ? 'توكن v4' : 'مفتاح v3'}) في .env`);
  console.log('  لم يُطبع المفتاح على الشاشة، ولا يُرسل إلى أي جهة.\n');
  console.log('الخطوة التالية:  node server/index.js');
  console.log('ثم افتح:        http://localhost:8080');
  console.log('للتأكد من المفتاح: node test/doctor.js\n');
})();
