// Barcode-Scanner (EAN-13/EAN-8/UPC) über die Kamera.
// Native BarcodeDetector-API wo verfügbar, sonst lokal mitgelieferte ZXing-Bibliothek (Apache 2.0).
import { isValidEan } from '../core/util.js';

let zxingPromise = null;
function loadZXing() {
  if (globalThis.ZXing) return Promise.resolve(globalThis.ZXing);
  if (!zxingPromise) {
    zxingPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = new URL('../../vendor/zxing.min.js', import.meta.url).href;
      s.onload = () => resolve(globalThis.ZXing);
      s.onerror = () => { zxingPromise = null; reject(new Error('Barcode-Bibliothek konnte nicht geladen werden.')); };
      document.head.appendChild(s);
    });
  }
  return zxingPromise;
}

async function nativeDetector() {
  if (!('BarcodeDetector' in globalThis)) return null;
  try {
    const formats = await globalThis.BarcodeDetector.getSupportedFormats();
    const wanted = ['ean_13', 'ean_8', 'upc_a', 'upc_e'].filter(f => formats.includes(f));
    if (!wanted.length) return null;
    return new globalThis.BarcodeDetector({ formats: wanted });
  } catch { return null; }
}

function zxReader(ZX) {
  const hints = new Map();
  hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A, ZX.BarcodeFormat.UPC_E]);
  hints.set(ZX.DecodeHintType.TRY_HARDER, true);
  const reader = new ZX.MultiFormatReader();
  reader.setHints(hints);
  return reader;
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => resolve({ im, done: () => URL.revokeObjectURL(url) });
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Das Foto konnte nicht gelesen werden.')); };
    im.src = url; // iOS dreht Fotos beim Laden automatisch richtig (EXIF)
  });
}

/**
 * Liest einen Barcode aus einem Foto (z. B. aufgenommen mit der normalen iPhone-Kamera).
 * Kein Kamerazugriff durch die App nötig → keine Berechtigungsabfrage. Mehrere Versuche:
 * verschiedene Auflösungen, Bildmitte vergrößert, zwei Binarisierungsverfahren, gedreht.
 * Rückgabe: EAN-String oder null.
 */
export async function decodeImageFile(file, onStatus = () => {}) {
  const { im, done } = await loadImage(file);
  try {
    const W = im.naturalWidth, H = im.naturalHeight;
    const detector = await nativeDetector();
    if (detector) {
      try { const f = await detector.detect(im); const c = f.map(x => String(x.rawValue).replace(/\D/g, '')).find(isValidEan); if (c) return c; } catch { /* weiter mit ZXing */ }
    }
    onStatus('Barcode wird gelesen …');
    const ZX = await loadZXing();
    const reader = zxReader(ZX);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    // Bildausschnitte [x, y, Breite, Höhe] als Anteil, Zielgröße der längeren Seite, auch zweites Binarisierungsverfahren?
    // ZXing findet Barcodes am Bildrand unzuverlässig → zusätzlich überlappende Streifen, damit der Code mittig liegt.
    const regions = [[0, 0, 1, 1, 1600, true], [0.2, 0.2, 0.6, 0.6, 1600, true]];
    for (const y of [0, 0.14, 0.28, 0.42, 0.56, 0.7]) regions.push([0, y, 1, 0.3, 1800, false]);
    for (const x of [0, 0.35, 0.7]) regions.push([x, 0, 0.3, 1, 1800, false]); // senkrechte Barcodes
    regions.push([0, 0, 1, 1, 2600, true], [0, 0, 1, 1, 1000, true]);
    const t0 = performance.now();
    for (const [rx, ry, rw, rh, target, both] of regions) {
      const sx = Math.round(W * rx), sy = Math.round(H * ry), sw = Math.round(W * rw), sh = Math.round(H * rh);
      const scale = Math.min(1, target / Math.max(sw, sh));
      canvas.width = Math.max(1, Math.round(sw * scale)); canvas.height = Math.max(1, Math.round(sh * scale));
      ctx.drawImage(im, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      for (const Bin of both ? [ZX.HybridBinarizer, ZX.GlobalHistogramBinarizer] : [ZX.HybridBinarizer]) {
        try {
          const src = new ZX.HTMLCanvasElementLuminanceSource(canvas);
          const text = reader.decode(new ZX.BinaryBitmap(new Bin(src))).getText();
          const c = String(text).replace(/\D/g, '');
          if (isValidEan(c)) return c;
        } catch { /* nächster Versuch */ }
        reader.reset();
      }
      if (performance.now() - t0 > 12000) break; // nicht ewig rechnen
      await new Promise(r => setTimeout(r, 0)); // Oberfläche reagieren lassen
    }
    return null;
  } finally { done(); }
}

export function cameraSupported() {
  return !!navigator.mediaDevices?.getUserMedia && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1');
}

/**
 * Startet den Scanner in videoEl. onCode(code) wird einmal pro bestätigtem Code aufgerufen
 * (zwei identische Lesungen hintereinander, gültige Prüfziffer). Rückgabe: stop()
 */
export async function startScanner(videoEl, onCode, onStatus = () => {}) {
  if (!cameraSupported()) throw new Error('Die Kamera ist nur über HTTPS verfügbar.');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  }).catch(e => {
    if (e.name === 'NotAllowedError') throw new Error('Kein Kamerazugriff. Bitte in den Einstellungen von iOS (Safari → Kamera) erlauben.');
    if (e.name === 'NotFoundError') throw new Error('Keine Kamera gefunden.');
    throw new Error('Kamera konnte nicht gestartet werden: ' + e.message);
  });
  videoEl.setAttribute('playsinline', ''); videoEl.muted = true;
  videoEl.srcObject = stream;
  await videoEl.play().catch(() => {});
  let stopped = false, last = null, lastCount = 0;
  const detector = await nativeDetector();
  let reader = null, ZX = null;
  if (!detector) {
    onStatus('Lade Barcode-Erkennung …');
    ZX = await loadZXing();
    reader = zxReader(ZX);
  }
  // Wo möglich leicht zoomen: Hüllen-Barcodes sind klein, und manche iPhones fokussieren erst ab ~15 cm
  try {
    const track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities?.() || {};
    if (caps.zoom) await track.applyConstraints({ advanced: [{ zoom: Math.min(caps.zoom.max, Math.max(caps.zoom.min, 2)) }] });
    if (caps.focusMode?.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
  } catch { /* nicht unterstützt */ }
  onStatus('Barcode in den Rahmen halten');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const accept = code => {
    const c = String(code).replace(/\D/g, '');
    if (!isValidEan(c)) return;
    if (c === last) lastCount++; else { last = c; lastCount = 1; }
    if (lastCount >= 2) { stopped = true; onCode(c); }
  };

  const tick = async () => {
    if (stopped) return;
    if (videoEl.readyState >= 2 && videoEl.videoWidth) {
      try {
        if (detector) {
          const found = await detector.detect(videoEl);
          if (found[0]) accept(found[0].rawValue);
        } else {
          // Mittleren Streifen auswerten (schneller, Barcode liegt meist mittig)
          const vw = videoEl.videoWidth, vh = videoEl.videoHeight;
          const cw = Math.min(1280, vw), scale = cw / vw;
          const sh = Math.round(vh * 0.45);
          canvas.width = cw; canvas.height = Math.round(sh * scale);
          ctx.drawImage(videoEl, 0, Math.round((vh - sh) / 2), vw, sh, 0, 0, canvas.width, canvas.height);
          const src = new ZX.HTMLCanvasElementLuminanceSource(canvas);
          const bmp = new ZX.BinaryBitmap(new ZX.HybridBinarizer(src));
          try { accept(reader.decode(bmp).getText()); } catch { /* kein Code in diesem Bild */ }
          reader.reset();
        }
      } catch { /* Einzelbild fehlgeschlagen */ }
    }
    if (!stopped) setTimeout(() => requestAnimationFrame(tick), detector ? 120 : 160);
  };
  tick();
  return function stop() {
    stopped = true;
    for (const t of stream.getTracks()) t.stop();
    videoEl.srcObject = null;
  };
}
