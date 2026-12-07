// Käufe aus JSON übernehmen: Datei wählen, Text einfügen oder (Computer) Datei ins Fenster ziehen → Vorschau → übernehmen.
import { html, render as paint, on, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, toast, notice } from '../ui/components.js';
import { parsePurchaseFile, planPurchases, applyPurchases, PURCHASE_EXAMPLE } from '../services/purchases.js';
import { snapshot } from '../services/backup.js';
import { fmtNumber } from '../core/util.js';

const primaryBtn = el => el.closest('.sheet')?.querySelector('[data-sheet=primary]');

const KIND = {
  update: { label: 'Wird ergänzt', tone: 'ok' },
  box: { label: 'Neues Boxset', tone: 'gold' },
  new: { label: 'Neu in der Sammlung', tone: 'gold' },
  otherFormat: { label: 'Neue Edition', tone: 'gold' },
  extra: { label: 'Zweites Exemplar?', tone: 'warn' },
  complete: { label: 'Wird nachgetragen', tone: 'gold' },
  done: { label: 'Schon übernommen', tone: 'muted' },
};

/** Öffnet den Import; optional direkt mit Dateiinhalt (z. B. nach Ziehen ins Fenster). */
export function openPurchaseImport(text = null, fileName = '') {
  let rows = null, meta = null, applied = false, closeSheet = null;
  const sheet = openSheet({
    title: 'Käufe importieren',
    content: html`<div data-role="body"></div>`,
    primary: { label: 'Übernehmen', onClick: api => apply(api.el) },
    onClose: () => { if (rows && !applied && rows.some(r => r.on && r.kind !== 'done')) toast('Die Käufe wurden NICHT übernommen – dafür in der Vorschau unten auf „Jetzt übernehmen“ tippen.', { tone: 'warn', duration: 8000 }); },
    onMount(el, close) {
      closeSheet = close;
      on(el, 'click', '[data-action=apply]', async () => { if (await apply(el)) closeSheet?.(); });
      draw(el);
      if (text) load(el, text, fileName);
      on(el, 'change', '[data-role=file]', async e => { const f = e.target.files?.[0]; if (f) load(el, await f.text(), f.name); e.target.value = ''; });
      on(el, 'click', '[data-action=paste-go]', () => { const t = el.querySelector('[data-role=paste]').value.trim(); if (t) load(el, t, 'eingefügter Text'); });
      on(el, 'click', '[data-action=again]', () => { rows = null; draw(el); });
      on(el, 'change', '[data-row]', (e, c) => { rows[+c.dataset.row].on = c.checked; updateCount(el); });
      on(el, 'click', '[data-action=all]', (e, b) => { const v = b.dataset.v === '1'; rows.forEach(r => { if (r.kind !== 'done') r.on = v; }); drawPlan(el); });
      on(el, 'click', '[data-action=example]', () => { const t = JSON.stringify(PURCHASE_EXAMPLE, null, 2); el.querySelector('[data-role=paste]').value = t; });
      const drop = el.querySelector('[data-role=drop]');
      if (drop) {
        on(el, 'dragover', '[data-role=drop]', e => { e.preventDefault(); drop.classList.add('over'); });
        on(el, 'dragleave', '[data-role=drop]', () => drop.classList.remove('over'));
        on(el, 'drop', '[data-role=drop]', async e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files?.[0]; if (f) load(el, await f.text(), f.name); });
      }
    },
  });

  function draw(el) {
    paint(el.querySelector('[data-role=body]'), html`
      <p class="t-small t-muted" style="margin-bottom:14px">Schick Claude deine Rechnungen – du bekommst eine JSON-Datei zurück. Die liest du hier ein: Kaufdatum, Preis, Händler, Edition und EAN werden bei den passenden Filmen eingetragen, Boxen werden zu Boxsets, Unbekanntes wird neu angelegt. Vorher siehst du alles in einer Vorschau.</p>
      <div class="drop-zone" data-role="drop">
        ${icon('upload', 26)}
        <div style="margin-top:8px">JSON-Datei hierher ziehen</div>
        <div class="t-caption" style="margin-top:2px">oder</div>
        <label class="btn btn-primary" style="margin-top:10px">${icon('upload', 18)}Datei wählen<input class="sr-only" type="file" accept=".json,application/json,text/plain" data-role="file"></label>
      </div>
      <details style="margin-top:16px"><summary class="link" style="cursor:pointer">JSON-Text einfügen</summary>
        <textarea class="input" data-role="paste" rows="7" style="margin-top:10px;font-family:ui-monospace,Menlo,monospace;font-size:12px" placeholder='{"app":"CINEVAULT","kind":"purchases","purchases":[…]}'></textarea>
        <div class="btn-row" style="margin-top:8px"><button type="button" class="btn btn-sm btn-primary" data-action="paste-go">Prüfen</button><button type="button" class="btn btn-sm btn-ghost" data-action="example">Beispiel einsetzen</button></div>
      </details>`);
    primaryBtn(el)?.setAttribute('disabled', '');
  }

  function load(el, txt, name) {
    const parsed = parsePurchaseFile(txt);
    if (parsed.error) { toast(parsed.error, { tone: 'err', duration: 8000 }); return; }
    if (parsed.errors.length) { toast(parsed.errors.slice(0, 3).join(' '), { tone: 'warn', duration: 8000 }); }
    rows = planPurchases(parsed.purchases);
    meta = { name, source: parsed.source, total: parsed.purchases.length, sum: parsed.purchases.reduce((s, p) => s + (Number.isFinite(p.price) ? p.price : 0), 0) };
    drawPlan(el);
  }

  function drawPlan(el) {
    const groups = ['update', 'complete', 'box', 'new', 'otherFormat', 'extra', 'done'].map(k => ({ k, list: rows.filter(r => r.kind === k) })).filter(g => g.list.length);
    paint(el.querySelector('[data-role=body]'), html`
      ${notice({ tone: 'warn', iconName: 'alert', title: 'Vorschau – noch nichts übernommen', body: 'Prüfe die Zuordnungen und tippe dann unten auf „Jetzt übernehmen“.' })}
      <div class="panel" style="margin:14px 0"><div class="t-small"><strong>${meta.name || 'Datei'}</strong>${meta.source ? html` · ${meta.source}` : ''}</div>
        <div class="t-caption" style="margin-top:4px">${fmtNumber(meta.total)} Käufe · zusammen ${meta.sum.toFixed(2).replace('.', ',')} €</div></div>
      ${rows.some(r => r.kind === 'extra') ? notice({ tone: 'warn', iconName: 'alert', body: 'Manche Titel wurden mehrfach gekauft. Der jüngste Kauf wird deiner vorhandenen Edition zugeordnet; ältere sind als „Zweites Exemplar?“ markiert und nicht angehakt – hake sie an, wenn du beide besitzt.' }) : ''}
      <div class="btn-row" style="margin:12px 0 4px"><button type="button" class="btn btn-sm btn-ghost" data-action="all" data-v="1">Alle anhaken</button><button type="button" class="btn btn-sm btn-ghost" data-action="all" data-v="0">Keine</button><button type="button" class="btn btn-sm btn-ghost" data-action="again">Andere Datei</button></div>
      ${groups.map(g => html`<div class="group-title t-label">${KIND[g.k].label} · ${g.list.length}</div>
        <div class="rows">${g.list.map(r => html`<label class="row row--compact purchase-row" style="align-items:flex-start;cursor:pointer">
          <input type="checkbox" data-row="${rows.indexOf(r)}" ${raw(r.on ? 'checked' : '')} ${raw(r.kind === 'done' ? 'disabled' : '')} style="margin-top:4px;width:20px;height:20px;flex:none">
          <div class="row__main"><div class="row__title" style="white-space:normal">${r.title}</div>
            <div class="row__sub">${r.sub}</div>
            <div class="row__extra" style="white-space:normal">${r.detail}</div></div></label>`)}</div>`)}
      <button type="button" class="btn btn-primary btn-block purchase-apply" data-action="apply">${icon('check', 20)}<span data-role="apply-label">Jetzt übernehmen</span></button>
      <p class="hint" style="text-align:center;margin-top:8px">Vorher wird automatisch eine Sicherheitskopie angelegt.</p>`);
    updateCount(el);
  }

  function updateCount(el) {
    const n = rows ? rows.filter(r => r.on && r.kind !== 'done').length : 0;
    const b = primaryBtn(el);
    if (b) { b.textContent = n ? `Übernehmen (${n})` : 'Übernehmen'; if (n) b.removeAttribute('disabled'); else b.setAttribute('disabled', ''); }
    const big = el.querySelector('[data-action=apply]');
    if (big) { big.querySelector('[data-role=apply-label]').textContent = n ? `${n} ${n === 1 ? 'Kauf' : 'Käufe'} jetzt übernehmen` : 'Nichts ausgewählt'; big.disabled = !n; }
  }

  async function apply(el) {
    if (!rows) return false;
    const sel = rows.filter(r => r.on && r.kind !== 'done');
    if (!sel.length) { toast('Nichts ausgewählt.', { tone: 'warn' }); return false; }
    const b = primaryBtn(el);
    try {
      await snapshot('Vor Käufe-Import');
      const big = el.querySelector('[data-action=apply] [data-role=apply-label]');
      const res = await applyPurchases(rows, (i, total, title) => { if (b) b.textContent = `${i}/${total} …`; if (big) big.textContent = `Übernehme ${i} von ${total} …`; void title; });
      applied = true;
      const parts = [res.updated && `${res.updated} ergänzt`, res.boxes && `${res.boxes} Boxsets angelegt`, res.created && `${res.created} neu`, res.extra && `${res.extra} weitere Exemplare`, res.completed && `${res.completed} nachgetragen`].filter(Boolean);
      toast(`Käufe übernommen: ${parts.join(', ') || 'nichts geändert'}. Eine Sicherheitskopie von vorher liegt unter Daten → Sicherheitskopien.`, { check: true, duration: 8000 });
      return true;
    } catch (e) { toast('Import fehlgeschlagen: ' + e.message, { tone: 'err', duration: 8000 }); return false; }
  }
  return sheet;
}

/** Ziehen einer JSON-Datei irgendwo ins Fenster (Computer): Käufe → Import, Backup → Hinweis auf Daten. */
export function installDropHandler() {
  let depth = 0;
  const over = v => document.documentElement.classList.toggle('file-over', v);
  window.addEventListener('dragenter', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { depth++; over(true); } });
  window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) over(false); });
  window.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
  window.addEventListener('drop', async e => {
    depth = 0; over(false);
    if (e.defaultPrevented) return; // von einer Ablagefläche im Fenster schon verarbeitet
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    if (!/\.json$/i.test(f.name) && f.type !== 'application/json') { toast('Bitte eine JSON-Datei ablegen.', { tone: 'warn' }); return; }
    const text = await f.text();
    let kind = null; try { kind = JSON.parse(text)?.kind; } catch { /* */ }
    if (kind === 'backup') { toast('Das ist ein Backup – bitte unter Mehr → Daten → Backup wiederherstellen einlesen.', { tone: 'info', duration: 7000 }); return; }
    openPurchaseImport(text, f.name);
  });
}
