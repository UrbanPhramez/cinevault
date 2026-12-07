// CINEVAULT – Einstieg: Laden, Erststart-Import, Router, globale Ereignisse
import * as repo from './core/repo.js';
import { ownership } from './core/status.js';
import { installDropHandler } from './views/purchase-import.js';
import { installAutoSync } from './services/sync.js';
import { pendingWorks, startEnrichment, refreshRatings, ratingsStale, job as enrichJob } from './services/enrich.js';
import * as omdbSvc from './services/omdb.js';
import * as tmdbSvc from './services/tmdb.js';
import { pref } from './core/prefs.js';
import { APP_VERSION, nowISO } from './core/util.js';
import { parseTxt, planImport, buildImportOps } from './services/importer.js';
import { html, render, on, $, $$ } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { toast, closeAllSheets } from './ui/components.js';
import { buildIndex } from './core/search.js';
import { openAddMenu } from './views/add.js';
import { mediumPrompt, assistantUrl, assistant, copyPrompt } from './services/assistant.js';

import * as dashboard from './views/dashboard.js';
import * as collection from './views/collection.js';
import * as search from './views/search.js';
import * as wishlist from './views/wishlist.js';
import * as more from './views/more.js';
import * as work from './views/work.js';
import * as person from './views/person.js';
import * as add from './views/add.js';
import * as franchises from './views/franchises.js';
import * as boxsets from './views/boxsets.js';
import * as upgrades from './views/upgrades.js';
import * as stats from './views/stats.js';
import * as settingsView from './views/settings.js';
import * as data from './views/data.js';
import * as review from './views/review.js';
import * as info from './views/info.js';
import * as shared from './views/shared.js';
import * as foryou from './views/foryou.js';
import * as titleView from './views/title.js';

const ROUTES = [
  ['/', dashboard, 'home'],
  ['/collection', collection, 'collection'],
  ['/search', search, 'search'],
  ['/wishlist', wishlist, 'wishlist'],
  ['/more', more, 'more'],
  ['/work/:id', work, null],
  ['/person/:id', person, null],
  ['/title/:type/:id', titleView, null],
  ['/add', add, null],
  ['/collections', franchises, 'more'],
  ['/collections/:id', franchises, 'more'],
  ['/boxsets', boxsets, 'more'],
  ['/boxsets/:id', boxsets, 'more'],
  ['/upgrades', upgrades, 'more'],
  ['/stats', stats, 'more'],
  ['/settings', settingsView, 'more'],
  ['/data', data, 'more'],
  ['/review', review, 'more'],
  ['/info', info, 'more'],
  ['/shared', shared, null],
  ['/foryou', foryou, 'home'],
];

const NAV = [
  { key: 'home', href: '#/', label: 'Übersicht', icon: 'home' },
  { key: 'collection', href: '#/collection', label: 'Sammlung', icon: 'grid' },
  { key: 'search', href: '#/search', label: 'Suche', icon: 'search' },
  { key: 'wishlist', href: '#/wishlist', label: 'Wünsche', icon: 'heart' },
  { key: 'more', href: '#/more', label: 'Mehr', icon: 'more' },
];

const viewEl = () => document.getElementById('view');
let current = { path: null, mod: null, cleanup: null, tab: 'home' };
const scrollPos = new Map();
let navFresh = false;
let navDepth = 0;

function match(path) {
  for (const [pattern, mod, tab] of ROUTES) {
    const pp = pattern.split('/'), ap = path.split('/');
    if (pp.length !== ap.length) continue;
    const params = {};
    if (pp.every((p, i) => (p.startsWith(':') ? ((params[p.slice(1)] = decodeURIComponent(ap[i])), true) : p === ap[i]))) return { mod, params, tab };
  }
  return null;
}

function parseHash() {
  const h = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = h.split('?');
  return { path: path || '/', query: Object.fromEntries(new URLSearchParams(qs || '')), full: h };
}

export function go(path, { replace = false } = {}) {
  navFresh = true;
  if (replace) location.replace('#' + path);
  else { location.hash = path; navDepth++; }
  if (('#' + path) === location.hash || (path === '/' && !location.hash)) renderRoute(); // gleiche Route → direkt neu rendern
}
export function back(fallback = '/') {
  if (navDepth > 0) { navDepth--; history.back(); } else go(fallback, { replace: true });
}

function setActiveTab(tab) {
  for (const a of $$('[data-tab]')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}

export function renderRoute({ keepScroll = false } = {}) {
  const { path, query, full } = parseHash();
  const m = match(path) || match('/');
  const prevFull = current.full;
  if (!keepScroll && prevFull) scrollPos.set(prevFull, window.scrollY);
  current.cleanup?.();
  closeAllSheets();
  const tab = m.tab || current.tab || 'home';
  current = { path, full, mod: m.mod, params: m.params, query, cleanup: null, tab };
  setActiveTab(tab);
  const el = viewEl();
  el.className = 'view';
  const sy = keepScroll ? window.scrollY : null;
  try {
    current.cleanup = m.mod.render(el, m.params, query) || null;
  } catch (e) {
    console.error(e);
    render(el, html`<div class="empty" style="padding-top:120px"><div class="empty__icon">${icon('alert', 28)}</div><h3>Diese Ansicht konnte nicht geladen werden</h3><p>${e.message}</p><a class="btn" href="#/">Zur Übersicht</a></div>`);
  }
  if (!keepScroll && pref('motion') !== 'off') { void el.offsetWidth; el.classList.add('enter'); }
  if (keepScroll) window.scrollTo(0, sy);
  else if (navFresh) window.scrollTo(0, 0);
  else window.scrollTo(0, scrollPos.get(full) || 0);
  navFresh = false;
  updateScrolled();
  updateFab(path);
}

function updateFab(path) {
  const fab = $('#fab');
  // Konzept: Hinzufügen ist eine Aktion im Seitenkopf (runder Plus-Knopf) – kein schwebender Button
  fab.hidden = true;
  fab.dataset.target = path === '/wishlist' ? 'wish' : 'collection';
}

function updateScrolled() {
  document.body.classList.toggle('scrolled', window.scrollY > 14);
}

export function applyAppearance() {
  const root = document.documentElement;
  const theme = pref('theme');
  const dark = theme === 'dark' || (theme === 'system' && !matchMedia('(prefers-color-scheme: light)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.cover = pref('coverSize');
  const motion = pref('motion');
  root.classList.toggle('no-motion', motion === 'off');
  root.classList.toggle('force-motion', motion === 'on');
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = dark ? '#090909' : '#F6F4EF';
}

/** Erster Start: bestehende Sammlung (data/filmsammlung.txt) als echten Bestand übernehmen. */
async function firstRunImport() {
  if (repo.meta.seedImported || repo.state.works.size) return null;
  let res;
  try { res = await fetch('data/filmsammlung.txt', { cache: 'no-cache' }); } catch { return null; }
  if (!res.ok) return null; // Keine mitgelieferte Liste → leere Sammlung, Import später über „Import & Backup“
  const text = await res.text();
  const parsed = parseTxt(text);
  const plan = planImport(parsed, { works: [], editionsOf: () => [] });
  const { ops, review } = buildImportOps(plan, { seedFranchises: true });
  ops.push({ store: 'meta', put: { key: 'seedImported', value: { at: nowISO(), rows: parsed.rows.length, works: plan.summary.works, editions: plan.summary.editions, stand: parsed.stand } } });
  ops.push({ store: 'meta', put: { key: 'importReview', value: review } });
  await repo.commit(ops, { reason: 'import', countChange: true });
  return plan.summary;
}

async function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    // Neue Version automatisch aktivieren, sobald nichts offen ist (kein Fenster, keine Eingabe) –
    // vorher musste man den kurzen Hinweis „Aktualisieren“ erwischen, sonst blieb die alte Version.
    const busy = () => !!document.querySelector('.sheet.show, dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    let pending = null, timer = null;
    const activate = () => { if (!pending) return; try { sessionStorage.setItem('cv-updated', '1'); } catch { /* egal */ } pending.postMessage('skipWaiting'); pending = null; clearInterval(timer); };
    const onWaiting = w => {
      pending = w;
      if (document.hidden || !busy()) return activate();
      toast('Neue Version bereit – sie wird aktiv, sobald du hier fertig bist.', { tone: 'info', duration: 6000, action: { label: 'Jetzt', onClick: activate } });
      clearInterval(timer); timer = setInterval(() => { if (!busy()) activate(); }, 2000);
    };
    if (reg.waiting && navigator.serviceWorker.controller) onWaiting(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) onWaiting(nw); });
    });
    // Home-Screen-Apps werden selten neu geladen: beim Zurückkehren und alle 30 Minuten nach Updates sehen
    document.addEventListener('visibilitychange', () => { if (document.hidden) activate(); else reg.update().catch(() => {}); });
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
    try { if (sessionStorage.getItem('cv-updated')) { sessionStorage.removeItem('cv-updated'); setTimeout(() => toast(`CINEVAULT wurde auf Version ${APP_VERSION} aktualisiert.`), 800); } } catch { /* egal */ }
  } catch (e) { console.warn('Service Worker nicht registriert:', e); }
}

function shell() {
  const navHtml = NAV.map(n => html`<a class="tab" data-tab="${n.key}" href="${n.href}">${icon(n.icon, 24)}<span>${n.label}</span></a>`);
  const sideHtml = NAV.map(n => html`<a class="side-link" data-tab="${n.key}" href="${n.href}">${icon(n.icon, 20)}<span>${n.label}</span></a>`);
  render(document.getElementById('app'), html`
    <aside class="sidebar" aria-label="Navigation">
      <span class="wordmark">Cinevault</span>
      <span class="sidebar__sub">Personal Movie Archive</span>
      ${sideHtml}
      <div class="side-sep"></div>
      <a class="side-link" href="#/collections">${icon('stack', 20)}<span>Filmreihen</span></a>
      <a class="side-link" href="#/upgrades">${icon('upgrade', 20)}<span>4K-Upgrades</span></a>
      <a class="side-link" href="#/foryou">${icon('sparkle', 20)}<span>Für dich</span></a>
      <a class="side-link" href="#/stats">${icon('chart', 20)}<span>Statistiken</span></a>
      <button class="btn btn-primary btn-add" data-add-menu="">${icon('plus', 19)}Hinzufügen</button>
      <div class="sidebar__foot">Version ${APP_VERSION}</div>
    </aside>
    <main id="view" class="view" tabindex="-1"></main>
    <nav class="tabbar" aria-label="Hauptnavigation">${navHtml}</nav>
    <button id="fab" class="fab" aria-label="Film hinzufügen" hidden>${icon('plus', 26)}</button>
  `);
  $('#fab').addEventListener('click', e => go(e.currentTarget.dataset.target === 'wish' ? '/add?target=wish' : '/add'));
  // Suche ohne Verzögerung öffnen (iOS: Tastatur nur bei direkter Nutzeraktion)
  on(document, 'click', 'a[href="#/search"]', (e) => {
    e.preventDefault();
    navFresh = true;
    if (location.hash !== '#/search') { history.pushState(null, '', '#/search'); navDepth++; }
    renderRoute();
    document.querySelector('#search-input')?.focus();
  });
  on(document, 'click', 'a[href^="#/"]:not([href="#/search"])', () => { navFresh = true; navDepth++; });
  on(document, 'click', '[data-add-menu]', (e, b) => openAddMenu(b.dataset.addMenu));
  // „KI fragen“: Frage frisch bilden (z. B. geändertes Format im Formular), Link aktualisieren und Frage kopieren.
  on(document, 'click', '[data-ask-ai]', (e, a) => {
    let prompt = a.dataset.aiPrompt;
    if (a.dataset.aiInfo) {
      const form = a.closest('form');
      const field = a.dataset.aiFormatField || 'format';
      const format = form?.querySelector(`input[name=${field}]:checked`)?.value || a.dataset.aiFormat || null;
      const seasons = form?.querySelector('input[name=seasons]') ? [...form.querySelectorAll('input[name=seasons]:checked')].map(i => +i.value) : (a.dataset.aiSeasons || '').split(',').filter(Boolean).map(Number);
      const ean = (form?.querySelector('input[name=wishEan]')?.value || a.dataset.aiEan || '').replace(/\D/g, '');
      try { prompt = mediumPrompt(JSON.parse(a.dataset.aiInfo), { wishFormat: format, seasons, ean }); } catch { /* gespeicherte Frage verwenden */ }
    }
    a.href = assistantUrl(prompt);
    copyPrompt(prompt);
    toast(`Frage an ${assistant().name} ist auch kopiert – falls sie nicht erscheint: einfügen und senden.`, { duration: 6000 });
  });
  on(document, 'click', '[data-action=back]', () => back(current.tab === 'more' ? '/more' : '/'));
}

/**
 * Einmalig (Wunsch vom 06.12.2026): Alle Titel, die zu diesem Zeitpunkt im Bestand sind, gelten als gesehen
 * und erhalten 8/10 – nur dort, wo noch keine eigene Bewertung existiert. Später hinzugefügte Titel bleiben unberührt.
 */
async function seedRatingsOnce() {
  if (repo.settings.seedOwned8Done) return;
  const ops = [];
  const t = new Date().toISOString();
  let n = 0;
  for (const w of repo.state.works.values()) {
    if (!ownership(w.id).owned) continue;
    n++;
    if (repo.personalRating(w.id) == null) ops.push({ store: 'ratings', put: { id: `${w.id}|personal`, workId: w.id, source: 'personal', value: 8, votes: null, updatedAt: t, seeded: true } });
    if (!w.personal?.watched) ops.push({ store: 'works', put: { ...w, personal: { ...(w.personal || {}), watched: true }, updatedAt: t } });
  }
  try {
    if (ops.length) await repo.commit(ops, { reason: 'seed' });
    await repo.setSetting('seedOwned8Done', t, { silent: true });
    if (ops.length) setTimeout(() => toast(`${n} Titel deiner Sammlung: als gesehen markiert und mit 8/10 bewertet (eigene Bewertungen blieben erhalten).`, { duration: 7000 }), 1200);
  } catch { /* beim nächsten Start erneut */ }
}

function autoRatings(tries = 0) {
  setTimeout(() => {
    try {
      if (!omdbSvc.hasKey() || !navigator.onLine || omdbSvc.quota().remaining <= 0) return;
      if (enrichJob.running) { if (tries < 60) autoRatings(tries + 1); return; } // erst den TMDB-Abgleich abwarten
      if ([...repo.state.works.values()].some(w => ratingsStale(w))) refreshRatings();
    } catch { /* */ }
  }, tries ? 10000 : 7000);
}

async function boot() {
  const splash = document.getElementById('splash');
  try {
    await repo.load();
    applyAppearance();
    shell();
    // Geteilte Wunschliste: Empfänger sieht nur die Nur-Lese-Ansicht – kein Import, keine Navigation
    const sharedMode = location.hash.startsWith('#/shared');
    document.body.classList.toggle('shared-mode', sharedMode);
    const summary = sharedMode ? null : await firstRunImport();
    if (summary) {
      try { await navigator.storage?.persist?.(); } catch { /* optional */ }
    }
    if (!sharedMode) { try { const n = await repo.repairInventory(); if (n) console.info(`CINEVAULT: ${n} doppelte Exemplar-Datensätze zusammengeführt`); } catch { /* */ } }
    if (!sharedMode) await seedRatingsOnce();
    if (!sharedMode) installDropHandler();
    if (!sharedMode) installAutoSync();
    // Fehlen noch Cover/Filmdaten und ist ein TMDB-Schlüssel da, automatisch weiterladen (z. B. nach Backup-Import)
    if (!sharedMode) setTimeout(() => { try { if (tmdbSvc.hasKey() && navigator.onLine && pendingWorks().length) startEnrichment(); } catch { /* */ } }, 4000);
    // Danach fehlende/veraltete Bewertungen (IMDb, RT, Metacritic) über OMDb nachladen – Tageslimit wird beachtet
    if (!sharedMode) autoRatings();
    window.addEventListener('hashchange', () => {
      if (document.body.classList.contains('shared-mode') && !location.hash.startsWith('#/shared')) { location.reload(); return; }
      renderRoute();
    });
    window.addEventListener('popstate', () => { if (location.hash === '#/search') renderRoute(); });
    window.addEventListener('scroll', updateScrolled, { passive: true });
    matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', applyAppearance);
    let pending = null;
    repo.subscribe(reason => {
      if (reason === 'settings') applyAppearance();
      if (current.mod?.keepOnChange) { current.mod.onData?.(reason); return; }
      clearTimeout(pending);
      pending = setTimeout(() => {
        if (document.querySelector('.sheet.show') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
        renderRoute({ keepScroll: true });
      }, 60);
    });
    renderRoute();
    if (summary) toast(`${summary.works} Werke und ${summary.editions} Editionen aus deiner Sammlungsliste übernommen.`, { check: true, duration: 5000 });
    window.addEventListener('online', () => document.documentElement.classList.remove('is-offline'));
    window.addEventListener('offline', () => document.documentElement.classList.add('is-offline'));
    (window.requestIdleCallback || setTimeout)(() => buildIndex());
    registerSW();
  } catch (e) {
    console.error(e);
    splash.querySelector('.mark').insertAdjacentHTML('beforeend', `<p class="err">CINEVAULT konnte nicht gestartet werden: ${String(e.message).replace(/</g, '&lt;')}<br><br>Bitte Seite neu laden. Bei privatem Surfen steht der lokale Speicher ggf. nicht zur Verfügung.</p>`);
    return;
  }
  splash.classList.add('hide');
  setTimeout(() => splash.remove(), 600);
}

boot();
