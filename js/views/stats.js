// Statistiken
import { html, render as paint } from '../ui/dom.js';
import { topbar, pageTitle, bars, notice } from '../ui/components.js';
import { computeStats } from '../core/stats.js';
import { fmtNumber, fmtMoney, fmtHours } from '../core/util.js';

const tile = (v, l, gold = false) => html`<div class="stat${gold ? ' stat--gold' : ''}"><div class="stat__value">${v}</div><div class="stat__label">${l}</div></div>`;
const people = list => list.length ? bars(list.map(x => [x.person.name, x.count]), { limit: 8 }) : html`<p class="t-muted t-small">Nach dem TMDB-Abgleich verfügbar (nur Personen mit mindestens zwei Titeln).</p>`;

export function render(root) {
  const s = computeStats();
  const monthLabel = k => { const [y, m] = k.split('-'); return new Date(+y, +m - 1, 1).toLocaleDateString('de-DE', { month: 'short', year: 'numeric' }); };
  paint(root, html`
    ${topbar({ title: 'Statistiken', back: true })}
    ${pageTitle('Statistiken', 'Berechnet aus deinem tatsächlichen Datenbestand.')}

    <div class="t-label" style="margin-bottom:10px">Werke</div>
    <div class="stats">${tile(fmtNumber(s.works), 'Werke gesamt', true)}${tile(fmtNumber(s.movies), 'Filme')}${tile(fmtNumber(s.series), 'Serien')}${tile(fmtNumber(s.seasonsOwned), 'Staffeln vorhanden')}</div>
    <div class="t-label" style="margin:22px 0 10px">Physische Objekte</div>
    <div class="stats">${tile(fmtNumber(s.physical), 'Objekte gesamt', true)}${tile(fmtNumber(s.uhd), '4K UHD')}${tile(fmtNumber(s.bluray), 'Blu-ray')}${tile(fmtNumber(s.boxsets), 'Boxsets')}</div>
    ${s.dvd || s.other ? html`<div class="stats" style="margin-top:10px">${tile(fmtNumber(s.dvd), 'DVD')}${tile(fmtNumber(s.other), 'Sonstige')}</div>` : ''}
    <p class="hint" style="margin-top:8px">Physische Objekte = einzelne Editionen + Boxsets. Editionen innerhalb eines Boxsets werden nicht doppelt gezählt.</p>

    <div class="section"><div class="section-head"><h2>Gesehen</h2></div>
      <div class="stats" style="grid-template-columns:1fr 1fr">${tile(fmtNumber(s.watched), 'gesehen')}${tile(fmtNumber(s.unwatched), 'nicht als gesehen markiert')}</div>
      ${s.works ? html`<div class="progress" style="margin-top:12px;height:6px"><span style="width:${(s.watched / s.works) * 100}%"></span></div>` : ''}
    </div>

    <div class="section"><div class="section-head"><h2>Bewertungen & Laufzeit</h2></div>
      <div class="stats" style="grid-template-columns:1fr 1fr">
        ${tile(s.imdbAvg != null ? fmtNumber(s.imdbAvg, 1) : '–', `Ø IMDb (${s.imdbCount} Titel)`)}
        ${tile(s.ownAvg != null ? fmtNumber(s.ownAvg, 1) : '–', `Ø eigene Bewertung (${s.ownCount})`)}
      </div>
      <div class="panel" style="margin-top:10px"><div class="t-label">Gesamtlaufzeit der Filme</div><div class="t-title" style="margin-top:6px">${s.runtimeCount ? fmtHours(s.runtimeTotal) : '–'}</div><div class="t-caption" style="margin-top:4px">${s.runtimeCount < s.moviesTotal ? `Basierend auf ${s.runtimeCount} von ${s.moviesTotal} Filmen mit bekannter Laufzeit.` : 'Alle Filme mit bekannter Laufzeit.'}</div></div>
      <div class="panel"><div class="t-label">Gesamtwert (eingetragene Kaufpreise)</div><div class="t-title" style="margin-top:6px">${s.valueCount ? fmtMoney(s.valueTotal) : '–'}</div><div class="t-caption" style="margin-top:4px">${s.valueCount ? `Summe aus ${s.valueCount} von ${s.physical} Objekten. Fehlende Preise werden nicht geschätzt.` : 'Noch keine Kaufpreise eingetragen. Fehlende Preise werden nicht geschätzt.'}</div></div>
    </div>

    <div class="section"><div class="section-head"><h2>Genres</h2></div>${s.genres.length ? bars(s.genres, { limit: 12 }) : html`<p class="t-muted t-small">TMDB-Genres erscheinen nach dem Metadatenabgleich.</p>`}</div>
    ${s.categories.length ? html`<div class="section"><div class="section-head"><h2>Kategorien deiner Liste</h2></div>${bars(s.categories, { limit: 20 })}</div>` : ''}
    <div class="section"><div class="section-head"><h2>Jahrzehnte</h2></div>${bars(s.decades.map(([d, n]) => [`${d}er`, n]), { limit: 20 })}</div>
    <div class="section"><div class="section-head"><h2>Produktionsländer</h2></div>${s.countries.length ? bars(s.countries, { limit: 10 }) : html`<p class="t-muted t-small">Nach dem Metadatenabgleich verfügbar.</p>`}</div>

    <div class="section"><div class="section-head"><h2>Häufigste Regisseure</h2></div>${people(s.topDirectors)}</div>
    <div class="section"><div class="section-head"><h2>Häufigste Filmkomponisten</h2></div>${people(s.topComposers)}</div>
    <div class="section"><div class="section-head"><h2>Häufigste Schauspieler</h2></div>${people(s.topCast)}</div>
    <div class="section"><div class="section-head"><h2>Häufigste Produzenten</h2></div>${people(s.topProducers)}</div>

    <div class="section"><div class="section-head"><h2>Entwicklung der Sammlung</h2></div>
      ${s.timeline.length ? bars(s.timeline.map(([k, n]) => [monthLabel(k), n]), { limit: 36 }) : ''}
      ${s.purchaseDated < s.physical ? html`<div style="margin-top:12px">${notice({ iconName: 'info', body: `${s.physical - s.purchaseDated} von ${s.physical} Objekten haben kein Kaufdatum – für sie wird das Erfassungsdatum in CINEVAULT verwendet.` })}</div>` : ''}
    </div>
  `);
}
