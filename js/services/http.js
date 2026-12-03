// HTTP-Hilfen: Fehlerklassen, Zeitlimit, Ratenbegrenzung
import { sleep } from '../core/util.js';

export class ApiError extends Error {
  constructor(code, message, status) { super(message); this.code = code; this.status = status; }
}

export const isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);

/** Serielle Warteschlange mit Mindestabstand zwischen Anfragen. */
export class RateLimiter {
  constructor(minIntervalMs) { this.min = minIntervalMs; this.last = 0; this.chain = Promise.resolve(); }
  schedule(fn) {
    const run = async () => {
      const wait = this.last + this.min - Date.now();
      if (wait > 0) await sleep(wait);
      this.last = Date.now();
      return fn();
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => {});
    return p;
  }
}

export async function fetchJson(url, { headers = {}, timeout = 15000, service = 'Dienst' } = {}) {
  if (!isOnline()) throw new ApiError('offline', 'Keine Internetverbindung.');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  let res;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json', ...headers }, signal: ctrl.signal, cache: 'no-store' });
  } catch (e) {
    throw new ApiError(e.name === 'AbortError' ? 'timeout' : 'network', e.name === 'AbortError' ? `${service} antwortet nicht (Zeitüberschreitung).` : `${service} ist nicht erreichbar.`);
  } finally { clearTimeout(t); }
  if (res.status === 401 || res.status === 403) throw new ApiError('auth', `${service}: API-Schlüssel ungültig oder nicht berechtigt.`, res.status);
  if (res.status === 404) throw new ApiError('notfound', `${service}: Eintrag nicht gefunden.`, 404);
  if (res.status === 429) {
    const ra = parseInt(res.headers.get('Retry-After') || '2', 10);
    throw Object.assign(new ApiError('ratelimit', `${service}: Anfragelimit erreicht.`, 429), { retryAfter: ra });
  }
  if (!res.ok) throw new ApiError('server', `${service}: Fehler ${res.status}.`, res.status);
  try { return await res.json(); } catch { throw new ApiError('parse', `${service}: Unerwartete Antwort.`); }
}
