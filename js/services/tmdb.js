// The Movie Database (TMDB) – kostenlose API für nicht-kommerzielle Nutzung (Quellenangabe Pflicht).
// Schlüssel wird ausschließlich lokal auf dem Gerät gespeichert, nie im Quellcode.
import { fetchJson, RateLimiter, ApiError } from './http.js';
import { pref } from '../core/prefs.js';
import { CREW_JOBS, groupOfJob } from '../core/model.js';
import { fold, titleSimilarity } from '../core/util.js';

const BASE = 'https://api.themoviedb.org/3';
export const IMG = 'https://image.tmdb.org/t/p/';
const limiter = new RateLimiter(260); // ~4 Anfragen/Sekunde – deutlich unter dem TMDB-Limit

export const hasKey = () => !!String(pref('tmdbKey') || '').trim();
export const img = (path, size = 'w342') => (path ? `${IMG}${size}${path}` : null);

let stats = { requests: 0 };
export const requestStats = () => ({ ...stats });

export async function request(path, params = {}, { key } = {}) {
  const k = String(key ?? pref('tmdbKey') ?? '').trim();
  if (!k) throw new ApiError('nokey', 'Kein TMDB-API-Schlüssel hinterlegt.');
  const u = new URL(BASE + path);
  const headers = {};
  if (k.startsWith('eyJ')) headers.Authorization = `Bearer ${k}`; // v4 Lese-Token
  else u.searchParams.set('api_key', k);                          // v3 API-Schlüssel
  for (const [p, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(p, v);
  const run = () => { stats.requests++; return fetchJson(u.toString(), { headers, service: 'TMDB' }); };
  try {
    return await limiter.schedule(run);
  } catch (e) {
    if (e.code === 'ratelimit') {
      await new Promise(r => setTimeout(r, (e.retryAfter || 2) * 1000));
      return limiter.schedule(run);
    }
    throw e;
  }
}

export async function testKey(key) {
  const r = await request('/configuration', {}, { key });
  return !!r?.images;
}

// ---------------------------------------------------------------- Suche
const candMovie = r => ({
  tmdbId: r.id, tmdbType: 'movie', title: r.title || r.original_title, originalTitle: r.original_title,
  year: r.release_date ? +r.release_date.slice(0, 4) : null, posterPath: r.poster_path, backdropPath: r.backdrop_path,
  overview: (r.overview || '').slice(0, 280), popularity: r.popularity || 0,
});
const candTv = r => ({
  tmdbId: r.id, tmdbType: 'tv', title: r.name || r.original_name, originalTitle: r.original_name,
  year: r.first_air_date ? +r.first_air_date.slice(0, 4) : null, posterPath: r.poster_path, backdropPath: r.backdrop_path,
  overview: (r.overview || '').slice(0, 280), popularity: r.popularity || 0,
});

export async function searchMovie(query, year) {
  const r = await request('/search/movie', { query, year, language: 'de-DE', include_adult: 'false' });
  return (r.results || []).map(candMovie);
}
export async function searchTv(query, year) {
  const r = await request('/search/tv', { query, first_air_date_year: year, language: 'de-DE', include_adult: 'false' });
  return (r.results || []).map(candTv);
}
export async function searchMulti(query) {
  const r = await request('/search/multi', { query, language: 'de-DE', include_adult: 'false' });
  return (r.results || []).filter(x => x.media_type === 'movie' || x.media_type === 'tv').map(x => (x.media_type === 'movie' ? candMovie(x) : candTv(x)));
}
export async function findByImdb(imdbId) {
  const r = await request(`/find/${imdbId}`, { external_source: 'imdb_id', language: 'de-DE' });
  return [...(r.movie_results || []).map(candMovie), ...(r.tv_results || []).map(candTv)];
}

/**
 * Bewertet Kandidaten gegen Titel/Jahr. Automatische Zuordnung nur bei eindeutigem Treffer.
 * Rückgabe: { match: cand|null, candidates: [...] }
 */
export function pickMatch(title, year, candidates) {
  const ft = fold(title);
  const scored = candidates.map(c => {
    const exact = fold(c.title) === ft || fold(c.originalTitle) === ft;
    const sim = Math.max(titleSimilarity(title, c.title), titleSimilarity(title, c.originalTitle));
    const yearOk = year && c.year ? Math.abs(c.year - year) === 0 : null;
    const yearNear = year && c.year ? Math.abs(c.year - year) <= 1 : null;
    return { ...c, exact, sim, yearOk, yearNear, score: (exact ? 2 : sim) + (yearOk ? 1.5 : yearNear ? 0.6 : 0) + Math.min(c.popularity, 100) / 1000 };
  }).sort((a, b) => b.score - a.score);
  let match = null;
  if (year) {
    const exactYear = scored.filter(c => c.exact && c.yearOk);
    const goodYear = scored.filter(c => c.sim >= 0.6 && c.yearOk);
    if (exactYear.length === 1) match = exactYear[0];
    else if (!exactYear.length && goodYear.length === 1) match = goodYear[0];
    else if (!exactYear.length && !goodYear.length) {
      const exactNear = scored.filter(c => c.exact && c.yearNear);
      if (exactNear.length === 1) match = exactNear[0];
    }
  } else {
    const exact = scored.filter(c => c.exact);
    if (exact.length === 1) match = exact[0];
  }
  return { match, candidates: scored.slice(0, 8).map(({ exact, sim, yearOk, yearNear, score, ...c }) => c) };
}

// ---------------------------------------------------------------- Details
export function movieDetails(id) {
  return request(`/movie/${id}`, { language: 'de-DE', append_to_response: 'credits,videos,external_ids,release_dates,keywords,alternative_titles', include_video_language: 'de,en,null' });
}
export function tvDetails(id) {
  return request(`/tv/${id}`, { language: 'de-DE', append_to_response: 'aggregate_credits,videos,external_ids,content_ratings,keywords,alternative_titles', include_video_language: 'de,en,null' });
}
export function englishOverview(type, id) {
  return request(`/${type}/${id}`, { language: 'en-US' }).then(r => r.overview || '');
}
export function collection(id) {
  return request(`/collection/${id}`, { language: 'de-DE' });
}
/** Filmreihen (z. B. „X-Men Filmreihe“) – für Boxsets/Trilogien. */
export async function searchCollections(query) {
  const r = await request('/search/collection', { query, language: 'de-DE' });
  return (r.results || []).map(x => ({ id: x.id, name: x.name, posterPath: x.poster_path }));
}
export async function collectionParts(id) {
  const c = await collection(id);
  return { name: c.name, parts: (c.parts || []).map(candMovie).sort((a, b) => (a.year || 9999) - (b.year || 9999)) };
}
export function person(id) {
  return request(`/person/${id}`, { language: 'de-DE', append_to_response: 'combined_credits,external_ids' });
}
export function personEnglishBio(id) {
  return request(`/person/${id}`, { language: 'en-US' }).then(r => r.biography || '');
}

function pickTrailers(videos) {
  const list = (videos?.results || []).filter(v => v.site === 'YouTube' && ['Trailer', 'Teaser'].includes(v.type));
  const rank = v => (v.iso_639_1 === 'de' ? 0 : v.iso_639_1 === 'en' ? 2 : 4) + (v.official ? 0 : 1) + (v.type === 'Trailer' ? 0 : 0.5);
  return list.sort((a, b) => rank(a) - rank(b)).slice(0, 6).map(v => ({ key: v.key, name: v.name, lang: v.iso_639_1, type: v.type, official: !!v.official, site: v.site }));
}

function altTitles(alt, exclude) {
  const list = (alt?.titles || alt?.results || []).filter(t => ['DE', 'AT', 'CH', 'US', 'GB'].includes(t.iso_3166_1)).map(t => t.title);
  const ex = new Set(exclude.map(fold));
  const out = [];
  for (const t of list) { const f = fold(t); if (!ex.has(f)) { ex.add(f); out.push(t); } }
  return out.slice(0, 12);
}

/** Wandelt TMDB-Filmdetails in Werk-Felder + Credits + Personen + Reihe um. */
export function mapMovie(d) {
  const de = (d.release_dates?.results || []).find(r => r.iso_3166_1 === 'DE');
  const fskRaw = de?.release_dates?.map(x => x.certification).find(Boolean);
  const deTheatrical = de?.release_dates?.find(x => x.type === 3)?.release_date?.slice(0, 10);
  const fields = {
    tmdbId: d.id, tmdbType: 'movie',
    title: d.title || d.original_title,
    originalTitle: d.original_title || '',
    altTitles: altTitles(d.alternative_titles, [d.title, d.original_title]),
    year: d.release_date ? +d.release_date.slice(0, 4) : null,
    releaseDate: deTheatrical || d.release_date || null,
    countries: (d.production_countries || []).map(c => c.iso_3166_1),
    originalLanguage: d.original_language || null,
    genres: (d.genres || []).map(g => g.name),
    runtime: d.runtime || null,
    fsk: fskRaw ? `FSK ${fskRaw}` : null,
    overview: d.overview || '',
    keywords: (d.keywords?.keywords || []).map(k => k.name).slice(0, 25),
    companies: (d.production_companies || []).map(c => c.name),
    homepage: d.homepage || null,
    imdbId: d.external_ids?.imdb_id || d.imdb_id || null,
    wikidataId: d.external_ids?.wikidata_id || null,
    posterPath: d.poster_path || null,
    backdropPath: d.backdrop_path || null,
    trailers: pickTrailers(d.videos),
    tmdbVote: d.vote_average ?? null,
    isDocumentary: (d.genres || []).some(g => g.id === 99),
  };
  const credits = [];
  for (const c of d.credits?.cast || []) credits.push({ kind: 'cast', tmdbPersonId: c.id, name: c.name, character: c.character || '', order: c.order ?? credits.length, profilePath: c.profile_path, job: null, department: 'Acting' });
  const seen = new Set();
  for (const c of d.credits?.crew || []) {
    if (!CREW_JOBS[c.job]) continue;
    const k = `${c.id}|${c.job}`; if (seen.has(k)) continue; seen.add(k);
    credits.push({ kind: 'crew', tmdbPersonId: c.id, name: c.name, job: c.job, department: c.department, order: credits.length, profilePath: c.profile_path, character: '' });
  }
  return { fields, credits, collection: d.belongs_to_collection || null, seasons: [] };
}

export function mapTv(d) {
  const de = (d.content_ratings?.results || []).find(r => r.iso_3166_1 === 'DE');
  const fields = {
    tmdbId: d.id, tmdbType: 'tv',
    title: d.name || d.original_name,
    originalTitle: d.original_name || '',
    altTitles: altTitles(d.alternative_titles, [d.name, d.original_name]),
    year: d.first_air_date ? +d.first_air_date.slice(0, 4) : null,
    releaseDate: d.first_air_date || null,
    countries: [...new Set([...(d.origin_country || []), ...(d.production_countries || []).map(c => c.iso_3166_1)])],
    originalLanguage: d.original_language || null,
    genres: (d.genres || []).map(g => g.name),
    runtime: (d.episode_run_time || [])[0] || d.last_episode_to_air?.runtime || null,
    fsk: de?.rating ? `FSK ${de.rating}` : null,
    overview: d.overview || '',
    keywords: (d.keywords?.results || []).map(k => k.name).slice(0, 25),
    companies: (d.production_companies || []).map(c => c.name),
    homepage: d.homepage || null,
    imdbId: d.external_ids?.imdb_id || null,
    wikidataId: d.external_ids?.wikidata_id || null,
    posterPath: d.poster_path || null,
    backdropPath: d.backdrop_path || null,
    trailers: pickTrailers(d.videos),
    seasonCount: d.number_of_seasons ?? null,
    episodeCount: d.number_of_episodes ?? null,
    tvStatus: d.status || null,
    tvType: d.type || null,
    tmdbVote: d.vote_average ?? null,
  };
  const credits = [];
  for (const c of d.aggregate_credits?.cast || []) {
    credits.push({ kind: 'cast', tmdbPersonId: c.id, name: c.name, character: (c.roles || []).map(r => r.character).filter(Boolean).join(' / '), order: c.order ?? credits.length, profilePath: c.profile_path, job: null, department: 'Acting', episodes: c.total_episode_count });
  }
  const seen = new Set();
  for (const c of d.created_by || []) { seen.add(`${c.id}|Creator`); credits.push({ kind: 'crew', tmdbPersonId: c.id, name: c.name, job: 'Creator', department: 'Writing', order: credits.length, profilePath: c.profile_path, character: '' }); }
  for (const c of d.aggregate_credits?.crew || []) {
    for (const j of c.jobs || []) {
      if (!CREW_JOBS[j.job]) continue;
      const k = `${c.id}|${j.job}`; if (seen.has(k)) continue; seen.add(k);
      credits.push({ kind: 'crew', tmdbPersonId: c.id, name: c.name, job: j.job, department: c.department, order: credits.length, profilePath: c.profile_path, character: '', episodes: j.episode_count });
    }
  }
  const seasons = (d.seasons || []).map(s => ({ number: s.season_number, name: s.name, episodeCount: s.episode_count, airDate: s.air_date, posterPath: s.poster_path, overview: s.overview || '' }));
  return { fields, credits, collection: null, seasons };
}

/**
 * Filmografie einer Person kompakt aufbereiten.
 * groups: 'cast' oder Stab-Gruppe (director, composer, writer, producer, exec, camera, editor) –
 * damit lässt sich die Filmografie nach Funktion filtern (z. B. nur Regie).
 * Auftritte „als er/sie selbst“ (Dokus, Making-ofs) werden nicht als Rolle gezählt.
 */
export function mapFilmography(p) {
  const map = new Map();
  const add = (x, role, group) => {
    if (x.media_type !== 'movie' && x.media_type !== 'tv') return;
    if (x.media_type === 'tv' && (x.genre_ids || []).some(g => [10763, 10767, 10764].includes(g))) return; // News/Talk/Reality
    const key = `${x.media_type}:${x.id}`;
    const date = x.release_date || x.first_air_date || '';
    const cur = map.get(key) || { tmdbType: x.media_type, tmdbId: x.id, title: x.title || x.name, originalTitle: x.original_title || x.original_name, year: date ? +date.slice(0, 4) : null, date: date || null, posterPath: x.poster_path, popularity: x.popularity || 0, documentary: (x.genre_ids || []).includes(99), roles: [], groups: [] };
    if (role && !cur.roles.includes(role)) cur.roles.push(role);
    if (group && !cur.groups.includes(group)) cur.groups.push(group);
    map.set(key, cur);
  };
  const SELF = /^(self|himself|herself|themselves|selbst|sich selbst)\b|\b(self|himself|herself)\s*(\(|-|$)|archive footage|archivmaterial/i;
  for (const c of p.combined_credits?.cast || []) {
    if (SELF.test(c.character || '')) continue;
    add(c, c.character ? `als ${c.character}` : 'Darsteller', 'cast');
  }
  for (const c of p.combined_credits?.crew || []) add(c, CREW_JOBS[c.job] || null, groupOfJob(c.job));
  return [...map.values()].filter(f => f.roles.length).sort((a, b) => (b.date || '9999').localeCompare(a.date || '9999'));
}
