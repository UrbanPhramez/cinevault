// CINEVAULT Service Worker – Offline-Betrieb
// Hinweis: Diese Datei wird aus sw.template.js erzeugt (node tools/build-sw.mjs). Nicht direkt bearbeiten.
const VERSION = '__VERSION__';
const APP_CACHE = `cv-app-${VERSION}`;
const IMAGE_CACHE = 'cv-images-v1';
const OCR_CACHE = 'cv-ocr-v1'; // Texterkennung (groß, wird erst bei Bedarf geladen und dann offline gespeichert)
const PRECACHE = __PRECACHE__;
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
