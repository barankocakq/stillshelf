// PDF.js wrapper: open, draw, read text, and work out a book's details without any AI.
import * as lib from '../vendor/pdfjs/pdf.min.js';
import { h, dialog } from './util.js';
import { t } from './i18n.js';
export const { TextLayer } = lib;
const base = new URL('../vendor/pdfjs/', import.meta.url).href;
lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';

// Fonts, character maps and decoders come packed as JSON so that any static host can serve them.
const packs = {};
const pack = n => packs[n] ??= fetch(base + n).then(r => r.json());
class Packed {
  async fetch({ kind, filename }) {
    const all = await pack({ cMapUrl: 'cmaps.json', standardFontDataUrl: 'fonts.json', wasmUrl: 'wasm.json' }[kind]);
    if (!all[filename]) throw new Error('missing ' + filename);
    const b = atob(all[filename]), u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u;
  }
}
const askPassword = again => new Promise(ok => {
  const i = h('input', { type: 'password', id: 'pdfpw', autocomplete: 'off' }); let v = null;
  const d = dialog(t(again ? 'pwbad' : 'pw'), h('form', { class: 'pw', onsubmit: e => { e.preventDefault(); v = i.value; d.close(); } }, i, h('button', { class: 'main' }, t('ok'))), 'small');
  d.addEventListener('close', () => ok(v)); i.focus();
});
/** @returns {doc, password} */
export async function openPdf(blob, password) {
  const task = lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), password, BinaryDataFactory: Packed, useWorkerFetch: false,
    cMapUrl: base, cMapPacked: true, standardFontDataUrl: base, wasmUrl: base + 'wasm/', isEvalSupported: false, enableXfa: false });
  let used = password;
  task.onPassword = async (cb, why) => { const p = await askPassword(why === 2); if (p == null) task.destroy(); else cb(used = p); };
  return { doc: await task.promise, password: used };
}
export async function pageCanvas(doc, n, width) {
  const page = await doc.getPage(n), v = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: width / v.width });
  const c = h('canvas'); c.width = Math.round(viewport.width); c.height = Math.round(viewport.height);
  await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport, background: '#fff' }).promise;
  page.cleanup(); return c;
}
const isbnOk = s => {
  if (s.length === 13) return /^97[89]/.test(s) && [...s].reduce((a, c, i) => a + +c * (i % 2 ? 3 : 1), 0) % 10 === 0;
  return s.length === 10 && [...s].reduce((a, c, i) => a + (c === 'X' ? 10 : +c) * (10 - i), 0) % 11 === 0;
};
function findIsbn(txt) {
  for (const m of txt.matchAll(/ISBN[^0-9]{0,24}([0-9][0-9\-– ]{8,16}[0-9Xx])/gi)) {
    const d = m[1].replace(/[^0-9Xx]/g, '').toUpperCase();
    for (const n of [13, 10]) if (isbnOk(d.slice(0, n))) return d.slice(0, n);
  }
}
const junk = s => !s || s.trim().length < 4 || /^\W*(anonymous|unknown|unspecified|admin|user|microsoft|untitled|adsız|başlıksız|slide|doi:|pii|layout|book|title)\b|\.(docx?|indd|qxd|pdf|tex|rtf|dvi|p65)$|^[\d\W_]+$/i.test(s.trim());
const tidyName = f => f.replace(/\.pdf$/i, '').replace(/\((z-?lib[^)]*|libgen[^)]*|pdfdrive[^)]*)\)/gi, '').replace(/[_+]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Title, author, year, ISBN and kind, from the file's own data and the text of its first pages. */
export async function readDetails(doc, fileName) {
  const info = (await doc.getMetadata().catch(() => null))?.info || {};
  let text = '', big = '', letters = 0;
  for (let n = 1; n <= Math.min(8, doc.numPages); n++) {
    const items = (await (await doc.getPage(n)).getTextContent()).items.filter(i => i.str);
    const s = items.map(i => i.str + (i.hasEOL ? '\n' : '')).join(''); text += s + '\n'; letters += s.trim().length;
    if (n === 1 && items.length) {
      const size = i => Math.hypot(i.transform[2], i.transform[3]);
      const words = items.filter(i => /\p{L}{2}/u.test(i.str)), top = Math.max(0, ...words.map(size));
      const mid = words.map(size).sort((a, b) => a - b)[words.length >> 1] || 0;
      if (top > mid * 1.18 || words.length < 8) big = words.filter(i => size(i) > top * .93).map(i => i.str.trim()).join(' ').replace(/\s+/g, ' ');
    }
  }
  const pages = doc.numPages, name = tidyName(fileName), short = pages < 60;
  const title = !junk(info.Title) ? info.Title.trim() : big.length > 7 && big.length < 180 ? big : name;
  const y = text.match(/(?:©|\(c\)|copyright|\()\s*((?:19|20)\d{2})\b/i) || name.match(/\b((?:19|20)\d{2})\b/);
  const year = y && +y[1] <= new Date().getFullYear() + 1 ? +y[1] : null;
  const kind = /\b(master|doctoral|ph\.?d\.?|yüksek lisans|doktora)\b[^.\n]{0,30}\b(thesis|dissertation|tezi)\b/i.test(text.slice(0, 5000)) ? 'thesis' : short ? 'article' : 'book';
  return { title, author: junk(info.Author) ? '' : info.Author.trim(), year, isbn: short ? null : findIsbn(text) || null, kind, scanned: letters < 40 };
}
