// Geteilte Wunschliste – Nur-Lese-Ansicht für Empfänger (Daten aus dem Link)
import { html, render as paint } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { pageHead, notice } from '../ui/components.js';
import { FORMATS, seasonsLabel } from '../core/model.js';
import { fmtDate } from '../core/util.js';
import { shopLinks } from '../services/links.js';
import { img } from '../services/tmdb.js';
import { decodePayload } from '../services/share.js';

const PRIO = ['', 'Hoch', 'Mittel', 'Niedrig'];

function item(it) {
  const links = shopLinks({ title: it.t, format: it.f, editionWish: it.e, seasons: it.s });
  return html`<div class="card-block" style="display:grid;grid-template-columns:72px 1fr;gap:14px;margin-bottom:12px">
    <div class="cover" style="font-size:9px"><div class="cover-type"><div><div class="cover-type__title">${it.t}</div><div class="cover-type__line"></div></div><div class="cover-type__year">${it.y || ''}</div></div>${it.pp ? html`<img src="${img(it.pp, 'w185')}" alt="" loading="lazy" crossorigin="anonymous" data-fade>` : ''}</div>
    <div style="min-width:0">
      <div class="t-head">${it.t}</div>
      <div class="t-caption" style="margin-top:2px">${[it.y, it.s?.length ? seasonsLabel(it.s) : '', it.e].filter(Boolean).join(' · ')}</div>
      <div class="pills" style="margin-top:8px"><span class="pill ${it.f === 'uhd' ? 'pill-gold' : ''}">${FORMATS[it.f]?.label || 'Format egal'}</span>${it.up ? html`<span class="pill">Upgrade von Blu-ray</span>` : ''}<span class="pill">Priorität ${PRIO[it.p] || 'Mittel'}</span>${it.o ? html`<span class="pill pill-warn">bereits bestellt</span>` : ''}</div>
      <div class="pills" style="margin-top:10px">
        ${it.u ? html`<a class="btn btn-sm btn-gold" href="${it.u}" target="_blank" rel="noopener">${icon('cart', 15)}Zum Produkt</a>` : ''}
        ${links.map(l => html`<a class="btn btn-sm btn-ghost" href="${l.url}" target="_blank" rel="noopener">${l.name}</a>`)}
      </div>
    </div>
  </div>`;
}

export function render(root, params, query) {
  paint(root, html`<div class="loading" style="padding-top:120px"><span class="spinner"></span>Wunschliste wird geöffnet …</div>`);
  (async () => {
    let data = null;
    try { data = query.d ? await decodePayload(query.d) : null; } catch { data = null; }
    if (!data || !Array.isArray(data.i)) {
      paint(root, html`<div style="padding-top:60px">${notice({ tone: 'err', iconName: 'alert', title: 'Link ungültig', body: 'Diese geteilte Wunschliste konnte nicht gelesen werden. Bitte den Link vollständig kopieren.' })}</div>`);
      return;
    }
    paint(root, html`
      <div style="padding-top:calc(var(--safe-t) + 18px)">
        ${pageHead({ eyebrow: 'Cinevault · Wunschliste', title: data.n ? `Wünsche von ${data.n}` : 'Film-Wunschliste', sub: `${data.i.length} ${data.i.length === 1 ? 'Titel' : 'Titel'} · Stand ${fmtDate(data.d)}` })}
        ${data.i.length ? data.i.map(item) : html`<p class="t-muted">Diese Wunschliste ist leer.</p>`}
        <p class="legal" style="margin-top:24px">Die Shop-Knöpfe öffnen die Suche des jeweiligen Shops nach Titel und Format. Bitte die genaue Edition vor dem Kauf prüfen. Filmbilder: The Movie Database (TMDB). Erstellt mit CINEVAULT – Personal Movie Archive.</p>
      </div>`);
  })();
}
