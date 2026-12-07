// CINEVAULT Service Worker – Offline-Betrieb
// Hinweis: Diese Datei wird aus sw.template.js erzeugt (node tools/build-sw.mjs). Nicht direkt bearbeiten.
const VERSION = 'f10868059cf3';
const APP_CACHE = `cv-app-${VERSION}`;
const IMAGE_CACHE = 'cv-images-v1';
const OCR_CACHE = 'cv-ocr-v1'; // Texterkennung (groß, wird erst bei Bedarf geladen und dann offline gespeichert)
const PRECACHE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/base.css",
  "./css/components.css",
  "./css/layout.css",
  "./css/views.css",
  "./js/app.js",
  "./js/core/db.js",
  "./js/core/model.js",
  "./js/core/prefs.js",
  "./js/core/query.js",
  "./js/core/repo.js",
  "./js/core/search.js",
  "./js/core/stats.js",
  "./js/core/status.js",
  "./js/core/util.js",
  "./js/services/assistant.js",
  "./js/services/backup.js",
  "./js/services/barcode.js",
  "./js/services/enrich.js",
  "./js/services/http.js",
  "./js/services/images.js",
  "./js/services/importer.js",
  "./js/services/links.js",
  "./js/services/ocr.js",
  "./js/services/omdb.js",
  "./js/services/purchases.js",
  "./js/services/recommend.js",
  "./js/services/share.js",
  "./js/services/sync.js",
  "./js/services/tmdb.js",
  "./js/ui/components.js",
  "./js/ui/dom.js",
  "./js/ui/icons.js",
  "./js/views/add.js",
  "./js/views/boxsets.js",
  "./js/views/collection.js",
  "./js/views/dashboard.js",
  "./js/views/data.js",
  "./js/views/edition-editor.js",
  "./js/views/finder.js",
  "./js/views/foryou.js",
  "./js/views/franchises.js",
  "./js/views/info.js",
  "./js/views/more.js",
  "./js/views/person.js",
  "./js/views/purchase-import.js",
  "./js/views/review.js",
  "./js/views/search.js",
  "./js/views/settings.js",
  "./js/views/shared.js",
  "./js/views/stats.js",
  "./js/views/title.js",
  "./js/views/upgrades.js",
  "./js/views/wishlist.js",
  "./js/views/work-editor.js",
  "./js/views/work.js",
  "./vendor/ZXING-LICENSE.txt",
  "./vendor/zxing.min.js",
  "./data/filmsammlung.txt",
  "./icons/apple-touch-icon-120.png",
  "./icons/apple-touch-icon-152.png",
  "./icons/apple-touch-icon-167.png",
  "./icons/apple-touch-icon-180.png",
  "./icons/apple-touch-icon.png",
  "./icons/icon-16.png",
  "./icons/icon-192.png",
  "./icons/icon-256.png",
  "./icons/icon-32.png",
  "./icons/icon-384.png",
  "./icons/icon-48.png",
  "./icons/icon-512.png",
  "./icons/icon-64.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png"
];
const MAX_IMAGES = 4000;

self.addEventListener('install', event => {
  // Optionale Dateien (z. B. die mitgelieferte Sammlungsliste) dürfen fehlen, ohne den Offline-Modus zu verhindern
  const optional = u => u.startsWith('./data/');
  event.waitUntil(caches.open(APP_CACHE).then(c => Promise.all([
    c.addAll(PRECACHE.filter(u => !optional(u)).map(u => new Request(u, { cache: 'reload' }))),
    ...PRECACHE.filter(optional).map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})),
  ])));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('cv-app-') && key !== APP_CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => { if (event.data === 'skipWaiting') self.skipWaiting(); });

async function trimImages() {
  const cache = await caches.open(IMAGE_CACHE);
  const keys = await cache.keys();
  if (keys.length > MAX_IMAGES) for (const k of keys.slice(0, keys.length - MAX_IMAGES)) await cache.delete(k);
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // TMDB-Bilder: Cache zuerst (offline verfügbar), sonst Netzwerk
  if (url.hostname === 'image.tmdb.org') {
    event.respondWith((async () => {
      const cache = await caches.open(IMAGE_CACHE);
      const hit = await cache.match(req.url);
      if (hit) return hit;
      try {
        const res = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
        if (res.ok) { cache.put(req.url, res.clone()); if (Math.random() < 0.02) trimImages(); }
        return res;
      } catch {
        return new Response('', { status: 504, statusText: 'Offline' });
      }
    })());
    return;
  }

  if (url.origin !== self.location.origin) return; // APIs (TMDB, OMDb) laufen direkt über das Netzwerk

  // Texterkennung: beim ersten Gebrauch laden, danach aus dem Cache (offline nutzbar)
  if (url.pathname.includes('/vendor/ocr/')) {
    event.respondWith((async () => {
      const cache = await caches.open(OCR_CACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  // App-Navigation: immer die App-Hülle (Hash-Routing)
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(APP_CACHE);
      return (await cache.match('./index.html')) || (await cache.match('./')) || fetch(req);
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(APP_CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(req); }
    catch { return new Response('', { status: 504, statusText: 'Offline' }); }
  })());
});
