// Statistiken – ausschließlich aus tatsächlich vorhandenen Daten berechnet.
// Konsequente Trennung: Werke (Filme/Serien) · physische Editionen · Boxsets.
import { state, idx, personalRating } from './repo.js';
import { ownership, collectionWorks } from './status.js';
import { countBy, decadeOf, countryName } from './util.js';
import { groupOfJob, isSeriesType } from './model.js';

/** Physische Objekte: eigenständige Editionen + Boxsets (Editionen innerhalb eines Boxsets zählen nicht extra). */
export function physicalItems({ status = 'owned' } = {}) {
  const items = [];
  for (const e of state.editions.values()) {
    if (e.boxSetId) continue;
    const inv = idx.inventoryByEdition.get(e.id);
    if ((inv?.status || 'owned') === status) items.push({ kind: 'edition', format: e.format, edition: e, inv });
  }
  for (const b of state.boxsets.values()) {
    const inv = idx.inventoryByBoxSet.get(b.id);
    if ((inv?.status || 'owned') === status) items.push({ kind: 'boxset', format: b.format, boxset: b, inv });
  }
  return items;
}

export function dashboardCounts() {
  const works = [...state.works.values()].filter(w => ownership(w.id).owned);
  const movies = works.filter(w => !isSeriesType(w.type));
  const series = works.filter(w => isSeriesType(w.type));
  const items = physicalItems();
  const wish = [...state.wishlist.values()].filter(x => x.status !== 'bought');
  return {
    movies: movies.length,
    series: series.length,
    bluray: items.filter(i => i.format === 'bluray').length,
    uhd: items.filter(i => i.format === 'uhd').length,
    boxsets: items.filter(i => i.kind === 'boxset').length,
    unwatched: works.filter(w => !w.personal?.watched).length,
    wishlist: wish.length,
    ordered: physicalItems({ status: 'ordered' }).length + wish.filter(x => x.status === 'ordered').length,
    works: works.length,
  };
}

export function computeStats() {
  const works = [...state.works.values()].filter(w => ownership(w.id).owned);
  const items = physicalItems();
  const series = works.filter(w => isSeriesType(w.type));
  const seasonsOwned = series.reduce((s, w) => {
    const set = new Set();
    for (const e of ownership(w.id).ownedEditions) for (const n of e.seasons || []) set.add(n);
    return s + set.size;
  }, 0);
  const watched = works.filter(w => w.personal?.watched).length;
  const imdbVals = works.map(w => idx.ratingsByWork.get(w.id)?.imdb?.value).filter(v => v != null);
  const ownVals = works.map(w => personalRating(w.id)).filter(v => v != null);
  const runtimes = works.filter(w => !isSeriesType(w.type) && w.runtime);
  const priced = items.filter(i => i.inv?.price != null && i.inv.price !== '');
  const people = { cast: new Map(), director: new Map(), composer: new Map(), producer: new Map() };
  for (const w of works) {
    const seen = { cast: new Set(), director: new Set(), composer: new Set(), producer: new Set() };
    for (const c of idx.creditsByWork.get(w.id) || []) {
      const g = c.kind === 'cast' ? ((c.order ?? 99) < 10 ? 'cast' : null) : groupOfJob(c.job);
      if (!g || !people[g] || seen[g].has(c.personId)) continue;
      seen[g].add(c.personId);
      people[g].set(c.personId, (people[g].get(c.personId) || 0) + 1);
    }
  }
  const top = (m, n = 8) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n)
    .map(([pid, count]) => ({ person: state.persons.get(pid), count })).filter(x => x.person && x.count > 1);
  // Entwicklung: Kaufdatum wenn vorhanden, sonst Erfassungsdatum
  const timeline = countBy(items, i => {
    const d = i.inv?.purchaseDate || i.inv?.createdAt || (i.edition || i.boxset)?.createdAt;
    return d ? d.slice(0, 7) : null;
  }).sort((a, b) => a[0].localeCompare(b[0]));
  const purchaseDated = items.filter(i => i.inv?.purchaseDate).length;
  return {
    works: works.length,
    movies: works.filter(w => !isSeriesType(w.type)).length,
    series: series.length,
    seasonsOwned,
    physical: items.length,
    editionsTotal: [...state.editions.values()].filter(e => ownership(e.workId).ownedEditions.includes(e)).length,
    bluray: items.filter(i => i.format === 'bluray').length,
    uhd: items.filter(i => i.format === 'uhd').length,
    dvd: items.filter(i => i.format === 'dvd').length,
    other: items.filter(i => i.format === 'other').length,
    boxsets: items.filter(i => i.kind === 'boxset').length,
    watched, unwatched: works.length - watched,
    genres: countBy(works, w => w.genres),
    categories: countBy(works, w => w.category),
    decades: countBy(works, w => decadeOf(w.year)).sort((a, b) => a[0] - b[0]),
    countries: countBy(works, w => (w.countries || []).map(countryName)),
    imdbAvg: imdbVals.length ? imdbVals.reduce((a, b) => a + b, 0) / imdbVals.length : null,
    imdbCount: imdbVals.length,
    ownAvg: ownVals.length ? ownVals.reduce((a, b) => a + b, 0) / ownVals.length : null,
    ownCount: ownVals.length,
    runtimeTotal: runtimes.reduce((s, w) => s + w.runtime, 0),
    runtimeCount: runtimes.length,
    moviesTotal: works.filter(w => !isSeriesType(w.type)).length,
    valueTotal: priced.reduce((s, i) => s + Number(i.inv.price), 0),
    valueCount: priced.length,
    topCast: top(people.cast), topDirectors: top(people.director), topComposers: top(people.composer), topProducers: top(people.producer),
    timeline, purchaseDated,
    enriched: works.filter(w => w.tmdbId).length,
  };
}

export { collectionWorks };
