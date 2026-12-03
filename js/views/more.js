// „Mehr“: Verwaltung, Statistik, Backup & Optionen
import { html, render as paint } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, pageHead } from '../ui/components.js';
import { state, meta, changesSinceBackup } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { dashboardCounts } from '../core/stats.js';
import { APP_VERSION, fmtNumber, fmtDateTime } from '../core/util.js';
import { openReviewCount } from './dashboard.js';
import { isSeriesType } from '../core/model.js';

const link = (href, ic, title, sub = '', value = '') => html`<a class="card-link" href="${href}">${icon(ic, 21, 'i-lead')}<span class="card-link__main"><span class="card-link__title">${title}</span>${sub ? html`<div class="card-link__sub">${sub}</div>` : ''}</span>${value !== '' ? html`<span class="t-caption">${value}</span>` : ''}${icon('arrowRight', 18, 'arrow')}</a>`;

export function render(root) {
  const c = dashboardCounts();
  const upgrades = [...state.works.values()].filter(w => ownership(w.id).blurayOnly).length;
  const series = [...state.works.values()].filter(w => isSeriesType(w.type) && ownership(w.id).owned).length;
  const review = openReviewCount();
  const uhdShare = c.bluray + c.uhd ? (c.uhd / (c.bluray + c.uhd)) * 100 : 0;
  const changes = changesSinceBackup();
  paint(root, html`
    ${topbar({ title: 'Mehr' })}
    ${pageHead({ eyebrow: 'Dein Cinevault', title: 'Mehr' })}
    <a class="card-block" href="#/stats" style="display:block">
      <div class="card-link__title">Deine Sammlung in Zahlen</div>
      <div style="display:flex;align-items:baseline;gap:10px;margin-top:12px"><span class="numbers__v" style="font-size:38px">${fmtNumber(c.movies)}</span><span class="t-caption">Filme</span><span style="margin-left:auto" class="pill pill-gold">${fmtNumber(c.uhd)} in 4K</span></div>
      <div class="progress" style="margin-top:14px"><span style="width:${uhdShare}%"></span></div>
      <div class="t-caption" style="margin-top:8px">${fmtNumber(c.series)} Serien · ${fmtNumber(c.bluray)} Blu-ray · ${fmtNumber(c.boxsets)} Boxsets</div>
    </a>
    <div style="margin-top:14px">
      ${link('#/stats', 'chart', 'Statistik', 'Formate, Genres und Jahrzehnte')}
      ${link('#/data', 'download', 'Import & Backup', 'Sammlung sichern und übertragen')}
      ${link('#/settings', 'settings', 'Einstellungen', 'Darstellung und Datenquellen')}
    </div>
    <div class="group-title t-label">Sammlung verwalten</div>
    <div style="margin-top:0">
      ${link('#/collections', 'stack', 'Filmreihen', 'Vollständigkeit und fehlende Teile', fmtNumber(state.collections.size))}
      ${link('#/boxsets', 'box', 'Boxsets', 'Physische Sammlungen mehrerer Werke', fmtNumber(state.boxsets.size))}
      ${link('#/collection?type=series', 'tv', 'Serien & Staffeln', '', fmtNumber(series))}
      ${link('#/upgrades', 'upgrade', '4K-Upgrades', 'Titel, die du nur auf Blu-ray besitzt', fmtNumber(upgrades))}
      ${link('#/foryou', 'sparkle', 'Für dich', 'Geschmacksprofil und Filmvorschläge')}
      ${link('#/tonight', 'dice', 'Was schaue ich heute?', 'Zufällige Auswahl aus deinem Bestand')}
      ${link('#/review', 'alert', 'Zur Prüfung', 'Importhinweise und Filmzuordnungen', review ? fmtNumber(review) : '')}
      ${link('#/info', 'info', 'Über CINEVAULT', `Version ${APP_VERSION} · Quellen · Datenschutz · Installation`)}
    </div>
    <a class="card-link ${meta.lastBackupAt && !changes ? 'card-green' : ''}" href="#/data" style="margin-top:22px">
      <span class="card-link__main"><span class="card-link__title" style="display:flex;align-items:center;gap:8px"><span style="width:7px;height:7px;border-radius:50%;background:var(--ok);display:inline-block"></span>Lokal gespeichert</span>
      <div class="card-link__sub" style="margin-top:6px">${meta.lastBackupAt ? `Letztes Backup: ${fmtDateTime(meta.lastBackupAt)}${changes ? ` · ${changes === 1 ? 'eine Änderung' : fmtNumber(changes) + ' Änderungen'} seitdem` : ''}` : 'Noch kein Backup erstellt'}</div>
      <div class="card-link__sub">Bestandsprüfung auch ohne Internet</div></span>
    </a>
    <p class="legal" style="text-align:center;margin-top:28px">CINEVAULT · Personal Movie Archive<br>Meine Sammlung. Meine Filme. Mein Kino.</p>
  `);
}
