// Boxsets: physische Sammlungen mehrerer Werke/Staffeln – ohne Doppelzählung der Inhalte
import { html, render as paint, on, raw, formData } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, pageTitle, cover, formatBadge, empty, openSheet, toast, confirmDialog, hydrateImages, notice } from '../ui/components.js';
import { state, idx, commit } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { searchWorks } from '../core/search.js';
import { FORMATS, CONDITIONS, newEdition, newInventory, seasonsLabel, isSeriesType } from '../core/model.js';
import { compareText, uid, nowISO, parseNumber, fmtMoney, fmtDate, isValidEan, fmtNumber } from '../core/util.js';
import { formatChoice, editionTypeChoice, bindChipInputs } from './add.js';
import { saveUserImage } from '../services/images.js';
import * as db from '../core/db.js';
import * as tmdb from '../services/tmdb.js';
import { createWorkFromTmdb } from '../services/enrich.js';
import { debounce } from '../core/util.js';
import { go } from '../app.js';

function contentsOf(boxId) {
  return (idx.editionsByBoxSet.get(boxId) || []).map(e => ({ e, w: state.works.get(e.workId) })).filter(x => x.w).sort((a, b) => (a.w.year || 0) - (b.w.year || 0) || compareText(a.w.sortKey, b.w.sortKey));
}

function listView(root) {
  const boxes = [...state.boxsets.values()].sort((a, b) => compareText(a.title, b.title));
  paint(root, html`
    ${topbar({ title: 'Boxsets', back: true, end: html`<button class="icon-btn" data-action="new" aria-label="Neues Boxset">${icon('plus', 22)}</button>` })}
    ${pageTitle('Boxsets', `${fmtNumber(boxes.length)} physische Boxsets`)}
    ${notice({ iconName: 'info', body: 'Ein Boxset zählt als ein physisches Objekt. Die enthaltenen Filme werden als Werke einzeln geführt, aber nicht doppelt als Editionen gezählt. Deine Sammlungsliste enthielt keine ausdrücklichen Boxset-Angaben – lege Boxsets hier bei Bedarf an (z. B. aus vorhandenen Editionen).' })}
    <div style="margin-top:16px">${boxes.length ? html`<div class="rows">${boxes.map(b => {
      const c = contentsOf(b.id); const inv = idx.inventoryByBoxSet.get(b.id);
      return html`<a class="row" href="#/boxsets/${b.id}">${b.coverImageId ? html`<div class="cover"><img data-user-img="${b.coverImageId}" alt="" data-fade></div>` : c[0] ? cover(c[0].w) : html`<div class="cover"><div class="cover-type"><div class="cover-type__title">${b.title}</div></div></div>`}
        <div class="row__main"><div class="row__title">${b.title}</div><div class="row__sub">${formatBadge(b.format)}<span>${c.length} ${c.length === 1 ? 'Titel' : 'Titel'}</span>${inv?.status === 'ordered' ? html`<span class="status warn">Bestellt</span>` : ''}</div></div><div class="row__end">${icon('chevronRight', 18)}</div></a>`;
    })}</div>` : empty({ iconName: 'box', title: 'Keine Boxsets', text: 'Fasse z. B. deine Harry-Potter-4K-Filme zu einem Boxset zusammen, wenn sie in einer gemeinsamen Box erschienen sind.', action: html`<button class="btn btn-primary" data-action="new">${icon('plus', 18)}Boxset anlegen</button>` })}</div>
  `);
  hydrateImages(root);
  return [on(root, 'click', '[data-action=new]', () => editSheet(null))];
}

function detailView(root, id) {
  const b = state.boxsets.get(id);
  if (!b) { paint(root, html`${topbar({ back: true, solid: true })}${empty({ iconName: 'box', title: 'Boxset nicht gefunden' })}`); return []; }
  const inv = idx.inventoryByBoxSet.get(id);
  const c = contentsOf(id);
  paint(root, html`
    ${topbar({ title: b.title, back: true, end: html`<button class="icon-btn" data-action="edit" aria-label="Bearbeiten">${icon('edit', 20)}</button>` })}
    <div style="display:grid;grid-template-columns:110px 1fr;gap:16px;align-items:end;margin-top:6px">
      <div class="cover" style="font-size:13px">${b.coverImageId ? html`<img data-user-img="${b.coverImageId}" alt="Boxset-Cover" data-fade>` : html`<div class="cover-type"><div><div class="cover-type__title">${b.title}</div><div class="cover-type__line"></div></div><div class="cover-type__year">BOXSET</div></div>`}</div>
      <div><div class="t-label" style="color:var(--gold-2)">Boxset</div><h1 class="t-title" style="margin-top:4px">${b.title}</h1><div style="margin-top:8px">${formatBadge(b.format)}</div></div>
    </div>
    <div class="section"><dl class="kv">
      <dt>Status</dt><dd>${inv?.status === 'ordered' ? 'Bestellt' : 'Im Bestand'}</dd>
      ${b.label ? html`<dt>Edition</dt><dd>${b.label}</dd>` : ''}
      ${b.ean ? html`<dt>EAN</dt><dd>${b.ean}</dd>` : ''}
      ${inv?.purchaseDate ? html`<dt>Kaufdatum</dt><dd>${fmtDate(inv.purchaseDate)}</dd>` : ''}
      ${inv?.price != null ? html`<dt>Kaufpreis</dt><dd>${fmtMoney(inv.price)}</dd>` : ''}
      ${inv?.retailer ? html`<dt>Händler</dt><dd>${inv.retailer}</dd>` : ''}
      ${inv?.location ? html`<dt>Ort</dt><dd>${inv.location}</dd>` : ''}
    </dl></div>
    <div class="section"><div class="section-head"><h2>Inhalt</h2><span class="t-caption">${c.length} Titel</span></div>
      ${c.length ? html`<div class="rows">${c.map(({ e, w }) => html`<a class="row" href="#/work/${w.id}">${cover(w)}<div class="row__main"><div class="row__title">${w.title}</div><div class="row__sub">${w.year || ''}${e.seasons?.length ? ` · ${seasonsLabel(e.seasons)}` : ''}</div></div><div class="row__end">${icon('chevronRight', 18)}</div></a>`)}</div>` : html`<p class="t-muted t-small">Noch keine Inhalte zugeordnet.</p>`}
    </div>
    ${b.notes ? html`<div class="section"><div class="panel"><div class="t-label" style="margin-bottom:6px">Notizen</div><p style="white-space:pre-wrap">${b.notes}</p></div></div>` : ''}
  `);
  hydrateImages(root);
  return [on(root, 'click', '[data-action=edit]', () => editSheet(b))];
}

/** Neues Boxset von außen, z. B. nach einem unbekannten Barcode (EAN wird vorbelegt). */
export function openBoxsetEditor(preset = {}) { editSheet(null, preset); }

function editSheet(b, preset = {}) {
  const isNew = !b;
  const box = b ? { ...b } : { id: uid('b'), title: preset.title || '', format: preset.format || 'bluray', label: '', types: [], ean: preset.ean || '', coverImageId: null, notes: '', createdAt: nowISO() };
  const online = tmdb.hasKey() && navigator.onLine;
  let onlineSeq = 0;
  const inv = (b && idx.inventoryByBoxSet.get(b.id)) ? { ...idx.inventoryByBoxSet.get(b.id) } : newInventory({ boxSetId: box.id, editionId: null });
  // Inhalte: [{workId, seasons, editionId|null, fresh}]
  let items = b ? contentsOf(b.id).map(({ e }) => ({ workId: e.workId, seasons: e.seasons || [], editionId: e.id, fresh: !!e.createdForBox })) : [];
  let photo = null;
  const draw = el => {
    const fmt = el.querySelector('input[name=format]:checked')?.value || box.format;
    paint(el.querySelector('[data-role=items]'), items.length ? html`<div class="rows">${items.map((it, i) => {
      const w = it.workId ? state.works.get(it.workId) : { id: '', title: it.tmdb.title, year: it.tmdb.year, posterPath: it.tmdb.posterPath, type: it.tmdb.tmdbType === 'tv' ? 'series' : 'movie' };
      const existing = it.editionId && !it.fresh;
      return html`<div class="row row--compact">${cover(w)}<div class="row__main"><div class="row__title">${w.title}</div><div class="row__sub">${w.year || ''}${existing ? ' · vorhandene Edition übernommen' : ` · neue ${FORMATS[fmt].label}-Edition`}${it.tmdb ? ' · von TMDB' : ''}</div>
        ${isSeriesType(w.type) ? html`<input class="input" style="min-height:34px;padding:6px 10px;font-size:14px;margin-top:6px" data-seasons="${i}" placeholder="Staffeln, z. B. 1–5" value="${(it.seasons || []).join(', ')}">` : ''}</div>
        <div class="row__end"><button type="button" class="icon-btn" data-rm="${i}" aria-label="Entfernen">${icon('close', 18)}</button></div></div>`;
    })}</div>` : html`<p class="t-muted t-small">Noch keine Titel. Suche unten nach Filmen – aus deiner Sammlung${online ? ' oder bei TMDB (auch ganze Filmreihen wie „X-Men“)' : ''}.</p>`);
    hydrateImages(el);
  };
  openSheet({
    title: isNew ? 'Neues Boxset' : 'Boxset bearbeiten', full: true,
    primary: { label: 'Sichern', onClick: ({ el }) => save(el) },
    content: html`<form onsubmit="return false">
      <div class="field"><label>Titel des Boxsets</label><input class="input" name="title" value="${box.title}" placeholder="z. B. Harry Potter 8-Film Collection"></div>
      <div class="group-title t-label">Format</div>${formatChoice('format', box.format)}
      <div class="group-title t-label">Edition</div>${editionTypeChoice(box.types || [])}
      <div class="field" style="margin-top:12px"><label>Editionsbezeichnung</label><input class="input" name="label" value="${box.label || ''}"></div>
      <div class="group-title t-label">Inhalt</div><div data-role="items"></div>
      <input class="input" style="margin-top:10px" data-role="q" placeholder="${online ? 'Film, Serie oder Filmreihe suchen' : 'Film oder Serie aus der Sammlung hinzufügen'}" autocomplete="off"><div class="rows" data-role="hits"></div><div data-role="online-hits"></div>
      <p class="hint" style="margin-top:6px">Besitzt du einen Titel bereits als einzelne Edition im selben Format, wird diese ins Boxset übernommen – so entsteht keine Doppelzählung.</p>
      <div class="group-title t-label">Kauf & Produkt</div>
      <div class="field-row"><div class="field"><label>EAN</label><input class="input" name="ean" inputmode="numeric" value="${box.ean || ''}"></div><div class="field"><label>Kaufpreis (€)</label><input class="input" name="price" inputmode="decimal" value="${inv.price != null ? String(inv.price).replace('.', ',') : ''}"></div></div>
      <div class="field-row" style="margin-top:14px"><div class="field"><label>Kaufdatum</label><input class="input" type="date" name="purchaseDate" value="${inv.purchaseDate || ''}"></div><div class="field"><label>Status</label><select class="input" name="status"><option value="owned">Im Bestand</option><option value="ordered" ${raw(inv.status === 'ordered' ? 'selected' : '')}>Bestellt</option></select></div></div>
      <div class="field-row" style="margin-top:14px"><div class="field"><label>Händler</label><input class="input" name="retailer" value="${inv.retailer || ''}"></div><div class="field"><label>Zustand</label><select class="input" name="condition"><option value="">–</option>${CONDITIONS.map(c => html`<option ${raw(inv.condition === c ? 'selected' : '')}>${c}</option>`)}</select></div></div>
      <div class="field" style="margin-top:14px"><label>Aufbewahrungsort</label><input class="input" name="location" value="${inv.location || ''}"></div>
      <div class="field" style="margin-top:14px"><label>Eigenes Boxset-Cover</label><label class="btn btn-sm" style="cursor:pointer;align-self:flex-start">${icon('camera', 17)}Foto wählen<input type="file" accept="image/*" name="photo" hidden></label></div>
      <div class="field" style="margin-top:14px"><label>Notizen</label><textarea class="input" name="notes" rows="3">${box.notes || ''}</textarea></div>
      ${b ? html`<div class="btn-row" style="margin-top:26px;flex-direction:column"><button type="button" class="btn" data-action="dissolve">Boxset auflösen (Filme behalten)</button><button type="button" class="btn btn-danger" data-action="delete">${icon('trash', 18)}Boxset samt Inhalt löschen</button></div>` : ''}
    </form>`,
    onMount(el, close) {
      bindChipInputs(el);
      draw(el);
      on(el, 'change', 'input[name=format]', () => draw(el));
      on(el, 'change', 'input[name=photo]', e => { photo = e.target.files[0] || null; if (photo) toast('Foto wird beim Sichern gespeichert.'); });
      on(el, 'input', '[data-seasons]', (e, inp) => { items[+inp.dataset.seasons].seasons = inp.value.split(/[,;]/).flatMap(p => { const r = p.trim().match(/^(\d+)\s*[–-]\s*(\d+)$/); return r ? Array.from({ length: +r[2] - +r[1] + 1 }, (_, i) => +r[1] + i) : /^\d+$/.test(p.trim()) ? [+p.trim()] : []; }); });
      on(el, 'click', '[data-rm]', (e, btn) => { items.splice(+btn.dataset.rm, 1); draw(el); });
      const onlineBox = el.querySelector('[data-role=online-hits]');
      const has = (type, id) => items.some(it => (it.tmdb && it.tmdb.tmdbType === type && it.tmdb.tmdbId === id) || (it.workId && state.works.get(it.workId)?.tmdbKey === `${type}:${id}`));
      const searchOnline = debounce(async q => {
        const seq = ++onlineSeq;
        if (!online || q.trim().length < 2) { onlineBox.innerHTML = ''; return; }
        paint(onlineBox, html`<div class="loading" style="padding:10px 0"><span class="spinner"></span>Suche bei TMDB …</div>`);
        try {
          const [cols, titles] = await Promise.all([tmdb.searchCollections(q).catch(() => []), tmdb.searchMulti(q)]);
          if (seq !== onlineSeq) return;
          const fresh = titles.filter(c => !has(c.tmdbType, c.tmdbId)).slice(0, 8);
          paint(onlineBox, html`${cols.length || fresh.length ? html`<div class="group-title t-label">Bei TMDB</div>` : html`<p class="t-muted t-small" style="padding:8px 0">Bei TMDB nichts gefunden.</p>`}
            <div class="rows">${cols.slice(0, 3).map(c => html`<button type="button" class="row row--compact" style="width:100%;text-align:left" data-col="${c.id}"><div class="cover">${c.posterPath ? raw(`<img src="${tmdb.img(c.posterPath, 'w92')}" alt="" loading="lazy" crossorigin="anonymous" data-fade>`) : ''}</div><div class="row__main"><div class="row__title">${c.name}</div><div class="row__sub">Filmreihe · Teile auswählen</div></div><div class="row__end">${icon('chevronRight', 18)}</div></button>`)}
            ${fresh.map(c => html`<button type="button" class="row row--compact" style="width:100%;text-align:left" data-addt="${c.tmdbType}:${c.tmdbId}"><div class="cover">${c.posterPath ? raw(`<img src="${tmdb.img(c.posterPath, 'w92')}" alt="" loading="lazy" crossorigin="anonymous" data-fade>`) : ''}</div><div class="row__main"><div class="row__title">${c.title}</div><div class="row__sub">${[c.year, c.tmdbType === 'tv' ? 'Serie' : 'Film'].filter(Boolean).join(' · ')}</div></div><div class="row__end">${icon('plus', 18)}</div></button>`)}</div>`);
          onlineBox._cands = titles;
        } catch (err) { if (seq === onlineSeq) paint(onlineBox, html`<p class="t-muted t-small" style="padding:8px 0">TMDB: ${err.message}</p>`); }
      }, 350);
      on(el, 'input', '[data-role=q]', e => {
        const hits = searchWorks(e.target.value, { limit: 8 }).filter(r => !r.partial && !items.some(it => it.workId === r.work.id));
        paint(el.querySelector('[data-role=hits]'), html`${hits.length && online ? html`<div class="group-title t-label">In deiner Sammlung</div>` : ''}${hits.map(r => html`<button type="button" class="row row--compact" style="width:100%;text-align:left" data-addw="${r.work.id}">${cover(r.work)}<div class="row__main"><div class="row__title">${r.work.title}</div><div class="row__sub">${r.work.year || ''}</div></div><div class="row__end">${icon('plus', 18)}</div></button>`)}`);
        hydrateImages(el);
        searchOnline(e.target.value);
      });
      const addTmdb = cand => {
        const local = state.works.get(idx.worksByTmdbKey.get(`${cand.tmdbType}:${cand.tmdbId}`)?.id);
        if (local) {
          const fmt = el.querySelector('input[name=format]:checked').value;
          const standalone = (idx.editionsByWork.get(local.id) || []).find(x => !x.boxSetId && x.format === fmt);
          if (!items.some(it => it.workId === local.id)) items.push({ workId: local.id, seasons: standalone?.seasons || [], editionId: standalone?.id || null, fresh: false });
        } else if (!has(cand.tmdbType, cand.tmdbId)) items.push({ tmdb: cand, seasons: [], editionId: null, fresh: false });
      };
      const clearSearch = () => { el.querySelector('[data-role=q]').value = ''; el.querySelector('[data-role=hits]').innerHTML = ''; onlineBox.innerHTML = ''; };
      on(el, 'click', '[data-addt]', (e, btn) => {
        const [t, id] = btn.dataset.addt.split(':');
        const cand = (onlineBox._cands || []).find(c => c.tmdbType === t && c.tmdbId === +id);
        if (cand) addTmdb(cand);
        clearSearch(); draw(el);
      });
      const loadCollection = async colId => {
        paint(onlineBox, html`<div class="loading" style="padding:10px 0"><span class="spinner"></span>Lade Filmreihe …</div>`);
        try {
          const { name, parts } = await tmdb.collectionParts(colId);
          onlineBox._parts = parts;
          paint(onlineBox, html`<div class="panel" style="margin-top:10px"><div class="t-label" style="margin-bottom:8px">${name} – welche Teile sind in der Box?</div>
            ${parts.map((c, i) => html`<label class="check-row" style="display:flex;gap:10px;align-items:center;padding:7px 0"><input type="checkbox" data-part="${i}" ${raw(has(c.tmdbType, c.tmdbId) ? 'disabled' : '')}><span>${c.title}${c.year ? html` <span class="t-faint">(${c.year})</span>` : ''}</span></label>`)}
            <div class="btn-row" style="margin-top:10px"><button type="button" class="btn btn-primary btn-sm" data-action="take-parts">Ausgewählte übernehmen</button><button type="button" class="btn btn-sm" data-action="cancel-parts">Abbrechen</button></div></div>`);
          if (!el.querySelector('input[name=title]').value.trim()) el.querySelector('input[name=title]').value = name;
        } catch (err) { paint(onlineBox, html`<p class="t-muted t-small">TMDB: ${err.message}</p>`); }
      };
      on(el, 'click', '[data-col]', (e, btn) => loadCollection(+btn.dataset.col));
      if (preset.collectionId && online) loadCollection(preset.collectionId);
      on(el, 'click', '[data-action=take-parts]', () => {
        const picked = [...onlineBox.querySelectorAll('[data-part]:checked')].map(c => onlineBox._parts[+c.dataset.part]);
        if (!picked.length) { toast('Bitte mindestens einen Teil auswählen.', { tone: 'warn' }); return; }
        picked.forEach(addTmdb); clearSearch(); draw(el);
      });
      on(el, 'click', '[data-action=cancel-parts]', () => { onlineBox.innerHTML = ''; });
      on(el, 'click', '[data-addw]', (e, btn) => {
        const wid = btn.dataset.addw;
        const fmt = el.querySelector('input[name=format]:checked').value;
        const standalone = (idx.editionsByWork.get(wid) || []).find(x => !x.boxSetId && x.format === fmt);
        items.push({ workId: wid, seasons: standalone?.seasons || [], editionId: standalone?.id || null, fresh: false });
        el.querySelector('[data-role=q]').value = ''; el.querySelector('[data-role=hits]').innerHTML = '';
        draw(el);
      });
      on(el, 'click', '[data-action=dissolve]', async () => {
        if (!(await confirmDialog({ title: 'Boxset auflösen?', text: 'Die enthaltenen Titel bleiben als einzelne Editionen im Bestand.', confirm: 'Auflösen' }))) return;
        const ops = [{ store: 'boxsets', del: b.id }];
        const binv = idx.inventoryByBoxSet.get(b.id); if (binv) ops.push({ store: 'inventory', del: binv.id });
        for (const { e } of contentsOf(b.id)) {
          ops.push({ store: 'editions', put: { ...e, boxSetId: null, createdForBox: false, updatedAt: nowISO() } });
          if (!idx.inventoryByEdition.get(e.id)) ops.push({ store: 'inventory', put: newInventory({ editionId: e.id, status: binv?.status || 'owned' }) });
        }
        await commit(ops); close(); toast('Boxset aufgelöst.'); go('/boxsets', { replace: true });
      });
      on(el, 'click', '[data-action=delete]', async () => {
        if (!(await confirmDialog({ title: 'Boxset löschen?', text: 'Das Boxset und alle darin enthaltenen Editionen werden entfernt. Die Filmdaten bleiben erhalten.', confirm: 'Löschen', danger: true }))) return;
        const ops = [{ store: 'boxsets', del: b.id }];
        const binv = idx.inventoryByBoxSet.get(b.id); if (binv) ops.push({ store: 'inventory', del: binv.id });
        for (const { e } of contentsOf(b.id)) { ops.push({ store: 'editions', del: e.id }); const i = idx.inventoryByEdition.get(e.id); if (i) ops.push({ store: 'inventory', del: i.id }); }
        await commit(ops); close(); toast('Boxset gelöscht.'); go('/boxsets', { replace: true });
      });
    },
  });

  async function save(el) {
    const d = formData(el.querySelector('form'));
    if (!d.title.trim()) { toast('Bitte einen Titel eingeben.', { tone: 'warn' }); return false; }
    const ean = (d.ean || '').replace(/\D/g, '');
    if (ean && !isValidEan(ean)) { toast('Ungültige EAN.', { tone: 'warn' }); return false; }
    const next = { ...box, title: d.title.trim(), format: d.format, types: d.types || [], label: d.label.trim(), ean, notes: d.notes.trim(), updatedAt: nowISO() };
    if (photo) { try { const rec = await saveUserImage(photo, { type: 'boxset', id: next.id }); if (next.coverImageId) await db.del('images', next.coverImageId); next.coverImageId = rec.id; } catch { toast('Foto konnte nicht gespeichert werden.', { tone: 'err' }); } }
    const ops = [{ store: 'boxsets', put: next }, { store: 'inventory', put: { ...inv, boxSetId: next.id, status: d.status, price: parseNumber(d.price), purchaseDate: d.purchaseDate, retailer: d.retailer.trim(), condition: d.condition, location: d.location.trim(), updatedAt: nowISO() } }];
    if (!items.length) { toast('Bitte mindestens einen Film hinzufügen.', { tone: 'warn' }); return false; }
    const pendingTmdb = items.filter(it => it.tmdb && !it.workId);
    if (pendingTmdb.length) {
      toast(`Lade ${pendingTmdb.length} ${pendingTmdb.length === 1 ? 'Titel' : 'Titel'} von TMDB …`);
      try {
        for (const it of pendingTmdb) { const { work } = await createWorkFromTmdb(it.tmdb.tmdbType, it.tmdb.tmdbId); it.workId = work.id; }
      } catch (err) { toast('TMDB: ' + err.message, { tone: 'err' }); return false; }
    }
    const keep = new Set();
    for (const it of items) {
      if (it.editionId && state.editions.get(it.editionId)) {
        const e = state.editions.get(it.editionId);
        keep.add(e.id);
        ops.push({ store: 'editions', put: { ...e, boxSetId: next.id, seasons: it.seasons, format: e.createdForBox ? d.format : e.format, updatedAt: nowISO() } });
      } else {
        const e = newEdition({ workId: it.workId, boxSetId: next.id, format: d.format, seasons: it.seasons, createdForBox: true });
        keep.add(e.id);
        ops.push({ store: 'editions', put: e });
      }
    }
    if (b) {
      for (const { e } of contentsOf(b.id)) {
        if (keep.has(e.id)) continue;
        if (e.createdForBox) ops.push({ store: 'editions', del: e.id });
        else {
          ops.push({ store: 'editions', put: { ...e, boxSetId: null, updatedAt: nowISO() } });
          if (!idx.inventoryByEdition.get(e.id)) ops.push({ store: 'inventory', put: newInventory({ editionId: e.id }) });
        }
      }
    }
    await commit(ops);
    toast('Boxset gespeichert.', { check: true });
    if (isNew) go(`/boxsets/${next.id}`);
    return true;
  }
}

export function render(root, params) {
  const offs = params.id ? detailView(root, params.id) : listView(root);
  return () => offs.forEach(f => f());
}
void ownership;
