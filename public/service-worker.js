const CACHE_NAME = "taxi-profit-shell-v13";
const BASE_PATH = new URL(self.registration.scope).pathname;
const APP_SHELL = [
  BASE_PATH,
  BASE_PATH + "index.html",
  BASE_PATH + "manifest.webmanifest",
  BASE_PATH + "icon.svg",
  BASE_PATH + "tesseract/worker.min.js",
  BASE_PATH + "tesseract/core-assets.json",
  BASE_PATH + "tessdata/rus.traineddata.gz"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    const response = await cache.match(BASE_PATH + "tesseract/core-assets.json");
    if (response) {
      const assets = await response.json();
      if (Array.isArray(assets) && assets.every((item) => typeof item === "string" && item.startsWith("/tesseract/core/"))) {
        await cache.addAll(assets.map((item) => BASE_PATH + item.replace(/^\\/+/, "")));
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
      }).catch(() => caches.match(BASE_PATH + "index.html")),
    ),
  );
});
