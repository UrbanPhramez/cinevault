// „KI fragen“: öffnet ChatGPT (oder Claude/Perplexity) mit einer fertig formulierten Frage zur Medienwahl.
// Keine API, keine Kosten in der App – es wird nur ein Link geöffnet. Die Frage wird zusätzlich kopiert,
// falls der Dienst sie nicht automatisch übernimmt.
import { idx } from '../core/repo.js';
import { pref } from '../core/prefs.js';
import { ownership } from '../core/status.js';
import { FORMATS, groupOfJob, seasonsLabel, isSeriesType } from '../core/model.js';

export const ASSISTANTS = {
  chatgpt: { name: 'ChatGPT', url: q => `https://chatgpt.com/?q=${q}&hints=search` },
  claude: { name: 'Claude', url: q => `https://claude.ai/new?q=${q}` },
  perplexity: { name: 'Perplexity', url: q => `https://www.perplexity.ai/search?q=${q}` },
};
export const assistant = () => ASSISTANTS[pref('assistant')] || ASSISTANTS.chatgpt;

/** Formuliert die Frage: Welche Fassungen gibt es in Deutschland, wie gut ist die 4K, Empfehlung. */
export function mediumPrompt(w, { wishFormat = null, seasons = [] } = {}) {
  const o = ownership(w.id);
  const dir = (idx.creditsByWork.get(w.id) || []).filter(c => groupOfJob(c.job) === 'director').map(c => c.name).slice(0, 2);
  const isTv = isSeriesType(w.type);
  const ident = [
    `„${w.title}“`,
    w.year ? `(${w.year})` : '',
    w.originalTitle && w.originalTitle !== w.title ? `– Originaltitel „${w.originalTitle}“` : '',
    dir.length ? `– Regie: ${dir.join(', ')}` : '',
    isTv ? (seasons.length ? `– ${seasonsLabel(seasons)}` : '– Serie') : '',
  ].filter(Boolean).join(' ');
  const owned = o.formats.length ? `Ich besitze den Titel bereits als ${o.formats.map(f => FORMATS[f].label).join(' und ')}.` : '';
  const wish = wishFormat ? `Ich tendiere zu ${FORMATS[wishFormat]?.label || wishFormat}.` : '';
  return [
    `Ich möchte ${isTv ? 'die Serie' : 'den Film'} ${ident} als physischen Datenträger in Deutschland kaufen. ${owned} ${wish}`.replace(/\s+/g, ' ').trim(),
    'Bitte recherchiere aktuell im Web und beantworte kurz:',
    '1. Welche Veröffentlichungen gibt es in Deutschland – DVD, Blu-ray, 4K UHD (inkl. Sondereditionen wie Steelbook oder Mediabook)? Mit Label und Erscheinungsjahr, soweit bekannt. Gibt es überhaupt eine Blu-ray bzw. 4K UHD?',
    '2. Wie wird die 4K-UHD-Fassung in Tests bewertet: Bild, HDR/Dolby Vision, echtes 4K-Master oder Hochskalierung, bekannte Probleme (z. B. Filterung, Farben)? Hat die deutsche Tonspur Dolby Atmos/DTS:X oder ist sie schwächer als auf der Blu-ray?',
    '3. Lohnt sich die 4K UHD gegenüber der Blu-ray, oder ist die Blu-ray die bessere Wahl?',
    'Schließe mit einer klaren Empfehlung in einem Satz (4K UHD, Blu-ray oder DVD) und nenne deine Quellen (z. B. bluray-disc.de, blu-ray.com). Wenn du etwas nicht sicher weißt, sag das.',
  ].join('\n');
}

export function assistantUrl(prompt) { return assistant().url(encodeURIComponent(prompt)); }

/** Kopiert die Frage (für den Fall, dass sie nicht automatisch übernommen wird). */
export function copyPrompt(prompt) {
  try { navigator.clipboard?.writeText(prompt).catch(() => {}); } catch { /* ohne Zwischenablage */ }
}
