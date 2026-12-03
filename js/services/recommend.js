// Geschmacksprofil & Filmvorschläge – lokal berechnet, Kandidaten von TMDB (kostenlos, keine KI-API)
import { state, idx, settings, setSetting, personalRating } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { groupOfJob, isSeriesType } from '../core/model.js';
import { decadeOf, nowISO } from '../core/util.js';
import * as tmdb from './tmdb.js';

/** Gewicht eines Werks für das Profil: Besitz, eigene Bewertung, Favorit, Sichtungen. */
export function affinity(w) {
  let a = 1;
  const r = personalRating(w.id);
  if (r != null) a += (r - 5) * 0.45;          // 10 → +2,25 · 2 → –1,35 (Abneigung zählt)
  if (w.personal?.favorite) a += 1.5;
  if (w.personal?.rewatch) a += 0.6;
  if (w.personal?.watched) a += 0.3;
  return a;
}

function addTo(map, key, label, v) {
  if (key == null || key === '') return;
  const cur = map.get(key) || { key, label, score: 0, count: 0 };
  cur.score += v; cur.count++;
  map.set(key, cur);
}
const norm = map => {
  const max = Math.max(0.0001, ...[...map.values()].map(x => x.score));
  for (const x of map.values()) x.n = Math.max(-1, x.score / max);
  return map;
};
const top = (map, n = 6) => [...map.values()].filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, n);

/** Profil aus dem eigenen Bestand. */
export function buildProfile() {
  const works = [...state.works.values()].filter(w => ownership(w.id).owned);
  const P = { genres: new Map(), categories: new Map(), decades: new Map(), directors: new Map(), composers: new Map(), actors: new Map(), countries: new Map() };
  let rated = 0, favorites = 0, watched = 0;
  for (const w of works) {
    const a = affinity(w);
    if (personalRating(w.id) != null) rated++;
    if (w.personal?.favorite) favorites++;
    if (w.personal?.watched) watched++;
    const g = w.genres || [];
    for (const x of g) addTo(P.genres, x, x, a / Math.sqrt(g.length));
    if (w.category) addTo(P.categories, w.category, w.category, a);
    if (w.year) addTo(P.decades, decadeOf(w.year), `${decadeOf(w.year)}er`, a);
    for (const c of w.countries || []) addTo(P.countries, c, c, a * 0.5);
    for (const c of idx.creditsByWork.get(w.id) || []) {
      if (c.kind === 'cast') { if ((c.order ?? 99) < 6) addTo(P.actors, c.personId, c.name, a * (1 - (c.order || 0) * 0.08)); }
      else {
        const grp = groupOfJob(c.job);
        if (grp === 'director') addTo(P.directors, c.personId, c.name, a);
        if (grp === 'composer') addTo(P.composers, c.personId, c.name, a);
      }
    }
  }
  for (const m of Object.values(P)) norm(m);
  return {
    ...P, works, rated, favorites, watched,
    top: { genres: top(P.genres), categories: top(P.categories), decades: top(P.decades, 4), directors: top(P.directors, 6).filter(x => x.count > 1), composers: top(P.composers, 6).filter(x => x.count > 1), actors: top(P.actors, 8).filter(x => x.count > 1) },
  };
}

/** Wie gut passt ein eigenes Werk zum Profil? (für „Aus deinem Regal“) */
export function matchOwnWork(w, P) {
  let s = 0; const why = [];
  const g = (w.genres || []).map(x => P.genres.get(x)?.n || 0);
  if (g.length) s += (g.reduce((a, b) => a + b, 0) / g.length) * 2;
  else if (w.category) s += (P.categories.get(w.category)?.n || 0) * 1.5;
  s += (P.decades.get(decadeOf(w.year))?.n || 0) * 0.5;
  for (const c of idx.creditsByWork.get(w.id) || []) {
    const grp = c.kind === 'cast' ? ((c.order ?? 99) < 6 ? 'actors' : null) : groupOfJob(c.job) === 'director' ? 'directors' : groupOfJob(c.job) === 'composer' ? 'composers' : null;
    if (!grp) continue;
    const x = P[grp].get(c.personId);
    if (x && x.count > 1 && x.n > 0.3) {
      s += x.n * (grp === 'actors' ? 0.6 : 1);
      if (why.length < 2) why.push(grp === 'directors' ? `Regie: ${c.name}` : grp === 'composers' ? `Musik: ${c.name}` : c.name);
    }
  }
  return { score: s, why };
}

export function shelfSuggestions(P, n = 8) {
  return P.works.filter(w => !w.personal?.watched)
    .map(w => ({ w, ...matchOwnWork(w, P) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, n);
}

// ---------------------------------------------------------------- Online-Vorschläge
async function genreMap() {
  const cached = settings.tmdbGenres;
  if (cached && Date.now() - Date.parse(cached.at) < 90 * 864e5) return cached.map;
  const [m, t] = await Promise.all([tmdb.request('/genre/movie/list', { language: 'de-DE' }), tmdb.request('/genre/tv/list', { language: 'de-DE' })]);
  const map = {};
  for (const g of [...(m.genres || []), ...(t.genres || [])]) map[g.id] = g.name;
  await setSetting('tmdbGenres', { at: nowISO(), map }, { silent: true });
  return map;
}

export function dismissed() { return new Set(settings.recsDismissed || []); }
export async function dismiss(key) {
  await setSetting('recsDismissed', [...dismissed(), key].slice(-500), { silent: true });
  const cache = settings.recs;
  if (cache) await setSetting('recs', { ...cache, items: cache.items.filter(i => i.key !== key) }, { silent: true });
}

/**
 * Lädt Empfehlungen: TMDB „recommendations“ für die am stärksten gewichteten eigenen Titel,
 * bewertet nach Profil (Genres, Jahrzehnt, Regie, Filmmusik) und Qualität. Bereits vorhandene,
 * gewünschte oder abgelehnte Titel werden ausgeschlossen. ~25 Anfragen pro Aktualisierung.
 */
export async function loadRecommendations({ onProgress = () => {} } = {}) {
  const P = buildProfile();
  const genres = await genreMap();
  const seeds = P.works.filter(w => w.tmdbId && w.tmdbType).map(w => ({ w, a: affinity(w) + Math.random() * 0.4 }))
    .filter(x => x.a > 0.8).sort((a, b) => b.a - a.a).slice(0, 12);
  if (!seeds.length) return { items: [], reason: 'noseeds' };
  const known = new Set([...state.works.values()].filter(w => (idx.editionsByWork.get(w.id) || []).length || idx.wishByWork.get(w.id)).map(w => w.tmdbKey).filter(Boolean));
  const skip = dismissed();
  const cands = new Map();
  const today = new Date().toISOString().slice(0, 10);
  let done = 0;
  for (const { w, a } of seeds) {
    onProgress(++done, seeds.length + 10, w.title);
    let r;
    try { r = await tmdb.request(`/${w.tmdbType}/${w.tmdbId}/recommendations`, { language: 'de-DE', page: 1 }); } catch (e) { if (e.code === 'auth' || e.code === 'nokey' || e.code === 'offline') throw e; continue; }
    for (const x of r.results || []) {
      const type = x.media_type === 'tv' ? 'tv' : 'movie';
      const key = `${type}:${x.id}`;
      const date = x.release_date || x.first_air_date || '';
      if (known.has(key) || skip.has(key) || x.adult || !date || date > today) continue;
      const c = cands.get(key) || { key, tmdbType: type, tmdbId: x.id, title: x.title || x.name, originalTitle: x.original_title || x.original_name, year: +date.slice(0, 4), posterPath: x.poster_path, backdropPath: x.backdrop_path, overview: (x.overview || '').slice(0, 300), vote: x.vote_average || 0, votes: x.vote_count || 0, genres: (x.genre_ids || []).map(id => genres[id]).filter(Boolean), seeds: [], seedScore: 0 };
      c.seeds.push({ title: w.title, id: w.id, a });
      c.seedScore += Math.max(0.2, a);
      cands.set(key, c);
    }
  }
  const maxSeed = Math.max(1, ...[...cands.values()].map(c => c.seedScore));
  for (const c of cands.values()) {
    const g = c.genres.map(x => P.genres.get(x)?.n || 0);
    const gScore = g.length ? g.reduce((a, b) => a + b, 0) / g.length : 0;
    const quality = c.votes >= 150 ? (c.vote - 6.2) / 3 : -0.2;
    c.score = (c.seedScore / maxSeed) * 2 + gScore * 1.6 + (P.decades.get(decadeOf(c.year))?.n || 0) * 0.4 + quality * 0.9;
    c.why = [];
    const seedNames = [...new Set(c.seeds.sort((a, b) => b.a - a.a).map(s => s.title))];
    c.why.push(`Weil du „${seedNames[0]}“ magst${seedNames.length > 1 ? ` und ${seedNames.length - 1} weitere${seedNames.length > 2 ? '' : 'n'} Titel` : ''}`);
    const bestG = c.genres.map(x => ({ x, n: P.genres.get(x)?.n || 0 })).sort((a, b) => b.n - a.n).filter(x => x.n > 0.35).slice(0, 2).map(x => x.x);
    if (bestG.length) c.why.push(bestG.join(' & '));
  }
  let list = [...cands.values()].sort((a, b) => b.score - a.score).slice(0, 30);
  // Stab der besten Kandidaten prüfen: Lieblings-Regie/-Komponisten erhöhen die Passung
  for (const c of list.slice(0, 10)) {
    onProgress(++done, seeds.length + 10, c.title);
    try {
      const cr = await tmdb.request(`/${c.tmdbType}/${c.tmdbId}/credits`, { language: 'de-DE' });
      for (const p of cr.crew || []) {
        const grp = groupOfJob(p.job);
        const map = grp === 'director' ? P.directors : grp === 'composer' ? P.composers : null;
        const hit = map?.get(`p_${p.id}`);
        if (hit && hit.count > 1 && hit.n > 0.25) {
          c.score += hit.n * 1.2;
          const label = grp === 'director' ? `Regie: ${p.name}` : `Musik: ${p.name}`;
          if (!c.why.includes(label)) c.why.splice(1, 0, label);
        }
      }
      for (const p of (cr.cast || []).slice(0, 6)) {
        const hit = P.actors.get(`p_${p.id}`);
        if (hit && hit.count > 1 && hit.n > 0.3) { c.score += hit.n * 0.6; if (c.why.length < 4) c.why.push(`mit ${p.name}`); }
      }
    } catch (e) { if (e.code === 'auth' || e.code === 'offline') throw e; }
  }
  list = list.sort((a, b) => b.score - a.score).slice(0, 24).map(({ seeds: s, seedScore, ...rest }) => ({ ...rest, why: rest.why.slice(0, 3) }));
  await setSetting('recs', { at: nowISO(), items: list }, { silent: true });
  return { items: list };
}

export { isSeriesType };
