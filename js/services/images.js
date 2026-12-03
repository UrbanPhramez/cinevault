// Bilder: TMDB-Cover im Cache Storage (offline verfügbar), eigene Fotos als Blob in IndexedDB.
import * as db from '../core/db.js';
import { uid, nowISO } from '../core/util.js';

export const IMAGE_CACHE = 'cv-images-v1';

/** Lädt TMDB-Bilder vorab in den Offline-Cache (nur wenn online). */
export async function prefetchImages(urls) {
  if (typeof caches === 'undefined' || !navigator.onLine) return;
  try {
    const cache = await caches.open(IMAGE_CACHE);
    for (const url of urls.filter(Boolean)) {
      if (await cache.match(url)) continue;
      const res = await fetch(url, { mode: 'cors' }).catch(() => null);
      if (res && res.ok) await cache.put(url, res);
    }
  } catch { /* Cache nicht verfügbar – kein Fehler für den Nutzer */ }
}

export async function imageCacheInfo() {
  if (typeof caches === 'undefined') return { count: 0 };
  try { const c = await caches.open(IMAGE_CACHE); return { count: (await c.keys()).length }; } catch { return { count: 0 }; }
}
export async function clearImageCache() {
  if (typeof caches !== 'undefined') await caches.delete(IMAGE_CACHE);
}

/** Verkleinert ein Foto (z. B. eigenes Coverfoto) auf maxDim und liefert JPEG-Blob. */
export async function resizeImage(file, maxDim = 1400, quality = 0.85) {
  const bmp = await (typeof createImageBitmap === 'function'
    ? createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null)
    : null);
  let w, h, draw;
  if (bmp) { w = bmp.width; h = bmp.height; draw = ctx => ctx.drawImage(bmp, 0, 0, cw, ch); }
  else {
    const url = URL.createObjectURL(file);
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    w = im.naturalWidth; h = im.naturalHeight; draw = ctx => ctx.drawImage(im, 0, 0, cw, ch);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const scale = Math.min(1, maxDim / Math.max(w, h));
  var cw = Math.round(w * scale), ch = Math.round(h * scale); // eslint-disable-line no-var
  const canvas = document.createElement('canvas');
  canvas.width = cw; canvas.height = ch;
  const ctx = canvas.getContext('2d');
  draw(ctx);
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', quality));
  return { blob, width: cw, height: ch };
}

export async function saveUserImage(file, owner) {
  const { blob, width, height } = await resizeImage(file);
  const rec = { id: uid('img'), ownerType: owner.type, ownerId: owner.id, kind: 'packshot', blob, mime: 'image/jpeg', width, height, createdAt: nowISO() };
  await db.put('images', rec);
  return rec;
}

const urlCache = new Map();
export async function userImageUrl(id) {
  if (!id) return null;
  if (urlCache.has(id)) return urlCache.get(id);
  const rec = await db.get('images', id);
  if (!rec?.blob) return null;
  const url = URL.createObjectURL(rec.blob);
  urlCache.set(id, url);
  return url;
}
export function forgetImageUrl(id) {
  const u = urlCache.get(id);
  if (u) { URL.revokeObjectURL(u); urlCache.delete(id); }
}

export function blobToDataUrl(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
}
export async function dataUrlToBlob(dataUrl) {
  const res = await fetch(dataUrl);
  return res.blob();
}
