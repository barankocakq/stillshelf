// One page: the drawn sheet, its marks, and the invisible text you select.
import { TextLayer } from './pdf.js';
import { h, icon, fold } from './util.js';
import { paint, COLORS, drawn } from './marks.js';
const NS = 'http://www.w3.org/2000/svg';
export class PageView {
  constructor(r, n, w, H) {
    this.r = r; this.n = n; this.w = w; this.H = H;
    const old = r.seeds?.get(n); this.canvas = old || h('canvas', { width: 1, height: 1 }); this.svg = document.createElementNS(NS, 'svg'); this.svg.setAttribute('class', 'mk'); this.hits = document.createElementNS(NS, 'svg'); this.hits.setAttribute('class', 'mk ht');
    this.pins = h('div', { class: 'pins' });
    this.sheet = h('div', { class: 'sheet', 'data-n': n }, this.canvas, this.svg, this.hits); this.el = h('div', { class: 'page', style: { width: w + 'px', height: H + 'px' } }, this.sheet); this.el._v = this; this.old = !!old; if (old) this.el.classList.add('drawn', 'kept');
    const dt = r.seedDt?.get(n); if (dt) { this.dt = dt; this.canvas.after(dt.c); }
    this.size(r.ratio);
  }
  size(ratio) {
    this.ratio = ratio; let w = this.w, H = w * ratio; if (H > this.H + .5 && !this.r.scroll) { H = this.H; w = H / ratio; }
    this.sheet.style.width = w + 'px'; this.sheet.style.height = H + 'px'; this.sw = w; this.sh = H; if (this.r.scroll) this.el.style.height = H + 'px';
  }
  /** full: sharp for the page being read; otherwise a lighter picture for a neighbour, sharpened when it is reached */
  render(full = true) { if (full && this.ready && this.light) { this.light = false; this.ready = this.ready.then(() => this.draw(true)).catch(() => {}); return this.ready; } this.light = this.ready ? this.light : !full; return this.ready ??= this._render(full).catch(e => { if (e?.name !== 'RenderingCancelledException') console.error(e); this.ready = null; }); }
  async draw(full) {
    const page = await this.r.doc.getPage(this.n), v1 = page.getViewport({ scale: 1 }); this.size(v1.height / v1.width);
    const scale = this.sw / v1.width, view = page.getViewport({ scale });
    let k = Math.min(3, Math.max(1.5, devicePixelRatio || 1)); const most = this.r.handy && this.r.zoom > 1 ? 5e6 : innerWidth <= 860 ? 7e6 : this.r.scroll ? 9e6 : 14e6, area = this.sw * this.sh; k = Math.min(k, Math.sqrt((full ? most : 2.5e6) / area)); if (full || k * k * area > 2.4e6) this.light = !full && k < Math.min(3, devicePixelRatio || 1) - .05;
    const c = h('canvas'); c.width = Math.round(this.sw * k); c.height = Math.round(this.sh * k);
    this.task = page.render({ canvas: c, canvasContext: c.getContext('2d', { alpha: false }), viewport: page.getViewport({ scale: scale * k }), background: '#fff' });
    await this.task.promise; const was = this.canvas; if (was.isConnected || was.parentNode) was.replaceWith(c); this.canvas = c; this.old = false; was.width = was.height = 0; this.el.classList.add('drawn'); return view;
  }
  async _render(full) {
    let view;
    if (this.old && this.r.handy) {      // zooming: the marks and the visible part first, the rest of the page after
      const page = await this.r.doc.getPage(this.n), v1 = page.getViewport({ scale: 1 }); this.size(v1.height / v1.width); this.marks(); view = page.getViewport({ scale: this.sw / v1.width });
      await this.write(view); if (full) await this.detail(); await this.draw(full); this.detail(); return;
    }
    view = await this.draw(full); this.marks(); await this.write(view); if (full) this.detail();
  }
  /** The part of the page that can be seen, drawn dot for dot at the screen's own sharpness. The rest stays a lighter picture, so memory lasts. */
  async detail() {
    const r = this.r; if (!r.handy || r.zoom <= 1 || !this.el.isConnected || !this.el.classList.contains('drawn')) return this.plain();
    const k0 = Math.min(4, devicePixelRatio || 1), S = r.stage.getBoundingClientRect(), B = this.sheet.getBoundingClientRect(), W = this.sw, H = this.sh, x0 = Math.max(0, S.left - B.left), y0 = Math.max(0, S.top - B.top), x1 = Math.min(W, S.right - B.left), y1 = Math.min(H, S.bottom - B.top);
    if (x1 - x0 < 4 || y1 - y0 < 4) return this.plain(); if (!this.old && this.canvas.width / W >= k0 - .05) return this.plain();
    const has = d => d && d.W === W && d.x <= x0 + 1 && d.y <= y0 + 1 && d.x + d.w >= x1 - 1 && d.y + d.h >= y1 - 1; if (has(this.dt) || has(this.next)) return;
    // a border around the window, so that short moves stay sharp too
    const mx = (x1 - x0) * .15, my = (y1 - y0) * .15, x = Math.floor(Math.max(0, x0 - mx)), y = Math.floor(Math.max(0, y0 - my)), w = Math.ceil(Math.min(W, x1 + mx)) - x, h2 = Math.ceil(Math.min(H, y1 + my)) - y, k = Math.min(k0, Math.sqrt(10e6 / (w * h2)));
    const page = await r.doc.getPage(this.n), v1 = page.getViewport({ scale: 1 }), c = h('canvas', { class: 'dt', width: Math.round(w * k), height: Math.round(h2 * k) }), d = { c, x, y, w, h: h2, W };
    if (r.gone || !this.el.isConnected) return; this.dtask?.cancel(); this.next = d; Object.assign(c.style, { left: x / W * 100 + '%', top: y / H * 100 + '%', width: w / W * 100 + '%', height: h2 / H * 100 + '%' });
    const task = this.dtask = page.render({ canvas: c, canvasContext: c.getContext('2d', { alpha: false }), viewport: page.getViewport({ scale: W / v1.width * k }), transform: [1, 0, 0, 1, -x * k, -y * k], background: '#fff' });
    try { await task.promise; } catch (e) { c.width = c.height = 0; if (this.next === d) this.next = null; if (e?.name !== 'RenderingCancelledException') console.error(e); return; }
    if (this.next !== d) { c.width = c.height = 0; return; } this.next = null; const was = this.dt; this.dt = d; this.canvas.after(c); if (was) { was.c.remove(); was.c.width = was.c.height = 0; }
  }
  /** Back to the one plain picture. */
  plain() { this.dtask?.cancel(); this.next = null; if (this.dt) { this.dt.c.remove(); this.dt.c.width = this.dt.c.height = 0; this.dt = null; } }
  async write(view) {
    const scale = view.scale;
    const content = await this.r.textOf(this.n), box = h('div', { class: 'textLayer' });
    box.style.setProperty('--total-scale-factor', scale); box.style.setProperty('--scale-round-x', '1px'); box.style.setProperty('--scale-round-y', '1px');
    const tl = new TextLayer({ textContentSource: content, container: box, viewport: view }); await tl.render();
    this.end = h('div', { class: 'eoc' }); box.append(this.end);
    box.addEventListener('pointerdown', () => box.classList.add('selecting'));
    this.text = box; this.divs = tl.textDivs; this.strs = tl.textContentItemsStr; const it = content.items.filter(i => i.str != null); this.eol = it.length === this.strs.length ? it.map(i => i.hasEOL) : []; this.svg.after(box); this.sheet.append(this.pins); this.found();
  }
  marks() {
    const L = this.over || this.r.marks.of(this.n), R = 1000 * this.ratio; paint(this.svg, L, R, this.r.flash);
    this.pins.replaceChildren(...L.filter(m => m.note || m.kind === 'note').map(m => {
      const z = m.rects?.[m.rects.length - 1], x = z ? Math.min(.965, z[0] + z[2]) : drawn(m) ? m.pts[0][0] : m.x, y = z ? z[1] : drawn(m) ? m.pts[0][1] : m.y;
      return h('button', { type: 'button', class: 'pin', 'aria-label': m.note || '', title: m.note || '', style: { left: x * 100 + '%', top: y * 100 + '%', '--c': COLORS[m.color] }, onclick: e => { e.stopPropagation(); this.r.card(m, e.currentTarget.getBoundingClientRect()); } }, icon('note', 14));
    }));
  }
  /** The words a text mark covers, in reading order, each with its own box. */
  words(m) {       // without m: every word of the page
    if (!this.text) return []; const B = this.sheet.getBoundingClientRect(), out = [], w = document.createTreeWalker(this.text, NodeFilter.SHOW_TEXT), g = document.createRange();
    for (let n; n = w.nextNode();) for (const k of n.data.matchAll(/\S+/g)) {
      g.setStart(n, k.index); g.setEnd(n, k.index + k[0].length); const c = g.getBoundingClientRect(), x = (c.left - B.left) / B.width, y = (c.top - B.top) / B.height, W = c.width / B.width, H = c.height / B.height, mx = x + W / 2, my = y + H / 2;
      if (!m) { if (W > 0) out.push({ s: k[0], node: n, from: k.index, to: k.index + k[0].length, r: [x, y, W, H] }); continue; }
      const line = m.rects.findIndex(([a, b, ww, hh]) => mx > a && mx < a + ww && my > b && my < b + hh); if (line >= 0) out.push({ s: k[0], line, r: [+x.toFixed(5), m.rects[line][1], +W.toFixed(5), m.rects[line][3]] });
    }
    return out;
  }
  /** Draw the search hits of this page. */
  found() {
    const q = this.r.query; this.hits.replaceChildren(); if (!q || !this.divs) return;
    const starts = []; let flat = ''; this.strs.forEach((x, i) => { starts.push(flat.length); flat += fold(x) + (this.eol[i] ? ' ' : ''); });
    const at = o => { let i = starts.length - 1; while (i > 0 && starts[i] > o) i--; while (i > 0 && !this.strs[i].length) i--; return [this.divs[i]?.firstChild, o - starts[i]]; }, B = this.sheet.getBoundingClientRect(), R = 1000 * this.ratio;
    this.hits.setAttribute('viewBox', `0 0 1000 ${R}`);
    for (let i = flat.indexOf(q), n = 0; i >= 0 && n < 300; i = flat.indexOf(q, i + q.length), n++) {
      try {
        const [s, so] = at(i), [e, eo] = at(i + q.length - 1), g = document.createRange(); g.setStart(s, so); g.setEnd(e, eo + 1);
        for (const c of g.getClientRects()) { const x = document.createElementNS(NS, 'rect'); for (const [k, v] of Object.entries({ x: (c.left - B.left) / B.width * 1000 - 2, y: (c.top - B.top) / B.height * R - 2, width: c.width / B.width * 1000 + 4, height: c.height / B.height * R + 4, rx: 3 })) x.setAttribute(k, v); this.hits.append(x); }
      } catch {}
    }
  }
  /** A see-through sheet for what is being drawn right now, so the finished marks need not be painted again at every step. */
  live() { const e = document.createElementNS(NS, 'svg'); e.setAttribute('class', 'mk lv'); this.sheet.append(e); e.paint = (L, R) => paint(e, L, R); return e; }
  drop() { this.task?.cancel(); this.dtask?.cancel(); this.el.remove(); }
  /** Give the picture's memory back at once; phones allow only so much. */
  free() { this.plain(); this.task?.cancel(); this.canvas.width = this.canvas.height = 0; }
}
// Keep a drag that crosses blank paper from selecting the whole page (the approach PDF.js's own viewer uses).
let prev = null;
const settle = () => { for (const b of document.querySelectorAll('.textLayer.selecting')) { b.classList.remove('selecting'); const e = b.querySelector('.eoc'); if (e) { b.append(e); e.style.cssText = ''; } } prev = null; };
document.addEventListener('pointerup', settle); addEventListener('blur', settle);
document.addEventListener('selectionchange', () => {
  const s = getSelection(); if (!s.rangeCount || CSS.supports('-moz-user-select', 'none') && navigator.userAgent.includes('Firefox')) return;
  if (!document.querySelector('.textLayer.selecting')) return;
  const r = s.getRangeAt(0), atStart = prev && (r.compareBoundaryPoints(Range.END_TO_END, prev) === 0 || r.compareBoundaryPoints(Range.START_TO_END, prev) === 0);
  let a = atStart ? r.startContainer : r.endContainer; if (a.nodeType === 3) a = a.parentNode;
  if (!atStart && r.endOffset === 0) { do { while (a && !a.previousSibling) a = a.parentNode; a = a?.previousSibling; } while (a && !a.childNodes.length); }
  const box = a?.parentElement?.closest('.textLayer'), end = box?.querySelector('.eoc');
  if (end && a !== end && a.parentElement === box) { box.classList.add('selecting'); end.style.width = box.offsetWidth + 'px'; end.style.height = box.offsetHeight + 'px'; end.style.userSelect = 'text'; box.insertBefore(end, atStart ? a : a.nextSibling); }
  prev = r.cloneRange();
});
