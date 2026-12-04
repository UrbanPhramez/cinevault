// „KI fragen“: öffnet ChatGPT (oder Claude/Perplexity) mit einer fertig formulierten Frage zur Medienwahl.
// Keine API, keine Kosten in der App – es wird nur ein Link geöffnet. Die Frage wird zusätzlich kopiert,
// falls der Dienst sie nicht automatisch übernimmt.
import { idx, state } from '../core/repo.js';
import { pref } from '../core/prefs.js';
import { ownership } from '../core/status.js';
import { FORMATS, groupOfJob, seasonsLabel, isSeriesType } from '../core/model.js';

export const ASSISTANTS = {
  chatgpt: { name: 'ChatGPT', url: q => `https://chatgpt.com/?q=${q}&hints=search` },
  claude: { name: 'Claude', url: q => `https://claude.ai/new?q=${q}` },
  perplexity: { name: 'Perplexity', url: q => `https://www.perplexity.ai/search?q=${q}` },
};
export const assistant = () => ASSISTANTS[pref('assistant')] || ASSISTANTS.chatgpt;

/** Beschreibung eines Titels aus der eigenen Datenbank. */
export function workInfo(w) {
  const o = ownership(w.id);
  return {
    title: w.title, year: w.year || null, originalTitle: w.originalTitle || null, isTv: isSeriesType(w.type),
    directors: (idx.creditsByWork.get(w.id) || []).filter(c => groupOfJob(c.job) === 'director').map(c => c.name).slice(0, 2),
    owned: o.formats,
  };
}
/** Beschreibung eines Online-Suchtreffers (TMDB), der noch nicht in CINEVAULT ist. */
export function candInfo(c) {
  return { title: c.title, year: c.year || null, originalTitle: c.originalTitle || null, isTv: c.tmdbType === 'tv', directors: [], owned: [] };
}
export const infoOf = workId => { const w = state.works.get(workId); return w ? workInfo(w) : null; };

/** Frage: Welche Fassungen gibt es in Deutschland, wie gut ist die 4K, Empfehlung, EAN. */
export function mediumPrompt(info, { wishFormat = null, seasons = [], ean = '' } = {}) {
  const ident = [
    `„${info.title}“`,
    info.year ? `(${info.year})` : '',
    info.originalTitle && info.originalTitle !== info.title ? `– Originaltitel „${info.originalTitle}“` : '',
    info.directors?.length ? `– Regie: ${info.directors.join(', ')}` : '',
    info.isTv ? (seasons.length ? `– ${seasonsLabel(seasons)}` : '– Serie') : '',
  ].filter(Boolean).join(' ');
  const owned = info.owned?.length ? `Ich besitze den Titel bereits als ${info.owned.map(f => FORMATS[f]?.label || f).join(' und ')}.` : '';
  const wish = wishFormat && FORMATS[wishFormat] && wishFormat !== 'other' ? `Ich tendiere zu ${FORMATS[wishFormat].label}.` : '';
  const eanLine = ean ? `Ich habe die Fassung mit der EAN ${ean} im Blick – welche ist das genau?` : '';
  return [
    `Ich möchte ${info.isTv ? 'die Serie' : 'den Film'} ${ident} als physischen Datenträger in Deutschland kaufen. ${owned} ${wish} ${eanLine}`.replace(/\s+/g, ' ').trim(),
    'Bitte recherchiere aktuell im Web und beantworte kurz:',
    '1. Welche Veröffentlichungen gibt es in Deutschland – DVD, Blu-ray, 4K UHD (inkl. Sondereditionen wie Steelbook oder Mediabook)? Mit Label, Erscheinungsjahr und EAN (Barcode-Nummer), soweit bekannt. Gibt es überhaupt eine Blu-ray bzw. 4K UHD?',
    '2. Wie wird die 4K-UHD-Fassung in Tests bewertet: Bild, HDR/Dolby Vision, echtes 4K-Master oder Hochskalierung, bekannte Probleme (z. B. Filterung, Farben)? Hat die deutsche Tonspur Dolby Atmos/DTS:X oder ist sie schwächer als auf der Blu-ray?',
    '3. Lohnt sich die 4K UHD gegenüber der Blu-ray, oder ist die Blu-ray die bessere Wahl?',
    'Schließe mit einer klaren Empfehlung in einem Satz (4K UHD, Blu-ray oder DVD) und nenne die EAN der empfohlenen Fassung. EANs bitte nur angeben, wenn sie in einer Quelle (z. B. Händler- oder Label-Seite) stehen – keine Nummer raten oder ergänzen. Nenne deine Quellen (z. B. bluray-disc.de, blu-ray.com). Wenn du etwas nicht sicher weißt, sag das.',
  ].join('\n');
}

/** Frage zu einem gescannten Barcode: Was ist das für eine Fassung, und lohnt sie sich? */
export function eanPrompt(ean) {
  return [
    `Welche Film- oder Serienveröffentlichung hat die EAN (Barcode-Nummer) ${ean}? Bitte recherchiere aktuell im Web.`,
    '1. Titel, Jahr, Format (DVD, Blu-ray oder 4K UHD), Edition (z. B. Steelbook, Mediabook), Label und Erscheinungsjahr in Deutschland.',
    '2. Gibt es von diesem Titel in Deutschland eine bessere Fassung? Wie wird die 4K UHD bewertet (echtes 4K oder Hochskalierung, HDR, deutscher Ton) – lohnt sie sich gegenüber der Blu-ray?',
    'Schließe mit einer klaren Empfehlung in einem Satz und nenne deine Quellen. Wenn die Nummer nicht eindeutig zu finden ist, sag das – bitte nichts raten.',
  ].join('\n');
}

export function assistantUrl(prompt) { return assistant().url(encodeURIComponent(prompt)); }

/** Kopiert die Frage (für den Fall, dass sie nicht automatisch übernommen wird). */
export function copyPrompt(prompt) {
  try { navigator.clipboard?.writeText(prompt).catch(() => {}); } catch { /* ohne Zwischenablage */ }
}
