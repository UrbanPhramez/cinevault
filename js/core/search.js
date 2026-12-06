// Lokale Volltextsuche: invertierter Index mit Präfix-, Fehler- und Variantenabgleich.
// Läuft vollständig offline auf den im Speicher gehaltenen Daten.
import { state, idx, dataVersion } from './repo.js';
import { tokenize, queryTokens, fold, editDistance, countryName } from './util.js';
import { WORK_TYPES, FORMATS, EDITION_TYPES, groupOfJob, CREW_GROUPS } from './model.js';
import { ownership } from './status.js';

const FIELD_LABEL = {
  title: 'Titel', original: 'Originaltitel', alt: 'Alternativer Titel', collection: 'Filmreihe', year: 'Jahr',
  director: 'Regie', composer: 'Filmmusik', cast: 'Darsteller', castMinor: 'Darsteller', crew: 'Stab', writer: 'Drehbuch',
  producer: 'Produktion', camera: 'Kamera', character: 'Rolle', genre: 'Genre', country: 'Land', category: 'Kategorie',
  keyword: 'Schlagwort', ean: 'EAN', notes: 'Notiz', edition: 'Edition', type: 'Typ',
};
const W = {
  title: 10, original: 9, alt: 6, collection: 5, year: 6, director: 5.5, composer: 5.5, cast: 4.5, castMinor: 2.5,
  writer: 3.5, producer: 3, camera: 3, crew: 2.5, character: 2, genre: 3, country: 2.5, category: 2, keyword: 1.2,
  ean: 12, notes: 1.5, edition: 2, type: 2,
};

let built = -1;
let vocab = new Map();       // token -> Map(docId -> {w, f})
let sortedVocab = [];        // für Präfixsuche
let docs = new Map();        // docId -> {titleF, origF, altF[]}
let personVocab = new Map(); // token -> Set(personId)
let personSorted = [];

function add(token, docId, field) {
  if (!token) return;
  const w = W[field];
  let m = vocab.get(token);
  if (!m) vocab.set(token, (m = new Map()));
  const cur = m.get(docId);
  if (!cur || cur.w < w) m.set(docId, { w, f: field });
}
function addText(text, docId, field) {
  for (const t of tokenize(text)) add(t, docId, field);
}

export function buildIndex(force = false) {
  if (!force && built === dataVersion()) return;
  vocab = new Map(); docs = new Map(); personVocab = new Map();
  for (const w of state.works.values()) {
    const id = w.id;
    addText(w.title, id, 'title');
    addText(w.originalTitle, id, 'original');
    for (const a of w.altTitles || []) addText(a, id, 'alt');
    if (w.year) add(String(w.year), id, 'year');
    for (const g of w.genres || []) addText(g, id, 'genre');
    for (const c of w.countries || []) { addText(countryName(c), id, 'country'); add(fold(c), id, 'country'); }
    if (w.category) addText(w.category, id, 'category');
    for (const k of w.keywords || []) addText(k, id, 'keyword');
    if (w.notes) addText(w.notes, id, 'notes');
    if (w.personal?.review) addText(w.personal.review, id, 'notes');
    addText(WORK_TYPES[w.type], id, 'type');
    for (const c of idx.collectionsByWork.get(id) || []) addText(c.name, id, 'collection');
    for (const e of idx.editionsByWork.get(id) || []) {
      if (e.ean) { const s = e.ean.replace(/\D/g, ''); add(s, id, 'ean'); if (s.length === 12) add('0' + s, id, 'ean'); if (s.length === 13 && s[0] === '0') add(s.slice(1), id, 'ean'); }
      if (e.label) addText(e.label, id, 'edition');
      for (const t of e.types || []) addText(EDITION_TYPES[t], id, 'edition');
      addText(FORMATS[e.format]?.label, id, 'edition');
      if (e.notes) addText(e.notes, id, 'notes');
      if (e.boxSetId) { const b = state.boxsets.get(e.boxSetId); if (b) { addText(b.title, id, 'edition'); if (b.ean) add(b.ean.replace(/\D/g, ''), id, 'ean'); } }
    }
    for (const c of idx.creditsByWork.get(id) || []) {
      const name = c.name || state.persons.get(c.personId)?.name;
      if (!name) continue;
      let field;
      if (c.kind === 'cast') field = (c.order ?? 99) < 15 ? 'cast' : 'castMinor';
      else {
        const g = groupOfJob(c.job);
        field = g === 'director' ? 'director' : g === 'composer' ? 'composer' : g === 'writer' ? 'writer'
          : g === 'producer' || g === 'exec' ? 'producer' : g === 'camera' ? 'camera' : 'crew';
      }
      addText(name, id, field);
      if (c.character) addText(c.character, id, 'character');
    }
    docs.set(id, { titleF: fold(w.title), origF: fold(w.originalTitle), altF: (w.altTitles || []).map(fold) });
  }
  sortedVocab = [...vocab.keys()].sort();
  for (const p of state.persons.values()) {
    if (!(idx.creditsByPerson.get(p.id) || []).length) continue;
    for (const t of tokenize(p.name)) {
      let s = personVocab.get(t);
      if (!s) personVocab.set(t, (s = new Set()));
      s.add(p.id);
    }
  }
  personSorted = [...personVocab.keys()].sort();
  built = dataVersion();
}

function lowerBound(arr, q) {
  let lo = 0, hi = arr.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < q) lo = mid + 1; else hi = mid; }
  return lo;
}

/** Findet alle Vokabeltokens zu einem Suchtoken: [{token, quality}] */
function expandToken(q, alt, sorted, vocabMap) {
  const out = new Map();
  const set = (tok, quality) => { if ((out.get(tok) || 0) < quality) out.set(tok, quality); };
  if (vocabMap.has(q)) set(q, 1);
  if (alt && vocabMap.has(alt)) set(alt, 0.9);
  // Präfix
  for (let i = lowerBound(sorted, q); i < sorted.length && sorted[i].startsWith(q); i++) {
    if (sorted[i] !== q) set(sorted[i], q.length >= 3 ? 0.8 : 0.6);
  }
  // Fehlertoleranz (ab 4 Zeichen)
  if (q.length >= 4 && !/^\d+$/.test(q)) { // Zahlen (Jahre) nie unscharf
    const max = q.length >= 8 ? 2 : 1;
    for (const tok of sorted) {
      if (out.has(tok)) continue;
      if (Math.abs(tok.length - q.length) <= max) {
        if (editDistance(q, tok, max) <= max) { set(tok, 0.5); continue; }
      }
      // Tippfehler in unvollständigem Wort: Präfix gleicher Länge vergleichen
      if (q.length >= 5 && tok.length > q.length && tok[0] === q[0]) {
        if (editDistance(q, tok.slice(0, q.length), 1) <= 1) set(tok, 0.4);
      }
    }
  }
  return out;
}

/**
 * Sucht Werke. Liefert [{work, score, matched: string|null, partial}]
 * Mehrere Begriffe werden UND-verknüpft; gibt es keinen gemeinsamen Treffer, folgt eine ODER-Liste (partial).
 */
export function searchWorks(query, { limit = 200 } = {}) {
  buildIndex();
  const qts = queryTokens(query);
  if (!qts.length) return [];
  const perToken = qts.map(({ t, alt }) => {
    const res = new Map();
    for (const [tok, quality] of expandToken(t, alt, sortedVocab, vocab)) {
      for (const [docId, { w, f }] of vocab.get(tok)) {
        const s = w * quality;
        const cur = res.get(docId);
        if (!cur || cur.s < s) res.set(docId, { s, f });
      }
    }
    return res;
  });
  const qFold = fold(query);
  const score = (docId, maps) => {
    let s = 0; const fields = [];
    for (const m of maps) { const v = m.get(docId); if (v) { s += v.s; fields.push(v.f); } }
    const d = docs.get(docId);
    if (d && qFold) {
      const titles = [d.titleF, d.origF, ...d.altF];
      if (titles.includes(qFold)) s += 50;
      else if (titles.some(t => t.startsWith(qFold))) s += 22;
      else if (titles.some(t => t.includes(qFold))) s += 12;
    }
    if (ownership(docId).owned) s += 1.5;
    const nonTitle = fields.find(f => !['title', 'original', 'alt', 'year'].includes(f));
    return { s, matched: nonTitle ? FIELD_LABEL[nonTitle] : null };
  };
  let ids = [...perToken[0].keys()].filter(id => perToken.every(m => m.has(id)));
  let partial = false;
  if (!ids.length && perToken.length > 1) {
    partial = true;
    ids = [...new Set(perToken.flatMap(m => [...m.keys()]))];
  }
  const res = ids.map(id => {
    const { s, matched } = score(id, perToken);
    return { work: state.works.get(id), score: partial ? s * 0.5 : s, matched, partial };
  }).filter(r => r.work);
  res.sort((a, b) => b.score - a.score || (a.work.sortKey || '').localeCompare(b.work.sortKey || ''));
  return res.slice(0, limit);
}

/** Personen mit Credits in der Datenbank; alle Suchbegriffe müssen passen. */
export function searchPersons(query, { limit = 12 } = {}) {
  buildIndex();
  const qts = queryTokens(query);
  if (!qts.length) return [];
  let ids = null;
  const scores = new Map();
  for (const { t, alt } of qts) {
    const found = new Map();
    for (const [tok, quality] of expandToken(t, alt, personSorted, personVocab)) {
      for (const pid of personVocab.get(tok)) found.set(pid, Math.max(found.get(pid) || 0, quality));
    }
    ids = ids ? new Set([...ids].filter(id => found.has(id))) : new Set(found.keys());
    for (const [pid, q] of found) scores.set(pid, (scores.get(pid) || 0) + q);
  }
  return [...(ids || [])].map(pid => {
    const p = state.persons.get(pid);
    const credits = idx.creditsByPerson.get(pid) || [];
    const workIds = new Set(credits.map(c => c.workId).filter(wid => ownership(wid).owned));
    const roles = new Set();
    for (const c of credits) {
      if (c.kind === 'cast') roles.add('Darsteller');
      else { const g = groupOfJob(c.job); const grp = CREW_GROUPS.find(x => x.key === g); if (grp) roles.add(grp.label); }
    }
    return { person: p, count: workIds.size, roles: [...roles], score: scores.get(pid) + Math.min(workIds.size, 20) * 0.15 };
  }).filter(r => r.person && r.count > 0)
    .sort((a, b) => b.score - a.score || b.count - a.count)
    .slice(0, limit);
}

/** Exakter EAN-Abgleich (EAN-13/UPC-A tolerant). */
export function findByEan(code) {
  const s = String(code || '').replace(/\D/g, '');
  const key = s.length === 12 ? '0' + s : s;
  return idx.editionsByEan.get(key) || [];
}
