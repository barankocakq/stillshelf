// Everything the reader owns stays in this browser: PDFs, covers, notes. Falls back to memory when IndexedDB is refused.
const NAMES = ['books', 'files', 'covers', 'marks'];
let db = null;
export let volatile = false;
const mem = Object.fromEntries(NAMES.map(n => [n, new Map()]));

export async function openStore() {
  try {
    db = await new Promise((ok, no) => {
      const q = indexedDB.open('stillshelf', 1);
      q.onupgradeneeded = () => {
        for (const n of NAMES) {
          const s = q.result.createObjectStore(n, { keyPath: 'id' });
          if (n === 'marks') s.createIndex('book', 'book');
        }
      };
      q.onsuccess = () => ok(q.result);
      q.onerror = () => no(q.error);
    });
  } catch { db = null; volatile = true; }
}
const run = (name, mode, fn) => new Promise((ok, no) => {
  const tx = db.transaction(name, mode), rq = fn(tx.objectStore(name));
  tx.oncomplete = () => ok(rq && rq.result);
  tx.onerror = tx.onabort = () => no(tx.error);
});
export const all = n => db ? run(n, 'readonly', s => s.getAll()) : Promise.resolve([...mem[n].values()]);
export const get = (n, id) => db ? run(n, 'readonly', s => s.get(id)) : Promise.resolve(mem[n].get(id));
export const put = (n, v) => db ? run(n, 'readwrite', s => s.put(v)) : Promise.resolve(void mem[n].set(v.id, v));
export const del = (n, id) => db ? run(n, 'readwrite', s => s.delete(id)) : Promise.resolve(void mem[n].delete(id));
export const marksOf = id => db ? run('marks', 'readonly', s => s.index('book').getAll(id))
  : Promise.resolve([...mem.marks.values()].filter(m => m.book === id));
export async function removeBook(id) {
  for (const m of await marksOf(id)) await del('marks', m.id);
  for (const n of ['files', 'covers', 'books']) await del(n, id);
}
export const keep = () => navigator.storage?.persist?.().catch(() => false);
