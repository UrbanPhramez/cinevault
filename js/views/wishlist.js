// Wunschliste & Kaufplanung
import { html, render as paint, on, raw, formData } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, pageTitle, cover, formatBadge, empty, openSheet, toast, confirmDialog, segmented, bindSegmented, priorityBars, hydrateImages, pageHead, tmdbImg, formatPills, shopButtons, openShopSheet, aiButton } from '../ui/components.js';
import { settings, setSetting } from '../core/repo.js';
import { buildPayload, shareUrl, shareText } from '../services/share.js';
import { download as dl } from '../core/util.js';
import { touchWork } from '../core/repo.js';
import { searchWorks } from '../core/search.js';
import { state, idx, commit } from '../core/repo.js';
import { ownership, seasonStatus } from '../core/status.js';
import { FORMATS, seasonsLabel, isSeriesType } from '../core/model.js';
import { fmtMoney, parseNumber, uid, nowISO, compareText, fmtNumber, isValidEan } from '../core/util.js';
import { openEditionEditor } from './edition-editor.js';
import { formatChoice, bindChipInputs } from './add.js';
import { saveFile, collectionCsv } from '../services/backup.js';
import * as tmdb from '../services/tmdb.js';
import { createWorkFromTmdb } from '../services/enrich.js';
import { renderRoute } from '../app.js';
import { pref, setPref } from '../core/prefs.js';

let tab = 'wishes';

export function openWishEditor({ workId }) {
  const w = state.works.get(workId);
  const ex = idx.wishByWork.get(workId);
  const item = ex && ex.status !== 'bought' ? { ...ex } : { id: ex?.id || uid('wl'), workId, format: ownership(workId).blurayOnly ? 'uhd' : 'bluray', editionWish: '', priority: 2, targetPrice: null, notes: '', status: 'wanted', seasons: [], createdAt: nowISO() };
  const isTv = isSeriesType(w.type);
  const ss = isTv ? seasonStatus(workId) : null;
  const maxS = Math.max(ss?.known.length || 0, w.seasonCount || 0, ...(item.seasons || []));
  openSheet({
    title: ex && ex.status !== 'bought' ? 'Wunsch bearbeiten' : 'Auf die Wunschliste', full: isTv,
    primary: { label: 'Sichern', onClick: async ({ el }) => {
      const d = formData(el.querySelector('form'));
      const ean = (d.wishEan || '').replace(/\D/g, '');
      if (ean && !isValidEan(ean)) { toast('Die EAN hat keine gültige Prüfziffer – bitte prüfen.', { tone: 'warn' }); return false; }
      await commit([{ store: 'wishlist', put: { ...item, ean, format: d.format, editionWish: d.editionWish.trim(), priority: +d.priority, targetPrice: parseNumber(d.targetPrice), notes: d.notes.trim(), shopUrl: /^https?:\/\//i.test(d.shopUrl.trim()) ? d.shopUrl.trim() : '', status: d.status, seasons: (d.seasons || []).map(Number), updatedAt: nowISO() } }]);
      toast('Wunschliste aktualisiert.', { check: true });
    } },
    content: html`<form onsubmit="return false"><p class="t-caption" style="margin-bottom:14px">${w.title}${w.year ? ` (${w.year})` : ''}</p>
      <div class="t-label" style="margin-bottom:8px">Gewünschtes Format</div>${formatChoice('format', item.format)}
      <div style="margin-top:10px">${aiButton(workId, { format: item.format, seasons: item.seasons, ean: item.ean || '', label: 'Unsicher? KI fragen: Blu-ray oder 4K' })}</div>
      <div class="field" style="margin-top:14px"><label>Gewünschte Edition</label><input class="input" name="editionWish" value="${item.editionWish || ''}" placeholder="z. B. Steelbook, Mediabook"></div>
      <div class="field" style="margin-top:14px"><label>EAN der gewünschten Fassung (optional)</label><input class="input" name="wishEan" inputmode="numeric" value="${item.ean || ''}" placeholder="z. B. aus der KI-Antwort"><span class="hint">Wird beim Kauf in die Edition übernommen; ein Scan im Laden erkennt den Wunsch.</span></div>
      ${isTv && maxS ? html`<div class="field" style="margin-top:14px"><span class="label">Gewünschte Staffeln</span><div class="chips">${Array.from({ length: maxS }, (_, i) => i + 1).map(s => html`<label class="chip" style="cursor:pointer;min-width:44px;justify-content:center"><input type="checkbox" data-multi name="seasons" value="${s}" ${raw((item.seasons || []).includes(s) ? 'checked' : '')} style="position:absolute;opacity:0;pointer-events:none">${s}</label>`)}</div></div>` : ''}
      <div class="field-row" style="margin-top:14px">
        <div class="field"><label>Priorität</label><select class="input" name="priority">${[[1, 'Hoch'], [2, 'Mittel'], [3, 'Niedrig']].map(([v, l]) => html`<option value="${v}" ${raw(item.priority === v ? 'selected' : '')}>${l}</option>`)}</select></div>
        <div class="field"><label>Wunschpreis (€)</label><input class="input" name="targetPrice" inputmode="decimal" value="${item.targetPrice != null ? String(item.targetPrice).replace('.', ',') : ''}"></div>
      </div>
      <div class="field" style="margin-top:14px"><label>Status</label><select class="input" name="status"><option value="wanted" ${raw(item.status === 'wanted' ? 'selected' : '')}>Gewünscht</option><option value="ordered" ${raw(item.status === 'ordered' ? 'selected' : '')}>Bestellt</option></select></div>
      <div class="field" style="margin-top:14px"><label>Eigener Produktlink (optional)</label><input class="input" name="shopUrl" inputmode="url" placeholder="https://… z. B. bestimmte Edition bei medimops" value="${item.shopUrl || ''}"><span class="hint">Für eine bestimmte Edition. Ohne Link gibt es Suchknöpfe für medimops, Amazon, MediaMarkt und Saturn.</span></div>
      <div class="field" style="margin-top:14px"><label>Notizen</label><textarea class="input" name="notes" rows="3" placeholder="z. B. Empfehlung der KI: Blu-ray, 4K ist nur hochskaliert">${item.notes || ''}</textarea></div>
      ${ex && ex.status !== 'bought' ? html`<button type="button" class="btn btn-danger btn-block" style="margin-top:22px" data-action="remove">${icon('trash', 18)}Von der Wunschliste entfernen</button>` : ''}
    </form>`,
    onMount(el, close) {
      bindChipInputs(el);
      on(el, 'click', '[data-action=remove]', async () => {
        if (!(await confirmDialog({ title: 'Wunsch entfernen?', confirm: 'Entfernen', danger: true }))) return;
        await commit([{ store: 'wishlist', del: item.id }]); close(); toast('Entfernt.');
      });
    },
  });
}

/** Fehlende Teile bekannter Filmreihen (nur aus TMDB-Daten, nichts erfunden). */
function missingParts() {
  const out = [];
  for (const c of state.collections.values()) {
    if (!c.parts?.length) continue;
    const ownedIds = new Set(c.workIds.filter(id => ownership(id).owned).map(id => state.works.get(id)?.tmdbId).filter(Boolean));
    if (!ownedIds.size) continue;
    for (const p of c.parts) {
      if (ownedIds.has(p.tmdbId)) continue;
      if (!p.releaseDate || p.releaseDate > new Date().toISOString().slice(0, 10)) continue;
      const local = [...state.works.values()].find(w => w.tmdbKey === `movie:${p.tmdbId}`);
      if (local && (ownership(local.id).wish || ownership(local.id).owned || ownership(local.id).ordered)) continue;
      out.push({ ...p, collection: c });
    }
  }
  return out;
}

function missingSeasons() {
  return [...state.works.values()].filter(w => isSeriesType(w.type) && ownership(w.id).owned).map(w => ({ w, s: seasonStatus(w.id) })).filter(x => x.s?.missing.length && !(idx.wishByWork.get(x.w.id)?.status !== 'bought' && idx.wishByWork.get(x.w.id)));
}

const WISH_SORTS = { priority: 'Priorität', title: 'Titel', year: 'Jahr', added: 'Zuletzt hinzugefügt', format: 'Format' };
const prioLabel = p => ['', 'Hoch', 'Mittel', 'Niedrig'][p] || 'Mittel';

function sortWishes(list, by) {
  const W = x => state.works.get(x.workId);
  const t = (a, b) => compareText(W(a).sortKey, W(b).sortKey);
  const cmp = {
    priority: (a, b) => (a.priority || 2) - (b.priority || 2) || t(a, b),
    title: t,
    year: (a, b) => (W(b).year || 0) - (W(a).year || 0) || t(a, b),
    added: (a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''),
    format: (a, b) => ['uhd', 'bluray', 'dvd', 'other'].indexOf(a.format) - ['uhd', 'bluray', 'dvd', 'other'].indexOf(b.format) || t(a, b),
  }[by] || ((a, b) => 0);
  return list.slice().sort(cmp);
}

/** Ein Wunsch in der gewählten Ansicht: grid (Cover-Raster), compact (kurze Liste), detailed (Liste mit Details und Aktionen). */
function wishItem(item, view = 'detailed') {
  const w = state.works.get(item.workId);
  if (!w) return '';
  const o = ownership(w.id);
  const ordered = item.status === 'ordered';
  if (view === 'grid') {
    return html`<a class="card" href="#/work/${w.id}">
      ${cover(w, { corner: ordered ? 'cart' : item.priority === 1 ? 'star' : null })}
      <div class="card__title t-clamp2">${w.title}</div>
      <div class="card__meta" style="flex-wrap:wrap;gap:4px 8px">${formatBadge(item.format)}${ordered ? html`<span class="status warn">bestellt</span>` : ''}</div>
    </a>`;
  }
  if (view === 'compact') {
    return html`<div class="row row--compact">
      <a href="#/work/${w.id}" style="display:contents">${cover(w)}</a>
      <a class="row__main" href="#/work/${w.id}"><div class="row__title">${w.title}</div>
        <div class="row__sub">${w.year || ''} ${formatBadge(item.format)} ${ordered ? html`<span class="status warn">bestellt</span>` : priorityBars(item.priority)}</div></a>
      <div class="row__end">${item.status !== 'bought' ? html`<button class="icon-btn" data-shop="${item.id}" aria-label="Kaufen">${icon('cart', 19)}</button>` : ''}</div>
    </div>`;
  }
  return html`<div class="row">
    <a href="#/work/${w.id}" style="display:contents">${cover(w)}</a>
    <a class="row__main" href="#/work/${w.id}">
      <div class="row__title">${w.title}</div>
      <div class="row__sub">${w.year || ''} ${formatBadge(item.format)} ${priorityBars(item.priority)}${item.targetPrice != null ? html`<span>bis ${fmtMoney(item.targetPrice)}</span>` : ''}${ordered ? html`<span class="status warn">bestellt</span>` : ''}</div>
      ${item.editionWish || item.seasons?.length || o.owned || item.notes ? html`<div class="row__extra">${[item.editionWish, item.seasons?.length ? seasonsLabel(item.seasons) : null, o.owned ? `bereits vorhanden: ${o.formats.map(f => FORMATS[f].label).join(', ')}` : null, item.notes ? `„${item.notes.slice(0, 80)}${item.notes.length > 80 ? '…' : ''}“` : null].filter(Boolean).join(' · ')}</div>` : ''}
    </a>
    <div class="row__end">
      ${item.status !== 'bought' ? html`<button class="icon-btn" data-shop="${item.id}" aria-label="Kaufen">${icon('cart', 19)}</button><button class="icon-btn" data-edit="${w.id}" aria-label="Bearbeiten">${icon('edit', 18)}</button>${ordered ? html`<button class="icon-btn" data-buy="${item.id}" aria-label="Erhalten – in die Sammlung">${icon('check2', 20)}</button>` : html`<button class="icon-btn" data-order="${item.id}" aria-label="Als bestellt markieren">${icon('check', 19)}</button>`}` : ''}
    </div>
  </div>`;
}
const row = item => wishItem(item, 'detailed');

function upgradeCard(w) {
  const st = w.upgrade?.status;
  return html`<div class="card-block" style="display:grid;grid-template-columns:56px 1fr;gap:14px;align-items:center;margin-bottom:10px">
    <a href="#/work/${w.id}">${cover(w)}</a>
    <div style="min-width:0"><a class="t-head t-clip" style="display:block" href="#/work/${w.id}">${w.title}</a><div class="t-caption">${w.year || ''}${w.upgrade?.availability === 'confirmed' ? ' · 4K UHD erschienen' : ''}</div>
      <div class="pills" style="margin-top:8px"><span class="pill">Blu-ray</span><span class="t-gold">${icon('arrowRight', 16)}</span><span class="pill pill-gold">4K UHD</span>${st === 'ordered' ? html`<span class="pill pill-warn">bestellt</span>` : ''}</div>
      <div class="btn-row" style="margin-top:10px">${st !== 'ordered' ? html`<button class="btn btn-sm btn-ghost" data-up-order="${w.id}">Bestellt</button>` : ''}<button class="btn btn-sm btn-ghost" data-up-shop="${w.id}">${icon('cart', 15)}Kaufen</button><button class="btn btn-sm btn-gold" data-up-got="${w.id}">4K erhalten</button></div>
    </div></div>`;
}

export function render(root) {
  const all = [...state.wishlist.values()].filter(x => state.works.get(x.workId));
  const sorted = list => list.sort((a, b) => (a.priority || 2) - (b.priority || 2) || compareText(state.works.get(a.workId).sortKey, state.works.get(b.workId).sortKey));
  const open = sorted(all.filter(x => x.status === 'wanted' || x.status === 'ordered'));
  const bought = all.filter(x => x.status === 'bought').sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')).slice(0, 20);
  const upgrades = [...state.works.values()].filter(w => ownership(w.id).blurayOnly && ['wanted', 'ordered'].includes(w.upgrade?.status)).sort((a, b) => compareText(a.sortKey, b.sortKey));
  const parts = missingParts();
  const seasons = missingSeasons();
  const view = pref('wishlistView') || 'detailed';
  const sortBy = pref('wishlistSort') || 'priority';
  const shownOpen = sortWishes(open, sortBy);
  paint(root, html`
    ${topbar({ title: 'Wunschliste' })}
    ${pageHead({ eyebrow: `${open.length} ${open.length === 1 ? 'Wunsch' : 'Wünsche'}`, title: 'Wunschliste', plus: true, plusTarget: 'wish', end: html`<button class="round-btn" data-action="share" aria-label="Wunschliste teilen">${icon('share', 18)}</button>` })}
    ${segmented('tab', [{ value: 'wishes', label: `Wünsche  ${open.length}` }, { value: 'upgrades', label: `4K-Upgrades  ${upgrades.length}` }], tab)}
    <div style="margin-top:18px">
    ${tab === 'wishes' ? html`
      ${open.length ? html`<div class="toolbar" style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px">
          <button class="link" data-action="wsort" style="color:var(--text-2);font-weight:400;font-size:13px">Sortiert: ${WISH_SORTS[sortBy]}</button>
          <div style="width:120px">${segmented('wview', [{ value: 'grid', icon: 'grid', aria: 'Cover-Raster' }, { value: 'compact', icon: 'list', aria: 'Kompakte Liste' }, { value: 'detailed', icon: 'rows', aria: 'Liste mit Details' }], view)}</div>
        </div>
        <div class="${view === 'grid' ? 'grid' : 'rows'}">${shownOpen.map(it => wishItem(it, view))}</div>`
      : empty({ iconName: 'heart', title: 'Keine offenen Wünsche', text: 'Merke Filme über die Suche, Personenprofile oder fehlende Teile einer Filmreihe vor.', action: html`<button class="btn btn-primary" data-add-menu="wish">${icon('plus', 18)}Wunsch hinzufügen</button>` })}
      ${parts.length ? html`<div class="section"><div class="section-head"><h2>Fehlende Teile deiner Filmreihen</h2></div><div class="rows">${parts.slice(0, 30).map(p => html`<div class="row row--compact">
        <div class="cover"><div class="cover-type"><div class="cover-type__title">${p.title}</div></div>${p.posterPath ? raw(`<img src="${tmdb.img(p.posterPath, 'w92')}" alt="" loading="lazy" crossorigin="anonymous" data-fade>`) : ''}</div>
        <div class="row__main"><div class="row__title">${p.title}</div><div class="row__sub">${p.year || ''} · ${p.collection.name}</div></div>
        <div class="row__end"><button class="icon-btn" data-part="${p.tmdbId}" aria-label="Auf die Wunschliste">${icon('heart', 19)}</button></div></div>`)}</div></div>` : ''}
      ${seasons.length ? html`<div class="section"><div class="section-head"><h2>Fehlende Serienstaffeln</h2></div><div class="rows">${seasons.map(({ w, s }) => html`<div class="row row--compact"><a href="#/work/${w.id}" style="display:contents">${cover(w)}</a><a class="row__main" href="#/work/${w.id}"><div class="row__title">${w.title}</div><div class="row__sub">${seasonsLabel(s.missing)} fehlen</div></a><div class="row__end"><button class="icon-btn" data-seasons="${w.id}" aria-label="Fehlende Staffeln wünschen">${icon('heart', 19)}</button></div></div>`)}</div></div>` : ''}
      ${bought.length ? html`<div class="section"><div class="section-head"><h2>Zuletzt gekauft</h2></div><div class="rows">${bought.map(row)}</div></div>` : ''}
    ` : html`
      <div class="t-caption" style="margin:4px 0 12px">Bekannte Filme. Neues Format.</div>
      ${upgrades.length ? upgrades.map(upgradeCard) : empty({ iconName: 'upgrade', title: 'Keine Upgrades vorgemerkt', text: 'Wähle Filme, die du bislang nur auf Blu-ray besitzt und in 4K UHD haben möchtest.' })}
      <div class="card-link" style="margin-top:6px">${icon('check', 20, 'i-lead')}<span class="card-link__main"><span class="card-link__sub" style="margin:0">Blu-ray bleibt im Bestand. 4K wird als neue Edition ergänzt – beim Erhalt kannst du entscheiden, ob die Blu-ray bleibt.</span></span></div>
      <button class="btn btn-block" style="margin-top:12px" data-action="add-upgrade">${icon('plus', 18)}Upgrade hinzufügen</button>
      <a class="link" href="#/upgrades" style="margin-top:14px;display:inline-flex">Alle Blu-ray-Titel verwalten${icon('chevronRight', 16)}</a>
    `}
    </div>
  `);
  hydrateImages(root);
  const offs = [
    bindSegmented(root, async (n, v) => {
      if (n === 'wview') { await setPref('wishlistView', v, { silent: true }); renderRoute({ keepScroll: true }); return; }
      tab = v; renderRoute({ keepScroll: false });
    }),
    on(root, 'click', '[data-action=wsort]', () => openSheet({
      title: 'Sortieren',
      content: html`<div class="group">${Object.entries(WISH_SORTS).map(([k, l]) => html`<button class="cell cell--plain" data-wsort="${k}"><span class="cell__main cell__title">${l}</span>${k === (pref('wishlistSort') || 'priority') ? icon('check', 18) : ''}</button>`)}</div>`,
      onMount(el, close) { on(el, 'click', '[data-wsort]', async (e, b) => { await setPref('wishlistSort', b.dataset.wsort, { silent: true }); close(); renderRoute({ keepScroll: true }); }); },
    })),
    on(root, 'click', '[data-order]', async (e, b) => { const it = state.wishlist.get(b.dataset.order); await commit([{ store: 'wishlist', put: { ...it, status: 'ordered', updatedAt: nowISO() } }]); toast('Als bestellt markiert.', { check: true }); }),
    on(root, 'click', '[data-up-order]', async (e, b) => { const w = state.works.get(b.dataset.upOrder); await commit([{ store: 'works', put: touchWork({ ...w, upgrade: { availability: 'unknown', ...w.upgrade, status: 'ordered' } }) }]); toast('Upgrade als bestellt markiert.'); }),
    on(root, 'click', '[data-up-got]', (e, b) => openEditionEditor({ workId: b.dataset.upGot, preset: { format: 'uhd' } })),
    on(root, 'click', '[data-action=add-upgrade]', () => openUpgradePicker()),
    on(root, 'click', '[data-edit]', (e, b) => openWishEditor({ workId: b.dataset.edit })),
    on(root, 'click', '[data-shop]', (e, b) => { const it = state.wishlist.get(b.dataset.shop); const w = state.works.get(it.workId); openShopSheet({ workId: w.id, title: w.title, format: it.format, editionWish: it.editionWish, seasons: it.seasons, shopUrl: it.shopUrl, ean: it.ean }); }),
    on(root, 'click', '[data-up-shop]', (e, b) => { const w = state.works.get(b.dataset.upShop); openShopSheet({ workId: w.id, title: w.title, format: 'uhd' }); }),
    on(root, 'click', '[data-action=share]', () => openShareSheet(open)),
    on(root, 'click', '[data-buy]', (e, b) => {
      const item = state.wishlist.get(b.dataset.buy);
      openEditionEditor({ workId: item.workId, preset: { format: item.format, label: item.editionWish || '', seasons: item.seasons || [], ean: item.ean || '' } });
    }),
    on(root, 'click', '[data-part]', async (e, b) => {
      if (!tmdb.hasKey()) { toast('TMDB-Schlüssel erforderlich.', { tone: 'warn' }); return; }
      b.disabled = true;
      try {
        await createWorkFromTmdb('movie', +b.dataset.part, w => [{ store: 'wishlist', put: { id: uid('wl'), workId: w.id, format: 'bluray', editionWish: '', priority: 2, targetPrice: null, notes: '', status: 'wanted', seasons: [], createdAt: nowISO(), updatedAt: nowISO() } }]);
        toast('Auf die Wunschliste gesetzt.', { check: true });
      } catch (err) { toast(err.message, { tone: 'err' }); b.disabled = false; }
    }),
    on(root, 'click', '[data-seasons]', async (e, b) => {
      const s = seasonStatus(b.dataset.seasons);
      const ex = idx.wishByWork.get(b.dataset.seasons);
      await commit([{ store: 'wishlist', put: { ...(ex || { id: uid('wl'), workId: b.dataset.seasons, format: 'bluray', editionWish: '', priority: 2, targetPrice: null, notes: '', createdAt: nowISO() }), status: 'wanted', seasons: s.missing, updatedAt: nowISO() } }]);
      toast('Fehlende Staffeln gewünscht.', { check: true });
    }),
    on(root, 'click', '[data-action=export]', async () => {
      
      const lines = ['Titel;Jahr;Wunschformat;Edition;Staffeln;Priorität;Wunschpreis;Status;Notizen'];
      for (const x of open) {
        const w = state.works.get(x.workId);
        lines.push([w.title, w.year || '', FORMATS[x.format]?.label || '', x.editionWish || '', seasonsLabel(x.seasons || []), ['', 'Hoch', 'Mittel', 'Niedrig'][x.priority] || '', x.targetPrice ?? '', x.status === 'ordered' ? 'Bestellt' : 'Gewünscht', x.notes || ''].map(v => /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(';'));
      }
      void works; void collectionCsv;
      const r = await saveFile(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `cinevault-wunschliste.csv`);
      if (r !== 'aborted') toast('Wunschliste exportiert.');
    }),
  ];
  return () => offs.forEach(f => f());
}

function openUpgradePicker() {
  const candidates = [...state.works.values()].filter(w => ownership(w.id).blurayOnly && !['wanted', 'ordered'].includes(w.upgrade?.status));
  openSheet({
    title: 'Upgrade hinzufügen', full: true,
    content: html`<p class="t-caption" style="margin-bottom:12px">Filme, die du bislang nur auf Blu-ray besitzt (${candidates.length}).</p>
      <label class="input-search">${icon('search', 18)}<input type="search" data-role="q" placeholder="Titel suchen" autocomplete="off"></label>
      <div class="rows" data-role="list" style="margin-top:10px"></div>`,
    onMount(el, close) {
      const draw = q => {
        const ids = q ? new Set(searchWorks(q, { limit: 500 }).map(r => r.work.id)) : null;
        const list = candidates.filter(w => !ids || ids.has(w.id)).sort((a, b) => compareText(a.sortKey, b.sortKey)).slice(0, 80);
        paint(el.querySelector('[data-role=list]'), list.map(w => html`<button class="row row--compact" style="width:100%;text-align:left" data-pick="${w.id}">${cover(w)}<div class="row__main"><div class="row__title">${w.title}</div><div class="row__sub">${w.year || ''}</div></div><div class="row__end">${icon('plus', 18)}</div></button>`));
        hydrateImages(el);
      };
      draw('');
      on(el, 'input', '[data-role=q]', e => draw(e.target.value));
      on(el, 'click', '[data-pick]', async (e, b) => {
        const w = state.works.get(b.dataset.pick);
        await commit([{ store: 'works', put: touchWork({ ...w, upgrade: { availability: 'unknown', ...w.upgrade, status: 'wanted' } }) }]);
        close(); toast(`4K-Upgrade für „${w.title}“ vorgemerkt.`, { check: true });
      });
    },
  });
}

/** Teilen: als Link (Nur-Lese-Ansicht), als Text oder als CSV */
function openShareSheet(open) {
  openSheet({
    title: 'Wunschliste teilen',
    content: html`<form onsubmit="return false">
      <div class="field"><label>Dein Name (optional)</label><input class="input" name="name" value="${settings.shareName || ''}" placeholder="z. B. Dominik"></div>
      <label class="check" style="margin-top:10px"><input type="checkbox" name="upgrades" checked>Gewünschte 4K-Upgrades einschließen</label>
      <label class="check"><input type="checkbox" name="ordered">Bereits bestellte Titel einschließen</label>
      <label class="check"><input type="checkbox" name="shops">Shop-Links in den Text aufnehmen</label>
      <div class="btn-row" style="flex-direction:column;margin-top:16px">
        <button class="btn btn-primary" data-do="link">${icon('share', 18)}Als Link teilen</button>
        <button class="btn" data-do="text">Als Text teilen</button>
        <button class="btn btn-ghost" data-do="copy">Link kopieren</button>
        <button class="btn btn-ghost" data-do="csv">Als CSV-Datei</button>
      </div>
      <p class="hint" style="margin-top:12px">Der Link enthält die Wunschliste selbst (Titel, Format, Edition, Priorität). Empfänger sehen eine Nur-Lese-Ansicht mit Covern und Shop-Knöpfen – ohne Konto und ohne Zugriff auf deine übrige Sammlung. Es wird nichts auf einen Server hochgeladen.</p>
    </form>`,
    onMount(el, close) {
      on(el, 'click', '[data-do]', async (e, b) => {
        const f = el.querySelector('form');
        const name = f.name.value.trim();
        await setSetting('shareName', name, { silent: true });
        const payload = buildPayload({ name, includeOrdered: f.ordered.checked, includeUpgrades: f.upgrades.checked });
        if (!payload.i.length) { toast('Keine Einträge zum Teilen.', { tone: 'warn' }); return; }
        const url = await shareUrl(payload);
        const title = name ? `Wunschliste von ${name}` : 'Meine Film-Wunschliste';
        const mode = b.dataset.do;
        try {
          if (mode === 'link') {
            if (navigator.share) await navigator.share({ title, text: `${title} (${payload.i.length} Titel)`, url });
            else { await navigator.clipboard.writeText(url); toast('Link kopiert.', { check: true }); }
          } else if (mode === 'text') {
            const text = shareText(payload, { url, withShops: f.shops.checked });
            if (navigator.share) await navigator.share({ title, text });
            else { await navigator.clipboard.writeText(text); toast('Text kopiert.', { check: true }); }
          } else if (mode === 'copy') {
            await navigator.clipboard.writeText(url); toast('Link kopiert.', { check: true });
          } else {
            const rows = ['Titel;Jahr;Format;Edition;Staffeln;Priorität;Status;Eigener Link'];
            for (const it of payload.i) rows.push([it.t, it.y || '', FORMATS[it.f]?.label || '', it.e, seasonsLabel(it.s || []), ['', 'Hoch', 'Mittel', 'Niedrig'][it.p], it.up ? '4K-Upgrade' : it.o ? 'Bestellt' : 'Gewünscht', it.u].map(v => /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(';'));
            const r = await saveFile(new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'cinevault-wunschliste.csv');
            if (r !== 'aborted') toast('Wunschliste exportiert.');
          }
          close();
        } catch (err) { if (err.name !== 'AbortError') toast('Teilen nicht möglich: ' + err.message, { tone: 'err' }); }
      });
    },
  });
  void open; void dl;
}
