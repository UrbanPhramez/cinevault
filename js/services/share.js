// Teilbare Wunschliste – die Daten stecken komprimiert im Link (kein Server, nichts wird hochgeladen)
import { state, idx } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { FORMATS, seasonsLabel } from '../core/model.js';
import { shopLinks } from './links.js';
import { compareText, fmtMoney, todayISO } from '../core/util.js';

const b64url = bytes => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = str => {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, c => c.charCodeAt(0));
};
async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export async function encodePayload(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream !== 'undefined') {
    try { return 'z' + b64url(await pipe(raw, new CompressionStream('deflate-raw'))); } catch { /* Fallback */ }
  }
  return 'p' + b64url(raw);
}
export async function decodePayload(str) {
  const kind = str[0], data = fromB64url(str.slice(1));
  const bytes = kind === 'z' ? await pipe(data, new DecompressionStream('deflate-raw')) : data;
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Einträge für das Teilen sammeln. */
export function shareItems({ includeOrdered = false, includeUpgrades = true } = {}) {
  const items = [];
  for (const wish of state.wishlist.values()) {
    if (wish.status === 'bought' || (wish.status === 'ordered' && !includeOrdered)) continue;
    const w = state.works.get(wish.workId);
    if (!w) continue;
    items.push({ t: w.title, y: w.year || null, f: wish.format, e: wish.editionWish || '', p: wish.priority || 2, s: wish.seasons || [], u: wish.shopUrl || '', pp: w.posterPath || null, o: wish.status === 'ordered' ? 1 : 0 });
  }
  if (includeUpgrades) {
    for (const w of state.works.values()) {
      if (!ownership(w.id).blurayOnly || w.upgrade?.status !== 'wanted') continue;
      if (idx.wishByWork.get(w.id) && idx.wishByWork.get(w.id).status !== 'bought') continue;
      items.push({ t: w.title, y: w.year || null, f: 'uhd', e: '', p: 2, s: [], u: '', pp: w.posterPath || null, up: 1 });
    }
  }
  return items.sort((a, b) => a.p - b.p || compareText(a.t, b.t));
}

export async function shareUrl(payload) {
  const d = await encodePayload(payload);
  const base = location.origin + location.pathname;
  return `${base}#/shared?d=${d}`;
}

const PRIO = ['', 'hoch', 'mittel', 'niedrig'];
export function shareText(payload, { url = '', withShops = false } = {}) {
  const lines = [payload.n ? `Wunschliste von ${payload.n}` : 'Meine Film-Wunschliste', ''];
  payload.i.forEach((it, n) => {
    const det = [FORMATS[it.f]?.label, it.s?.length ? seasonsLabel(it.s) : '', it.e, it.up ? '4K-Upgrade' : '', `Priorität ${PRIO[it.p] || 'mittel'}`, it.o ? 'bereits bestellt' : ''].filter(Boolean).join(' · ');
    lines.push(`${n + 1}. ${it.t}${it.y ? ` (${it.y})` : ''} – ${det}`);
    if (it.u) lines.push(`   ${it.u}`);
    if (withShops) for (const s of shopLinks({ title: it.t, format: it.f, editionWish: it.e, seasons: it.s })) lines.push(`   ${s.name}: ${s.url}`);
  });
  if (url) lines.push('', `Mit Bildern und Shop-Links: ${url}`);
  return lines.join('\n');
}

export function buildPayload({ name = '', includeOrdered = false, includeUpgrades = true } = {}) {
  return { v: 1, n: name.trim(), d: todayISO(), i: shareItems({ includeOrdered, includeUpgrades }) };
}
void fmtMoney;
