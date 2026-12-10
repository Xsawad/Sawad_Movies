# تشغيل Sawad Movies على سيرفر (استضافة)

المنصة سيرفر Node عادي بلا اعتماديات — تعمل على أي VPS أو استضافة Node أو Docker.
الملفات الجاهزة موجودة: `Dockerfile` · `docker-compose.yml` · `Procfile` · `railway.json` · `render.yaml`.

---

## 1) VPS (Ubuntu 22.04 / 24.04) — الطريقة الكاملة

### أ. تجهيز السيرفر

```bash
sudo apt update && sudo apt install -y curl git nginx
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs            # Node 20 (المطلوب 18.17+)
sudo adduser --system --group sawad   # مستخدم تشغيل بلا صلاحيات
```

### ب. رفع المشروع

```bash
sudo mkdir -p /opt/sawad && sudo chown sawad:sawad /opt/sawad
# من جهازك:
scp -r sawad-movies/* user@SERVER:/opt/sawad/
# أو عبر git:
# sudo -u sawad git clone <repo> /opt/sawad
```

### ج. الإعدادات

```bash
sudo -u sawad cp /opt/sawad/.env.example /opt/sawad/.env
sudo -u sawad nano /opt/sawad/.env
```

غيّر على الأقل:

| المتغير | القيمة |
|---|---|
| `PORT` | `8080` |
| `HOST` | `0.0.0.0` |
| `SECRET` | نص عشوائي طويل: `openssl rand -hex 32` |
| `ADMIN_TOKEN` | رمز طويل للوحة الإدارة |
| `TMDB_API_KEY` أو `TMDB_TOKEN` | مفتاحك المجاني (اختياري لكن يفعّل الكتالوج الحديث) |
| `RATE_MAX` | `240` (حد الطلبات في الدقيقة لكل IP) |

> **مهم:** `.env` لا يُرفع إلى git أبدًا (موجود في `.gitignore`).

### د. خدمة systemd (تشغيل دائم + إعادة تشغيل تلقائية)

```bash
sudo nano /etc/systemd/system/sawad.service
```

```ini
[Unit]
Description=Sawad Movies
After=network.target

[Service]
Type=simple
User=sawad
WorkingDirectory=/opt/sawad
ExecStart=/usr/bin/node server/index.js
Restart=always
RestartSec=3
Environment=NODE_ENV=production
# حماية أساسية
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ReadWritePaths=/opt/sawad/data

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now sawad
sudo systemctl status sawad
curl -s localhost:8080/api/ping
```

### هـ. Nginx + HTTPS

```bash
sudo nano /etc/nginx/sites-available/sawad
```

```nginx
server {
    listen 80;
    server_name example.com;

    # مهم للبث: لا تخزين مؤقت ولا تقطيع
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_buffering off;
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
        client_max_body_size 4m;
    }

    location /api/stream/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_buffering off;          # ضروري لتقديم/ترجيع الفيديو
        proxy_request_buffering off;
        proxy_read_timeout 3600s;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/sawad /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d example.com        # HTTPS مجاني + تجديد تلقائي
```

### و. الجدار الناري

```bash
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
```

### ز. تحديث النسخة لاحقًا

```bash
sudo systemctl stop sawad
sudo -u sawad rsync -a --exclude data --exclude .env NEW_VERSION/ /opt/sawad/
sudo systemctl start sawad
```

---

## 2) Docker (أسرع طريقة)

```bash
# بناء وتشغيل
docker build -t sawad-movies .
docker run -d --name sawad -p 8080:8080 \
  -e SECRET=$(openssl rand -hex 32) \
  -e ADMIN_TOKEN=ضع-رمزًا-طويلًا \
  -e TMDB_API_KEY=مفتاحك \
  -v sawad-data:/app/data \
  --restart unless-stopped \
  sawad-movies
```

أو بالملف الجاهز:

```bash
SECRET=$(openssl rand -hex 32) ADMIN_TOKEN=change-me docker compose up -d --build
docker compose logs -f
```

- الصورة `node:20-alpine`، تعمل بمستخدم غير جذر، وفيها `HEALTHCHECK` على `/api/health`.
- المجلد `/app/data` (قاعدة البيانات + الكاش) مربوط بـ volume — لا تحذفه وإلا فقدت المستخدمين والمفضلة.
- أمامه ضع Nginx/Caddy للـHTTPS، أو استخدم Cloudflare Tunnel.

---

## 3) استضافة Node جاهزة (Railway / Render / Fly)

المشروع فيه `railway.json` و`render.yaml` و`Procfile` جاهزة:

**Railway**
1. ارفع المشروع إلى GitHub.
2. New Project → Deploy from GitHub → اختر المستودع.
3. Railway يكتشف Node تلقائيًا ويشغّل `node server/index.js`.
4. Variables: `SECRET`, `ADMIN_TOKEN`, و`TMDB_API_KEY` إن رغبت.
5. Settings → Volumes → أضف حجمًا على `/app/data` (وإلا يُمسح الكاش/المستخدمون عند كل نشر).

**Render**
1. New → Web Service → اربط المستودع.
2. Build: `true` · Start: `node server/index.js` · Health check: `/api/ping`.
3. أضف `SECRET` و`ADMIN_TOKEN` (أو استخدم `generateValue: true` الموجود في `render.yaml`).
4. Disk: أضف قرصًا على `/opt/render/project/src/data` أو غيّر مسار البيانات بمتغير بيئة.

> المنصتان تعطيان `PORT` تلقائيًا — الكود يقرأه من البيئة، لا تُثبّته.

---

## 4) فحص بعد النشر

```bash
curl -s https://example.com/api/ping          # {"ok":true,"version":"11.3.0"}
curl -s https://example.com/api/health        # حالة المصادر
curl -sI https://example.com/                 # 200 + هيدرات الأمان
node test/doctor.js                           # فحص المصادر من نفس السيرفر
```

من المتصفح: افتح `/admin.html` وأدخل `ADMIN_TOKEN` لرؤية الإحصاءات والمستخدمين والكاش.

---

## 5) مشاكل شائعة

| المشكلة | الحل |
|---|---|
| «لا نتائج» على السيرفر فقط | السيرفر لا يصل إلى `archive.org` / `api.themoviedb.org` — افتح المنافذ أو اضبط `HTTPS_PROXY` (المشروع يدعمه عبر undici: `npm i undici`) |
| البث يتقطّع | `proxy_buffering off` في Nginx + لا تستخدم مضغوط HTTP للفيديو |
| فقدان المستخدمين بعد النشر | لم تربط volume على `data/` |
| 429 كثير | ارفع `RATE_MAX` أو أضف CDN/Cloudflare أمام السيرفر |
| الفيديو لا يعمل داخل التطبيق الأندرويد | `android/app/src/main/res/xml/network_security_config.xml` يمنع HTTP غير المشفّر — استخدم HTTPS |
