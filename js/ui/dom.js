// Minimaler, sicherer HTML-Template-Helfer (automatisches Escaping) + Event-Delegation
import { escapeHtml } from '../core/util.js';

class SafeHtml {
  constructor(s) { this.__html = s; }
  toString() { return this.__html; }
}
export const raw = s => new SafeHtml(String(s ?? ''));
export const isSafe = v => v instanceof SafeHtml;

function serialize(v) {
  if (v == null || v === false || v === true) return '';
  if (v instanceof SafeHtml) return v.__html;
  if (Array.isArray(v)) return v.map(serialize).join('');
  return escapeHtml(v);
}

/** html`<p>${text}</p>` – Interpolationen werden escaped, html``/raw() bleiben erhalten. */
export function html(strings, ...values) {
  let out = '';
  strings.forEach((s, i) => { out += s; if (i < values.length) out += serialize(values[i]); });
  return new SafeHtml(out);
}

export function render(el, content) {
  el.innerHTML = serialize(content);
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Delegierte Events: on(root, 'click', '[data-action=x]', (e, el) => …) */
export function on(root, type, selector, handler, opts) {
  const fn = e => {
    const el = e.target.closest?.(selector);
    if (el && root.contains(el)) handler(e, el);
  };
  root.addEventListener(type, fn, opts);
  return () => root.removeEventListener(type, fn, opts);
}

export function attr(name, value) {
  if (value == null || value === false) return raw('');
  if (value === true) return raw(` ${name}`);
  return raw(` ${name}="${escapeHtml(value)}"`);
}

export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') {
      if (el.dataset.multi != null) {
        out[el.name] = out[el.name] || [];
        if (el.checked) out[el.name].push(el.value);
      } else out[el.name] = el.checked;
    } else if (el.type === 'radio') {
      if (el.checked) out[el.name] = el.value;
    } else if (el.type === 'file') {
      out[el.name] = el.files;
    } else out[el.name] = el.value;
  }
  return out;
}

export function haptic() {
  try { navigator.vibrate?.(8); } catch { /* iOS ignoriert vibrate */ }
}
