// OMDb – echte IMDb-Bewertungen (kostenloser Schlüssel: 1.000 Anfragen/Tag).
// Tageszähler verhindert Überschreitung; bei erreichtem Limit werden keine Anfragen mehr gesendet.
import { fetchJson, RateLimiter, ApiError } from './http.js';
import { pref } from '../core/prefs.js';
import { settings, setSetting } from '../core/repo.js';
import { todayISO } from '../core/util.js';

const limiter = new RateLimiter(1100);
export const hasKey = () => !!String(pref('omdbKey') || '').trim();

export function quota() {
  const u = settings.omdbUsage;
  const used = u && u.date === todayISO() ? u.count : 0;
  const limit = Number(pref('omdbDailyLimit')) || 900;
  const blocked = u && u.date === todayISO() && u.blocked;
  return { used, limit, remaining: blocked ? 0 : Math.max(0, limit - used), blocked: !!blocked };
}
async function countRequest(blocked = false) {
  const q = quota();
  await setSetting('omdbUsage', { date: todayISO(), count: q.used + 1, blocked: blocked || q.blocked }, { silent: true });
}

async function call(params, key) {
  const k = String(key ?? pref('omdbKey') ?? '').trim();
  if (!k) throw new ApiError('nokey', 'Kein OMDb-API-Schlüssel hinterlegt.');
  if (quota().remaining <= 0) throw new ApiError('limit', 'Tageslimit für OMDb erreicht. Weitere Bewertungen werden morgen abgerufen.');
  const u = new URL('https://www.omdbapi.com/');
  u.searchParams.set('apikey', k);
  for (const [p, v] of Object.entries(params)) u.searchParams.set(p, v);
  const r = await limiter.schedule(() => fetchJson(u.toString(), { service: 'OMDb' }));
  if (r.Response === 'False') {
    if (/limit/i.test(r.Error || '')) { await countRequest(true); throw new ApiError('limit', 'OMDb meldet: Tageslimit erreicht.'); }
    await countRequest();
    if (/invalid api key|no api key/i.test(r.Error || '')) throw new ApiError('auth', 'OMDb: API-Schlüssel ungültig.');
    if (/not found/i.test(r.Error || '')) throw new ApiError('notfound', 'OMDb: Titel nicht gefunden.');
    throw new ApiError('server', 'OMDb: ' + (r.Error || 'Unbekannter Fehler'));
  }
  await countRequest();
  return r;
}

export async function testKey(key) {
  const r = await call({ i: 'tt0111161' }, key);
  return r.Title ? true : false;
}

const num = v => (v == null || v === 'N/A' || v === '' ? null : v);

/**
 * Alle Bewertungen aus EINER Anfrage (IMDb-ID aus TMDB = eindeutige Zuordnung):
 * imdb {value 0–10, votes}, rt {value 0–100 %}, metacritic {value 0–100}. Fehlt eine Angabe, ist value null.
 */
export async function ratingsById(imdbId) {
  const r = await call({ i: imdbId });
  const list = Array.isArray(r.Ratings) ? r.Ratings : [];
  const src = name => list.find(x => x.Source === name)?.Value;
  const imdbValue = num(r.imdbRating) ?? (src('Internet Movie Database') || '').split('/')[0];
  const rt = num(src('Rotten Tomatoes'));
  const mc = num(r.Metascore) ?? (num(src('Metacritic')) || '').split('/')[0];
  return {
    type: r.Type || null,
    imdb: { value: num(imdbValue) != null ? parseFloat(imdbValue) : null, votes: num(r.imdbVotes) != null ? parseInt(String(r.imdbVotes).replace(/[^\d]/g, ''), 10) : null },
    rt: { value: rt != null ? parseInt(rt, 10) : null },
    metacritic: { value: num(mc) != null ? parseInt(mc, 10) : null },
  };
}

/** Kompatibel zu älteren Aufrufen: nur IMDb. */
export async function imdbRatingById(imdbId) {
  return (await ratingsById(imdbId)).imdb;
}
