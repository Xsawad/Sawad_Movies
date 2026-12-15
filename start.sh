#!/usr/bin/env bash
# تشغيل موقع Sawad Movies كاملاً (بعد أي إعادة تشغيل للجهاز)
# الاستخدام:  bash ~/سينما-تور/start.sh
set -u
cd "$(dirname "$0")" || exit 1

echo "▶ إيقاف أي نسخة قديمة…"
fuser -k 3000/tcp 5055/tcp >/dev/null 2>&1
sleep 2

echo "▶ تشغيل مكتبة سينمانا (المنفذ 5055)…"
setsid python3 scripts/cinemana.py > /tmp/cine.log 2>&1 < /dev/null &
sleep 4

if [ ! -f .next/BUILD_ID ]; then
  echo "▶ لا يوجد بناء — جارٍ بناء الموقع (مرة واحدة فقط)…"
  npm run build > /tmp/next-build.log 2>&1
fi

echo "▶ تشغيل الموقع على كل الشبكة (المنفذ 3000)…"
setsid npm run start -- -H 0.0.0.0 > /tmp/next.log 2>&1 < /dev/null &
sleep 9

LAN_IP=$(hostname -I | awk '{print $1}')
echo
echo "✅ جاهز:"
echo "   من الجهاز نفسه : http://localhost:3000"
echo "   من الهاتف/الشبكة: http://${LAN_IP}:3000"
echo
curl -s -m 5 -o /dev/null -w "   فحص الموقع: %{http_code}\n" "http://127.0.0.1:3000/"
curl -s -m 5 -o /dev/null -w "   فحص المكتبة: %{http_code}\n" "http://127.0.0.1:5055/api/health"
