// Physische Edition anlegen/bearbeiten (alle Angaben optional, nichts wird erfunden)
import { html, on, raw, formData } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, toast, confirmDialog, segmented, bindSegmented, hydrateImages } from '../ui/components.js';
import { state, idx, commit, saveEdition, deleteEditionOps, touchWork } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { FORMATS, CONDITIONS, newEdition, newInventory, isSeriesType } from '../core/model.js';
import { parseNumber, isValidEan, nowISO } from '../core/util.js';
import { saveUserImage, forgetImageUrl } from '../services/images.js';
import * as db from '../core/db.js';
import { formatChoice, editionTypeChoice, bindChipInputs, parseSeasonsText } from './add.js';

let pendingPhoto = null;
/** Foto (z. B. aus „Cover-Foto erkennen“) für den nächsten geöffneten Editor vormerken */
export function setPendingPhoto(file) { pendingPhoto = file; }

const txt = (name, label, value, attrs = '') => html`<div class="field"><label>${label}</label><input class="input" name="${name}" value="${value ?? ''}" ${raw(attrs)}></div>`;
const chk = (name, label, checked) => html`<label class="check"><input type="checkbox" name="${name}" ${raw(checked ? 'checked' : '')}>${label}</label>`;

export function openEditionEditor({ workId, editionId = null, preset = {}, onSaved } = {}) {
  const work = state.works.get(workId);
  const existing = editionId ? state.editions.get(editionId) : null;
  const ed = existing ? { ...existing } : newEdition({ workId, ...preset, types: preset.types || [], seasons: preset.seasons || [] });
  const inBox = !!ed.boxSetId;
  const invEx = existing ? idx.inventoryByEdition.get(existing.id) : null;
  const inv = invEx ? { ...invEx } : newInventory({ editionId: ed.id, status: preset.status || 'owned' });
  const isTv = isSeriesType(work.type);
  const knownSeasons = (idx.seasonsByWork.get(workId) || []).filter(s => s.number > 0).map(s => s.number);
  const seasonMax = Math.max(work.seasonCount || 0, knownSeasons.length, ...(ed.seasons || []), 0);
  const prevOwn = ownership(workId);
  let newImage = pendingPhoto;
  pendingPhoto = null;

  const sheet = openSheet({
    title: existing ? 'Edition bearbeiten' : 'Neue Edition', full: true,
    primary: { label: 'Sichern', onClick: () => save() },
    content: html`<form id="ed-form" onsubmit="return false">
      <p class="t-caption" style="margin:2px 0 14px">${work.title}${work.year ? ` (${work.year})` : ''}${inBox ? ` · Teil des Boxsets „${state.boxsets.get(ed.boxSetId)?.title || ''}“` : ''}</p>
      <div class="t-label" style="margin-bottom:8px">Format</div>
      ${formatChoice('format', ed.format)}
      <div class="group-title t-label">Edition</div>
      ${editionTypeChoice(ed.types)}
      <div style="margin-top:12px">${txt('label', 'Editionsbezeichnung', ed.label, 'placeholder="z. B. 4K UHD Steelbook"')}</div>
      ${isTv ? html`<div class="group-title t-label">Staffeln</div>${seasonMax ? html`<div class="chips">${Array.from({ length: seasonMax }, (_, i) => i + 1).map(s => html`<label class="chip" style="cursor:pointer;min-width:44px;justify-content:center"><input type="checkbox" data-multi name="seasons" value="${s}" ${raw((ed.seasons || []).includes(s) ? 'checked' : '')} style="position:absolute;opacity:0;pointer-events:none">${s}</label>`)}</div>` : txt('seasonsText', 'Staffeln (z. B. 1–3)', (ed.seasons || []).join(', '))}<p class="hint" style="margin-top:6px">Nur tatsächlich enthaltene Staffeln markieren.</p>` : ''}
      ${!inBox ? html`<div class="group-title t-label">Besitz</div>
        ${segmented('status', [{ value: 'owned', label: 'Im Bestand' }, { value: 'ordered', label: 'Bestellt' }], inv.status)}
        <input type="hidden" name="status" value="${inv.status}">
        <div class="field-row" style="margin-top:14px">${txt('purchaseDate', 'Kaufdatum', inv.purchaseDate, 'type="date"')}${txt('price', 'Kaufpreis (€)', inv.price != null ? String(inv.price).replace('.', ',') : '', 'inputmode="decimal"')}</div>
        <div class="field-row" style="margin-top:14px">${txt('retailer', 'Händler', inv.retailer)}<div class="field"><label>Zustand</label><select class="input" name="condition"><option value="">–</option>${CONDITIONS.map(c => html`<option ${raw(inv.condition === c ? 'selected' : '')}>${c}</option>`)}</select></div></div>
        <div style="margin-top:14px">${txt('location', 'Aufbewahrungsort', inv.location, 'placeholder="z. B. Regal 2, Fach 3"')}</div>` : ''}
      <div class="group-title t-label">Produkt</div>
      <div class="field-row">${txt('ean', 'EAN / UPC', ed.ean, 'inputmode="numeric"')}${txt('region', 'Regionalcode', ed.region, 'placeholder="B / A / frei"')}</div>
      <div class="field-row" style="margin-top:14px">${txt('studio', 'Label', ed.studio)}${txt('manufacturer', 'Hersteller / Vertrieb', ed.manufacturer)}</div>
      <div class="field-row" style="margin-top:14px">${txt('releaseDate', 'Veröffentlichung', ed.releaseDate, 'type="date"')}${txt('discs', 'Anzahl Discs', ed.discs ?? '', 'inputmode="numeric"')}</div>
      <div class="group-title t-label">Bild</div>
      <div class="field-row">${txt('resolution', 'Auflösung', ed.resolution, 'placeholder="2160p / 1080p"')}${txt('aspectRatio', 'Bildformat', ed.aspectRatio, 'placeholder="2,39:1"')}</div>
      <div class="chips" style="margin-top:10px">${chk('hdr10', 'HDR10', ed.hdr10)}${chk('hdr10plus', 'HDR10+', ed.hdr10plus)}${chk('dolbyVision', 'Dolby Vision', ed.dolbyVision)}</div>
      <div class="group-title t-label">Ton & Untertitel</div>
      ${txt('audioFormats', 'Tonformate', ed.audioFormats, 'placeholder="z. B. Dolby TrueHD 7.1"')}
      <div class="chips" style="margin-top:10px">${chk('atmos', 'Dolby Atmos', ed.atmos)}${chk('dtsx', 'DTS:X', ed.dtsx)}</div>
      <div style="margin-top:14px">${txt('audioTracks', 'Tonspuren', ed.audioTracks, 'placeholder="Deutsch, Englisch …"')}</div>
      <div style="margin-top:14px">${txt('subtitles', 'Untertitel', ed.subtitles)}</div>
      <div class="field" style="margin-top:14px"><label>Bonusmaterial</label><textarea class="input" name="bonus" rows="3">${ed.bonus || ''}</textarea></div>
      <div class="group-title t-label">Eigenes Coverfoto</div>
      <div style="display:flex;gap:14px;align-items:center">
        <div style="width:70px" data-role="thumb">${newImage ? html`<div class="cover"><img src="${URL.createObjectURL(newImage)}" alt="" class="loaded"></div>` : ed.coverImageId ? html`<div class="cover"><img data-user-img="${ed.coverImageId}" alt="" data-fade></div>` : html`<div class="cover"><div class="cover-type"></div></div>`}</div>
        <div style="display:flex;flex-direction:column;gap:8px;flex:1">
          <label class="btn btn-sm" style="cursor:pointer">${icon('camera', 17)}Foto aufnehmen / wählen<input type="file" accept="image/*" name="photo" hidden></label>
          ${ed.coverImageId ? html`<button type="button" class="btn btn-sm btn-ghost" data-action="rm-photo">Foto entfernen</button>` : ''}
          <span class="hint">Verpackungsfoto – getrennt vom automatisch importierten Filmposter.</span>
        </div>
      </div>
      <div class="field" style="margin-top:18px"><label>Persönliche Notizen</label><textarea class="input" name="notes" rows="3">${ed.notes || ''}</textarea></div>
      ${existing ? html`<button type="button" class="btn btn-danger btn-block" style="margin-top:26px" data-action="delete">${icon('trash', 18)}Edition löschen</button>` : ''}
    </form>`,
    onMount(el) {
      bindChipInputs(el);
      hydrateImages(el);
      bindSegmented(el, (name, v) => { el.querySelector(`input[name=${name}]`).value = v; });
      on(el, 'change', 'input[name=photo]', e => {
        const f = e.target.files[0]; if (!f) return;
        newImage = f;
        const url = URL.createObjectURL(f);
        el.querySelector('[data-role=thumb]').innerHTML = `<div class="cover"><img src="${url}" alt="" class="loaded"></div>`;
      });
      on(el, 'click', '[data-action=rm-photo]', () => { newImage = 'remove'; el.querySelector('[data-role=thumb]').innerHTML = '<div class="cover"><div class="cover-type"></div></div>'; });
      on(el, 'click', '[data-action=delete]', async () => {
        if (!(await confirmDialog({ title: 'Edition löschen?', text: 'Die Edition wird aus deiner Sammlung entfernt. Das Werk mit seinen Filmdaten bleibt erhalten.', confirm: 'Löschen', danger: true }))) return;
        await commit(deleteEditionOps(ed.id), { reason: 'delete' });
        sheet.close(); toast('Edition gelöscht.');
      });
    },
  });

  async function save() {
    const d = formData(sheet.el.querySelector('#ed-form'));
    const ean = (d.ean || '').replace(/\D/g, '');
    if (ean && !isValidEan(ean)) { toast('Die EAN/UPC hat keine gültige Prüfziffer.', { tone: 'warn' }); return false; }
    const next = {
      ...ed, format: d.format, types: d.types || [], label: d.label.trim(), ean,
      seasons: isTv ? (d.seasons ? d.seasons.map(Number) : parseSeasonsText(d.seasonsText)) : [],
      region: d.region.trim(), studio: d.studio.trim(), manufacturer: d.manufacturer.trim(), releaseDate: d.releaseDate,
      discs: d.discs ? parseInt(d.discs, 10) || null : null, resolution: d.resolution.trim(), aspectRatio: d.aspectRatio.trim(),
      hdr10: !!d.hdr10, hdr10plus: !!d.hdr10plus, dolbyVision: !!d.dolbyVision, audioFormats: d.audioFormats.trim(), atmos: !!d.atmos, dtsx: !!d.dtsx,
      audioTracks: d.audioTracks.trim(), subtitles: d.subtitles.trim(), bonus: d.bonus.trim(), notes: d.notes.trim(),
    };
    if (newImage === 'remove' && next.coverImageId) { await db.del('images', next.coverImageId); forgetImageUrl(next.coverImageId); next.coverImageId = null; }
    else if (newImage instanceof File) {
      try {
        const rec = await saveUserImage(newImage, { type: 'edition', id: next.id });
        if (next.coverImageId) { await db.del('images', next.coverImageId); forgetImageUrl(next.coverImageId); }
        next.coverImageId = rec.id;
      } catch { toast('Foto konnte nicht gespeichert werden.', { tone: 'err' }); }
    }
    let invNext = null;
    if (!inBox) {
      invNext = { ...inv, status: d.status, purchaseDate: d.purchaseDate, price: parseNumber(d.price), retailer: d.retailer.trim(), condition: d.condition, location: d.location.trim() };
    }
    const extra = [];
    // Wunschlisteneintrag beim Kauf übernehmen
    const wish = idx.wishByWork.get(workId);
    if (wish && wish.status !== 'bought' && (!invNext || invNext.status === 'owned')) extra.push({ store: 'wishlist', put: { ...wish, status: 'bought', updatedAt: nowISO() } });
    await saveEdition(next, invNext, extra);
    toast(existing ? 'Edition gespeichert.' : 'Edition hinzugefügt.', { check: true });
    onSaved?.(next);
    // 4K-Upgrade abschließen
    if (!existing && next.format === 'uhd' && prevOwn.blurayOnly && (!invNext || invNext.status === 'owned')) {
      setTimeout(() => upgradeFollowUp(workId), 400);
    }
    return true;
  }
}

async function upgradeFollowUp(workId) {
  const w = state.works.get(workId);
  const blurays = ownership(workId).ownedEditions.filter(e => e.format === 'bluray' && !e.boxSetId);
  if (w.upgrade?.status && w.upgrade.status !== 'done') {
    await commit([{ store: 'works', put: touchWork({ ...w, upgrade: { ...w.upgrade, status: 'done' } }) }], { reason: 'upgrade' });
  }
  if (!blurays.length) return;
  const remove = await confirmDialog({
    title: '4K-Upgrade abgeschlossen', text: `Soll die bisherige Blu-ray von „${w.title}“ im Bestand bleiben?`,
    confirm: 'Blu-ray entfernen', cancel: 'Blu-ray behalten', danger: true,
  });
  if (remove) {
    await commit(blurays.flatMap(e => deleteEditionOps(e.id)), { reason: 'delete' });
    toast('Blu-ray aus dem Bestand entfernt.');
  }
}
