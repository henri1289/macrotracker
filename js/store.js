// Alles staat in IndexedDB op dit toestel; in het geheugen houden we een kopie om snel te tekenen.
const STORES = { entries: 'id', products: 'code', templates: 'id', settings: 'key' };
export const state = { entries: new Map(), products: new Map(), templates: new Map(), settings: new Map() };

let db;
function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('macrotracker', 1);
    req.onupgradeneeded = () => {
      for (const [name, keyPath] of Object.entries(STORES)) req.result.createObjectStore(name, { keyPath });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function init() {
  db = await open();
  db.onversionchange = () => db.close();
  await reload();
  navigator.storage?.persist?.().catch(() => {});
}

export async function reload() {
  const tx = db.transaction(Object.keys(STORES));
  await Promise.all(Object.entries(STORES).map(([name, key]) => new Promise((resolve, reject) => {
    const req = tx.objectStore(name).getAll();
    req.onsuccess = () => { state[name] = new Map(req.result.map((x) => [x[key], x])); resolve(); };
    req.onerror = () => reject(req.error);
  })));
}

/** Schrijft alles in één transactie: { put: { entries: [...] }, del: { entries: [id] } }. */
export function write({ put = {}, del = {} }) {
  return new Promise((resolve, reject) => {
    const names = [...new Set([...Object.keys(put), ...Object.keys(del)])];
    const tx = db.transaction(names, 'readwrite');
    for (const [n, rows] of Object.entries(put)) for (const r of rows) tx.objectStore(n).put(r);
    for (const [n, keys] of Object.entries(del)) for (const k of keys) tx.objectStore(n).delete(k);
    tx.oncomplete = () => {
      for (const [n, rows] of Object.entries(put)) for (const r of rows) state[n].set(r[STORES[n]], r);
      for (const [n, keys] of Object.entries(del)) for (const k of keys) state[n].delete(k);
      resolve();
    };
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Opslaan mislukt'));
  });
}

export const goals = () => state.settings.get('goals')?.value ?? null;
export const setGoals = (value) => write({ put: { settings: [{ key: 'goals', value }] } });
export const colors = () => state.settings.get('colors')?.value ?? null;
export const setColors = (value) => write({ put: { settings: [{ key: 'colors', value }] } });
export const profile = () => state.settings.get('profile')?.value ?? null;
export const setProfile = (value) => write({ put: { settings: [{ key: 'profile', value }] } });
export const entriesOn = (date) =>
  [...state.entries.values()].filter((e) => e.date === date).sort((a, b) => a.ts - b.ts);
