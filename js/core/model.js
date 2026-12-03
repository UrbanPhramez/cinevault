// Datenmodell: Konstanten und Fabrikfunktionen
import { uid, nowISO, sortKey } from './util.js';

export const FORMATS = {
  uhd: { label: '4K UHD', short: '4K', order: 0 },
  bluray: { label: 'Blu-ray', short: 'BD', order: 1 },
  dvd: { label: 'DVD', short: 'DVD', order: 2 },
  other: { label: 'Sonstiges', short: 'Sonst.', order: 3 },
};
export const formatLabel = f => FORMATS[f]?.label || 'Unbekannt';

export const WORK_TYPES = {
  movie: 'Spielfilm',
  series: 'Serie',
  miniseries: 'Miniserie',
  documentary: 'Dokumentarfilm',
};
export const isSeriesType = t => t === 'series' || t === 'miniseries';

export const EDITION_TYPES = {
  standard: 'Standard Edition',
  steelbook: 'Steelbook',
  mediabook: 'Mediabook',
  collectors: "Collector's Edition",
  limited: 'Limited Edition',
  special: 'Special Edition',
  extended: 'Extended Edition',
  directors: "Director's Cut",
  theatrical: 'Kinofassung',
  altcut: 'Alternative Schnittfassung',
  complete: 'Komplettbox',
};

export const UPGRADE_STATUS = {
  wanted: 'Upgrade gewünscht',
  not_wanted: 'Kein Upgrade gewünscht',
  ordered: 'Upgrade bestellt',
  done: 'Upgrade abgeschlossen',
};
export const UHD_AVAILABILITY = {
  unknown: '4K-Verfügbarkeit unbekannt',
  confirmed: '4K-Edition manuell bestätigt',
};

export const CONDITIONS = ['Neu / versiegelt', 'Sehr gut', 'Gut', 'Gebrauchsspuren', 'Beschädigt'];

export const CREW_JOBS = {
  // Funktion → Anzeigename (Reihenfolge = Anzeige-Priorität)
  Director: 'Regie',
  'Original Music Composer': 'Filmmusik',
  Music: 'Filmmusik',
  Composer: 'Filmmusik',
  Screenplay: 'Drehbuch',
  Writer: 'Drehbuch',
  Story: 'Story',
  Novel: 'Romanvorlage',
  Teleplay: 'Drehbuch',
  Creator: 'Idee / Serienschöpfer',
  Producer: 'Produktion',
  'Executive Producer': 'Executive Producer',
  'Director of Photography': 'Kamera',
  Editor: 'Schnitt',
};
export const CREW_GROUPS = [
  { key: 'director', label: 'Regie', jobs: ['Director'] },
  { key: 'composer', label: 'Filmmusik', jobs: ['Original Music Composer', 'Music', 'Composer'] },
  { key: 'writer', label: 'Drehbuch', jobs: ['Screenplay', 'Writer', 'Teleplay', 'Story', 'Novel', 'Creator'] },
  { key: 'producer', label: 'Produktion', jobs: ['Producer'] },
  { key: 'exec', label: 'Executive Producer', jobs: ['Executive Producer'] },
  { key: 'camera', label: 'Kamera', jobs: ['Director of Photography'] },
  { key: 'editor', label: 'Schnitt', jobs: ['Editor'] },
];
export const groupOfJob = job => CREW_GROUPS.find(g => g.jobs.includes(job))?.key || null;

export function newWork(fields = {}) {
  const t = nowISO();
  const w = {
    id: uid('w'),
    type: 'movie',
    title: '',
    originalTitle: '',
    altTitles: [],
    year: null,
    releaseDate: null,
    countries: [],
    originalLanguage: null,
    genres: [],
    runtime: null,
    fsk: null,
    overview: '',
    keywords: [],
    companies: [],
    homepage: null,
    tmdbId: null,
    tmdbType: null,
    tmdbKey: null,
    imdbId: null,
    posterPath: null,
    backdropPath: null,
    trailers: [],
    seasonCount: null,
    episodeCount: null,
    category: null,
    notes: '',
    personal: { watched: false, lastWatched: null, favorite: false, rewatch: false, review: '' },
    upgrade: { status: null, availability: 'unknown', note: '' },
    enrich: { status: 'none', candidates: [], updatedAt: null, error: null },
    source: 'manual',
    createdAt: t,
    updatedAt: t,
    ...fields,
  };
  w.sortKey = sortKey(w.title);
  if (w.tmdbId && w.tmdbType) w.tmdbKey = `${w.tmdbType}:${w.tmdbId}`;
  return w;
}

export function newEdition(fields = {}) {
  const t = nowISO();
  return {
    id: uid('e'),
    workId: null,
    boxSetId: null,
    format: 'bluray',
    label: '',
    types: [],
    seasons: [],
    ean: '',
    manufacturer: '',
    studio: '',
    releaseDate: '',
    region: '',
    discs: null,
    resolution: '',
    hdr10: false,
    hdr10plus: false,
    dolbyVision: false,
    aspectRatio: '',
    audioFormats: '',
    atmos: false,
    dtsx: false,
    audioTracks: '',
    subtitles: '',
    bonus: '',
    notes: '',
    coverImageId: null,
    createdAt: t,
    updatedAt: t,
    ...fields,
  };
}

export function newInventory(fields = {}) {
  const t = nowISO();
  return {
    id: uid('i'),
    editionId: null,
    boxSetId: null,
    status: 'owned', // owned | ordered
    purchaseDate: '',
    price: null,
    retailer: '',
    condition: '',
    location: '',
    notes: '',
    createdAt: t,
    updatedAt: t,
    ...fields,
  };
}

export function editionTitle(ed) {
  if (ed.label) return ed.label;
  const types = (ed.types || []).filter(t => t !== 'standard').map(t => EDITION_TYPES[t]);
  return types.length ? types.join(' · ') : 'Standard Edition';
}

export function seasonsLabel(nums = []) {
  if (!nums.length) return '';
  const s = [...nums].sort((a, b) => a - b);
  const ranges = [];
  let start = s[0], prev = s[0];
  for (let i = 1; i <= s.length; i++) {
    if (s[i] === prev + 1) { prev = s[i]; continue; }
    ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
    start = prev = s[i];
  }
  return (s.length === 1 ? 'Staffel ' : 'Staffeln ') + ranges.join(', ');
}
