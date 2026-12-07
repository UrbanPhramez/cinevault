// Backup, Export, Wiederherstellung. Lokale Browserdaten sind KEIN dauerhaftes Backup –
// deshalb lassen sich alle persönlichen Daten jederzeit als Datei sichern (z. B. in iCloud Drive).
import * as db from '../core/db.js';
import { state, idx, settings, meta, commit, load, setMeta, USER_STORES, tombstones } from '../core/repo.js';
import { APP_VERSION, nowISO, dateStamp, download, fmtDate, uid } from '../core/util.js';
import { FORMATS, WORK_TYPES, editionTitle, seasonsLabel, EDITION_TYPES, formatLabel } from '../core/model.js';
import { ownership } from '../core/status.js';
import { blobToDataUrl, dataUrlToBlob } from './images.js';

export const BACKUP_FORMAT = 1;
const SECRET_KEYS = ['tmdbKey', 'omdbKey'];
// Geräteeigene Einstellungen des Abgleichs: nie in Backups, nie aus Backups übernehmen
const DEVICE_KEYS = ['syncRepo', 'syncToken', 'syncAuto'];
const VOLATILE_SETTINGS = ['omdbUsage'];

export async function buildBackup({ includeImages = true, includeKeys = false } = {}) {
  const data = {};
  for (const s of USER_STORES) data[s] = [...state[s].values()];
  data.settings = Object.entries(settings)
    .filter(([k]) => !VOLATILE_SETTINGS.includes(k) && !DEVICE_KEYS.includes(k) && (includeKeys || !SECRET_KEYS.includes(k)))
    .map(([key, value]) => ({ key, value }));
  data.meta = Object.entries(meta).filter(([k]) => ['importReview', 'seedImported'].includes(k)).map(([key, value]) => ({ key, value }));
  data.tombstones = Object.entries(tombstones()).map(([key, at]) => ({ key, at }));
  data.images = [];
  if (includeImages) {
    for (const rec of await db.getAll('images')) {
      const { blob, ...rest } = rec;
      data.images.push({ ...rest, dataUrl: blob ? await blobToDataUrl(blob) : null });
    }
  }
  const counts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
  return {
    app: 'CINEVAULT', kind: 'backup', format: BACKUP_FORMAT, schemaVersion: db.DB_VERSION, appVersion: APP_VERSION,
    createdAt: nowISO(), includesImages: includeImages, includesApiKeys: includeKeys, counts, data,
  };
}

/** Speichert eine Datei: Teilen-Dialog (iOS: „In Dateien sichern“) oder Download. */
export async function saveFile(blob, filename, { preferShare = true } = {}) {
  const file = new File([blob], filename, { type: blob.type });
  if (preferShare && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'aborted'; }
  }
  download(blob, filename);
  return 'downloaded';
}

export async function exportBackup(opts = {}) {
  const b = await buildBackup(opts);
  const blob = new Blob([JSON.stringify(b)], { type: 'application/json' });
  const result = await saveFile(blob, `cinevault-backup_${dateStamp()}.json`);
  if (result !== 'aborted') {
    await setMeta('lastBackupAt', nowISO());
    await setMeta('changes', { count: 0, lastChangeAt: meta.changes?.lastChangeAt || null });
  }
  return result;
}

export function validateBackup(obj) {
  const errors = [];
  if (!obj || obj.app !== 'CINEVAULT' || obj.kind !== 'backup') errors.push('Keine CINEVAULT-Backup-Datei.');
  else {
    if (!obj.data || typeof obj.data !== 'object') errors.push('Datenbereich fehlt.');
    if (obj.format > BACKUP_FORMAT) errors.push(`Backup stammt aus einer neueren App-Version (Format ${obj.format}). Bitte CINEVAULT aktualisieren.`);
    for (const s of USER_STORES) {
      const list = obj.data?.[s];
      if (list != null && !Array.isArray(list)) errors.push(`Bereich „${s}“ ist ungültig.`);
      else if (list?.some(r => !r || typeof r.id !== 'string')) errors.push(`Bereich „${s}“ enthält Datensätze ohne gültige ID.`);
    }
    // Referenzielle Integrität prüfen (nur Warnungen)
  }
  const warnings = [];
  if (!errors.length) {
    const workIds = new Set((obj.data.works || []).map(w => w.id));
    const orphan = (obj.data.editions || []).filter(e => e.workId && !workIds.has(e.workId)).length;
    if (orphan) warnings.push(`${orphan} Edition(en) verweisen auf fehlende Werke.`);
  }
  const counts = obj?.data ? Object.fromEntries(Object.entries(obj.data).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0])) : {};
  return { ok: !errors.length, errors, warnings, counts, createdAt: obj?.createdAt, appVersion: obj?.appVersion };
}

/** Interner Sicherheits-Schnappschuss vor dem Überschreiben (die letzten 3 bleiben erhalten). */
export async function snapshot(reason) {
  const b = await buildBackup({ includeImages: false, includeKeys: false });
  const id = uid('snap');
  await db.put('snapshots', { id, createdAt: nowISO(), reason, data: b });
  const all = (await db.getAll('snapshots')).sort((a, b2) => b2.createdAt.localeCompare(a.createdAt));
  for (const old of all.slice(3)) await db.del('snapshots', old.id);
  return id;
}
export async function listSnapshots() {
  return (await db.getAll('snapshots')).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Wiederherstellen. mode: 'replace' (vollständig ersetzen) | 'merge' (zusammenführen, neuere Änderung gewinnt)
 */
export async function restore(obj, mode = 'merge', { takeSnapshot = true, reason = 'restore' } = {}) {
  const v = validateBackup(obj);
  if (!v.ok) throw new Error(v.errors.join(' '));
  if (takeSnapshot) await snapshot(mode === 'replace' ? 'Vor Wiederherstellung (ersetzen)' : 'Vor Wiederherstellung (zusammenführen)');
  const ops = [];
  if (mode === 'replace') {
    for (const s of [...USER_STORES, 'images']) ops.push({ store: s, clear: true });
  }
  let added = 0, updated = 0, kept = 0, deleted = 0;
  const stamp = r => r.updatedAt || r.createdAt || '';
  // Löschvermerke beider Seiten zusammenführen (jeweils der spätere Zeitpunkt)
  const localTomb = mode === 'merge' ? { ...tombstones() } : {};
  const fileTomb = Object.fromEntries((obj.data.tombstones || []).filter(x => x && typeof x.key === 'string').map(x => [x.key, x.at]));
  const tomb = { ...localTomb };
  for (const [k, at] of Object.entries(fileTomb)) if (!tomb[k] || at > tomb[k]) tomb[k] = at;
  const final = Object.fromEntries(USER_STORES.map(s => [s, new Map(mode === 'merge' ? state[s] : [])]));
  // Ein Film, der auf einer Seite gelöscht, auf der anderen danach aber geändert wurde, bleibt – samt Editionen, Wünschen usw.
  const revivedWorks = new Set(), revivedEditions = new Set();
  const belongsToRevived = r => revivedWorks.has(r.workId) || revivedEditions.has(r.editionId);
  for (const s of USER_STORES) {
    for (const rec of obj.data[s] || []) {
      const killedAt = tomb[`${s}|${rec.id}`];
      if (killedAt && killedAt >= stamp(rec) && !belongsToRevived(rec)) { kept++; continue; } // hier gelöscht – nicht wieder anlegen
      if (killedAt) { if (s === 'works') revivedWorks.add(rec.id); if (s === 'editions') revivedEditions.add(rec.id); delete tomb[`${s}|${rec.id}`]; }
      const cur = mode === 'merge' ? state[s].get(rec.id) : null;
      if (cur) {
        const newer = stamp(rec) > stamp(cur);
        if (newer) { ops.push({ store: s, put: rec }); final[s].set(rec.id, rec); updated++; } else kept++;
      } else { ops.push({ store: s, put: rec }); final[s].set(rec.id, rec); added++; }
    }
  }
  // Auf dem anderen Gerät Gelöschtes hier ebenfalls löschen – außer es wurde hier danach noch geändert
  if (mode === 'merge') {
    const keptWorks = new Set(), keptEditions = new Set();
    const order = k => USER_STORES.indexOf(k.slice(0, k.indexOf('|'))); // Werke vor Editionen vor Exemplaren …
    for (const [k, at] of Object.entries(fileTomb).sort((a, b) => order(a[0]) - order(b[0]))) {
      const i = k.indexOf('|'); const s = k.slice(0, i), id = k.slice(i + 1);
      if (!USER_STORES.includes(s)) continue;
      const cur = final[s].get(id);
      if (!cur) continue;
      const survives = stamp(cur) > at || keptWorks.has(cur.workId) || keptEditions.has(cur.editionId);
      if (survives) { if (s === 'works') keptWorks.add(id); if (s === 'editions') keptEditions.add(id); delete tomb[k]; continue; }
      ops.push({ store: s, del: id }); final[s].delete(id); deleted++;
    }
  }
  ops.push({ store: 'meta', put: { key: 'tombstones', value: tomb } });
  // Fotos nur übernehmen, wenn eine Edition bzw. ein Boxset sie noch verwendet
  const usedImages = new Set([...final.editions.values(), ...final.boxsets.values()].map(r => r.coverImageId).filter(Boolean));
  for (const img of obj.data.images || []) {
    if (!img.dataUrl || !usedImages.has(img.id)) continue;
    const { dataUrl, ...rest } = img;
    ops.push({ store: 'images', put: { ...rest, blob: await dataUrlToBlob(dataUrl) } });
  }
  if (mode === 'merge') for (const s of ['editions', 'boxsets']) for (const r of state[s].values()) if (r.coverImageId && !final[s].has(r.id)) ops.push({ store: 'images', del: r.coverImageId });
  for (const st of obj.data.settings || []) {
    if (SECRET_KEYS.includes(st.key) && !obj.includesApiKeys) continue;
    if (DEVICE_KEYS.includes(st.key)) continue;
    if (mode === 'merge' && settings[st.key] !== undefined && !['tmdbKey', 'omdbKey'].includes(st.key)) continue;
    ops.push({ store: 'settings', put: st });
  }
  for (const m of obj.data.meta || []) ops.push({ store: 'meta', put: m });
  ops.push({ store: 'meta', put: { key: 'seedImported', value: true } });
  await db.write(ops);
  await load();
  await commit([], { reason });
  return { added, updated, kept, deleted };
}

/**
 * Erkennt zwei getrennt angelegte Bestände mit denselben Filmen (z. B. Computer hat beim ersten Start die
 * Startliste selbst importiert): keine gemeinsame ID, aber überwiegend gleiche Titel. Zusammenführen würde
 * dann jeden Film doppelt anlegen – stattdessen sollte einmal ersetzt werden.
 */
export function separateOrigin(obj) {
  const incoming = obj?.data?.works || [];
  if (!incoming.length || !state.works.size) return false;
  if (incoming.some(w => state.works.has(w.id))) return false;
  const key = w => `${(w.sortKey || w.title || '').toLowerCase()}|${w.year || ''}`;
  const local = new Set([...state.works.values()].map(key));
  const same = incoming.filter(w => local.has(key(w))).length;
  return same >= Math.min(incoming.length, state.works.size) * 0.5;
}

export async function restoreSnapshot(id) {
  const snap = await db.get('snapshots', id);
  if (!snap) throw new Error('Schnappschuss nicht gefunden.');
  return restore(snap.data, 'replace');
}

// ---------------------------------------------------------------- CSV / TXT
const csvCell = v => {
  const s = Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Eine Zeile pro physischer Edition (Boxsets einmalig mit enthaltenen Titeln). */
export function collectionCsv(works) {
  const head = ['Titel', 'Originaltitel', 'Jahr', 'Typ', 'Format', 'Edition', 'Editionstypen', 'Staffeln', 'Status', 'Boxset', 'EAN', 'Kaufdatum', 'Kaufpreis', 'Händler', 'Zustand', 'Aufbewahrungsort', 'Genres', 'Regie', 'Filmmusik', 'Laufzeit', 'IMDb', 'Eigene Bewertung', 'Gesehen', 'Kategorie', 'IMDb-ID', 'TMDB-ID', 'Notizen'];
  const rows = [head];
  for (const w of works) {
    const credits = idx.creditsByWork.get(w.id) || [];
    const dir = credits.filter(c => c.job === 'Director').map(c => c.name);
    const comp = credits.filter(c => ['Original Music Composer', 'Music', 'Composer'].includes(c.job)).map(c => c.name);
    const imdb = idx.ratingsByWork.get(w.id)?.imdb?.value;
    const pr = idx.ratingsByWork.get(w.id)?.personal?.value;
    const base = [w.title, w.originalTitle, w.year, WORK_TYPES[w.type]];
    const tail = [w.genres, dir, comp, w.runtime, imdb, pr, w.personal?.watched ? 'ja' : 'nein', w.category, w.imdbId, w.tmdbId, w.notes];
    const eds = idx.editionsByWork.get(w.id) || [];
    if (!eds.length) { rows.push([...base, '', '', '', '', ownership(w.id).label, '', '', '', '', '', '', '', ...tail]); continue; }
    for (const e of eds) {
      const box = e.boxSetId ? state.boxsets.get(e.boxSetId) : null;
      const inv = box ? idx.inventoryByBoxSet.get(box.id) : idx.inventoryByEdition.get(e.id);
      rows.push([...base, formatLabel(e.format), e.label, (e.types || []).map(t => EDITION_TYPES[t]), seasonsLabel(e.seasons), inv?.status === 'ordered' ? 'Bestellt' : 'Im Bestand', box?.title || '', e.ean || box?.ean || '', inv?.purchaseDate, box ? '' : inv?.price, inv?.retailer, inv?.condition, inv?.location, ...tail]);
    }
  }
  return '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n');
}

/** TXT im Format der ursprünglichen Sammlungsliste (Rundreise-fähig). */
export function collectionTxt(works, title = 'Meine Filmsammlung – Blu-ray & 4K UHD') {
  const lines = [title, '', `Stand: ${fmtDate(nowISO())}`, ''];
  const groups = new Map();
  for (const w of works) {
    const isSeries = w.type === 'series' || w.type === 'miniseries';
    const cat = isSeries ? 'Serien & Miniserien' : w.category || 'Ohne Kategorie';
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(w);
  }
  const order = [...groups.keys()].sort((a, b) => (a === 'Serien & Miniserien') - (b === 'Serien & Miniserien'));
  for (const cat of order) {
    lines.push(cat, '');
    for (const w of groups.get(cat).sort((a, b) => (a.sortKey || '').localeCompare(b.sortKey || ''))) {
      const eds = idx.editionsByWork.get(w.id) || [];
      const isSeries = w.type === 'series' || w.type === 'miniseries';
      if (!eds.length) { lines.push(`${w.title}${w.year && !isSeries ? ` (${w.year})` : ''} | ${ownership(w.id).label}`); continue; }
      for (const e of eds) {
        const parts = [FORMATS[e.format]?.label || 'Sonstiges'];
        let label = e.label;
        if (isSeries && e.seasons?.length && !/komplett/i.test(label || '')) {
          lines.push(`${w.title} – ${seasonsLabel(e.seasons).replace(/^Staffeln?/, 'Staffel')} | ${parts.concat(label ? [label] : []).join(', ')}`);
          continue;
        }
        if (isSeries && /komplett/i.test(label || '') && e.seasons?.length) label = `komplett (Staffel ${seasonsLabel(e.seasons).replace(/^Staffeln? /, '')})`;
        else if (/^Komplette Serie$/.test(label || '')) label = 'komplett';
        if (label) parts.push(label);
        else if (e.types?.length) parts.push(e.types.map(t => EDITION_TYPES[t]).join(', '));
        lines.push(`${w.title}${w.year && !isSeries ? ` (${w.year})` : ''} | ${parts.join(', ')}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

export async function exportCsv(works, name = 'sammlung') {
  return saveFile(new Blob([collectionCsv(works)], { type: 'text/csv;charset=utf-8' }), `cinevault-${name}_${dateStamp()}.csv`);
}
export async function exportTxt(works, name = 'sammlung', title) {
  return saveFile(new Blob([collectionTxt(works, title)], { type: 'text/plain;charset=utf-8' }), `cinevault-${name}_${dateStamp()}.txt`);
}

export function backupAgeDays() {
  const last = meta.lastBackupAt;
  return last ? Math.floor((Date.now() - Date.parse(last)) / 864e5) : null;
}
void editionTitle;
