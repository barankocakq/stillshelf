// Open Library: titles, authors, covers. Free, no account, no AI.
import { h } from './util.js';
const F = 'fields=title,author_name,first_publish_year,publish_year,publisher,cover_i&limit=8';
const map = d => ({ title: d.title, author: (d.author_name || []).slice(0, 3).join(', '), year: d.first_publish_year || null, publisher: '', cover: d.cover_i || null });
async function json(u) { const r = await fetch(u, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(r.status); return r.json(); }
export async function byIsbn(isbn) {
  const [ed, s] = await Promise.all([json(`https://openlibrary.org/isbn/${isbn}.json`).catch(() => null), json(`https://openlibrary.org/search.json?isbn=${isbn}&${F}`)]);
  const r = s.docs?.[0] && map(s.docs[0]); if (!r && !ed) return null;
  const y = ed?.publish_date?.match(/\d{4}/);
  return { ...(r || { author: '' }), ...(ed?.title && { title: ed.title }), ...(ed?.publishers && { publisher: ed.publishers[0] }), ...(y && { year: +y[0] }), cover: ed?.covers?.find(c => c > 0) || r?.cover };
}
export const byWords = async q => ((await json(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&${F}`)).docs || []).map(map);
export const thumb = id => `https://covers.openlibrary.org/b/id/${id}-M.jpg`;
export async function coverCanvas(id) {
  const r = await fetch(`https://covers.openlibrary.org/b/id/${id}-L.jpg`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(r.status); return imageCanvas(await r.blob());
}
export async function imageCanvas(blob) {
  const i = await createImageBitmap(blob), k = Math.min(1, 520 / i.width), c = h('canvas');
  c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c;
}
