/* remember — service worker (P6)
 *
 * Strategy (deliberately minimal, see tasks/PWA-mobile-web.md):
 * - Cache names carry SW_VERSION. Bump SW_VERSION whenever this file,
 *   the precache list, or the caching policy changes.
 * - Navigations are network-first: fresh HTML always references the
 *   current hashed assets. The cached shell is only an offline fallback.
 * - Fingerprinted Vite build assets are cache-first: only files under
 *   /assets/ whose names carry a content hash (name-<8 chars>.ext, the
 *   Vite build output format). A non-hashed /assets/ file is NOT
 *   cache-first; it falls through to the plain network, uncached.
 * - Word levels, masks, glyphs, audio and icons are network-first with
 *   a cached fallback. This refreshes same-URL data after deployments
 *   while keeping already-visited words playable offline.
 * - Other same-origin requests are not cached. Game progress stays in
 *   the page's own storage; the worker never touches it.
 * - On activate, only this app's own outdated caches are deleted:
 *   names under the remember-shell- / remember-runtime- namespaces
 *   other than the current versions. Caches belonging to anything
 *   else on this origin are never touched.
 */
const SW_VERSION = "v3";
const SHELL_CACHE = `remember-shell-${SW_VERSION}`;
const RUNTIME_CACHE = `remember-runtime-${SW_VERSION}`;
const PRECACHE_URLS = ["/", "/manifest.webmanifest", "/icons/icon.svg"];
const CACHE_FIRST_PREFIXES = ["/assets/"];
const OWN_CACHE_PREFIXES = ["remember-shell-", "remember-runtime-"];
/** Vite emits build assets as `<name>-<8-char content hash>.<ext>`. */
const FINGERPRINTED_ASSET = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.[^/]+$/;

function isFingerprintedAsset(url) {
  return FINGERPRINTED_ASSET.test(url.pathname);
}
const OFFLINE_DATA_PREFIXES = [
  "/levels/",
  "/masks/",
  "/glyphs/",
  "/audio/",
  "/icons/",
];

function matchesPrefix(url, prefixes) {
  return prefixes.some((prefix) => url.pathname.startsWith(prefix));
}

function storeSuccessfulResponse(event, request, response) {
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil(
      caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy)),
    );
  }
  return response;
}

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
            .filter(
              (key) =>
                key !== SHELL_CACHE &&
                key !== RUNTIME_CACHE &&
                OWN_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix)),
            )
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

  if (matchesPrefix(url, CACHE_FIRST_PREFIXES)) {
    // Only content-hashed filenames are immutable and safe to serve
    // cache-first. Anything else under /assets/ keeps the plain
    // network behaviour (no respondWith, nothing cached).
    if (!isFingerprintedAsset(url)) return;
    event.respondWith(
      caches
        .match(request)
        .then(
          (cached) =>
            cached ??
            fetch(request).then((response) =>
              storeSuccessfulResponse(event, request, response),
            ),
        ),
    );
    return;
  }

  if (matchesPrefix(url, OFFLINE_DATA_PREFIXES)) {
    event.respondWith(
      fetch(request)
        .then((response) => storeSuccessfulResponse(event, request, response))
        .catch((error) =>
          caches.match(request).then((cached) => {
            if (cached !== undefined) return cached;
            throw error;
          }),
        ),
    );
  }
});
