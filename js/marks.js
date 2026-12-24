// Highlights, underlines, strike-throughs, notes, pen and free highlighter. Positions are fractions of the page, so they fit any zoom.
import * as store from './store.js';
import { h, uid, popover, closePop, ibtn, copyText, saveFile, icon } from './util.js';
import { t } from './i18n.js';
import { changed } from './folder.js';
export const COLORS = { yellow: '#ffd84a', green: '#8fdc7a', pink: '#ff9bb8', blue: '#8cc6ff' };
export const INKS = { yellow: '#c98a00', green: '#1f8a4c', pink: '#d6336c', blue: '#1c4fc4', black: '#22242b', red: '#d22f27' };
/** Strong colours laid on thinly: the words stay readable in every browser, without relying on blend effects. */
const GLOW = { yellow: '#ffc800', green: '#3cbe28', pink: '#ff3c78', blue: '#1e8cff' }, THIN = .4;
export const PENS = Object.fromEntries(['black', 'blue', 'red', 'green'].map(k => [k, INKS[k]]));
export const SIZES = { ink: [1.6, 2.6, 4.5, 7.5], free: [14, 22, 34], erase: [5, 9, 17] };
export const drawn = m => m.kind === 'ink' || m.kind === 'free';
export const topOf = m => m.rects?.[0]?.[1] ?? m.y ?? m.pts?.[0]?.[1] ?? 0;
const NS = 'http://www.w3.org/2000/svg';

export class Marks {
  constructor(book, list, repaint) { this.book = book; this.list = list; this.repaint = repaint; this.done = []; this.undone = []; }
  of(page) { return this.list.filter(m => m.page === page); }
  async _set(m, now) {           // now = the mark's next state, or null when it goes away
    this.list = this.list.filter(x => x.id !== m.id); if (now) this.list.push(now);
    this.repaint(m.page); await (now ? store.put('marks', now) : store.del('marks', m.id)).then(changed).catch(console.error);
  }
  step(changes) { this.done.push(changes); if (this.done.length > 200) this.done.shift(); this.undone = []; for (const [a, b] of changes) this._set(a || b, b); }
  fresh(m) { return { ...m, id: uid('m'), book: this.book.id, made: m.made || Date.now() }; }
  add(...ms) { const L = ms.map(m => this.fresh(m)); this.step(L.map(m => [null, m])); return L; }
  edit(m, ch) { const cur = this.list.find(x => x.id === m.id); if (cur) { const n = { ...cur, ...ch }; this.step([[cur, n]]); return n; } }
  remove(...ms) { this.step(ms.map(m => [m, null])); }
  undo() { const c = this.done.pop(); if (c) { this.undone.push(c); for (const [a, b] of c) this._set(a || b, a); } }
  redo() { const c = this.undone.pop(); if (c) { this.done.push(c); for (const [a, b] of c) this._set(a || b, b); } }
}

const f1 = v => v.toFixed(1);
function smooth(P, start = 'M') {
  let d = `${start}${f1(P[0][0])} ${f1(P[0][1])}`;
  for (let i = 1; i < P.length - 1; i++) d += `Q${f1(P[i][0])} ${f1(P[i][1])} ${f1((P[i][0] + P[i + 1][0]) / 2)} ${f1((P[i][1] + P[i + 1][1]) / 2)}`;
  const z = P[P.length - 1]; return d + `L${f1(z[0])} ${f1(z[1])}`;
}
/** A stroke as SVG attributes: an even line, or a shape that swells with the pen's pressure. */
export function strokeOf(m, R) {
  const free = m.kind === 'free', color = free ? GLOW[m.color] : INKS[m.color], w = m.w || 2.6, P = m.pts.map(([x, y]) => [x * 1000, y * R]);
  const even = d => ({ d, fill: 'none', opacity: free ? THIN : 1, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  if (P.length < 3) { const a = P[0], b = P[P.length - 1]; return even(`M${f1(a[0])} ${f1(a[1])}L${f1(b[0] + .1)} ${f1(b[1])}`); }
  if (m.pts[0].length < 3) return even(smooth(P));
  const L = [], Q = []; let r = 0;
  P.forEach((p, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, want = w * (.22 + .72 * m.pts[i][2]);
    r = i ? r + (want - r) * .35 : want * .7; L.push([p[0] - dy / l * r, p[1] + dx / l * r]); Q.push([p[0] + dy / l * r, p[1] - dx / l * r]);
  });
  Q.reverse(); const cap = (r, q) => `A${f1(r)} ${f1(r)} 0 0 0 ${f1(q[0])} ${f1(q[1])}`, r0 = Math.hypot(L[0][0] - Q[Q.length - 1][0], L[0][1] - Q[Q.length - 1][1]) / 2, r1 = Math.hypot(L[L.length - 1][0] - Q[0][0], L[L.length - 1][1] - Q[0][1]) / 2;
  return { d: smooth(L) + cap(r1, Q[0]) + smooth(Q, 'L') + cap(r0, L[0]) + 'Z', fill: color, stroke: color, 'stroke-width': .3 };
}
const s = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
export function paint(svg, marks, R, flash) {
  svg.setAttribute('viewBox', `0 0 1000 ${R}`); const out = [];
  // highlighters lie under the ink
  for (const m of [...marks].sort((a, b) => (a.kind === 'ink') - (b.kind === 'ink'))) {
    const from = out.length;
    if (drawn(m)) out.push(s('path', strokeOf(m, R)));
    else for (const [x, y, w, hh] of m.rects || []) {
      if (m.kind === 'hl') out.push(s('rect', { x: x * 1000 - 1, y: y * R - 1, width: w * 1000 + 2, height: hh * R + 2, rx: 2, fill: GLOW[m.color], opacity: THIN }));
      else { const at = m.kind === 'ul' ? y * R + hh * R * .98 : y * R + hh * R * .56; out.push(s('rect', { x: x * 1000, y: at, width: w * 1000, height: 2.6, fill: INKS[m.color] })); }
    }
    if (m.id && m.id === flash) for (const e of out.slice(from)) e.setAttribute('class', 'pulse');
  }
  svg.replaceChildren(...out);
}
export function hit(marks, x, y, ratio, r = .008) {
  for (const m of [...marks].reverse()) {
    if (drawn(m)) { const q = r + (m.w || 2.6) / 2000; if (m.pts.some(([a, b], i) => { const n = m.pts[i + 1] || [a, b], dx = n[0] - a, dy = (n[1] - b) * ratio, l = dx * dx + dy * dy, k = l ? Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * ratio * dy) / l)) : 0; return Math.hypot(x - a - k * dx, (y - b) * ratio - k * dy) < q; })) return m; }
    else if (m.kind !== 'note' && m.rects?.some(([a, b, w, hh]) => x > a - .003 && x < a + w + .003 && y > b - .003 && y < b + hh + .003)) return m;
  }
}
/** What is left of a stroke after an eraser of radius r passes (x, y): null = untouched, else the remaining pieces. */
export function cut(m, x, y, r, ratio) {
  if (!hit([m], x, y, ratio, r)) return null;
  const q = r + (m.w || 2.6) / 2000, D = [];
  m.pts.forEach((p, i) => {
    const a = m.pts[i - 1]; if (a) { const n = Math.min(400, Math.floor(Math.hypot(p[0] - a[0], (p[1] - a[1]) * ratio) / (q / 3))); for (let k = 1; k < n; k++) D.push(p.map((v, j) => +(a[j] + (v - a[j]) * k / n).toFixed(5))); }
    D.push(p);
  });
  const out = [[]]; let gone = false;
  for (const p of D) if (Math.hypot(p[0] - x, (p[1] - y) * ratio) < q) { gone = true; if (out[out.length - 1].length) out.push([]); } else out[out.length - 1].push(p);
  // crumbs shorter than the eraser's edge go too, so nothing is left as dust
  const long = c => c.reduce((s, p, i) => i ? s + Math.hypot(p[0] - c[i - 1][0], (p[1] - c[i - 1][1]) * ratio) : 0, 0);
  return gone ? out.filter(c => c.length > 2 && long(c) > q * .5) : null;
}
const wordsOf = new WeakMap();
/** The same for a text mark, word by word: the words under (x, y) lose their mark, the rest keep theirs. */
export function cutText(m, x, y, view, px) {
  let W = wordsOf.get(m); if (!W) wordsOf.set(m, W = view.words(m)); if (!W.length) return hit([m], x, y, view.ratio) ? [] : null;
  const near = ({ r: [a, b, w, hh] }) => x > a - px && x < a + w + px && y > b - hh * .2 && y < b + hh * 1.2;
  if (!W.some(near)) return null; const runs = [[]];
  for (const w of W) if (near(w)) { if (runs[runs.length - 1].length) runs.push([]); } else runs[runs.length - 1].push(w);
  return runs.filter(r => r.length).map((run, i) => {
    const rects = []; let line = -1;
    for (const w of run) { const l = rects[rects.length - 1]; if (w.line === line) l[2] = +(w.r[0] + w.r[2] - l[0]).toFixed(5); else { rects.push([...w.r]); line = w.line; } }
    const p = { ...m, id: null, rects, text: run.map(w => w.s).join(' ').replace(/(\p{Ll})- (?=\p{Ll})/gu, '$1'), note: i ? '' : m.note }; wordsOf.set(p, run); return p;
  });
}

/** Selected text, page by page: [{page, rects, text}] */
export function readSelection(views, range) {
  const sel = getSelection(), out = []; if (!range) { if (!sel.rangeCount || sel.isCollapsed) return []; range = sel.getRangeAt(0); }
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
const light = (e, i) => { for (const [k, x] of [...e.parentNode.querySelectorAll('.' + e.classList[0])].entries()) x.classList.toggle('on', k === i); };
export const dots = (cur, pick, set = COLORS) => Object.keys(set).map((c, i) => h('button', { type: 'button', class: 'dot' + (c === cur ? ' on' : ''), 'aria-label': t(c), title: t(c), style: { '--c': set[c] }, onclick: e => { light(e.currentTarget, i); pick(c); } }));
export const sizes = (kind, cur, pick) => SIZES[kind].map((w, i) => h('button', { type: 'button', class: 'sz' + (w === cur ? ' on' : ''), 'aria-label': `${t('width')} ${i + 1}`, title: `${t('width')} ${i + 1}`, onclick: e => { light(e.currentTarget, i); pick(w); } }, h('i', { style: { '--s': (kind === 'erase' ? 9 + i * 7 : kind === 'free' ? 8 + i * 6 : 3 + i * 3.4) + 'px' } })));

/** Change one mark: colour, style or thickness, note, copy, delete. */
export function markCard(marks, m, box, focus) {
  let cur = m; const start = m.note || '', ink = m.kind === 'ink', put = ch => { cur = marks.edit(cur, ch) || cur; };
  const area = h('textarea', { id: 'marknote', rows: 3, placeholder: t('writenote'), 'aria-label': t('writenote') }); area.value = start;
  const finish = () => { const v = area.value.trim(); if (!ink && v !== (cur.note || '')) put({ note: v }); if (cur.kind === 'note' && !cur.note && marks.list.some(x => x.id === cur.id)) marks.remove(cur); };
  const style = ['hl', 'ul', 'st'].includes(m.kind) && h('div', { class: 'row' }, ['hl', 'ul', 'st'].map((k, i) => ibtn(k, t(k), e => { light(e.currentTarget, i); put({ kind: k }); }, { class: 'ib' + (k === m.kind ? ' on' : '') })));
  const e = popover(box, [h('div', { class: 'row' }, dots(m.color, c => put({ color: c }), ink ? PENS : COLORS), h('span', { class: 'gap' }), m.text && ibtn('copy', t('copy'), () => copyText(m.text)), ibtn('del', t('del'), () => { area.value = cur.note || ''; marks.remove(cur); closePop(); })),
    style, drawn(m) && h('div', { class: 'row' }, sizes(m.kind, m.w || 2.6, w => put({ w }))), !ink && area], { cls: 'mc', done: finish });
  if (focus) area.focus(); return e;
}
export function markdown(b, list, deep = '#') {
  const L = list.filter(m => m.text || m.note).sort((a, c) => a.page - c.page || topOf(a) - topOf(c));
  let o = `${deep} ${b.title}\n\n${[b.author, b.publisher, b.year].filter(Boolean).join(', ')}\n`, p;
  for (const m of L) { if (m.page !== p) o += `\n${deep}# ${t('page')} ${p = m.page}\n`; if (m.text) o += `\n> ${m.kind === 'st' ? '~~' + m.text + '~~' : m.text}\n`; if (m.note) o += `\n${m.note}\n`; }
  return o;
}
export const exportNotes = (b, marks) => saveFile(`${b.title.slice(0, 80)} - ${t('notes')}.md`, markdown(b, marks.list));
