// Werk manuell anlegen oder Filmdaten bearbeiten – funktioniert vollständig ohne externe API
import { html, on, raw, formData } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, toast, confirmDialog, segmented, bindSegmented } from '../ui/components.js';
import { state, idx, commit, touchWork, deleteWorkOps } from '../core/repo.js';
import { ownership } from '../core/status.js';
import { WORK_TYPES, newWork, newEdition, newInventory, isSeriesType } from '../core/model.js';
import { fold, uid, nowISO, parseNumber, isValidEan, todayISO } from '../core/util.js';
import { formatChoice, editionTypeChoice, bindChipInputs, parseSeasonsText } from './add.js';
import { go } from '../app.js';

const list = s => String(s || '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
const txt = (name, label, value, attrs = '') => html`<div class="field"><label>${label}</label><input class="input" name="${name}" value="${value ?? ''}" ${raw(attrs)}></div>`;

function creditNames(workId, test) {
  return (idx.creditsByWork.get(workId) || []).filter(test).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map(c => c.name).join(', ');
}

export function openWorkEditor({ workId = null, preset = {} } = {}) {
  const ex = workId ? state.works.get(workId) : null;
  const w = ex ? { ...ex } : newWork({ type: preset.type || 'movie', title: preset.title || '' });
  const isNew = !ex;
  const target = preset.target || 'collection';
  const manualCredits = isNew || !w.tmdbId;
  const sheet = openSheet({
    title: isNew ? 'Manuell anlegen' : 'Filmdaten bearbeiten', full: true,
    primary: { label: 'Sichern', onClick: () => save() },
    content: html`<form id="w-form" onsubmit="return false">
      ${!isNew && w.tmdbId ? html`<p class="hint" style="margin-bottom:14px">Hinweis: Diese Daten stammen von TMDB. Beim erneuten Aktualisieren der Metadaten werden geänderte Felder (außer Titel, Notizen und Kategorie) wieder überschrieben.</p>` : ''}
      <div class="t-label" style="margin-bottom:8px">Art</div>
      ${segmented('type', Object.entries(WORK_TYPES).map(([k, v]) => ({ value: k, label: v.replace('Dokumentarfilm', 'Doku') })), w.type)}
      <input type="hidden" name="type" value="${w.type}">
      <div style="margin-top:16px">${txt('title', 'Deutscher Titel *', w.title, 'required autocomplete="off"')}</div>
      <div style="margin-top:14px">${txt('originalTitle', 'Originaltitel', w.originalTitle)}</div>
      <div style="margin-top:14px">${txt('altTitles', 'Alternative Titel (durch Komma getrennt)', (w.altTitles || []).join(', '))}</div>
      <div class="field-row" style="margin-top:14px">${txt('year', 'Erscheinungsjahr', w.year ?? '', 'inputmode="numeric"')}${txt('runtime', 'Laufzeit (Min.)', w.runtime ?? '', 'inputmode="numeric"')}</div>
      <div class="field-row" style="margin-top:14px">${txt('fsk', 'Altersfreigabe', w.fsk ?? '', 'placeholder="FSK 12"')}${txt('countries', 'Produktionsländer', (w.countries || []).join(', '), 'placeholder="US, DE"')}</div>
      <div style="margin-top:14px">${txt('genres', 'Genres (durch Komma getrennt)', (w.genres || []).join(', '))}</div>
      <div style="margin-top:14px">${txt('category', 'Kategorie (eigene Einteilung)', w.category ?? '', 'placeholder="z. B. Historien- & Kriegsfilme"')}</div>
      ${isSeriesType(w.type) || isNew ? html`<div style="margin-top:14px" data-part="seasonCount">${txt('seasonCount', 'Anzahl bekannter Staffeln', w.seasonCount ?? '', 'inputmode="numeric"')}</div>` : ''}
      <div class="field" style="margin-top:14px"><label>Inhaltsangabe</label><textarea class="input" name="overview" rows="4">${w.overview || ''}</textarea></div>
      ${manualCredits ? html`
        <div class="group-title t-label">Mitwirkende</div>
        ${txt('directors', 'Regie', creditNames(w.id, c => c.job === 'Director'))}
        <div style="margin-top:14px">${txt('composers', 'Filmmusik', creditNames(w.id, c => ['Original Music Composer', 'Music', 'Composer'].includes(c.job)))}</div>
        <div style="margin-top:14px">${txt('producers', 'Produktion', creditNames(w.id, c => c.job === 'Producer'))}</div>
        <div style="margin-top:14px">${txt('writers', 'Drehbuch', creditNames(w.id, c => c.job === 'Screenplay' || c.job === 'Writer'))}</div>
        <div class="field" style="margin-top:14px"><label>Besetzung (eine Person pro Zeile, optional „Name als Rolle“)</label><textarea class="input" name="cast" rows="4">${(idx.creditsByWork.get(w.id) || []).filter(c => c.kind === 'cast').sort((a, b) => a.order - b.order).map(c => c.character ? `${c.name} als ${c.character}` : c.name).join('\n')}</textarea></div>` : ''}
      <div class="group-title t-label">Verknüpfungen</div>
      <div class="field-row">${txt('imdbId', 'IMDb-ID', w.imdbId ?? '', 'placeholder="tt0172495"')}${txt('homepage', 'Offizielle Website', w.homepage ?? '', 'inputmode="url"')}</div>
      <div class="field" style="margin-top:14px"><label>Persönliche Notizen</label><textarea class="input" name="notes" rows="3">${w.notes || ''}</textarea></div>
      ${isNew && target !== 'wish' ? html`
        <div class="group-title t-label">Erste Edition</div>
        ${formatChoice('format', 'bluray')}
        <div style="margin-top:12px">${editionTypeChoice([])}</div>
        <div style="margin-top:12px">${txt('label', 'Editionsbezeichnung', '')}</div>
        <div style="margin-top:14px" data-part="seasons">${txt('seasonsText', 'Enthaltene Staffeln (nur Serien, z. B. 1–3)', '')}</div>
        <div class="field-row" style="margin-top:14px">${txt('ean', 'EAN / UPC', preset.ean || '', 'inputmode="numeric"')}${txt('price', 'Kaufpreis (€)', '', 'inputmode="decimal"')}</div>
        <div class="field-row" style="margin-top:14px">${txt('purchaseDate', 'Kaufdatum', todayISO(), 'type="date"')}<div class="field"><label>Status</label><select class="input" name="status"><option value="owned">Im Bestand</option><option value="ordered">Bestellt</option></select></div></div>` : ''}
      ${isNew && target === 'wish' ? html`<div class="group-title t-label">Wunschliste</div>${formatChoice('wishFormat', 'uhd')}` : ''}
      ${!isNew ? html`<button type="button" class="btn btn-danger btn-block" style="margin-top:28px" data-action="delete">${icon('trash', 18)}Werk vollständig löschen</button>` : ''}
    </form>`,
    onMount(el) {
      bindChipInputs(el);
      bindSegmented(el, (name, v) => { el.querySelector(`input[name=${name}]`).value = v; });
      on(el, 'click', '[data-action=delete]', async () => {
        const n = (idx.editionsByWork.get(w.id) || []).length;
        if (!(await confirmDialog({ title: 'Werk löschen?', text: `„${w.title}“ wird mit ${n} Edition(en), Sichtungen und Bewertungen gelöscht. Dies kann nur über ein Backup rückgängig gemacht werden.`, confirm: 'Endgültig löschen', danger: true }))) return;
        await commit(deleteWorkOps(w.id), { reason: 'delete' });
        sheet.close(); toast('Werk gelöscht.'); go('/collection', { replace: true });
      });
    },
  });

  async function save() {
    const d = formData(sheet.el.querySelector('#w-form'));
    const title = d.title.trim();
    if (!title) { toast('Bitte einen Titel eingeben.', { tone: 'warn' }); return false; }
    const year = d.year ? parseInt(d.year, 10) || null : null;
    if (isNew) {
      const dup = [...state.works.values()].find(x => fold(x.title) === fold(title) && (x.year || null) === year);
      if (dup) {
        const ok = await confirmDialog({ title: 'Bereits vorhanden', text: `„${dup.title}${dup.year ? ` (${dup.year})` : ''}“ ist schon gespeichert (${ownership(dup.id).label}). Stattdessen eine weitere Edition hinzufügen?`, confirm: 'Zum vorhandenen Film', cancel: 'Abbrechen' });
        if (ok) { sheet.close(); go(`/work/${dup.id}`); }
        return false;
      }
      if (d.ean && !isValidEan(d.ean)) { toast('Die EAN hat keine gültige Prüfziffer.', { tone: 'warn' }); return false; }
    }
    const next = touchWork({
      ...w, type: d.type, title, originalTitle: d.originalTitle.trim(), altTitles: list(d.altTitles), year,
      runtime: d.runtime ? parseInt(d.runtime, 10) || null : null, fsk: d.fsk.trim() || null,
      countries: list(d.countries).map(c => (c.length === 2 ? c.toUpperCase() : c)), genres: list(d.genres),
      category: d.category.trim() || null, overview: d.overview.trim(),
      seasonCount: d.seasonCount ? parseInt(d.seasonCount, 10) || null : w.seasonCount ?? null,
      imdbId: (d.imdbId.match(/tt\d{5,10}/) || [])[0] || null, homepage: d.homepage.trim() || null, notes: d.notes.trim(),
      titleLocked: true,
      source: w.source || 'manual',
      enrich: isNew ? { status: 'none', candidates: [], updatedAt: null, error: null } : w.enrich,
    });
    const ops = [{ store: 'works', put: next }];
    if (manualCredits && d.directors !== undefined) {
      for (const c of idx.creditsByWork.get(w.id) || []) ops.push({ store: 'credits', del: c.id });
      let i = 0;
      const addPerson = (name, kind, job, character = '') => {
        const key = fold(name);
        let p = [...state.persons.values()].find(x => fold(x.name) === key);
        if (!p) { p = { id: uid('p'), tmdbId: null, name, profilePath: null, createdAt: nowISO(), updatedAt: nowISO(), manual: true }; ops.push({ store: 'persons', put: p }); state.persons.set(p.id, p); }
        ops.push({ store: 'credits', put: { id: `${next.id}|m${i}`, workId: next.id, personId: p.id, name: p.name, kind, job, department: null, character, order: i++ } });
      };
      list(d.directors).forEach(n => addPerson(n, 'crew', 'Director'));
      list(d.composers).forEach(n => addPerson(n, 'crew', 'Original Music Composer'));
      list(d.producers).forEach(n => addPerson(n, 'crew', 'Producer'));
      list(d.writers).forEach(n => addPerson(n, 'crew', 'Screenplay'));
      let castOrder = 0;
      String(d.cast || '').split('\n').map(s => s.trim()).filter(Boolean).forEach(line => {
        const [name, character] = line.split(/\s+als\s+/i);
        addPerson(name.trim(), 'cast', null, (character || '').trim());
        ops[ops.length - 1].put.order = castOrder++;
      });
    }
    if (isNew && target !== 'wish') {
      const ed = newEdition({ workId: next.id, format: d.format, types: d.types || [], label: d.label.trim(), seasons: isSeriesType(next.type) ? parseSeasonsText(d.seasonsText) : [], ean: (d.ean || '').replace(/\D/g, '') });
      ops.push({ store: 'editions', put: ed });
      ops.push({ store: 'inventory', put: newInventory({ editionId: ed.id, status: d.status, price: parseNumber(d.price), purchaseDate: d.purchaseDate }) });
    }
    if (isNew && target === 'wish') {
      ops.push({ store: 'wishlist', put: { id: uid('wl'), workId: next.id, format: d.wishFormat, editionWish: '', priority: 2, targetPrice: null, notes: '', status: 'wanted', seasons: [], createdAt: nowISO(), updatedAt: nowISO() } });
    }
    await commit(ops, { reason: isNew ? 'add' : 'edit' });
    toast(isNew ? `„${title}“ wurde angelegt.` : 'Gespeichert.', { check: true });
    if (isNew) setTimeout(() => go(`/work/${next.id}`), 50);
    return true;
  }
}
