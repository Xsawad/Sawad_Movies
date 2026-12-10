# توثيق الـAPI

الأساس: `http://localhost:8080` — كل الردود JSON، وأي خطأ يعيد `{ ok: false, error }`.

## عام

### `GET /api/health`
حالة المنصة والمصادر.
```json
{ "ok": true, "version": "3.0.0", "uptime": 120,
  "sources": { "archive": { "ok": true, "ms": 400 }, "tvmaze": { "ok": true, "ms": 220 } },
  "cache": { "memory": 12, "diskFiles": 8 }, "users": 3 }
```

### `GET /api/home`
صفوف الصفحة الرئيسية (مع كاش 30 دقيقة).
```json
{ "ok": true, "rows": [ { "key": "features", "title": "أفلام كلاسيكية",
  "items": [ { "id": "ia:xxx", "title": "...", "poster": "...", "type": "فيلم" } ] } ] }
```

### `GET /api/collections`
المجموعات المتاحة للتصفح.
```json
{ "ok": true, "collections": [ { "key": "features", "title": "أفلام كلاسيكية", "query": "collection:feature_films ..." } ] }
```

### `GET /api/browse?c=features&page=1&sort=popular`
تصفّح مجموعة بصفحات. `sort` = `popular|recent|title|oldest`. كل صفحة 24 عنصرًا.
```json
{ "ok": true, "key": "features", "title": "أفلام كلاسيكية", "page": 1,
  "total": 30693, "pages": 50, "items": [ ... ] }
```

### `GET /api/docs`
توثيق حيّ لكل نقاط النهاية (JSON).

### `GET /api/search?q=chaplin&type=all`
بحث في المصدرين. `type` = `all|فيلم|مسلسل`. أقل من حرفين → 400.

### `GET /api/items/:id`
`id` = `ia:<identifier>` أو `tv:<id>`. يعيد التفاصيل و`videoUrl` و`streamPath` و`episodes`.

### `GET /api/items/:id/episodes`
قائمة الحلقات (للمسلسلات).

### `GET /api/stream/:ident/:file`
بث الفيديو عبر السيرفر، يدعم `Range` (206) ويعيد `video/mp4`.

### `GET /api/img?u=<url>`
بروكسي بوسترات (مضيفون مسموحون: archive.org, tvmaze.com, tmdb.org).

## الحسابات

| الطلب | الوصف |
|---|---|
| `POST /api/auth/register` `{email,password}` | إنشاء حساب → `{token,user}` |
| `POST /api/auth/login` `{email,password}` | تسجيل الدخول |
| `GET /api/me` | المستخدم + المفضلة + التقدّم (يتطلب `Authorization: Bearer`) |
| `POST /api/me/favorites` `{item,remove}` | إضافة/إزالة مفضلة |
| `POST /api/me/progress` `{key,t,pct,item}` | حفظ موضع المشاهدة |

## الإدارة
تتطلب الهيدر `x-admin-token`.

| الطلب | الوصف |
|---|---|
| `GET /api/admin/stats` | إحصاءات المستخدمين والمفضلة والكاش ونسبة الإصابة |
| `GET /api/admin/users` | قائمة المستخدمين (بلا كلمات مرور) |
| `POST /api/admin/users/:id/delete` | حذف مستخدم وبياناته |
| `POST /api/admin/cache/clear` | تفريغ الكاش |
| `GET /api/admin/ingest?q=...` | فحص مجموعة قبل إضافتها |

## أكواد الحالة
`200` نجاح · `201` أُنشئ · `400` طلب خاطئ · `401` غير مصادق · `403` ممنوع ·
`404` غير موجود · `409` تعارض · `429` تجاوز الحد · `502` فشل المصدر الخارجي.

## المصادر العربية

كل عنصر معرّفه `ar:<source>:<rawId>`، والمصادر: `cimawbas` · `shoffree` · `shooflive` · `aloytv` · `akwams` · `alwanlive` · `tmdb-ar` (استكشاف فقط، `playable:false`).

### `GET /api/ar/sources`
```json
{ "ok": true,
  "kinds": [ { "id": "movie", "label": "أفلام" }, { "id": "series", "label": "مسلسلات" }, { "id": "live", "label": "قنوات مباشرة" } ],
  "sources": [ { "id": "cimawbas", "name": "CimaWbas", "short": "CW", "kinds": ["movie"], "desc": "..." } ] }
```

### `GET /api/ar/search?q=فيلم&kinds=movie,series`
بحث موحّد في كل المصادر بالتوازي (كل مصدر بمهلة 9 ثوانٍ، والنتائج تُدمج بلا تكرار بالعنوان).
```json
{ "ok": true, "q": "فيلم",
  "groups": [ { "id": "cimawbas", "name": "CimaWbas", "count": 3, "ms": 820 } ],
  "items": [ { "id": "ar:cimawbas:abc123", "source": "cimawbas", "sourceName": "CimaWbas",
               "title": "...", "type": "فيلم", "playable": true } ] }
```
أقل من حرفين → 400.

### `GET /api/ar/cats?src=shooflive&kind=movie`
```json
{ "ok": true, "source": "shooflive", "kind": "movie", "cats": [ { "slug": "12", "label": "أكشن" } ] }
```
الفشل لا يعطّل الصفحة: يعود `ok:false` مع `error` وقائمة فارغة.

### `GET /api/ar/list?src=cimawbas&kind=movie&cat=&page=1&q=`
```json
{ "ok": true, "source": "cimawbas", "name": "CimaWbas", "kind": "movie", "page": 1, "maxPage": 12,
  "items": [ { "id": "ar:cimawbas:abc123", "title": "فيلم", "poster": "/api/ar/img?u=...",
               "type": "فيلم", "kind": "movie", "playable": true } ] }
```

### `GET /api/ar/resolve?id=ar:cimawbas:abc123&kind=movie`
```json
{ "ok": true, "source": "cimawbas",
  "sources": [ { "url": "https://.../index.m3u8", "label": "HLS", "type": "hls",
                 "playUrl": "/api/ar/proxy?url=...&ref=..." } ] }
```
`type` = `hls|mp4|iframe`. للإطارات يُعاد الرابط الأصلي كما هو، وللباقي `playUrl` عبر البروكسي (يحل CORS وReferer).

### `GET /api/ar/proxy?url=&ref=`
يمرّر `Range` كما هو، ويعيد كتابة ملفات `m3u8` (بما فيها `URI="..."` في `#EXT-X-KEY` و`#EXT-X-MAP`) لتوجيه كل المقاطع عبر نفس المسار. يرفض العناوين الداخلية (SSRF).

### `GET /api/ar/img?u=`
بروكسي البوسترات — `image/*` فقط، ورفض العناوين الداخلية.

### `GET /api/ar/health`
```json
{ "ok": true, "sources": { "cimawbas": { "name": "CimaWbas", "ok": true, "ms": 320 } } }
```

## الحسابات والأدوار (v13)

| المسار | الطريقة | الوصف |
|---|---|---|
| `/api/auth/register` | POST | `{email, password, name?}` — أول حساب في المنصة يصبح **المالك** تلقائيًا. كلمة المرور: 8 أحرف على الأقل، حروف وأرقام. |
| `/api/auth/login` | POST | `{email, password}` → `{token, user:{role, owner}}` |
| `/api/me` | GET | الملف + المفضلة + التقدم + `stats {favorites, watched, minutes}` |
| `/api/me/profile` | POST | `{name}` تعديل الاسم (2–24 حرفًا) |
| `/api/me/password` | POST | `{current, next}` تغيير كلمة المرور (يعيد توكنًا جديدًا) |
| `/api/admin/*` | GET/POST | **للمالك فقط**: توكن المالك `Authorization: Bearer …` أو `x-admin-token` |

الأدوار: `owner` (كل شيء) · `user` (مفضلته وتقدمه فقط). الواجهة تُخفي لوحة الإدارة عن غير المالك.
