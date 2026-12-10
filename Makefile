.PHONY: run test doctor zip clean docker
run:      ## تشغيل السيرفر
	node server/index.js
test:     ## الاختبارات (33+)
	node test/e2e.js
doctor:   ## فحص البيئة والمصادر
	node test/doctor.js
docker:   ## تشغيل عبر Docker
	docker compose up -d --build
zip:      ## حزمة نشر
	rm -rf dist && mkdir -p dist && cp -r server web docs android package.json README.md LICENSE .env.example Dockerfile docker-compose.yml dist/ && cd dist && zip -qr ../sawad-movies.zip . && echo "sawad-movies.zip"
clean:
	rm -rf dist data/cache data/db.json
