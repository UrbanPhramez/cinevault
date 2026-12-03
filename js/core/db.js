// IndexedDB – Schema, Migrationen und schlanke Promise-API
export const DB_NAME = 'cinevault';
export const DB_VERSION = 1;

/**
 * Store-Definitionen (Entitäten laut Pflichtenheft):
 * works=Work, persons=Person, credits=Credit, editions=Edition, inventory=InventoryItem,
 * collections=Collection (Filmreihe), boxsets=BoxSet, seasons=Season, wishlist=WishlistItem,
 * watchHistory=WatchHistory, ratings=Rating, images=ImageAsset, settings=Settings, meta=SyncMetadata
 */
export const STORES = {
  works: { keyPath: 'id', indexes: [['tmdbKey', 'tmdbKey'], ['imdbId', 'imdbId'], ['updatedAt', 'updatedAt']] },
  persons: { keyPath: 'id', indexes: [['tmdbId', 'tmdbId']] },
  credits: { keyPath: 'id', indexes: [['workId', 'workId'], ['personId', 'personId']] },
  editions: { keyPath: 'id', indexes: [['workId', 'workId'], ['boxSetId', 'boxSetId'], ['ean', 'ean']] },
  inventory: { keyPath: 'id', indexes: [['editionId', 'editionId'], ['boxSetId', 'boxSetId']] },
  collections: { keyPath: 'id', indexes: [['tmdbId', 'tmdbId']] },
  boxsets: { keyPath: 'id', indexes: [] },
  seasons: { keyPath: 'id', indexes: [['workId', 'workId']] },
  wishlist: { keyPath: 'id', indexes: [['workId', 'workId']] },
  watchHistory: { keyPath: 'id', indexes: [['workId', 'workId']] },
  ratings: { keyPath: 'id', indexes: [['workId', 'workId']] },
  images: { keyPath: 'id', indexes: [['ownerId', 'ownerId']] },
  settings: { keyPath: 'key', indexes: [] },
  meta: { keyPath: 'key', indexes: [] },
  snapshots: { keyPath: 'id', indexes: [] },
};

// Strukturmigrationen pro DB-Version. Neue Versionen hier anhängen, niemals bestehende ändern.
const MIGRATIONS = {
  1(db) {
    for (const [name, def] of Object.entries(STORES)) {
      if (db.objectStoreNames.contains(name)) continue;
      const s = db.createObjectStore(name, { keyPath: def.keyPath });
      for (const [idx, path] of def.indexes) s.createIndex(idx, path, { unique: false });
    }
  },
};

let dbPromise = null;

export function openDB(idb = globalThis.indexedDB) {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!idb) { reject(new Error('IndexedDB wird von diesem Browser nicht unterstützt.')); return; }
    const req = idb.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = e => {
      const db = req.result;
      for (let v = e.oldVersion + 1; v <= DB_VERSION; v++) MIGRATIONS[v]?.(db, req.transaction);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); location?.reload?.(); };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Datenbank ist in einem anderen Tab geöffnet. Bitte andere CINEVAULT-Tabs schließen.'));
  });
  return dbPromise;
}

export function resetDBHandle() { dbPromise = null; }

const reqP = req => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
const txDone = tx => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('Transaktion abgebrochen')); });

export async function getAll(store) {
  const db = await openDB();
  return reqP(db.transaction(store).objectStore(store).getAll());
}
export async function get(store, key) {
  const db = await openDB();
  return reqP(db.transaction(store).objectStore(store).get(key));
}
export async function getAllByIndex(store, index, value) {
  const db = await openDB();
  return reqP(db.transaction(store).objectStore(store).index(index).getAll(value));
}

/** Liest mehrere Stores in einer Transaktion. */
export async function loadStores(names) {
  const db = await openDB();
  const tx = db.transaction(names);
  const results = await Promise.all(names.map(n => reqP(tx.objectStore(n).getAll())));
  return Object.fromEntries(names.map((n, i) => [n, results[i]]));
}

/**
 * Atomare Schreiboperationen über mehrere Stores.
 * ops: [{store, put: obj}] | [{store, del: key}] | [{store, clear: true}]
 */
export async function write(ops) {
  if (!ops.length) return;
  const db = await openDB();
  const names = [...new Set(ops.map(o => o.store))];
  const tx = db.transaction(names, 'readwrite');
  for (const op of ops) {
    const s = tx.objectStore(op.store);
    if (op.clear) s.clear();
    else if (op.del !== undefined) s.delete(op.del);
    else if (op.put) s.put(op.put);
  }
  return txDone(tx);
}

export async function put(store, obj) { return write([{ store, put: obj }]); }
export async function del(store, key) { return write([{ store, del: key }]); }

export async function countAll() {
  const db = await openDB();
  const names = Object.keys(STORES);
  const tx = db.transaction(names);
  const counts = await Promise.all(names.map(n => reqP(tx.objectStore(n).count())));
  return Object.fromEntries(names.map((n, i) => [n, counts[i]]));
}
