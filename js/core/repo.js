// Zentraler Datenzugriff: lädt alle Stores in den Speicher, hält Indizes aktuell,
// schreibt atomar nach IndexedDB und benachrichtigt die Oberfläche.
import * as db from './db.js';
import { nowISO, sortKey, uid } from './util.js';

const DATA_STORES = ['works', 'persons', 'credits', 'editions', 'inventory', 'collections', 'boxsets', 'seasons', 'wishlist', 'watchHistory', 'ratings'];
export const USER_STORES = DATA_STORES;

export const state = Object.fromEntries(DATA_STORES.map(s => [s, new Map()]));
export const settings = {};
export const meta = {};
export const idx = {};

const listeners = new Set();
let loaded = false;

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(reason) { for (const fn of listeners) { try { fn(reason); } catch (e) { console.error(e); } } }

export async function load() {
  const data = await db.loadStores([...DATA_STORES, 'settings', 'meta']);
  for (const s of DATA_STORES) {
    state[s].clear();
    for (const r of data[s]) state[s].set(r.id, r);
  }
  for (const k of Object.keys(settings)) delete settings[k];
  for (const r of data.settings) settings[r.key] = r.value;
  for (const k of Object.keys(meta)) delete meta[k];
  for (const r of data.meta) meta[r.key] = r.value;
  reindex();
  loaded = true;
  emit('load');
}
export const isLoaded = () => loaded;

const multi = () => new Map();
function push(map, key, val) {
  if (key == null) return;
  let a = map.get(key);
  if (!a) map.set(key, (a = []));
  a.push(val);
}

export function reindex() {
  const I = {
    editionsByWork: multi(), editionsByBoxSet: multi(), inventoryByEdition: new Map(), inventoryByBoxSet: new Map(),
    creditsByWork: multi(), creditsByPerson: multi(), seasonsByWork: multi(), wishByWork: new Map(),
    watchByWork: multi(), ratingsByWork: new Map(), collectionsByWork: multi(), worksByTmdbKey: new Map(),
    worksByImdb: new Map(), editionsByEan: multi(),
  };
  for (const e of state.editions.values()) {
    push(I.editionsByWork, e.workId, e);
    if (e.boxSetId) push(I.editionsByBoxSet, e.boxSetId, e);
    if (e.ean) push(I.editionsByEan, normalizeEanKey(e.ean), e);
  }
  for (const b of state.boxsets.values()) if (b.ean) push(I.editionsByEan, normalizeEanKey(b.ean), { boxSetId: b.id, isBoxSet: true });
  // Gibt es (z. B. nach Zusammenführen) mehrere Exemplar-Datensätze je Edition, gewinnt der mit Kaufdaten
  const invRank = i => (i.importRef ? 4 : 0) + (i.purchaseDate ? 2 : 0) + (i.price != null ? 1 : 0);
  const better = (a, b) => !a || invRank(b) > invRank(a) || (invRank(b) === invRank(a) && (b.updatedAt || '') > (a.updatedAt || ''));
  for (const i of state.inventory.values()) {
    if (i.editionId && better(I.inventoryByEdition.get(i.editionId), i)) I.inventoryByEdition.set(i.editionId, i);
    if (i.boxSetId && better(I.inventoryByBoxSet.get(i.boxSetId), i)) I.inventoryByBoxSet.set(i.boxSetId, i);
  }
  for (const c of state.credits.values()) { push(I.creditsByWork, c.workId, c); push(I.creditsByPerson, c.personId, c); }
  for (const s of state.seasons.values()) push(I.seasonsByWork, s.workId, s);
  for (const s of I.seasonsByWork.values()) s.sort((a, b) => a.number - b.number);
  for (const w of state.wishlist.values()) I.wishByWork.set(w.workId, w);
  for (const h of state.watchHistory.values()) push(I.watchByWork, h.workId, h);
  for (const h of I.watchByWork.values()) h.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  for (const r of state.ratings.values()) {
    let m = I.ratingsByWork.get(r.workId);
    if (!m) I.ratingsByWork.set(r.workId, (m = {}));
    m[r.source] = r;
  }
  for (const c of state.collections.values()) for (const wid of c.workIds || []) push(I.collectionsByWork, wid, c);
  for (const w of state.works.values()) {
    if (w.tmdbKey) I.worksByTmdbKey.set(w.tmdbKey, w);
    if (w.imdbId) I.worksByImdb.set(w.imdbId, w);
  }
  Object.assign(idx, I);
  version++;
}
let version = 0;
export const dataVersion = () => version;

export function normalizeEanKey(e) {
  const s = String(e || '').replace(/\D/g, '');
  return s.length === 12 ? '0' + s : s;
}

/**
 * Atomare Änderung. ops: [{store, put}] | [{store, del}]
 * Schreibt erst in IndexedDB, dann in den Speicher (keine Divergenz bei Fehlern).
 */
/**
 * Löschvermerke („Grabsteine“): Wird ein Datensatz gelöscht, merkt sich CINEVAULT Bereich, ID und Zeitpunkt.
 * Beim Zusammenführen eines Backups auf einem anderen Gerät wird der Datensatz dort ebenfalls gelöscht,
 * sofern er dort nicht später noch geändert wurde. Vermerke älter als 2 Jahre werden verworfen.
 */
const TOMBSTONE_TTL = 730 * 864e5;
export function tombstones() { return meta.tombstones || {}; }
function nextTombstones(ops, t) {
  let changed = false;
  const tomb = { ...tombstones() };
  for (const o of ops) {
    if (!DATA_STORES.includes(o.store)) continue;
    if (o.del !== undefined) { tomb[`${o.store}|${o.del}`] = t; changed = true; }
    else if (o.put && tomb[`${o.store}|${o.put.id}`]) { delete tomb[`${o.store}|${o.put.id}`]; changed = true; } // wieder angelegt
  }
  if (!changed) return null;
  const cutoff = new Date(Date.now() - TOMBSTONE_TTL).toISOString();
  for (const [k, v] of Object.entries(tomb)) if (v < cutoff) delete tomb[k];
  return tomb;
}

export async function commit(ops, { reason = 'change', silent = false, countChange = true } = {}) {
  const t = nowISO();
  const userChange = countChange && ops.some(o => DATA_STORES.includes(o.store));
  const allOps = [...ops];
  const tomb = nextTombstones(ops, t);
  if (tomb) allOps.push({ store: 'meta', put: { key: 'tombstones', value: tomb } });
  if (userChange) {
    const ch = meta.changes || { count: 0, lastChangeAt: null };
    const next = { count: (ch.count || 0) + 1, lastChangeAt: t };
    allOps.push({ store: 'meta', put: { key: 'changes', value: next } });
  }
  await db.write(allOps);
  for (const op of allOps) {
    if (op.store === 'settings') {
      if (op.del !== undefined) delete settings[op.del]; else settings[op.put.key] = op.put.value;
    } else if (op.store === 'meta') {
      if (op.del !== undefined) delete meta[op.del]; else meta[op.put.key] = op.put.value;
    } else if (state[op.store]) {
      if (op.del !== undefined) state[op.store].delete(op.del); else state[op.store].set(op.put.id, op.put);
    }
  }
  if (allOps.some(o => DATA_STORES.includes(o.store))) reindex();
  if (!silent) emit(reason);
}

// ---------- Einstellungen & Metadaten ----------
export async function setSetting(key, value, opts) {
  return commit([{ store: 'settings', put: { key, value } }], { reason: 'settings', ...opts });
}
export async function setMeta(key, value, opts = {}) {
  return commit([{ store: 'meta', put: { key, value } }], { reason: 'meta', silent: true, ...opts });
}

// ---------- Werke ----------
export function touchWork(w) {
  w.updatedAt = nowISO();
  w.sortKey = sortKey(w.title);
  w.tmdbKey = w.tmdbId && w.tmdbType ? `${w.tmdbType}:${w.tmdbId}` : null;
  return w;
}
export async function saveWork(w, extraOps = [], opts) {
  touchWork(w);
  return commit([{ store: 'works', put: w }, ...extraOps], opts);
}

/** Löscht ein Werk inkl. aller abhängigen Datensätze. */
export function deleteWorkOps(workId) {
  const ops = [{ store: 'works', del: workId }];
  for (const e of idx.editionsByWork.get(workId) || []) {
    ops.push({ store: 'editions', del: e.id });
    const inv = idx.inventoryByEdition.get(e.id);
    if (inv) ops.push({ store: 'inventory', del: inv.id });
    if (e.coverImageId) ops.push({ store: 'images', del: e.coverImageId });
  }
  for (const c of idx.creditsByWork.get(workId) || []) ops.push({ store: 'credits', del: c.id });
  for (const s of idx.seasonsByWork.get(workId) || []) ops.push({ store: 'seasons', del: s.id });
  const wish = idx.wishByWork.get(workId);
  if (wish) ops.push({ store: 'wishlist', del: wish.id });
  for (const h of idx.watchByWork.get(workId) || []) ops.push({ store: 'watchHistory', del: h.id });
  const r = idx.ratingsByWork.get(workId);
  if (r) for (const x of Object.values(r)) ops.push({ store: 'ratings', del: x.id });
  for (const c of idx.collectionsByWork.get(workId) || []) {
    ops.push({ store: 'collections', put: { ...c, workIds: c.workIds.filter(id => id !== workId), updatedAt: nowISO() } });
  }
  return ops;
}
export async function deleteWork(workId) { return commit(deleteWorkOps(workId), { reason: 'delete' }); }

// ---------- Editionen ----------
export function editionsOf(workId) { return idx.editionsByWork.get(workId) || []; }
export function inventoryOf(editionId) { return idx.inventoryByEdition.get(editionId) || null; }

export async function saveEdition(edition, inventory, extraOps = []) {
  edition.updatedAt = nowISO();
  const ops = [{ store: 'editions', put: edition }, ...extraOps];
  if (inventory) { inventory.editionId = edition.id; inventory.updatedAt = nowISO(); ops.push({ store: 'inventory', put: inventory }); }
  return commit(ops, { reason: 'edition' });
}
export function deleteEditionOps(edId) {
  const ops = [{ store: 'editions', del: edId }];
  const ed = state.editions.get(edId);
  const inv = idx.inventoryByEdition.get(edId);
  if (inv) ops.push({ store: 'inventory', del: inv.id });
  if (ed?.coverImageId) ops.push({ store: 'images', del: ed.coverImageId });
  return ops;
}

// ---------- Personen & Credits ----------
export function creditsOf(workId) { return idx.creditsByWork.get(workId) || []; }

// ---------- Bewertungen ----------
export function ratingOf(workId, source) { return idx.ratingsByWork.get(workId)?.[source] || null; }
export function personalRating(workId) { return ratingOf(workId, 'personal')?.value ?? null; }
export function imdbRating(workId) { return ratingOf(workId, 'imdb'); }
export async function setPersonalRating(workId, value) {
  const id = `${workId}|personal`;
  if (value == null) return commit([{ store: 'ratings', del: id }], { reason: 'rating' });
  return commit([{ store: 'ratings', put: { id, workId, source: 'personal', value, votes: null, updatedAt: nowISO() } }], { reason: 'rating' });
}

// ---------- Sichtungen ----------
export async function addWatch(workId, date, note = '') {
  const w = state.works.get(workId);
  const entry = { id: uid('h'), workId, date: date || null, note, createdAt: nowISO() };
  const personal = { ...w.personal, watched: true };
  const last = [date, ...(idx.watchByWork.get(workId) || []).map(h => h.date)].filter(Boolean).sort().pop() || null;
  personal.lastWatched = last;
  const nw = touchWork({ ...w, personal });
  return commit([{ store: 'watchHistory', put: entry }, { store: 'works', put: nw }], { reason: 'watch' });
}
export async function deleteWatch(historyId) {
  const h = state.watchHistory.get(historyId);
  if (!h) return;
  const w = state.works.get(h.workId);
  const rest = (idx.watchByWork.get(h.workId) || []).filter(x => x.id !== historyId);
  const personal = { ...w.personal, lastWatched: rest.map(x => x.date).sort().pop() || null };
  return commit([{ store: 'watchHistory', del: historyId }, { store: 'works', put: touchWork({ ...w, personal }) }], { reason: 'watch' });
}
export function watchCount(workId) { return (idx.watchByWork.get(workId) || []).length; }

// ---------- Wunschliste ----------
export function wishOf(workId) { return idx.wishByWork.get(workId) || null; }

// ---------- Hilfen ----------
export function worksList() { return [...state.works.values()]; }
export function findWorkByTmdb(type, id) { return idx.worksByTmdbKey.get(`${type}:${id}`) || null; }
export function findWorkByImdb(id) { return idx.worksByImdb.get(id) || null; }
export function changesSinceBackup() { return meta.changes?.count || 0; }

/**
 * Reparatur: mehrere Exemplar-Datensätze für dieselbe Edition bzw. dasselbe Boxset zu einem zusammenführen
 * (der mit Kaufdaten bleibt, fehlende Felder werden aus den anderen ergänzt). Rückgabe: Anzahl entfernter Doppel.
 */
export async function repairInventory() {
  const groups = new Map();
  for (const i of state.inventory.values()) {
    const k = i.editionId ? `e|${i.editionId}` : i.boxSetId ? `b|${i.boxSetId}` : null;
    if (!k) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  }
  const ops = [];
  for (const [k, list] of groups) {
    if (list.length < 2) continue;
    const keep = k.startsWith('e|') ? idx.inventoryByEdition.get(k.slice(2)) : idx.inventoryByBoxSet.get(k.slice(2));
    if (!keep) continue;
    const merged = { ...keep };
    for (const o of list) {
      if (o === keep) continue;
      for (const [f, v] of Object.entries(o)) if ((merged[f] == null || merged[f] === '') && v != null && v !== '') merged[f] = v;
      ops.push({ store: 'inventory', del: o.id });
    }
    merged.updatedAt = nowISO();
    ops.push({ store: 'inventory', put: merged });
  }
  if (ops.length) await commit(ops, { reason: 'repair', silent: true });
  return ops.filter(o => o.del).length;
}
