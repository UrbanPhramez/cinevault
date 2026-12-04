// Personenprofil (Schauspieler, Regie, Filmmusik, Produktion …)
import { html, render as paint, on, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, avatar, cover, workItem, notice, empty, toast, hydrateImages } from '../ui/components.js';
import { state, idx, findWorkByTmdb, commit } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { CREW_GROUPS, groupOfJob } from '../core/model.js';
import { fmtDateLong } from '../core/util.js';
import * as tmdb from '../services/tmdb.js';
import { loadPerson } from '../services/enrich.js';
import { wikipediaUrl } from '../services/links.js';
import { renderRoute } from '../app.js';

const loading = new Set();
let showAllFilmo = false;
let lastPerson = null;
let roleFilter = null;     // 'director' | 'composer' | 'cast' | …
let mediaFilter = 'movie'; // 'movie' | 'tv'

const FILMO_GROUPS = [
  { key: 'director', label: 'Regie', noun: 'als Regisseur/in' },
  { key: 'composer', label: 'Filmmusik', noun: 'mit Filmmusik von dieser Person' },
  { key: 'writer', label: 'Drehbuch', noun: 'als Autor/in' },
  { key: 'cast', label: 'Schauspiel', noun: 'als Darsteller/in' },
  { key: 'producer', label: 'Produktion', noun: 'als Produzent/in' },
  { key: 'exec', label: 'Executive Producer', noun: 'als Executive Producer' },
  { key: 'camera', label: 'Kamera', noun: 'an der Kamera' },
  { key: 'editor', label: 'Schnitt', noun: 'im Schnitt' },
];
const KNOWN_FOR = { Directing: 'director', Sound: 'composer', Writing: 'writer', Acting: 'cast', Production: 'producer', Camera: 'camera', Editing: 'editor' };

function age(b, d) {
  if (!b) return null;
  const end = d ? new Date(d) : new Date();
  const s = new Date(b);
  let a = end.getFullYear() - s.getFullYear();
  if (end < new Date(end.getFullYear(), s.getMonth(), s.getDate())) a--;
  return a;
}

export function render(root, { id }, query = {}) {
  const p = state.persons.get(id);
  const navKey = `${id}|${query.role || ''}`;
  if (lastPerson !== navKey) { showAllFilmo = false; lastPerson = navKey; roleFilter = query.role || null; mediaFilter = 'movie'; }
  if (!p && /^p_\d+$/.test(id)) {
    // Person außerhalb der Sammlung (aus einer Filmografie oder Film-Vorschau): Profil von TMDB laden
    if (tmdb.hasKey() && navigator.onLine) {
      if (!loading.has(id)) { loading.add(id); loadPerson(id).catch(e => toast(e.message, { tone: 'err' })).finally(() => { loading.delete(id); if (location.hash.startsWith(`#/person/${id}`)) renderRoute({ keepScroll: true }); }); }
      paint(root, html`${topbar({ back: true, solid: true })}<div class="loading" style="margin-top:40px"><span class="spinner"></span>Lade Profil von TMDB …</div>`);
    } else paint(root, html`${topbar({ back: true, solid: true })}<div style="padding:20px">${notice({ iconName: tmdb.hasKey() ? 'offline' : 'key', body: tmdb.hasKey() ? 'Offline – dieses Profil kann gerade nicht geladen werden.' : 'Für Profile außerhalb deiner Sammlung wird ein TMDB-Schlüssel benötigt.' })}</div>`);
    return;
  }
  if (!p) { paint(root, html`${topbar({ back: true, solid: true })}${empty({ iconName: 'user', title: 'Person nicht gefunden' })}`); return; }
  const credits = idx.creditsByPerson.get(id) || [];
  const byWork = new Map();
  for (const c of credits) {
    if (!byWork.has(c.workId)) byWork.set(c.workId, []);
    byWork.get(c.workId).push(c);
  }
  const roles = new Set();
  for (const c of credits) {
    if (c.kind === 'cast') roles.add('Schauspiel');
    else { const g = CREW_GROUPS.find(x => x.key === groupOfJob(c.job)); if (g) roles.add(g.label); }
  }
  const works = [...byWork.keys()].map(wid => state.works.get(wid)).filter(Boolean).sort((a, b) => (b.year || 0) - (a.year || 0));
  const owned = works.filter(w => ownership(w.id).owned);
  const other = works.filter(w => !ownership(w.id).owned);
  const roleOf = wid => byWork.get(wid).map(c => (c.kind === 'cast' ? (c.character ? `als ${c.character}` : 'Darsteller') : CREW_GROUPS.find(g => g.key === groupOfJob(c.job))?.label || c.job)).filter((v, i, a) => a.indexOf(v) === i).join(', ');
  const canFetch = p.tmdbId && tmdb.hasKey();
  const needsFetch = canFetch && (!p.fetchedAt || (p.filmography?.length && !p.filmography[0].groups));
  if (needsFetch && navigator.onLine && !loading.has(id)) {
    loading.add(id);
    loadPerson(id).catch(e => toast(e.message, { tone: 'err' })).finally(() => { loading.delete(id); if (location.hash.startsWith(`#/person/${id}`)) renderRoute({ keepScroll: true }); });
  }
  const filmo = (p.filmography || []).filter(f => f.groups);
  const counts = FILMO_GROUPS.map(g => ({ ...g, n: filmo.filter(f => f.groups.includes(g.key)).length })).filter(g => g.n);
  if (!roleFilter || !counts.some(g => g.key === roleFilter)) {
    const k = KNOWN_FOR[p.knownFor];
    roleFilter = counts.some(g => g.key === k) ? k : (counts.slice().sort((a, b) => b.n - a.n)[0]?.key || null);
  }
  const ofRole = filmo.filter(f => f.groups.includes(roleFilter));
  const movies = ofRole.filter(f => f.tmdbType === 'movie'), shows = ofRole.filter(f => f.tmdbType === 'tv');
  if (mediaFilter === 'movie' && !movies.length) mediaFilter = 'tv';
  if (mediaFilter === 'tv' && !shows.length) mediaFilter = 'movie';
  const list = mediaFilter === 'tv' ? shows : movies;
  const filmoShown = showAllFilmo ? list : list.slice(0, 40);
  const roleInfo = FILMO_GROUPS.find(g => g.key === roleFilter);
  const inColl = list.filter(f => { const l = findWorkByTmdb(f.tmdbType, f.tmdbId); return l && ownership(l.id).owned; }).length;
  const thisYear = new Date().getFullYear();
  const rolesFor = f => (roleFilter === 'cast' ? f.roles.filter(r => r.startsWith('als ') || r === 'Darsteller') : f.roles.filter(r => !r.startsWith('als ') && r !== 'Darsteller'));
  const a = age(p.birthday, p.deathday);

  paint(root, html`
    ${topbar({ title: p.name, back: true })}
    <div class="person-head">
      <div style="font-size:34px">${avatar(p, 'h632')}</div>
      <div>
        <h1 class="t-display">${p.name}</h1>
        <div class="tags" style="margin-top:10px">${[...roles].map(r => html`<span class="tag ${r === 'Filmmusik' || r === 'Regie' ? 'tag-gold' : ''}">${r}</span>`)}</div>
        <div class="t-caption" style="margin-top:10px">${owned.length} ${owned.length === 1 ? 'Titel' : 'Titel'} in deiner Sammlung</div>
        <a class="btn btn-sm btn-ghost" style="margin-top:10px" href="${wikipediaUrl({ wikidataId: p.wikidataId, name: p.name })}" target="_blank" rel="noopener">${icon('wiki', 16)}Wikipedia</a>
      </div>
    </div>

    ${p.birthday || p.placeOfBirth ? html`<div class="section" style="margin-top:22px"><dl class="kv">
      ${p.birthday ? html`<dt>Geboren</dt><dd>${fmtDateLong(p.birthday)}${!p.deathday && a != null ? ` (${a} Jahre)` : ''}</dd>` : ''}
      ${p.deathday ? html`<dt>Gestorben</dt><dd>${fmtDateLong(p.deathday)}${a != null ? ` (${a} Jahre)` : ''}</dd>` : ''}
      ${p.placeOfBirth ? html`<dt>Geburtsort</dt><dd>${p.placeOfBirth}</dd>` : ''}
      ${p.knownFor ? html`<dt>Bekannt für</dt><dd>${{ Acting: 'Schauspiel', Directing: 'Regie', Sound: 'Musik', Writing: 'Drehbuch', Production: 'Produktion', Camera: 'Kamera', Editing: 'Schnitt' }[p.knownFor] || p.knownFor}</dd>` : ''}
    </dl></div>` : ''}

    ${loading.has(id) ? html`<div class="loading"><span class="spinner"></span>Lade Profil von TMDB …</div>` : ''}
    ${!p.fetchedAt && !loading.has(id) && p.tmdbId ? html`<div class="section">${notice({ iconName: navigator.onLine ? 'info' : 'offline', body: !tmdb.hasKey() ? 'Für Biografie und Filmografie wird ein TMDB-Schlüssel benötigt.' : !navigator.onLine ? 'Biografie und vollständige Filmografie sind offline nicht verfügbar. Deine Filme mit dieser Person siehst du unten.' : 'Profil konnte nicht geladen werden.', actions: navigator.onLine && tmdb.hasKey() ? html`<button class="btn btn-sm" data-action="reload">Erneut laden</button>` : '' })}</div>` : ''}

    ${p.biography ? html`<div class="section"><div class="section-head"><h2>Biografie</h2></div><p class="overview clamped" data-action="bio" style="white-space:pre-line">${p.biography}</p>${p.bioLang === 'en' ? html`<p class="hint" style="margin-top:6px">Keine deutsche Biografie verfügbar – englischer Text von TMDB.</p>` : ''}</div>` : ''}

    ${owned.length ? html`<div class="section"><div class="section-head"><h2>In meiner Sammlung</h2><span class="t-caption">${owned.length}</span></div>
      <div class="rows">${owned.map(w => workItem(w, 'list', { extra: html`<div class="row__extra">${roleOf(w.id)}</div>` }))}</div>
    </div>` : ''}
    ${other.length ? html`<div class="section"><div class="section-head"><h2>Wunschliste & weitere Einträge</h2></div><div class="rows">${other.map(w => workItem(w, 'list', { extra: html`<div class="row__extra">${roleOf(w.id)}</div>` }))}</div></div>` : ''}

    ${counts.length ? html`<div class="section"><div class="section-head"><h2>Filmografie</h2><span class="external-badge">${icon('globe', 13)} TMDB</span></div>
      ${counts.length > 1 ? html`<div class="chips filmo-roles" style="margin-bottom:10px">${counts.map(g => html`<button class="chip" data-role-filter="${g.key}" aria-pressed="${String(g.key === roleFilter)}">${g.label} <span class="t-faint">${g.n}</span></button>`)}</div>` : ''}
      ${movies.length && shows.length ? html`<div class="chips" style="margin-bottom:10px"><button class="chip" data-media="movie" aria-pressed="${String(mediaFilter === 'movie')}">Filme <span class="t-faint">${movies.length}</span></button><button class="chip" data-media="tv" aria-pressed="${String(mediaFilter === 'tv')}">Serien <span class="t-faint">${shows.length}</span></button></div>` : ''}
      <p class="t-caption" style="margin-bottom:6px">${list.length} ${mediaFilter === 'tv' ? (list.length === 1 ? 'Serie' : 'Serien') : (list.length === 1 ? 'Film' : 'Filme')} ${roleInfo?.noun || ''} – vollständig, soweit bei TMDB erfasst${inColl ? ` · ${inColl} in deiner Sammlung` : ''}. Tippe auf einen Titel für alle Infos.</p>
      <div class="rows">${filmoShown.map(f => {
        const local = findWorkByTmdb(f.tmdbType, f.tmdbId);
        const o = local ? ownership(local.id) : null;
        const upcoming = !f.year || f.year > thisYear;
        const r = rolesFor(f);
        return html`<a class="row row--compact" href="${local ? `#/work/${local.id}` : `#/title/${f.tmdbType}/${f.tmdbId}`}">
          <div class="cover"><div class="cover-type"><div class="cover-type__title">${f.title}</div></div>${f.posterPath ? raw(`<img src="${tmdb.img(f.posterPath, 'w92')}" alt="" loading="lazy" crossorigin="anonymous" data-fade>`) : ''}</div>
          <div class="row__main"><div class="row__title">${f.title}</div><div class="row__sub">${[f.year || null, upcoming ? 'angekündigt' : null, f.documentary ? 'Doku' : null, roleFilter === 'cast' || r.length > 1 ? r.slice(0, 2).join(', ') : null].filter(Boolean).join(' · ')}</div>
            ${o ? html`<div class="row__sub"><span class="status ${o.tone}">${o.label}</span></div>` : ''}</div>
          <div class="row__end">${icon('chevronRight', 18)}</div>
        </a>`;
      })}</div>
      ${list.length > 40 && !showAllFilmo ? html`<button class="btn btn-ghost btn-block" style="margin-top:12px" data-action="all-filmo">Alle ${list.length} anzeigen</button>` : ''}
    </div>` : ''}

    <div class="section"><div class="group">
      <a class="cell" href="${wikipediaUrl({ wikidataId: p.wikidataId, name: p.name })}" target="_blank" rel="noopener"><span class="cell__icon">${icon('wiki', 18)}</span><span class="cell__main"><span class="cell__title">Wikipedia</span><div class="cell__sub">${p.wikidataId ? 'Deutscher Artikel, sonst englischer' : 'Suche nach dem Namen'}</div></span>${icon('external', 16)}</a>
      ${p.imdbId ? html`<a class="cell" href="https://www.imdb.com/name/${p.imdbId}/" target="_blank" rel="noopener"><span class="cell__icon">${icon('external', 18)}</span><span class="cell__main cell__title">IMDb öffnen</span></a>` : ''}
      ${p.tmdbId ? html`<a class="cell" href="https://www.themoviedb.org/person/${p.tmdbId}" target="_blank" rel="noopener"><span class="cell__icon">${icon('external', 18)}</span><span class="cell__main cell__title">TMDB öffnen</span></a>` : ''}
      ${canFetch && p.fetchedAt ? html`<button class="cell" data-action="reload"><span class="cell__icon">${icon('refresh', 18)}</span><span class="cell__main cell__title">Profil aktualisieren</span></button>` : ''}
    </div></div>
  `);
  hydrateImages(root);
  const offs = [
    on(root, 'click', '[data-action=bio]', (e, el) => el.classList.toggle('clamped')),
    on(root, 'click', '[data-action=all-filmo]', () => { showAllFilmo = true; paintAgain(); }),
    on(root, 'click', '[data-action=reload]', async () => { loading.add(id); paintAgain(); try { await loadPerson(id, { force: true }); } catch (e) { toast(e.message, { tone: 'err' }); } loading.delete(id); paintAgain(); }),
    on(root, 'click', '[data-role-filter]', (e, b) => { roleFilter = b.dataset.roleFilter; mediaFilter = 'movie'; showAllFilmo = false; paintAgain(); }),
    on(root, 'click', '[data-media]', (e, b) => { mediaFilter = b.dataset.media; showAllFilmo = false; paintAgain(); }),
  ];
  function paintAgain() { renderRoute({ keepScroll: true }); }
  return () => offs.forEach(f => f());
}
void cover; void commit;
