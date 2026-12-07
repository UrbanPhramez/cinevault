// Käufe-Import (JSON): Rechnungsdaten → Kaufdatum, Preis, Händler, Edition, EAN; Boxen → Boxsets; Unbekanntes → neue Titel.
// Ablauf: parsePurchaseFile → planPurchases (Vorschau, nichts wird geändert) → applyPurchases (nur ausgewählte Zeilen).
// Wiederholtes Einlesen derselben Datei ist unschädlich: jeder Kauf trägt eine feste ID (importRef), bereits übernommene
// Käufe werden erkannt und übersprungen.
import { state, idx, commit, touchWork } from '../core/repo.js';
import { newEdition, newInventory, newWork, FORMATS } from '../core/model.js';
import { fold, nowISO, uid, isValidEan } from '../core/util.js';
import { searchWorks } from '../core/search.js';
import * as tmdb from './tmdb.js';
import { createWorkFromTmdb } from './enrich.js';

export const PURCHASE_FORMAT = 1;
const FORMAT_ALIASES = { uhd: 'uhd', '4k': 'uhd', '4k uhd': 'uhd', 'ultra hd': 'uhd', bluray: 'bluray', 'blu-ray': 'bluray', bd: 'bluray', dvd: 'dvd', other: 'other' };

/** Erkennt eine CINEVAULT-Kaufdatei (auch eine nackte Liste von Käufen). */
export function parsePurchaseFile(text) {
  let obj;
  try { obj = JSON.parse(String(text).replace(/^﻿/, '')); } catch (e) { return { error: 'Die Datei ist kein gültiges JSON: ' + e.message }; }
  const list = Array.isArray(obj) ? obj : obj?.purchases;
  if (!Array.isArray(list)) return { error: 'Keine Käufe gefunden. Erwartet wird {"app":"CINEVAULT","kind":"purchases","purchases":[…]}.' };
  if (obj?.format > PURCHASE_FORMAT) return { error: `Die Datei stammt aus einer neueren Version (Format ${obj.format}). Bitte CINEVAULT aktualisieren.` };
  const errors = [];
  const purchases = list.map((p, i) => {
    const items = Array.isArray(p.items) && p.items.length ? p.items : [{ title: p.title, year: p.year, originalTitle: p.originalTitle, type: p.type, seasons: p.seasons, tmdbId: p.tmdbId, tmdbType: p.tmdbType, imdbId: p.imdbId }];
    const format = FORMAT_ALIASES[String(p.format || '').toLowerCase()] || null;
    if (!items.every(it => it && String(it.title || '').trim())) errors.push(`Kauf ${i + 1}: Titel fehlt.`);
    if (!format) errors.push(`Kauf ${i + 1} (${items[0]?.title || '?'}): unbekanntes Format „${p.format}“ (erlaubt: uhd, bluray, dvd).`);
    const ean = String(p.ean || '').replace(/\D/g, '');
    return {
      id: String(p.id || `${p.shop || 'kauf'}-${p.orderNumber || ''}-${i + 1}`),
      shop: p.shop || '', orderNumber: p.orderNumber || '', invoiceNumber: p.invoiceNumber || '',
      date: p.orderDate || p.date || '', invoiceDate: p.invoiceDate || '',
      price: p.price == null || p.price === '' ? null : Number(String(p.price).replace(',', '.')),
      condition: p.condition || '', format: format || 'bluray', label: p.edition || p.label || '', types: Array.isArray(p.types) ? p.types : [],
      discs: p.discs ?? null, ean: ean && isValidEan(ean) ? ean : '', productTitle: p.productTitle || '', boxTitle: p.boxTitle || '',
      note: p.note || '', confirm: p.confirm || null,
      items: items.map(it => ({ title: String(it.title || '').trim(), year: it.year ? +it.year : null, originalTitle: it.originalTitle || '', type: it.type || null, seasons: Array.isArray(it.seasons) ? it.seasons.map(Number) : [], tmdbId: it.tmdbId ? +it.tmdbId : null, tmdbType: it.tmdbType || null, imdbId: it.imdbId || null })),
    };
  });
  return { purchases, errors, source: obj?.source || '', createdAt: obj?.createdAt || null };
}

// ---------------------------------------------------------------- Zuordnung
function matchWork(it) {
  if (it.tmdbId) { const w = idx.worksByTmdbKey.get(`${it.tmdbType || (it.type === 'series' ? 'tv' : 'movie')}:${it.tmdbId}`); if (w) return state.works.get(w.id); }
  if (it.imdbId) { const w = [...state.works.values()].find(x => x.imdbId === it.imdbId); if (w) return w; }
  const names = [it.title, it.originalTitle].filter(Boolean).map(fold);
  const yearOk = w => !it.year || !w.year || Math.abs(w.year - it.year) <= 1;
  const typeOk = w => !it.type || (it.type === 'series' ? ['series', 'miniseries'].includes(w.type) : !['series', 'miniseries'].includes(w.type));
  const exact = [...state.works.values()].filter(w => typeOk(w) && yearOk(w) && [w.title, w.originalTitle, ...(w.altTitles || [])].filter(Boolean).some(t => names.includes(fold(t))));
  if (exact.length === 1) return exact[0];
  if (exact.length > 1 && it.year) { const y = exact.filter(w => w.year === it.year); if (y.length === 1) return y[0]; }
  const res = searchWorks(it.title, { limit: 6 }).filter(r => !r.partial && typeOk(r.work) && (it.year ? r.work.year === it.year : true));
  if (res.length === 1 || (res.length > 1 && res[0].score > res[1].score * 1.6)) return res[0].work;
  return null;
}

/** Trägt die Edition (bzw. ihr Boxset) schon einen anderen importierten Kauf? Dann nicht überschreiben. */
function heldByOtherImport(e, p) {
  const inv = e.boxSetId ? idx.inventoryByBoxSet.get(e.boxSetId) : idx.inventoryByEdition.get(e.id);
  return !!(inv?.importRef && inv.importRef !== p.id);
}
function pickEdition(work, p, it, taken) {
  const eds = (idx.editionsByWork.get(work.id) || []).filter(e => !taken.has(e.id) && !heldByOtherImport(e, p));
  const seasonsOk = e => !it.seasons.length || !e.seasons?.length || it.seasons.some(s => e.seasons.includes(s));
  const same = eds.filter(e => e.format === p.format && seasonsOk(e));
  const score = e => (e.boxSetId ? 2 : 0) + (inventoryHasPurchase(e.id) ? 1 : 0);
  return same.sort((a, b) => score(a) - score(b))[0] || null;
}
const invOf = e => idx.inventoryByEdition.get(e.id || e);
function inventoryHasPurchase(edId) { const i = invOf(edId); return !!(i && (i.purchaseDate || i.price != null)); }
/** Schon übernommen – und auch wirklich der sichtbare Datensatz seiner Edition bzw. seines Boxsets? */
function alreadyImported(id) {
  return [...state.inventory.values()].some(i => i.importRef === id && (
    (i.editionId && state.editions.has(i.editionId) && idx.inventoryByEdition.get(i.editionId) === i) ||
    (i.boxSetId && state.boxsets.has(i.boxSetId) && idx.inventoryByBoxSet.get(i.boxSetId) === i)));
}

/** Was ein schon übernommener Kauf noch ergänzen kann (nur leere Felder, nichts wird überschrieben). */
function completion(p) {
  const inv = [...state.inventory.values()].find(i => i.importRef === p.id && ((i.boxSetId && state.boxsets.has(i.boxSetId)) || (i.editionId && state.editions.has(i.editionId))));
  if (!inv) return null;
  const target = inv.boxSetId ? state.boxsets.get(inv.boxSetId) : state.editions.get(inv.editionId);
  const patch = {}, text = [];
  if (p.ean && !target.ean && !findOtherEan(p.ean, target.id)) { patch.ean = p.ean; text.push(`EAN ${p.ean}`); }
  if (p.label && !target.label && p.label !== target.title) { patch.label = p.label; text.push(`Edition „${p.label}“`); }
  const newTypes = p.types.filter(t => !(target.types || []).includes(t));
  if (newTypes.length) { patch.types = [...(target.types || []), ...newTypes]; text.push(`Merkmale ${newTypes.join(', ')}`); }
  if (!inv.boxSetId && p.discs && target.discs == null) { patch.discs = p.discs; text.push(`${p.discs} Discs`); }
  const note = p.note && !(inv.notes || '').includes(p.note) ? p.note : '';
  if (note) text.push('Notiz');
  if (!text.length) return null;
  return { store: inv.boxSetId ? 'boxsets' : 'editions', id: target.id, patch, inv: note ? { id: inv.id, notes: [inv.notes, note].filter(Boolean).join(' · ') } : null, text: text.join(', ') };
}
const findOtherEan = (ean, selfId) => [...state.editions.values(), ...state.boxsets.values()].some(x => x.ean === ean && x.id !== selfId);

const euro = v => (v == null ? '–' : `${v.toFixed(2).replace('.', ',')} €`);

/**
 * Vorschau. Jede Zeile: { p, kind, on, title, detail, targets }.
 * kind: update | box | new | extra (zweites Exemplar) | otherFormat | complete (schon übernommen, ergänzt leere Felder) | done (schon übernommen) | unclear
 */
export function planPurchases(purchases) {
  const taken = new Set();
  // Neueste Käufe zuerst: Bei doppelt gekauften Titeln bekommt die vorhandene Edition den jüngsten Kauf
  const order = purchases.map((p, i) => ({ p, i })).sort((a, b) => (b.p.date || '').localeCompare(a.p.date || '') || a.i - b.i);
  const rows = [];
  for (const { p, i } of order) {
    const head = p.items.length > 1 ? (p.boxTitle || p.label || p.productTitle || p.items.map(x => x.title).join(' / ')) : p.items[0].title;
    const base = { p, i, title: head, sub: [p.date && fmtD(p.date), euro(p.price), p.shop, FORMATS[p.format]?.label, p.label].filter(Boolean).join(' · ') };
    if (alreadyImported(p.id)) {
      const add = completion(p);
      rows.push(add ? { ...base, kind: 'complete', on: true, add, detail: `Bereits übernommen – ergänzt: ${add.text}.` } : { ...base, kind: 'done', on: false, detail: 'Bereits übernommen – wird übersprungen.' });
      continue;
    }
    const targets = p.items.map(it => {
      const work = matchWork(it);
      const ed = work ? pickEdition(work, p, it, taken) : null;
      if (ed) taken.add(ed.id);
      return { it, work, ed };
    });
    if (p.items.length > 1) {
      const missing = targets.filter(t => !t.work).map(t => t.it.title);
      const inBox = targets.find(t => t.ed?.boxSetId);
      rows.push({ ...base, kind: 'box', on: !inBox, targets,
        detail: `Boxset mit ${targets.length} Teilen: ${targets.map(t => t.work ? t.work.title + (t.ed ? '' : ' (neue Edition)') : t.it.title + ' (neu)').join(', ')}.${missing.length ? ' Nicht in der Sammlung: ' + missing.join(', ') + ' – wird neu angelegt.' : ''}${inBox ? ' Achtung: liegt schon in einem Boxset – bitte prüfen.' : ''}` });
      continue;
    }
    const t = targets[0];
    if (!t.work) { rows.push({ ...base, kind: 'new', on: false, targets, detail: `Nicht in deiner Sammlung (evtl. gelöscht) – anhaken, um ihn neu anzulegen${tmdb.hasKey() ? ' (Daten von TMDB)' : ''}.${p.note ? ' ' + p.note : ''}` }); continue; }
    if (!t.ed) {
      const other = (idx.editionsByWork.get(t.work.id) || []).length;
      const dup = other && (idx.editionsByWork.get(t.work.id) || []).some(e => e.format === p.format);
      rows.push({ ...base, kind: dup ? 'extra' : 'otherFormat', on: !dup && p.confirm !== 'ask', targets,
        detail: dup ? `„${t.work.title}“ ist schon mit einem anderen Kauf belegt – als zweites Exemplar anlegen?${p.note ? ' ' + p.note : ''}` : `„${t.work.title}“ ist nur in anderem Format vorhanden – neue ${FORMATS[p.format].label}-Edition anlegen.` });
      continue;
    }
    const inv = invOf(t.ed);
    const old = inv && (inv.purchaseDate || inv.price != null) ? ` (bisher: ${[inv.purchaseDate && fmtD(inv.purchaseDate), inv.price != null && euro(inv.price), inv.retailer].filter(Boolean).join(', ')})` : '';
    rows.push({ ...base, kind: 'update', on: p.confirm !== 'ask', targets, detail: `→ ${t.work.title}${t.work.year ? ` (${t.work.year})` : ''}, ${FORMATS[t.ed.format].label}${t.ed.label ? ' ' + t.ed.label : ''}${t.ed.boxSetId ? ' im Boxset' : ''}${old}` });
  }
  return rows.sort((a, b) => a.i - b.i);
}
const fmtD = iso => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : iso || '');

// ---------------------------------------------------------------- Anwenden
function invFields(p) {
  const bits = [p.shop && `${p.shop}`, p.orderNumber && `Bestellung ${p.orderNumber}`, p.invoiceNumber && `Rechnung ${p.invoiceNumber}${p.invoiceDate ? ` vom ${fmtD(p.invoiceDate)}` : ''}`, p.condition && p.condition, p.note].filter(Boolean);
  return { purchaseDate: p.date || '', price: Number.isFinite(p.price) ? p.price : null, retailer: p.shop || '', importRef: p.id, orderNumber: p.orderNumber || '', invoiceNumber: p.invoiceNumber || '', invoiceDate: p.invoiceDate || '', usedCondition: p.condition || '', notes: bits.join(' · ') };
}
function editionPatch(e, p) {
  const types = [...new Set([...(e.types || []), ...p.types])];
  return { ...e, label: e.label || p.label || '', types, discs: e.discs ?? p.discs ?? null, ean: e.ean || p.ean || '', updatedAt: nowISO() };
}

async function createWork(it, fmt) {
  if (tmdb.hasKey() && navigator.onLine) {
    try {
      const cands = await tmdb.searchMulti(it.title);
      const pool = it.type === 'series' ? cands.filter(c => c.tmdbType === 'tv') : it.type === 'movie' ? cands.filter(c => c.tmdbType === 'movie') : cands;
      const { match, candidates } = tmdb.pickMatch(it.title, it.year, pool);
      const c = match || (candidates[0] && candidates[0].score >= 2 ? candidates[0] : null);
      if (c) { const { work } = await createWorkFromTmdb(c.tmdbType, c.tmdbId); return work; }
    } catch { /* ohne TMDB weiter */ }
  }
  const w = touchWork(newWork({ title: it.title, originalTitle: it.originalTitle || '', year: it.year, type: it.type === 'series' ? 'series' : 'movie', source: 'manual', enrich: { status: 'pending', candidates: [], updatedAt: null, error: null } }));
  await commit([{ store: 'works', put: w }], { silent: true });
  void fmt;
  return w;
}

/** Übernimmt die ausgewählten Zeilen. Rückgabe: Zähler. */
export async function applyPurchases(rows, onProgress = () => {}) {
  const res = { updated: 0, boxes: 0, created: 0, extra: 0, skipped: 0 };
  let n = 0;
  for (const row of rows) {
    onProgress(++n, rows.length, row.title);
    if (!row.on || row.kind === 'done') { res.skipped++; continue; }
    const { p } = row;
    const ops = [];
    if (row.kind === 'complete') {
      const cur = state[row.add.store].get(row.add.id);
      if (cur) ops.push({ store: row.add.store, put: { ...cur, ...row.add.patch, updatedAt: nowISO() } });
      const inv = row.add.inv && state.inventory.get(row.add.inv.id);
      if (inv) ops.push({ store: 'inventory', put: { ...inv, notes: row.add.inv.notes, updatedAt: nowISO() } });
      if (ops.length) await commit(ops, { reason: 'purchase-import', silent: true });
      res.completed = (res.completed || 0) + 1;
      continue;
    }
    if (row.kind === 'box') {
      const box = { id: uid('b'), title: row.title, format: p.format, label: p.label && p.label !== row.title ? p.label : '', types: p.types, ean: p.ean, coverImageId: null, notes: p.productTitle ? `Rechnung: ${p.productTitle}` : '', createdAt: nowISO(), updatedAt: nowISO() };
      ops.push({ store: 'boxsets', put: box }, { store: 'inventory', put: newInventory({ boxSetId: box.id, status: 'owned', ...invFields(p) }) });
      for (const t of row.targets) {
        const work = t.work || await createWork(t.it, p.format);
        const ed = t.ed && state.editions.get(t.ed.id);
        if (ed && !ed.boxSetId) {
          ops.push({ store: 'editions', put: { ...ed, boxSetId: box.id, seasons: t.it.seasons.length ? t.it.seasons : ed.seasons, updatedAt: nowISO() } });
          const old = invOf(ed); if (old) ops.push({ store: 'inventory', del: old.id }); // Kaufdaten liegen jetzt beim Boxset
        } else ops.push({ store: 'editions', put: newEdition({ workId: work.id, boxSetId: box.id, format: p.format, seasons: t.it.seasons, createdForBox: true }) });
      }
      await commit(ops, { reason: 'purchase-import', silent: true });
      res.boxes++;
      continue;
    }
    const t = row.targets[0];
    if (row.kind === 'update' && t.ed && state.editions.get(t.ed.id)) {
      const ed = state.editions.get(t.ed.id);
      ops.push({ store: 'editions', put: editionPatch(ed, p) });
      if (ed.boxSetId) {
        const bi = idx.inventoryByBoxSet.get(ed.boxSetId);
        ops.push({ store: 'inventory', put: { ...(bi || newInventory({ boxSetId: ed.boxSetId })), ...invFields(p), status: 'owned', updatedAt: nowISO() } });
      } else {
        const inv = invOf(ed);
        ops.push({ store: 'inventory', put: { ...(inv || newInventory({ editionId: ed.id })), ...invFields(p), status: 'owned', updatedAt: nowISO() } });
      }
      await commit(ops, { reason: 'purchase-import', silent: true });
      res.updated++;
      continue;
    }
    // neu, anderes Format oder zweites Exemplar → neue Edition (bei Bedarf neuer Titel)
    const work = t.work || await createWork(t.it, p.format);
    const ed = newEdition({ workId: work.id, format: p.format, label: p.label, types: p.types, discs: p.discs, ean: p.ean, seasons: t.it.seasons });
    ops.push({ store: 'editions', put: ed }, { store: 'inventory', put: newInventory({ editionId: ed.id, status: 'owned', ...invFields(p) }) });
    await commit(ops, { reason: 'purchase-import', silent: true });
    if (row.kind === 'new') res.created++; else res.extra++;
  }
  await commit([], { reason: 'purchase-import' });
  return res;
}

/** Vorlage/Beschreibung des Formats (für die Hilfe in der App). */
export const PURCHASE_EXAMPLE = {
  app: 'CINEVAULT', kind: 'purchases', format: 1, source: 'Rechnung medimops 264406602',
  purchases: [
    { id: 'medimops-264406602-2', shop: 'medimops', orderNumber: '264406602', orderDate: '2026-07-26', price: 8.49, format: 'bluray', edition: '25 Jahre Edition', title: 'Dirty Dancing', year: 1987 },
    { id: 'medimops-264406602-1', shop: 'medimops', orderNumber: '264406602', orderDate: '2026-07-26', price: 5.49, format: 'bluray', boxTitle: 'Die ultimative Bourne Collection', discs: 3,
      items: [{ title: 'Die Bourne Identität', year: 2002 }, { title: 'Die Bourne Verschwörung', year: 2004 }, { title: 'Das Bourne Ultimatum', year: 2007 }] },
  ],
};

// ---------------------------------------------------------------- Kaufübersicht
/** Kaufangaben eines Exemplars (auch aus der Notiz älterer Importe). */
export function purchaseInfo(inv) {
  if (!inv) return null;
  const n = inv.notes || '';
  const orderNumber = inv.orderNumber || (n.match(/Bestellung\s+([\w-]+)/) || [])[1] || '';
  const invoiceNumber = inv.invoiceNumber || (n.match(/Rechnung\s+([\w-]+)/) || [])[1] || '';
  const invoiceDate = inv.invoiceDate || ((n.match(/Rechnung\s+[\w-]+\s+vom\s+(\d{2})\.(\d{2})\.(\d{4})/) || []).slice(1).reverse().join('-'));
  const used = inv.usedCondition || (/gebraucht/i.test(n) ? 'gebraucht' : '');
  if (!inv.purchaseDate && inv.price == null && !inv.retailer && !orderNumber) return null;
  return { date: inv.purchaseDate || '', price: inv.price ?? null, shop: inv.retailer || '', orderNumber, invoiceNumber, invoiceDate, used, imported: !!inv.importRef };
}

/**
 * Alle Käufe (Exemplare mit Kaufangaben) – Editionen und Boxsets.
 * workIds (Set) schränkt auf diese Titel ein (z. B. aktuelle Suche/Filter der Sammlung).
 * Rückgabe: { items: [...] neueste zuerst, missing: Anzahl Editionen/Boxsets im Bestand ohne Kaufangaben }
 */
export function purchaseList(workIds = null) {
  const items = [];
  let missing = 0;
  const seenBox = new Set();
  for (const e of state.editions.values()) {
    if (workIds && !workIds.has(e.workId)) continue;
    if (e.boxSetId) {
      if (seenBox.has(e.boxSetId)) continue;
      seenBox.add(e.boxSetId);
      const b = state.boxsets.get(e.boxSetId); if (!b) continue;
      const inv = idx.inventoryByBoxSet.get(b.id);
      const info = purchaseInfo(inv);
      const works = (idx.editionsByBoxSet.get(b.id) || []).map(x => state.works.get(x.workId)).filter(Boolean);
      if (!info) { if (inv?.status !== 'sold') missing++; continue; }
      items.push({ ...info, kind: 'box', box: b, works, work: works[0], title: b.title, format: b.format, label: b.label, href: `#/boxsets/${b.id}` });
      continue;
    }
    const inv = idx.inventoryByEdition.get(e.id);
    if (inv?.status === 'sold') continue;
    const info = purchaseInfo(inv);
    const w = state.works.get(e.workId); if (!w) continue;
    if (!info) { missing++; continue; }
    items.push({ ...info, kind: 'edition', edition: e, work: w, works: [w], title: w.title, format: e.format, label: e.label, href: `#/work/${w.id}` });
  }
  items.sort((a, b) => (b.date || '0').localeCompare(a.date || '0') || a.title.localeCompare(b.title, 'de'));
  return { items, missing };
}
