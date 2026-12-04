// 4K-Upgrade-Verwaltung
import { html, render as paint, on, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, pageTitle, cover, empty, toast, segmented, bindSegmented, hydrateImages, notice } from '../ui/components.js';
import { state, commit, touchWork } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { UPGRADE_STATUS, UHD_AVAILABILITY } from '../core/model.js';
import { compareText, fmtNumber } from '../core/util.js';
import { saveFile } from '../services/backup.js';
import { openEditionEditor } from './edition-editor.js';
import { renderRoute } from '../app.js';

let tab = 'open';

export function render(root) {
  const candidates = [...state.works.values()].filter(w => ownership(w.id).blurayOnly).sort((a, b) => compareText(a.sortKey, b.sortKey));
  const done = [...state.works.values()].filter(w => w.upgrade?.status === 'done').sort((a, b) => compareText(a.sortKey, b.sortKey));
  const groups = {
    open: candidates.filter(w => !w.upgrade?.status),
    wanted: candidates.filter(w => w.upgrade?.status === 'wanted'),
    ordered: candidates.filter(w => w.upgrade?.status === 'ordered'),
    not_wanted: candidates.filter(w => w.upgrade?.status === 'not_wanted'),
    done,
  };
  const list = groups[tab];
  paint(root, html`
    ${topbar({ title: '4K-Upgrades', back: true, end: html`<button class="icon-btn" data-action="export" aria-label="Upgrade-Liste exportieren">${icon('share', 21)}</button>` })}
    ${pageTitle('4K-Upgrades', `${fmtNumber(candidates.length)} Titel besitzt du bislang nur auf Blu-ray`)}
    <div class="chips-scroll" style="margin-bottom:16px">
      ${[['open', 'Offen'], ['wanted', 'Gewünscht'], ['ordered', 'Bestellt'], ['not_wanted', 'Nicht gewünscht'], ['done', 'Abgeschlossen']].map(([k, l]) => html`<button class="chip" data-tab="${k}" aria-pressed="${String(tab === k)}">${l} · ${groups[k].length}</button>`)}
    </div>
    ${tab === 'open' && list.length ? html`<div style="margin-bottom:14px">${notice({ iconName: 'info', body: 'Ein potenzielles Upgrade bedeutet nicht, dass eine 4K-UHD-Edition existiert. Markiere die Verfügbarkeit erst, wenn du eine veröffentlichte 4K UHD bestätigt hast.' })}</div>` : ''}
    ${list.length ? html`<div class="rows">${list.map(w => {
      const u = w.upgrade || {};
      return html`<div class="row" style="grid-template-columns:auto 1fr">
        <a href="#/work/${w.id}">${cover(w)}</a>
        <div class="row__main">
          <a class="row__title" href="#/work/${w.id}">${w.title}</a>
          <div class="row__sub">${w.year || ''}${u.availability === 'confirmed' ? html`<span class="tag tag-gold" style="height:20px;font-size:11px">4K UHD bestätigt</span>` : html`<span class="t-faint">Verfügbarkeit unbekannt</span>`}</div>
          ${tab !== 'done' ? html`<div style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap">
            <select class="input" style="min-height:36px;padding:6px 32px 6px 10px;font-size:14px;width:auto;flex:1" data-status="${w.id}" aria-label="Upgrade-Status">
              <option value="">Unentschieden</option>${Object.entries(UPGRADE_STATUS).filter(([k]) => k !== 'done').map(([k, v]) => html`<option value="${k}" ${raw(u.status === k ? 'selected' : '')}>${v}</option>`)}
            </select>
            <button class="btn btn-sm ${u.availability === 'confirmed' ? 'btn-gold' : 'btn-ghost'}" data-avail="${w.id}">${u.availability === 'confirmed' ? 'Bestätigt' : '4K bestätigen'}</button>
            ${u.status === 'ordered' || u.status === 'wanted' ? html`<button class="btn btn-sm btn-primary" data-got="${w.id}">${icon('check', 16)}4K erhalten</button>` : ''}
          </div>` : ''}
        </div>
      </div>`;
    })}</div>` : empty({ iconName: 'upgrade', title: 'Keine Einträge', text: tab === 'done' ? 'Abgeschlossene Upgrades erscheinen hier.' : 'In dieser Kategorie gibt es keine Titel.' })}
  `);
  hydrateImages(root);
  const save = async (id, patch) => { const w = state.works.get(id); await commit([{ store: 'works', put: touchWork({ ...w, upgrade: { availability: 'unknown', ...w.upgrade, ...patch } }) }], { reason: 'upgrade' }); };
  const offs = [
    on(root, 'click', '[data-tab]', (e, b) => { tab = b.dataset.tab; renderRoute({ keepScroll: false }); }),
    on(root, 'change', '[data-status]', async (e, s) => { await save(s.dataset.status, { status: s.value || null }); toast('Gespeichert.'); }),
    on(root, 'click', '[data-avail]', async (e, b) => { const w = state.works.get(b.dataset.avail); await save(w.id, { availability: w.upgrade?.availability === 'confirmed' ? 'unknown' : 'confirmed' }); }),
    on(root, 'click', '[data-got]', (e, b) => openEditionEditor({ workId: b.dataset.got, preset: { format: 'uhd' } })),
    on(root, 'click', '[data-action=export]', async () => {
      const rows = ['Titel;Jahr;Upgrade-Status;4K-Verfügbarkeit'];
      for (const w of [...groups.wanted, ...groups.ordered, ...groups.open, ...groups.not_wanted]) rows.push([w.title, w.year || '', UPGRADE_STATUS[w.upgrade?.status] || 'Unentschieden', UHD_AVAILABILITY[w.upgrade?.availability || 'unknown']].map(v => /[;"]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(';'));
      const r = await saveFile(new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'cinevault-4k-upgrades.csv');
      if (r !== 'aborted') toast('Upgrade-Liste exportiert.');
    }),
  ];
  return () => offs.forEach(f => f());
}
void segmented; void bindSegmented;
