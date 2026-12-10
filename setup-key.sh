#!/usr/bin/env bash
# ضع مفتاح TMDB في .env — ثم شغّل ./start.sh
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "✘ Node.js غير مثبّت. حمّله من https://nodejs.org"
  exit 1
fi
node set-key.js
echo
echo "بعد حفظ المفتاح: شغّل ./start.sh"
