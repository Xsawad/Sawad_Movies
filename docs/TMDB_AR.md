# تكامل TMDB داخل المشروع

مرجع: [TMDB API v3 — Getting Started](https://developer.themoviedb.org/docs/getting-started)

## المصادقة (كما في تعريف OpenAPI)

```
servers: https://api.themoviedb.org
security: Authorization: Bearer <TMDB v4 Read Access Token>
```

المشروع يدعم الطريقتين:

| المتغير في `.env` | الطريقة | ملاحظة |
|---|---|---|
| `TMDB_TOKEN` | `Authorization: Bearer …` في الهيدر | **المفضّل** — المفتاح لا يظهر في الروابط ولا في السجلات |
| `TMDB_API_KEY` | `?api_key=…` في الرابط | مدعوم (v3) لكنه يظهر في السجل، لذلك يُخفى تلقائيًا (`api_key=***`) |

- يُضاف المفتاح بـ `node set-key.js` (يتحقق من الصيغة) أو يدويًا في `.env`.
- `.env` مستثنى في `.gitignore` — لا يُرفع إلى Git.
- `TMDB_LANG` (افتراضي `ar`) و`TMDB_REGION` (افتراضي `IQ,IN,US`) يضبطان اللغة وروابط المشاهدة.

## خريطة نقاط النهاية ↔ الميزات

| نقطة النهاية | ما تُشغّله في الواجهة |
|---|---|
| `/trending/movie/week` · `/trending/tv/week` | صف «الأكثر رواجًا» + شرائح الهيرو |
| `/movie/popular` · `/movie/top_rated` · `/movie/now_playing` · `/movie/upcoming` | صفوف الأفلام في الرئيسية |
| `/tv/popular` · `/tv/airing_today` · `/tv/top_rated` | صفوف المسلسلات |
| `/discover/movie?with_original_language=ar` | صف «أفلام عربية حديثة» |
| `/discover/movie?with_genres=28/27/878` | أكشن · رعب · خيال علمي (صفحة الأقسام والتصفح) |
| `/search/multi` | البحث الموحّد (أفلام + مسلسلات + أشخاص) |
| `/movie/{id}?append_to_response=videos,credits,watch/providers` | صفحة العمل: الإعلان، الطاقم، «أين أشاهد» |
| `/tv/{id}?append_to_response=…` | صفحة المسلسل: المواسم، الطاقم، المنصات |
| `/tv/{id}/season/{n}` | الحلقات (أسماء، مدة، صور) |
| `/movie/{id}/similar` | «مشابه له» في صفحة التفاصيل |
| `image.tmdb.org/t/p/{w200,w500,original}` | البوسترات والخلفيات (تُمرَّر عبر `/api/img` لتجاوز CORS) |

## التخزين المؤقت

كل قائمة تُخزَّن **6 ساعات** (`cache.wrap`)، وصفحة العمل 12 ساعة. البحث 20 دقيقة.
الهدف: البقاء داخل حدود TMDB (≈50 طلب/ثانية) مع تجربة فورية.

## الحماية من الأعطال

- مفتاح مرفوض (401/403) → **تعطيل تلقائي** لطبقة TMDB ورسالة واحدة في السجل، وتُبنى الصفحة من الأرشيف.
- فشل الشبكة → صفوف فارغة تُتجاوز، ولا تُخزَّن نتيجة فارغة في الكاش.
- `/api/health` يعرض حالة كل مصدر، و`npm run doctor` يفرّق بين خطأ المفتاح وخطأ الشبكة.

## ما لم يُستخدم بعد (قابل للإضافة)

| الميزة | نقطة النهاية |
|---|---|
| صفحة ممثل بأعماله | `/person/{id}` + `/person/{id}/movie_credits` |
| بوسترات عربية | `/movie/{id}/images?include_image_language=ar` |
| «متاح على نتفليكس/شاهد» | `/discover/movie?with_watch_providers=…&watch_region=…` |
| ترشيحات أذكى من «مشابه» | `/movie/{id}/recommendations` |
| تفاصيل حلقة واحدة | `/tv/{id}/season/{s}/episode/{e}` |

## الفحص

**الأسرع (بلا تثبيت):** افتح `tools/tmdb-check.html` بالمتصفح، ألصق المفتاح، واضغط «افحص الآن».
يفحص 6 نقاط نهاية ويعطيك `TMDB OK — 6/6` أو سبب الفشل (401 مقابل شبكة/CORS).

```bash
npm run doctor        # متصل / 401 / شبكة محجوبة
npm run test:tmdb     # 9 فحوصات بلا إنترنت
curl localhost:8080/api/health | jq .sources.tmdb
curl "localhost:8080/api/collections" | jq '.collections[].key'   # tm:* تظهر عند التفعيل
```
