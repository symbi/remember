/* remember — service worker (P6)
 *
 * Strategy (deliberately minimal, see tasks/PWA-mobile-web.md):
 * - Cache names carry SW_VERSION. Bump SW_VERSION on every release
 *   that changes this file or the precache list; old caches are
 *   deleted on activate, so an updated install never mixes an old
 *   shell with new assets.
 * - Navigations are network-first: fresh HTML always references the
 *   current hashed assets. The cached shell is only an offline
 *   fallback.
 * - Same-origin static files (hashed /assets/*, word data, glyphs,
 *   audio) are cache-first into the runtime cache: they are
 *   content-addressed or content-stable, and caching them is what
 *   makes already-visited words available offline.
 * - Nothing personalized is cached separately: game progress lives in
 *   the page's own storage, which this worker never touches.
 */
const SW_VERSION = "v1";
const SHELL_CACHE = `remember-shell-${SW_VERSION}`;
const RUNTIME_CACHE = `remember-runtime-${SW_VERSION}`;
const PRECACHE_URLS = ["/", "/manifest.webmanifest", "/icons/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== RUNTIME_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match("/").then((cached) => cached ?? caches.match(request)),
      ),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached !== undefined) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(
            caches
              .open(RUNTIME_CACHE)
              .then((cache) => cache.put(request, copy)),
          );
        }
        return response;
      });
    }),
  );
});
