// Automatischer Abgleich zwischen Geräten (iPhone ↔ Computer) über ein PRIVATES GitHub-Repository des Nutzers.
// Kein eigener Server, keine Kosten. Im Repository liegt eine Datei (cinevault-sync.json) im Backup-Format.
// Ablauf je Abgleich: Stand im Repository prüfen → falls neu: holen und zusammenführen (inkl. Löschvermerken)
// → eigenen Stand zurückschreiben, wenn er sich unterscheidet. Der Zugangsschlüssel bleibt nur auf diesem Gerät.
import { settings, setSetting, meta, setMeta, subscribe } from '../core/repo.js';
import { buildBackup, restore, separateOrigin, validateBackup } from './backup.js';
import { nowISO, APP_VERSION } from '../core/util.js';

const API = 'https://api.github.com';
export const SYNC_PATH = 'cinevault-sync.json';
const listeners = new Set();
export const syncState = { running: false, message: '', error: null };
export const onSync = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach(fn => { try { fn(syncState); } catch { /* */ } });

export const syncConfig = () => ({ repo: (settings.syncRepo || '').trim(), token: (settings.syncToken || '').trim(), auto: settings.syncAuto !== false });
export const syncEnabled = () => { const c = syncConfig(); return !!(c.repo && c.token && meta.syncLinked); };
export const lastSync = () => meta.syncInfo || null;

class SyncError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

async function gh(method, path, { body, raw = false } = {}) {
  const { token } = syncConfig();
  let res;
  try {
    res = await fetch(API + path, {
      method,
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new SyncError('GitHub ist nicht erreichbar (offline?).', 'network'); }
  if (res.status === 401) throw new SyncError('Der GitHub-Zugangsschlüssel ist ungültig oder abgelaufen.', 'auth');
  if (res.status === 403) throw new SyncError('Kein Schreibzugriff: Der Zugangsschlüssel braucht für dieses Repository die Berechtigung „Contents: Read and write“.', 'forbidden');
  if (res.status === 404) return null;
  if (res.status === 409 || res.status === 422) throw new SyncError('Der Stand auf GitHub hat sich gerade geändert.', 'conflict');
  if (!res.ok) throw new SyncError(`GitHub antwortet mit Fehler ${res.status}.`, 'http');
  return raw ? res.text() : res.json();
}

const repoPath = () => `/repos/${syncConfig().repo.replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/+$/, '')}`;

function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Inhalts-Fingerabdruck (unabhängig von Reihenfolge und Erstellzeit), um unnötige Uploads zu vermeiden. */
async function fingerprint(obj) {
  // Nur Sammlungsdaten, Löschvermerke und Fotos – Ansichts-Einstellungen sind je Gerät verschieden
  const d = Object.fromEntries(Object.entries(obj.data || {}).filter(([k]) => !['settings', 'meta'].includes(k)));
  const canon = Object.keys(d).sort().map(k => {
    const list = (d[k] || []).map(r => (k === 'images' ? { id: r.id, n: (r.dataUrl || '').length } : r));
    return [k, list.map(r => JSON.stringify(r, Object.keys(r).sort())).sort()];
  });
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(canon)));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Prüft Repository und Zugriff. Rückgabe: { private, fullName, hasFile }. */
export async function checkRepo() {
  const r = await gh('GET', repoPath());
  if (!r) throw new SyncError('Repository nicht gefunden – Name prüfen („Benutzer/Repository“) und ob der Zugangsschlüssel darauf zugreifen darf.', 'notfound');
  if (!r.private) throw new SyncError('Das Repository ist öffentlich. Für deine Sammlung bitte ein PRIVATES Repository verwenden.', 'public');
  if (r.permissions && !r.permissions.push) throw new SyncError('Der Zugangsschlüssel darf in dieses Repository nicht schreiben.', 'forbidden');
  const f = await gh('GET', `${repoPath()}/contents/${SYNC_PATH}`);
  return { private: true, fullName: r.full_name, hasFile: !!f };
}

async function readRemote() {
  const metaInfo = await gh('GET', `${repoPath()}/contents/${SYNC_PATH}`);
  if (!metaInfo) return null;
  return { sha: metaInfo.sha, size: metaInfo.size, load: async () => {
    const text = metaInfo.content && metaInfo.encoding === 'base64' ? b64decode(metaInfo.content) : await gh('GET', `${repoPath()}/contents/${SYNC_PATH}`, { raw: true });
    const obj = JSON.parse(text);
    const v = validateBackup(obj);
    if (!v.ok) throw new SyncError('Die Datei im Repository ist beschädigt: ' + v.errors.join(' '), 'invalid');
    return obj;
  } };
}

async function writeRemote(obj, sha) {
  const device = /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : /Mac/.test(navigator.userAgent) ? 'Mac' : /Windows/.test(navigator.userAgent) ? 'Windows' : 'Gerät';
  const r = await gh('PUT', `${repoPath()}/contents/${SYNC_PATH}`, { body: { message: `CINEVAULT ${APP_VERSION}: Abgleich von ${device}`, content: b64encode(JSON.stringify(obj)), ...(sha ? { sha } : {}) } });
  return r?.content?.sha;
}

/**
 * Ersteinrichtung auf diesem Gerät. firstChoice(info) wird gefragt, wenn das Repository schon Daten enthält
 * und dieses Gerät eine eigene, getrennt angelegte Startliste hat → Rückgabe 'replace' | 'cancel'.
 */
export async function linkDevice(firstChoice) {
  const info = await checkRepo();
  const remote = await readRemote();
  if (remote) {
    const obj = await remote.load();
    if (separateOrigin(obj)) {
      const choice = await firstChoice({ remoteCount: (obj.data.works || []).length, created: obj.createdAt });
      if (choice !== 'replace') return { cancelled: true };
      await restore(obj, 'replace', { reason: 'sync' });
    }
  }
  await setMeta('syncLinked', { at: nowISO(), repo: info.fullName });
  return syncNow({ force: true });
}

export async function unlinkDevice() { await setMeta('syncLinked', null); await setMeta('syncInfo', null); }

/** Ein Abgleich. Gibt Zusammenfassung zurück; wirft bei Fehlern (Status steht in syncState). */
export async function syncNow({ force = false, retry = true } = {}) {
  if (!syncEnabled() && !force) return null;
  if (syncState.running) return null;
  syncState.running = true; syncState.error = null; syncState.message = 'Abgleich läuft …'; emit();
  try {
    const before = lastSync() || {};
    const remote = await readRemote();
    let res = { added: 0, updated: 0, deleted: 0 };
    let remoteHash = null;
    if (remote && remote.sha !== before.sha) {
      const obj = await remote.load();
      remoteHash = obj.syncHash || null;
      if (separateOrigin(obj)) throw new SyncError('Die Daten auf GitHub stammen aus einer anderen Startliste. Bitte unter Einstellungen → Abgleich neu verbinden.', 'origin');
      res = await restore(obj, 'merge', { takeSnapshot: false, reason: 'sync' });
    } else if (remote) remoteHash = before.hash || null;
    const local = await buildBackup({ includeImages: true });
    const hash = await fingerprint(local);
    let sha = remote?.sha || null, pushed = false;
    if (hash !== remoteHash || !remote) {
      local.syncHash = hash;
      sha = await writeRemote(local, remote?.sha);
      pushed = true;
    }
    const info = { at: nowISO(), sha, hash, pushed, got: res.added + res.updated + res.deleted, details: res };
    await setMeta('syncInfo', info);
    syncState.message = info.got ? `${info.got} Änderungen vom anderen Gerät übernommen${pushed ? ', eigener Stand gesendet' : ''}.` : pushed ? 'Eigener Stand gesendet.' : 'Alles aktuell.';
    return info;
  } catch (e) {
    if (e.code === 'conflict' && retry) { syncState.running = false; return syncNow({ force, retry: false }); }
    syncState.error = e.message; syncState.message = e.message;
    throw e;
  } finally { syncState.running = false; emit(); }
}

/** Automatik: beim Start, beim Zurückkehren in die App und kurz nach eigenen Änderungen. */
export function installAutoSync() {
  const auto = () => syncEnabled() && syncConfig().auto && navigator.onLine;
  const run = () => { if (auto()) syncNow().catch(() => {}); };
  setTimeout(run, 2500);
  let timer = null;
  subscribe(reason => {
    if (['sync', 'restore', 'boot', 'repair'].includes(reason) || !auto()) return;
    clearTimeout(timer);
    timer = setTimeout(run, 15000); // Änderungen sammeln, dann senden
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const last = lastSync()?.at ? Date.parse(lastSync().at) : 0;
      if (Date.now() - last > 30000) run();
    } else if (timer) { clearTimeout(timer); timer = null; run(); } // beim Verlassen ausstehende Änderungen sofort senden
  });
  window.addEventListener('online', run);
}

export async function saveSyncConfig({ repo, token, auto }) {
  if (repo !== undefined) await setSetting('syncRepo', repo.trim(), { silent: true });
  if (token !== undefined) await setSetting('syncToken', token.trim(), { silent: true });
  if (auto !== undefined) await setSetting('syncAuto', !!auto, { silent: true });
}
