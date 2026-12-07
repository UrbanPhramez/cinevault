// Filtern & Sortieren der Sammlung (rein funktional, offline)
import { state, idx, personalRating, imdbRating, ratingOf } from './repo.js';
import { ownership } from './status.js';
import { compareText, decadeOf, countryName, fold } from './util.js';
import { FORMATS, groupOfJob, isSeriesType } from './model.js';

export const SORTS = {
  title: 'Deutscher Titel',
  originalTitle: 'Originaltitel',
  year: 'Erscheinungsjahr',
  imdb: 'IMDb-Bewertung',
  imdbVotes: 'Anzahl IMDb-Stimmen',
  rt: 'Rotten Tomatoes',
  metacritic: 'Metacritic',
  personal: 'Eigene Bewertung',
  purchase: 'Kaufdatum',
  added: 'Hinzugefügt',
  runtime: 'Laufzeit',
  director: 'Regisseur',
  composer: 'Filmkomponist',
  genre: 'Genre',
  format: 'Format',
  country: 'Produktionsland',
};

export function emptyFilters() {
  return {
    formats: [], types: [], groups: [], editions: [], states: [],
    genre: '', category: '', decade: '', year: '', country: '',
    actor: null, director: null, composer: null,
    imdbMin: '', ownMin: '', watched: '',
  };
}

export function activeFilterCount(f) {
  let n = f.formats.length + f.types.length + f.groups.length + f.editions.length + f.states.length;
  for (const k of ['genre', 'category', 'decade', 'year', 'country', 'imdbMin', 'ownMin', 'watched']) if (f[k] !== '' && f[k] != null) n++;
  for (const k of ['actor', 'director', 'composer']) if (f[k]) n++;
  return n;
}

const firstCrew = (workId, group) => {
  const c = (idx.creditsByWork.get(workId) || []).find(x => x.kind === 'crew' && groupOfJob(x.job) === group);
  return c?.name || '';
};
const purchaseDate = workId => {
  const o = ownership(workId);
  const dates = o.ownedEditions.map(e => (e.boxSetId ? idx.inventoryByBoxSet.get(e.boxSetId) : idx.inventoryByEdition.get(e.id))?.purchaseDate).filter(Boolean).sort();
  return dates[0] || '';
};
const hasPerson = (workId, personId, test) => (idx.creditsByWork.get(workId) || []).some(c => c.personId === personId && test(c));

export function baseWorks(f) {
  const wantWish = f.states.includes('wish');
  return [...state.works.values()].filter(w => (idx.editionsByWork.get(w.id) || []).length || (wantWish && idx.wishByWork.get(w.id)));
}

export function applyFilters(works, f) {
  return works.filter(w => {
    const o = ownership(w.id);
    if (f.formats.length && !f.formats.some(x => o.formats.includes(x) || o.orderedFormats.includes(x))) return false;
    if (f.types.length && !f.types.includes(w.type)) return false;
    if (f.groups.includes('franchise') && !(idx.collectionsByWork.get(w.id) || []).length) return false;
    if (f.groups.includes('boxset') && !(idx.editionsByWork.get(w.id) || []).some(e => e.boxSetId)) return false;
    if (f.editions.length) {
      const eds = [...o.ownedEditions, ...o.orderedEditions];
      const ok = f.editions.every(t => eds.some(e => t === 'special' ? ((e.types || []).some(x => !['standard', 'theatrical'].includes(x)) || !!e.label) : (e.types || []).includes(t)));
      if (!ok) return false;
    }
    if (f.states.length) {
      const ok = f.states.some(s => (s === 'owned' && o.owned) || (s === 'ordered' && o.ordered) || (s === 'wish' && !!o.wish) || (s === 'upgrade' && w.upgrade?.status === 'wanted'));
      if (!ok) return false;
    }
    if (f.genre && !(w.genres || []).includes(f.genre)) return false;
    if (f.category && w.category !== f.category) return false;
    if (f.decade && decadeOf(w.year) !== +f.decade) return false;
    if (f.year && w.year !== +f.year) return false;
    if (f.country && !(w.countries || []).includes(f.country)) return false;
    if (f.actor && !hasPerson(w.id, f.actor.id, c => c.kind === 'cast')) return false;
    if (f.director && !hasPerson(w.id, f.director.id, c => groupOfJob(c.job) === 'director')) return false;
    if (f.composer && !hasPerson(w.id, f.composer.id, c => groupOfJob(c.job) === 'composer')) return false;
    if (f.imdbMin !== '' && f.imdbMin != null) { const r = imdbRating(w.id)?.value; if (r == null || r < +f.imdbMin) return false; }
    if (f.ownMin !== '' && f.ownMin != null) { const r = personalRating(w.id); if (r == null || r < +f.ownMin) return false; }
    if (f.watched === 'yes' && !w.personal?.watched) return false;
    if (f.watched === 'no' && w.personal?.watched) return false;
    return true;
  });
}

export function sortWorks(works, by = 'title', dir = 'asc') {
  const mul = dir === 'desc' ? -1 : 1;
  const key = {
    title: w => w.sortKey,
    originalTitle: w => fold(w.originalTitle || w.title).replace(/^(the|a|an|der|die|das|le|la|les) /, ''),
    year: w => w.year ?? null,
    imdb: w => imdbRating(w.id)?.value ?? null,
    imdbVotes: w => imdbRating(w.id)?.votes ?? null,
    rt: w => ratingOf(w.id, 'rt')?.value ?? null,
    metacritic: w => ratingOf(w.id, 'metacritic')?.value ?? null,
    personal: w => personalRating(w.id),
    purchase: w => purchaseDate(w.id) || null,
    added: w => w.createdAt,
    runtime: w => w.runtime ?? null,
    director: w => firstCrew(w.id, 'director') || null,
    composer: w => firstCrew(w.id, 'composer') || null,
    genre: w => (w.genres || [])[0] || w.category || null,
    format: w => { const f = ownership(w.id).formats[0]; return f ? FORMATS[f].order : null; },
    country: w => (w.countries || [])[0] ? countryName(w.countries[0]) : null,
  }[by] || (w => w.sortKey);
  const decorated = works.map(w => [key(w), w]);
  decorated.sort((a, b) => {
    const x = a[0], y = b[0];
    if (x == null && y == null) return compareText(a[1].sortKey, b[1].sortKey);
    if (x == null) return 1; // fehlende Werte immer ans Ende
    if (y == null) return -1;
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : compareText(String(x), String(y));
    return c * mul || compareText(a[1].sortKey, b[1].sortKey) || (a[1].year || 0) - (b[1].year || 0);
  });
  return decorated.map(d => d[1]);
}

/** Auswahllisten für Filter aus vorhandenen Daten. */
export function filterOptions(works) {
  const genres = new Set(), categories = new Set(), countries = new Set(), decades = new Set(), years = new Set();
  const actors = new Map(), directors = new Map(), composers = new Map();
  for (const w of works) {
    (w.genres || []).forEach(g => genres.add(g));
    if (w.category) categories.add(w.category);
    (w.countries || []).forEach(c => countries.add(c));
    if (w.year) { years.add(w.year); decades.add(decadeOf(w.year)); }
    for (const c of idx.creditsByWork.get(w.id) || []) {
      if (c.kind === 'cast') { if ((c.order ?? 99) < 25) actors.set(c.personId, c.name); }
      else { const g = groupOfJob(c.job); if (g === 'director') directors.set(c.personId, c.name); if (g === 'composer') composers.set(c.personId, c.name); }
    }
  }
  const sortNames = m => [...m.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => compareText(a.name, b.name));
  return {
    genres: [...genres].sort(compareText), categories: [...categories].sort(compareText),
    countries: [...countries].map(c => ({ code: c, name: countryName(c) })).sort((a, b) => compareText(a.name, b.name)),
    decades: [...decades].sort((a, b) => a - b), years: [...years].sort((a, b) => b - a),
    actors: sortNames(actors), directors: sortNames(directors), composers: sortNames(composers),
  };
}

export { isSeriesType };
