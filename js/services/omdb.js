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

/** Liefert {value, votes} oder {value:null} wenn OMDb keine Bewertung kennt. */
export async function imdbRatingById(imdbId) {
  const r = await call({ i: imdbId });
  const value = r.imdbRating && r.imdbRating !== 'N/A' ? parseFloat(r.imdbRating) : null;
  const votes = r.imdbVotes && r.imdbVotes !== 'N/A' ? parseInt(r.imdbVotes.replace(/[^\d]/g, ''), 10) : null;
  return { value, votes };
}
