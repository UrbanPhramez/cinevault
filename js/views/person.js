// Personenprofil (Schauspieler, Regie, Filmmusik, Produktion …)
import { html, render as paint, on, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, avatar, cover, workItem, notice, empty, toast, hydrateImages } from '../ui/components.js';
import { state, idx, findWorkByTmdb, commit } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { CREW_GROUPS, groupOfJob } from '../core/model.js';
import { fmtDateLong, uid, nowISO } from '../core/util.js';
import * as tmdb from '../services/tmdb.js';
import { loadPerson, createWorkFromTmdb } from '../services/enrich.js';
import { openTmdbAddSheet } from './add.js';
import { wikipediaUrl } from '../services/links.js';
import { renderRoute } from '../app.js';

const loading = new Set();
let showAllFilmo = false;
let lastPerson = null;

function age(b, d) {
  if (!b) return null;
  const end = d ? new Date(d) : new Date();
  const s = new Date(b);
  let a = end.getFullYear() - s.getFullYear();
  if (end < new Date(end.getFullYear(), s.getMonth(), s.getDate())) a--;
  return a;
}

export function render(root, { id }) {
  const p = state.persons.get(id);
  if (lastPerson !== id) { showAllFilmo = false; lastPerson = id; }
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
  const needsFetch = canFetch && !p.fetchedAt;
  if (needsFetch && navigator.onLine && !loading.has(id)) {
    loading.add(id);
    loadPerson(id).catch(e => toast(e.message, { tone: 'err' })).finally(() => loading.delete(id));
  }
  const filmo = (p.filmography || []);
  const filmoShown = showAllFilmo ? filmo : filmo.slice(0, 30);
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

    <div class="section"><div class="section-head"><h2>In meiner Sammlung</h2><span class="t-caption">${owned.length}</span></div>
      ${owned.length ? html`<div class="rows">${owned.map(w => workItem(w, 'list', { extra: html`<div class="row__extra">${roleOf(w.id)}</div>` }))}</div>` : html`<p class="t-muted t-small">Kein Titel mit dieser Person im Bestand.</p>`}
    </div>
    ${other.length ? html`<div class="section"><div class="section-head"><h2>Wunschliste & weitere Einträge</h2></div><div class="rows">${other.map(w => workItem(w, 'list', { extra: html`<div class="row__extra">${roleOf(w.id)}</div>` }))}</div></div>` : ''}

    ${filmo.length ? html`<div class="section"><div class="section-head"><h2>Weitere Filmografie</h2><span class="external-badge">${icon('globe', 13)} TMDB</span></div>
      <div class="rows">${filmoShown.map(f => {
        const local = findWorkByTmdb(f.tmdbType, f.tmdbId);
        const o = local ? ownership(local.id) : null;
        return html`<div class="row row--compact">
          <div class="cover"><div class="cover-type"><div class="cover-type__title">${f.title}</div></div>${f.posterPath ? raw(`<img src="${tmdb.img(f.posterPath, 'w92')}" alt="" loading="lazy" crossorigin="anonymous" data-fade>`) : ''}</div>
          <div class="row__main"><div class="row__title">${f.title}</div><div class="row__sub">${[f.year, f.tmdbType === 'tv' ? 'Serie' : null, f.roles.slice(0, 2).join(', ')].filter(Boolean).join(' · ')}</div>
            ${o ? html`<div class="row__sub"><span class="status ${o.tone}">${o.label}</span></div>` : ''}</div>
          <div class="row__end">${local ? html`<a class="icon-btn" href="#/work/${local.id}" aria-label="Öffnen">${icon('chevronRight', 18)}</a>`
            : html`<button class="icon-btn" data-wish="${f.tmdbType}:${f.tmdbId}" aria-label="Auf die Wunschliste">${icon('bookmark', 19)}</button><button class="icon-btn" data-add="${f.tmdbType}:${f.tmdbId}" aria-label="Zur Sammlung">${icon('plus', 20)}</button>`}</div>
        </div>`;
      })}</div>
      ${filmo.length > 30 && !showAllFilmo ? html`<button class="btn btn-ghost btn-block" style="margin-top:12px" data-action="all-filmo">Alle ${filmo.length} Einträge anzeigen</button>` : ''}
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
    on(root, 'click', '[data-add]', (e, b) => { const [t, tid] = b.dataset.add.split(':'); openTmdbAddSheet(t, +tid); }),
    on(root, 'click', '[data-wish]', async (e, b) => {
      const [t, tid] = b.dataset.wish.split(':');
      b.disabled = true;
      try {
        const { work } = await createWorkFromTmdb(t, +tid, w => [{ store: 'wishlist', put: { id: uid('wl'), workId: w.id, format: 'uhd', editionWish: '', priority: 2, targetPrice: null, notes: '', status: 'wanted', seasons: [], createdAt: nowISO(), updatedAt: nowISO() } }]);
        toast(`„${work.title}“ auf die Wunschliste gesetzt.`, { check: true });
      } catch (err) { toast(err.message, { tone: 'err' }); b.disabled = false; }
    }),
  ];
  function paintAgain() { renderRoute({ keepScroll: true }); }
  return () => offs.forEach(f => f());
}
void cover; void commit;
