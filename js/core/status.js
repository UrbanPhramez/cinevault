// Besitzstatus & abgeleitete Werte pro Werk (gecacht je Datenversion)
import { state, idx, dataVersion, personalRating, imdbRating, watchCount } from './repo.js';
import { FORMATS, isSeriesType } from './model.js';

let cacheVersion = -1;
const cache = new Map();

/**
 * Liefert den Besitzstatus eines Werks.
 * key: owned-uhd | owned-bluray | owned-multi | owned-dvd | owned-other | ordered | wish | none
 */
export function ownership(workId) {
  if (cacheVersion !== dataVersion()) { cache.clear(); cacheVersion = dataVersion(); }
  if (cache.has(workId)) return cache.get(workId);
  const work = state.works.get(workId);
  const eds = idx.editionsByWork.get(workId) || [];
  const owned = [], ordered = [];
  for (const e of eds) {
    const inv = e.boxSetId ? idx.inventoryByBoxSet.get(e.boxSetId) : idx.inventoryByEdition.get(e.id);
    const st = inv?.status || 'owned';
    (st === 'ordered' ? ordered : owned).push(e);
  }
  const formats = [...new Set(owned.map(e => e.format))].sort((a, b) => FORMATS[a].order - FORMATS[b].order);
  const orderedFormats = [...new Set(ordered.map(e => e.format))];
  const wish = idx.wishByWork.get(workId) || null;
  const activeWish = wish && wish.status !== 'bought' ? wish : null;
  let key, label, tone;
  if (owned.length) {
    const main = formats.filter(f => f === 'uhd' || f === 'bluray');
    if (formats.length > 1) { key = 'owned-multi'; label = 'Im Bestand – mehrere Formate'; }
    else { key = `owned-${formats[0]}`; label = `Im Bestand – ${FORMATS[formats[0]].label}`; }
    tone = 'ok';
    void main;
  } else if (ordered.length || activeWish?.status === 'ordered') {
    key = 'ordered'; label = 'Bestellt'; tone = 'warn';
  } else if (activeWish) {
    key = 'wish'; label = 'Auf der Wunschliste'; tone = 'gold';
  } else {
    key = 'none'; label = 'Nicht im Bestand'; tone = 'muted';
  }
  const upgradeWanted = !!(work?.upgrade?.status === 'wanted' || work?.upgrade?.status === 'ordered');
  const res = {
    key, label, tone,
    owned: owned.length > 0,
    ordered: ordered.length > 0 || activeWish?.status === 'ordered',
    formats, orderedFormats,
    ownedEditions: owned, orderedEditions: ordered,
    wish: activeWish,
    upgradeWanted,
    blurayOnly: formats.length > 0 && formats.includes('bluray') && !formats.includes('uhd'),
    special: owned.some(e => (e.types || []).some(t => t !== 'standard') || !!e.label),
  };
  cache.set(workId, res);
  return res;
}

export function isInCollection(workId) { return ownership(workId).owned; }

/** Werke, die zur Sammlung zählen (im Bestand oder bestellt). */
export function collectionWorks() {
  return [...state.works.values()].filter(w => (idx.editionsByWork.get(w.id) || []).length > 0);
}

export function ownedSeasons(workId) {
  const set = new Set();
  for (const e of ownership(workId).ownedEditions) for (const n of e.seasons || []) set.add(n);
  return [...set].sort((a, b) => a - b);
}

/** Staffelübersicht: bekannte (TMDB) vs. vorhandene Staffeln – fehlende werden nie automatisch als vorhanden markiert. */
export function seasonStatus(workId) {
  const work = state.works.get(workId);
  if (!work || !isSeriesType(work.type)) return null;
  const known = (idx.seasonsByWork.get(workId) || []).filter(s => s.number > 0);
  const owned = ownedSeasons(workId);
  const formatBySeason = {};
  for (const e of ownership(workId).ownedEditions) for (const n of e.seasons || []) (formatBySeason[n] ||= new Set()).add(e.format);
  const missing = known.filter(s => !owned.includes(s.number)).map(s => s.number);
  return {
    known, owned, missing, formatBySeason,
    knownCount: known.length || work.seasonCount || null,
    complete: known.length > 0 && missing.length === 0,
  };
}

/** Kompakte, sortier-/filterfähige Sicht auf ein Werk. */
export function workView(w) {
  const o = ownership(w.id);
  const imdb = imdbRating(w.id);
  return {
    work: w,
    own: o,
    imdb: imdb?.value ?? null,
    personal: personalRating(w.id),
    watched: !!w.personal?.watched,
    watchCount: watchCount(w.id),
  };
}
