'use strict';
/**
 * تحميل ملف .env بلا أي اعتماديات — يستخدمه السيرفر وأدوات الفحص.
 * لا يستبدل متغيّرًا موجودًا في البيئة (الأولوية للبيئة).
 */
const fs = require('fs');
const path = require('path');

const root = () => path.join(__dirname, '..', '..');
const envPath = () => path.join(root(), '.env');

function loadEnv(file) {
  const f = file || envPath();
  if (!fs.existsSync(f)) return false;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return true;
}

module.exports = { loadEnv, envPath, root };
