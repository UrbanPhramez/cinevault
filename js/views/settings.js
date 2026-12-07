// Einstellungen: Darstellung, Sprache, Datenquellen (API-Schlüssel), Verweise
import { html, render as paint, on, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topbar, pageTitle, segmented, bindSegmented, switchEl, toast, notice, confirmDialog } from '../ui/components.js';
import { pref, setPref } from '../core/prefs.js';
import { SORTS } from '../core/query.js';
import { fmtNumber, fmtDateTime } from '../core/util.js';
import * as tmdb from '../services/tmdb.js';
import * as omdb from '../services/omdb.js';
import { job, onJob, startEnrichment, stopEnrichment, refreshRatings, pendingWorks, ratingsStale } from '../services/enrich.js';
import * as omdbSvc from '../services/omdb.js';
import { settings, setSetting, state } from '../core/repo.js';
import { renderRoute } from '../app.js';
import { DEFAULT_SHOPS } from '../services/links.js';
import { syncConfig, syncEnabled, lastSync, syncState, onSync, linkDevice, unlinkDevice, syncNow, saveSyncConfig, SYNC_PATH } from '../services/sync.js';

export const keepOnChange = true;
let rootRef = null;

function jobPanel() {
  if (!job.running && !job.message) return '';
  const pct = job.total ? Math.round((job.done / job.total) * 100) : 0;
  return html`<div class="panel" style="margin-top:12px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><strong style="font-weight:600">${job.kind === 'ratings' ? 'IMDb-Bewertungen' : 'Metadatenabgleich'}</strong>${job.running ? html`<button class="btn btn-sm" data-action="stop">Unterbrechen</button>` : ''}</div>
    ${job.running || job.total ? html`<div class="progress" style="margin-top:10px"><span style="width:${pct}%"></span></div><div class="t-caption" style="margin-top:6px">${job.done} / ${job.total}${job.current ? ` · ${job.current}` : ''}</div>` : ''}
    ${job.kind === 'enrich' && (job.done || !job.running) ? html`<div class="t-caption" style="margin-top:4px">${job.matched} zugeordnet · ${job.ambiguous} mehrdeutig · ${job.notfound} nicht gefunden${job.errors ? ` · ${job.errors} Fehler` : ''}</div>` : ''}
    ${job.message ? html`<div class="t-small" style="margin-top:8px">${job.message}</div>` : ''}
  </div>`;
}

function statusOf(key) {
  const s = settings[`${key}Status`];
  if (!s) return html`<span class="api-status t-faint">Nicht getestet</span>`;
  return s.ok ? html`<span class="api-status" style="color:var(--ok)">${icon('check2', 15)}Verbunden · ${fmtDateTime(s.at)}</span>` : html`<span class="api-status" style="color:var(--err)">${icon('alert', 15)}${s.message}</span>`;
}

function draw(root, query = {}) {
  const q = omdb.quota();
  const pending = pendingWorks().length;
  paint(root, html`
    ${topbar({ title: 'Einstellungen', back: true })}
    ${pageTitle('Einstellungen')}

    <div class="group-title t-label">Darstellung</div>
    <div class="group">
      <div class="cell cell--plain" style="flex-direction:column;align-items:stretch;gap:10px"><span class="cell__title">Erscheinungsbild</span>${segmented('theme', [{ value: 'dark', label: 'Dunkel' }, { value: 'light', label: 'Hell' }, { value: 'system', label: 'System' }], pref('theme'))}</div>
      <div class="cell cell--plain" style="flex-direction:column;align-items:stretch;gap:10px"><span class="cell__title">Covergröße im Raster</span>${segmented('coverSize', [{ value: 's', label: 'Klein' }, { value: 'm', label: 'Mittel' }, { value: 'l', label: 'Groß' }], pref('coverSize'))}</div>
      <div class="cell cell--plain" style="flex-direction:column;align-items:stretch;gap:10px"><span class="cell__title">Standardansicht der Sammlung</span>${segmented('collectionView', [{ value: 'grid', label: 'Raster' }, { value: 'compact', label: 'Kompakt' }, { value: 'detailed', label: 'Detailliert' }], pref('collectionView'))}</div>
      <div class="cell cell--plain"><span class="cell__main cell__title">Standardsortierung</span><select class="input" style="width:auto;min-height:36px;padding:6px 34px 6px 10px" data-pref="sortBy">${Object.entries(SORTS).map(([k, v]) => html`<option value="${k}" ${raw(pref('sortBy') === k ? 'selected' : '')}>${v}</option>`)}</select></div>
      <div class="cell cell--plain" style="flex-direction:column;align-items:stretch;gap:10px"><span class="cell__title">Animationen</span>${segmented('motion', [{ value: 'system', label: 'System' }, { value: 'on', label: 'An' }, { value: 'off', label: 'Aus' }], pref('motion'))}<span class="hint">„System“ berücksichtigt die iOS-Einstellung „Bewegung reduzieren“.</span></div>
    </div>

    <div class="group-title t-label">Sprache</div>
    <div class="group"><div class="cell cell--plain"><span class="cell__main"><span class="cell__title">Deutsch</span><div class="cell__sub">Oberfläche und bevorzugte Metadaten (Fallback: Englisch)</div></span>${icon('check', 20)}</div></div>
    <p class="hint" style="margin:8px 4px 0">Eine englische Oberfläche ist noch nicht verfügbar.</p>

    <div class="group-title t-label" id="api">Datenquellen</div>
    ${query.s === 'api' ? html`<div style="margin-bottom:12px">${notice({ iconName: 'key', title: 'Kostenlose API-Schlüssel', body: 'Beide Schlüssel sind für private, nicht-kommerzielle Nutzung kostenlos. Sie werden nur auf diesem Gerät gespeichert und sind nicht Teil von Backups (außer du wählst es ausdrücklich).' })}</div>` : ''}
    <div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><strong class="t-head">TMDB</strong>${statusOf('tmdb')}</div>
      <p class="t-caption" style="margin-top:4px">Filmdaten, Cover, Besetzung, Stab, Filmreihen, Serien, Trailer.</p>
      <div class="field" style="margin-top:12px"><label>API-Schlüssel (v3) oder Lese-Token (v4)</label><input class="input key-input" data-key="tmdbKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" value="${pref('tmdbKey')}" placeholder="z. B. 8f3c…"></div>
      <div class="btn-row" style="margin-top:10px"><button class="btn btn-sm" data-test="tmdb">Verbindung testen</button><button class="btn btn-sm btn-ghost" data-show="tmdbKey">Anzeigen</button></div>
      <details style="margin-top:12px"><summary class="link" style="cursor:pointer">So erhältst du den Schlüssel</summary><ol class="hint" style="list-style:decimal;padding-left:18px;margin-top:8px;line-height:1.6">
        <li>Kostenloses Konto auf <a href="https://www.themoviedb.org/signup" target="_blank" rel="noopener">themoviedb.org</a> anlegen und E-Mail bestätigen.</li>
        <li>Unter <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener">Einstellungen → API</a> einen Schlüssel für „Developer“ (nicht-kommerziell) anfordern.</li>
        <li>Den „API-Schlüssel“ oder das „API-Lesezugriffstoken“ kopieren und hier einfügen.</li></ol></details>
    </div>
    <div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><strong class="t-head">OMDb (IMDb, Rotten Tomatoes, Metacritic)</strong>${statusOf('omdb')}</div>
      <p class="t-caption" style="margin-top:4px">IMDb-Bewertung mit Stimmenzahl, Rotten-Tomatoes-Wert und Metascore – eine Anfrage pro Titel, zugeordnet über die IMDb-ID aus TMDB. Der Schlüssel bleibt nur auf diesem Gerät. Werte werden zwischengespeichert und erst nach der eingestellten Zeit erneut abgerufen. Heute verwendet: ${fmtNumber(q.used)} von ${fmtNumber(q.limit)} Anfragen${q.blocked ? ' – Limit erreicht' : ''}.</p>
      <div class="field" style="margin-top:12px"><label>API-Schlüssel</label><input class="input key-input" data-key="omdbKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" value="${pref('omdbKey')}" placeholder="z. B. a1b2c3d4"></div>
      <div class="field" style="margin-top:12px"><label>Eigenes Tageslimit (kostenlos: max. 1.000)</label><input class="input" data-num="omdbDailyLimit" inputmode="numeric" value="${pref('omdbDailyLimit')}"></div>
      <div class="btn-row" style="margin-top:10px"><button class="btn btn-sm" data-test="omdb">Verbindung testen</button><button class="btn btn-sm btn-ghost" data-show="omdbKey">Anzeigen</button></div>
      <details style="margin-top:12px"><summary class="link" style="cursor:pointer">So erhältst du den Schlüssel</summary><ol class="hint" style="list-style:decimal;padding-left:18px;margin-top:8px;line-height:1.6">
        <li>Auf <a href="https://www.omdbapi.com/apikey.aspx" target="_blank" rel="noopener">omdbapi.com/apikey.aspx</a> die Option „FREE (1,000 daily limit)“ wählen.</li>
        <li>E-Mail-Adresse eintragen, den Aktivierungslink in der E-Mail bestätigen.</li>
        <li>Den Schlüssel aus der E-Mail hier einfügen.</li></ol></details>
    </div>

    <div class="group-title t-label">Metadaten</div>
    <div class="group">
      <button class="cell" data-action="enrich" ${raw(tmdb.hasKey() ? '' : 'disabled')}><span class="cell__icon">${icon('refresh', 18)}</span><span class="cell__main"><span class="cell__title">Metadaten ergänzen</span><div class="cell__sub">${pending ? `${fmtNumber(pending)} Titel ausstehend · unterbrechbar & fortsetzbar` : 'Alle Titel abgeglichen'}</div></span></button>
      <button class="cell" data-action="ratings" ${raw(omdb.hasKey() ? '' : 'disabled')}><span class="cell__icon">${icon('star', 18)}</span><span class="cell__main"><span class="cell__title">Bewertungen aktualisieren</span><div class="cell__sub">IMDb, Rotten Tomatoes, Metacritic · nur fehlende oder älter als ${pref('ratingMaxAgeDays')} Tage · Tageslimit wird eingehalten</div></span></button>
      <div class="cell cell--plain"><span class="cell__main"><span class="cell__title">Cover offline speichern</span><div class="cell__sub">Lädt Cover beim Abgleich in den Offline-Speicher</div></span>${switchEl('prefetchImages', pref('prefetchImages'), 'data-switch')}</div>
    </div>
    <div id="job-panel">${jobPanel()}</div>
    <p class="hint" style="margin:10px 4px 0">Es finden keine automatischen Hintergrundanfragen statt – Abgleiche starten nur auf deinen Wunsch.</p>

    <div class="group-title t-label" id="sync">Abgleich iPhone ↔ Computer</div>
    <div class="panel" data-role="sync">${syncPanel()}</div>

    <div class="group-title t-label">Coverbild</div>
    <div class="panel">
      <p class="t-caption" style="margin-bottom:10px">Hast du für eine Edition ein eigenes Coverfoto hinterlegt, zeigt CINEVAULT es in Sammlung, Listen und Filmseite. Ohne TMDB-Poster wird das eigene Foto immer verwendet.</p>
      ${segmented('coverSource', [{ value: 'own', label: 'Eigenes Foto bevorzugen' }, { value: 'tmdb', label: 'TMDB-Poster bevorzugen' }], pref('coverSource'))}
    </div>

    <div class="group-title t-label">KI-Beratung „Blu-ray oder 4K?“</div>
    <div class="panel">
      <p class="t-caption" style="margin-bottom:10px">Der Knopf öffnet den gewählten Dienst mit einer fertig formulierten Frage: welche Fassungen es in Deutschland gibt, wie gut die 4K-Fassung ist und was sich lohnt. CINEVAULT sendet dabei nichts selbst – nur Titel, Jahr, Regie und Format stehen in der Frage. Antworten der KI können falsch sein; die genannten Quellen prüfen.</p>
      ${segmented('assistant', [{ value: 'chatgpt', label: 'ChatGPT' }, { value: 'claude', label: 'Claude' }, { value: 'perplexity', label: 'Perplexity' }], pref('assistant'))}
    </div>

    <div class="group-title t-label">Shops für die Wunschliste</div>
    <div class="panel">
      <p class="t-caption" style="margin-bottom:10px">Die Knöpfe öffnen die Suche des Shops nach Titel und Format. <code>{q}</code> steht für den Suchbegriff. Ändert ein Shop sein Adressformat, kannst du es hier anpassen.</p>
      ${DEFAULT_SHOPS.map(sh => html`<div class="field" style="margin-top:10px"><label style="display:flex;justify-content:space-between;align-items:center"><span>${sh.name}</span><span class="check" style="min-height:0;font-size:13px"><input type="checkbox" data-shop-on="${sh.key}" ${raw((settings.shopsDisabled || []).includes(sh.key) ? '' : 'checked')}>anzeigen</span></label><input class="input key-input" data-shop-url="${sh.key}" value="${(settings.shopTemplates || {})[sh.key] || sh.url}" autocomplete="off" autocapitalize="off" spellcheck="false"></div>`)}
      <button class="btn btn-sm btn-ghost" style="margin-top:12px" data-action="shops-reset">Standardadressen wiederherstellen</button>
    </div>

    <div class="group-title t-label">Weitere</div>
    <div class="group">
      <a class="cell" href="#/data"><span class="cell__icon">${icon('database', 18)}</span><span class="cell__main cell__title">Daten & Backup</span>${icon('chevronRight', 18)}</a>
      <a class="cell" href="#/info"><span class="cell__icon">${icon('info', 18)}</span><span class="cell__main cell__title">Informationen, Quellen & Datenschutz</span>${icon('chevronRight', 18)}</a>
    </div>
    <div class="group-title t-label">Backup-Erinnerung</div>
    <div class="group"><div class="cell cell--plain"><span class="cell__main cell__title">Erinnern nach</span><select class="input" style="width:auto;min-height:36px;padding:6px 34px 6px 10px" data-pref-num="backupReminderDays">${[7, 14, 30, 60].map(v => html`<option value="${v}" ${raw(+pref('backupReminderDays') === v ? 'selected' : '')}>${v} Tagen</option>`)}</select></div></div>
  `);
}

export function onData() { const p = rootRef?.querySelector('#job-panel'); if (p) paint(p, jobPanel()); }

function syncPanel() {
  const c = syncConfig();
  const linked = syncEnabled();
  const last = lastSync();
  return html`
    <p class="t-caption" style="margin-bottom:10px">Hält iPhone und Computer automatisch auf demselben Stand – auch Käufe, Fotos und Löschungen. Gespeichert wird in einem <strong>privaten</strong> Repository in deinem GitHub-Konto (kostenlos). Der Zugangsschlüssel bleibt nur auf diesem Gerät.</p>
    ${linked ? html`<div class="sync-status ${syncState.error ? 'err' : 'ok'}">${icon(syncState.error ? 'alert' : 'check', 16)}<span>${syncState.running ? 'Abgleich läuft …' : syncState.error ? syncState.error : last ? `Zuletzt abgeglichen: ${fmtDateTime(last.at)}${syncState.message ? ' · ' + syncState.message : ''}` : 'Verbunden.'}</span></div>` : ''}
    <div class="field" style="margin-top:10px"><label>Repository</label><input class="input" data-sync="repo" value="${c.repo}" placeholder="z. B. UrbanPhramez/cinevault-daten" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
    <div class="field"><label>Zugangsschlüssel (Fine-grained Token)</label><input class="input" data-sync="token" type="password" value="${c.token}" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
    <label class="switch-row" style="display:flex;justify-content:space-between;align-items:center;margin:6px 0 12px"><span class="t-small">Automatisch abgleichen (beim Öffnen, nach Änderungen)</span><input type="checkbox" data-sync="auto" ${raw(c.auto ? 'checked' : '')} style="width:20px;height:20px;accent-color:var(--gold)"></label>
    <div class="btn-row">
      ${linked ? html`<button class="btn btn-primary btn-sm" data-action="sync-now" ${raw(syncState.running ? 'disabled' : '')}>${icon('refresh', 16)}Jetzt abgleichen</button><button class="btn btn-sm btn-ghost" data-action="sync-unlink">Trennen</button>`
        : html`<button class="btn btn-primary btn-sm" data-action="sync-link">${icon('link', 16)}Verbinden & abgleichen</button>`}
    </div>
    <details style="margin-top:14px"><summary class="link" style="cursor:pointer">So richtest du es ein (einmalig, ca. 3 Minuten)</summary>
      <ol class="t-small sync-steps">
        <li>Auf <a href="https://github.com/new" target="_blank" rel="noopener">github.com/new</a> ein Repository anlegen, z. B. <strong>cinevault-daten</strong>, Sichtbarkeit <strong>Private</strong>.</li>
        <li><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Neuen Fine-grained Token erstellen</a>: Name „CINEVAULT“, Ablauf z. B. 1 Jahr, <em>Repository access</em> → <strong>Only select repositories</strong> → cinevault-daten, <em>Permissions</em> → <strong>Contents: Read and write</strong>. Token kopieren.</li>
        <li>Hier Repository (<em>Benutzer/cinevault-daten</em>) und Token eintragen und <strong>Verbinden & abgleichen</strong> tippen – zuerst auf dem Gerät mit dem vollständigsten Stand.</li>
        <li>Auf dem anderen Gerät dasselbe eintragen. Hat es eine eigene Startliste, fragt CINEVAULT, ob es den Stand von GitHub übernehmen soll – mit „Übernehmen“ bestätigen.</li>
      </ol>
      <p class="hint">Die Datei heißt ${SYNC_PATH}. Jeder Abgleich ist ein Eintrag im Verlauf des Repositorys – du kannst dort jederzeit alte Stände ansehen.</p>
    </details>`;
}

export function render(root, params, query) {
  rootRef = root;
  draw(root, query);
  if (query.s === 'api') setTimeout(() => root.querySelector('#api')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  const test = async (svc, btn) => {
    const key = root.querySelector(`[data-key=${svc}Key]`).value.trim();
    if (!key) { toast('Bitte zuerst einen Schlüssel eintragen.', { tone: 'warn' }); return; }
    btn.disabled = true; btn.textContent = 'Teste …';
    try {
      await setPref(`${svc}Key`, key, { silent: true });
      const ok = svc === 'tmdb' ? await tmdb.testKey(key) : await omdb.testKey(key);
      await setSetting(`${svc}Status`, { ok, at: new Date().toISOString(), message: ok ? '' : 'Unerwartete Antwort' }, { silent: true });
      toast(ok ? `${svc.toUpperCase()} verbunden.` : 'Test fehlgeschlagen.', { tone: ok ? 'ok' : 'err', check: ok });
    } catch (e) {
      await setSetting(`${svc}Status`, { ok: false, at: new Date().toISOString(), message: e.code === 'auth' ? 'Schlüssel ungültig' : e.code === 'offline' ? 'Offline' : e.message }, { silent: true });
      toast(e.message, { tone: 'err' });
    }
    renderRoute({ keepScroll: true });
  };
  const redrawSync = () => { const box = root.querySelector('[data-role=sync]'); if (box) paint(box, syncPanel()); };
  const syncFields = () => ({ repo: root.querySelector('[data-sync=repo]')?.value || '', token: root.querySelector('[data-sync=token]')?.value || '', auto: !!root.querySelector('[data-sync=auto]')?.checked });
  const offs = [
    onSync(redrawSync),
    on(root, 'change', '[data-sync]', async () => { await saveSyncConfig(syncFields()); }),
    on(root, 'click', '[data-action=sync-link]', async (e, b) => {
      const f = syncFields();
      if (!f.repo.includes('/') || !f.token) { toast('Bitte Repository („Benutzer/Name“) und Zugangsschlüssel eintragen.', { tone: 'warn' }); return; }
      await saveSyncConfig(f);
      b.disabled = true; b.textContent = 'Verbinde …';
      try {
        const r = await linkDevice(async info => (await confirmDialog({ title: 'Stand von GitHub übernehmen?', text: `Auf GitHub liegt bereits eine Sammlung (${info.remoteCount} Titel), dieses Gerät hat aber eine eigene Startliste. Zusammenführen würde jeden Film doppelt anlegen. Den Bestand dieses Geräts durch den Stand von GitHub ersetzen? Eine Sicherheitskopie wird vorher angelegt.`, confirm: 'Übernehmen', danger: true })) ? 'replace' : 'cancel');
        if (r?.cancelled) toast('Nicht verbunden – es wurde nichts geändert.', { tone: 'warn' });
        else toast(`Abgleich eingerichtet. ${syncState.message}`, { check: true, duration: 6000 });
      } catch (err) { toast(err.message, { tone: 'err', duration: 8000 }); }
      redrawSync();
    }),
    on(root, 'click', '[data-action=sync-now]', async () => { try { await syncNow(); toast(syncState.message, { check: true }); } catch (err) { toast(err.message, { tone: 'err', duration: 8000 }); } redrawSync(); }),
    on(root, 'click', '[data-action=sync-unlink]', async () => {
      if (!(await confirmDialog({ title: 'Abgleich trennen?', text: 'Dieses Gerät gleicht dann nicht mehr ab. Deine Daten auf dem Gerät und auf GitHub bleiben erhalten.', confirm: 'Trennen' }))) return;
      await unlinkDevice(); await saveSyncConfig({ token: '' }); toast('Abgleich getrennt.'); redrawSync();
    }),
    bindSegmented(root, async (name, v) => { await setPref(name, v); }),
    on(root, 'change', '[data-pref]', async (e, s) => { await setPref(s.dataset.pref, s.value, { silent: true }); toast('Gespeichert.'); }),
    on(root, 'change', '[data-pref-num]', async (e, s) => { await setPref(s.dataset.prefNum, +s.value, { silent: true }); toast('Gespeichert.'); }),
    on(root, 'change', '[data-key]', async (e, i) => {
      await setPref(i.dataset.key, i.value.trim(), { silent: true });
      await setSetting(`${i.dataset.key.replace('Key', '')}Status`, null, { silent: true });
      toast('Schlüssel gespeichert (nur auf diesem Gerät).');
      // TMDB: Schlüssel gleich prüfen und Cover/Filmdaten automatisch laden
      if (i.dataset.key === 'tmdbKey' && i.value.trim() && navigator.onLine) {
        try {
          if (!(await tmdb.testKey(i.value.trim()))) throw new Error('keine gültige Antwort von TMDB');
          const n = pendingWorks().length;
          if (n) { toast(`Schlüssel funktioniert. Cover und Filmdaten für ${n} Titel werden jetzt geladen …`, { check: true, duration: 6000 }); startEnrichment(); }
        } catch (err) { toast(`TMDB-Schlüssel funktioniert nicht: ${err.message}`, { tone: 'err', duration: 7000 }); }
      }
      // OMDb: Schlüssel prüfen (1 Anfrage) und Bewertungen automatisch abrufen
      if (i.dataset.key === 'omdbKey' && i.value.trim() && navigator.onLine) {
        try {
          if (!(await omdbSvc.testKey(i.value.trim()))) throw new Error('keine gültige Antwort von OMDb');
          const n = [...state.works.values()].filter(w => ratingsStale(w)).length;
          toast(n ? `OMDb-Schlüssel funktioniert. Bewertungen für ${n} Titel werden geladen …` : 'OMDb-Schlüssel funktioniert.', { check: true, duration: 6000 });
          if (n && !job.running) refreshRatings();
        } catch (err) { toast(`OMDb-Schlüssel funktioniert nicht: ${err.message}`, { tone: 'err', duration: 7000 }); }
      }
    }),
    on(root, 'change', '[data-num]', async (e, i) => { const v = Math.max(1, Math.min(1000, parseInt(i.value, 10) || 900)); i.value = v; await setPref(i.dataset.num, v, { silent: true }); }),
    on(root, 'change', '[data-switch]', async (e, i) => { await setPref(i.name, i.checked, { silent: true }); }),
    on(root, 'click', '[data-show]', (e, b) => { const i = root.querySelector(`[data-key=${b.dataset.show}]`); i.type = i.type === 'password' ? 'text' : 'password'; b.textContent = i.type === 'password' ? 'Anzeigen' : 'Verbergen'; }),
    on(root, 'click', '[data-test]', (e, b) => test(b.dataset.test, b)),
    on(root, 'click', '[data-action=enrich]', () => startEnrichment()),
    on(root, 'click', '[data-action=ratings]', () => refreshRatings()),
    on(root, 'click', '[data-action=stop]', () => stopEnrichment()),
    onJob(() => onData()),
    on(root, 'change', '[data-shop-url]', async (e, i) => {
      const v = i.value.trim();
      if (!/^https:\/\/.+\{q\}/.test(v)) { toast('Die Adresse muss mit https:// beginnen und {q} enthalten.', { tone: 'warn' }); return; }
      await setSetting('shopTemplates', { ...(settings.shopTemplates || {}), [i.dataset.shopUrl]: v }, { silent: true }); toast('Gespeichert.');
    }),
    on(root, 'change', '[data-shop-on]', async (e, i) => {
      const off = new Set(settings.shopsDisabled || []);
      if (i.checked) off.delete(i.dataset.shopOn); else off.add(i.dataset.shopOn);
      await setSetting('shopsDisabled', [...off], { silent: true });
    }),
    on(root, 'click', '[data-action=shops-reset]', async () => { await setSetting('shopTemplates', {}, { silent: true }); await setSetting('shopsDisabled', [], { silent: true }); renderRoute({ keepScroll: true }); toast('Standardadressen wiederhergestellt.'); }),
  ];
  return () => { offs.forEach(f => f()); rootRef = null; };
}
