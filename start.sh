#!/usr/bin/env bash
# تشغيل سريع — يفحص Node ثم يشغّل السيرفر
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "✘ Node.js غير مثبّت. حمّله من https://nodejs.org (نسخة 18 أو أحدث)"
  exit 1
fi
[ -f .env ] || cp .env.example .env
echo "▶ Sawad Movies يعمل على http://localhost:${PORT:-8080}"
exec node server/index.js
