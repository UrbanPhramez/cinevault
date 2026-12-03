// Externe Links: Shop-Suchen (ohne Preise/APIs) und Wikipedia (über Wikidata-Kennung)
import { settings } from '../core/repo.js';
import { FORMATS, seasonsLabel } from '../core/model.js';

/** Such-Vorlagen der Shops – {q} wird durch den Suchbegriff ersetzt. In den Einstellungen anpassbar. */
export const DEFAULT_SHOPS = [
  { key: 'medimops', name: 'medimops', url: 'https://www.medimops.de/produkte-C0/?fcIsSearch=1&searchparam={q}' },
  { key: 'amazon', name: 'Amazon', url: 'https://www.amazon.de/s?k={q}&i=dvd' },
  { key: 'mediamarkt', name: 'MediaMarkt', url: 'https://www.mediamarkt.de/de/search.html?query={q}' },
  { key: 'saturn', name: 'Saturn', url: 'https://www.saturn.de/de/search.html?query={q}' },
];

export function shops() {
  const custom = settings.shopTemplates || {};
  return DEFAULT_SHOPS.map(s => ({ ...s, url: custom[s.key] || s.url, enabled: (settings.shopsDisabled || []).indexOf(s.key) === -1 }));
}

const FORMAT_QUERY = { uhd: '4K UHD', bluray: 'Blu-ray', dvd: 'DVD', other: '' };

/** Suchbegriff: deutscher Titel + Staffeln + Format + Editionswunsch (z. B. „Interstellar 4K UHD Steelbook“) */
export function shopQuery({ title, format, editionWish = '', seasons = [] }) {
  return [title, seasons?.length ? seasonsLabel(seasons) : '', FORMAT_QUERY[format] ?? '', editionWish || ''].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

export function shopLinks(item) {
  const q = encodeURIComponent(shopQuery(item));
  return shops().filter(s => s.enabled).map(s => ({ key: s.key, name: s.name, url: s.url.replace('{q}', q) }));
}

export function formatQueryLabel(f) { return FORMATS[f]?.label || ''; }

/**
 * Wikipedia-Link: mit Wikidata-Kennung exakt (deutscher Artikel, sonst englischer),
 * ohne Kennung als Wikipedia-Suche nach dem Namen.
 */
export function wikipediaUrl({ wikidataId, name, hint = '' }) {
  if (wikidataId) return `https://www.wikidata.org/wiki/Special:GoToLinkedPage?site=dewiki,enwiki&itemid=${encodeURIComponent(wikidataId)}`;
  const q = [name, hint].filter(Boolean).join(' ');
  return `https://de.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}&title=Spezial:Suche&go=Artikel`;
}
