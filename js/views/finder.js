// Erfassten Film finden und bearbeiten: per Barcode, Cover-Foto (Texterkennung) oder Titel
import { html, render as paint, on } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, cover, formatBadges, toast, notice, segmented, bindSegmented, hydrateImages } from '../ui/components.js';
import { state, idx } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { searchWorks, findByEan } from '../core/search.js';
import { FORMATS, editionTitle } from '../core/model.js';
import { openScannerSheet, openEanResultSheet } from './add.js';
import { setPendingPhoto } from './edition-editor.js';
import { recognizeCover, queriesFromLines } from '../services/ocr.js';
import { go } from '../app.js';

/** Ergebnis eines Scans: bekannte EAN → direkt die passende Edition bearbeiten. */
export function editByEan(code) {
  const hits = findByEan(code);
  const ed = hits.find(h => h.workId);
  if (ed) { go(`/work/${ed.workId}?edit=${ed.id}`); return; }
  const box = hits.find(h => h.boxSetId);
  if (box) { go(`/boxsets/${box.boxSetId}`); return; }
  openEanResultSheet(code);
}

function resultRows(results) {
  return results.length ? html`<div class="rows">${results.map(r => html`<button class="row" style="width:100%;text-align:left" data-pick="${r.work.id}">${cover(r.work)}<div class="row__main"><div class="row__title">${r.work.title}</div><div class="row__sub">${r.work.year || ''} ${formatBadges(ownership(r.work.id).formats)}</div></div><div class="row__end">${icon('edit', 18)}</div></button>`)}</div>`
    : html`<p class="t-muted t-small" style="margin-top:10px">Kein passender Titel in deiner Sammlung. Passe den Suchbegriff an.</p>`;
}

function search(queries) {
  const best = new Map();
  for (const q of queries) {
    for (const r of searchWorks(q, { limit: 10 })) {
      const s = r.score * (r.partial ? 0.5 : 1);
      if (!best.has(r.work.id) || best.get(r.work.id).score < s) best.set(r.work.id, { ...r, score: s });
    }
  }
  return [...best.values()].filter(r => (idx.editionsByWork.get(r.work.id) || []).length).sort((a, b) => b.score - a.score).slice(0, 8);
}

/** Nach Auswahl: bei Foto die passende Edition wählen und den Editor mit dem Foto öffnen. */
function pickWork(workId, photo, close) {
  close();
  const eds = idx.editionsByWork.get(workId) || [];
  if (!photo || !eds.length) { go(`/work/${workId}${eds.length === 1 ? `?edit=${eds[0].id}` : ''}`); return; }
  if (eds.length === 1) { setPendingPhoto(photo); go(`/work/${workId}?edit=${eds[0].id}`); return; }
  const w = state.works.get(workId);
  openSheet({
    title: 'Welche Edition?',
    content: html`<p class="t-caption" style="margin-bottom:12px">Zu welcher Edition von „${w.title}“ gehört das Foto?</p>
      <div class="group">${eds.map(e => html`<button class="cell cell--plain" data-ed="${e.id}"><span class="cell__main"><span class="cell__title">${FORMATS[e.format].label} · ${editionTitle(e)}</span></span>${icon('chevronRight', 18)}</button>`)}
      <button class="cell cell--plain" data-ed=""><span class="cell__main cell__title t-muted">Foto nicht verwenden</span></button></div>`,
    onMount(el, c2) {
      on(el, 'click', '[data-ed]', (e, b) => { c2(); if (b.dataset.ed) setPendingPhoto(photo); go(`/work/${workId}${b.dataset.ed ? `?edit=${b.dataset.ed}` : ''}`); });
    },
  });
}

export function openFindToEdit(start = 'photo') {
  let mode = start, photo = null, busy = false;
  openSheet({
    title: 'Film bearbeiten', full: true,
    content: html`
      ${segmented('fmode', [{ value: 'photo', label: 'Cover-Foto' }, { value: 'scan', label: 'Barcode' }, { value: 'title', label: 'Titel' }], mode)}
      <div data-role="body" style="margin-top:16px"></div>`,
    onMount(el, close) {
      const body = el.querySelector('[data-role=body]');
      const draw = () => {
        if (mode === 'photo') {
          paint(body, html`
            <label class="card-link card-gold" style="cursor:pointer">${icon('camera', 22, 'i-lead')}<span class="card-link__main"><span class="card-link__title">Cover fotografieren oder Foto wählen</span><div class="card-link__sub">Der Titel wird direkt auf dem Gerät erkannt – es wird nichts hochgeladen.</div></span><input type="file" accept="image/*" data-role="file" hidden></label>
            <div data-role="ocr" style="margin-top:14px"></div>
            <p class="hint" style="margin-top:12px">Am besten klappt es mit gut lesbarem Titel, gerade und ohne Spiegelung. Beim ersten Mal lädt CINEVAULT die Texterkennung (ca. 5 MB), danach geht es auch offline. Stark gestaltete Schriftzüge werden nicht immer erkannt – dann den Titel kurz korrigieren.</p>`);
        } else if (mode === 'scan') {
          paint(body, html`<button class="card-link card-gold" data-action="scan">${icon('scan', 22, 'i-lead')}<span class="card-link__main"><span class="card-link__title">Barcode scannen</span><div class="card-link__sub">Bekannte EAN öffnet direkt die passende Edition. Unbekannte EAN kannst du einem erfassten Film zuordnen.</div></span>${icon('arrowRight', 18, 'arrow')}</button>`);
        } else {
          paint(body, html`<label class="input-search">${icon('search', 18)}<input type="search" data-role="q" placeholder="Titel, Person, Jahr …" autocomplete="off"></label><div data-role="hits" style="margin-top:8px"></div>`);
          setTimeout(() => body.querySelector('[data-role=q]')?.focus(), 50);
        }
      };
      draw();
      bindSegmented(el, (n, v) => { mode = v; draw(); });
      on(el, 'click', '[data-action=scan]', () => { close(); openScannerSheet(code => editByEan(code)); });
      on(el, 'input', '[data-role=q]', e => { const box = body.querySelector('[data-role=hits]'); paint(box, resultRows(search([e.target.value]))); hydrateImages(box); });
      on(el, 'change', '[data-role=file]', async e => {
        const file = e.target.files[0]; if (!file || busy) return;
        photo = file; busy = true;
        const box = body.querySelector('[data-role=ocr]');
        const url = URL.createObjectURL(file);
        const head = `<div style="display:grid;grid-template-columns:72px 1fr;gap:14px;align-items:center"><div class="cover"><img src="${url}" alt="" class="loaded"></div><div><div class="t-small" data-role="st">Lade Texterkennung …</div><div class="progress" style="margin-top:8px"><span data-role="bar" style="width:4%"></span></div></div></div>`;
        box.innerHTML = head;
        try {
          const lines = await recognizeCover(file, (label, p) => { const st = box.querySelector('[data-role=st]'); if (st) st.textContent = label; const bar = box.querySelector('[data-role=bar]'); if (bar) bar.style.width = `${Math.max(4, p * 100)}%`; });
          const queries = queriesFromLines(lines);
          const results = search(queries);
          paint(box, html`
            <div style="display:grid;grid-template-columns:72px minmax(0,1fr);gap:14px;align-items:center"><div class="cover"><img src="${url}" alt="Cover-Foto" class="loaded"></div>
              <div><div class="t-caption">Erkannter Text</div><label class="input-search" style="margin-top:6px">${icon('search', 18)}<input type="search" data-role="q2" value="${queries[0] || ''}" placeholder="Titel eingeben"></label></div></div>
            <label class="check" style="margin-top:10px"><input type="checkbox" data-role="usephoto" checked>Foto als eigenes Coverfoto der Edition übernehmen</label>
            <div class="t-label" style="margin:14px 0 6px">${results.length ? 'Passende Titel in deiner Sammlung' : 'Treffer'}</div>
            <div data-role="hits2">${resultRows(results)}</div>
            ${!lines.length ? notice({ tone: 'warn', iconName: 'alert', body: 'Auf dem Foto wurde kein Text erkannt. Gib den Titel oben ein oder versuche ein schärferes Foto.' }) : ''}`);
          hydrateImages(box);
        } catch (err) {
          paint(box, notice({ tone: 'err', iconName: 'alert', title: 'Texterkennung nicht möglich', body: err.message }));
        }
        busy = false;
      });
      on(el, 'input', '[data-role=q2]', e => { const box = body.querySelector('[data-role=hits2]'); paint(box, resultRows(search([e.target.value]))); hydrateImages(box); });
      on(el, 'click', '[data-pick]', (e, b) => {
        const use = body.querySelector('[data-role=usephoto]')?.checked;
        pickWork(b.dataset.pick, mode === 'photo' && use ? photo : null, close);
      });
    },
  });
}

void toast;
