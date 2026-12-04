// Texterkennung auf Cover-Fotos – lokal im Browser mit Tesseract.js (Apache 2.0), kein Upload.
// Die Bibliothek (~5 MB) wird erst beim ersten Gebrauch geladen und danach offline gespeichert.
import { resizeImage } from './images.js';

const BASE = new URL('../../vendor/ocr/', import.meta.url).href.replace(/\/$/, '');
let libPromise = null, workerPromise = null;

function loadLib() {
  if (globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  if (!libPromise) {
    libPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `${BASE}/tesseract.min.js`;
      s.onload = () => resolve(globalThis.Tesseract);
      s.onerror = () => { libPromise = null; reject(new Error('Texterkennung konnte nicht geladen werden. Beim ersten Mal ist eine Internetverbindung nötig.')); };
      document.head.appendChild(s);
    });
  }
  return libPromise;
}

let progressCb = () => {};
async function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const T = await loadLib();
      return T.createWorker('deu', 1 /* LSTM */, {
        workerPath: `${BASE}/worker.min.js`, corePath: BASE, langPath: BASE, gzip: true, workerBlobURL: false,
        logger: m => progressCb(m),
      });
    })().catch(e => { workerPromise = null; throw e; });
  }
  return workerPromise;
}

const NOISE = /^(blu[\s-]?ray|4k|uhd|ultra|hd|dvd|disc|discs|fsk|steelbook|edition|limited|collector'?s?|dolby|atmos|vision|hdr|hdr10|extended|cut|version|digital|copy|bonus|special|exklusiv|deutsch|german|original|kinofassung|film|movie|the|der|die|das|und|and|von|mit|ab|jahren|freigegeben)$/i;

/** Liefert erkannte Zeilen (Text, Zuverlässigkeit, Schrifthöhe) – die größten Zeilen sind meist der Titel. */
export async function recognizeCover(file, onProgress = () => {}) {
  progressCb = m => {
    const label = { 'loading tesseract core': 'Lade Texterkennung …', 'initializing tesseract': 'Starte Texterkennung …', 'loading language traineddata': 'Lade Sprachdaten …', 'recognizing text': 'Erkenne Text …' }[m.status] || 'Bereite vor …';
    onProgress(label, m.progress || 0);
  };
  // Zwei Durchgänge: normale Auflösung (kleine Schrift) und verkleinert (große Titelschrift wird so zuverlässiger erkannt)
  const worker = await getWorker();
  const lines = [];
  let fallbackText = '';
  for (const [max, factor] of [[1800, 1], [640, 1800 / 640]]) {
    const { blob, width } = await resizeImage(file, max, 0.9);
    const scale = max === 1800 ? 1 : Math.max(1, 1800 / Math.max(width, 1)) || factor;
    const { data } = await worker.recognize(blob, {}, { text: true, blocks: true });
    fallbackText ||= data.text || '';
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
      const text = (l.text || '').replace(/[|_~^°*•·]+/g, ' ').replace(/\s+/g, ' ').trim();
      const letters = (text.match(/[\p{L}\p{N}]/gu) || []).length;
      if (text.length < 2 || letters / text.length < 0.6) continue;
      const h = ((l.bbox?.y1 || 0) - (l.bbox?.y0 || 0)) * scale;
      const dup = lines.find(x => x.text.toLowerCase() === text.toLowerCase());
      if (dup) { dup.conf = Math.max(dup.conf, l.confidence || 0); dup.h = Math.max(dup.h, h); }
      else lines.push({ text, conf: l.confidence || 0, h });
    }
  }
  const data = { text: fallbackText };
  if (!lines.length && data.text) for (const t of data.text.split('\n')) if (t.trim().length > 2) lines.push({ text: t.trim(), conf: 50, h: 10 });
  return lines;
}

/** Baut Suchbegriffe aus den erkannten Zeilen: große, sichere Zeilen zuerst, Format-/Werbewörter entfernt. */
export function queriesFromLines(lines) {
  const clean = t => t.split(' ').filter(w => !NOISE.test(w.replace(/[^\p{L}\p{N}'-]/gu, '')) && w.replace(/[^\p{L}\p{N}]/gu, '').length > 1).join(' ').trim();
  const good = lines.filter(l => l.conf >= 45).map(l => ({ ...l, q: clean(l.text) })).filter(l => l.q.length >= 3)
    .sort((a, b) => b.h - a.h || b.conf - a.conf);
  const top = good.slice(0, 4);
  const queries = [];
  if (top.length > 1) queries.push(top.slice(0, 2).map(l => l.q).join(' '));
  for (const l of top) queries.push(l.q);
  return [...new Set(queries)];
}

export function terminate() {
  workerPromise?.then(w => w.terminate()).catch(() => {});
  workerPromise = null;
}
