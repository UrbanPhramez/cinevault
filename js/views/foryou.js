// „Für dich“: Geschmacksprofil, Vorschläge von TMDB, passende ungesehene Titel aus dem eigenen Regal
import { html, render as paint, on, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, pageHead, cover, notice, toast, hydrateImages } from '../ui/components.js';
import { settings, state, idx } from '../core/repo.js';
import { uid, nowISO, fmtDate, fmtNumber } from '../core/util.js';
import * as tmdb from '../services/tmdb.js';
import { buildProfile, shelfSuggestions, loadRecommendations, dismiss } from '../services/recommend.js';
import { createWorkFromTmdb } from '../services/enrich.js';
import { openTmdbAddSheet } from './add.js';
import { renderRoute } from '../app.js';

export const keepOnChange = true;
let loading = null;
let progress = null;
let rootRef = null;

function chips(list, fmt = x => x.label) {
  return list.length ? html`<div class="chips">${list.map(x => html`<span class="pill">${fmt(x)}</span>`)}</div>` : html`<span class="t-faint t-small">noch zu wenig Daten</span>`;
}

function recCard(c) {
  return html`<div class="card-block rec-card" style="display:grid;grid-template-columns:76px 1fr;gap:14px;margin-bottom:10px">
    <button class="icon-btn rec-card__dismiss" data-dismiss="${c.key}" aria-label="Nicht interessiert" title="Nicht interessiert">${icon('close', 16)}</button>
    <button data-open="${c.key}" style="text-align:left"><div class="cover" style="font-size:9px"><div class="cover-type"><div class="cover-type__title">${c.title}</div></div>${c.posterPath ? raw(`<img src="${tmdb.img(c.posterPath, 'w185')}" alt="" loading="lazy" crossorigin="anonymous" data-fade>`) : ''}</div></button>
    <div style="min-width:0">
      <button data-open="${c.key}" style="text-align:left;display:block"><div class="t-head">${c.title}</div>
      <div class="t-caption" style="margin-top:2px">${[c.year, c.tmdbType === 'tv' ? 'Serie' : null, c.genres.slice(0, 2).join(', '), c.votes >= 50 ? `TMDB ${fmtNumber(c.vote, 1)}` : null].filter(Boolean).join(' · ')}</div></button>
      <div class="t-small" style="margin-top:8px;color:var(--gold-2)">${c.why.join(' · ')}</div>
      <div class="btn-row" style="margin-top:10px">
        <button class="btn btn-sm btn-gold" data-wish="${c.key}">${icon('heart', 15)}Wunschliste</button>
        <button class="btn btn-sm btn-ghost" data-add="${c.key}">${icon('plus', 15)}Besitze ich</button>
      </div>
    </div>
  </div>`;
}

function draw(root) {
  const P = buildProfile();
  const known = new Set([...state.works.values()].filter(w => (idx.editionsByWork.get(w.id) || []).length || idx.wishByWork.get(w.id)).map(w => w.tmdbKey).filter(Boolean));
  const recs = (settings.recs?.items || []).filter(c => !known.has(c.key));
  const shelf = shelfSuggestions(P, 8);
  const hasTmdb = tmdb.hasKey();
  const genresOrCats = P.top.genres.length ? P.top.genres : P.top.categories;
  paint(root, html`
    ${topbar({ title: 'Für dich', back: true })}
    ${pageHead({ eyebrow: 'Dein Geschmack', title: 'Für dich', sub: `Berechnet aus ${fmtNumber(P.works.length)} Titeln · ${fmtNumber(P.rated)} eigene Bewertungen · ${fmtNumber(P.favorites)} Favoriten` })}

    <div class="card-block">
      <div class="t-label" style="margin-bottom:8px">${P.top.genres.length ? 'Genres' : 'Kategorien deiner Liste'}</div>${chips(genresOrCats.slice(0, 6))}
      <div class="t-label" style="margin:14px 0 8px">Jahrzehnte</div>${chips(P.top.decades)}
      ${P.top.directors.length ? html`<div class="t-label" style="margin:14px 0 8px">Regie</div>${chips(P.top.directors, x => `${x.label} · ${x.count}`)}` : ''}
      ${P.top.composers.length ? html`<div class="t-label" style="margin:14px 0 8px">Filmmusik</div>${chips(P.top.composers, x => `${x.label} · ${x.count}`)}` : ''}
      ${P.top.actors.length ? html`<div class="t-label" style="margin:14px 0 8px">Schauspiel</div>${chips(P.top.actors.slice(0, 6), x => `${x.label} · ${x.count}`)}` : ''}
      <p class="hint" style="margin-top:14px">${P.rated < 10 ? 'Tipp: Je mehr Filme du bewertest, als gesehen oder Favorit markierst, desto genauer werden die Vorschläge. Schwach bewertete Filme zählen als Abneigung.' : 'Eigene Bewertungen, Favoriten und Sichtungen fließen gewichtet ein; schwach bewertete Filme zählen als Abneigung.'}</p>
    </div>

    <div class="section">
      <div class="section-head"><h2>Neue Vorschläge</h2>${recs.length && !loading ? html`<button class="link" data-action="load">${icon('refresh', 15)} Aktualisieren</button>` : ''}</div>
      ${!hasTmdb ? notice({ iconName: 'key', title: 'TMDB-Schlüssel erforderlich', body: 'Für Vorschläge außerhalb deiner Sammlung nutzt CINEVAULT die kostenlosen Empfehlungen von TMDB.', actions: html`<a class="btn btn-sm btn-gold" href="#/settings?s=api">Einrichten</a>` })
        : loading ? html`<div class="card-block"><div class="t-small">Suche passende Filme … ${progress ? `${progress.done}/${progress.total}` : ''}</div><div class="progress" style="margin-top:10px"><span style="width:${progress ? (progress.done / progress.total) * 100 : 5}%"></span></div><div class="t-caption" style="margin-top:6px">${progress?.label || ''}</div></div>`
        : !recs.length ? html`<div class="card-block"><p class="t-small t-muted">Vorschläge werden nur auf deinen Wunsch geladen (ca. 25 Anfragen an TMDB). Bereits vorhandene und gewünschte Titel werden ausgeschlossen.</p><button class="btn btn-primary btn-block" style="margin-top:12px" data-action="load">${icon('sparkle', 18)}Vorschläge laden</button></div>`
        : html`<p class="t-caption" style="margin:-4px 0 12px">Stand ${fmtDate(settings.recs.at)} · ${recs.length} Titel</p>${recs.map(recCard)}`}
    </div>

    ${shelf.length ? html`<div class="section"><div class="section-head"><h2>Aus deinem Regal</h2><span class="t-caption">ungesehen & passend</span></div>
      <div class="rows">${shelf.map(({ w, why }) => html`<a class="row" href="#/work/${w.id}">${cover(w)}<div class="row__main"><div class="row__title">${w.title}</div><div class="row__sub">${[w.year, ...(why.length ? why : [(w.genres || [])[0] || w.category])].filter(Boolean).join(' · ')}</div></div><div class="row__end">${icon('arrowRight', 18)}</div></a>`)}</div></div>` : ''}
    <p class="legal" style="margin-top:22px">Vorschläge: Empfehlungsdaten von The Movie Database (TMDB), gewichtet nach deinem lokalen Profil. Es werden keine persönlichen Daten übertragen – nur die TMDB-Kennungen deiner Lieblingstitel.</p>
  `);
  hydrateImages(root);
}

export function onData() { if (rootRef) draw(rootRef); }

async function load() {
  if (loading) return;
  if (!navigator.onLine) { toast('Keine Internetverbindung.', { tone: 'warn' }); return; }
  loading = true; progress = null; onData();
  try {
    const r = await loadRecommendations({ onProgress: (done, total, label) => { progress = { done, total, label }; onData(); } });
    if (r.reason === 'noseeds') toast('Noch keine abgeglichenen Titel – bitte zuerst „Metadaten ergänzen“.', { tone: 'warn', duration: 5000 });
  } catch (e) { toast(e.message, { tone: 'err' }); }
  loading = false; onData();
}

export function render(root) {
  rootRef = root;
  draw(root);
  const find = key => (settings.recs?.items || []).find(i => i.key === key);
  const offs = [
    on(root, 'click', '[data-action=load]', () => load()),
    on(root, 'click', '[data-open]', (e, b) => { const c = find(b.dataset.open); if (c) openTmdbAddSheet(c.tmdbType, c.tmdbId); }),
    on(root, 'click', '[data-add]', (e, b) => { const c = find(b.dataset.add); if (c) openTmdbAddSheet(c.tmdbType, c.tmdbId); }),
    on(root, 'click', '[data-dismiss]', async (e, b) => { await dismiss(b.dataset.dismiss); onData(); toast('Wird nicht mehr vorgeschlagen.'); }),
    on(root, 'click', '[data-wish]', async (e, b) => {
      const c = find(b.dataset.wish); if (!c) return;
      b.disabled = true;
      try {
        await createWorkFromTmdb(c.tmdbType, c.tmdbId, w => [{ store: 'wishlist', put: { id: uid('wl'), workId: w.id, format: 'uhd', editionWish: '', priority: 2, targetPrice: null, notes: '', shopUrl: '', status: 'wanted', seasons: [], createdAt: nowISO(), updatedAt: nowISO() } }]);
        await dismiss(c.key);
        toast(`„${c.title}“ steht auf der Wunschliste.`, { check: true });
        onData();
      } catch (err) { toast(err.message, { tone: 'err' }); b.disabled = false; }
    }),
  ];
  return () => { offs.forEach(f => f()); rootRef = null; };
}
void renderRoute;
