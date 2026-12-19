// غلاف IndexedDB صغير. إن تعذّر IndexedDB (معاينة داخل إطار مقيّد) يعمل من الذاكرة فقط.

const DB_NAME = 'diwan-muamalat';
const VERSION = 1;
export const STORES = ['vault', 'records', 'blobs', 'plain'];

let dbp = null;
let memory = null; // Map لكل مخزن عند غياب IndexedDB

function openDb() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    let req;
    try {
      req = indexedDB.open(DB_NAME, VERSION);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  }).catch((e) => {
    console.warn('IndexedDB غير متاح، العمل من الذاكرة', e);
    memory = Object.fromEntries(STORES.map((s) => [s, new Map()]));
    return null;
  });
  return dbp;
}

export async function isPersistent() {
  await openDb();
  return memory === null;
}

function tx(db, store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const os = t.objectStore(store);
    let result;
    Promise.resolve(fn(os)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export async function get(store, key) {
  const db = await openDb();
  if (!db) return memory[store].get(key);
  return tx(db, store, 'readonly', (os) => wrap(os.get(key)));
}

export async function set(store, key, value) {
  const db = await openDb();
  if (!db) { memory[store].set(key, value); return; }
  return tx(db, store, 'readwrite', (os) => { os.put(value, key); });
}

export async function del(store, key) {
  const db = await openDb();
  if (!db) { memory[store].delete(key); return; }
  return tx(db, store, 'readwrite', (os) => { os.delete(key); });
}

/** كل الأزواج [مفتاح، قيمة] في مخزن. */
export async function entries(store) {
  const db = await openDb();
  if (!db) return [...memory[store].entries()];
  return tx(db, store, 'readonly', async (os) => {
    const [keys, vals] = await Promise.all([wrap(os.getAllKeys()), wrap(os.getAll())]);
    return keys.map((k, i) => [k, vals[i]]);
  });
}

export async function clearAll() {
  const db = await openDb();
  if (!db) { for (const s of STORES) memory[s].clear(); return; }
  for (const s of STORES) await tx(db, s, 'readwrite', (os) => { os.clear(); });
}
