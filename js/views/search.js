// Suche & Bestandsprüfung – vollständig offline; optionale Online-Suche klar getrennt
import { html, render as paint, on, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, cover, formatBadges, avatar, empty, notice, hydrateImages, pageHead, statusPill, formatPills } from '../ui/components.js';
import { countryName } from '../core/util.js';
import { FORMATS } from '../core/model.js';
import { idx } from '../core/repo.js';
import { searchWorks, searchPersons, findByEan } from '../core/search.js';
import { ownership } from '../core/status.js';
import { state, settings, setSetting } from '../core/repo.js';
import { WORK_TYPES } from '../core/model.js';
import { fmtNumber, isValidEan, fmtRuntime } from '../core/util.js';
import * as tmdb from '../services/tmdb.js';
import { openTmdbAddSheet, openScannerSheet, openEanResultSheet } from './add.js';
import { imdbRating } from '../core/repo.js';
import { go } from '../app.js';

export const keepOnChange = true;
let lastQuery = '';
let online = { query: null, results: [], loading: false, error: null };
let rootRef = null;

const EXAMPLES = ['Hans Zimmer', 'Der Patriot', 'Harry Potter', '1995', 'Leonardo DiCaprio', 'John Williams'];

function resultRow(r) {
  const w = r.work, o = ownership(w.id);
  const imdb = imdbRating(w.id)?.value;
  const statusText = o.owned ? `Im Bestand · ${o.formats.map(f => FORMATS[f].label).join(' + ')}` : o.label;
  return html`<a class="row" href="#/work/${w.id}">
    ${cover(w)}
    <div class="row__main">
      <div class="row__title">${w.title}</div>
      <div class="row__sub">${[w.year, r.matched || (w.originalTitle && w.originalTitle !== w.title ? w.originalTitle : null), WORK_TYPES[w.type] !== 'Spielfilm' ? WORK_TYPES[w.type] : null].filter(Boolean).join(' · ')}${imdb != null ? html`<span class="dot-sep"></span><span><span style="color:var(--gold)">★</span> ${fmtNumber(imdb, 1)}</span>` : ''}</div>
      <div class="row__sub"><span class="status ${o.tone}" style="font-weight:500">${statusText}</span>${o.upgradeWanted ? html`<span class="pill pill-gold" style="height:20px;font-size:11px">4K-Upgrade gewünscht</span>` : ''}</div>
    </div>
    <div class="row__end">${icon('arrowRight', 18)}</div>
  </a>`;
}

function heroMatch(w) {
  const o = ownership(w.id);
  const eds = o.ownedEditions.length;
  const meta = [w.year, (w.countries || []).slice(0, 1).map(c => countryName(c) === 'Vereinigte Staaten' ? 'USA' : countryName(c))[0], (w.genres || [])[0] || w.category].filter(Boolean).join(' · ');
  const tone = o.owned ? 'card-green' : o.key === 'wish' || o.key === 'ordered' ? 'card-gold' : '';
  const title = o.owned ? 'Bereits im Bestand' : o.key === 'ordered' ? 'Bestellt' : o.key === 'wish' ? 'Auf deiner Wunschliste' : 'Nicht im Bestand';
  const sub = o.owned ? `${o.formats.map(f => FORMATS[f].label).join(' + ')} · ${eds} ${eds === 1 ? 'Edition' : 'Editionen'}${o.upgradeWanted ? ' · 4K-Upgrade gewünscht' : ''}` : o.key === 'none' ? 'Bekannter Titel ohne Edition' : 'Noch nicht im Regal';
  return html`<div style="display:flex;flex-direction:column;align-items:center;margin-top:18px">
      <a href="#/work/${w.id}" style="width:min(46vw,190px)">${cover(w, { size: 'w500' })}</a>
    </div>
    <div style="margin-top:16px"><div class="t-title">${w.title}</div><div class="t-caption" style="margin-top:4px">${meta}</div></div>
    <a class="card-link ${tone}" href="#/work/${w.id}" style="margin-top:14px">${o.owned ? icon('check2', 22, 'i-lead') : o.key === 'none' ? icon('close', 22, 'i-lead') : icon('bookmark', 22, 'i-lead')}<span class="card-link__main"><span class="card-link__title">${title}</span><div class="card-link__sub">${sub}</div></span>${icon('arrowRight', 18, 'arrow')}</a>`;
}

function onlineSection(q) {
  if (!tmdb.hasKey()) {
    return html`<p class="hint" style="margin-top:10px">Online-Suche: Hinterlege einen kostenlosen TMDB-Schlüssel unter <a href="#/settings?s=api">Einstellungen</a>.</p>`;
  }
  if (online.query !== q) {
    return html`<button class="btn ${searchWorks(q, { limit: 1 }).length ? 'btn-ghost' : 'btn-primary'} btn-block" data-action="online" style="margin-top:14px">${icon('search', 18)}Online suchen</button>`;
  }
  if (online.loading) return html`<div class="loading"><span class="spinner"></span>Suche bei TMDB …</div>`;
  if (online.error) return notice({ tone: 'err', iconName: 'alert', body: online.error });
  if (!online.results.length) return html`<p class="t-muted t-small" style="margin-top:12px">Auch bei TMDB nichts gefunden.</p>`;
  return html`<div class="section" style="margin-top:22px">
    <div class="section-head"><h2 style="display:flex;align-items:center;gap:8px">${icon('globe', 18)} Online-Ergebnisse</h2><span class="external-badge">TMDB · nicht in deiner Sammlung</span></div>
    <div class="result-external rows">${online.results.map(c => {
      const local = state.works.get(([...state.works.values()].find(w => w.tmdbKey === `${c.tmdbType}:${c.tmdbId}`) || {}).id);
      return html`<button class="row row--detailed" style="width:100%;text-align:left" data-tmdb="${c.tmdbType}:${c.tmdbId}">
        <div class="cover"><div class="cover-type"><div class="cover-type__title">${c.title}</div><div class="cover-type__year">${c.year || ''}</div></div>${c.posterPath ? raw(`<img src="${tmdb.img(c.posterPath, 'w185')}" alt="" loading="lazy" crossorigin="anonymous" data-fade>`) : ''}</div>
        <div class="row__main"><div class="row__title">${c.title}</div>
          <div class="row__sub">${[c.year, c.originalTitle !== c.title ? c.originalTitle : null, c.tmdbType === 'tv' ? 'Serie' : 'Film'].filter(Boolean).join(' · ')}</div>
          <div class="row__sub" style="margin-top:4px">${local ? html`<span class="status ${ownership(local.id).tone}">${ownership(local.id).label}</span>` : html`<span class="status muted">Nicht im Bestand</span>`}</div></div>
        <div class="row__end">${icon('plus', 20)}</div></button>`;
    })}</div></div>`;
}

function results(q) {
  const qt = q.trim();
  if (!qt) {
    const recent = settings.recentSearches || [];
    return html`
      ${recent.length ? html`<div class="section" style="margin-top:22px"><div class="section-head"><h2>Zuletzt gesucht</h2><button class="link" data-action="clear-recent">Löschen</button></div><div class="chips">${recent.map(s => html`<button class="chip" data-q="${s}">${icon('history', 15)}${s}</button>`)}</div></div>` : ''}
      <div class="section" style="margin-top:22px"><div class="t-label" style="margin-bottom:10px">Beispiele</div><div class="chips">${EXAMPLES.map(s => html`<button class="chip" data-q="${s}">${s}</button>`)}</div></div>
      <p class="hint" style="margin-top:22px">Durchsucht offline: deutsche und Originaltitel, alternative Titel, Schauspieler und Rollen, Regie, Filmmusik, Produktion, Drehbuch, Kamera, Jahr, Land, Genre, Filmreihen, EAN/UPC und deine Notizen. Tippfehler und Umlaute werden toleriert.</p>`;
  }
  const digits = qt.replace(/[\s-]/g, '');
  const eanHits = /^\d{8,14}$/.test(digits) ? findByEan(digits) : [];
  const works = searchWorks(qt, { limit: 150 });
  const persons = searchPersons(qt, { limit: 10 });
  const top = works[0];
  const strong = !!top && !top.partial && (top.score >= 40 || works.length === 1 || top.score > 2 * works[1].score);
  return html`
    ${eanHits.length ? html`<div style="margin-top:16px">${notice({ tone: 'ok', iconName: 'barcode', title: `EAN ${digits} gehört zu deiner Sammlung`, body: '' })}</div>` : /^\d{8,14}$/.test(digits) && isValidEan(digits) ? html`<div style="margin-top:16px">${notice({ iconName: 'barcode', title: `EAN ${digits} ist in deiner Sammlung nicht hinterlegt`, body: 'Das heißt nicht zwingend, dass du den Film nicht besitzt – vielleicht ist bei deiner Edition kein Barcode erfasst. Suche zusätzlich nach dem Titel.', actions: html`<button class="btn btn-sm" data-action="ean-options" data-ean="${digits}">Optionen</button>` })}</div>` : ''}
    ${strong && !persons.length ? heroMatch(top.work) : ''}
    ${persons.length ? html`<div style="margin-top:20px"><div class="t-caption" style="margin-bottom:8px">${persons.length === 1 ? 'Person gefunden' : 'Personen gefunden'}</div>
      ${persons.slice(0, 4).map(p => html`<a class="card-link" href="#/person/${p.person.id}"><span style="width:38px;flex:none;font-size:13px">${avatar(p.person)}</span><span class="card-link__main"><span class="card-link__title">${p.person.name}</span><div class="card-link__sub">${p.roles.slice(0, 2).join(', ')} · ${p.count} ${p.count === 1 ? 'Titel' : 'Titel'} im Bestand</div></span>${icon('arrowRight', 18, 'arrow')}</a>`)}</div>` : ''}
    <div class="section" style="margin-top:24px">
      ${works.length ? (strong && !persons.length && works.length === 1 ? '' : html`<div class="section-head"><h2>${strong && !persons.length ? 'Weitere Treffer' : 'Filme aus deiner Sammlung'}</h2><span class="t-caption">${fmtNumber(works.length)}</span></div><div class="rows">${(strong && !persons.length ? works.slice(1) : works).map(resultRow)}</div>`)
        : html`<div class="card-block"><div class="card-link__title">Kein Treffer im lokalen Bestand</div><div class="card-link__sub">„${qt}“ ist nicht in deiner Sammlung. Online nach Film und Edition suchen.</div></div>`}
      ${onlineSection(qt)}
    </div>`;
}

function update() {
  const box = rootRef?.querySelector('#search-results');
  if (!box) return;
  paint(box, results(lastQuery));
  hydrateImages(box);
  const clear = rootRef.querySelector('[data-action=clear]');
  if (clear) clear.hidden = !lastQuery;
}

function remember(q) {
  const s = q.trim();
  if (s.length < 2) return;
  const list = [s, ...(settings.recentSearches || []).filter(x => x.toLowerCase() !== s.toLowerCase())].slice(0, 8);
  setSetting('recentSearches', list, { silent: true });
}

async function runOnline(q) {
  online = { query: q, results: [], loading: true, error: null };
  update();
  try { online.results = (await tmdb.searchMulti(q)).slice(0, 15); }
  catch (e) { online.error = e.message; }
  online.loading = false;
  if (lastQuery.trim() === q) update();
}

export function onData() { update(); }

export function render(root, params, query) {
  rootRef = root;
  if (query.q != null) lastQuery = query.q;
  paint(root, html`
    ${topbar({ title: 'Schon im Regal?' })}
    ${pageHead({ eyebrow: 'Bestandsprüfung', title: 'Schon im Regal?' })}
    <form class="input-search" role="search" onsubmit="return false" style="color:var(--gold)">
      ${icon('search', 18)}
      <input id="search-input" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Titel, Person, Jahr, EAN …" value="${lastQuery}" aria-label="Sammlung durchsuchen">
      <button type="button" class="icon-btn" style="width:32px;height:32px" data-action="clear" aria-label="Eingabe löschen" ${raw(lastQuery ? '' : 'hidden')}>${icon('close', 16)}</button>
    </form>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px">
      <span class="pill pill-ok">Lokal verfügbar · offline</span>
      <button type="button" class="icon-btn" style="color:var(--gold)" data-action="scan" aria-label="Barcode scannen">${icon('scan', 22)}</button>
    </div>
    <div id="search-results"></div>
  `);
  update();
  const input = root.querySelector('#search-input');
  let t;
  const offs = [
    on(root, 'input', '#search-input', () => {
      clearTimeout(t);
      t = setTimeout(() => { lastQuery = input.value; update(); }, 50);
    }),
    on(root, 'keydown', '#search-input', e => { if (e.key === 'Enter') { input.blur(); remember(input.value); } }),
    on(root, 'click', '[data-q]', (e, b) => { lastQuery = b.dataset.q; input.value = lastQuery; update(); remember(lastQuery); }),
    on(root, 'click', '[data-action=clear]', () => { lastQuery = ''; input.value = ''; update(); input.focus(); }),
    on(root, 'click', '[data-action=clear-recent]', async () => { await setSetting('recentSearches', [], { silent: true }); update(); }),
    on(root, 'click', '[data-action=online]', () => { remember(lastQuery); runOnline(lastQuery.trim()); }),
    on(root, 'click', '[data-tmdb]', (e, b) => { const [type, id] = b.dataset.tmdb.split(':'); openTmdbAddSheet(type, +id); }),
    on(root, 'click', 'a.row, a.person, a.status-lg', () => remember(lastQuery)),
    on(root, 'click', '[data-action=ean-options]', (e, b) => openEanResultSheet(b.dataset.ean)),
    on(root, 'click', '[data-action=scan]', () => openScannerSheet(code => {
      lastQuery = code; input.value = code; update();
      const hits = findByEan(code);
      if (hits.length === 1 && hits[0].workId) go(`/work/${hits[0].workId}`);
    })),
  ];
  return () => { clearTimeout(t); offs.forEach(f => f()); rootRef = null; };
}
void fmtRuntime;
