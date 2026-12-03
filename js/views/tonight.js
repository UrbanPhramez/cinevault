// Was schaue ich heute? – Zufallsauswahl aus dem eigenen Bestand (ohne KI-Dienst)
import { html, render as paint, on, raw, formData } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, pageTitle, cover, tmdbImg, formatBadges, imdbInline, notice } from '../ui/components.js';
import { state, idx, settings, setSetting, personalRating, imdbRating } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { filterOptions } from '../core/query.js';
import { FORMATS, groupOfJob, WORK_TYPES } from '../core/model.js';
import { decadeOf, fmtRuntime, fmtNumber } from '../core/util.js';
import { renderRoute } from '../app.js';

let pickId = null;

function defaults() {
  return { genre: '', maxRuntime: '', decade: '', year: '', format: '', imdbMin: '', ownMin: '', watched: 'no', actor: '', director: '', composer: '', type: 'movie' };
}

function matches(f) {
  return [...state.works.values()].filter(w => {
    const o = ownership(w.id);
    if (!o.owned) return false;
    if (f.type === 'movie' && (w.type === 'series' || w.type === 'miniseries')) return false;
    if (f.type === 'series' && !(w.type === 'series' || w.type === 'miniseries')) return false;
    if (f.genre && !(w.genres || []).includes(f.genre) && w.category !== f.genre) return false;
    if (f.maxRuntime && (!w.runtime || w.runtime > +f.maxRuntime)) return false;
    if (f.decade && decadeOf(w.year) !== +f.decade) return false;
    if (f.year && w.year !== +f.year) return false;
    if (f.format && !o.formats.includes(f.format)) return false;
    if (f.imdbMin) { const r = imdbRating(w.id)?.value; if (r == null || r < +f.imdbMin) return false; }
    if (f.ownMin) { const r = personalRating(w.id); if (r == null || r < +f.ownMin) return false; }
    if (f.watched === 'no' && w.personal?.watched) return false;
    if (f.watched === 'yes' && !w.personal?.watched) return false;
    const has = (name, test) => (idx.creditsByWork.get(w.id) || []).some(c => c.name.toLowerCase() === name.toLowerCase() && test(c));
    if (f.actor && !has(f.actor, c => c.kind === 'cast')) return false;
    if (f.director && !has(f.director, c => groupOfJob(c.job) === 'director')) return false;
    if (f.composer && !has(f.composer, c => groupOfJob(c.job) === 'composer')) return false;
    return true;
  });
}

export function render(root) {
  const f = { ...defaults(), ...(settings.tonightFilters || {}) };
  const opts = filterOptions([...state.works.values()].filter(w => ownership(w.id).owned));
  const genres = [...new Set([...opts.genres, ...opts.categories])].sort();
  const list = matches(f);
  if (pickId && !list.some(w => w.id === pickId)) pickId = null;
  const pick = pickId ? state.works.get(pickId) : null;
  const sel = (name, label, options, fmt = v => v) => html`<div class="field"><label>${label}</label><select class="input" name="${name}"><option value="">Egal</option>${options.map(v => html`<option value="${v}" ${raw(String(f[name]) === String(v) ? 'selected' : '')}>${fmt(v)}</option>`)}</select></div>`;
  const person = (name, label, l) => html`<div class="field"><label>${label}</label><input class="input" name="${name}" list="tn-${name}" value="${f[name]}" placeholder="Egal" autocomplete="off"><datalist id="tn-${name}">${l.map(p => html`<option value="${p.name}"></option>`)}</datalist></div>`;

  paint(root, html`
    ${topbar({ title: 'Was schaue ich heute?', back: true })}
    ${pageTitle('Was schaue ich heute?', 'Eine zufällige Auswahl aus deinem eigenen Bestand.')}
    ${pick ? html`<div class="pick feature">
      <div class="feature__bg">${tmdbImg(pick.backdropPath, 'w1280')}</div>
      <div class="feature__inner">${cover(pick, { size: 'w342' })}<div>
        <div class="t-label feature__eyebrow">${WORK_TYPES[pick.type]} · ${pick.personal?.watched ? 'schon gesehen' : 'ungesehen'}</div>
        <div class="feature__title">${pick.title}</div>
        <div class="feature__meta">${[pick.year, fmtRuntime(pick.runtime), (pick.genres || []).slice(0, 2).join(', ') || pick.category].filter(Boolean).join(' · ')} ${imdbInline(pick.id)}</div>
        <div class="feature__meta">${formatBadges(ownership(pick.id).formats)}</div>
        <div class="feature__actions"><a class="btn btn-primary btn-sm" href="#/work/${pick.id}">Details</a><button class="btn btn-sm" data-action="roll">${icon('dice', 16)}Andere</button></div>
      </div></div>
    </div>${pick.overview ? html`<p class="overview clamped" style="margin-top:14px">${pick.overview}</p>` : ''}` : ''}
    <button class="btn btn-primary btn-block" style="margin-top:${pick ? 18 : 0}px" data-action="roll" ${raw(list.length ? '' : 'disabled')}>${icon('dice', 19)}${list.length ? `Zufällig auswählen (${fmtNumber(list.length)} passende Titel)` : 'Keine passenden Titel'}</button>
    <form class="section" data-form="f" onsubmit="return false">
      <div class="section-head"><h2>Kriterien</h2><button type="button" class="link" data-action="reset">Zurücksetzen</button></div>
      <div class="field-row">
        <div class="field"><label>Art</label><select class="input" name="type"><option value="">Alles</option><option value="movie" ${raw(f.type === 'movie' ? 'selected' : '')}>Filme</option><option value="series" ${raw(f.type === 'series' ? 'selected' : '')}>Serien</option></select></div>
        <div class="field"><label>Gesehen</label><select class="input" name="watched"><option value="">Egal</option><option value="no" ${raw(f.watched === 'no' ? 'selected' : '')}>Ungesehen</option><option value="yes" ${raw(f.watched === 'yes' ? 'selected' : '')}>Gesehen</option></select></div>
      </div>
      <div class="field-row" style="margin-top:14px">${sel('genre', 'Genre / Kategorie', genres)}${sel('maxRuntime', 'Maximale Laufzeit', [90, 100, 120, 150, 180], v => `${v} Min.`)}</div>
      <div class="field-row" style="margin-top:14px">${sel('decade', 'Jahrzehnt', opts.decades, d => `${d}er`)}${sel('year', 'Jahr', opts.years)}</div>
      <div class="field-row" style="margin-top:14px">${sel('format', 'Format', Object.keys(FORMATS), k => FORMATS[k].label)}${sel('imdbMin', 'IMDb mindestens', [6, 7, 7.5, 8, 8.5], v => String(v).replace('.', ','))}</div>
      <div class="field-row" style="margin-top:14px">${sel('ownMin', 'Eigene Bewertung mind.', [6, 7, 8, 9])}${person('actor', 'Schauspieler', opts.actors)}</div>
      <div class="field-row" style="margin-top:14px">${person('director', 'Regie', opts.directors)}${person('composer', 'Filmmusik', opts.composers)}</div>
      ${!opts.actors.length ? html`<p class="hint" style="margin-top:10px">Laufzeit, Bewertungen und Personen stehen nach dem TMDB-/OMDb-Abgleich zur Verfügung.</p>` : ''}
    </form>
  `);
  const form = root.querySelector('[data-form=f]');
  const saveFilters = async () => { const d = formData(form); await setSetting('tonightFilters', d, { silent: true }); };
  const roll = () => {
    const l = matches({ ...defaults(), ...(settings.tonightFilters || {}) });
    if (!l.length) return;
    let next = l[Math.floor(Math.random() * l.length)];
    if (l.length > 1) while (next.id === pickId) next = l[Math.floor(Math.random() * l.length)];
    pickId = next.id;
    renderRoute({ keepScroll: true });
  };
  const offs = [
    on(root, 'change', '[data-form=f] select, [data-form=f] input', async () => { await saveFilters(); renderRoute({ keepScroll: true }); }),
    on(root, 'click', '[data-action=roll]', roll),
    on(root, 'click', '[data-action=reset]', async () => { await setSetting('tonightFilters', defaults(), { silent: true }); renderRoute({ keepScroll: true }); }),
  ];
  return () => offs.forEach(x => x());
}
void notice;
