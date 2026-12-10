# صورة خفيفة: Node فقط، بلا اعتماديات npm
FROM node:20-alpine

WORKDIR /app
ENV NODE_ENV=production PORT=8080

COPY package.json ./
COPY server ./server
COPY web ./web

RUN mkdir -p data/cache && addgroup -S app && adduser -S app -G app && chown -R app:app /app
USER app

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:8080/api/health >/dev/null || exit 1

CMD ["node", "server/index.js"]
