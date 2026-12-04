// CINEVAULT – allgemeine Hilfsfunktionen (keine DOM-Abhängigkeiten, auch in Node testbar)

export const APP_VERSION = '1.2.0';

export function uid(prefix = 'x') {
  const t = Date.now().toString(36);
  const r = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${t}${r}`;
}

export const nowISO = () => new Date().toISOString();
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Normalisierung für Suche & Vergleich:
 * Kleinschreibung, Diakritika entfernen, Umlaut-Schreibweisen vereinheitlichen
 * (ä = ae = a), ß = ss, Apostrophe entfernen, Satzzeichen → Leerzeichen.
 */
export function fold(str) {
  if (str == null) return '';
  let s = String(str).toLowerCase();
  s = s.replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ø/g, 'o').replace(/&/g, ' und ');
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  s = s.replace(/['’‘`´]/g, '');
  s = s.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
  s = s.replace(/[^a-z0-9]+/g, ' ').trim();
  return s;
}

const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };
const NUM_TO_ROMAN = Object.fromEntries(Object.entries(ROMAN).map(([k, v]) => [v, k]));

/** Zerlegt Text in normalisierte Tokens; Bindestrich-Wörter zusätzlich zusammengezogen (Spider-Man → spiderman). */
export function tokenize(str, { variants = true } = {}) {
  if (!str) return [];
  const raw = String(str);
  const tokens = fold(raw).split(' ').filter(Boolean);
  if (!variants) return tokens;
  const out = new Set(tokens);
  for (const m of raw.matchAll(/([\p{L}\p{N}]+)(?:[-‐–][\p{L}\p{N}]+)+/gu)) {
    const joined = fold(m[0]).replace(/ /g, '');
    if (joined) out.add(joined);
  }
  for (const t of tokens) {
    if (ROMAN[t]) out.add(ROMAN[t]);
  }
  return [...out];
}

/** Gleiche Normalisierung wie tokenize, aber für Suchanfragen (keine Varianten außer römisch). */
export function queryTokens(str) {
  const tokens = fold(str).split(' ').filter(Boolean);
  return tokens.map(t => ({ t, alt: ROMAN[t] || NUM_TO_ROMAN[t] || null }));
}

const ARTICLES = ['der', 'die', 'das', 'the', 'a', 'an', 'ein', 'eine', 'le', 'la', 'les', 'il', 'el'];
/** Sortierschlüssel: führende deutsche/englische Artikel ignorieren. */
export function sortKey(title) {
  const f = fold(title);
  const parts = f.split(' ');
  if (parts.length > 1 && ARTICLES.includes(parts[0])) parts.shift();
  return parts.join(' ');
}

export const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

export function compareText(a, b) {
  return collator.compare(a || '', b || '');
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function fmtDate(iso, opts = { day: '2-digit', month: '2-digit', year: 'numeric' }) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  if (isNaN(d)) return '';
  return d.toLocaleDateString('de-DE', opts);
}
export function fmtDateLong(iso) {
  return fmtDate(iso, { day: 'numeric', month: 'long', year: 'numeric' });
}
export function fmtDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function fmtRuntime(min) {
  if (!min) return '';
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} Std.${m ? ' ' + m + ' Min.' : ''}` : `${m} Min.`;
}
export function fmtHours(min) {
  if (!min) return '0 Std.';
  const h = Math.floor(min / 60);
  const d = Math.floor(h / 24);
  return d >= 2 ? `${fmtNumber(h)} Std. (${fmtNumber(d)} Tage)` : `${fmtNumber(h)} Std. ${min % 60} Min.`;
}
export function fmtNumber(n, digits = 0) {
  if (n == null || isNaN(n)) return '–';
  return Number(n).toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export function fmtMoney(n) {
  if (n == null || n === '' || isNaN(n)) return '';
  return Number(n).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
}
export function parseNumber(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v).trim().replace(/[€\s]/g, '');
  if (!s) return null;
  // 1.234,56 oder 1234.56
  let norm = s;
  if (/,\d{1,2}$/.test(s)) norm = s.replace(/\./g, '').replace(',', '.');
  const n = Number(norm);
  return isFinite(n) ? n : null;
}

export function debounce(fn, ms = 150) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const uniq = arr => [...new Set(arr.filter(v => v != null && v !== ''))];
export const decadeOf = y => (y ? Math.floor(y / 10) * 10 : null);

export function countBy(items, keyFn) {
  const m = new Map();
  for (const it of items) {
    const keys = keyFn(it);
    for (const k of Array.isArray(keys) ? keys : [keys]) {
      if (k == null || k === '') continue;
      m.set(k, (m.get(k) || 0) + 1);
    }
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || compareText(String(a[0]), String(b[0])));
}

/** Damerau-Levenshtein mit Abbruch über max. */
export function editDistance(a, b, max = 2) {
  if (a === b) return 0;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev2 = null, prev = Array.from({ length: lb + 1 }, (_, i) => i), cur;
  for (let i = 1; i <= la; i++) {
    cur = [i];
    let rowMin = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[lb];
}

/** Titelähnlichkeit 0..1 auf Tokenbasis. */
export function titleSimilarity(a, b) {
  const ta = new Set(fold(a).split(' ').filter(Boolean));
  const tb = new Set(fold(b).split(' ').filter(Boolean));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return (2 * inter) / (ta.size + tb.size);
}

/** EAN-8/EAN-13/UPC-A Prüfziffer validieren. */
export function isValidEan(code) {
  const s = String(code || '').replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(s.length)) return false;
  const digits = s.split('').map(Number);
  const check = digits.pop();
  let sum = 0;
  digits.reverse().forEach((d, i) => { sum += d * (i % 2 === 0 ? 3 : 1); });
  return (10 - (sum % 10)) % 10 === check;
}
export function normalizeEan(code) {
  const s = String(code || '').replace(/\D/g, '');
  // UPC-A (12) als EAN-13 mit führender 0 vergleichbar machen
  return s.length === 12 ? '0' + s : s;
}

const regionNames = (() => { try { return new Intl.DisplayNames(['de'], { type: 'region' }); } catch { return null; } })();
const languageNames = (() => { try { return new Intl.DisplayNames(['de'], { type: 'language' }); } catch { return null; } })();
export function countryName(code) {
  if (!code) return '';
  if (code.length !== 2) return code;
  try { return regionNames?.of(code.toUpperCase()) || code; } catch { return code; }
}
export function languageName(code) {
  if (!code) return '';
  try { return languageNames?.of(code) || code; } catch { return code; }
}

export function pluralize(n, one, many) {
  return `${fmtNumber(n)} ${n === 1 ? one : many}`;
}

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function dateStamp(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Sichtungsdatum: „März 2026“, „2026“ oder leer (Datum ist optional) */
export function fmtWatchDate(d) {
  if (!d) return '';
  const [y, m] = String(d).split('-');
  if (!m) return y;
  return new Date(+y, +m - 1, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
}
