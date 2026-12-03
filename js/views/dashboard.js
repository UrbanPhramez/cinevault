// Übersicht „Mein Kino.“ – kompakter Überblick, die Filme bleiben die Hauptdarsteller
import { html, render as paint, on } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { cover, sectionHead, notice, pageHead, topbar } from '../ui/components.js';
import { state, idx, meta, changesSinceBackup } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { dashboardCounts } from '../core/stats.js';
import { pref } from '../core/prefs.js';
import { hasKey as hasTmdb } from '../services/tmdb.js';
import { pendingWorks, startEnrichment, job, onJob } from '../services/enrich.js';
import { backupAgeDays } from '../services/backup.js';
import { fmtNumber, fmtDate } from '../core/util.js';
import { FORMATS } from '../core/model.js';
import { renderRoute } from '../app.js';

let pickId = null;

function randomPick(exclude) {
  const owned = [...state.works.values()].filter(w => ownership(w.id).owned && w.id !== exclude);
  if (!owned.length) return null;
  const unwatched = owned.filter(w => !w.personal?.watched);
  const pool = unwatched.length ? unwatched : owned;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function openReviewCount() {
  const notes = (meta.importReview || []).filter(n => !n.resolved).length;
  const amb = [...state.works.values()].filter(w => ['ambiguous', 'notfound', 'error'].includes(w.enrich?.status)).length;
  return notes + amb;
}

export function render(root) {
  const c = dashboardCounts();
  if (!pickId || !state.works.get(pickId) || !ownership(pickId).owned) pickId = randomPick()?.id || null;
  const pick = pickId ? state.works.get(pickId) : null;
  const inColl = [...state.works.values()].filter(w => (idx.editionsByWork.get(w.id) || []).length);
  const recent = inColl.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '') || (a.sortKey || '').localeCompare(b.sortKey || '')).slice(0, 14);
  const watched = [...state.watchHistory.values()].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  const seen = [...new Set(watched.map(h => h.workId))].slice(0, 14).map(id => state.works.get(id)).filter(Boolean);
  const reviewCount = openReviewCount();
  const pending = hasTmdb() ? pendingWorks().length : 0;
  const age = backupAgeDays();
  const needBackup = state.works.size > 0 && changesSinceBackup() > 0 && (age == null || age >= pref('backupReminderDays'));
  const notices = [];
  if (!hasTmdb() && state.works.size) {
    notices.push(html`<a class="card-link" href="#/settings?s=api">${icon('sparkle', 22, 'i-lead')}<span class="card-link__main"><span class="card-link__title">Cover und Filmdaten ergänzen</span><div class="card-link__sub">Kostenlosen TMDB-Schlüssel einrichten – Besetzung, Regie, Filmmusik, Trailer.</div></span>${icon('arrowRight', 18, 'arrow')}</a>`);
  } else if (pending || job.running) {
    notices.push(html`<div class="card-link" id="dash-job">${icon('refresh', 22, 'i-lead')}<span class="card-link__main"><span class="card-link__title">${job.running ? `Filmdaten werden ergänzt · ${job.done}/${job.total}` : `${fmtNumber(pending)} Titel noch ohne Filmdaten`}</span>
      ${job.running ? html`<div class="progress" style="margin-top:8px"><span style="width:${job.total ? (job.done / job.total) * 100 : 0}%"></span></div>` : html`<div class="card-link__sub">Abgleich mit TMDB – jederzeit unterbrech- und fortsetzbar.</div>`}</span>
      ${job.running ? '' : html`<button class="btn btn-sm btn-gold" data-action="enrich">Starten</button>`}</div>`);
  }
  if (reviewCount) notices.push(html`<a class="card-link" href="#/review">${icon('alert', 22, 'i-lead')}<span class="card-link__main"><span class="card-link__title">${reviewCount} ${reviewCount === 1 ? 'Eintrag' : 'Einträge'} zur Prüfung</span><div class="card-link__sub">Unklare Angaben werden vorgelegt statt geraten.</div></span>${icon('arrowRight', 18, 'arrow')}</a>`);
  if (needBackup) notices.push(html`<a class="card-link" href="#/data">${icon('download', 22, 'i-lead')}<span class="card-link__main"><span class="card-link__title">${age == null ? 'Noch kein Backup erstellt' : `Letztes Backup vor ${age} Tagen`}</span><div class="card-link__sub">Lokale Daten sind kein dauerhaftes Backup – jetzt in iCloud Drive sichern.</div></span>${icon('arrowRight', 18, 'arrow')}</a>`);

  const pickOwn = pick ? ownership(pick.id) : null;
  paint(root, html`
    ${topbar({ title: 'Mein Kino.' })}
    ${pageHead({ eyebrow: 'Personal Movie Archive', title: 'Mein Kino.', plus: true })}
    <a class="input-search" href="#/search">${icon('search', 18)}<span>Titel, Person, Jahr …</span></a>

    <div style="margin-top:14px">
      <div class="numbers">
        <a href="#/collection?type=movie"><div class="numbers__v">${fmtNumber(c.movies)}</div><div class="numbers__l">Filme</div></a>
        <a href="#/collection?fmt=uhd"><div class="numbers__v" style="color:var(--gold-2)">${fmtNumber(c.uhd)}</div><div class="numbers__l">4K UHD</div></a>
        <a href="#/collection?watched=no"><div class="numbers__v">${fmtNumber(c.unwatched)}</div><div class="numbers__l">Ungesehen</div></a>
      </div>
      <div class="numbers-sub">
        <a href="#/collection?fmt=bluray"><b>${fmtNumber(c.bluray)}</b> Blu-ray</a>
        <a href="#/collection?type=series"><b>${fmtNumber(c.series)}</b> Serien</a>
        <a href="#/boxsets"><b>${fmtNumber(c.boxsets)}</b> Boxsets</a>
        <a href="#/wishlist"><b>${fmtNumber(c.wishlist)}</b> Wünsche</a>
        ${c.ordered ? html`<a href="#/collection?state=ordered"><b>${fmtNumber(c.ordered)}</b> bestellt</a>` : ''}
      </div>
    </div>

    ${recent.length ? html`<div class="section" style="margin-top:28px">${sectionHead('Zuletzt hinzugefügt', '#/collection?sort=added')}
      <div class="rail">${recent.map(w => html`<a class="card" href="#/work/${w.id}">${cover(w, { badges: true })}<div class="card__title t-clamp2">${w.title}</div><div class="card__meta">${w.year || ''}</div></a>`)}</div></div>` : ''}

    <div class="section" style="margin-top:24px">
      <a class="card-link" href="#/foryou" style="margin-bottom:10px">${icon('sparkle', 22, 'i-lead')}<span class="card-link__main"><span class="card-link__title">Für dich</span><div class="card-link__sub">Vorschläge passend zu deinem Filmgeschmack</div></span>${icon('arrowRight', 18, 'arrow')}</a>
      <a class="card-link card-gold" href="#/search">${icon('scan', 22, 'i-lead')}<span class="card-link__main"><span class="card-link__title">Schon im Regal?</span><div class="card-link__sub">Bestand prüfen oder Barcode scannen</div></span>${icon('arrowRight', 18, 'arrow')}</a>
    </div>

    ${pick ? html`<div class="section" style="margin-top:28px">
      <div class="section-head"><h2>Heute wiederentdecken</h2><button class="link" data-action="reroll">${icon('refresh', 15)} Andere</button></div>
      <a class="row" href="#/work/${pick.id}" style="border:0">
        ${cover(pick)}
        <div class="row__main"><div class="row__title">${pick.title}</div><div class="row__sub">${[pick.year, pickOwn.formats.map(f => FORMATS[f].label).join(' / '), pick.personal?.watched ? 'Gesehen' : 'Ungesehen'].filter(Boolean).join('  ·  ')}</div></div>
        <div class="row__end">${icon('arrowRight', 18)}</div>
      </a>
    </div>` : ''}

    ${notices.length ? html`<div class="section" style="margin-top:24px">${notices}</div>` : ''}

    ${seen.length ? html`<div class="section">${sectionHead('Zuletzt angesehen')}
      <div class="rail">${seen.map(w => {
        const last = idx.watchByWork.get(w.id)?.[0];
        return html`<a class="card" href="#/work/${w.id}">${cover(w)}<div class="card__title t-clamp2">${w.title}</div><div class="card__meta">${last ? fmtDate(last.date) : ''}</div></a>`;
      })}</div></div>` : ''}

    <div class="section" style="margin-top:24px">
      <div class="quick">
        <a href="#/tonight">${icon('dice', 20)}Was schaue ich heute?</a>
        <a href="#/collections">${icon('stack', 20)}Filmreihen</a>
      </div>
    </div>

    ${!state.works.size ? html`<div class="section">${notice({ iconName: 'film', title: 'Leere Sammlung', body: 'Tippe auf Plus, um Filme hinzuzufügen oder eine Liste zu importieren.' })}</div>` : ''}
  `);

  const offs = [
    on(root, 'click', '[data-action=reroll]', e => { e.preventDefault(); pickId = randomPick(pickId)?.id || pickId; renderRoute({ keepScroll: true }); }),
    on(root, 'click', '[data-action=enrich]', () => startEnrichment()),
    onJob(() => {
      const box = root.querySelector('#dash-job .card-link__title');
      if (box && job.running) box.textContent = `Filmdaten werden ergänzt · ${job.done}/${job.total}`;
      const bar = root.querySelector('#dash-job .progress > span');
      if (bar) bar.style.width = `${job.total ? (job.done / job.total) * 100 : 0}%`;
    }),
  ];
  return () => offs.forEach(f => f());
}
