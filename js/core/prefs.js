// Einstellungen mit Standardwerten
import { settings, setSetting } from './repo.js';

export const DEFAULTS = {
  theme: 'dark',            // dark | light | system
  coverSize: 'm',           // s | m | l
  collectionView: 'grid',   // grid | compact | detailed
  sortBy: 'title',
  sortDir: 'asc',
  motion: 'system',         // system | on | off
  omdbDailyLimit: 900,      // bewusst unter dem kostenlosen Limit von 1.000/Tag
  backupReminderDays: 14,
  prefetchImages: true,
  ratingMaxAgeDays: 30,
  tmdbKey: '',
  omdbKey: '',
  assistant: 'chatgpt',
  wishlistView: 'detailed', // grid | compact | detailed
  wishlistSort: 'priority',
  coverSource: 'own',       // own = eigenes Coverfoto bevorzugen | tmdb = TMDB-Poster bevorzugen     // chatgpt | claude | perplexity – für „KI fragen“
};

export const pref = key => (settings[key] !== undefined ? settings[key] : DEFAULTS[key]);
export const setPref = (key, value, opts) => setSetting(key, value, opts);
