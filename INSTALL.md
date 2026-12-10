# دليل التثبيت — Sawad Movies

## المتطلبات
- **Node.js 18+** فقط. لا `npm install`، لا قاعدة بيانات خارجية.

---

## ١) ويندوز
1. ثبّت Node من nodejs.org (اختر LTS).
2. فك ضغط المشروع.
3. دبل كليك على **`start.bat`**.
4. افتح `http://localhost:8080`.

## ٢) لينكس / ماك
```bash
unzip Sawad_Movies_v8.zip && cd sawad-movies
chmod +x start.sh && ./start.sh
```

## ٣) Docker (أي نظام)
```bash
docker compose up -d --build
```

## ٤) Railway (الأسهل للنشر العام)
1. ارفع المشروع على GitHub.
2. Railway → New Project → Deploy from GitHub.
3. **Variables**: `SECRET` (عشوائي طويل)، `ADMIN_TOKEN`.
4. **Volume**: أضف Volume واربطه بـ`/app/data`.
5. افتح `https://<نطاقك>/api/diagnose` للتأكد.

## ٥) Render
`render.yaml` جاهز — Render → New → Blueprint → اختر المستودع.

---

## المفاتيح (اختيارية)
| المتغير | يفعّل |
|---|---|
| `TMDB_API_KEY` / `TMDB_TOKEN` | كتالوج حديث: أفلام ومسلسلات، تقييمات، إعلانات، مواسم وحلقات، روابط المنصات الرسمية |
| `TMDB_REGION` | منطقة روابط المشاهدة (افتراضي `IQ,IN,US`) |
| `ANILIST_MOCK=1` | بيانات أنمي تجريبية (للاختبار فقط) |
| `TMDB_MOCK=1` | بيانات TMDB تجريبية |
| `HTTPS_PROXY` | إن كنت خلف بروكسي (يتطلب `npm i undici`) |

**إعداد مفتاح TMDB بأمر واحد:**
```bash
node set-key.js      # يطلب المفتاح، يتحقق منه، ويكتبه في .env
# ويندوز: دبل كليك على setup-key.bat — لا يحتاج سطر أوامر
node test/doctor.js  # فحص شامل: Node + الشبكة + المصادر + المفتاح
```

**الأنمي يعمل بدون أي مفتاح** (AniList مجاني).

---

## تطبيق أندرويد
```bash
cd android && ./gradlew assembleDebug
# app/build/outputs/apk/debug/app-debug.apk
```
أو ارفع المشروع على GitHub → Actions → **cinema-debug-apk**.

عدّل `SERVER_URL` في `android/app/build.gradle` ليشير إلى سيرفرك.

---

## أول تشغيل: ما الذي ستراه؟
- **أنمي** (رائج/شائع/أفضل/يُعرض الآن/أفلام) — من AniList.
- **أفلام ومسلسلات كلاسيكية** تعمل فعليًا (أرشيف الإنترنت، ملكية عامة).
- **بحث** موحّد في كل المصادر.
- **سجل مشاهدة** يكمل من نفس الثانية.
