// Sammlung: Cover-Raster, kompakte und detaillierte Liste; Sortierung, kombinierbare Filter, Export
import { html, render as paint, on, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, workItem, empty, openSheet, segmented, bindSegmented, hydrateImages, toast, pageHead, cover, formatBadge } from '../ui/components.js';
import { searchWorks, findByEan } from '../core/search.js';
import { state } from '../core/repo.js';
import { openEanResultSheet } from './add.js';
import { purchaseList } from '../services/purchases.js';
import { pref, setPref } from '../core/prefs.js';
import { SORTS, emptyFilters, activeFilterCount, baseWorks, applyFilters, sortWorks, filterOptions } from '../core/query.js';
import { FORMATS, WORK_TYPES } from '../core/model.js';
import { fmtNumber, countryName, debounce, isValidEan } from '../core/util.js';
import { exportCsv, exportTxt } from '../services/backup.js';
import { renderRoute } from '../app.js';
import { openFindToEdit } from './finder.js';

let filters = emptyFilters();
let collQuery = '';
let lastQueryKey = null;
const PAGE = 90;

const FORMAT_CHIPS = Object.entries(FORMATS).map(([k, v]) => [k, v.label]);
const TYPE_CHIPS = Object.entries(WORK_TYPES);
const GROUP_CHIPS = [['franchise', 'Filmreihen'], ['boxset', 'Boxsets']];
const EDITION_CHIPS = [['special', 'Sondereditionen'], ['steelbook', 'Steelbooks'], ['mediabook', 'Mediabooks'], ['extended', 'Extended Editions'], ['directors', "Director's Cuts"]];
const STATE_CHIPS = [['owned', 'Im Bestand'], ['ordered', 'Bestellt'], ['wish', 'Wunschliste'], ['upgrade', 'Upgrade gewünscht']];

function applyQuery(q) {
  const key = JSON.stringify(q);
  if (key === lastQueryKey) return;
  lastQueryKey = key;
  if (!Object.keys(q).length) return;
  filters = emptyFilters();
  if (q.fmt) filters.formats = [q.fmt];
  if (q.type) filters.types = q.type === 'series' ? ['series', 'miniseries'] : q.type === 'movie' ? ['movie', 'documentary'] : [q.type];
  if (q.watched) filters.watched = q.watched;
  if (q.state) filters.states = [q.state];
  if (q.genre) filters.genre = q.genre;
  if (q.group) filters.groups = [q.group];
  if (q.sort) { setPref('sortBy', q.sort, { silent: true }); setPref('sortDir', q.sort === 'added' ? 'desc' : 'asc', { silent: true }); }
}

function chipLabels() {
  const out = [];
  const lbl = (arr, list) => arr.forEach(v => out.push({ key: `${list}:${v}`, label: Object.fromEntries({ formats: FORMAT_CHIPS, types: TYPE_CHIPS, groups: GROUP_CHIPS, editions: EDITION_CHIPS, states: STATE_CHIPS }[list])[v] }));
  lbl(filters.formats, 'formats'); lbl(filters.types, 'types'); lbl(filters.groups, 'groups'); lbl(filters.editions, 'editions'); lbl(filters.states, 'states');
  if (filters.genre) out.push({ key: 'genre', label: filters.genre });
  if (filters.category) out.push({ key: 'category', label: filters.category });
  if (filters.decade) out.push({ key: 'decade', label: `${filters.decade}er` });
  if (filters.year) out.push({ key: 'year', label: String(filters.year) });
  if (filters.country) out.push({ key: 'country', label: countryName(filters.country) });
  if (filters.actor) out.push({ key: 'actor', label: filters.actor.name });
  if (filters.director) out.push({ key: 'director', label: `Regie: ${filters.director.name}` });
  if (filters.composer) out.push({ key: 'composer', label: `Musik: ${filters.composer.name}` });
  if (filters.imdbMin !== '') out.push({ key: 'imdbMin', label: `IMDb ≥ ${filters.imdbMin}` });
  if (filters.ownMin !== '') out.push({ key: 'ownMin', label: `Meine ≥ ${filters.ownMin}` });
  if (filters.watched) out.push({ key: 'watched', label: filters.watched === 'yes' ? 'Gesehen' : 'Ungesehen' });
  return out;
}

function removeFilter(key) {
  const [list, v] = key.split(':');
  if (v !== undefined) filters[list] = filters[list].filter(x => x !== v);
  else filters[list] = ['actor', 'director', 'composer'].includes(list) ? null : '';
}

/**
 * Bei einer Suche: Reihenfolge nach Relevanz (bester Treffer zuerst, z. B. Titel beginnt mit der Eingabe).
 * Schwache Nebentreffer (Tippfehler-Toleranz, ähnliche Namen) fallen weg, sobald es klare Treffer gibt.
 */
export function currentSelection() {
  let list = applyFilters(baseWorks(filters), filters);
  if (!collQuery.trim()) return sortWorks(list, pref('sortBy'), pref('sortDir'));
  const ean = eanQuery();
  if (ean) { const ids = worksForEan(ean); return list.filter(w => ids.has(w.id)); }
  const allowed = new Set(list.map(w => w.id));
  const res = searchWorks(collQuery, { limit: 5000 }).filter(r => !r.partial && allowed.has(r.work.id));
  const top = res[0]?.score || 0;
  return res.filter(r => r.score >= top * 0.55).map(r => r.work);
}
/** Eingetippte Barcode-Nummer (8–14 Ziffern, gültige Prüfziffer)? */
const eanQuery = () => { const d = collQuery.replace(/[\s-]/g, ''); return /^\d{8,14}$/.test(d) && isValidEan(d) ? d : null; };
function worksForEan(ean) {
  const ids = new Set();
  for (const h of findByEan(ean)) {
    if (h.workId) ids.add(h.workId);
    if (h.boxSetId) for (const e of state.editions.values()) if (e.boxSetId === h.boxSetId) ids.add(e.workId);
  }
  return ids;
}
const eanEmpty = ean => `<div class="panel" style="margin:20px 0;text-align:center"><p style="margin-bottom:12px">Die Barcode-Nummer <strong>${ean}</strong> ist noch keinem Titel deiner Sammlung zugeordnet.</p><button class="btn btn-primary" data-action="ean-find">Produkt finden und zuordnen</button></div>`;
/** Ansicht „Käufe“: alle Käufe nach Monat, mit Datum, Händler, Preis, Bestellnummer und Summen. */
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const eur = v => (v == null ? '' : `${v.toFixed(2).replace('.', ',')} €`);
const dmy = iso => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');
function purchasesView(works) {
  const { items, missing } = purchaseList(new Set(works.map(w => w.id)));
  const total = items.reduce((s, x) => s + (x.price || 0), 0);
  const priced = items.filter(x => x.price != null);
  const groups = [];
  for (const it of items) {
    const key = it.date ? it.date.slice(0, 7) : 'ohne';
    let g = groups.find(x => x.key === key);
    if (!g) groups.push((g = { key, label: it.date ? `${MONTHS[+it.date.slice(5, 7) - 1]} ${it.date.slice(0, 4)}` : 'Ohne Kaufdatum', list: [], sum: 0 }));
    g.list.push(it); g.sum += it.price || 0;
  }
  return html`
    <div class="purchase-summary">
      <div><div class="purchase-summary__n">${fmtNumber(items.length)}</div><div class="t-caption">Käufe</div></div>
      <div><div class="purchase-summary__n gold">${eur(total) || '0,00 €'}</div><div class="t-caption">ausgegeben</div></div>
      <div><div class="purchase-summary__n">${priced.length ? eur(total / priced.length) : '–'}</div><div class="t-caption">im Schnitt</div></div>
    </div>
    ${items.length ? groups.map(g => html`<div class="purchase-month"><span>${g.label}</span><span>${g.list.length} ${g.list.length === 1 ? 'Kauf' : 'Käufe'} · ${eur(g.sum)}</span></div>
      <div class="rows">${g.list.map(it => html`<a class="row purchase-item" href="${it.href}">
        ${it.work ? cover(it.work) : html`<div class="cover"></div>`}
        <div class="row__main">
          <div class="row__title">${it.title}</div>
          <div class="row__sub">${[it.date ? dmy(it.date) : null, it.shop || null].filter(Boolean).join(' · ')}</div>
          <div class="row__sub">${formatBadge(it.format)}${it.label ? html` <span>${it.label}</span>` : ''}${it.kind === 'box' ? html` <span class="t-faint">Boxset · ${it.works.length} Titel</span>` : ''}${it.used ? html` <span class="t-faint">${it.used}</span>` : ''}</div>
          ${it.orderNumber || it.invoiceNumber ? html`<div class="row__extra">${[it.orderNumber && `Bestellung ${it.orderNumber}`, it.invoiceNumber && `Rechnung ${it.invoiceNumber}`].filter(Boolean).join(' · ')}</div>` : ''}
        </div>
        <div class="row__end purchase-item__price">${eur(it.price)}</div>
      </a>`)}</div>`)
      : html`<p class="t-muted" style="padding:24px 0;text-align:center">Noch keine Käufe erfasst. Über <strong>+ → Käufe importieren</strong> trägst du Rechnungen ein.</p>`}
    ${missing ? html`<p class="hint" style="margin-top:18px">${fmtNumber(missing)} ${missing === 1 ? 'Edition hat' : 'Editionen haben'} noch keine Kaufangaben.</p>` : ''}`;
}

const sortLabel = () => (pref('collectionView') === 'purchases' ? 'Nach Kaufdatum' : collQuery.trim() ? 'Relevanz' : `${SORTS[pref('sortBy')]} ${pref('sortDir') === 'asc' ? '↑' : '↓'}`);

export function render(root, params, query) {
  applyQuery(query);
  const view = pref('collectionView');
  const list = currentSelection();
  const n = activeFilterCount(filters);
  const chips = chipLabels();
  let shown = Math.min(PAGE, list.length);
  const item = w => workItem(w, view);

  const moviesLabel = list.length === 1 ? '1 Titel' : `${fmtNumber(list.length)} Titel`;
  paint(root, html`
    ${topbar({ title: 'Sammlung' })}
    ${pageHead({ eyebrow: 'Dein Archiv', title: 'Sammlung', plus: true, end: html`<button class="round-btn" data-action="find-edit" aria-label="Erfassten Film per Foto oder Barcode bearbeiten">${icon('camera', 18)}</button><button class="round-btn" data-action="export" aria-label="Auswahl exportieren">${icon('share', 18)}</button>` })}
    <label class="input-search">${icon('search', 18)}<input type="search" id="coll-q" placeholder="Titel, Person, Jahr, EAN …" value="${collQuery}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"><button type="button" class="icon-btn" style="width:32px;height:32px" data-action="clear-q" aria-label="Eingabe löschen" ${raw(collQuery ? '' : 'hidden')}>${icon('close', 16)}</button></label>
    <div class="filterbar" style="margin-top:14px">
      <div class="chips-scroll">
        <button class="chip${!n && !collQuery ? ' on' : ''}" data-action="reset">Alle ${fmtNumber(baseWorks(emptyFilters()).length)}</button>
        ${chips.map(c => html`<button class="chip on" data-remove="${c.key}" aria-label="Filter ${c.label} entfernen">${c.label}${icon('close', 13)}</button>`)}
        ${!filters.formats.includes('uhd') ? html`<button class="chip" data-quick="formats:uhd">4K UHD</button>` : ''}
        ${!filters.formats.includes('bluray') ? html`<button class="chip" data-quick="formats:bluray">Blu-ray</button>` : ''}
        ${!filters.watched ? html`<button class="chip" data-quick="watched:no">Ungesehen</button>` : ''}
        ${!filters.types.length ? html`<button class="chip" data-quick="types:series">Serien</button>` : ''}
        <button class="chip${n ? ' on' : ''}" data-action="filter">${icon('filter', 15)}Filter${n ? ` · ${n}` : ''}</button>
      </div>
    </div>
    <div class="toolbar">
      <span class="count-line" id="coll-count">${moviesLabel}</span>
      <div style="display:flex;align-items:center;gap:6px">
        <button class="link" data-action="sort" id="coll-sort" style="color:var(--text-2);font-weight:400;font-size:13px">${sortLabel()}</button>
        <div style="width:160px">${segmented('view', [{ value: 'grid', icon: 'grid', aria: 'Cover-Raster' }, { value: 'compact', icon: 'list', aria: 'Kompakte Liste' }, { value: 'detailed', icon: 'rows', aria: 'Detaillierte Liste' }, { value: 'purchases', icon: 'cart', aria: 'Käufe' }], view)}</div>
      </div>
    </div>
    <div id="coll-list">${view === 'purchases' ? purchasesView(list) : !list.length && eanQuery() ? raw(eanEmpty(eanQuery())) : list.length ? html`<div id="items" class="${view === 'grid' ? 'grid' : 'rows'}">${list.slice(0, shown).map(item)}</div><div class="more-sentinel"></div>`
      : empty({ iconName: 'filter', title: n || collQuery ? 'Keine Treffer' : 'Noch keine Filme', text: n || collQuery ? 'Für diese Auswahl gibt es keine Titel in deiner Sammlung.' : 'Füge deinen ersten Film hinzu.', action: n || collQuery ? html`<button class="btn" data-action="reset">Alles anzeigen</button>` : html`<button class="btn btn-primary" data-add-menu="">${icon('plus', 18)}Hinzufügen</button>` })}</div>
  `);

  // Nachladen beim Scrollen (performant auch bei mehreren Tausend Titeln)
  const sentinel = root.querySelector('.more-sentinel');
  let io = null;
  if (sentinel && shown < list.length) {
    io = new IntersectionObserver(entries => {
      if (!entries[0].isIntersecting) return;
      const next = list.slice(shown, shown + PAGE);
      shown += next.length;
      root.querySelector('#items').insertAdjacentHTML('beforeend', next.map(w => item(w).toString()).join(''));
      if (shown >= list.length) io.disconnect();
    }, { rootMargin: '900px' });
    io.observe(sentinel);
  }

  const rerender = () => renderRoute({ keepScroll: true });
  const offs = [
    bindSegmented(root, async (_, v) => {
      const go = async () => { await setPref('collectionView', v, { silent: true }); rerender(); };
      if (document.startViewTransition && pref('motion') !== 'off') document.startViewTransition(go); else go();
    }),
    on(root, 'click', '[data-remove]', (e, b) => { removeFilter(b.dataset.remove); rerender(); }),
    on(root, 'click', '[data-quick]', (e, b) => {
      const [k, v] = b.dataset.quick.split(':');
      if (k === 'watched') filters.watched = v;
      else if (k === 'types' && v === 'series') filters.types = ['series', 'miniseries'];
      else filters[k] = [v];
      rerender();
    }),
    on(root, 'click', '[data-action=reset]', () => { filters = emptyFilters(); collQuery = ''; rerender(); }),
    on(root, 'click', '[data-action=find-edit]', () => openFindToEdit('photo')),
    on(root, 'click', '[data-action=clear-q]', () => { collQuery = ''; rerender(); setTimeout(() => root.querySelector('#coll-q')?.focus(), 30); }),
    on(root, 'input', '#coll-q', e => { const x = root.querySelector('[data-action=clear-q]'); if (x) x.hidden = !e.target.value; }),
    on(root, 'input', '#coll-q', debounce(e => {
      collQuery = e.target.value;
      const l = currentSelection();
      const box = root.querySelector('#coll-list');
      if (view === 'purchases') { box.innerHTML = purchasesView(l).toString(); root.querySelector('#coll-count').textContent = `${fmtNumber(l.length)} Titel`; return; }
      box.innerHTML = l.length ? `<div id="items" class="${view === 'grid' ? 'grid' : 'rows'}">${l.slice(0, 150).map(w => item(w).toString()).join('')}</div>` : eanQuery() ? eanEmpty(eanQuery()) : '<p class="t-muted" style="padding:30px 0;text-align:center">Keine Treffer in deiner Sammlung.</p>';
      root.querySelector('#coll-count').textContent = `${fmtNumber(l.length)} Titel`;
      root.querySelector('#coll-sort').textContent = sortLabel();
      root.querySelector('[data-action=reset]')?.classList.toggle('on', !activeFilterCount(filters) && !collQuery.trim());
    }, 90)),
    on(root, 'click', '[data-action=filter]', () => openFilterSheet(rerender)),
    on(root, 'click', '[data-action=ean-find]', () => { const e = eanQuery(); if (e) openEanResultSheet(e); }),
    on(root, 'click', '[data-action=sort]', () => openSortSheet(rerender)),
    on(root, 'click', '[data-action=export]', () => openExportSheet(list)),
  ];
  return () => { io?.disconnect(); offs.forEach(f => f()); };
}

function chipGroup(title, list, opts) {
  return html`<div class="group-title t-label">${title}</div><div class="chips">${opts.map(([v, l]) => html`<button type="button" class="chip" data-list="${list}" data-v="${v}" aria-pressed="${String(filters[list].includes(v))}">${l}</button>`)}</div>`;
}

function openFilterSheet(onDone) {
  const opts = filterOptions(baseWorks({ ...emptyFilters(), states: ['wish'] }));
  const sel = (name, label, values, current, fmt = v => v) => html`<div class="field"><label for="f-${name}">${label}</label><select class="input" id="f-${name}" name="${name}"><option value="">Alle</option>${values.map(v => { const val = typeof v === 'object' ? v.code : v; return html`<option value="${val}" ${raw(String(current) === String(val) ? 'selected' : '')}>${fmt(v)}</option>`; })}</select></div>`;
  const personInput = (name, label, list, cur) => html`<div class="field"><label for="f-${name}">${label}</label><input class="input" id="f-${name}" name="${name}" list="dl-${name}" placeholder="Name eingeben" value="${cur?.name || ''}" autocomplete="off"><datalist id="dl-${name}">${list.map(p => html`<option value="${p.name}"></option>`)}</datalist></div>`;
  openSheet({
    title: 'Filter', full: true, primary: { label: 'Anwenden', onClick: ({ el }) => {
      const form = el.querySelector('form');
      for (const k of ['genre', 'category', 'decade', 'year', 'country', 'imdbMin', 'ownMin', 'watched']) filters[k] = form.elements[k].value;
      for (const [k, list] of [['actor', opts.actors], ['director', opts.directors], ['composer', opts.composers]]) {
        const v = form.elements[k].value.trim();
        filters[k] = v ? list.find(p => p.name.toLowerCase() === v.toLowerCase()) || null : null;
        if (v && !filters[k]) toast(`„${v}“ wurde in deiner Sammlung nicht gefunden.`, { tone: 'warn' });
      }
      onDone();
    } },
    content: html`<form onsubmit="return false">
      ${chipGroup('Format', 'formats', FORMAT_CHIPS)}
      ${chipGroup('Art', 'types', TYPE_CHIPS)}
      ${chipGroup('Gruppen', 'groups', GROUP_CHIPS)}
      ${chipGroup('Besitzstatus', 'states', STATE_CHIPS)}
      ${chipGroup('Editionen', 'editions', EDITION_CHIPS)}
      <div class="group-title t-label">Gesehen</div>
      <select class="input" name="watched"><option value="">Alle</option><option value="yes" ${raw(filters.watched === 'yes' ? 'selected' : '')}>Gesehen</option><option value="no" ${raw(filters.watched === 'no' ? 'selected' : '')}>Ungesehen</option></select>
      <div class="group-title t-label">Inhalt</div>
      <div class="field-row">${sel('genre', 'Genre', opts.genres, filters.genre)}${sel('category', 'Kategorie (Liste)', opts.categories, filters.category)}</div>
      <div class="field-row">${sel('decade', 'Jahrzehnt', opts.decades, filters.decade, d => `${d}er`)}${sel('year', 'Erscheinungsjahr', opts.years, filters.year)}</div>
      ${sel('country', 'Produktionsland', opts.countries, filters.country, c => c.name)}
      <div class="group-title t-label">Personen</div>
      ${personInput('actor', 'Schauspieler', opts.actors, filters.actor)}
      ${personInput('director', 'Regisseur', opts.directors, filters.director)}
      ${personInput('composer', 'Filmkomponist', opts.composers, filters.composer)}
      ${!opts.actors.length ? html`<p class="hint" style="margin-top:8px">Personen stehen nach dem Metadatenabgleich mit TMDB zur Verfügung.</p>` : ''}
      <div class="group-title t-label">Bewertung</div>
      <div class="field-row">
        <div class="field"><label>IMDb mindestens</label><select class="input" name="imdbMin"><option value="">Alle</option>${[5, 6, 6.5, 7, 7.5, 8, 8.5].map(v => html`<option value="${v}" ${raw(String(filters.imdbMin) === String(v) ? 'selected' : '')}>${String(v).replace('.', ',')}</option>`)}</select></div>
        <div class="field"><label>Eigene mindestens</label><select class="input" name="ownMin"><option value="">Alle</option>${[5, 6, 7, 8, 9, 10].map(v => html`<option value="${v}" ${raw(String(filters.ownMin) === String(v) ? 'selected' : '')}>${v}</option>`)}</select></div>
      </div>
      <button type="button" class="btn btn-ghost btn-block" style="margin-top:24px" data-action="clear">Alle Filter zurücksetzen</button>
    </form>`,
    onMount(el, close) {
      on(el, 'click', '[data-list]', (e, b) => {
        const list = b.dataset.list, v = b.dataset.v;
        const on_ = b.getAttribute('aria-pressed') !== 'true';
        b.setAttribute('aria-pressed', String(on_));
        filters[list] = on_ ? [...filters[list], v] : filters[list].filter(x => x !== v);
      });
      on(el, 'click', '[data-action=clear]', () => { filters = emptyFilters(); close(); onDone(); });
    },
  });
}

function openSortSheet(onDone) {
  openSheet({
    title: 'Sortieren',
    content: html`<div style="margin:6px 0 14px">${segmented('dir', [{ value: 'asc', label: 'Aufsteigend' }, { value: 'desc', label: 'Absteigend' }], pref('sortDir'))}</div>
      <div class="group">${Object.entries(SORTS).map(([k, l]) => html`<button class="cell cell--plain" data-sort="${k}"><span class="cell__main cell__title">${l}</span>${pref('sortBy') === k ? html`<span class="t-gold">${icon('check', 20)}</span>` : ''}</button>`)}</div>`,
    onMount(el, close) {
      bindSegmented(el, async (_, v) => { await setPref('sortDir', v, { silent: true }); onDone(); });
      on(el, 'click', '[data-sort]', async (e, b) => {
        const k = b.dataset.sort;
        await setPref('sortBy', k, { silent: true });
        if (['imdb', 'personal', 'added', 'purchase'].includes(k)) await setPref('sortDir', 'desc', { silent: true });
        else if (['title', 'originalTitle', 'director', 'composer', 'genre', 'country', 'format'].includes(k)) await setPref('sortDir', 'asc', { silent: true });
        close(); onDone();
      });
    },
  });
}

function openExportSheet(list) {
  openSheet({
    title: 'Auswahl exportieren',
    content: html`<p class="t-muted t-small" style="margin-bottom:14px">${fmtNumber(list.length)} Titel der aktuellen Ansicht (mit allen aktiven Filtern).</p>
      <div class="group">
        <button class="cell" data-exp="csv"><span class="cell__icon">${icon('download', 18)}</span><span class="cell__main"><span class="cell__title">CSV (Tabellenkalkulation)</span><div class="cell__sub">Eine Zeile pro physischer Edition</div></span></button>
        <button class="cell" data-exp="txt"><span class="cell__icon">${icon('download', 18)}</span><span class="cell__main"><span class="cell__title">TXT (Sammlungsliste)</span><div class="cell__sub">Gleiches Format wie deine ursprüngliche Liste</div></span></button>
      </div>`,
    onMount(el, close) {
      on(el, 'click', '[data-exp]', async (e, b) => {
        const r = b.dataset.exp === 'csv' ? await exportCsv(list, 'auswahl') : await exportTxt(list, 'auswahl');
        if (r !== 'aborted') { toast('Export erstellt.'); close(); }
      });
    },
  });
}

export function setFilters(f) { filters = { ...emptyFilters(), ...f }; lastQueryKey = null; }
void hydrateImages;
