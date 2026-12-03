// Backup, Export, Wiederherstellung. Lokale Browserdaten sind KEIN dauerhaftes Backup –
// deshalb lassen sich alle persönlichen Daten jederzeit als Datei sichern (z. B. in iCloud Drive).
import * as db from '../core/db.js';
import { state, idx, settings, meta, commit, load, setMeta, USER_STORES } from '../core/repo.js';
import { APP_VERSION, nowISO, dateStamp, download, fmtDate, uid } from '../core/util.js';
import { FORMATS, WORK_TYPES, editionTitle, seasonsLabel, EDITION_TYPES, formatLabel } from '../core/model.js';
import { ownership } from '../core/status.js';
import { blobToDataUrl, dataUrlToBlob } from './images.js';

export const BACKUP_FORMAT = 1;
const SECRET_KEYS = ['tmdbKey', 'omdbKey'];
const VOLATILE_SETTINGS = ['omdbUsage'];

export async function buildBackup({ includeImages = true, includeKeys = false } = {}) {
  const data = {};
  for (const s of USER_STORES) data[s] = [...state[s].values()];
  data.settings = Object.entries(settings)
    .filter(([k]) => !VOLATILE_SETTINGS.includes(k) && (includeKeys || !SECRET_KEYS.includes(k)))
    .map(([key, value]) => ({ key, value }));
  data.meta = Object.entries(meta).filter(([k]) => ['importReview', 'seedImported'].includes(k)).map(([key, value]) => ({ key, value }));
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
export async function restore(obj, mode = 'merge') {
  const v = validateBackup(obj);
  if (!v.ok) throw new Error(v.errors.join(' '));
  await snapshot(mode === 'replace' ? 'Vor Wiederherstellung (ersetzen)' : 'Vor Wiederherstellung (zusammenführen)');
  const ops = [];
  if (mode === 'replace') {
    for (const s of [...USER_STORES, 'images']) ops.push({ store: s, clear: true });
  }
  let added = 0, updated = 0, kept = 0;
  for (const s of USER_STORES) {
    for (const rec of obj.data[s] || []) {
      const cur = mode === 'merge' ? state[s].get(rec.id) : null;
      if (cur) {
        const newer = (rec.updatedAt || rec.createdAt || '') > (cur.updatedAt || cur.createdAt || '');
        if (newer) { ops.push({ store: s, put: rec }); updated++; } else kept++;
      } else { ops.push({ store: s, put: rec }); added++; }
    }
  }
  for (const img of obj.data.images || []) {
    if (!img.dataUrl) continue;
    const { dataUrl, ...rest } = img;
    ops.push({ store: 'images', put: { ...rest, blob: await dataUrlToBlob(dataUrl) } });
  }
  for (const st of obj.data.settings || []) {
    if (SECRET_KEYS.includes(st.key) && !obj.includesApiKeys) continue;
    if (mode === 'merge' && settings[st.key] !== undefined && !['tmdbKey', 'omdbKey'].includes(st.key)) continue;
    ops.push({ store: 'settings', put: st });
  }
  for (const m of obj.data.meta || []) ops.push({ store: 'meta', put: m });
  ops.push({ store: 'meta', put: { key: 'seedImported', value: true } });
  await db.write(ops);
  await load();
  await commit([], { reason: 'restore' });
  return { added, updated, kept };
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
