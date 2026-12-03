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
    const hints = new Map();
    hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A, ZX.BarcodeFormat.UPC_E]);
    hints.set(ZX.DecodeHintType.TRY_HARDER, true);
    reader = new ZX.MultiFormatReader();
    reader.setHints(hints);
  }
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
