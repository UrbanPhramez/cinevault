// Import: TXT (Format der bestehenden Sammlungsliste), CSV, JSON → Importplan → Datenbank
import { fold, uid, nowISO, sortKey, parseNumber, compareText } from '../core/util.js';
import { newWork, newEdition, newInventory, EDITION_TYPES } from '../core/model.js';

// ---------------------------------------------------------------- Hinweis-Parser
const TYPE_PATTERNS = [
  [/extended/i, 'extended'],
  [/kinofassung|theatrical|kinoversion/i, 'theatrical'],
  [/director'?s?[’']?\s*cut|directors cut/i, 'directors'],
  [/steel\s*book/i, 'steelbook'],
  [/media\s*book/i, 'mediabook'],
  [/collector/i, 'collectors'],
  [/limited|limitiert/i, 'limited'],
  [/special edition|special-edition|sonderedition/i, 'special'],
  [/standard/i, 'standard'],
  [/komplett|complete|gesamtbox/i, 'complete'],
  [/unrated|uncut|final cut|alternative fassung|alternative schnittfassung/i, 'altcut'],
];
// Bekannte Bestandteile, die vollständig erklärt sind (kein Prüfhinweis nötig)
const EXPLAINED = /^(extended (edition|cut|version)|kinofassung|director'?s?[’']? cut|steelbook|mediabook|collector'?s?[’']? edition|limited edition|special edition|standard edition|komplett|komplette serie|&|und|\s)+$/i;

export function detectFormats(text) {
  const s = String(text || '');
  const out = [];
  if (/\b4\s?k\b|uhd|ultra\s?hd/i.test(s)) out.push('uhd');
  if (/blu-?\s?ray|\bbd\b|bluray/i.test(s)) out.push('bluray');
  if (/\bdvd\b/i.test(s)) out.push('dvd');
  if (/\bvhs\b|\bhd-?dvd\b|\blaserdisc\b|\bdigital\b/i.test(s)) out.push('other');
  return out;
}

function splitTopLevel(s, sep = ',') {
  const parts = []; let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === sep && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

export function parseSeasonList(text) {
  const out = new Set();
  const m = String(text || '').match(/staffel(?:n)?\s*([\d\s,–\-bis&und]+)/i) || String(text || '').match(/^([\d\s,–\-]+)$/);
  if (!m) return [];
  for (const part of m[1].split(/,|&|und/)) {
    const r = part.trim().match(/^(\d+)\s*(?:[–-]|bis)\s*(\d+)$/);
    if (r) { for (let i = +r[1]; i <= +r[2] && i - +r[1] < 60; i++) out.add(i); }
    else if (/^\d+$/.test(part.trim())) out.add(+part.trim());
  }
  return [...out].sort((a, b) => a - b);
}

/** Zerlegt den rechten Teil "Blu-ray, Extended Edition" in Formate, Editionstypen und Label. */
export function parseEditionInfo(right) {
  const parts = splitTopLevel(String(right || ''));
  let formats = [];
  const hints = [];
  for (const p of parts) {
    const f = detectFormats(p);
    if (f.length && !formats.length && p.replace(/4k|uhd|ultra\s?hd|blu-?\s?ray|bd|dvd|\+|&|und|\s/gi, '') === '') { formats = f; continue; }
    if (f.length && !formats.length) formats = f; // Format mit Zusatz im selben Teil
    hints.push(p);
  }
  const hintText = hints.join(', ');
  const types = [];
  for (const [re, t] of TYPE_PATTERNS) if (re.test(hintText) && !types.includes(t)) types.push(t);
  const seasons = parseSeasonList(hintText);
  const complete = types.includes('complete');
  // Label: Hinweistext ohne reine Staffelangabe
  let label = hintText.replace(/\(?\s*staffel(?:n)?\s*[\d\s,–\-]+\)?/i, '').replace(/\s{2,}/g, ' ').trim();
  if (/^komplett$/i.test(label)) label = 'Komplette Serie';
  const leftover = label.replace(/\(.*?\)/g, '').trim();
  const parenthetical = (label.match(/\((.*?)\)/) || [])[1] || null;
  const unexplained = label && (!EXPLAINED.test(leftover) || parenthetical) ? label : null;
  return { formats, types, label, seasons, complete, unexplained, parenthetical, hintText };
}

// ---------------------------------------------------------------- TXT
const YEAR_RE = /^(.*?)\s*\((\d{4})\)\s*$/;
const SEASON_IN_TITLE = /^(.*?)\s*[–—-]\s*Staffel(?:n)?\s+(\d+(?:\s*[–-]\s*\d+)?)\s*$/i;

export function parseTxt(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const rows = [];
  const notes = [];
  let category = null;
  let docTitle = null, stand = null;
  lines.forEach((rawLine, i) => {
    const line = rawLine.trim();
    if (!line) return;
    const lineNo = i + 1;
    if (/^stand\s*:/i.test(line)) { stand = line.replace(/^stand\s*:\s*/i, ''); return; }
    if (!line.includes('|')) {
      if (YEAR_RE.test(line)) {
        rows.push(rowFromParts(line, '', category, lineNo, line));
        notes.push({ kind: 'format-missing', line: lineNo, text: `Zeile ${lineNo}: Kein Format angegeben – als „Sonstiges“ übernommen.`, raw: line });
        return;
      }
      if (!docTitle && !rows.length && !category) docTitle = line;
      category = line;
      return;
    }
    const [left, ...rest] = line.split('|');
    rows.push(rowFromParts(left.trim(), rest.join('|').trim(), category, lineNo, line));
  });
  return { rows, notes, docTitle, stand };
}

function rowFromParts(left, right, category, lineNo, raw) {
  let title = left, year = null, seasons = [];
  const ym = left.match(YEAR_RE);
  if (ym) { title = ym[1].trim(); year = +ym[2]; }
  const sm = title.match(SEASON_IN_TITLE);
  if (sm) { title = sm[1].trim(); seasons = parseSeasonList('Staffel ' + sm[2]); }
  const info = parseEditionInfo(right);
  if (!seasons.length) seasons = info.seasons;
  const catSeries = /serie/i.test(category || '');
  const isSeries = catSeries || seasons.length > 0 || (info.complete && !year);
  const type = isSeries ? 'series' : /doku/i.test(category || '') ? 'documentary' : 'movie';
  return {
    line: lineNo, raw, category: category || null, title, year, type, seasons,
    formats: info.formats, types: info.types, label: info.label, complete: info.complete,
    unexplained: info.unexplained, parenthetical: info.parenthetical,
  };
}

// ---------------------------------------------------------------- CSV / JSON
const ALIASES = {
  title: ['titel', 'title', 'name', 'film', 'deutscher titel', 'filmtitel'],
  originalTitle: ['originaltitel', 'original title', 'original_title', 'originaltitle'],
  year: ['jahr', 'year', 'erscheinungsjahr', 'release year'],
  format: ['format', 'medium', 'formate'],
  edition: ['edition', 'editionsbezeichnung', 'fassung', 'editionshinweis'],
  type: ['typ', 'type', 'art', 'kind'],
  seasons: ['staffel', 'staffeln', 'season', 'seasons'],
  ean: ['ean', 'upc', 'barcode', 'ean/upc', 'gtin'],
  imdbId: ['imdb', 'imdb id', 'imdbid', 'imdb_id'],
  tmdbId: ['tmdb', 'tmdb id', 'tmdbid', 'tmdb_id'],
  category: ['kategorie', 'category', 'genre', 'regal'],
  notes: ['notizen', 'notes', 'bemerkung', 'notiz', 'kommentar'],
  purchaseDate: ['kaufdatum', 'purchase date', 'gekauft am'],
  price: ['preis', 'kaufpreis', 'price'],
  retailer: ['händler', 'haendler', 'retailer', 'shop'],
  watched: ['gesehen', 'watched'],
  rating: ['bewertung', 'eigene bewertung', 'rating', 'my rating'],
  status: ['status', 'besitzstatus'],
};
function mapKey(k) {
  const f = String(k || '').trim().toLowerCase();
  for (const [key, list] of Object.entries(ALIASES)) if (list.includes(f) || key.toLowerCase() === f) return key;
  return null;
}

export function parseCsvText(text) {
  const src = String(text || '').replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/)[0] || '';
  const delim = [';', '\t', ','].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"' && src[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cur); rows.push(row); row = []; cur = '';
    } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

function rowFromObject(o, lineNo) {
  const g = k => o[k] != null && String(o[k]).trim() !== '' ? String(o[k]).trim() : null;
  let title = g('title') || '';
  let year = g('year') ? parseInt(g('year'), 10) || null : null;
  const ym = !year && title.match(YEAR_RE);
  if (ym) { title = ym[1].trim(); year = +ym[2]; }
  let seasons = g('seasons') ? parseSeasonList(/staffel/i.test(g('seasons')) ? g('seasons') : 'Staffel ' + g('seasons')) : [];
  const sm = title.match(SEASON_IN_TITLE);
  if (sm) { title = sm[1].trim(); if (!seasons.length) seasons = parseSeasonList('Staffel ' + sm[2]); }
  const info = parseEditionInfo([g('format'), g('edition')].filter(Boolean).join(', '));
  if (!seasons.length) seasons = info.seasons;
  const typeRaw = (g('type') || '').toLowerCase();
  const type = /mini/.test(typeRaw) ? 'miniseries' : /serie|series|tv/.test(typeRaw) || seasons.length ? 'series'
    : /doku|docu/.test(typeRaw) ? 'documentary' : 'movie';
  const statusRaw = (g('status') || '').toLowerCase();
  return {
    line: lineNo, raw: JSON.stringify(o).slice(0, 200), category: g('category'), title, year, type, seasons,
    formats: info.formats, types: info.types, label: info.label, complete: info.complete, unexplained: null, parenthetical: null,
    originalTitle: g('originalTitle'), ean: g('ean'), imdbId: (g('imdbId') || '').match(/tt\d{5,}/)?.[0] || null,
    tmdbId: g('tmdbId') ? parseInt(g('tmdbId'), 10) || null : null, notes: g('notes'),
    purchaseDate: g('purchaseDate'), price: parseNumber(g('price')), retailer: g('retailer'),
    watched: /^(ja|yes|true|1|x)$/i.test(g('watched') || ''), rating: parseNumber(g('rating')),
    wish: /wunsch|wish/.test(statusRaw), ordered: /bestellt|ordered/.test(statusRaw),
  };
}

export function parseCsv(text) {
  const table = parseCsvText(text);
  if (!table.length) return { rows: [], notes: [{ kind: 'empty', text: 'Die Datei enthält keine Daten.' }] };
  const header = table[0].map(mapKey);
  if (!header.includes('title')) {
    // Keine erkennbare Kopfzeile → zeilenweise wie TXT behandeln
    return parseTxt(table.map(r => r.join(' | ')).join('\n'));
  }
  const rows = [], notes = [];
  table.slice(1).forEach((r, i) => {
    const o = {};
    header.forEach((k, j) => { if (k) o[k] = r[j]; });
    if (!o.title?.trim()) { notes.push({ kind: 'invalid', line: i + 2, text: `Zeile ${i + 2}: Kein Titel – übersprungen.` }); return; }
    rows.push(rowFromObject(o, i + 2));
  });
  return { rows, notes };
}

export function parseJson(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { return { error: 'Die JSON-Datei ist ungültig: ' + e.message }; }
  if (data && data.app === 'CINEVAULT' && data.kind === 'backup') return { backup: data };
  if (data && data.app === 'CINEVAULT' && data.kind === 'purchases') return { purchases: data };
  const list = Array.isArray(data) ? data : Array.isArray(data?.movies) ? data.movies : Array.isArray(data?.films) ? data.films : Array.isArray(data?.items) ? data.items : null;
  if (!list) return { error: 'Unbekannte JSON-Struktur. Erwartet wird eine Liste von Filmen oder ein CINEVAULT-Backup.' };
  const rows = [], notes = [];
  list.forEach((item, i) => {
    if (typeof item === 'string') { rows.push(...parseTxt(item).rows); return; }
    const o = {};
    for (const [k, v] of Object.entries(item || {})) { const mk = mapKey(k); if (mk) o[mk] = Array.isArray(v) ? v.join(', ') : v; }
    if (!o.title) { notes.push({ kind: 'invalid', line: i + 1, text: `Eintrag ${i + 1}: Kein Titel – übersprungen.` }); return; }
    rows.push(rowFromObject(o, i + 1));
  });
  return { rows, notes };
}

export function parseFile(name, text) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'json' || ext === 'cinevault') return parseJson(text);
  if (ext === 'csv' || ext === 'tsv') return parseCsv(text);
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return parseJson(text);
  return parseTxt(text);
}

// ---------------------------------------------------------------- Importplan
export const workKey = (title, year) => `${fold(title)}|${year || ''}`;

/**
 * Fasst Zeilen zu Werken zusammen, erkennt Duplikate (Datei & Bestand) und erzeugt Prüfhinweise.
 * repoView: { works: Iterable<work>, editionsOf(workId) }
 */
export function planImport(parsed, repoView) {
  const notes = [...(parsed.notes || [])];
  const existingByKey = new Map();
  const existingByTitle = new Map();
  for (const w of repoView.works) {
    existingByKey.set(workKey(w.title, w.year), w);
    if (w.originalTitle) existingByKey.set(workKey(w.originalTitle, w.year), w);
    const tk = fold(w.title);
    if (!existingByTitle.has(tk)) existingByTitle.set(tk, []);
    existingByTitle.get(tk).push(w);
  }
  const groups = new Map();
  for (const r of parsed.rows) {
    if (!r.title) continue;
    const isSeries = r.type === 'series' || r.type === 'miniseries';
    const key = isSeries ? workKey(r.title, r.year || '') : workKey(r.title, r.year);
    if (!groups.has(key)) groups.set(key, { key, title: r.title, year: r.year, type: r.type, category: r.category, rows: [] });
    const g = groups.get(key);
    if (r.type !== 'movie' && g.type === 'movie') g.type = r.type;
    g.rows.push(r);
  }
  const items = [];
  for (const g of groups.values()) {
    const editions = [];
    const seen = new Set();
    for (const r of g.rows) {
      const formats = r.formats.length ? r.formats : ['other'];
      for (const f of formats) {
        const sig = `${f}|${r.label}|${r.seasons.join(',')}`;
        if (seen.has(sig)) {
          notes.push({ kind: 'duplicate-in-file', line: r.line, workKey: g.key, text: `„${r.title}${r.year ? ` (${r.year})` : ''}“ ist in der Datei doppelt enthalten (Zeile ${r.line}). Der doppelte Eintrag wurde nicht erneut angelegt.` });
          continue;
        }
        seen.add(sig);
        editions.push({ format: f, types: r.types.filter(t => t !== 'complete' || g.type !== 'movie'), label: r.label || '', seasons: r.seasons, row: r });
      }
      if (r.unexplained) {
        const suggestion = /buch/i.test(r.parenthetical || r.unexplained) ? 'mediabook' : null;
        notes.push({
          kind: 'edition-hint', line: r.line, workKey: g.key, suggestion,
          text: `„${r.title}“: Editionshinweis „${r.unexplained}“ wurde unverändert als Editionsbezeichnung übernommen.${suggestion ? ' Handelt es sich um ein Mediabook?' : ''}`,
        });
      }
      if ((r.type === 'series' || r.type === 'miniseries') && r.complete && !r.seasons.length) {
        notes.push({ kind: 'seasons-unknown', line: r.line, workKey: g.key, text: `„${r.title}“: „komplett“ ohne Staffelangabe. Die Staffeln werden erst nach dem Abgleich mit TMDB zugeordnet – bis dahin wird keine Staffel automatisch als vorhanden markiert.` });
      }
    }
    const existing = existingByKey.get(g.key) || null;
    const sameTitle = (existingByTitle.get(fold(g.title)) || []).filter(w => w !== existing);
    items.push({ ...g, editions, existingWorkId: existing?.id || null, action: existing ? 'add-edition' : 'create', sameTitle: sameTitle.map(w => w.id) });
  }
  // Gleicher Titel, unterschiedliche Jahre innerhalb der Datei
  const byTitle = new Map();
  for (const it of items) { const t = fold(it.title); if (!byTitle.has(t)) byTitle.set(t, []); byTitle.get(t).push(it); }
  for (const [, list] of byTitle) {
    if (list.length > 1 && list.every(x => x.year)) {
      notes.push({ kind: 'same-title', workKey: list[0].key, text: `„${list[0].title}“ kommt mit unterschiedlichen Jahren vor (${list.map(x => x.year).join(', ')}). Als ${list.length} eigenständige Werke übernommen.` });
    }
  }
  for (const it of items) {
    if (it.existingWorkId) {
      const exEds = repoView.editionsOf(it.existingWorkId);
      const newOnes = it.editions.filter(e => !exEds.some(x => x.format === e.format && (x.label || '') === (e.label || '') && (x.seasons || []).join(',') === e.seasons.join(',')));
      if (!newOnes.length) {
        it.action = 'skip';
        notes.push({ kind: 'duplicate-existing', workKey: it.key, text: `„${it.title}${it.year ? ` (${it.year})` : ''}“ ist bereits mit dieser Edition im Bestand – wird übersprungen.` });
      } else {
        it.editions = newOnes;
        notes.push({ kind: 'existing-new-edition', workKey: it.key, text: `„${it.title}“ ist bereits vorhanden – ${newOnes.length === 1 ? 'eine neue Edition wird' : newOnes.length + ' neue Editionen werden'} hinzugefügt.` });
      }
    }
  }
  items.sort((a, b) => compareText(sortKey(a.title), sortKey(b.title)));
  const editionCount = items.filter(i => i.action !== 'skip').reduce((s, i) => s + i.editions.length, 0);
  return {
    items, notes,
    summary: {
      rows: parsed.rows.length,
      works: items.filter(i => i.action === 'create').length,
      editions: editionCount,
      skipped: items.filter(i => i.action === 'skip').length,
      series: items.filter(i => i.type === 'series' || i.type === 'miniseries').length,
    },
  };
}

// ---------------------------------------------------------------- Filmreihen aus dem Pflichtenheft
// Grundlage: die im Pflichtenheft (Abschnitt 12.1) genannten Filmreihen der eigenen Sammlung.
// Diese Gruppen sind vorläufig und werden beim TMDB-Abgleich mit der echten Filmreihe verknüpft.
export const SPEC_FRANCHISES = [
  { name: 'Harry Potter', re: /^harry potter\b/ },
  { name: 'Zurück in die Zukunft', re: /^zuruck in die zukunft\b/ },
  { name: 'Der Herr der Ringe', re: /^der herr der ringe\b/ },
  { name: 'Stirb langsam', re: /^stirb langsam\b/ },
  { name: 'Pirates of the Caribbean', re: /^(pirates of the caribbean|fluch der karibik)\b/ },
  { name: 'Spider-Man', re: /^spider man( \d+)?$/ },
  { name: 'X-Men', re: /^x men( \d+| der letzte widerstand)?$/ },
  { name: "Ocean's", re: /^oceans (eleven|twelve|thirteen)$/ },
  { name: 'Die Mumie', re: /^die mumie\b/ },
  { name: 'Bourne', re: /^(die|das) bourne\b/ },
  { name: 'Rush Hour', re: /^rush hour\b/ },
  { name: 'Hangover', re: /^hangover( \d+)?$/ },
  { name: 'Die Tribute von Panem', re: /^die tribute von panem\b/ },
];

/** Baut Datenbankoperationen aus einem Importplan. */
export function buildImportOps(plan, { existingCollections = [], seedFranchises = false, getWork } = {}) {
  const ops = [];
  const t = nowISO();
  const createdWorks = [];
  const keyToWorkId = new Map();
  for (const it of plan.items) {
    if (it.action === 'skip' || !it.editions.length) { if (it.existingWorkId) keyToWorkId.set(it.key, it.existingWorkId); continue; }
    let workId = it.existingWorkId;
    if (!workId) {
      const first = it.editions[0].row;
      const w = newWork({
        type: it.type, title: it.title, year: it.year || null, category: it.category || null, source: 'import',
        originalTitle: first.originalTitle || '', imdbId: first.imdbId || null,
        tmdbId: first.tmdbId || null, tmdbType: first.tmdbId ? (it.type === 'movie' || it.type === 'documentary' ? 'movie' : 'tv') : null,
        notes: first.notes || '',
        enrich: { status: 'pending', candidates: [], updatedAt: null, error: null },
      });
      if (first.watched) w.personal.watched = true;
      workId = w.id;
      ops.push({ store: 'works', put: w });
      createdWorks.push(w);
      if (first.rating != null) ops.push({ store: 'ratings', put: { id: `${w.id}|personal`, workId: w.id, source: 'personal', value: Math.max(0, Math.min(10, first.rating)), votes: null, updatedAt: t } });
      if (first.wish) {
        ops.push({ store: 'wishlist', put: { id: uid('wl'), workId: w.id, format: it.editions[0].format, editionWish: it.editions[0].label, priority: 2, targetPrice: null, notes: '', status: first.ordered ? 'ordered' : 'wanted', seasons: [], createdAt: t, updatedAt: t } });
      }
    }
    keyToWorkId.set(it.key, workId);
    const first = it.editions[0].row;
    if (first.wish && !it.existingWorkId) continue; // Wunschlisteneintrag ohne Bestand
    for (const e of it.editions) {
      const ed = newEdition({ workId, format: e.format, types: e.types, label: e.label, seasons: e.seasons, ean: e.row.ean || '', notes: '' });
      ops.push({ store: 'editions', put: ed });
      ops.push({ store: 'inventory', put: newInventory({ editionId: ed.id, status: e.row.ordered ? 'ordered' : 'owned', purchaseDate: e.row.purchaseDate || '', price: e.row.price ?? null, retailer: e.row.retailer || '' }) });
    }
  }
  if (seedFranchises) {
    const allWorks = [...createdWorks];
    for (const fr of SPEC_FRANCHISES) {
      const members = allWorks.filter(w => w.type === 'movie' && fr.re.test(fold(w.title)));
      if (members.length < 2) continue;
      const existing = existingCollections.find(c => fold(c.name) === fold(fr.name));
      const ids = members.sort((a, b) => (a.year || 0) - (b.year || 0)).map(w => w.id);
      if (existing) {
        ops.push({ store: 'collections', put: { ...existing, workIds: [...new Set([...(existing.workIds || []), ...ids])], updatedAt: t } });
      } else {
        ops.push({ store: 'collections', put: { id: uid('c'), name: fr.name, tmdbId: null, overview: '', posterPath: null, backdropPath: null, parts: [], workIds: ids, excludedWorkIds: [], source: 'spec', fetchedAt: null, createdAt: t, updatedAt: t } });
      }
    }
  }
  void getWork;
  // Prüfhinweise an Werke binden
  const review = plan.notes.map(n => ({
    id: uid('n'), kind: n.kind, text: n.text, line: n.line || null, suggestion: n.suggestion || null,
    workId: n.workKey ? keyToWorkId.get(n.workKey) || null : null, resolved: false, createdAt: t,
  }));
  return { ops, review, createdWorks, keyToWorkId };
}

export function describeEditionTypes(types) {
  return (types || []).map(t => EDITION_TYPES[t]).filter(Boolean).join(', ');
}
