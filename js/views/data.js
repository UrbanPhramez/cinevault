// Daten & Backup: Import, Export, Sicherung, Wiederherstellung, Cache, Duplikate, Datenbankinfo
import { html, render as paint, on, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, pageTitle, notice, openSheet, toast, confirmDialog, cover, hydrateImages } from '../ui/components.js';
import { state, idx, meta, commit, changesSinceBackup, load, USER_STORES } from '../core/repo.js';
import * as db from '../core/db.js';
import { ownership, collectionWorks } from '../core/status.js';
import { parseFile, planImport, buildImportOps } from '../services/importer.js';
import { openPurchaseImport } from './purchase-import.js';
import { exportBackup, exportCsv, exportTxt, validateBackup, restore, listSnapshots, restoreSnapshot, backupAgeDays, separateOrigin } from '../services/backup.js';
import { imageCacheInfo, clearImageCache } from '../services/images.js';
import { FORMATS, WORK_TYPES } from '../core/model.js';
import { fmtNumber, fmtDateTime, fmtDate, fold, sortKey, compareText }  from '../core/util.js';
import { renderRoute, go } from '../app.js';

const cellBtn = (action, ic, title, sub = '', danger = false) => html`<button class="cell" data-action="${action}"><span class="cell__icon" ${raw(danger ? 'style="color:var(--err)"' : '')}>${icon(ic, 18)}</span><span class="cell__main"><span class="cell__title" ${raw(danger ? 'style="color:var(--err)"' : '')}>${title}</span>${sub ? html`<div class="cell__sub">${sub}</div>` : ''}</span>${icon('chevronRight', 18)}</button>`;

export function render(root) {
  const age = backupAgeDays();
  const changes = changesSinceBackup();
  paint(root, html`
    ${topbar({ title: 'Daten & Backup', back: true })}
    ${pageTitle('Daten & Backup')}
    ${notice({ tone: age == null || changes ? 'warn' : 'ok', iconName: age == null || changes ? 'alert' : 'check2',
      title: meta.lastBackupAt ? `Letztes Backup: ${fmtDateTime(meta.lastBackupAt)}` : 'Noch kein Backup erstellt',
      body: html`Deine Daten liegen lokal in diesem Browser. Das ist <strong style="display:inline">kein dauerhaftes Backup</strong>: Löschen der Websitedaten, Speicherbereinigung durch iOS oder das Entfernen der App vom Home-Bildschirm können sie entfernen. ${changes ? `Seit dem letzten Backup ${changes === 1 ? 'gab es eine Änderung' : `gab es ${fmtNumber(changes)} Änderungen`}.` : ''}` })}

    <div class="group-title t-label">Sichern</div>
    <div class="group">
      ${cellBtn('backup', 'download', 'Vollständiges Backup erstellen', 'JSON mit allen Daten, Relationen, Einstellungen und eigenen Fotos – z. B. in iCloud Drive sichern')}
      ${cellBtn('backup-options', 'settings', 'Backup mit Optionen', 'Ohne Fotos (kleiner) oder inklusive API-Schlüssel')}
    </div>
    <div class="group-title t-label">Wiederherstellen</div>
    <div class="group">
      ${cellBtn('restore', 'upload', 'Backup wiederherstellen', 'Mit Vorschau · Zusammenführen oder vollständig ersetzen')}
      ${cellBtn('snapshots', 'history', 'Automatische Sicherheitskopien', 'Werden vor jeder Wiederherstellung angelegt')}
    </div>
    <div class="group-title t-label">Import</div>
    <div class="group">
      ${cellBtn('purchases', 'cart', 'Käufe importieren (JSON)', 'Aus Rechnungen: Kaufdatum, Preis, Händler, Edition, Boxsets – mit Vorschau')}
      ${cellBtn('import', 'upload', 'Sammlung importieren', 'TXT, CSV, JSON oder CINEVAULT-Backup · mit Importvorschau & Duplikaterkennung')}
      ${cellBtn('seed', 'film', 'Ursprüngliche Sammlungsliste importieren', 'Die mitgelieferte Liste erneut prüfen – vorhandene Einträge werden erkannt')}
    </div>
    <div class="group-title t-label">Export</div>
    <div class="group">
      ${cellBtn('csv', 'download', 'Gesamte Sammlung als CSV', 'Eine Zeile pro physischer Edition')}
      ${cellBtn('txt', 'download', 'Gesamte Sammlung als TXT', 'Im Format deiner ursprünglichen Liste')}
      <a class="cell" href="#/collection"><span class="cell__icon">${icon('filter', 18)}</span><span class="cell__main"><span class="cell__title">Gefilterte Auswahl exportieren</span><div class="cell__sub">In der Sammlung filtern, dann über das Teilen-Symbol</div></span>${icon('chevronRight', 18)}</a>
      <a class="cell" href="#/wishlist"><span class="cell__icon">${icon('bookmark', 18)}</span><span class="cell__main cell__title">Wunschliste exportieren</span>${icon('chevronRight', 18)}</a>
      <a class="cell" href="#/upgrades"><span class="cell__icon">${icon('upgrade', 18)}</span><span class="cell__main cell__title">4K-Upgrade-Liste exportieren</span>${icon('chevronRight', 18)}</a>
    </div>
    <div class="group-title t-label">Wartung</div>
    <div class="group">
      ${cellBtn('duplicates', 'layers', 'Duplikate prüfen')}
      ${cellBtn('cache', 'film', 'Bild-Cache verwalten', 'Offline gespeicherte Cover')}
      ${cellBtn('dbinfo', 'database', 'Datenbankinformationen')}
      ${cellBtn('wipe', 'trash', 'Alle Daten löschen', 'Setzt CINEVAULT vollständig zurück', true)}
    </div>
  `);
  const offs = [
    on(root, 'click', '[data-action=backup]', async () => { const r = await exportBackup({ includeImages: true }); if (r !== 'aborted') { toast('Backup erstellt.', { check: true }); renderRoute({ keepScroll: true }); } }),
    on(root, 'click', '[data-action=backup-options]', () => backupOptions()),
    on(root, 'click', '[data-action=restore]', () => pickFile('.json,application/json', restoreFlow)),
    on(root, 'click', '[data-action=snapshots]', () => snapshotsSheet()),
    on(root, 'click', '[data-action=purchases]', () => openPurchaseImport()),
    on(root, 'click', '[data-action=import]', () => pickFile('.txt,.csv,.tsv,.json,text/plain,text/csv,application/json', importFlow)),
    on(root, 'click', '[data-action=seed]', async () => {
      try { const r = await fetch('data/filmsammlung.txt'); importFlow({ name: 'filmsammlung.txt' }, await r.text()); }
      catch { toast('Die mitgelieferte Liste ist nicht verfügbar.', { tone: 'err' }); }
    }),
    on(root, 'click', '[data-action=csv]', async () => { const r = await exportCsv(collectionWorks(), 'sammlung'); if (r !== 'aborted') toast('CSV exportiert.'); }),
    on(root, 'click', '[data-action=txt]', async () => { const r = await exportTxt(collectionWorks(), 'sammlung'); if (r !== 'aborted') toast('TXT exportiert.'); }),
    on(root, 'click', '[data-action=duplicates]', () => duplicatesSheet()),
    on(root, 'click', '[data-action=cache]', () => cacheSheet()),
    on(root, 'click', '[data-action=dbinfo]', () => dbInfoSheet()),
    on(root, 'click', '[data-action=wipe]', () => wipeAll()),
  ];
  return () => offs.forEach(f => f());
}

function pickFile(accept, cb) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = accept;
  input.onchange = async () => {
    const f = input.files[0]; if (!f) return;
    try { cb(f, await f.text()); } catch (e) { toast('Datei konnte nicht gelesen werden: ' + e.message, { tone: 'err' }); }
  };
  input.click();
}

function backupOptions() {
  openSheet({
    title: 'Backup mit Optionen', primary: { label: 'Erstellen', onClick: async ({ el }) => {
      const r = await exportBackup({ includeImages: el.querySelector('[name=img]').checked, includeKeys: el.querySelector('[name=keys]').checked });
      if (r !== 'aborted') { toast('Backup erstellt.', { check: true }); renderRoute({ keepScroll: true }); }
    } },
    content: html`<label class="check"><input type="checkbox" name="img" checked>Eigene Coverfotos einschließen</label>
      <label class="check"><input type="checkbox" name="keys">API-Schlüssel einschließen</label>
      <p class="hint" style="margin-top:8px">API-Schlüssel nur einschließen, wenn du die Datei sicher aufbewahrst – sie stehen dann im Klartext in der Datei.</p>`,
  });
}

async function restoreFlow(file, text) {
  let obj;
  try { obj = JSON.parse(text); } catch { toast('Die Datei ist kein gültiges JSON.', { tone: 'err' }); return; }
  const v = validateBackup(obj);
  if (!v.ok) {
    if (Array.isArray(obj) || obj?.movies) { importFlow(file, text); return; }
    openSheet({ title: 'Ungültige Datei', content: notice({ tone: 'err', iconName: 'alert', title: 'Keine gültige CINEVAULT-Sicherung', body: html`${v.errors.map(e => html`<div>${e}</div>`)}` }) });
    return;
  }
  const c = v.counts;
  openSheet({
    title: 'Backup wiederherstellen', full: true,
    content: html`<div class="panel"><dl class="kv">
        <dt>Datei</dt><dd>${file.name}</dd><dt>Erstellt</dt><dd>${fmtDateTime(v.createdAt)}</dd><dt>App-Version</dt><dd>${v.appVersion || '–'}</dd>
        <dt>Werke</dt><dd>${fmtNumber(c.works || 0)}</dd><dt>Editionen</dt><dd>${fmtNumber(c.editions || 0)}</dd><dt>Boxsets</dt><dd>${fmtNumber(c.boxsets || 0)}</dd>
        <dt>Personen</dt><dd>${fmtNumber(c.persons || 0)}</dd><dt>Wunschliste</dt><dd>${fmtNumber(c.wishlist || 0)}</dd><dt>Sichtungen</dt><dd>${fmtNumber(c.watchHistory || 0)}</dd><dt>Eigene Fotos</dt><dd>${fmtNumber(c.images || 0)}</dd>
      </dl></div>
      ${v.warnings.length ? html`<div style="margin-top:12px">${notice({ tone: 'warn', iconName: 'alert', body: v.warnings.join(' ') })}</div>` : ''}
      <p class="t-small t-muted" style="margin-top:16px">Aktueller Bestand: ${fmtNumber(state.works.size)} Werke, ${fmtNumber(state.editions.size)} Editionen. Vor der Wiederherstellung wird automatisch eine interne Sicherheitskopie angelegt.</p>
      <div class="btn-row" style="flex-direction:column;margin-top:18px">
        <button class="btn btn-primary" data-mode="merge">${icon('layers', 18)}Zusammenführen</button>
        <p class="hint">Neue Einträge werden ergänzt, bei gleichen Einträgen gewinnt die jüngere Änderung. Was auf dem anderen Gerät gelöscht wurde, wird auch hier gelöscht – außer du hast es hier danach noch geändert.</p>
        <button class="btn btn-danger" data-mode="replace">${icon('refresh', 18)}Vollständig ersetzen</button>
        <p class="hint">Alle aktuellen Daten werden durch das Backup ersetzt.</p>
      </div>`,
    onMount(el, close) {
      on(el, 'click', '[data-mode]', async (e, b) => {
        let mode = b.dataset.mode;
        if (mode === 'merge' && separateOrigin(obj)) {
          const r = await confirmDialog({ title: 'Gleiche Filme, zwei Startlisten', text: 'Dieses Gerät hat die Filmliste beim ersten Start selbst angelegt. Beim Zusammenführen stünde jeder Film doppelt da. Ersetze den Bestand dieses Geräts deshalb einmalig durch das Backup – danach funktioniert das Zusammenführen zwischen den Geräten (inklusive Löschen). Dein TMDB-Schlüssel bleibt erhalten.', confirm: 'Durch Backup ersetzen', danger: true });
          if (!r) { toast('Abgebrochen – es wurde nichts übernommen.', { tone: 'warn', duration: 5000 }); return; }
          mode = 'replace';
        } else if (mode === 'replace') {
          const r = await confirmDialog({ title: 'Alle Daten ersetzen?', text: 'Zur Bestätigung bitte ERSETZEN eingeben.', confirm: 'Ersetzen', danger: true, input: { placeholder: 'ERSETZEN', mustEqual: 'ERSETZEN' } });
          if (!r) return;
        }
        b.disabled = true; b.innerHTML = '<span class="spinner"></span> Stelle wieder her …';
        try {
          const res = await restore(obj, mode);
          close();
          toast(mode === 'replace'
            ? `Backup vom ${fmtDateTime(obj.createdAt)} übernommen: ${fmtNumber(state.works.size)} Titel, ${fmtNumber(state.editions.size)} Editionen.`
            : `Zusammengeführt (Backup vom ${fmtDateTime(obj.createdAt)}): ${res.added} neu, ${res.updated} aktualisiert, ${res.deleted} gelöscht${res.updated + res.added === 0 ? ' – das Backup enthielt keine neueren Änderungen als dieses Gerät' : ''}.`, { check: true, duration: 8000 });
          go('/', { replace: true });
        } catch (err) { toast(err.message, { tone: 'err' }); b.disabled = false; b.textContent = 'Erneut versuchen'; }
      });
    },
  });
}

async function snapshotsSheet() {
  const snaps = await listSnapshots();
  openSheet({
    title: 'Sicherheitskopien',
    content: snaps.length ? html`<p class="t-small t-muted" style="margin-bottom:12px">Interne Kopien (ohne Fotos) der letzten drei Zustände vor einer Wiederherstellung. Sie ersetzen kein Backup als Datei.</p><div class="group">${snaps.map(s => html`<button class="cell cell--plain" data-snap="${s.id}"><span class="cell__main"><span class="cell__title">${fmtDateTime(s.createdAt)}</span><div class="cell__sub">${s.reason} · ${fmtNumber(s.data?.counts?.works || 0)} Werke</div></span>${icon('upload', 18)}</button>`)}</div>`
      : html`<p class="t-muted">Noch keine Sicherheitskopien vorhanden.</p>`,
    onMount(el, close) {
      on(el, 'click', '[data-snap]', async (e, b) => {
        if (!(await confirmDialog({ title: 'Diesen Stand wiederherstellen?', text: 'Der aktuelle Datenbestand wird ersetzt (eigene Fotos bleiben unberührt, sofern nicht im Stand enthalten).', confirm: 'Wiederherstellen', danger: true }))) return;
        try { await restoreSnapshot(b.dataset.snap); close(); toast('Stand wiederhergestellt.', { check: true }); go('/', { replace: true }); }
        catch (err) { toast(err.message, { tone: 'err' }); }
      });
    },
  });
}

function importFlow(file, text) {
  const parsed = parseFile(file.name, text);
  if (parsed.error) { toast(parsed.error, { tone: 'err' }); return; }
  if (parsed.backup) { restoreFlow(file, text); return; }
  if (parsed.purchases) { openPurchaseImport(text, file?.name || ''); return; }
  const plan = planImport(parsed, { works: state.works.values(), editionsOf: id => idx.editionsByWork.get(id) || [] });
  const s = plan.summary;
  openSheet({
    title: 'Importvorschau', full: true,
    primary: { label: 'Importieren', onClick: async () => {
      const { ops, review } = buildImportOps(plan, { existingCollections: [...state.collections.values()], seedFranchises: false });
      const prev = meta.importReview || [];
      ops.push({ store: 'meta', put: { key: 'importReview', value: [...prev, ...review] } });
      await commit(ops, { reason: 'import' });
      toast(`${s.works} Werke und ${s.editions} Editionen importiert.`, { check: true, duration: 5000 });
      if (review.length) setTimeout(() => toast(`${review.length} Hinweise unter „Zur Prüfung“.`, { tone: 'info', action: { label: 'Ansehen', onClick: () => go('/review') } }), 600);
    } },
    content: html`
      <div class="stats" style="grid-template-columns:repeat(3,1fr)">
        <div class="stat"><div class="stat__value">${fmtNumber(s.rows)}</div><div class="stat__label">Einträge in Datei</div></div>
        <div class="stat stat--gold"><div class="stat__value">${fmtNumber(s.works)}</div><div class="stat__label">neue Werke</div></div>
        <div class="stat"><div class="stat__value">${fmtNumber(s.editions)}</div><div class="stat__label">Editionen</div></div>
      </div>
      ${s.skipped ? html`<p class="t-small t-muted" style="margin-top:10px">${s.skipped} bereits vorhandene Einträge werden übersprungen.</p>` : ''}
      ${plan.notes.length ? html`<div class="group-title t-label">Hinweise (${plan.notes.length})</div><div style="display:flex;flex-direction:column;gap:8px">${plan.notes.slice(0, 40).map(n => notice({ tone: n.kind.startsWith('duplicate') ? 'warn' : '', iconName: n.kind.startsWith('duplicate') ? 'layers' : 'info', body: n.text }))}</div>` : ''}
      <div class="group-title t-label">Vorschau</div>
      <div class="preview-scroll"><table class="preview-table"><thead><tr><th>Titel</th><th>Jahr</th><th>Format</th><th>Aktion</th></tr></thead><tbody>
        ${plan.items.map(it => html`<tr style="${it.action === 'skip' ? 'opacity:.5' : ''}"><td>${it.title}<div class="t-faint" style="font-size:11.5px">${WORK_TYPES[it.type]}${it.editions.some(e => e.label) ? ' · ' + it.editions.map(e => e.label).filter(Boolean).join(', ') : ''}${it.editions.some(e => e.seasons.length) ? ' · Staffeln ' + it.editions.flatMap(e => e.seasons).join(', ') : ''}</div></td><td>${it.year || '–'}</td><td>${it.editions.map(e => FORMATS[e.format].label).join(', ')}</td><td>${it.action === 'create' ? 'Neu' : it.action === 'add-edition' ? 'Edition ergänzen' : 'Überspringen'}</td></tr>`)}
      </tbody></table></div>
      <p class="hint" style="margin-top:12px">Nach dem Import kannst du unter Einstellungen → „Metadaten ergänzen“ Cover und Filmdaten von TMDB laden. Der Abgleich ist unterbrechbar und setzt später an derselben Stelle fort; das API-Limit wird eingehalten.</p>`,
  });
}

function duplicatesSheet() {
  const groups = new Map();
  for (const w of state.works.values()) {
    const keys = [`t:${fold(w.title)}|${w.year || ''}`];
    if (w.tmdbKey) keys.push(`m:${w.tmdbKey}`);
    for (const k of keys) { if (!groups.has(k)) groups.set(k, new Set()); groups.get(k).add(w.id); }
  }
  const seen = new Set(); const dups = [];
  for (const [, ids] of groups) {
    if (ids.size < 2) continue;
    const key = [...ids].sort().join(',');
    if (seen.has(key)) continue; seen.add(key);
    dups.push([...ids].map(id => state.works.get(id)));
  }
  const sameEd = [];
  for (const w of state.works.values()) {
    const eds = (idx.editionsByWork.get(w.id) || []).filter(e => !e.boxSetId);
    const sig = new Map();
    for (const e of eds) { const k = `${e.format}|${e.label}|${(e.types || []).join()}|${(e.seasons || []).join()}`; sig.set(k, (sig.get(k) || 0) + 1); }
    if ([...sig.values()].some(n => n > 1)) sameEd.push(w);
  }
  openSheet({
    title: 'Duplikate prüfen', full: true,
    content: html`${!dups.length && !sameEd.length ? notice({ tone: 'ok', iconName: 'check2', title: 'Keine Duplikate gefunden', body: 'Jedes Werk ist nur einmal gespeichert.' }) : ''}
      ${dups.length ? html`<div class="group-title t-label">Mögliche doppelte Werke (${dups.length})</div>${dups.map(g => html`<div class="panel"><div class="rows">${g.map(w => html`<a class="row row--compact" href="#/work/${w.id}">${cover(w)}<div class="row__main"><div class="row__title">${w.title}</div><div class="row__sub">${w.year || ''} · ${ownership(w.id).label}${w.tmdbId ? ' · TMDB ' + w.tmdbId : ''}</div></div>${icon('chevronRight', 16)}</a>`)}</div></div>`)}<p class="hint" style="margin-top:8px">Lösche überzählige Einträge auf der Detailseite (Filmdaten bearbeiten → Werk löschen), nachdem du ihre Editionen beim verbleibenden Eintrag ergänzt hast.</p>` : ''}
      ${sameEd.length ? html`<div class="group-title t-label">Gleiche Edition mehrfach erfasst (${sameEd.length})</div><div class="rows">${sameEd.map(w => html`<a class="row row--compact" href="#/work/${w.id}">${cover(w)}<div class="row__main"><div class="row__title">${w.title}</div><div class="row__sub">Bitte prüfen – evtl. bewusst doppelt vorhanden</div></div>${icon('chevronRight', 16)}</a>`)}</div>` : ''}`,
    onMount(el, close) { hydrateImages(el); on(el, 'click', 'a', () => close()); },
  });
}

async function cacheSheet() {
  const info = await imageCacheInfo();
  const est = await navigator.storage?.estimate?.().catch(() => null);
  openSheet({
    title: 'Bild-Cache',
    content: html`<dl class="kv"><dt>Gespeicherte Bilder</dt><dd>${fmtNumber(info.count)}</dd>${est ? html`<dt>Speicher gesamt</dt><dd>${fmtNumber(est.usage / 1048576, 1)} MB${est.quota ? ` von ca. ${fmtNumber(est.quota / 1073741824, 1)} GB` : ''}</dd>` : ''}</dl>
      <p class="hint" style="margin-top:10px">Cover von TMDB werden beim Ansehen bzw. Abgleich offline gespeichert. Das Leeren des Caches löscht keine Sammlungsdaten – Bilder werden bei Bedarf erneut geladen.</p>
      <button class="btn btn-block" style="margin-top:16px" data-action="clear">${icon('trash', 18)}Bild-Cache leeren</button>`,
    onMount(el, close) { on(el, 'click', '[data-action=clear]', async () => { await clearImageCache(); close(); toast('Bild-Cache geleert.'); }); },
  });
}

async function dbInfoSheet() {
  const counts = await db.countAll();
  const persisted = await navigator.storage?.persisted?.().catch(() => null);
  const labels = { works: 'Werke', editions: 'Editionen', inventory: 'Exemplare', boxsets: 'Boxsets', collections: 'Filmreihen', seasons: 'Staffeln', persons: 'Personen', credits: 'Mitwirkungen', wishlist: 'Wunschliste', watchHistory: 'Sichtungen', ratings: 'Bewertungen', images: 'Eigene Fotos', settings: 'Einstellungen', meta: 'Metadaten', snapshots: 'Sicherheitskopien' };
  openSheet({
    title: 'Datenbank',
    content: html`<dl class="kv">${Object.entries(labels).map(([k, l]) => html`<dt>${l}</dt><dd>${fmtNumber(counts[k] || 0)}</dd>`)}
      <dt>Schema-Version</dt><dd>${db.DB_VERSION}</dd><dt>Dauerhafter Speicher</dt><dd>${persisted == null ? 'unbekannt' : persisted ? 'vom Browser gewährt' : 'nicht gewährt'}</dd>
      <dt>Ersteinrichtung</dt><dd>${meta.seedImported?.at ? fmtDateTime(meta.seedImported.at) : '–'}</dd></dl>
      <p class="hint" style="margin-top:12px">„Dauerhafter Speicher“ verringert das Risiko, dass der Browser Daten automatisch entfernt. Er ersetzt kein Backup.</p>
      ${persisted === false ? html`<button class="btn btn-block" style="margin-top:12px" data-action="persist">Dauerhaften Speicher anfordern</button>` : ''}`,
    onMount(el) { on(el, 'click', '[data-action=persist]', async () => { const ok = await navigator.storage?.persist?.(); toast(ok ? 'Dauerhafter Speicher gewährt.' : 'Der Browser hat die Anfrage abgelehnt. Auf dem iPhone hilft das Hinzufügen zum Home-Bildschirm.', { tone: ok ? 'ok' : 'warn' }); }); },
  });
}

async function wipeAll() {
  const r = await confirmDialog({ title: 'Alle Daten löschen?', text: 'Sammlung, Wunschliste, Bewertungen, Fotos und Einstellungen werden unwiderruflich gelöscht. Erstelle vorher ein Backup. Zur Bestätigung LÖSCHEN eingeben.', confirm: 'Alles löschen', danger: true, input: { placeholder: 'LÖSCHEN', mustEqual: 'LÖSCHEN' } });
  if (!r) return;
  await db.write([...USER_STORES, 'images', 'settings', 'snapshots'].map(s => ({ store: s, clear: true })).concat([{ store: 'meta', clear: true }, { store: 'meta', put: { key: 'seedImported', value: { at: new Date().toISOString(), wiped: true } } }]));
  await load();
  await commit([], { reason: 'wipe' });
  toast('Alle Daten gelöscht.');
  go('/', { replace: true });
}
void sortKey; void compareText; void fmtDate;
