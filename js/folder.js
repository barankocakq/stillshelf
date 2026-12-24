// A living copy of the library in a folder the reader picks (Chrome and Edge on a computer, on the app's own address).
// Put the folder inside OneDrive, Google Drive or Dropbox and that service carries it to the cloud.
import * as store from './store.js';
import { hosted, toast } from './util.js';
import { t } from './i18n.js';
export const canFolder = !hosted && 'showDirectoryPicker' in window;
let dir = null, timer, busy = null, again = false, getBooks = () => [], told = () => {};
export const state = { on: false, asks: false, name: '', at: 0 };

let more = () => ({});
export async function initFolder(books, onChange, extra) {
  if (extra) more = extra; getBooks = books; told = onChange; if (!canFolder) return;
  const r = await store.get('files', '_folder').catch(() => null); if (!r) return;
  dir = r.dir; state.name = dir.name; state.at = r.at || 0;
  const p = await dir.queryPermission({ mode: 'readwrite' }).catch(() => 'denied');
  state.on = p === 'granted'; state.asks = !state.on; told(); if (state.on) changed();
}
export async function pickFolder() {
  try { dir = await window.showDirectoryPicker({ id: 'stillshelf', mode: 'readwrite' }); } catch { return false; }
  state.name = dir.name; state.at = 0; await store.put('files', { id: '_folder', dir, at: 0 }); state.on = true; state.asks = false; await write(); return true;
}
export async function reconnect() { state.on = await dir.requestPermission({ mode: 'readwrite' }).catch(() => '') === 'granted'; state.asks = !state.on; told(); if (state.on) await write(); }
export async function forget() { dir = null; Object.assign(state, { on: false, asks: false, name: '', at: 0 }); await store.del('files', '_folder'); told(); }
/** Call after anything changes; writes a few seconds later. */
export function changed() { if (!state.on) return; clearTimeout(timer); timer = setTimeout(write, 4000); }

const names = async d => { const s = new Set(); for await (const k of d.keys()) s.add(k); return s; };
async function file(d, name, data) { const w = await (await d.getFileHandle(name, { create: true })).createWritable(); await w.write(data); await w.close(); }
async function write() {
  if (busy) { again = true; return busy; } clearTimeout(timer);
  busy = (async () => {
    try {
      const books = getBooks(), pdf = await dir.getDirectoryHandle('pdf', { create: true }), cov = await dir.getDirectoryHandle('covers', { create: true }), had = await names(pdf);
      for (const b of books) {
        if (!had.has(b.id + '.pdf')) { const f = await store.get('files', b.id); if (f) await file(pdf, b.id + '.pdf', f.blob); }
        const c = await store.get('covers', b.id); if (c) { const old = await cov.getFileHandle(b.id + '.jpg').then(h => h.getFile()).catch(() => null); if (old?.size !== c.blob.size) await file(cov, b.id + '.jpg', c.blob); }
      }
      // the list goes last, so it never names a file that is not there yet
      await file(dir, 'library.json', JSON.stringify({ app: 'stillshelf', v: 1, books, marks: await store.all('marks'), ...more() }));
      state.at = Date.now(); await store.put('files', { id: '_folder', dir, at: state.at });
    } catch (e) { console.error(e); state.on = false; state.asks = !!dir; toast(t('folderbad')); }
    busy = null; told(); if (again) { again = false; changed(); }
  })();
  return busy;
}
/** The same map a backup ZIP gives, read from a folder. */
export async function readFolder() {
  let d; try { d = await window.showDirectoryPicker({ id: 'stillshelf', mode: 'read' }); } catch { return null; }
  const out = new Map(), add = async (h, pre) => { for await (const [k, v] of h.entries()) if (v.kind === 'file') out.set(pre + k, () => v.getFile()); };
  await add(d, ''); for (const s of ['pdf', 'covers']) await d.getDirectoryHandle(s).then(h => add(h, s + '/')).catch(() => {});
  return out;
}
