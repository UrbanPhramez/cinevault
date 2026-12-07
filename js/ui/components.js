// Wiederverwendbare Oberflächen-Bausteine
import { html, raw, render, $, on } from './dom.js';
import { icon } from './icons.js';
import { FORMATS, WORK_TYPES } from '../core/model.js';
import { img } from '../services/tmdb.js';
import { userImageUrl } from '../services/images.js';
import { ownership } from '../core/status.js';
import { imdbRating, personalRating, state, idx } from '../core/repo.js';
import { pref } from '../core/prefs.js';
import { fmtNumber, escapeHtml } from '../core/util.js';

// ---------------------------------------------------------------- Bilder
document.addEventListener('load', e => {
  const t = e.target;
  if (t.tagName === 'IMG' && t.dataset.fade != null) t.classList.add('loaded');
}, true);
document.addEventListener('error', e => {
  const t = e.target;
  if (t.tagName === 'IMG' && t.dataset.fade != null) t.remove();
}, true);

export function tmdbImg(path, size, alt = '', { eager = false } = {}) {
  if (!path) return '';
  return html`<img src="${img(path, size)}" alt="${alt}" ${raw(eager ? 'fetchpriority="high"' : 'loading="lazy"')} decoding="async" crossorigin="anonymous" data-fade>`;
}

/** Lädt eigene Fotos (Blob aus IndexedDB) nach dem Rendern. */
export async function hydrateImages(root) {
  for (const el of (root || document).querySelectorAll('img[data-user-img]:not([src])')) {
    if (el.dataset.hydrating) continue;
    el.dataset.hydrating = '1';
    const url = await userImageUrl(el.dataset.userImg);
    if (url) el.src = url; else el.remove();
  }
}
// Eigene Fotos überall automatisch laden – auch in Listen, die per innerHTML oder Nachladen entstehen.
let hydrateQueued = false;
new MutationObserver(() => {
  if (hydrateQueued) return;
  hydrateQueued = true;
  requestAnimationFrame(() => { hydrateQueued = false; hydrateImages(document); });
}).observe(document.documentElement, { childList: true, subtree: true });

/** Eigenes Coverfoto eines Titels (aus seinen Editionen, 4K vor Blu-ray vor DVD), sonst null. */
const FORMAT_RANK = { uhd: 0, bluray: 1, dvd: 2, other: 3 };
export function ownCoverId(workId) {
  const eds = (idx.editionsByWork.get(workId) || []).filter(e => e.coverImageId);
  if (!eds.length) return null;
  return eds.slice().sort((a, b) => (FORMAT_RANK[a.format] ?? 9) - (FORMAT_RANK[b.format] ?? 9))[0].coverImageId;
}

export function cover(work, { size = 'w342', badges = false, corner = null, eager = false, userImageId = null } = {}) {
  const fmts = badges ? ownership(work.id).formats : [];
  // Eigenes Foto hat Vorrang (Einstellung „Coverbild“), ohne TMDB-Poster wird es immer genutzt
  if (!userImageId && work.id && (pref('coverSource') !== 'tmdb' || !work.posterPath)) userImageId = ownCoverId(work.id);
  const imgEl = userImageId
    ? html`<img data-user-img="${userImageId}" alt="" data-fade>`
    : tmdbImg(work.posterPath, size, '', { eager });
  return html`<div class="cover">
    <div class="cover-type" aria-hidden="true"><div><div class="cover-type__title">${work.title}</div><div class="cover-type__line"></div></div><div class="cover-type__year">${work.year || ''}</div></div>
    ${imgEl}
    ${fmts.length ? html`<div class="cover-badges">${fmts.map(f => formatBadge(f))}</div>` : ''}
    ${corner ? html`<div class="cover-corner">${icon(corner, 13)}</div>` : ''}
  </div>`;
}

export function formatBadge(f) {
  return html`<span class="fmt fmt-${f}">${FORMATS[f]?.label || f}</span>`;
}
export function formatBadges(formats) {
  return formats?.length ? html`<span class="fmts">${formats.map(formatBadge)}</span>` : '';
}

export function statusLine(workId, { large = false } = {}) {
  const o = ownership(workId);
  if (large) {
    return html`<div class="status-lg ${o.tone}">${icon(o.owned ? 'check2' : o.key === 'ordered' ? 'cart' : o.key === 'wish' ? 'bookmark' : 'close', 22)}
      <div style="flex:1">${o.label}${o.upgradeWanted ? html`<div class="t-small" style="font-weight:500;margin-top:2px;color:var(--gold-2)">4K-Upgrade gewünscht</div>` : ''}</div>
      ${formatBadges(o.formats)}</div>`;
  }
  return html`<span class="status ${o.tone}">${o.label}</span>`;
}

export function imdbInline(workId) {
  const r = imdbRating(workId);
  return r?.value != null ? html`<span><span class="star" style="color:var(--gold)">★</span> ${fmtNumber(r.value, 1)}</span>` : '';
}

/** Werk-Darstellung in den drei Ansichten. */
export function workItem(w, view = 'grid', { extra = null, href = null } = {}) {
  const link = href || `#/work/${w.id}`;
  const o = ownership(w.id);
  if (view === 'grid') {
    return html`<a class="card" href="${link}">
      ${cover(w, { badges: true, corner: o.key === 'wish' ? 'bookmark' : o.key === 'ordered' ? 'cart' : w.personal?.favorite ? 'heart' : null })}
      <div class="card__title t-clamp2">${w.title}</div>
      <div class="card__meta">${w.year || ''}${imdbRating(w.id)?.value != null ? html`<span class="dot-sep"></span>${imdbInline(w.id)}` : ''}</div>
    </a>`;
  }
  const rowCls = view === 'compact' ? 'row row--compact' : view === 'detailed' ? 'row row--detailed' : 'row';
  const pr = personalRating(w.id);
  return html`<a class="${rowCls}" href="${link}">
    ${cover(w)}
    <div class="row__main">
      <div class="row__title">${w.title}</div>
      <div class="row__sub">
        ${w.year ? html`<span>${w.year}</span>` : ''}
        ${formatBadges(o.formats)}
        ${o.owned ? '' : html`<span class="status ${o.tone}">${o.label}</span>`}
        ${view !== 'compact' ? imdbInline(w.id) : ''}
      </div>
      ${view === 'detailed' ? html`<div class="row__extra">${[WORK_TYPES[w.type], (w.genres || []).slice(0, 3).join(', '), w.runtime ? w.runtime + ' Min.' : '', pr != null ? `Meine Bewertung ${pr}/10` : ''].filter(Boolean).join(' · ')}</div>` : ''}
      ${extra || ''}
    </div>
    <div class="row__end">${w.personal?.watched ? icon('eye', 16) : ''}${icon('chevronRight', 18)}</div>
  </a>`;
}

export function avatar(person, size = 'w185') {
  const init = (person?.name || '?').split(' ').map(s => s[0]).slice(0, 2).join('');
  return html`<div class="avatar"><span class="avatar__init">${init}</span>${person?.profilePath ? tmdbImg(person.profilePath, size, person.name) : ''}</div>`;
}

export function empty({ iconName = 'film', title, text, action = '' }) {
  return html`<div class="empty"><div class="empty__icon">${icon(iconName, 28)}</div><h3>${title}</h3>${text ? html`<p>${text}</p>` : ''}${action}</div>`;
}

export function notice({ tone = '', iconName = 'info', title = '', body = '', actions = '' }) {
  return html`<div class="notice ${tone}">${icon(iconName, 20)}<div class="notice__body">${title ? html`<strong>${title}</strong>` : ''}${body}${actions ? html`<div class="notice__actions">${actions}</div>` : ''}</div></div>`;
}

export function sectionHead(title, linkHref = null, linkText = 'Alle') {
  return html`<div class="section-head"><h2>${title}</h2>${linkHref ? html`<a class="link" href="${linkHref}">${linkText}${icon('chevronRight', 16)}</a>` : ''}</div>`;
}

export function topbar({ title = '', back = false, start = '', end = '', solid = false, brand = false }) {
  return html`<header class="topbar${solid ? ' solid' : ''}${brand ? ' topbar--brand' : ''}">
    <div class="topbar__side">${back ? html`<button class="icon-btn" data-action="back" aria-label="Zurück">${icon('chevronLeft', 24)}</button>` : ''}${start}</div>
    <div class="topbar__title">${brand ? html`<span class="wordmark">Cinevault</span>` : title}</div>
    <div class="topbar__side topbar__side--end">${end}</div>
  </header>`;
}

export function pageTitle(title, sub = '') {
  return html`<div class="page-title"><h1>${title}</h1>${sub ? html`<p>${sub}</p>` : ''}</div>`;
}

export function switchEl(name, checked, attrs = '') {
  return html`<label class="switch"><input type="checkbox" name="${name}" ${raw(checked ? 'checked' : '')} ${raw(attrs)}><span></span></label>`;
}

export function segmented(name, options, value) {
  return html`<div class="segmented" role="group" data-seg="${name}">${options.map(o => html`<button type="button" data-value="${o.value}" aria-pressed="${String(String(o.value) === String(value))}">${o.icon ? icon(o.icon, 17) : ''}${o.label ? html`<span>${o.label}</span>` : ''}${o.aria ? html`<span class="sr-only">${o.aria}</span>` : ''}</button>`)}</div>`;
}

export function bars(entries, { max = null, limit = 10, fmt = v => fmtNumber(v) } = {}) {
  const list = entries.slice(0, limit);
  const m = max || Math.max(1, ...list.map(e => e[1]));
  return html`<div class="bars">${list.map(([label, v]) => html`<div class="bar"><span class="bar__label">${label}</span><span class="bar__track"><span class="bar__fill" style="width:${Math.max(2, (v / m) * 100)}%"></span></span><span class="bar__value">${fmt(v)}</span></div>`)}</div>`;
}

// ---------------------------------------------------------------- Layer: Sheet, Dialog, Toast
const layer = () => document.getElementById('layer');
let sheetStack = [];

/**
 * Öffnet ein Bottom-Sheet. content: html | (close) => html
 * onMount(el, close) für Event-Bindung. Rückgabe: { el, close }
 */
export function openSheet({ title = '', content, onMount, primary = null, full = false, cancelLabel = 'Abbrechen', onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'layer';
  wrap.innerHTML = `<div class="backdrop"></div><section class="sheet${full ? ' sheet--full' : ''}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
    <div class="sheet__grip"></div>
    <div class="sheet__head"><button class="btn-text start" data-sheet="cancel">${escapeHtml(cancelLabel)}</button><h2>${escapeHtml(title)}</h2>${primary ? `<button class="btn-text end" data-sheet="primary">${escapeHtml(primary.label)}</button>` : '<span></span>'}</div>
    <div class="sheet__body"></div></section>`;
  layer().appendChild(wrap);
  const sheet = wrap.querySelector('.sheet'), body = wrap.querySelector('.sheet__body'), bd = wrap.querySelector('.backdrop');
  let closed = false;
  const prevFocus = document.activeElement;
  const close = (result) => {
    if (closed) return; closed = true;
    sheet.classList.remove('show'); bd.classList.remove('show');
    sheetStack = sheetStack.filter(s => s !== api);
    setTimeout(() => wrap.remove(), 380);
    document.documentElement.style.overflow = sheetStack.length ? 'hidden' : '';
    prevFocus?.focus?.({ preventScroll: true });
    onClose?.(result);
  };
  const api = { el: body, sheet, close, setPrimaryDisabled: d => { const b = wrap.querySelector('[data-sheet=primary]'); if (b) b.disabled = d; } };
  render(body, typeof content === 'function' ? content(close) : content);
  hydrateImages(body);
  wrap.querySelector('[data-sheet=cancel]').onclick = () => close();
  bd.onclick = () => close();
  if (primary) wrap.querySelector('[data-sheet=primary]').onclick = async () => { const r = await primary.onClick?.(api); if (r !== false) close(r); };
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  // Wischen nach unten zum Schließen (am Griff/Kopf)
  let startY = null;
  const head = wrap.querySelector('.sheet__head');
  [head, wrap.querySelector('.sheet__grip')].forEach(h => {
    h.addEventListener('touchstart', e => { startY = e.touches[0].clientY; sheet.style.transition = 'none'; }, { passive: true });
    h.addEventListener('touchmove', e => { if (startY == null) return; const d = Math.max(0, e.touches[0].clientY - startY); sheet.style.transform = `translateY(${d}px)`; }, { passive: true });
    h.addEventListener('touchend', e => { const d = (e.changedTouches[0].clientY - startY) || 0; sheet.style.transition = ''; sheet.style.transform = ''; startY = null; if (d > 110) close(); });
  });
  sheetStack.push(api);
  document.documentElement.style.overflow = 'hidden';
  requestAnimationFrame(() => { sheet.classList.add('show'); bd.classList.add('show'); });
  onMount?.(body, close, api);
  return api;
}
export function closeAllSheets() { [...sheetStack].forEach(s => s.close()); }

/** Bestätigungsdialog. Rückgabe Promise<boolean | string> */
export function confirmDialog({ title, text = '', confirm = 'OK', cancel = 'Abbrechen', danger = false, input = null }) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'layer';
    wrap.innerHTML = `<div class="backdrop"></div><div class="dialog" role="alertdialog" aria-modal="true"><div class="dialog__body"><h3>${escapeHtml(title)}</h3>${text ? `<p>${escapeHtml(text)}</p>` : ''}${input ? `<input class="input" placeholder="${escapeHtml(input.placeholder || '')}" value="${escapeHtml(input.value || '')}">` : ''}</div>
      <div class="dialog__actions"><button class="${danger ? 'danger' : 'primary'}" data-r="ok">${escapeHtml(confirm)}</button>${cancel ? `<button class="cancel" data-r="cancel">${escapeHtml(cancel)}</button>` : ''}</div></div>`;
    layer().appendChild(wrap);
    const dlg = wrap.querySelector('.dialog'), bd = wrap.querySelector('.backdrop'), inp = wrap.querySelector('input');
    requestAnimationFrame(() => { dlg.classList.add('show'); bd.classList.add('show'); (inp || wrap.querySelector('[data-r=ok]')).focus(); });
    const done = v => { dlg.classList.remove('show'); bd.classList.remove('show'); setTimeout(() => wrap.remove(), 250); resolve(v); };
    wrap.querySelector('[data-r=ok]').onclick = () => {
      if (input?.mustEqual && inp.value.trim() !== input.mustEqual) { inp.style.borderColor = 'var(--err)'; return; }
      done(inp ? inp.value : true);
    };
    const c = wrap.querySelector('[data-r=cancel]'); if (c) c.onclick = () => done(false);
    bd.onclick = () => done(false);
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') done(false); if (e.key === 'Enter' && inp) wrap.querySelector('[data-r=ok]').click(); });
  });
}

export function toast(message, { tone = 'ok', action = null, duration = 3200, check = false } = {}) {
  let box = $('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = `toast ${tone}`;
  const ic = check
    ? '<svg class="i toast-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>'
    : icon(tone === 'err' ? 'alert' : tone === 'warn' ? 'alert' : tone === 'ok' ? 'check2' : 'info', 20).toString();
  t.innerHTML = `${ic}<span>${escapeHtml(message)}</span>${action ? `<button>${escapeHtml(action.label)}</button>` : ''}`;
  if (action) t.querySelector('button').onclick = () => { action.onClick(); remove(); };
  box.appendChild(t);
  const remove = () => { t.classList.add('out'); setTimeout(() => t.remove(), 260); };
  setTimeout(remove, action ? duration + 2500 : duration);
}

/** Segment-Steuerung binden: onChange(name, value) */
export function bindSegmented(root, onChange) {
  return on(root, 'click', '[data-seg] button', (e, btn) => {
    const seg = btn.closest('[data-seg]');
    for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === btn));
    onChange(seg.dataset.seg, btn.dataset.value);
  });
}

export function priorityBars(p) {
  return html`<span class="prio" aria-label="Priorität ${p}">${[1, 2, 3].map(i => html`<i class="${i <= (4 - p) ? 'on' : ''}"></i>`)}</span>`;
}

/** Kopfzeile laut Konzept: goldene Überzeile, Titel, optional runder Plus-Knopf */
export function pageHead({ eyebrow = '', title, sub = '', plus = false, plusTarget = '', end = '' }) {
  return html`<div class="page-head"><div style="min-width:0"><div class="page-head__eyebrow">${eyebrow}</div><h1>${title}</h1>${sub ? html`<p>${sub}</p>` : ''}</div>
    <div style="display:flex;gap:8px">${end}${plus ? html`<button class="round-btn" data-add-menu="${plusTarget}" aria-label="Hinzufügen">${icon('plus', 20)}</button>` : ''}</div></div>`;
}

const STAR = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z"/></svg>';
const STAR_O = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z"/></svg>';
const STAR_H = '<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="sh"><stop offset="50%" stop-color="currentColor"/><stop offset="50%" stop-color="transparent"/></linearGradient></defs><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z" fill="url(#sh)" stroke="currentColor" stroke-width="1.4"/></svg>';
/** Eigene Bewertung 0–10 als fünf Sterne (ein Stern = 2 Punkte, halbe Sterne möglich) */
export function ratingStars(value) {
  const out = [];
  for (let i = 1; i <= 5; i++) {
    const v = value == null ? 0 : value - (i - 1) * 2;
    out.push(v >= 2 ? `<span class="on">${STAR}</span>` : v >= 1 ? `<span class="on">${STAR_H}</span>` : `<span>${STAR_O}</span>`);
  }
  return raw(`<span class="stars" aria-label="${value == null ? 'Keine Bewertung' : value + ' von 10'}">${out.join('')}</span>`);
}

export function statusPill(o) {
  const cls = o.owned ? 'pill-ok' : o.key === 'ordered' ? 'pill-warn' : o.key === 'wish' ? 'pill-gold' : '';
  const label = o.owned ? 'Im Bestand' : o.key === 'ordered' ? 'Bestellt' : o.key === 'wish' ? 'Wunschliste' : 'Nicht im Bestand';
  return html`<span class="pill ${cls}">${label}</span>`;
}
export function formatPills(formats) {
  return formats.map(f => html`<span class="pill ${f === 'uhd' ? 'pill-gold' : ''}">${FORMATS[f]?.label || f}</span>`);
}

export function portrait(person, role, href) {
  const init = (person?.name || '?').split(' ').map(s => s[0]).slice(0, 2).join('');
  return html`<a class="portrait" href="${href}"><div class="portrait__img"><span>${init}</span>${person?.profilePath ? tmdbImg(person.profilePath, 'w185', person.name) : ''}</div><div class="portrait__name">${person?.name || ''}</div><div class="portrait__role">${role || ''}</div></a>`;
}

// ---------------------------------------------------------------- Shops
import { shopLinks, shopQuery } from '../services/links.js';
import { mediumPrompt, eanPrompt, assistantUrl, assistant, infoOf } from '../services/assistant.js';
/**
 * „ChatGPT fragen“: öffnet den KI-Dienst mit fertiger Frage (Blu-ray oder 4K? EAN?).
 * subject: Werk-ID (eigene Datenbank) | Info-Objekt (Online-Treffer, siehe candInfo) | { ean } (gescannter Barcode)
 * formatField: Name der Format-Auswahl im umgebenden Formular – die Frage übernimmt beim Tippen das gewählte Format.
 */
export function aiButton(subject, { format = null, seasons = [], ean = '', formatField = 'format', size = 'sm', block = false, label = null } = {}) {
  const byEan = subject && typeof subject === 'object' && subject.ean && !subject.title;
  const info = byEan ? null : typeof subject === 'string' ? infoOf(subject) : subject;
  if (!byEan && !info) return '';
  const prompt = byEan ? eanPrompt(subject.ean) : mediumPrompt(info, { wishFormat: format, seasons, ean });
  return html`<a class="btn${size === 'sm' ? ' btn-sm' : ''} btn-ai${block ? ' btn-block' : ''}" href="${assistantUrl(prompt)}" target="_blank" rel="noopener" data-ask-ai data-ai-prompt="${prompt}" data-ai-info="${info ? JSON.stringify(info) : ''}" data-ai-format-field="${formatField}" data-ai-format="${format || ''}" data-ai-seasons="${(seasons || []).join(',')}" data-ai-ean="${ean || ''}">${icon('sparkle', size === 'sm' ? 15 : 18)}${label || `${assistant().name} fragen`}</a>`;
}
/** Kleine Shop-Knöpfe (öffnen die Shop-Suche in neuem Tab) */
export function shopButtons(item, { size = 'sm' } = {}) {
  return html`<div class="pills shop-row">${item.workId ? aiButton(item.workId, { format: item.format, seasons: item.seasons, ean: item.ean || '', size }) : ''}${item.shopUrl ? html`<a class="btn btn-${size} btn-gold" href="${item.shopUrl}" target="_blank" rel="noopener">${icon('cart', 15)}Mein Link</a>` : ''}${shopLinks(item).map(s => html`<a class="btn btn-${size} btn-ghost" href="${s.url}" target="_blank" rel="noopener">${s.name}</a>`)}</div>`;
}
export function openShopSheet(item) {
  openSheet({
    title: 'Kaufen',
    content: html`<p class="t-caption" style="margin-bottom:12px">Suche nach „${shopQuery(item)}“ – Preise und genaue Edition bitte im Shop prüfen.</p>
      ${item.workId ? html`<div style="margin-bottom:14px">${aiButton(item.workId, { format: item.format, seasons: item.seasons, ean: item.ean || '', size: 'md', block: true, label: `${assistant().name} fragen: Blu-ray oder 4K?` })}<p class="hint" style="margin-top:6px">Öffnet ${assistant().name} mit einer fertigen Frage: welche Fassungen es in Deutschland gibt und welche sich lohnt.</p></div>` : ''}
      <div class="group">
        ${item.shopUrl ? html`<a class="cell" href="${item.shopUrl}" target="_blank" rel="noopener"><span class="cell__icon">${icon('cart', 18)}</span><span class="cell__main"><span class="cell__title">Mein gespeicherter Produktlink</span><div class="cell__sub t-clip">${item.shopUrl}</div></span>${icon('external', 16)}</a>` : ''}
        ${shopLinks(item).map(s => html`<a class="cell" href="${s.url}" target="_blank" rel="noopener"><span class="cell__icon">${icon('cart', 18)}</span><span class="cell__main cell__title">${s.name}</span>${icon('external', 16)}</a>`)}
      </div>`,
  });
}
