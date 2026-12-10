# النشر

## 1) VPS (Ubuntu 22.04+)

```bash
sudo apt update && sudo apt install -y nodejs npm nginx
# Node 20 من NodeSource إن كان أقل
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

git clone <repo> /opt/cinema && cd /opt/cinema
cp .env.example .env && nano .env      # غيّر SECRET و ADMIN_TOKEN
node server/index.js                    # تجربة سريعة
```

### خدمة systemd
`/etc/systemd/system/cinema.service`
```ini
[Unit]
Description=Sawad Movies
After=network.target

[Service]
WorkingDirectory=/opt/cinema
EnvironmentFile=/opt/cinema/.env
ExecStart=/usr/bin/node server/index.js
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```
```bash
sudo systemctl enable --now cinema
sudo systemctl status cinema
```

## 2) nginx + HTTPS

```nginx
server {
  server_name cinema.example.com;
  client_max_body_size 8m;

  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;          # مهم للبث
    proxy_read_timeout 300s;
  }
}
```
```bash
sudo certbot --nginx -d cinema.example.com
```

> **مهم:** شهادة HTTPS شرط لعمل PWA وتثبيت التطبيق على الهاتف.

## 2.5) Railway / Render (نشر سريع)

- **Build**: تلقائي (Nixpacks) — لا حاجة لـ`npm install`.
- **Start**: `node server/index.js`
- **Env**: `SECRET`, `ADMIN_TOKEN`, و`PORT` تأتي من المنصة.
- **Volume**: `/app/data` (ضروري لحفظ db.json والكاش).
- **فحص**: `GET /api/diagnose` — يرجع زمن الوصول للأرشيف ونتيجة بث تجريبي.

**مشكلة شائعة:** «الفيديو لا يعمل» على الاستضافات السحابية. الأسباب بالترتيب:
1. العنصر بلا ملف MP4 → حلّها فلتر `format:(MPEG4)` (مطبَّق في الكود).
2. حصة النطاق الترددي للمنصة تنتهي أو تُخنق → أطفئ «البث عبر السيرفر» ليعمل الفيديو مباشرة في المتصفح.
3. بعض المنصات تحجب نطاقات التخزين → جرّب الرابط المباشر (المشغّل يفعل ذلك تلقائيًا).
4. مهلة الطلب قصيرة (Railway ~) → البث يبدأ ببطء؛ استخدم رابطًا مباشرًا.

---

## 3) Docker

```bash
docker compose up -d --build
docker compose logs -f
```
البيانات محفوظة في volume اسمه `cinema-data` (db.json + cache).

## 4) نسخ احتياطي

```bash
tar czf cinema-backup-$(date +%F).tar.gz data/
```
جدولها في cron يوميًا، واحتفظ بنسخة خارج السيرفر.

## 5) المراقبة

- `GET /api/health` كل 30 ثانية (HEALTHCHECK مضبوط في Dockerfile).
- راقب `LOG_LEVEL=info` وابحث عن `502` (فشل مصدر) و`429` (حد الطلبات).
