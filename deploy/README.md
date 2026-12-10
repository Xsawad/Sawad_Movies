# نشر Sawad Movies

ملفات جاهزة للاستخدام:

| الملف | الاستخدام |
|---|---|
| `sawad.service` | خدمة systemd على VPS (`/etc/systemd/system/`) |
| `nginx.conf` | Reverse proxy + HTTPS (certbot يعدّله تلقائيًا) |
| `../Dockerfile` · `../docker-compose.yml` | Docker |
| `../railway.json` · `../render.yaml` | Railway / Render |

الدليل الكامل خطوة بخطوة (عربي): **[`../docs/HOSTING_AR.md`](../docs/HOSTING_AR.md)**

## الخلاصة السريعة

```bash
# VPS
sudo cp deploy/sawad.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now sawad
sudo cp deploy/nginx.conf /etc/nginx/sites-available/sawad && sudo nginx -t && sudo systemctl reload nginx

# Docker
SECRET=$(openssl rand -hex 32) ADMIN_TOKEN=change-me docker compose up -d --build
```

نقاط لا تُنسى: `.env` لا يُرفع إلى git · ربط volume على `data/` · `proxy_buffering off` للبث.
