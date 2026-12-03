// Zur Prüfung: unklare Importangaben und mehrdeutige TMDB-Zuordnungen
import { html, render as paint, on, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, pageTitle, notice, empty, toast, cover, hydrateImages } from '../ui/components.js';
import { state, idx, meta, commit, touchWork } from '../core/repo.js';
import { nowISO } from '../core/util.js';
import * as tmdb from '../services/tmdb.js';
import { applyMatch } from '../services/enrich.js';
import { openLinkSheet } from './work.js';

async function resolveNote(id, patchOps = []) {
  const list = (meta.importReview || []).map(n => (n.id === id ? { ...n, resolved: true, resolvedAt: nowISO() } : n));
  await commit([...patchOps, { store: 'meta', put: { key: 'importReview', value: list } }], { reason: 'review' });
}

export function render(root) {
  const notes = (meta.importReview || []).filter(n => !n.resolved);
  const works = [...state.works.values()].filter(w => ['ambiguous', 'notfound', 'error'].includes(w.enrich?.status)).sort((a, b) => (a.sortKey || '').localeCompare(b.sortKey || ''));
  paint(root, html`
    ${topbar({ title: 'Zur Prüfung', back: true })}
    ${pageTitle('Zur Prüfung', 'Unklare Angaben werden dir vorgelegt statt geraten.')}
    ${!notes.length && !works.length ? empty({ iconName: 'check2', title: 'Alles geprüft', text: 'Es gibt keine offenen Hinweise oder mehrdeutigen Zuordnungen.' }) : ''}
    ${notes.length ? html`<div class="section" style="margin-top:6px"><div class="section-head"><h2>Hinweise aus dem Import</h2><span class="t-caption">${notes.length}</span></div>
      <div style="display:flex;flex-direction:column;gap:10px">${notes.map(n => {
        const w = n.workId ? state.works.get(n.workId) : null;
        return notice({ iconName: n.kind === 'edition-hint' ? 'disc' : n.kind.startsWith('duplicate') ? 'layers' : 'info', body: n.text,
          actions: html`${n.suggestion === 'mediabook' && w ? html`<button class="btn btn-sm btn-gold" data-mediabook="${n.id}">Als Mediabook markieren</button>` : ''}
            <button class="btn btn-sm" data-ok="${n.id}">${n.suggestion ? 'So belassen' : 'Verstanden'}</button>
            ${w ? html`<a class="btn btn-sm btn-ghost" href="#/work/${w.id}">Öffnen</a>` : ''}` });
      })}</div></div>` : ''}
    ${works.length ? html`<div class="section"><div class="section-head"><h2>Filmzuordnung (TMDB)</h2><span class="t-caption">${works.length}</span></div>
      <div class="rows">${works.map(w => html`<div class="row" style="grid-template-columns:auto 1fr;align-items:start">
        <a href="#/work/${w.id}">${cover(w)}</a>
        <div class="row__main"><a class="row__title" href="#/work/${w.id}">${w.title}${w.year ? ` (${w.year})` : ''}</a>
          <div class="row__sub">${w.enrich.status === 'ambiguous' ? 'Mehrere mögliche Treffer – bitte wählen:' : w.enrich.status === 'error' ? `Fehler: ${w.enrich.error || ''}` : 'Kein Treffer gefunden.'}</div>
          ${w.enrich.status === 'ambiguous' ? html`<div class="rail" style="grid-auto-columns:84px;margin-top:8px">${(w.enrich.candidates || []).slice(0, 6).map(c => html`<button class="card" style="text-align:left" data-pick="${w.id}|${c.tmdbType}|${c.tmdbId}">
            <div class="cover" style="font-size:9px"><div class="cover-type"><div class="cover-type__title">${c.title}</div></div>${c.posterPath ? raw(`<img src="${tmdb.img(c.posterPath, 'w154')}" alt="" loading="lazy" crossorigin="anonymous" data-fade>`) : ''}</div>
            <div class="card__title t-clamp2" style="font-size:12px">${c.title}</div><div class="card__meta">${c.year || '–'}</div></button>`)}</div>` : ''}
          <div class="btn-row" style="margin-top:8px"><button class="btn btn-sm" data-search="${w.id}">${icon('search', 15)}Suchen</button><button class="btn btn-sm btn-ghost" data-skip="${w.id}">Ohne TMDB belassen</button></div>
        </div></div>`)}</div></div>` : ''}
  `);
  hydrateImages(root);
  const offs = [
    on(root, 'click', '[data-ok]', (e, b) => resolveNote(b.dataset.ok)),
    on(root, 'click', '[data-mediabook]', async (e, b) => {
      const n = (meta.importReview || []).find(x => x.id === b.dataset.mediabook);
      const eds = (idx.editionsByWork.get(n.workId) || []);
      const ops = eds.map(ed => ({ store: 'editions', put: { ...ed, types: [...new Set([...(ed.types || []), 'mediabook'])], updatedAt: nowISO() } }));
      await resolveNote(n.id, ops);
      toast('Als Mediabook markiert.', { check: true });
    }),
    on(root, 'click', '[data-pick]', async (e, b) => {
      const [wid, type, tid] = b.dataset.pick.split('|');
      if ([...state.works.values()].some(x => x.tmdbKey === `${type}:${tid}` && x.id !== wid)) { toast('Dieser TMDB-Eintrag ist bereits mit einem anderen Werk verknüpft.', { tone: 'warn' }); return; }
      b.style.opacity = .5;
      try { await applyMatch(wid, type, +tid); toast('Zugeordnet.', { check: true }); } catch (err) { toast(err.message, { tone: 'err' }); b.style.opacity = 1; }
    }),
    on(root, 'click', '[data-search]', (e, b) => openLinkSheet(b.dataset.search)),
    on(root, 'click', '[data-skip]', async (e, b) => {
      const w = state.works.get(b.dataset.skip);
      await commit([{ store: 'works', put: touchWork({ ...w, enrich: { ...w.enrich, status: 'manual', candidates: [] } }) }], { reason: 'review' });
      toast('Wird nicht mehr automatisch abgeglichen.');
    }),
  ];
  return () => offs.forEach(f => f());
}
