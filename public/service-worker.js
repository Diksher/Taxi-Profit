const CACHE_NAME = "taxi-profit-shell-v1";
const APP_SHELL = [
  "/", "/index.html", "/manifest.webmanifest", "/icon.svg",
  "/tesseract/worker.min.js", "/tesseract/core-assets.json",
  "/tessdata/rus.traineddata.gz"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    const response = await cache.match("/tesseract/core-assets.json");
    if (response) {
      const assets = await response.json();
      if (Array.isArray(assets) && assets.every((item) => typeof item === "string" && item.startsWith("/tesseract/core/"))) {
        await cache.addAll(assets);
      }
    }
  })());
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith("taxi-profit-shell-") && key !== CACHE_NAME).map((key) => caches.delete(key))),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request).then((cached) =>
      cached || fetch(event.request).then((response) => {
        if (response.ok && new URL(event.request.url).origin === self.location.origin) {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      }).catch(() => caches.match("/index.html")),
    ),
  );
});