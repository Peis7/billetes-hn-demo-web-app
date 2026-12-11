/* Billetes HN service worker (generated at build time from src/sw/sw-template.js).
 *
 * - Precaches the app shell (HTML, JS, CSS, ONNX Runtime .wasm, icons, model
 *   manifest) so counting works offline after the first visit.
 * - Page loads (navigations) are network-first: online users always get the
 *   newest deploy; offline, the cached page is used.
 * - Everything else of ours: cache-first. Model .onnx files are cached by the app
 *   itself (src/inference/model-store.ts), so they just pass through here.
 * - Cross-origin requests (the reports endpoint) and non-GET requests are not touched.
 */
const VERSION = '__CACHE_VERSION__';
const CACHE = 'billetes-hn-app-' + VERSION;
const PRECACHE = __PRECACHE_URLS__; // relative to the service worker's scope
const NAV_TIMEOUT_MS = 4000;

const scopeUrl = (path) => new URL(path, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map(scopeUrl)))
      // Activate right away; the open page keeps the code it already loaded.
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('billetes-hn-app-') && k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

function networkFirstPage(request) {
  const fallback = () =>
    caches
      .open(CACHE)
      .then((c) => c.match(scopeUrl('./')).then((r) => r || c.match(scopeUrl('index.html'))));
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      fallback().then((r) => {
        if (r && !done) {
          done = true;
          resolve(r);
        }
      });
    }, NAV_TIMEOUT_MS);
    fetch(request)
      .then((res) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(res.ok ? res : fallback().then((r) => r || res));
      })
      .catch(() => {
        clearTimeout(timer);
        fallback().then((r) => {
          if (!done) {
            done = true;
            resolve(r || Response.error());
          }
        });
      });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(networkFirstPage(req));
    return;
  }
  if (url.pathname.endsWith('.onnx')) return; // handled by the app's model cache
  event.respondWith(
    caches.open(CACHE).then((cache) => cache.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req))),
  );
});
