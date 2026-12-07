// Neue Filme hinzufügen: Online-Suche (TMDB), IMDb-Link, Barcode, manuell
import { html, render as paint, on, raw, formData } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, openSheet, notice, toast, segmented, bindSegmented, formatBadges, hydrateImages, cover, aiButton } from '../ui/components.js';
import { candInfo } from '../services/assistant.js';
import { shops } from '../services/links.js';
import { openBoxsetEditor } from './boxsets.js';
import { state, idx, commit, findWorkByTmdb } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { FORMATS, EDITION_TYPES, newEdition, newInventory, isSeriesType } from '../core/model.js';
import { fold, uid, nowISO, parseNumber, isValidEan, todayISO, debounce } from '../core/util.js';
import { searchWorks, findByEan } from '../core/search.js';
import * as tmdb from '../services/tmdb.js';
import { createWorkFromTmdb, applyMatch } from '../services/enrich.js';
import { startScanner, cameraSupported, decodeImageFile } from '../services/barcode.js';
import { openEditionEditor } from './edition-editor.js';
import { openWorkEditor } from './work-editor.js';
import { go } from '../app.js';
import { openWishEditor } from './wishlist.js';
import { openFindToEdit } from './finder.js';
import { openPurchaseImport } from './purchase-import.js';

export const keepOnChange = true;
let mode = 'online';
let target = 'collection';
let pendingEan = null;
let onlineState = { q: '', results: [], loading: false, error: null };
let stopScan = null;

// ---------------------------------------------------------------- Formularteile
export function formatChoice(name = 'format', value = 'bluray') {
  return html`<div class="chips" role="radiogroup">${Object.entries(FORMATS).map(([k, v]) => html`<label class="chip" style="cursor:pointer"><input type="radio" name="${name}" value="${k}" ${raw(k === value ? 'checked' : '')} style="position:absolute;opacity:0;pointer-events:none">${v.label}</label>`)}</div>`;
}
export function editionTypeChoice(selected = []) {
  return html`<div class="chips">${Object.entries(EDITION_TYPES).filter(([k]) => k !== 'complete').map(([k, v]) => html`<label class="chip" style="cursor:pointer"><input type="checkbox" data-multi name="types" value="${k}" ${raw(selected.includes(k) ? 'checked' : '')} style="position:absolute;opacity:0;pointer-events:none">${v}</label>`)}</div>`;
}
/** Visuelles Feedback für Radio/Checkbox-Chips */
export function bindChipInputs(root) {
  const sync = () => root.querySelectorAll('label.chip > input').forEach(i => i.parentElement.setAttribute('aria-pressed', String(i.checked)));
  sync();
  return on(root, 'change', 'label.chip > input', sync);
}

function seasonPicker(seasonCount, selected = []) {
  const n = Math.max(seasonCount || 0, ...selected, 0);
  if (!n) return html`<div class="field"><label>Staffeln (z. B. 1–3)</label><input class="input" name="seasonsText" placeholder="leer lassen = unbekannt"></div>`;
  return html`<div class="field"><span class="label">Enthaltene Staffeln</span><div class="chips">${Array.from({ length: n }, (_, i) => i + 1).map(s => html`<label class="chip" style="cursor:pointer;min-width:44px;justify-content:center"><input type="checkbox" data-multi name="seasons" value="${s}" ${raw(selected.includes(s) ? 'checked' : '')} style="position:absolute;opacity:0;pointer-events:none">${s}</label>`)}</div></div>`;
}

// ---------------------------------------------------------------- TMDB → Sammlung/Wunschliste
export async function openTmdbAddSheet(tmdbType, tmdbId, { preset = {} } = {}) {
  const existing = findWorkByTmdb(tmdbType, tmdbId);
  if (existing && (preset.target || target) === 'wish') { openWishEditor({ workId: existing.id }); return; }
  if (existing) return openExistingSheet(existing, preset);
  let details = null;
  const sheet = openSheet({ title: 'Hinzufügen', full: true, content: html`<div class="loading"><span class="spinner"></span>Lade Filmdaten …</div>` });
  try {
    const d = tmdbType === 'tv' ? await tmdb.tvDetails(tmdbId) : await tmdb.movieDetails(tmdbId);
    details = tmdbType === 'tv' ? tmdb.mapTv(d) : tmdb.mapMovie(d);
  } catch (e) {
    paint(sheet.el, notice({ tone: 'err', iconName: 'alert', title: 'Filmdaten nicht verfügbar', body: e.message }));
    return;
  }
  const f = details.fields;
  // Duplikatprüfung gegen noch nicht abgeglichene Einträge (Titel + Jahr)
  const possible = [...state.works.values()].filter(w => !w.tmdbId && (fold(w.title) === fold(f.title) || fold(w.title) === fold(f.originalTitle) || (w.originalTitle && fold(w.originalTitle) === fold(f.originalTitle))) && (!w.year || !f.year || Math.abs(w.year - f.year) <= 1));
  const isTv = tmdbType === 'tv';
  const t = preset.target || target;
  paint(sheet.el, html`
    <div style="display:grid;grid-template-columns:88px 1fr;gap:14px;align-items:end;margin:6px 0 16px">
      <div class="cover" style="font-size:11px">${f.posterPath ? raw(`<img src="${tmdb.img(f.posterPath, 'w342')}" alt="" crossorigin="anonymous" data-fade>`) : html`<div class="cover-type"><div class="cover-type__title">${f.title}</div></div>`}</div>
      <div><div class="page-head__eyebrow">Edition bestätigen</div><div class="t-head">${f.title}</div><div class="t-caption" style="margin-top:4px">${[f.year, f.originalTitle !== f.title ? f.originalTitle : null, isTv ? `${f.seasonCount || '?'} Staffeln` : f.runtime ? f.runtime + ' Min.' : null].filter(Boolean).join(' · ')}</div>
      <div style="margin-top:8px"><span class="pill pill-ok">Film zugeordnet</span></div></div>
    </div>
    ${possible.length ? notice({ tone: 'warn', iconName: 'alert', title: 'Möglicherweise bereits vorhanden', body: html`${possible.map(w => html`<div>${w.title}${w.year ? ` (${w.year})` : ''} – ${ownership(w.id).label}</div>`)}<div class="t-small" style="margin-top:6px">Verknüpfe den vorhandenen Eintrag, statt ein Duplikat anzulegen.</div>`, actions: html`<button class="btn btn-sm btn-gold" data-action="link" data-id="${possible[0].id}">Verknüpfen & Edition hinzufügen</button>` }) : ''}
    <form id="add-form" onsubmit="return false" style="margin-top:16px">
      ${segmented('target', [{ value: 'collection', label: 'Sammlung' }, { value: 'wish', label: 'Wunschliste' }], t)}
      <input type="hidden" name="target" value="${t}">
      <div data-part="collection" ${raw(t === 'wish' ? 'hidden' : '')}>
        <div class="group-title t-label">Physisches Format</div>${formatChoice('format', preset.format || 'bluray')}
        <div class="group-title t-label">Edition</div>${editionTypeChoice(preset.types || [])}
        <div class="field" style="margin-top:12px"><label>Editionsbezeichnung (optional)</label><input class="input" name="label" placeholder="z. B. Limited Steelbook" value="${preset.label || ''}"></div>
        ${isTv ? html`<div style="margin-top:14px">${seasonPicker(f.seasonCount, preset.seasons || [])}</div>` : ''}
        <div class="group-title t-label">Besitzstatus</div>
        ${segmented('status', [{ value: 'owned', label: 'Im Bestand' }, { value: 'ordered', label: 'Bestellt' }], 'owned')}
        <input type="hidden" name="status" value="owned">
        <div class="field-row" style="margin-top:14px">
          <div class="field"><label>EAN / UPC</label><input class="input" name="ean" inputmode="numeric" value="${preset.ean || pendingEan || ''}"></div>
          <div class="field"><label>Kaufpreis (€)</label><input class="input" name="price" inputmode="decimal" placeholder="optional"></div>
        </div>
        <div class="field-row" style="margin-top:14px">
          <div class="field"><label>Kaufdatum</label><input class="input" type="date" name="purchaseDate" value="${todayISO()}"></div>
          <div class="field"><label>Händler</label><input class="input" name="retailer" placeholder="optional"></div>
        </div>
      </div>
      <div data-part="wish" ${raw(t === 'wish' ? '' : 'hidden')}>
        <div class="group-title t-label">Gewünschtes Format</div>${formatChoice('wishFormat', 'uhd')}
        <div style="margin-top:10px">${aiButton({ ...candInfo({ ...f, tmdbType }), directors: details.credits.filter(c => c.job === 'Director').map(c => c.name).slice(0, 2) }, { format: 'uhd', formatField: 'wishFormat', label: 'Unsicher? KI fragen: Blu-ray oder 4K' })}</div>
        <div class="field" style="margin-top:12px"><label>Gewünschte Edition (optional)</label><input class="input" name="editionWish" placeholder="z. B. Steelbook"></div>
        <div class="field" style="margin-top:12px"><label>EAN der gewünschten Fassung (optional)</label><input class="input" name="wishEan" inputmode="numeric" placeholder="z. B. aus der KI-Antwort" value="${preset.ean || pendingEan || ''}"><span class="hint">Wird beim Kauf in die Edition übernommen; ein Scan im Laden erkennt den Wunsch.</span></div>
        <div class="field-row" style="margin-top:14px">
          <div class="field"><label>Priorität</label><select class="input" name="priority"><option value="1">Hoch</option><option value="2" selected>Mittel</option><option value="3">Niedrig</option></select></div>
          <div class="field"><label>Wunschpreis (€)</label><input class="input" name="targetPrice" inputmode="decimal"></div>
        </div>
      </div>
      <div class="field" style="margin-top:14px"><label>Notiz</label><input class="input" name="notes" placeholder="optional"></div>
      <p class="hint" style="margin-top:14px">Details wie Ton, Bild oder Aufbewahrung können später ergänzt werden.</p>
      <button class="btn btn-primary btn-block" style="margin-top:14px" data-action="save">${icon('check', 19)}<span data-role="save-label">${t === 'wish' ? 'Vormerken' : 'Edition speichern'}</span></button>
    </form>`);
  hydrateImages(sheet.el);
  bindChipInputs(sheet.el);
  bindSegmented(sheet.el, (name, v) => {
    sheet.el.querySelector(`input[name=${name}]`).value = v;
    if (name === 'target') {
      sheet.el.querySelector('[data-part=collection]').hidden = v === 'wish';
      sheet.el.querySelector('[data-part=wish]').hidden = v !== 'wish';
      sheet.el.querySelector('[data-role=save-label]').textContent = v === 'wish' ? 'Vormerken' : 'Edition speichern';
    }
  });
  on(sheet.el, 'click', '[data-action=link]', async (e, b) => {
    b.disabled = true;
    try { await applyMatch(b.dataset.id, tmdbType, tmdbId); sheet.close(); toast('Eintrag mit TMDB verknüpft.'); openEditionEditor({ workId: b.dataset.id, preset: { ean: pendingEan || '' } }); pendingEan = null; }
    catch (err) { toast(err.message, { tone: 'err' }); b.disabled = false; }
  });
  on(sheet.el, 'click', '[data-action=save]', async (e, b) => {
    const d = formData(sheet.el.querySelector('#add-form'));
    if (d.target !== 'wish' && d.ean && !isValidEan(d.ean)) { toast('Die EAN hat keine gültige Prüfziffer.', { tone: 'warn' }); return; }
    const wishEan = (d.wishEan || '').replace(/\D/g, '');
    if (d.target === 'wish' && wishEan && !isValidEan(wishEan)) { toast('Die EAN hat keine gültige Prüfziffer – bitte prüfen.', { tone: 'warn' }); return; }
    b.disabled = true; b.innerHTML = '<span class="spinner"></span> Speichere …';
    const seasons = isTv ? (d.seasons?.length ? d.seasons.map(Number) : parseSeasonsText(d.seasonsText)) : [];
    try {
      const { work } = await createWorkFromTmdb(tmdbType, tmdbId, w => {
        const ops = [];
        if (d.notes) w.notes = d.notes;
        if (d.target === 'wish') {
          ops.push({ store: 'wishlist', put: { id: uid('wl'), workId: w.id, format: d.wishFormat, editionWish: d.editionWish, ean: wishEan, priority: +d.priority, targetPrice: parseNumber(d.targetPrice), notes: '', status: 'wanted', seasons: [], createdAt: nowISO(), updatedAt: nowISO() } });
        } else {
          const ed = newEdition({ workId: w.id, format: d.format, types: d.types || [], label: d.label.trim(), seasons, ean: (d.ean || '').replace(/\D/g, '') });
          ops.push({ store: 'editions', put: ed });
          ops.push({ store: 'inventory', put: newInventory({ editionId: ed.id, status: d.status, price: parseNumber(d.price), purchaseDate: d.purchaseDate, retailer: d.retailer }) });
        }
        return ops;
      });
      pendingEan = null;
      sheet.close();
      toast(d.target === 'wish' ? `„${work.title}“ steht auf der Wunschliste.` : `„${work.title}“ wurde hinzugefügt.`, { check: true });
      go(`/work/${work.id}`);
    } catch (err) {
      toast(err.message, { tone: 'err' });
      b.disabled = false; b.textContent = 'Erneut versuchen';
    }
  });
}

function parseSeasonsText(t) {
  const out = new Set();
  for (const part of String(t || '').split(/[,;]/)) {
    const r = part.trim().match(/^(\d+)\s*[–-]\s*(\d+)$/);
    if (r) for (let i = +r[1]; i <= +r[2] && i - r[1] < 60; i++) out.add(i);
    else if (/^\d+$/.test(part.trim())) out.add(+part.trim());
  }
  return [...out].sort((a, b) => a - b);
}
export { parseSeasonsText };

function openExistingSheet(w, preset) {
  const o = ownership(w.id);
  openSheet({
    title: 'Bereits vorhanden',
    content: html`<div style="display:grid;grid-template-columns:72px 1fr;gap:14px;align-items:center;margin:6px 0 18px">${cover(w)}<div><div class="t-head">${w.title}</div><div class="t-caption">${w.year || ''}</div><div style="margin-top:8px"><span class="status ${o.tone}" style="font-weight:600">${o.label}</span></div></div></div>
      <p class="t-muted t-small">Der Film ist bereits in deiner Datenbank gespeichert. Ein Werk wird nur einmal angelegt – du kannst aber weitere physische Editionen hinzufügen.</p>
      <div class="btn-row" style="margin-top:18px; flex-direction:column">
        <button class="btn btn-primary" data-action="edition">${icon('disc', 19)}Weitere Edition hinzufügen</button>
        ${!o.wish ? html`<button class="btn" data-action="wish">${icon('heart', 19)}${o.owned ? `Als Wunsch in anderem Format${o.blurayOnly ? ' (z. B. 4K UHD)' : ''}` : 'Auf die Wunschliste'}</button>` : html`<button class="btn" data-action="wish">${icon('heart', 19)}Wunsch bearbeiten</button>`}
        <a class="btn btn-ghost" href="#/work/${w.id}">Zum Film</a>
      </div>`,
    onMount(el, close) {
      on(el, 'click', '[data-action=edition]', () => { close(); openEditionEditor({ workId: w.id, preset: { ean: preset.ean || pendingEan || '' } }); pendingEan = null; });
      on(el, 'click', '[data-action=wish]', () => { close(); openWishEditor({ workId: w.id }); });
      on(el, 'click', 'a', () => close());
    },
  });
}

// ---------------------------------------------------------------- Barcode
/**
 * Barcode-Bereich: 1) Foto mit der normalen iPhone-Kamera (zuverlässig, keine Kamera-Freigabe nötig),
 * 2) optional Live-Scanner (startet erst auf Knopfdruck), 3) Nummer eintippen.
 */
function scanPanel() {
  return html`<div class="scan-panel">
    <label class="btn btn-primary btn-block scan-photo">${icon('camera', 20)}Barcode fotografieren<input class="sr-only" type="file" accept="image/*" capture="environment" data-scan-photo></label>
    <p class="hint scan-status" aria-live="polite" style="margin-top:8px">Öffnet die iPhone-Kamera. Den Barcode nah, gerade und scharf fotografieren – er darf das Bild ruhig füllen. Erkannt wird lokal auf dem iPhone.</p>
    <div class="scan-live" hidden><div class="scanner"><video playsinline muted></video><div class="scanner__frame"></div><div class="scanner__status">Kamera wird gestartet …</div></div></div>
    ${cameraSupported() ? html`<button type="button" class="btn btn-ghost btn-block" style="margin-top:10px" data-action="live-scan">${icon('barcode', 18)}Stattdessen live scannen</button>` : ''}
    <form class="field" style="margin-top:16px" data-form="ean" onsubmit="return false"><label>EAN / UPC eintippen</label><div style="display:flex;gap:8px"><input class="input" name="ean" inputmode="numeric" pattern="[0-9]*" placeholder="13-stellige Nummer" autocomplete="off"><button class="btn btn-primary" type="submit">Prüfen</button></div></form>
  </div>`;
}

/** Verdrahtet den Barcode-Bereich. onCode(ean) bei Erfolg. Rückgabe: Aufräumfunktion (stoppt die Kamera). */
function bindScanPanel(el, onCode) {
  let stop = null;
  const status = el.querySelector('.scan-status');
  const say = (t, warn = false) => { if (status) { status.textContent = t; status.classList.toggle('t-warn', warn); } };
  const finish = code => { stop?.(); stop = null; try { navigator.vibrate?.(30); } catch { /* */ } onCode(code); };
  const offs = [
    on(el, 'change', '[data-scan-photo]', async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      say('Barcode wird gelesen …');
      try {
        const code = await decodeImageFile(file, t => say(t));
        if (code) { say(`Erkannt: ${code}`); finish(code); }
        else say('Kein Barcode erkannt. Bitte noch einmal: näher heran, Barcode gerade und scharf, ohne Spiegelung – oder die Nummer unten eintippen.', true);
      } catch (err) { say(err.message, true); }
    }),
    on(el, 'click', '[data-action=live-scan]', async (e, b) => {
      b.hidden = true;
      const box = el.querySelector('.scan-live'); box.hidden = false;
      const st = box.querySelector('.scanner__status');
      try { stop = await startScanner(box.querySelector('video'), finish, t => { st.textContent = t; }); }
      catch (err) { st.textContent = err.message; }
    }),
    on(el, 'submit', '[data-form=ean]', e => {
      const v = e.target.closest('form').ean.value.replace(/\D/g, '');
      if (!isValidEan(v)) { toast('Ungültige EAN/UPC (Prüfziffer stimmt nicht).', { tone: 'warn' }); return; }
      finish(v);
    }),
  ];
  return () => { stop?.(); stop = null; offs.forEach(f => f()); };
}

export function openScannerSheet(onCode) {
  let cleanup = null;
  const sheet = openSheet({
    title: 'Barcode scannen',
    content: scanPanel(),
    onClose: () => cleanup?.(),
    onMount(el, close) {
      cleanup = bindScanPanel(el, code => { cleanup?.(); close(); onCode(code); });
    },
  });
  return sheet;
}

/** Ergebnis für eine unbekannte EAN: keine geratene Zuordnung, sondern bewusste Verknüpfung. */
export function openEanResultSheet(ean) {
  const hits = findByEan(ean);
  if (hits.length) {
    const wid = hits.find(h => h.workId)?.workId;
    if (wid) { go(`/work/${wid}`); return; }
    const box = hits.find(h => h.boxSetId); if (box) { go(`/boxsets/${box.boxSetId}`); return; }
  }
  const wished = [...state.wishlist.values()].find(x => x.status !== 'bought' && x.ean && x.ean === String(ean).replace(/\D/g, ''));
  if (wished && state.works.get(wished.workId)) { toast('Diese Fassung steht auf deiner Wunschliste.', { check: true }); go(`/work/${wished.workId}`); return; }
  const shopsForEan = [...shops().filter(x => x.enabled).map(x => ({ name: x.name, url: x.url.replace('{q}', encodeURIComponent(ean)) })), { name: 'Google', url: `https://www.google.com/search?q=${encodeURIComponent(ean)}` }];
  const online = tmdb.hasKey() && navigator.onLine;
  let seq = 0;
  openSheet({
    title: `EAN ${ean}`,
    content: html`
      ${notice({ iconName: 'barcode', title: 'Diese Nummer ist noch nicht in deiner Sammlung', body: 'Kostenlose Produktdatenbanken kennen deutsche Film-EANs kaum, und medimops oder Amazon bieten keine freie Schnittstelle. Schau deshalb kurz beim Shop nach, was es ist – und wähle es dann hier aus. Danach erkennt CINEVAULT die Nummer bei jedem Scan.' })}
      <div class="group-title t-label">1 · Was ist das?</div>
      <div class="pills ean-shops">${shopsForEan.map(x => html`<a class="btn btn-sm" href="${x.url}" target="_blank" rel="noopener">${icon('external', 15)}${x.name}</a>`)}${aiButton({ ean }, { label: 'KI fragen' })}</div>
      <div class="group-title t-label">2 · Titel auswählen</div>
      <input class="input" data-role="q" type="search" placeholder="${online ? 'Titel eingeben, z. B. X-Men' : 'Titel in deiner Sammlung suchen'}" autocomplete="off" enterkeyhint="search">
      <div data-role="hits" style="margin-top:6px"></div>
      <div data-role="online"></div>
      <div class="group-title t-label">Oder</div>
      <div class="btn-row" style="flex-direction:column">
        <button class="btn" data-action="boxset">${icon('box', 18)}Boxset / Trilogie mit dieser EAN anlegen</button>
        <button class="btn" data-action="manual">${icon('edit', 18)}Manuell anlegen</button>
      </div>
      <p class="hint" style="margin-top:12px">Shop- und Websuche öffnen sich im Browser; übertragen wird dabei nur die Nummer.</p>`,
    onMount(el, close) {
      const hitsEl = el.querySelector('[data-role=hits]');
      const onlineEl = el.querySelector('[data-role=online]');
      const row = (attrs, c, sub, end) => html`<button type="button" class="row row--compact" style="width:100%;text-align:left" ${raw(attrs)}><div class="cover">${c.posterPath ? raw(`<img src="${tmdb.img(c.posterPath, 'w92')}" alt="" loading="lazy" crossorigin="anonymous" data-fade>`) : ''}</div><div class="row__main"><div class="row__title">${c.title || c.name}</div><div class="row__sub">${sub}</div></div><div class="row__end">${icon(end, 18)}</div></button>`;
      const searchOnline = debounce(async q => {
        const my = ++seq;
        if (!online || q.trim().length < 2) { onlineEl.innerHTML = ''; return; }
        paint(onlineEl, html`<div class="loading" style="padding:10px 0"><span class="spinner"></span>Suche bei TMDB …</div>`);
        try {
          const [cols, titles] = await Promise.all([tmdb.searchCollections(q).catch(() => []), tmdb.searchMulti(q)]);
          if (my !== seq) return;
          const fresh = titles.filter(c => !findWorkByTmdb(c.tmdbType, c.tmdbId)).slice(0, 8);
          paint(onlineEl, (cols.length || fresh.length) ? html`<div class="group-title t-label">Bei TMDB</div><div class="rows">
            ${cols.slice(0, 3).map(c => html`<button type="button" class="row row--compact" style="width:100%;text-align:left" data-ean-col="${c.id}" data-name="${c.name}"><div class="cover">${c.posterPath ? raw(`<img src="${tmdb.img(c.posterPath, 'w92')}" alt="" loading="lazy" crossorigin="anonymous" data-fade>`) : ''}</div><div class="row__main"><div class="row__title">${c.name}</div><div class="row__sub">Filmreihe → als Boxset mit dieser EAN anlegen</div></div><div class="row__end">${icon('box', 18)}</div></button>`)}
            ${fresh.map(c => row(`data-ean-tmdb="${c.tmdbType}:${c.tmdbId}"`, c, [c.year, c.tmdbType === 'tv' ? 'Serie' : 'Film', 'neu anlegen'].filter(Boolean).join(' · '), 'plus'))}</div>`
            : html`<p class="t-muted t-small" style="padding:8px 0">Bei TMDB nichts gefunden.</p>`);
        } catch (err) { if (my === seq) paint(onlineEl, html`<p class="t-muted t-small" style="padding:8px 0">TMDB: ${err.message}</p>`); }
      }, 350);
      on(el, 'input', '[data-role=q]', e => {
        const res = searchWorks(e.target.value, { limit: 8 }).filter(r => !r.partial);
        paint(hitsEl, res.length ? html`<div class="group-title t-label">In deiner Sammlung · EAN zuordnen</div><div class="rows">${res.map(r => html`<button class="row row--compact" style="width:100%;text-align:left" data-link="${r.work.id}">${cover(r.work)}<div class="row__main"><div class="row__title">${r.work.title}</div><div class="row__sub">${r.work.year || ''} ${formatBadges(ownership(r.work.id).formats)}</div></div><div class="row__end">${icon('link', 18)}</div></button>`)}</div>` : '');
        hydrateImages(hitsEl);
        searchOnline(e.target.value);
      });
      on(el, 'click', '[data-link]', (e, b) => { close(); linkEanToWork(b.dataset.link, ean); });
      on(el, 'click', '[data-ean-tmdb]', (e, b) => { const [t, id] = b.dataset.eanTmdb.split(':'); pendingEan = ean; close(); openTmdbAddSheet(t, +id, { preset: { target, ean } }); });
      on(el, 'click', '[data-ean-col]', (e, b) => { close(); openBoxsetEditor({ ean, title: b.dataset.name, collectionId: +b.dataset.eanCol, format: 'bluray' }); });
      on(el, 'click', '[data-action=boxset]', () => { close(); openBoxsetEditor({ ean }); });
      on(el, 'click', '[data-action=manual]', () => { close(); openWorkEditor({ preset: { ean } }); });
    },
  });
}

function linkEanToWork(workId, ean) {
  const eds = (idx.editionsByWork.get(workId) || []).filter(e => !e.ean);
  const w = state.works.get(workId);
  openSheet({
    title: 'EAN zuordnen',
    content: html`<p class="t-muted t-small" style="margin-bottom:12px">Zu welcher Edition von „${w.title}“ gehört die EAN ${ean}?</p>
      <div class="group">${eds.map(e => html`<button class="cell cell--plain" data-ed="${e.id}"><span class="cell__main"><span class="cell__title">${FORMATS[e.format].label}</span><div class="cell__sub">${e.label || (e.types || []).map(t => EDITION_TYPES[t]).join(', ') || 'Standard'}</div></span>${icon('chevronRight', 18)}</button>`)}
      <button class="cell cell--plain" data-ed="new"><span class="cell__main"><span class="cell__title t-gold">Neue Edition mit dieser EAN anlegen</span></span>${icon('plus', 18)}</button></div>`,
    onMount(el, close) {
      on(el, 'click', '[data-ed]', async (e, b) => {
        close();
        if (b.dataset.ed === 'new') { openEditionEditor({ workId, preset: { ean } }); return; }
        const ed = state.editions.get(b.dataset.ed);
        await commit([{ store: 'editions', put: { ...ed, ean, updatedAt: nowISO() } }]);
        toast('EAN gespeichert.', { check: true });
        go(`/work/${workId}?edit=${ed.id}`);
      });
    },
  });
}

// ---------------------------------------------------------------- Seite
async function runOnline(root, q) {
  const digits = String(q).replace(/[\s-]/g, '');
  if (/^\d{8,14}$/.test(digits) && isValidEan(digits)) { onlineState = { q: '', results: [], loading: false, error: null }; drawOnline(root); openEanResultSheet(digits); return; } // Barcode-Nummer eingetippt
  onlineState = { q, results: [], loading: true, error: null };
  drawOnline(root);
  try { onlineState.results = await tmdb.searchMulti(q); }
  catch (e) { onlineState.error = e.message; }
  onlineState.loading = false;
  drawOnline(root);
}

function drawOnline(root) {
  const box = root.querySelector('#online-results');
  if (!box) return;
  const s = onlineState;
  paint(box, s.loading ? html`<div class="loading"><span class="spinner"></span>Suche bei TMDB …</div>`
    : s.error ? notice({ tone: 'err', iconName: 'alert', body: s.error })
    : s.q && !s.results.length ? html`<p class="t-muted t-small" style="margin-top:16px">Keine Treffer für „${s.q}“.</p>`
    : html`<div class="rows">${s.results.map(c => {
      const local = findWorkByTmdb(c.tmdbType, c.tmdbId);
      const ai = target === 'wish' ? html`<div class="row-ai">${aiButton(local ? local.id : candInfo(c), { format: local && ownership(local.id).blurayOnly ? 'uhd' : null, label: 'Blu-ray oder 4K? KI fragen' })}</div>` : '';
      return html`<div class="row-wrap${ai ? ' has-ai' : ''}"><button class="row row--detailed" style="width:100%;text-align:left" data-tmdb="${c.tmdbType}:${c.tmdbId}">
        <div class="cover"><div class="cover-type"><div class="cover-type__title">${c.title}</div><div class="cover-type__year">${c.year || ''}</div></div>${c.posterPath ? raw(`<img src="${tmdb.img(c.posterPath, 'w185')}" alt="" loading="lazy" crossorigin="anonymous" data-fade>`) : ''}</div>
        <div class="row__main"><div class="row__title">${c.title}</div><div class="row__sub">${[c.year, c.originalTitle !== c.title ? c.originalTitle : null, c.tmdbType === 'tv' ? 'Serie' : 'Film'].filter(Boolean).join(' · ')}</div>
        ${local ? html`<div class="row__sub"><span class="status ${ownership(local.id).tone}">${ownership(local.id).label}</span></div>` : ''}</div>
        <div class="row__end">${icon(local ? 'chevronRight' : 'plus', 20)}</div></button>${ai}</div>`;
    })}</div>`);
}

export function render(root, params, query) {
  if (query.mode) mode = query.mode;
  target = query.target || 'collection';
  if (query.q) onlineState.q = query.q;
  stopScan?.(); stopScan = null;
  const hasKey = tmdb.hasKey();
  paint(root, html`
    ${topbar({ title: 'Hinzufügen', back: true })}
    <div class="page-title"><h1>${target === 'wish' ? 'Zur Wunschliste' : 'Film hinzufügen'}</h1></div>
    ${segmented('mode', [{ value: 'online', label: 'Online' }, { value: 'imdb', label: 'IMDb-Link' }, { value: 'scan', label: 'Barcode' }, { value: 'manual', label: 'Manuell' }], mode)}
    <div id="mode" style="margin-top:20px"></div>`);
  const box = root.querySelector('#mode');
  const draw = () => {
    stopScan?.(); stopScan = null;
    if (mode === 'online') {
      paint(box, hasKey ? html`
        ${pendingEan ? notice({ iconName: 'barcode', body: html`EAN <strong style="display:inline">${pendingEan}</strong> wird der neuen Edition zugeordnet.` }) : ''}
        <form class="searchbox" data-form="online" onsubmit="return false" style="margin-top:${pendingEan ? 14 : 0}px">${icon('search', 20, 'i-search')}<input class="input" name="q" type="search" enterkeyhint="search" placeholder="Titel eingeben" value="${onlineState.q}" autocomplete="off" style="padding-right:128px"><div class="searchbox__end"><button type="button" class="icon-btn" data-action="clear-online" aria-label="Eingabe löschen" ${raw(onlineState.q ? '' : 'hidden')}>${icon('close', 18)}</button><button class="btn btn-sm btn-primary" style="margin-right:4px">Suchen</button></div></form>
        <p class="hint" style="margin-top:8px">Durchsucht The Movie Database (TMDB). Vor dem Speichern wird geprüft, ob der Film schon vorhanden ist.</p>
        <div id="online-results" style="margin-top:12px"></div>`
        : notice({ iconName: 'key', title: 'TMDB-Schlüssel erforderlich', body: 'Für die Online-Suche benötigst du einen kostenlosen TMDB-API-Schlüssel. Ohne Schlüssel kannst du Filme jederzeit manuell anlegen.', actions: html`<a class="btn btn-gold btn-sm" href="#/settings?s=api">Einrichten</a><button class="btn btn-sm" data-mode="manual">Manuell anlegen</button>` }));
      if (hasKey) { drawOnline(root); if (onlineState.q && !onlineState.results.length && !onlineState.loading && !onlineState.error) runOnline(root, onlineState.q); }
    } else if (mode === 'imdb') {
      paint(box, html`<form data-form="imdb" onsubmit="return false"><div class="field"><label>IMDb-Link oder IMDb-ID</label><input class="input" name="url" placeholder="https://www.imdb.com/title/tt0172495/" autocomplete="off" inputmode="url"></div>
        <button class="btn btn-primary btn-block" style="margin-top:14px">Film suchen</button></form>
        <p class="hint" style="margin-top:8px">Die IMDb-ID (tt…) wird aus dem Link gelesen und über TMDB nachgeschlagen.</p>
        <div id="online-results" style="margin-top:14px"></div>`);
    } else if (mode === 'scan') {
      paint(box, html`${scanPanel()}
        <p class="hint" style="margin-top:10px">Die Erkennung läuft lokal über eine mitgelieferte, kostenlose Bibliothek (ZXing). Es werden keine Bilder übertragen.</p>`);
      stopScan = bindScanPanel(box, code => handleEan(code));
    } else {
      paint(box, html`<p class="t-muted" style="margin-bottom:16px">Lege einen Film oder eine Serie vollständig ohne Internet an. Alle Angaben außer dem Titel sind optional.</p>
        <button class="btn btn-primary btn-block" data-action="manual-form">${icon('edit', 19)}Formular öffnen</button>`);
    }
    hydrateImages(box);
  };
  const handleEan = code => {
    const hits = findByEan(code);
    if (hits.length) { toast('Diese EAN ist bereits in deiner Sammlung.', { tone: 'ok' }); openEanResultSheet(code); return; }
    openEanResultSheet(code);
  };
  draw();
  const offs = [
    bindSegmented(root, (name, v) => { if (name === 'mode') { mode = v; draw(); } }),
    on(root, 'click', '[data-mode]', (e, b) => { mode = b.dataset.mode; renderModeSeg(root); draw(); }),
    on(root, 'input', '[data-form=online] input[name=q]', e => { const x = root.querySelector('[data-action=clear-online]'); if (x) x.hidden = !e.target.value; }),
    on(root, 'click', '[data-action=clear-online]', () => {
      onlineState = { q: '', results: [], loading: false, error: null };
      const i = root.querySelector('[data-form=online] input[name=q]'); i.value = ''; i.focus();
      root.querySelector('[data-action=clear-online]').hidden = true;
      drawOnline(root);
    }),
    on(root, 'submit', '[data-form=online]', e => { const q = e.target.closest('form').q.value.trim(); if (q) { e.target.closest('form').q.blur(); runOnline(root, q); } }),
    on(root, 'submit', '[data-form=imdb]', async e => {
      const v = e.target.closest('form').url.value;
      const id = (v.match(/tt\d{5,10}/) || [])[0];
      if (!id) { toast('Keine gültige IMDb-ID gefunden (Format tt1234567).', { tone: 'warn' }); return; }
      if (!hasKey) { toast('Für die Suche ist ein TMDB-Schlüssel nötig.', { tone: 'warn' }); return; }
      onlineState = { q: id, results: [], loading: true, error: null };
      drawOnline(root);
      try {
        onlineState.results = await tmdb.findByImdb(id);
        if (onlineState.results.length === 1) { onlineState.loading = false; drawOnline(root); openTmdbAddSheet(onlineState.results[0].tmdbType, onlineState.results[0].tmdbId); return; }
      } catch (err) { onlineState.error = err.message; }
      onlineState.loading = false; drawOnline(root);
    }),
    on(root, 'click', '[data-tmdb]', (e, b) => { const [t, id] = b.dataset.tmdb.split(':'); openTmdbAddSheet(t, +id, { preset: { target } }); }),
    on(root, 'click', '[data-action=manual-form]', () => openWorkEditor({ preset: { target, ean: pendingEan || '' } })),
  ];
  return () => { stopScan?.(); stopScan = null; offs.forEach(f => f()); };
}

function renderModeSeg(root) {
  root.querySelectorAll('[data-seg=mode] button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === mode)));
}
void isSeriesType;

/** Plus-Aktion: Scan, Titelsuche, IMDb-Link, manuell, Import */
export function openAddMenu(target = '') {
  const t = target === 'wish' ? '&target=wish' : '';
  openSheet({
    title: target === 'wish' ? 'Wunsch hinzufügen' : 'Hinzufügen',
    content: html`<div class="group">
      <a class="cell" href="#/add?mode=scan${t}"><span class="cell__icon">${icon('scan', 18)}</span><span class="cell__main"><span class="cell__title">Barcode scannen</span><div class="cell__sub">EAN/UPC mit der Kamera erfassen</div></span>${icon('chevronRight', 18)}</a>
      <a class="cell" href="#/add?mode=online${t}"><span class="cell__icon">${icon('search', 18)}</span><span class="cell__main"><span class="cell__title">Titel suchen</span><div class="cell__sub">Online in TMDB – Cover und Daten automatisch</div></span>${icon('chevronRight', 18)}</a>
      <a class="cell" href="#/add?mode=imdb${t}"><span class="cell__icon">${icon('link', 18)}</span><span class="cell__main"><span class="cell__title">IMDb-Link einfügen</span></span>${icon('chevronRight', 18)}</a>
      <a class="cell" href="#/add?mode=manual${t}"><span class="cell__icon">${icon('edit', 18)}</span><span class="cell__main"><span class="cell__title">Manuell anlegen</span><div class="cell__sub">Ohne Internet</div></span>${icon('chevronRight', 18)}</a>
      ${target === 'wish' ? '' : html`<button class="cell" data-action="find-edit"><span class="cell__icon">${icon('camera', 18)}</span><span class="cell__main"><span class="cell__title">Erfassten Film bearbeiten</span><div class="cell__sub">Per Cover-Foto, Barcode oder Titel finden</div></span>${icon('chevronRight', 18)}</button>`}
      ${target === 'wish' ? '' : html`<button class="cell" data-action="purchases"><span class="cell__icon">${icon('cart', 18)}</span><span class="cell__main"><span class="cell__title">Käufe importieren</span><div class="cell__sub">JSON aus deinen Rechnungen – Preis, Datum, Händler</div></span>${icon('chevronRight', 18)}</button>`}
      ${target === 'wish' ? '' : html`<a class="cell" href="#/data"><span class="cell__icon">${icon('upload', 18)}</span><span class="cell__main"><span class="cell__title">Liste importieren</span><div class="cell__sub">TXT, CSV, JSON oder Backup</div></span>${icon('chevronRight', 18)}</a>`}
    </div>`,
    onMount(el, close) { on(el, 'click', 'a', () => close()); on(el, 'click', '[data-action=find-edit]', () => { close(); openFindToEdit('photo'); }); on(el, 'click', '[data-action=purchases]', () => { close(); openPurchaseImport(); }); },
  });
}
