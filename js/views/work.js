// Filmdetailseite
import { html, render as paint, on, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, cover, tmdbImg, formatBadges, avatar, statusLine, openSheet, toast, confirmDialog, notice, empty, hydrateImages, statusPill, formatPills, portrait, ratingStars } from '../ui/components.js';
import { state, idx, commit, touchWork, personalRating, setPersonalRating, addWatch, deleteWatch, imdbRating, ratingOf } from '../core/repo.js';
import { ownership, seasonStatus } from '../core/status.js';
import { CREW_JOBS, WORK_TYPES, FORMATS, EDITION_TYPES, CREW_GROUPS, groupOfJob, editionTitle, seasonsLabel, UPGRADE_STATUS, UHD_AVAILABILITY, isSeriesType } from '../core/model.js';
import { fmtRuntime, fmtNumber, fmtDate, fmtDateLong, countryName, languageName, fmtMoney, todayISO, uid, nowISO, fmtWatchDate } from '../core/util.js';
import * as tmdb from '../services/tmdb.js';
import { purchaseInfo } from '../services/purchases.js';
import * as omdb from '../services/omdb.js';
import { applyMatch, refreshRatings } from '../services/enrich.js';
import { openEditionEditor } from './edition-editor.js';
import { openWorkEditor } from './work-editor.js';
import { openWishEditor } from './wishlist.js';
import { wikipediaUrl } from '../services/links.js';
import { shopButtons, aiButton } from '../ui/components.js';
import { renderRoute } from '../app.js';

let expandOverview = false;
let editHandled = null;

function crewBlock(workId) {
  const credits = (idx.creditsByWork.get(workId) || []).filter(c => c.kind === 'crew');
  const groups = Object.fromEntries(CREW_GROUPS.map(g => [g.key, []]));
  for (const c of credits) {
    const g = groupOfJob(c.job);
    if (g && !groups[g].some(x => x.personId === c.personId)) groups[g].push(c);
  }
  const card = (g, key) => html`<div class="crew-card${key ? ' key' : ''}"><div class="t-label">${g.key === 'director' ? icon('film', 14) : g.key === 'composer' ? icon('music', 14) : ''}${g.label}</div>
    ${groups[g.key].length ? groups[g.key].slice(0, 8).map(c => html`<a href="#/person/${c.personId}?role=${g.key}">${c.name}</a>`) : html`<span class="t-faint t-small">nicht erfasst</span>`}
    ${groups[g.key].length > 8 ? html`<span class="t-caption">+${groups[g.key].length - 8} weitere</span>` : ''}</div>`;
  const others = CREW_GROUPS.filter(g => !['director', 'composer'].includes(g.key) && groups[g.key].length);
  return html`<div class="crew">${card(CREW_GROUPS[0], true)}${card(CREW_GROUPS[1], true)}${others.map(g => card(g, false))}</div>
    <button class="link" data-action="full-cast" style="margin-top:10px">${icon('wiki', 16)} Alle Mitwirkenden mit Wikipedia-Links</button>`;
}

/** Kaufangaben deutlich: Datum, Händler, Preis, Bestell- und Rechnungsnummer. */
function purchaseBlock(inv, box) {
  const p = purchaseInfo(inv);
  if (!p) return html`<div class="purchase-box purchase-box--empty">${icon('cart', 16)}<span>Keine Kaufangaben – über „Edition bearbeiten“ oder <strong>+ → Käufe importieren</strong> eintragen.</span></div>`;
  return html`<div class="purchase-box">
    <div class="purchase-box__head"><span class="t-label">${box ? 'Gekauft als Boxset' : 'Gekauft'}</span>${p.price != null ? html`<span class="purchase-box__price">${fmtMoney(p.price)}</span>` : ''}</div>
    <div class="purchase-box__main">${p.date ? html`am <strong>${fmtDate(p.date)}</strong>` : 'Datum unbekannt'}${p.shop ? html` bei <strong>${p.shop}</strong>` : ''}${p.used ? html` · ${p.used}` : ''}</div>
    ${p.orderNumber || p.invoiceNumber ? html`<div class="purchase-box__meta">${[p.orderNumber && `Bestellung ${p.orderNumber}`, p.invoiceNumber && `Rechnung ${p.invoiceNumber}${p.invoiceDate ? ` vom ${fmtDate(p.invoiceDate)}` : ''}`].filter(Boolean).join(' · ')}</div>` : ''}
  </div>`;
}

function editionsBlock(w) {
  const eds = idx.editionsByWork.get(w.id) || [];
  if (!eds.length) return html`<p class="t-muted t-small">Keine physische Edition erfasst.</p>`;
  const lastSeen = w.personal?.lastWatched;
  return eds.slice().sort((a, b) => FORMATS[a.format].order - FORMATS[b.format].order || ((a.seasons || [])[0] || 0) - ((b.seasons || [])[0] || 0) || (a.createdAt || '').localeCompare(b.createdAt || '')).map(e => {
    const box = e.boxSetId ? state.boxsets.get(e.boxSetId) : null;
    const inv = box ? idx.inventoryByBoxSet.get(box.id) : idx.inventoryByEdition.get(e.id);
    const tech = [e.hdr10 && 'HDR10', e.hdr10plus && 'HDR10+', e.dolbyVision && 'Dolby Vision', e.atmos && 'Dolby Atmos', e.dtsx && 'DTS:X'].filter(Boolean);
    const rows = [
      ['Status', inv?.status === 'ordered' ? 'Bestellt' : 'Im Bestand'],
      e.seasons?.length ? ['Inhalt', seasonsLabel(e.seasons)] : null,
      box ? ['Boxset', box.title] : null,
      inv?.location ? ['Aufbewahrung', inv.location] : null,
      ['Gesehen', w.personal?.watched ? (lastSeen ? `Zuletzt ${fmtWatchDate(lastSeen)}` : 'Ja') : 'Noch nicht gesehen'],
      tech.length ? ['Bild & Ton', tech.join(' · ')] : null,
      e.ean ? ['EAN', e.ean] : null,
    ].filter(Boolean);
    return html`<button class="card-block" data-edition="${e.id}" style="display:block;width:100%;text-align:left;margin-bottom:10px">
      <div style="display:flex;gap:14px;align-items:flex-start">
        <div style="flex:1;min-width:0">
          <div class="pills">${formatPills([e.format])}${(e.types || []).filter(t => !['standard', 'complete'].includes(t)).slice(0, 2).map(t => html`<span class="pill">${EDITION_TYPES[t]}</span>`)}</div>
          <div class="t-head" style="margin:10px 0 10px">${editionTitle(e)}</div>
          <dl class="kv-rows">${rows.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl>
          ${purchaseBlock(inv, box)}
        </div>
        ${e.coverImageId ? html`<div style="width:64px;flex:none"><div class="cover"><img data-user-img="${e.coverImageId}" alt="Coverfoto" data-fade></div></div>` : ''}
      </div>
    </button>`;
  });
}

function seasonsBlock(w) {
  const s = seasonStatus(w.id);
  if (!s) return '';
  if (!s.known.length) {
    return html`<div class="section">${sectionTitle('Staffeln')}
      ${s.owned.length ? html`<div class="seasons">${s.owned.map(n => html`<div class="season"><div class="season__n">Staffel ${n}</div>${formatBadges([...(s.formatBySeason[n] || [])])}</div>`)}</div>` : ''}
      <p class="hint" style="margin-top:10px">${s.owned.length ? '' : 'Für diese Serie sind noch keine einzelnen Staffeln erfasst. '}Die Gesamtzahl der Staffeln ist noch unbekannt – sie wird beim TMDB-Abgleich ergänzt. Fehlende Staffeln werden nie automatisch als vorhanden markiert.</p></div>`;
  }
  return html`<div class="section"><div class="section-head"><h2>Staffeln</h2><span class="t-caption">${s.owned.filter(n => s.known.some(k => k.number === n)).length} von ${s.known.length} vorhanden${s.complete ? ' · vollständig' : ''}</span></div>
    <div class="seasons">${s.known.map(k => {
      const has = s.owned.includes(k.number);
      return html`<div class="season${has ? '' : ' missing'}"><div class="season__n">Staffel ${k.number}</div><div class="season__sub">${k.episodeCount ? `${k.episodeCount} Folgen` : ''}${k.airDate ? ` · ${k.airDate.slice(0, 4)}` : ''}</div>${has ? formatBadges([...(s.formatBySeason[k.number] || [])]) : html`<div class="season__sub" style="margin-top:6px">fehlt</div>`}</div>`;
    })}</div>
    ${s.missing.length ? html`<button class="btn btn-sm btn-gold" style="margin-top:12px" data-action="wish-seasons">${icon('bookmark', 16)}Fehlende Staffeln auf die Wunschliste</button>` : ''}
  </div>`;
}
const sectionTitle = t => html`<div class="section-head"><h2>${t}</h2></div>`;

function upgradeBlock(w) {
  const o = ownership(w.id);
  if (!o.blurayOnly && !w.upgrade?.status) return '';
  if (!o.blurayOnly && w.upgrade?.status !== 'done') return '';
  const st = w.upgrade?.status || '';
  return html`<div class="section"><div class="section-head"><h2>4K-Upgrade</h2>${st === 'done' ? html`<span class="tag tag-gold">abgeschlossen</span>` : ''}</div>
    ${o.blurayOnly ? html`<div class="panel">
      <div class="field"><label>Upgrade-Status</label><select class="input" data-upgrade="status"><option value="">Noch nicht entschieden</option>${Object.entries(UPGRADE_STATUS).filter(([k]) => k !== 'done').map(([k, v]) => html`<option value="${k}" ${raw(st === k ? 'selected' : '')}>${v}</option>`)}</select></div>
      <div class="field" style="margin-top:12px"><label>4K-UHD-Verfügbarkeit</label><select class="input" data-upgrade="availability">${Object.entries(UHD_AVAILABILITY).map(([k, v]) => html`<option value="${k}" ${raw((w.upgrade?.availability || 'unknown') === k ? 'selected' : '')}>${v}</option>`)}</select></div>
      <p class="hint" style="margin-top:8px">CINEVAULT behauptet nicht, dass eine 4K-Edition existiert. Bestätige die Verfügbarkeit erst, wenn du eine veröffentlichte 4K UHD kennst.</p>
    </div>` : ''}</div>`;
}

function franchiseBlock(w) {
  const cols = idx.collectionsByWork.get(w.id) || [];
  if (!cols.length) return '';
  return html`<div class="section">${sectionTitle('Filmreihe')}${cols.map(c => {
    const ownedCount = c.workIds.filter(id => ownership(id).owned).length;
    const known = c.parts?.length || null;
    return html`<a class="panel" href="#/collections/${c.id}" style="display:flex;gap:14px;align-items:center">
      <span class="cell__icon">${icon('stack', 18)}</span>
      <span style="flex:1;min-width:0"><span class="t-head" style="display:block">${c.name}</span>
      <span class="t-caption">${ownedCount} ${known ? `von ${known}` : ''} Filmen im Bestand${known ? '' : ' · Gesamtzahl nach TMDB-Abgleich'}</span></span>${icon('chevronRight', 18)}</a>`;
  })}</div>`;
}

function castBlock(w) {
  const cast = (idx.creditsByWork.get(w.id) || []).filter(c => c.kind === 'cast').sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (!cast.length) return '';
  return html`<div class="section"><div class="section-head"><h2>Besetzung</h2><button class="link" data-action="full-cast">Besetzung & Stab (${fmtNumber((idx.creditsByWork.get(w.id) || []).length)})</button></div>
    <div class="portraits">${cast.slice(0, 9).map(c => portrait(state.persons.get(c.personId) || { name: c.name }, c.character, `#/person/${c.personId}?role=cast`))}</div></div>`;
}

function detailsBlock(w) {
  const rows = [
    ['Originaltitel', w.originalTitle && w.originalTitle !== w.title ? w.originalTitle : null],
    ['Alternative Titel', (w.altTitles || []).length ? w.altTitles.join(' · ') : null],
    ['Originalsprache', w.originalLanguage ? languageName(w.originalLanguage) : null],
    ['Veröffentlichung', w.releaseDate ? fmtDateLong(w.releaseDate) : null],
    ['Produktionsländer', (w.countries || []).map(countryName).join(', ') || null],
    ['Produktionsfirmen', (w.companies || []).slice(0, 6).join(', ') || null],
    ['Kategorie', w.category],
    ['Schlagwörter', (w.keywords || []).slice(0, 12).join(', ') || null],
    ['Staffeln / Folgen', isSeriesType(w.type) && (w.seasonCount || w.episodeCount) ? `${w.seasonCount || '?'} / ${w.episodeCount || '?'}` : null],
    ['IMDb-ID', w.imdbId], ['TMDB-ID', w.tmdbId ? `${w.tmdbType === 'tv' ? 'TV' : 'Film'} ${w.tmdbId}` : null],
  ].filter(r => r[1]);
  if (!rows.length) return '';
  return html`<div class="section">${sectionTitle('Details')}<dl class="kv">${rows.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl></div>`;
}

function linksBlock(w) {
  const trailers = w.trailers || [];
  const links = [];
  if (w.imdbId) links.push(['IMDb öffnen', `https://www.imdb.com/title/${w.imdbId}/`, 'external']);
  if (w.tmdbId) links.push(['TMDB öffnen', `https://www.themoviedb.org/${w.tmdbType === 'tv' ? 'tv' : 'movie'}/${w.tmdbId}`, 'external']);
  links.push([w.wikidataId ? 'Wikipedia' : 'Wikipedia (Suche)', wikipediaUrl({ wikidataId: w.wikidataId, name: w.originalTitle && w.originalTitle !== w.title ? w.title : w.title, hint: w.year ? `${w.year} Film` : 'Film' }), 'wiki']);
  if (w.homepage) links.push(['Offizielle Website', w.homepage, 'globe']);
  return html`<div class="section">${sectionTitle('Links & Trailer')}
    <div class="group">
      ${trailers.map(t => html`<a class="cell" href="https://www.youtube.com/watch?v=${t.key}" target="_blank" rel="noopener"><span class="cell__icon">${icon('play', 18)}</span><span class="cell__main"><span class="cell__title t-clip" style="display:block">${t.name}</span><div class="cell__sub">${t.type === 'Teaser' ? 'Teaser' : 'Trailer'} · ${t.lang === 'de' ? 'Deutsch' : t.lang === 'en' ? 'Englisch' : (t.lang || '').toUpperCase()}${t.official ? ' · offiziell' : ''} · YouTube</div></span>${icon('external', 16)}</a>`)}
      ${links.map(([l, href, ic]) => html`<a class="cell" href="${href}" target="_blank" rel="noopener"><span class="cell__icon">${icon(ic, 18)}</span><span class="cell__main cell__title">${l}</span>${icon('external', 16)}</a>`)}
      ${!trailers.length && !links.length ? html`<div class="cell cell--plain"><span class="cell__main t-muted t-small">Keine Links verfügbar. Nach dem TMDB-Abgleich erscheinen hier IMDb, TMDB und Trailer.</span></div>` : ''}
    </div>
    ${!trailers.length && w.tmdbId ? html`<p class="hint" style="margin-top:8px">Für diesen Titel ist bei TMDB kein Trailer hinterlegt.</p>` : ''}
    ${trailers.length ? html`<p class="hint" style="margin-top:8px">Trailer öffnen sich extern (YouTube) und werden nie automatisch abgespielt.</p>` : ''}
  </div>`;
}

function watchBlock(w) {
  const hist = idx.watchByWork.get(w.id) || [];
  const review = w.personal?.review;
  return html`<div class="section"><div class="section-head"><h2>Sichtungen & Rezension</h2><button class="link" data-action="watch">${icon('plus', 16)}Sichtung</button></div>
    ${hist.length ? html`<div class="group">${hist.map(h => html`<div class="cell cell--plain"><span class="cell__main"><span class="cell__title">${h.date ? fmtWatchDate(h.date) : 'Gesehen (ohne Datum)'}</span>${h.note ? html`<div class="cell__sub">${h.note}</div>` : ''}</span><button class="icon-btn" data-del-watch="${h.id}" aria-label="Sichtung löschen">${icon('trash', 17)}</button></div>`)}</div>`
      : html`<p class="t-muted t-small">${w.personal?.watched ? 'Als gesehen markiert, aber ohne Datum.' : 'Noch keine Sichtung erfasst.'}</p>`}
    ${review ? html`<div class="panel" style="margin-top:12px"><div class="t-label" style="margin-bottom:6px">Meine Rezension</div><p style="white-space:pre-wrap;font-size:14.5px;line-height:1.55">${review}</p></div>` : ''}
  </div>`;
}

export function render(root, { id }, query = {}) {
  const w = state.works.get(id);
  if (!w) {
    paint(root, html`${topbar({ back: true, solid: true })}${empty({ iconName: 'film', title: 'Nicht gefunden', text: 'Dieser Eintrag existiert nicht mehr.', action: html`<a class="btn" href="#/collection">Zur Sammlung</a>` })}`);
    return;
  }
  const o = ownership(w.id);
  const imdb = imdbRating(w.id);
  const rt = ratingOf(w.id, 'rt'), mc = ratingOf(w.id, 'metacritic');
  const pr = personalRating(w.id);
  const trailer = (w.trailers || [])[0];
  const meta = [w.year, (w.countries || []).slice(0, 2).map(c => (c === 'US' ? 'USA' : c === 'GB' ? 'UK' : countryName(c))).join(', ') || null, w.runtime ? `${w.runtime} Min.` : null].filter(Boolean);
  const en = w.enrich?.status;
  const isTv = isSeriesType(w.type);
  paint(root, html`<div class="detail">
    ${topbar({ title: w.title, back: true, end: html`<button class="icon-btn glass${w.personal?.favorite ? ' on' : ''}" data-action="favorite" aria-label="Favorit" aria-pressed="${String(!!w.personal?.favorite)}">${icon('heart', 20)}</button><button class="icon-btn glass" data-action="edit" aria-label="Filmdaten bearbeiten">${icon('edit', 19)}</button>` })}
    <div class="backdrop-hero${w.backdropPath ? '' : ' empty-bg'}">${tmdbImg(w.backdropPath, 'w1280', '', { eager: true })}</div>
    <div class="detail__head">
      ${cover(w, { size: 'w500', eager: true })}
      <div style="min-width:0;padding-bottom:4px">
        ${w.type !== 'movie' ? html`<div class="page-head__eyebrow" style="margin-bottom:6px">${WORK_TYPES[w.type]}</div>` : ''}
        <h1 class="detail__title">${w.title}</h1>
        ${w.originalTitle && w.originalTitle !== w.title ? html`<div class="detail__orig">${w.originalTitle}</div>` : ''}
        <div class="detail__meta">${meta.join('  ·  ')}${w.fsk ? html`<span class="fsk">${w.fsk}</span>` : ''}</div>
        ${imdb?.value != null || rt?.value != null || mc?.value != null ? html`<div class="pills" style="margin-top:10px">
          ${imdb?.value != null ? html`<span class="pill pill-solid-gold" title="${imdb.votes ? fmtNumber(imdb.votes) + ' Stimmen' : ''}">IMDb ${fmtNumber(imdb.value, 1)}</span>` : ''}
          ${rt?.value != null ? html`<span class="pill" title="Rotten Tomatoes (Tomatometer)">RT ${rt.value} %</span>` : ''}
          ${mc?.value != null ? html`<span class="pill ${mc.value >= 61 ? 'pill-ok' : mc.value >= 40 ? 'pill-warn' : 'pill-bad'}" title="Metacritic (Metascore)">MC ${mc.value}</span>` : ''}
        </div>` : ''}
      </div>
    </div>
    <div class="detail__body">
      <div class="pills" style="margin-top:18px">${statusPill(o)}${formatPills(o.formats)}${o.upgradeWanted ? html`<span class="pill pill-gold">4K-Upgrade gewünscht</span>` : ''}${w.personal?.watched ? html`<span class="pill">Gesehen</span>` : ''}</div>
      ${(w.genres || []).length || w.category ? html`<div class="t-caption" style="margin-top:12px">${(w.genres || []).length ? w.genres.map((g, i) => html`${i ? ' / ' : ''}<a href="#/collection?genre=${encodeURIComponent(g)}">${g}</a>`) : w.category}</div>` : ''}

      ${en === 'ambiguous' || en === 'notfound' || en === 'error' ? html`<div style="margin-top:16px">${notice({ tone: 'warn', iconName: 'alert', title: en === 'ambiguous' ? 'Mehrere mögliche TMDB-Treffer' : en === 'error' ? 'Abgleich fehlgeschlagen' : 'Kein TMDB-Treffer gefunden', body: en === 'ambiguous' ? 'Wähle den richtigen Film aus, damit Cover und Daten übernommen werden.' : 'Du kannst den Film manuell suchen und verknüpfen.', actions: html`<button class="btn btn-sm btn-gold" data-action="link-tmdb">Zuordnen</button>` })}</div>` : ''}

      ${(idx.creditsByWork.get(w.id) || []).some(c => c.kind === 'crew') ? html`<div style="margin-top:18px">${crewBlock(w.id)}</div>` : ''}

      ${w.overview ? html`<div class="section" style="margin-top:24px">${sectionTitle('Handlung')}<p class="overview${expandOverview ? '' : ' clamped'}" data-action="expand">${w.overview}</p>${w.overviewLang === 'en' ? html`<p class="hint" style="margin-top:6px">Keine deutsche Inhaltsangabe verfügbar – englischer Text von TMDB.</p>` : ''}</div>` : ''}

      <div class="btn-row" style="margin-top:20px">
        ${trailer ? html`<a class="btn" href="https://www.youtube.com/watch?v=${trailer.key}" target="_blank" rel="noopener">${icon('play', 18)}Trailer</a>` : ''}
        ${w.imdbId ? html`<a class="btn" href="https://www.imdb.com/title/${w.imdbId}/" target="_blank" rel="noopener">IMDb öffnen</a>` : ''}
        ${o.wish || (o.blurayOnly && ['wanted', 'ordered'].includes(w.upgrade?.status)) ? '' : aiButton(w.id, { format: o.blurayOnly ? 'uhd' : null, size: 'md', label: 'Blu-ray oder 4K? KI fragen' })}
      </div>

      <div class="actions-bar" style="grid-template-columns:repeat(3,1fr)">
        <button class="action${w.personal?.watched ? ' on' : ''}" data-action="toggle-watched">${icon(w.personal?.watched ? 'eye' : 'eyeOff', 22)}${w.personal?.watched ? 'Gesehen' : 'Ungesehen'}</button>
        <button class="action${w.personal?.rewatch ? ' on' : ''}" data-action="rewatch">${icon('rewind', 22)}Erneut ansehen</button>
        <button class="action${o.wish ? ' on' : ''}" data-action="wish">${icon('bookmark', 22)}${o.wish ? 'Gewünscht' : 'Wunschliste'}</button>
      </div>

      ${o.wish || (o.blurayOnly && ['wanted', 'ordered'].includes(w.upgrade?.status)) ? html`<div class="section" style="margin-top:22px"><div class="section-head"><h2>Kaufen</h2><span class="t-caption">${o.wish ? `Wunsch: ${FORMATS[o.wish.format]?.label || ''}` : '4K-Upgrade'}</span></div>
        ${shopButtons(o.wish ? { workId: w.id, title: w.title, format: o.wish.format, editionWish: o.wish.editionWish, seasons: o.wish.seasons, shopUrl: o.wish.shopUrl, ean: o.wish.ean } : { workId: w.id, title: w.title, format: 'uhd' })}</div>` : ''}

      ${castBlock(w)}

      <div class="section"><div class="section-head"><h2>${(idx.editionsByWork.get(w.id) || []).length > 1 ? 'Meine Editionen' : 'Meine Edition'}</h2><button class="link" data-action="add-edition">${icon('plus', 16)}Edition</button></div>
        ${editionsBlock(w)}
        ${(idx.editionsByWork.get(w.id) || []).length === 1 ? html`<button class="btn btn-block" data-edition="${idx.editionsByWork.get(w.id)[0].id}">Edition bearbeiten</button>` : ''}
        ${!o.owned && !o.ordered ? html`<button class="btn btn-primary btn-block" style="margin-top:10px" data-action="add-edition">${icon('plus', 18)}Zur Sammlung hinzufügen</button>` : ''}
      </div>

      <div class="section"><div class="section-head"><h2>Meine Bewertung</h2></div>
        <button class="card-block" data-action="rate" style="display:flex;width:100%;align-items:center;justify-content:space-between;text-align:left">
          ${ratingStars(pr)}<span class="t-caption">${pr != null ? `${pr} / 10` : 'Noch offen'}</span>
        </button>
        ${imdb?.fetchedAt ? html`<dl class="kv ratings-kv" style="margin-top:12px">
          <dt>IMDb</dt><dd>${imdb.value != null ? html`<strong>${fmtNumber(imdb.value, 1)}</strong> / 10${imdb.votes ? html` · ${fmtNumber(imdb.votes)} Stimmen` : ''}` : '–'}</dd>
          <dt>Rotten Tomatoes</dt><dd>${rt?.value != null ? html`<strong>${rt.value} %</strong> Tomatometer` : '–'}</dd>
          <dt>Metacritic</dt><dd>${mc?.value != null ? html`<strong>${mc.value}</strong> / 100 Metascore` : '–'}</dd>
        </dl><p class="hint" style="margin-top:6px">Stand ${fmtDate(imdb.fetchedAt)} · über OMDb, zugeordnet per IMDb-ID ${w.imdbId} · getrennt von deiner Bewertung</p>`
        : html`<p class="hint" style="margin-top:8px">${!w.imdbId ? 'IMDb, Rotten Tomatoes, Metacritic: keine IMDb-ID bekannt – erst mit TMDB verknüpfen.' : omdb.hasKey() ? 'IMDb, Rotten Tomatoes und Metacritic werden automatisch abgerufen.' : 'IMDb, Rotten Tomatoes, Metacritic: OMDb-Schlüssel in den Einstellungen hinterlegen.'}</p>`}
      </div>

      ${seasonsBlock(w)}
      ${upgradeBlock(w)}
      ${franchiseBlock(w)}
      ${watchBlock(w)}
      ${detailsBlock(w)}
      ${linksBlock(w)}

      <div class="section">
        ${w.notes ? html`<div class="panel" style="margin-bottom:12px"><div class="t-label" style="margin-bottom:6px">Notizen</div><p style="white-space:pre-wrap;font-size:14.5px">${w.notes}</p></div>` : ''}
        <div class="group">
          ${w.tmdbId ? html`<button class="cell" data-action="refresh"><span class="cell__icon">${icon('refresh', 18)}</span><span class="cell__main"><span class="cell__title">Metadaten aktualisieren</span><div class="cell__sub">${w.enrich?.updatedAt ? `Zuletzt ${fmtDate(w.enrich.updatedAt)}` : ''}</div></span></button>`
            : html`<button class="cell" data-action="link-tmdb"><span class="cell__icon">${icon('link', 18)}</span><span class="cell__main"><span class="cell__title">Mit TMDB verknüpfen</span><div class="cell__sub">Cover, Besetzung und Daten übernehmen</div></span></button>`}
          ${w.imdbId ? html`<button class="cell" data-action="refresh-rating"><span class="cell__icon">${icon('star', 18)}</span><span class="cell__main"><span class="cell__title">Bewertungen aktualisieren</span><div class="cell__sub">IMDb, Rotten Tomatoes, Metacritic – über OMDb</div></span></button>` : ''}
          <button class="cell" data-action="edit"><span class="cell__icon">${icon('edit', 18)}</span><span class="cell__main cell__title">Filmdaten bearbeiten</span></button>
        </div>
        ${w.tmdbId ? html`<p class="legal" style="margin-top:14px">Filmdaten und Bilder: The Movie Database (TMDB).${imdb?.via ? ' IMDb-, Rotten-Tomatoes- und Metacritic-Werte über OMDb.' : ''}</p>` : ''}
      </div>
    </div>
  </div>`);
  void isTv;
  hydrateImages(root);

  if (query.edit && editHandled !== query.edit && state.editions.get(query.edit)) {
    editHandled = query.edit;
    history.replaceState(null, '', `#/work/${id}`);
    setTimeout(() => openEditionEditor({ workId: id, editionId: query.edit }), 250);
  }
  const W = () => state.works.get(id);
  const savePersonal = async patch => { const cur = W(); await commit([{ store: 'works', put: touchWork({ ...cur, personal: { ...cur.personal, ...patch } }) }], { reason: 'personal' }); };
  const offs = [
    on(root, 'click', '[data-action=edit]', () => openWorkEditor({ workId: id })),
    on(root, 'click', '[data-action=add-edition]', () => openEditionEditor({ workId: id })),
    on(root, 'click', '[data-edition]', (e, b) => openEditionEditor({ workId: id, editionId: b.dataset.edition })),
    on(root, 'click', '[data-action=rate]', () => openRatingSheet(id)),
    on(root, 'click', '[data-action=toggle-watched]', async () => {
      const cur = W();
      if (cur.personal?.watched) { await savePersonal({ watched: false }); toast('Als ungesehen markiert.'); }
      else { await savePersonal({ watched: true }); toast('Als gesehen markiert.', { check: true, action: { label: 'Wann?', onClick: () => openWatchSheet(id) } }); }
    }),
    on(root, 'click', '[data-action=watch]', () => openWatchSheet(id)),
    on(root, 'click', '[data-del-watch]', async (e, b) => { if (await confirmDialog({ title: 'Sichtung löschen?', confirm: 'Löschen', danger: true })) deleteWatch(b.dataset.delWatch); }),
    on(root, 'click', '[data-action=favorite]', () => savePersonal({ favorite: !W().personal?.favorite })),
    on(root, 'click', '[data-action=rewatch]', () => savePersonal({ rewatch: !W().personal?.rewatch })),
    on(root, 'click', '[data-action=wish]', () => openWishEditor({ workId: id })),
    on(root, 'click', '[data-action=expand]', () => { expandOverview = !expandOverview; root.querySelector('.overview')?.classList.toggle('clamped', !expandOverview); }),
    on(root, 'click', '[data-action=full-cast]', () => openCastSheet(id)),
    on(root, 'change', '[data-upgrade]', async (e, sel) => {
      const cur = W();
      await commit([{ store: 'works', put: touchWork({ ...cur, upgrade: { ...cur.upgrade, [sel.dataset.upgrade]: sel.value || null } }) }], { reason: 'upgrade' });
      toast('Upgrade-Status gespeichert.');
    }),
    on(root, 'click', '[data-action=wish-seasons]', async () => {
      const s = seasonStatus(id);
      const ex = idx.wishByWork.get(id);
      const t = nowISO();
      await commit([{ store: 'wishlist', put: { ...(ex || { id: uid('wl'), workId: id, format: 'bluray', editionWish: '', priority: 2, targetPrice: null, notes: '', createdAt: t }), status: 'wanted', seasons: s.missing, updatedAt: t } }]);
      toast(`${seasonsLabel(s.missing)} auf die Wunschliste gesetzt.`, { check: true });
    }),
    on(root, 'click', '[data-action=link-tmdb]', () => openLinkSheet(id)),
    on(root, 'click', '[data-action=refresh]', async (e, b) => {
      if (!navigator.onLine) { toast('Keine Internetverbindung.', { tone: 'warn' }); return; }
      b.querySelector('.cell__sub').textContent = 'Wird aktualisiert …';
      try { await applyMatch(id, W().tmdbType, W().tmdbId); toast('Metadaten aktualisiert.', { check: true }); }
      catch (err) { toast(err.message, { tone: 'err' }); renderRoute({ keepScroll: true }); }
    }),
    on(root, 'click', '[data-action=refresh-rating]', async () => {
      if (!omdb.hasKey()) { toast('Bitte zuerst einen OMDb-Schlüssel hinterlegen.', { tone: 'warn' }); return; }
      await refreshRatings({ maxAgeDays: 0, workIds: [id] });
      toast('Bewertungen aktualisiert (IMDb, Rotten Tomatoes, Metacritic).');
    }),
  ];
  return () => offs.forEach(f => f());
}

function openRatingSheet(id) {
  const w = state.works.get(id);
  let val = personalRating(id);
  openSheet({
    title: 'Meine Bewertung', primary: { label: 'Sichern', onClick: async ({ el }) => {
      await setPersonalRating(id, val);
      const review = el.querySelector('textarea').value.trim();
      const cur = state.works.get(id);
      if (review !== (cur.personal?.review || '')) await commit([{ store: 'works', put: touchWork({ ...cur, personal: { ...cur.personal, review } }) }], { reason: 'personal' });
    } },
    content: html`<p class="t-caption" style="margin-bottom:14px">${w.title} · eigene Bewertung von 0 bis 10 (unabhängig von IMDb)</p>
      <div class="rate-scale">${Array.from({ length: 11 }, (_, i) => html`<button type="button" data-v="${i}" class="${val != null && i === val ? 'on' : val != null && i < val ? 'in' : ''}">${i}</button>`)}</div>
      <button type="button" class="btn btn-ghost btn-sm" style="margin-top:12px" data-v="">Bewertung entfernen</button>
      <div class="field" style="margin-top:20px"><label>Persönliche Rezension</label><textarea class="input" rows="6" placeholder="Was hat dir gefallen?">${w.personal?.review || ''}</textarea></div>`,
    onMount(el) {
      on(el, 'click', '[data-v]', (e, b) => {
        val = b.dataset.v === '' ? null : +b.dataset.v;
        el.querySelectorAll('.rate-scale button').forEach(x => { const v = +x.dataset.v; x.className = val != null && v === val ? 'on' : val != null && v < val ? 'in' : ''; });
      });
    },
  });
}

function openWatchSheet(id) {
  const now = new Date();
  const months = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  openSheet({
    title: 'Sichtung erfassen', primary: { label: 'Sichern', onClick: async ({ el }) => {
      const m = el.querySelector('[name=month]').value, y = el.querySelector('[name=year]').value;
      const date = y ? (m ? `${y}-${m}` : y) : null;
      await addWatch(id, date, el.querySelector('[name=note]').value.trim());
      toast('Sichtung gespeichert.', { check: true });
    } },
    content: html`<p class="t-caption" style="margin-bottom:12px">Monat und Jahr sind optional.</p>
      <div class="field-row">
        <div class="field"><label>Monat</label><select class="input" name="month"><option value="">–</option>${months.map((mn, i) => html`<option value="${String(i + 1).padStart(2, '0')}">${mn}</option>`)}</select></div>
        <div class="field"><label>Jahr</label><select class="input" name="year"><option value="">–</option>${Array.from({ length: 60 }, (_, i) => now.getFullYear() - i).map(y => html`<option value="${y}">${y}</option>`)}</select></div>
      </div>
      <div class="field" style="margin-top:14px"><label>Notiz (optional)</label><input class="input" name="note" placeholder="z. B. Heimkino, mit Freunden"></div>`,
  });
}

function openCastSheet(id) {
  const all = idx.creditsByWork.get(id) || [];
  const cast = all.filter(c => c.kind === 'cast').sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const groups = CREW_GROUPS.map(g => ({ g, list: all.filter(c => c.kind === 'crew' && g.jobs.includes(c.job)).filter((c, i, a) => a.findIndex(x => x.personId === c.personId) === i) })).filter(x => x.list.length);
  const row = (c, role) => {
    const p = state.persons.get(c.personId) || { name: c.name };
    const href = `#/person/${c.personId}?role=${c.kind === 'cast' ? 'cast' : groupOfJob(c.job) || ''}`;
    return html`<div class="row row--compact" style="grid-template-columns:auto 1fr auto auto">
      <a href="${href}" style="width:40px;font-size:12px">${avatar(p)}</a>
      <a class="row__main" href="${href}"><div class="row__title">${c.name}</div><div class="row__sub">${role}</div></a>
      <a class="icon-btn" href="${wikipediaUrl({ wikidataId: p.wikidataId, name: c.name })}" target="_blank" rel="noopener" aria-label="${c.name} bei Wikipedia" title="Wikipedia${p.wikidataId ? '' : ' (Suche)'}">${icon('wiki', 20)}</a>
      <a class="icon-btn" href="${href}" aria-label="Profil">${icon('chevronRight', 16)}</a>
    </div>`;
  };
  openSheet({
    title: 'Besetzung & Stab', full: true, cancelLabel: 'Fertig',
    content: html`${groups.map(({ g, list }) => html`<div class="group-title t-label">${g.label}</div><div class="rows">${list.map(c => row(c, g.key === 'writer' || g.key === 'producer' ? (CREW_JOBS[c.job] || c.job) : g.label))}</div>`)}
      ${cast.length ? html`<div class="group-title t-label">Besetzung (${cast.length})</div><div class="rows">${cast.map(c => row(c, [c.character, c.episodes ? `${c.episodes} Folgen` : ''].filter(Boolean).join(' · ')))}</div>` : ''}
      <p class="hint" style="margin-top:16px">${icon('wiki', 14)} Wikipedia-Links führen direkt zum deutschen Artikel (sonst zum englischen), sobald das Profil der Person einmal geladen wurde. Davor öffnet sich die Wikipedia-Suche nach dem Namen.</p>`,
    onMount(el, close) { on(el, 'click', 'a[href^="#/"]', () => close()); },
  });
}

/** Manuelle TMDB-Zuordnung (bei mehrdeutigen oder fehlenden Treffern). */
export function openLinkSheet(id) {
  const w = state.works.get(id);
  if (!tmdb.hasKey()) { toast('Bitte zuerst einen TMDB-Schlüssel in den Einstellungen hinterlegen.', { tone: 'warn' }); return; }
  const isTv = isSeriesType(w.type);
  const sheet = openSheet({
    title: 'Mit TMDB verknüpfen', full: true,
    content: html`<p class="t-caption" style="margin-bottom:12px">Eintrag: <strong>${w.title}</strong>${w.year ? ` (${w.year})` : ''} – wähle den passenden Treffer.</p>
      <form class="searchbox" data-form="q" onsubmit="return false">${icon('search', 20, 'i-search')}<input class="input" name="q" value="${w.title}"><div class="searchbox__end"><button class="btn btn-sm btn-primary" style="margin-right:4px">Suchen</button></div></form>
      <div style="margin:10px 0 0" class="chips"><label class="check"><input type="checkbox" name="tv" ${raw(isTv ? 'checked' : '')}>Serie</label></div>
      <div data-role="list" style="margin-top:12px"></div>`,
    async onMount(el, close) {
      const listEl = el.querySelector('[data-role=list]');
      const show = cands => {
        paint(listEl, cands.length ? html`<div class="rows">${cands.map(c => html`<button class="row row--detailed" style="width:100%;text-align:left" data-pick="${c.tmdbType}:${c.tmdbId}">
          <div class="cover"><div class="cover-type"><div class="cover-type__title">${c.title}</div></div>${c.posterPath ? raw(`<img src="${tmdb.img(c.posterPath, 'w185')}" alt="" crossorigin="anonymous" loading="lazy" data-fade>`) : ''}</div>
          <div class="row__main"><div class="row__title">${c.title}</div><div class="row__sub">${[c.year, c.originalTitle !== c.title ? c.originalTitle : null].filter(Boolean).join(' · ')}</div><div class="row__extra t-clamp2">${c.overview || ''}</div></div><div class="row__end">${icon('link', 18)}</div></button>`)}</div>`
          : html`<p class="t-muted t-small">Keine Treffer. Passe den Suchbegriff an (z. B. Originaltitel).</p>`);
      };
      const search = async q => {
        paint(listEl, html`<div class="loading"><span class="spinner"></span>Suche …</div>`);
        try {
          const tv = el.querySelector('[name=tv]').checked;
          show(tv ? await tmdb.searchTv(q) : await tmdb.searchMovie(q, null));
        } catch (err) { paint(listEl, notice({ tone: 'err', iconName: 'alert', body: err.message })); }
      };
      if (w.enrich?.candidates?.length) show(w.enrich.candidates); else search(w.title);
      on(el, 'submit', '[data-form=q]', e => search(e.target.closest('form').q.value));
      on(el, 'click', '[data-pick]', async (e, b) => {
        const [type, tid] = b.dataset.pick.split(':');
        const other = [...state.works.values()].find(x => x.tmdbKey === `${type}:${tid}` && x.id !== id);
        if (other) { toast(`Dieser TMDB-Eintrag ist bereits mit „${other.title}“ verknüpft.`, { tone: 'warn' }); return; }
        paint(listEl, html`<div class="loading"><span class="spinner"></span>Übernehme Daten …</div>`);
        try { await applyMatch(id, type, +tid); close(); toast('Verknüpft – Cover und Filmdaten übernommen.', { check: true }); }
        catch (err) { paint(listEl, notice({ tone: 'err', iconName: 'alert', body: err.message })); }
      });
    },
  });
  return sheet;
}
