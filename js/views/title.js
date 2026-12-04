// Film-/Serienseite für Titel, die (noch) nicht in CINEVAULT sind – erreichbar aus Filmografien.
// Daten kommen live von TMDB und werden nur im Arbeitsspeicher gehalten, bis der Titel hinzugefügt wird.
// Personen sind verlinkt (#/person/p_<TMDB-ID>), dort wieder deren Filme → durchklickbares Filmwissen.
import { html, render as paint, on } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, notice, empty, tmdbImg, portrait, hydrateImages, aiButton } from '../ui/components.js';
import { findWorkByTmdb } from '../core/repo.js';
import { CREW_GROUPS, groupOfJob } from '../core/model.js';
import * as tmdb from '../services/tmdb.js';
import { wikipediaUrl } from '../services/links.js';
import { candInfo } from '../services/assistant.js';
import { openTmdbAddSheet } from './add.js';
import { go, renderRoute } from '../app.js';

const cache = new Map();   // "movie:123" → { data } | { error }
const pending = new Set();
const SHOW_GROUPS = ['director', 'composer', 'writer', 'producer', 'camera', 'editor'];

async function load(key, type, id) {
  pending.add(key);
  try {
    const d = type === 'tv' ? await tmdb.tvDetails(id) : await tmdb.movieDetails(id);
    const data = type === 'tv' ? tmdb.mapTv(d) : tmdb.mapMovie(d);
    if (!data.fields.overview) { try { data.fields.overview = await tmdb.englishOverview(type, id); data.fields.overviewLang = 'en'; } catch { /* optional */ } }
    cache.set(key, { data });
  } catch (e) { cache.set(key, { error: e.message }); }
  pending.delete(key);
  if (location.hash.startsWith(`#/title/${type}/${id}`)) renderRoute({ keepScroll: true });
}

export function render(root, { type, id }) {
  const tmdbId = +id;
  if (!['movie', 'tv'].includes(type) || !tmdbId) { paint(root, html`${topbar({ back: true, solid: true })}${empty({ iconName: 'film', title: 'Nicht gefunden' })}`); return; }
  const local = findWorkByTmdb(type, tmdbId);
  if (local) { go(`/work/${local.id}`, { replace: true }); return; }
  const key = `${type}:${tmdbId}`;
  const entry = cache.get(key);
  if (!entry) {
    if (!tmdb.hasKey()) { paint(root, html`${topbar({ back: true, solid: true })}<div style="padding:20px">${notice({ iconName: 'key', title: 'TMDB-Schlüssel erforderlich', body: 'Filme außerhalb deiner Sammlung werden live von TMDB geladen.', actions: html`<a class="btn btn-gold btn-sm" href="#/settings?s=api">Einrichten</a>` })}</div>`); return; }
    if (!navigator.onLine) { paint(root, html`${topbar({ back: true, solid: true })}<div style="padding:20px">${notice({ iconName: 'offline', body: 'Offline – Filme außerhalb deiner Sammlung können gerade nicht geladen werden.' })}</div>`); return; }
    if (!pending.has(key)) load(key, type, tmdbId);
    paint(root, html`${topbar({ back: true, solid: true })}<div class="loading" style="margin-top:40px"><span class="spinner"></span>Lade Filmdaten von TMDB …</div>`);
    return;
  }
  if (entry.error) {
    paint(root, html`${topbar({ back: true, solid: true })}<div style="padding:20px">${notice({ tone: 'err', iconName: 'alert', title: 'Filmdaten nicht verfügbar', body: entry.error, actions: html`<button class="btn btn-sm" data-action="retry">Erneut laden</button>` })}</div>`);
    return on(root, 'click', '[data-action=retry]', () => { cache.delete(key); renderRoute(); });
  }

  const { fields: f, credits, collection } = entry.data;
  const isTv = type === 'tv';
  const crew = credits.filter(c => c.kind === 'crew');
  const cast = credits.filter(c => c.kind === 'cast').sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const directors = crew.filter(c => c.job === 'Director').map(c => c.name);
  const meta = [f.year, isTv ? (f.seasonCount ? `${f.seasonCount} Staffeln` : 'Serie') : f.runtime ? `${f.runtime} Min.` : null].filter(Boolean);
  const trailer = (f.trailers || [])[0];
  const personHref = (c, role) => `#/person/p_${c.tmdbPersonId}?role=${role}`;

  paint(root, html`<div class="detail">
    ${topbar({ title: f.title, back: true })}
    <div class="backdrop-hero${f.backdropPath ? '' : ' empty-bg'}">${tmdbImg(f.backdropPath, 'w1280', '', { eager: true })}</div>
    <div class="detail__head">
      <div class="cover">${f.posterPath ? tmdbImg(f.posterPath, 'w500', f.title, { eager: true }) : html`<div class="cover-type"><div class="cover-type__title">${f.title}</div><div class="cover-type__year">${f.year || ''}</div></div>`}</div>
      <div style="min-width:0;padding-bottom:4px">
        ${isTv ? html`<div class="page-head__eyebrow" style="margin-bottom:6px">Serie</div>` : ''}
        <h1 class="detail__title">${f.title}</h1>
        ${f.originalTitle && f.originalTitle !== f.title ? html`<div class="detail__orig">${f.originalTitle}</div>` : ''}
        <div class="detail__meta">${meta.join('  ·  ')}${f.fsk ? html`<span class="fsk">${f.fsk}</span>` : ''}</div>
        ${f.tmdbVote ? html`<div style="margin-top:10px"><span class="pill">TMDB ${String(Math.round(f.tmdbVote * 10) / 10).replace('.', ',')}</span></div>` : ''}
      </div>
    </div>
    <div class="detail__body">
      <div class="pills" style="margin-top:18px"><span class="pill">Nicht in deiner Sammlung</span></div>
      ${(f.genres || []).length ? html`<div class="t-caption" style="margin-top:12px">${f.genres.join(' / ')}</div>` : ''}

      <div class="btn-row" style="margin-top:18px">
        <button class="btn btn-primary" data-action="wish">${icon('bookmark', 18)}Auf die Wunschliste</button>
        <button class="btn" data-action="add">${icon('plus', 18)}Zur Sammlung</button>
      </div>
      <div style="margin-top:10px">${aiButton({ ...candInfo({ ...f, tmdbType: type }), directors: directors.slice(0, 2) }, { size: 'md', label: 'Blu-ray oder 4K? KI fragen' })}</div>

      ${f.overview ? html`<div class="section" style="margin-top:24px"><div class="section-head"><h2>Handlung</h2></div><p class="overview">${f.overview}</p>${f.overviewLang === 'en' ? html`<p class="hint" style="margin-top:6px">Keine deutsche Inhaltsangabe verfügbar – englischer Text von TMDB.</p>` : ''}</div>` : ''}

      ${crew.length ? html`<div class="section"><div class="section-head"><h2>Stab</h2></div><dl class="kv">
        ${SHOW_GROUPS.map(k => {
          const g = CREW_GROUPS.find(x => x.key === k);
          const list = crew.filter(c => groupOfJob(c.job) === k).filter((c, i, a) => a.findIndex(x => x.tmdbPersonId === c.tmdbPersonId) === i);
          return list.length ? html`<dt>${g.label}</dt><dd>${list.slice(0, 6).map((c, i) => html`${i ? ', ' : ''}<a href="${personHref(c, k)}">${c.name}</a>`)}</dd>` : '';
        })}
      </dl><p class="hint" style="margin-top:8px">Tippe auf einen Namen – dort siehst du die weiteren Filme dieser Person.</p></div>` : ''}

      ${cast.length ? html`<div class="section"><div class="section-head"><h2>Besetzung</h2><span class="t-caption">${cast.length}</span></div>
        <div class="portraits">${cast.slice(0, 15).map(c => portrait({ name: c.name, profilePath: c.profilePath }, c.character, personHref(c, 'cast')))}</div></div>` : ''}

      ${collection ? html`<div class="section"><div class="section-head"><h2>Filmreihe</h2></div><p class="t-small">${collection.name}</p></div>` : ''}

      <div class="section"><div class="group">
        ${trailer ? html`<a class="cell" href="https://www.youtube.com/watch?v=${trailer.key}" target="_blank" rel="noopener"><span class="cell__icon">${icon('play', 18)}</span><span class="cell__main cell__title">Trailer</span>${icon('external', 16)}</a>` : ''}
        <a class="cell" href="${wikipediaUrl({ wikidataId: f.wikidataId, name: f.title, hint: isTv ? 'Fernsehserie' : 'Film' })}" target="_blank" rel="noopener"><span class="cell__icon">${icon('wiki', 18)}</span><span class="cell__main cell__title">Wikipedia</span>${icon('external', 16)}</a>
        ${f.imdbId ? html`<a class="cell" href="https://www.imdb.com/title/${f.imdbId}/" target="_blank" rel="noopener"><span class="cell__icon">${icon('external', 18)}</span><span class="cell__main cell__title">IMDb öffnen</span>${icon('external', 16)}</a>` : ''}
        <a class="cell" href="https://www.themoviedb.org/${type}/${tmdbId}" target="_blank" rel="noopener"><span class="cell__icon">${icon('external', 18)}</span><span class="cell__main cell__title">TMDB öffnen</span>${icon('external', 16)}</a>
      </div>
      <p class="hint" style="margin-top:10px">Daten von TMDB. Gespeichert wird erst, wenn du den Titel zur Sammlung oder Wunschliste hinzufügst.</p></div>
    </div>
  </div>`);
  hydrateImages(root);
  const offs = [
    on(root, 'click', '[data-action=wish]', () => openTmdbAddSheet(type, tmdbId, { preset: { target: 'wish' } })),
    on(root, 'click', '[data-action=add]', () => openTmdbAddSheet(type, tmdbId, { preset: { target: 'collection' } })),
  ];
  return () => offs.forEach(fn => fn());
}
