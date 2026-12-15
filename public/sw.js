/* عامل الخدمة — يجعل التطبيق يعمل كتطبيق أندرويد حقيقي ويعطي شاشة بديلة عند انقطاع الشبكة. */

const CACHE = "cinema-time-v1";
const SHELL = ["/icon-192.png", "/icon-512.png", "/poster-fallback.svg", "/offline.html"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  /* التنقل: الشبكة أولاً، وعند الفشل صفحة بديلة */
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match("/offline.html")) || (await cache.match("/")) || Response.error();
      }),
    );
    return;
  }

  /* الأصول الثابتة: الكاش أولاً */
  if (url.pathname.startsWith("/_next/static") || /\.(png|svg|jpg|jpeg|webp|woff2?|css|js)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request)
            .then((res) => {
              if (res.ok && res.type === "basic") {
                const copy = res.clone();
                caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
              }
              return res;
            })
            .catch(() => hit || Response.error()),
      ),
    );
  }
});
