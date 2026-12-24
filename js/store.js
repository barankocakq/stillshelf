// Everything the reader owns stays in this browser: PDFs, covers, notes. Falls back to memory when IndexedDB is refused.
const NAMES = ['books', 'files', 'covers', 'marks'];
let db = null;
export let volatile = false;
const mem = Object.fromEntries(NAMES.map(n => [n, new Map()]));

const connect = () => new Promise((ok, no) => {
  const q = indexedDB.open('stillshelf', 1);
  q.onupgradeneeded = () => {
    for (const n of NAMES) {
      const s = q.result.createObjectStore(n, { keyPath: 'id' });
      if (n === 'marks') s.createIndex('book', 'book');
    }
  };
  q.onsuccess = () => { const d = q.result; d.onclose = () => { if (db === d) db = null, lost = true; }; ok(d); };
  q.onerror = () => no(q.error);
});
let lost = false;
export async function openStore() { try { db = await connect(); } catch { db = null; volatile = true; } }
const once = (name, mode, fn) => new Promise((ok, no) => {
  const tx = db.transaction(name, mode), rq = fn(tx.objectStore(name));
  tx.oncomplete = () => ok(rq && rq.result);
  tx.onerror = tx.onabort = () => no(tx.error || rq?.error || new Error('store'));
});
// Phones drop the connection while the app sleeps in the background; open it again and repeat the step.
const run = async (name, mode, fn) => {
  if (lost) { db = await connect(); lost = false; }
  try { return await once(name, mode, fn); }
  catch (e) { if (e?.name === 'QuotaExceededError' || e?.name === 'DataCloneError') throw e; try { db?.close(); } catch {} db = await connect(); return once(name, mode, fn); }
};
const here = () => db || lost;
// Safari's private tabs refuse files as they are, so there they are kept as plain bytes.
const wrap = async v => v.blob instanceof Blob ? { ...v, blob: { type: v.blob.type, bytes: await v.blob.arrayBuffer() } } : v;
const open = v => v?.blob && !(v.blob instanceof Blob) ? { ...v, blob: new Blob([v.blob.bytes], { type: v.blob.type }) } : v;
export const all = n => here() ? run(n, 'readonly', s => s.getAll()).then(L => L.map(open)) : Promise.resolve([...mem[n].values()]);
export const get = (n, id) => here() ? run(n, 'readonly', s => s.get(id)).then(open) : Promise.resolve(mem[n].get(id));
export const put = (n, v) => here() ? run(n, 'readwrite', s => s.put(v)).catch(async e => { if (!(v.blob instanceof Blob) || e?.name === 'QuotaExceededError') throw e; const w = await wrap(v); return run(n, 'readwrite', s => s.put(w)); }) : Promise.resolve(void mem[n].set(v.id, v));
export const del = (n, id) => here() ? run(n, 'readwrite', s => s.delete(id)) : Promise.resolve(void mem[n].delete(id));
export const marksOf = id => here() ? run('marks', 'readonly', s => s.index('book').getAll(id))
  : Promise.resolve([...mem.marks.values()].filter(m => m.book === id));
export async function removeBook(id) {
  for (const m of await marksOf(id)) await del('marks', m.id);
  for (const n of ['files', 'covers', 'books']) await del(n, id);
}
export const keep = () => navigator.storage?.persist?.().catch(() => false);
