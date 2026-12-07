// Metadaten-Anreicherung: TMDB-Zuordnung, Besetzung/Stab, Reihen, Staffeln, IMDb-Bewertungen.
// Fortschritt wird pro Werk gespeichert → jederzeit unterbrechbar und später fortsetzbar.
import { state, idx, commit, touchWork } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { uid, nowISO, fold, sleep } from '../core/util.js';
import { newWork } from '../core/model.js';
import { pref } from '../core/prefs.js';
import * as tmdb from './tmdb.js';
import * as omdb from './omdb.js';
import { prefetchImages } from './images.js';

// ---------------------------------------------------------------- Anwenden von TMDB-Daten
async function loadDetails(type, id) {
  const d = type === 'tv' ? await tmdb.tvDetails(id) : await tmdb.movieDetails(id);
  const mapped = type === 'tv' ? tmdb.mapTv(d) : tmdb.mapMovie(d);
  if (!mapped.fields.overview) {
    try { mapped.fields.overview = await tmdb.englishOverview(type, id); mapped.fields.overviewLang = 'en'; } catch { /* optional */ }
  }
  return mapped;
}

/** Baut alle Operationen, um ein Werk mit TMDB-Daten zu aktualisieren. */
async function buildApplyOps(work, mapped) {
  const f = mapped.fields;
  const keepTitle = work.source === 'import' || work.titleLocked;
  const next = { ...work };
  const alt = new Set(f.altTitles || []);
  if (keepTitle && work.title && fold(work.title) !== fold(f.title)) alt.add(f.title);
  Object.assign(next, {
    tmdbId: f.tmdbId, tmdbType: f.tmdbType,
    title: keepTitle && work.title ? work.title : f.title,
    originalTitle: f.originalTitle,
    altTitles: [...alt].filter(t => fold(t) !== fold(next.title) && fold(t) !== fold(f.originalTitle)),
    year: work.year || f.year,
    releaseDate: f.releaseDate, countries: f.countries, originalLanguage: f.originalLanguage, genres: f.genres,
    runtime: f.runtime, fsk: f.fsk, overview: f.overview, overviewLang: f.overviewLang || 'de', keywords: f.keywords,
    companies: f.companies, homepage: f.homepage, imdbId: f.imdbId || work.imdbId, wikidataId: f.wikidataId || work.wikidataId || null, posterPath: f.posterPath,
    backdropPath: f.backdropPath, trailers: f.trailers, tmdbVote: f.tmdbVote,
    seasonCount: f.seasonCount ?? work.seasonCount ?? null, episodeCount: f.episodeCount ?? null, tvStatus: f.tvStatus ?? null,
    enrich: { status: 'matched', candidates: [], updatedAt: nowISO(), error: null },
  });
  if (f.tmdbType === 'tv') next.type = f.tvType === 'Miniseries' ? 'miniseries' : (work.type === 'miniseries' ? 'miniseries' : 'series');
  else if (f.isDocumentary && work.type === 'movie') next.type = 'documentary';
  touchWork(next);
  const ops = [{ store: 'works', put: next }];
  // Credits ersetzen
  for (const c of idx.creditsByWork.get(work.id) || []) ops.push({ store: 'credits', del: c.id });
  const personsSeen = new Set();
  mapped.credits.forEach((c, i) => {
    const personId = `p_${c.tmdbPersonId}`;
    ops.push({ store: 'credits', put: { id: `${work.id}|${i}`, workId: work.id, personId, name: c.name, kind: c.kind, job: c.job, department: c.department, character: c.character, order: c.order ?? i, episodes: c.episodes ?? null } });
    if (personsSeen.has(personId)) return;
    personsSeen.add(personId);
    const ex = state.persons.get(personId);
    if (!ex || ex.name !== c.name || ex.profilePath !== c.profilePath) {
      ops.push({ store: 'persons', put: { ...(ex || { id: personId, tmdbId: c.tmdbPersonId, createdAt: nowISO() }), name: c.name, profilePath: c.profilePath || ex?.profilePath || null, updatedAt: nowISO() } });
    }
  });
  // Staffeln
  if (f.tmdbType === 'tv') {
    for (const s of idx.seasonsByWork.get(work.id) || []) ops.push({ store: 'seasons', del: s.id });
    for (const s of mapped.seasons) ops.push({ store: 'seasons', put: { id: `${work.id}|${s.number}`, workId: work.id, ...s } });
    // „komplett“ laut eigener Sammlungsliste → alle bekannten regulären Staffeln (nur wenn noch keine Staffeln erfasst sind)
    const regular = mapped.seasons.filter(s => s.number > 0).map(s => s.number);
    for (const e of idx.editionsByWork.get(work.id) || []) {
      if ((e.types || []).includes('complete') && !(e.seasons || []).length && regular.length) {
        ops.push({ store: 'editions', put: { ...e, seasons: regular, updatedAt: nowISO() } });
      }
    }
  }
  // Filmreihe
  if (mapped.collection) ops.push(...await collectionOps(work.id, mapped.collection));
  return { ops, work: next };
}

async function collectionOps(workId, bc) {
  const ops = [];
  let col = [...state.collections.values()].find(c => c.tmdbId === bc.id);
  if (!col) {
    // Vorläufige Reihe (aus Pflichtenheft/manuell), die dieses Werk enthält → mit TMDB verknüpfen
    col = (idx.collectionsByWork.get(workId) || []).find(c => !c.tmdbId);
  }
  const fresh = col?.fetchedAt && col.tmdbId === bc.id && Date.now() - Date.parse(col.fetchedAt) < 30 * 864e5;
  let parts = col?.parts || [];
  let details = null;
  if (!fresh) {
    try { details = await tmdb.collection(bc.id); } catch { details = null; }
    if (details) parts = (details.parts || []).map(p => ({ tmdbId: p.id, tmdbType: 'movie', title: p.title || p.original_title, originalTitle: p.original_title, year: p.release_date ? +p.release_date.slice(0, 4) : null, releaseDate: p.release_date || null, posterPath: p.poster_path })).sort((a, b) => (a.releaseDate || '9999').localeCompare(b.releaseDate || '9999'));
  }
  const base = col || { id: uid('c'), name: bc.name, workIds: [], excludedWorkIds: [], source: 'tmdb', createdAt: nowISO() };
  const excluded = base.excludedWorkIds || [];
  const workIds = excluded.includes(workId) ? base.workIds : [...new Set([...(base.workIds || []), workId])];
  ops.push({ store: 'collections', put: {
    ...base, tmdbId: bc.id, name: base.source === 'manual' && base.nameLocked ? base.name : (details?.name || bc.name || base.name),
    overview: details?.overview ?? base.overview ?? '', posterPath: details?.poster_path ?? bc.poster_path ?? base.posterPath ?? null,
    backdropPath: details?.backdrop_path ?? bc.backdrop_path ?? base.backdropPath ?? null,
    parts, workIds, excludedWorkIds: excluded, fetchedAt: details ? nowISO() : base.fetchedAt || null, updatedAt: nowISO(),
  } });
  return ops;
}

/** Bewertungs-Datensätze für IMDb, Rotten Tomatoes und Metacritic (eine OMDb-Anfrage). */
const RATING_SOURCES = ['imdb', 'rt', 'metacritic'];
async function ratingOps(work) {
  if (!work.imdbId || !omdb.hasKey() || omdb.quota().remaining <= 0) return [];
  const t = nowISO();
  const rec = (source, value, votes = null) => ({ store: 'ratings', put: { id: `${work.id}|${source}`, workId: work.id, source, value, votes, fetchedAt: t, via: 'OMDb', imdbId: work.imdbId } });
  try {
    const r = await omdb.ratingsById(work.imdbId);
    return [rec('imdb', r.imdb.value, r.imdb.votes), rec('rt', r.rt.value), rec('metacritic', r.metacritic.value)];
  } catch (e) {
    if (e.code === 'notfound') return RATING_SOURCES.map(s => rec(s, null)); // gemerkt: OMDb kennt den Titel nicht
    if (e.code === 'auth' || e.code === 'limit') throw e;
    return [];
  }
}

/** Muss neu abgerufen werden? (nie abgerufen, älter als maxAgeDays, andere IMDb-ID oder RT/Metacritic fehlen noch) */
export function ratingsStale(w, maxAgeDays = pref('ratingMaxAgeDays')) {
  if (!w.imdbId) return false;
  const r = idx.ratingsByWork.get(w.id) || {};
  const im = r.imdb;
  if (!im || !im.fetchedAt || !r.rt || !r.metacritic) return true;
  if (im.imdbId && im.imdbId !== w.imdbId) return true;
  return Date.parse(im.fetchedAt) < Date.now() - (Number(maxAgeDays) || 30) * 864e5;
}

/** Verknüpft ein Werk fest mit einem TMDB-Eintrag und lädt alle Daten. */
export async function applyMatch(workId, tmdbType, tmdbId, { withRating = true } = {}) {
  const work = state.works.get(workId);
  const mapped = await loadDetails(tmdbType, tmdbId);
  const { ops, work: next } = await buildApplyOps(work, mapped);
  if (withRating) { try { ops.push(...await ratingOps(next)); } catch { /* Limit/Schlüssel – Bewertung später */ } }
  await commit(ops, { reason: 'enrich' });
  if (pref('prefetchImages')) prefetchImages([tmdb.img(next.posterPath, 'w342')]);
  return state.works.get(workId);
}

/** Erstellt ein neues Werk direkt aus TMDB (Online-Suche, Filmografie, IMDb-Link). */
export async function createWorkFromTmdb(tmdbType, tmdbId, extraOps = () => []) {
  const existing = state.works.get(idx.worksByTmdbKey.get(`${tmdbType}:${tmdbId}`)?.id);
  if (existing) {
    const activeWish = idx.wishByWork.get(existing.id);
    const ops = extraOps(existing).filter(o => !(o.store === 'wishlist' && activeWish && activeWish.status !== 'bought'));
    if (ops.length) await commit(ops, { reason: 'add' });
    return { work: existing, existed: true };
  }
  const mapped = await loadDetails(tmdbType, tmdbId);
  const w = newWork({ type: tmdbType === 'tv' ? 'series' : 'movie', title: mapped.fields.title, source: 'tmdb' });
  const { ops, work: next } = await buildApplyOps(w, mapped);
  try { ops.push(...await ratingOps(next)); } catch { /* optional */ }
  ops.push(...extraOps(next));
  await commit(ops, { reason: 'add' });
  if (pref('prefetchImages')) prefetchImages([tmdb.img(next.posterPath, 'w342')]);
  return { work: state.works.get(next.id), existed: false };
}

// ---------------------------------------------------------------- Automatische Zuordnung
async function searchCandidates(work) {
  const isTv = work.type === 'series' || work.type === 'miniseries';
  const q = work.title.replace(/\s+[–—]\s+/g, ' - ');
  if (work.imdbId) {
    const found = await tmdb.findByImdb(work.imdbId);
    if (found.length === 1) return { match: found[0], candidates: found };
  }
  let cands = isTv ? await tmdb.searchTv(q) : await tmdb.searchMovie(q, work.year);
  if (!cands.length && !isTv && work.year) cands = await tmdb.searchMovie(q);
  if (!cands.length && /[–—:-]/.test(work.title)) {
    const parts = work.title.split(/\s*[–—:]\s*|\s+-\s+/).filter(p => p.length > 2);
    for (const p of parts) {
      cands = isTv ? await tmdb.searchTv(p) : await tmdb.searchMovie(p, work.year);
      if (cands.length) break;
    }
  }
  if (!cands.length && work.originalTitle) cands = isTv ? await tmdb.searchTv(work.originalTitle) : await tmdb.searchMovie(work.originalTitle, work.year);
  const picked = tmdb.pickMatch(work.title, isTv ? null : work.year, cands);
  if (!picked.match && work.originalTitle) {
    const alt = tmdb.pickMatch(work.originalTitle, isTv ? null : work.year, cands);
    if (alt.match) return alt;
  }
  return picked;
}

async function setEnrich(work, enrich) {
  await commit([{ store: 'works', put: { ...work, enrich: { ...work.enrich, ...enrich, updatedAt: nowISO() } } }], { reason: 'enrich', silent: true, countChange: false });
}

export async function enrichOne(workId) {
  const work = state.works.get(workId);
  if (!work) return 'missing';
  if (work.tmdbId && work.tmdbType) { await applyMatch(workId, work.tmdbType, work.tmdbId); return 'matched'; }
  const { match, candidates } = await searchCandidates(work);
  if (match) { await applyMatch(workId, match.tmdbType, match.tmdbId); return 'matched'; }
  await setEnrich(work, { status: candidates.length ? 'ambiguous' : 'notfound', candidates, error: null });
  return candidates.length ? 'ambiguous' : 'notfound';
}

// ---------------------------------------------------------------- Warteschlange
const listeners = new Set();
export const job = { running: false, stopRequested: false, total: 0, done: 0, matched: 0, ambiguous: 0, notfound: 0, errors: 0, current: null, message: '', kind: null };
const notify = () => { for (const fn of listeners) fn({ ...job }); };
export const onJob = fn => { listeners.add(fn); return () => listeners.delete(fn); };

export function pendingWorks() {
  return [...state.works.values()].filter(w => ['pending', 'error'].includes(w.enrich?.status) || (w.enrich?.status === 'none' && !w.tmdbId && w.source !== 'manual'));
}

export async function startEnrichment() {
  if (job.running) return;
  if (!tmdb.hasKey()) { job.message = 'Bitte zuerst einen TMDB-API-Schlüssel hinterlegen.'; notify(); return; }
  const queue = pendingWorks().sort((a, b) => (a.sortKey || '').localeCompare(b.sortKey || ''));
  Object.assign(job, { running: true, stopRequested: false, total: queue.length, done: 0, matched: 0, ambiguous: 0, notfound: 0, errors: 0, message: '', kind: 'enrich' });
  notify();
  for (const w of queue) {
    if (job.stopRequested) { job.message = 'Unterbrochen – kann jederzeit fortgesetzt werden.'; break; }
    if (!navigator.onLine) { job.message = 'Keine Internetverbindung – Abgleich pausiert.'; break; }
    job.current = w.title; notify();
    try {
      const r = await enrichOne(w.id);
      if (r === 'matched') job.matched++; else if (r === 'ambiguous') job.ambiguous++; else if (r === 'notfound') job.notfound++;
    } catch (e) {
      if (e.code === 'auth' || e.code === 'nokey') { job.message = e.message; break; }
      if (e.code === 'offline' || e.code === 'network') { job.message = 'Verbindung unterbrochen – Abgleich pausiert.'; break; }
      job.errors++;
      const cur = state.works.get(w.id);
      if (cur) await setEnrich(cur, { status: 'error', error: e.message });
    }
    job.done++; notify();
  }
  if (!job.message && !job.stopRequested) job.message = 'Abgleich abgeschlossen.';
  job.running = false; job.current = null; notify();
  await commit([], { reason: 'enrich-done' });
}
export function stopEnrichment() { job.stopRequested = true; notify(); }

/** IMDb-Bewertungen aktualisieren (nur veraltete, OMDb-Tageslimit wird eingehalten). */
export async function refreshRatings({ maxAgeDays = pref('ratingMaxAgeDays'), workIds = null } = {}) {
  if (job.running) return;
  if (!omdb.hasKey()) { job.message = 'Bitte zuerst einen OMDb-API-Schlüssel hinterlegen.'; notify(); return; }
  // Zwischenspeicher: nur abrufen, was fehlt oder veraltet ist; eigene Filme zuerst, dann Wünsche, dann der Rest
  const rank = w => { const o = ownership(w.id); return o.owned ? 0 : o.wish || o.ordered ? 1 : 2; };
  const list = [...state.works.values()].filter(w => (!workIds || workIds.includes(w.id)) && (workIds ? !!w.imdbId : ratingsStale(w, maxAgeDays))).sort((a, b) => rank(a) - rank(b));
  if (!list.length) { job.message = 'Alle Bewertungen sind aktuell.'; notify(); return; }
  Object.assign(job, { running: true, stopRequested: false, total: list.length, done: 0, matched: 0, errors: 0, message: '', kind: 'ratings' });
  notify();
  for (const w of list) {
    if (job.stopRequested) { job.message = 'Unterbrochen.'; break; }
    if (omdb.quota().remaining <= 0) { job.message = 'OMDb-Tageslimit erreicht – die übrigen Bewertungen werden ab morgen aktualisiert.'; break; }
    job.current = w.title; notify();
    try {
      const ops = await ratingOps(w);
      if (ops.length) { await commit(ops, { reason: 'rating', silent: true, countChange: false }); job.matched++; }
    } catch (e) { job.message = e.message; if (e.code === 'auth' || e.code === 'limit') break; job.errors++; }
    job.done++; notify();
    await sleep(0);
  }
  if (!job.message) job.message = 'Bewertungen aktualisiert.';
  job.running = false; job.current = null; notify();
  await commit([], { reason: 'ratings-done' });
}

// ---------------------------------------------------------------- Personen
export async function loadPerson(personId, { force = false } = {}) {
  // Personen außerhalb der eigenen Sammlung (über Filmografie/Film-Vorschau erreicht): ID-Schema p_<TMDB-ID>
  const m = /^p_(\d+)$/.exec(personId);
  const p = state.persons.get(personId) || (m ? { id: personId, tmdbId: +m[1], name: '', createdAt: nowISO() } : null);
  if (!p?.tmdbId) return p;
  const stale = p.filmography?.length && !p.filmography[0].groups; // Filmografie aus Version < 1.3 ohne Funktionen
  if (!force && !stale && p.fetchedAt && Date.now() - Date.parse(p.fetchedAt) < 60 * 864e5) return p;
  const d = await tmdb.person(p.tmdbId);
  let bio = d.biography || '', bioLang = 'de';
  if (!bio) { try { bio = await tmdb.personEnglishBio(p.tmdbId); bioLang = 'en'; } catch { /* optional */ } }
  const next = {
    ...p, name: d.name || p.name, profilePath: d.profile_path || p.profilePath, birthday: d.birthday || null, deathday: d.deathday || null,
    placeOfBirth: d.place_of_birth || null, biography: bio, bioLang, knownFor: d.known_for_department || null,
    imdbId: d.external_ids?.imdb_id || d.imdb_id || null, wikidataId: d.external_ids?.wikidata_id || null, alsoKnownAs: (d.also_known_as || []).slice(0, 6),
    filmography: tmdb.mapFilmography(d), fetchedAt: nowISO(), updatedAt: nowISO(),
  };
  await commit([{ store: 'persons', put: next }], { reason: 'person', countChange: false });
  return next;
}
