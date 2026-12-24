// Highlights, underlines, strike-throughs, notes and pen strokes. Positions are fractions of the page, so they fit any zoom.
import * as store from './store.js';
import { h, uid, popover, closePop, ibtn, copyText, saveFile, icon } from './util.js';
import { t } from './i18n.js';
import { changed } from './folder.js';
export const COLORS = { yellow: '#ffd84a', green: '#8fdc7a', pink: '#ff9bb8', blue: '#8cc6ff' };
export const INKS = { yellow: '#c98a00', green: '#1f8a4c', pink: '#d6336c', blue: '#1c4fc4' };
const NS = 'http://www.w3.org/2000/svg';

export class Marks {
  constructor(book, list, repaint) { this.book = book; this.list = list; this.repaint = repaint; this.done = []; this.undone = []; }
  of(page) { return this.list.filter(m => m.page === page); }
  async _set(m, now) {           // now = the mark's next state, or null when it goes away
    this.list = this.list.filter(x => x.id !== m.id); if (now) this.list.push(now);
    this.repaint(m.page); await (now ? store.put('marks', now) : store.del('marks', m.id)).then(changed).catch(console.error);
  }
  step(changes) { this.done.push(changes); if (this.done.length > 200) this.done.shift(); this.undone = []; for (const [a, b] of changes) this._set(a || b, b); }
  add(...ms) { const L = ms.map(m => ({ id: uid('m'), book: this.book.id, made: Date.now(), ...m })); this.step(L.map(m => [null, m])); return L; }
  edit(m, ch) { const cur = this.list.find(x => x.id === m.id); if (cur) { const n = { ...cur, ...ch }; this.step([[cur, n]]); return n; } }
  remove(...ms) { this.step(ms.map(m => [m, null])); }
  undo() { const c = this.done.pop(); if (c) { this.undone.push(c); for (const [a, b] of c) this._set(a || b, a); } }
  redo() { const c = this.undone.pop(); if (c) { this.done.push(c); for (const [a, b] of c) this._set(a || b, b); } }
}

export function inkPath(p, R) {
  const P = p.map(([x, y]) => [x * 1000, y * R]), f = v => v.toFixed(1);
  if (P.length < 3) { const a = P[0], b = P[P.length - 1]; return `M${f(a[0])} ${f(a[1])}L${f(b[0] + .1)} ${f(b[1])}`; }
  let d = `M${f(P[0][0])} ${f(P[0][1])}`;
  for (let i = 1; i < P.length - 1; i++) d += `Q${f(P[i][0])} ${f(P[i][1])} ${f((P[i][0] + P[i + 1][0]) / 2)} ${f((P[i][1] + P[i + 1][1]) / 2)}`;
  const z = P[P.length - 1]; return d + `L${f(z[0])} ${f(z[1])}`;
}
const s = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
export function paint(svg, marks, R) {
  svg.setAttribute('viewBox', `0 0 1000 ${R}`); const out = [];
  for (const m of marks) {
    if (m.kind === 'ink') { out.push(s('path', { d: inkPath(m.pts, R), fill: 'none', stroke: INKS[m.color], 'stroke-width': m.w || 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'k' })); continue; }
    for (const [x, y, w, hh] of m.rects || []) {
      if (m.kind === 'hl') out.push(s('rect', { x: x * 1000 - 1, y: y * R - 1, width: w * 1000 + 2, height: hh * R + 2, rx: 2, fill: COLORS[m.color] }));
      else { const at = m.kind === 'ul' ? y * R + hh * R * .98 : y * R + hh * R * .56; out.push(s('rect', { x: x * 1000, y: at, width: w * 1000, height: 2.6, fill: INKS[m.color], class: 'k' })); }
    }
  }
  svg.replaceChildren(...out);
}
export function hit(marks, x, y, ratio, r = .008) {
  for (const m of [...marks].reverse()) {
    if (m.kind === 'ink') { if (m.pts.some(([a, b], i) => { const n = m.pts[i + 1] || [a, b], dx = n[0] - a, dy = (n[1] - b) * ratio, l = dx * dx + dy * dy, k = l ? Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * ratio * dy) / l)) : 0; return Math.hypot(x - a - k * dx, (y - b) * ratio - k * dy) < r; })) return m; }
    else if (m.kind !== 'note' && m.rects?.some(([a, b, w, hh]) => x > a - .003 && x < a + w + .003 && y > b - .003 && y < b + hh + .003)) return m;
  }
}

/** Selected text, page by page: [{page, rects, text}] */
export function readSelection(views) {
  const sel = getSelection(); if (!sel.rangeCount || sel.isCollapsed) return [];
  const range = sel.getRangeAt(0), out = [];
  for (const v of views) {
    if (!v.text || !range.intersectsNode(v.text)) continue;
    const box = v.sheet.getBoundingClientRect(), raw = []; let text = '';
    const w = document.createTreeWalker(v.text, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n; n = w.nextNode();) {
      if (!range.intersectsNode(n)) continue;
      if (n.nodeType === 1) { if (n.tagName === 'BR') text = /[\p{Ll}]-$/u.test(text) ? text.slice(0, -1) : text + ' '; continue; }
      const r = document.createRange(); r.selectNodeContents(n);
      // a mark covers whole words even when the drag started inside one
      const d = n.data, L = /[\p{L}\p{N}]/u; let a = 0, z = d.length;
      if (n === range.startContainer) { a = range.startOffset; if (a < z && L.test(d[a])) while (a > 0 && L.test(d[a - 1])) a--; }
      if (n === range.endContainer) { z = range.endOffset; if (z > 0 && L.test(d[z - 1])) while (z < d.length && L.test(d[z])) z++; }
      r.setStart(n, a); r.setEnd(n, z);
      if (r.collapsed) continue; text += r.toString(); if (r.toString().trim()) raw.push(...r.getClientRects());
    }
    const L = [];
    for (const r of raw) {
      if (r.width < 1 || r.height < 2) continue; const l = L[L.length - 1];
      if (l && Math.min(l.b, r.bottom) - Math.max(l.t, r.top) > .5 * Math.min(l.b - l.t, r.height) && r.left < l.r + r.height * 1.6 && r.left > l.l - 3) { l.r = Math.max(l.r, r.right); l.t = Math.min(l.t, r.top); l.b = Math.max(l.b, r.bottom); }
      else L.push({ l: r.left, t: r.top, r: r.right, b: r.bottom });
    }
    text = text.replace(/\s+/g, ' ').trim();
    if (L.length && text) out.push({ page: v.n, text, rects: L.map(r => [(r.l - box.left) / box.width, (r.t - box.top) / box.height, (r.r - r.l) / box.width, (r.b - r.t) / box.height].map(x => +x.toFixed(5))) });
  }
  return out;
}
const dots = (cur, pick) => Object.keys(COLORS).map(c => h('button', { type: 'button', class: 'dot' + (c === cur ? ' on' : ''), 'aria-label': t(c), title: t(c), style: { '--c': COLORS[c] }, onclick: () => pick(c) }));
export { dots };

/** Change one mark: colour, note, copy, delete. */
export function markCard(marks, m, box, focus) {
  let cur = m; const start = m.note || '';
  const area = h('textarea', { id: 'marknote', rows: 3, placeholder: t('writenote'), 'aria-label': t('writenote') }); area.value = start;
  const finish = () => { const v = area.value.trim(); if (v !== (cur.note || '')) { cur = marks.edit(cur, { note: v }) || cur; } if (cur.kind === 'note' && !cur.note && marks.list.some(x => x.id === cur.id)) marks.remove(cur); };
  const e = popover(box, [h('div', { class: 'row' }, dots(m.color, c => { cur = marks.edit(cur, { color: c }) || cur; for (const [i, d] of [...e.querySelectorAll('.dot')].entries()) d.classList.toggle('on', Object.keys(COLORS)[i] === c); }), h('span', { class: 'gap' }), m.text && ibtn('copy', t('copy'), () => copyText(m.text)), ibtn('del', t('del'), () => { area.value = cur.note || ''; marks.remove(cur); closePop(); })), m.kind !== 'ink' && area], { cls: 'mc', done: finish });
  if (focus) area.focus(); return e;
}
export async function exportNotes(b, marks) {
  const L = [...marks.list].filter(m => m.text || m.note).sort((a, c) => a.page - c.page || (a.rects?.[0]?.[1] ?? a.y) - (c.rects?.[0]?.[1] ?? c.y));
  let o = `# ${b.title}\n\n${[b.author, b.publisher, b.year].filter(Boolean).join(', ')}\n`, p;
  for (const m of L) { if (m.page !== p) o += `\n## ${t('page')} ${p = m.page}\n`; if (m.text) o += `\n> ${m.kind === 'st' ? '~~' + m.text + '~~' : m.text}\n`; if (m.note) o += `\n${m.note}\n`; }
  await saveFile(`${b.title.slice(0, 80)} - ${t('notes')}.md`, o);
}
