// Filmreihen: automatische Gruppierung (TMDB), Vollständigkeit, fehlende Teile, manuelle Bearbeitung
import { html, render as paint, on, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, pageTitle, cover, formatBadges, empty, openSheet, toast, confirmDialog, notice, hydrateImages, tmdbImg } from '../ui/components.js';
import { state, commit } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { searchWorks } from '../core/search.js';
import { compareText, uid, nowISO, fmtNumber } from '../core/util.js';
import * as tmdb from '../services/tmdb.js';
import { createWorkFromTmdb } from '../services/enrich.js';
import { openTmdbAddSheet } from './add.js';
import { go } from '../app.js';

export function franchiseStats(c) {
  const members = c.workIds.map(id => state.works.get(id)).filter(Boolean);
  const owned = members.filter(w => ownership(w.id).owned);
  const known = c.parts?.length || null;
  const ownedTmdb = new Set(owned.map(w => w.tmdbId).filter(Boolean));
  const today = new Date().toISOString().slice(0, 10);
  const released = (c.parts || []).filter(p => p.releaseDate && p.releaseDate <= today);
  const missing = released.filter(p => !ownedTmdb.has(p.tmdbId));
  const formats = new Set(owned.flatMap(w => ownership(w.id).formats));
  return { members, owned, known, released: released.length, missing, formats: [...formats], complete: known ? missing.length === 0 && released.length > 0 : null };
}

function listView(root) {
  const cols = [...state.collections.values()].filter(c => c.workIds.length).sort((a, b) => compareText(a.name, b.name));
  paint(root, html`
    ${topbar({ title: 'Filmreihen', back: true, end: html`<button class="icon-btn" data-action="new" aria-label="Neue Filmreihe">${icon('plus', 22)}</button>` })}
    ${pageTitle('Filmreihen', `${fmtNumber(cols.length)} Reihen in deiner Sammlung`)}
    ${cols.some(c => !c.tmdbId) ? html`<div style="margin-bottom:16px">${notice({ iconName: 'info', body: 'Reihen ohne TMDB-Verknüpfung zeigen nur deine vorhandenen Teile. Die Gesamtzahl bekannter Teile und fehlende Filme erscheinen nach dem Metadatenabgleich.' })}</div>` : ''}
    ${cols.length ? html`<div>${cols.map(c => {
      const s = franchiseStats(c);
      const covers = s.members.slice(0, 2);
      return html`<a class="franchise" href="#/collections/${c.id}">
        <div class="stackcov" style="isolation:isolate">${covers.map(w => cover(w, { size: 'w185' }))}</div>
        <div style="min-width:0"><div class="t-head t-clip">${c.name}</div>
          <div class="row__sub" style="margin-top:4px">${formatBadges(s.formats)}</div>
          <div class="completion">${s.known ? html`<span>${s.owned.length} von ${s.released || s.known}</span><div class="progress"><span style="width:${Math.min(100, (s.owned.length / Math.max(1, s.released || s.known)) * 100)}%"></span></div>${s.complete ? html`<span class="t-gold">vollständig</span>` : ''}` : html`<span>${s.owned.length} im Bestand · Gesamtzahl unbekannt</span>`}</div>
        </div>${icon('chevronRight', 18)}</a>`;
    })}</div>` : empty({ iconName: 'stack', title: 'Noch keine Filmreihen', text: 'Filmreihen werden beim TMDB-Abgleich automatisch erkannt. Du kannst auch eigene anlegen.', action: html`<button class="btn" data-action="new">Filmreihe anlegen</button>` })}
  `);
  hydrateImages(root);
  return [on(root, 'click', '[data-action=new]', () => editSheet(null))];
}

function detailView(root, id) {
  const c = state.collections.get(id);
  if (!c) { paint(root, html`${topbar({ back: true, solid: true })}${empty({ iconName: 'stack', title: 'Filmreihe nicht gefunden' })}`); return []; }
  const s = franchiseStats(c);
  const byTmdb = new Map(s.members.filter(w => w.tmdbId).map(w => [w.tmdbId, w]));
  const partRows = (c.parts || []).map(p => ({ p, w: byTmdb.get(p.tmdbId) || [...state.works.values()].find(w => w.tmdbKey === `movie:${p.tmdbId}`) || null }));
  const listedIds = new Set(partRows.filter(r => r.w).map(r => r.w.id));
  const extras = s.members.filter(w => !listedIds.has(w.id)).sort((a, b) => (a.year || 0) - (b.year || 0));
  const today = new Date().toISOString().slice(0, 10);
  paint(root, html`
    ${topbar({ title: c.name, back: true, end: html`<button class="icon-btn" data-action="edit" aria-label="Bearbeiten">${icon('edit', 20)}</button>` })}
    ${c.backdropPath ? html`<div class="feature" style="min-height:160px;margin-bottom:18px"><div class="feature__bg">${tmdbImg(c.backdropPath, 'w780')}</div><div class="feature__inner" style="grid-template-columns:1fr;padding-top:90px"><div><div class="t-label feature__eyebrow">Filmreihe</div><div class="feature__title">${c.name}</div></div></div></div>` : pageTitle(c.name)}
    <div class="stats" style="grid-template-columns:repeat(3,1fr)">
      <div class="stat"><div class="stat__value">${s.owned.length}</div><div class="stat__label">vorhanden</div></div>
      <div class="stat"><div class="stat__value">${s.known ?? '–'}</div><div class="stat__label">bekannte Teile</div></div>
      <div class="stat ${s.complete ? 'stat--gold' : ''}"><div class="stat__value">${s.known ? s.missing.length : '–'}</div><div class="stat__label">${s.complete ? 'vollständig' : 'fehlen'}</div></div>
    </div>
    ${c.overview ? html`<p class="overview clamped" style="margin-top:18px" data-action="ov">${c.overview}</p>` : ''}
    ${!c.tmdbId ? html`<div style="margin-top:16px">${notice({ iconName: 'info', body: c.source === 'spec' ? 'Diese Reihe wurde aus deinem Pflichtenheft übernommen. Sobald ein enthaltener Film mit TMDB abgeglichen ist, wird sie mit der offiziellen Filmreihe verknüpft.' : 'Manuell angelegte Reihe – ohne TMDB-Daten ist die Gesamtzahl der Teile unbekannt.' })}</div>` : ''}
    <div class="section"><div class="section-head"><h2>Teile</h2></div>
      <div class="rows">
        ${partRows.map(({ p, w }) => {
          const o = w ? ownership(w.id) : null;
          const future = !p.releaseDate || p.releaseDate > today;
          if (w) return html`<a class="row" href="#/work/${w.id}">${cover(w)}<div class="row__main"><div class="row__title">${w.title}</div><div class="row__sub">${w.year || p.year || ''} ${o.owned ? formatBadges(o.formats) : html`<span class="status ${o.tone}">${o.label}</span>`}</div></div><div class="row__end">${icon('chevronRight', 18)}</div></a>`;
          return html`<div class="row" style="opacity:${future ? .6 : 1}">
            <div class="cover"><div class="cover-type"><div class="cover-type__title">${p.title}</div></div>${p.posterPath ? raw(`<img src="${tmdb.img(p.posterPath, 'w185')}" alt="" loading="lazy" crossorigin="anonymous" data-fade style="filter:grayscale(.6)">`) : ''}</div>
            <div class="row__main"><div class="row__title">${p.title}</div><div class="row__sub">${p.year || 'Termin unbekannt'} <span class="status muted">${future ? 'Noch nicht erschienen' : 'Fehlt'}</span></div></div>
            <div class="row__end">${future ? '' : html`<button class="icon-btn" data-wish="${p.tmdbId}" aria-label="Auf die Wunschliste">${icon('bookmark', 19)}</button><button class="icon-btn" data-add="${p.tmdbId}" aria-label="Zur Sammlung">${icon('plus', 20)}</button>`}</div></div>`;
        })}
        ${extras.map(w => { const o = ownership(w.id); return html`<a class="row" href="#/work/${w.id}">${cover(w)}<div class="row__main"><div class="row__title">${w.title}</div><div class="row__sub">${w.year || ''} ${o.owned ? formatBadges(o.formats) : html`<span class="status ${o.tone}">${o.label}</span>`}</div></div><div class="row__end">${icon('chevronRight', 18)}</div></a>`; })}
      </div>
    </div>
    ${c.tmdbId ? html`<p class="legal" style="margin-top:20px">Teile laut The Movie Database (TMDB).</p>` : ''}
  `);
  hydrateImages(root);
  return [
    on(root, 'click', '[data-action=edit]', () => editSheet(c)),
    on(root, 'click', '[data-action=ov]', (e, el) => el.classList.toggle('clamped')),
    on(root, 'click', '[data-add]', (e, b) => openTmdbAddSheet('movie', +b.dataset.add)),
    on(root, 'click', '[data-wish]', async (e, b) => {
      if (!tmdb.hasKey()) { toast('TMDB-Schlüssel erforderlich.', { tone: 'warn' }); return; }
      b.disabled = true;
      try {
        await createWorkFromTmdb('movie', +b.dataset.wish, w => [{ store: 'wishlist', put: { id: uid('wl'), workId: w.id, format: 'bluray', editionWish: '', priority: 2, targetPrice: null, notes: '', status: 'wanted', seasons: [], createdAt: nowISO(), updatedAt: nowISO() } }]);
        toast('Auf die Wunschliste gesetzt.', { check: true });
      } catch (err) { toast(err.message, { tone: 'err' }); b.disabled = false; }
    }),
  ];
}

function editSheet(c) {
  const isNew = !c;
  let members = c ? [...c.workIds] : [];
  const draw = el => {
    paint(el.querySelector('[data-role=members]'), members.length ? html`<div class="rows">${members.map(id => state.works.get(id)).filter(Boolean).map(w => html`<div class="row row--compact">${cover(w)}<div class="row__main"><div class="row__title">${w.title}</div><div class="row__sub">${w.year || ''}</div></div><div class="row__end"><button type="button" class="icon-btn" data-rm="${w.id}" aria-label="Entfernen">${icon('close', 18)}</button></div></div>`)}</div>` : html`<p class="t-muted t-small">Noch keine Filme.</p>`);
    hydrateImages(el);
  };
  openSheet({
    title: isNew ? 'Neue Filmreihe' : 'Filmreihe bearbeiten', full: true,
    primary: { label: 'Sichern', onClick: async ({ el }) => {
      const name = el.querySelector('[name=name]').value.trim();
      if (!name) { toast('Bitte einen Namen eingeben.', { tone: 'warn' }); return false; }
      const removed = c ? c.workIds.filter(id => !members.includes(id)) : [];
      const next = c ? { ...c, name, nameLocked: name !== c.name || c.nameLocked, workIds: members, excludedWorkIds: [...new Set([...(c.excludedWorkIds || []), ...removed])].filter(id => !members.includes(id)), updatedAt: nowISO() }
        : { id: uid('c'), name, tmdbId: null, overview: '', posterPath: null, backdropPath: null, parts: [], workIds: members, excludedWorkIds: [], source: 'manual', nameLocked: true, createdAt: nowISO(), updatedAt: nowISO() };
      await commit([{ store: 'collections', put: next }]);
      toast('Filmreihe gespeichert.', { check: true });
      if (isNew) go(`/collections/${next.id}`);
    } },
    content: html`<div class="field"><label>Name</label><input class="input" name="name" value="${c?.name || ''}"></div>
      <div class="group-title t-label">Filme</div><div data-role="members"></div>
      <div class="group-title t-label">Film hinzufügen</div>
      <input class="input" data-role="q" placeholder="In deiner Sammlung suchen" autocomplete="off"><div class="rows" data-role="hits"></div>
      ${c ? html`<button type="button" class="btn btn-danger btn-block" style="margin-top:26px" data-action="delete">${icon('trash', 18)}Filmreihe löschen</button><p class="hint" style="margin-top:6px">Die Filme selbst bleiben erhalten.</p>` : ''}`,
    onMount(el, close) {
      draw(el);
      on(el, 'click', '[data-rm]', (e, b) => { members = members.filter(x => x !== b.dataset.rm); draw(el); });
      on(el, 'input', '[data-role=q]', e => {
        const hits = searchWorks(e.target.value, { limit: 8 }).filter(r => !r.partial && !members.includes(r.work.id));
        paint(el.querySelector('[data-role=hits]'), hits.map(r => html`<button type="button" class="row row--compact" style="width:100%;text-align:left" data-addw="${r.work.id}">${cover(r.work)}<div class="row__main"><div class="row__title">${r.work.title}</div><div class="row__sub">${r.work.year || ''}</div></div><div class="row__end">${icon('plus', 18)}</div></button>`));
        hydrateImages(el);
      });
      on(el, 'click', '[data-addw]', (e, b) => { members.push(b.dataset.addw); el.querySelector('[data-role=q]').value = ''; el.querySelector('[data-role=hits]').innerHTML = ''; draw(el); });
      on(el, 'click', '[data-action=delete]', async () => {
        if (!(await confirmDialog({ title: 'Filmreihe löschen?', text: 'Die Gruppierung wird entfernt, die Filme bleiben erhalten.', confirm: 'Löschen', danger: true }))) return;
        await commit([{ store: 'collections', del: c.id }]); close(); toast('Filmreihe gelöscht.'); go('/collections', { replace: true });
      });
    },
  });
}

export function render(root, params) {
  const offs = params.id ? detailView(root, params.id) : listView(root);
  return () => offs.forEach(f => f());
}
