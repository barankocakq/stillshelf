// Adding books, their covers, and the backup file.
import * as store from './store.js';
import { openPdf, pageCanvas, readDetails } from './pdf.js';
import { readCover } from './look.js';
import { byIsbn, coverCanvas } from './online.js';
import { zip, unzip } from './zip.js';
import { uid, toast, hosted, pref, saveFile, h, wait } from './util.js';
import { t } from './i18n.js';
import { changed } from './folder.js';
import { shelves, loadShelves, askShelf, ensure } from './shelves.js';

export let books = [];
export const load = async () => { books = await store.all('books'); await loadShelves(books); };
const toJpeg = (c, q = .86) => new Promise(ok => c.toBlob(ok, 'image/jpeg', q));
const urls = new Map();
export async function coverUrl(id) {
  if (!urls.has(id)) urls.set(id, store.get('covers', id).then(r => r ? URL.createObjectURL(r.blob) : ''));
  return urls.get(id);
}
export async function setCover(b, canvas, from) {
  const L = readCover(canvas, b.title), old = b.look;
  b.look = old?.locked ? { ...L, bg: old.bg, style: old.style, locked: true } : L; b.coverFrom = from; b.aspect = canvas.height / canvas.width;
  await store.put('covers', { id: b.id, blob: await toJpeg(canvas) });
  const u = await urls.get(b.id); if (u) URL.revokeObjectURL(u); urls.delete(b.id);
}
export const save = b => store.put('books', b).then(changed);
export async function remove(b) { await store.removeBook(b.id); books = books.filter(x => x !== b); changed(); }

async function fingerprint(f) {
  const part = await f.slice(0, 65536).arrayBuffer();
  if (!crypto.subtle) return f.size + ':' + f.name;
  return f.size + ':' + [...new Uint8Array(await crypto.subtle.digest('SHA-1', part))].map(x => x.toString(16).padStart(2, '0')).join('');
}
export async function addFiles(list, onAdd, start) {
  const files = [...list].filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf'); let n = 0;
  if (!files.length) return toast(t('notpdf'));
  const place = await askShelf(files.map(f => ({ name: f.name })), { start: start || pref.get('lastshelf', '') }); if (!place) return;
  const used = place.find(Boolean); if (used) { pref.set('lastshelf', used); pref.set('group', 'topic'); }
  store.keep();
  for (const [i, f] of files.entries()) {
    toast(t('adding', i + 1, files.length), true); let doc;
    try {
      const mark = await fingerprint(f), twin = books.find(b => b.mark === mark);
      if (twin) { toast(t('dup', twin.title)); await wait(files.length > 1 ? 700 : 1600); continue; }
      const o = await openPdf(f); doc = o.doc;
      const d = await readDetails(doc, f.name), v = (await doc.getPage(1)).getViewport({ scale: 1 });
      const b = { id: uid('b'), mark, file: f.name, size: f.size, pages: doc.numPages, pw: Math.round(v.width), ph: Math.round(v.height), title: d.title, author: d.author, year: d.year, publisher: '', topic: place[i], isbn: d.isbn, kind: d.kind, scanned: d.scanned, status: 'unread', page: 1, added: Date.now(), opened: 0, bookmarks: [], ...(o.password && { password: o.password }) };
      await setCover(b, await pageCanvas(doc, 1, 480), 'page');
      await store.put('files', { id: b.id, blob: new Blob([f], { type: 'application/pdf' }) });
      await save(b); books.push(b); n++; onAdd(b);
      if (b.isbn && !hosted && pref.get('online', true)) complete(b).then(ch => ch && onAdd(b)).catch(() => {});
    } catch (e) {
      console.error(e); toast(/quota/i.test(e?.name || '') ? t('full') : t('bad', f.name)); await wait(1800);
    } finally { doc?.loadingTask?.destroy(); }
  }
  if (n) toast(t('added', n));
}
async function complete(b) {
  const r = await byIsbn(b.isbn); if (!r) return false;
  for (const k of ['title', 'author', 'year', 'publisher']) if (r[k]) b[k] = r[k];
  if (r.cover && b.look.plain) try { await setCover(b, await coverCanvas(r.cover), 'net'); } catch {}
  await save(b); return true;
}

/** Put books on a shelf ('' = none). */
export async function moveTo(list, name) { if (name) ensure(name); for (const b of list) { b.topic = name; await save(b); } }
/** Ask once for every book that has no shelf yet. */
export async function placeLoose(done) {
  const L = books.filter(b => !b.topic), p = await askShelf(L.map(b => ({ name: b.title, book: b })), { start: pref.get('lastshelf', ''), adding: false }); if (!p) return;
  for (const [i, b] of L.entries()) await moveTo([b], p[i]); done();
}
export async function backup() {
  toast(t('backing'), true);
  const files = [], marks = await store.all('marks');
  files.push({ name: 'library.json', data: JSON.stringify({ app: 'stillshelf', v: 1, books, marks, shelves }) });
  for (const b of books) {
    const f = await store.get('files', b.id), c = await store.get('covers', b.id);
    if (f) files.push({ name: `pdf/${b.id}.pdf`, data: f.blob }); if (c) files.push({ name: `covers/${b.id}.jpg`, data: c.blob });
  }
  const z = await zip(files); toast('');
  const d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');
  if (await saveFile(`Stillshelf ${day}.zip`, z)) pref.set('backed', { at: Date.now(), n: books.length });
}
/** From a backup ZIP, or from the map a backup folder gives. */
export async function restore(from) {
  let z, data;
  try { z = from instanceof Map ? from : await unzip(from); data = JSON.parse(await (await z.get('library.json')()).text()); if (data.app !== 'stillshelf' || !Array.isArray(data.books)) throw 0; }
  catch { return toast(t('badzip')); }
  let n = 0;
  for (const b of data.books) {
    if (books.some(x => x.mark === b.mark) || !z.has(`pdf/${b.id}.pdf`)) continue;
    toast(t('adding', ++n, data.books.length), true);
    try {
      await store.put('files', { id: b.id, blob: new Blob([await z.get(`pdf/${b.id}.pdf`)()], { type: 'application/pdf' }) });
      if (z.has(`covers/${b.id}.jpg`)) await store.put('covers', { id: b.id, blob: new Blob([await z.get(`covers/${b.id}.jpg`)()], { type: 'image/jpeg' }) });
      for (const m of data.marks.filter(m => m.book === b.id)) await store.put('marks', m);
      await save(b); books.push(b);
    } catch (e) { console.error(e); return toast(t('full')); }
  }
  await loadShelves(books, Array.isArray(data.shelves) ? data.shelves : []);
  toast(t('restored', n));
}
