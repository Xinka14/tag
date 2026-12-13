const CACHE_NAME = "tag-cache-v2";
const APP_ROOT_URL = self.registration.scope;
const PRECACHE_URLS = [
  APP_ROOT_URL,
  new URL("manifest.webmanifest", APP_ROOT_URL).href,
  new URL("tag-icon.svg", APP_ROOT_URL).href,
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          return caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(request, response.clone()).then(() => response))
            .catch(() => response);
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === "navigate") {
          const shell = await caches.match(APP_ROOT_URL);
          if (shell) return shell;
        }
        return Response.error();
      }),
  );
});
