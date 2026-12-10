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
