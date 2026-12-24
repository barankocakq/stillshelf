// The open book: two facing pages that turn, or a plain scroll; light, tools, notes and search.
import { $, h, ibtn, icon, clamp, calm, toast, pref, popover, closePop, popOpen, fold, copyText, wait } from './util.js';
import { t } from './i18n.js';
import * as store from './store.js';
import { save, coverUrl } from './library.js';
import { openPdf } from './pdf.js';
import { inkOn } from './look.js';
import { PageView } from './page.js';
import { Marks, readSelection, markCard, dots, hit, inkPath, exportNotes, COLORS, INKS } from './marks.js';

let R = null;
const LIGHTS = ['day', 'window', 'lamp', 'night'];
const later = f => { let x; return () => { clearTimeout(x); x = setTimeout(f, 400); }; };

export async function openBook(b, from, cb) {
  if (R) return; toast(''); R = new Reader(b, from, cb); await R.start();
}
export const closeBook = () => R?.close();
class Reader {
  constructor(b, from, cb) {
    this.b = b; this.from = from; this.cb = cb; this.views = new Map(); this.texts = new Map(); this.zoom = 1; this.color = pref.get('color', 'yellow'); this.tool = 'sel'; this.query = '';
    this.ratio = b.ph / b.pw; this.mode = pref.get('mode', 'book'); this.sides = pref.get('sides', 'auto'); this.light = pref.get('light', 'day'); this.page = clamp(b.page || 1, 1, b.pages);
    this.keepPlace = later(() => b.gone || save(b));
  }
  get scroll() { return this.mode === 'scroll'; }
  textOf(n) { if (!this.texts.has(n)) this.texts.set(n, this.doc.getPage(n).then(p => p.getTextContent())); return this.texts.get(n); }
  async start() {
    const b = this.b; this.ui(); document.body.append(this.el); document.documentElement.classList.add('reading'); this.keys = e => this.key(e); addEventListener('keydown', this.keys); this.el.focus();
    this.onsize = later(() => this.layout()); addEventListener('resize', this.onsize);
    const fly = this.fly(true);
    try {
      const [f, ms] = await Promise.all([store.get('files', b.id), store.marksOf(b.id)]);
      this.marks = new Marks(b, ms, p => { this.views.get(p)?.marks(); if (this.tab === 'notes') this.panel('notes', true); });
      const o = await openPdf(f.blob, b.password); if (R !== this) return o.doc.loadingTask.destroy();
      this.doc = o.doc; b.pages = o.doc.numPages; b.opened = Date.now(); if (b.status === 'unread') b.status = 'reading'; save(b);
      await this.layout(true); await fly?.(); this.el.classList.add('open');
      if (b.scanned && !b.scanTold) { b.scanTold = true; toast(t('scan')); }
    } catch (e) { console.error(e); toast(t('readerr')); fly?.(); this.close(); }
  }
  // ---- frame
  ui() {
    const b = this.b, B = (n, l, f, x) => ibtn(n, t(l), f, x);
    this.stage = h('div', { id: 'stage' }); this.num = h('input', { id: 'pageno', inputmode: 'numeric', 'aria-label': t('goto'), onchange: e => this.go(parseInt(e.target.value) || this.page), onfocus: e => e.target.select() });
    this.slide = h('input', { id: 'slide', type: 'range', min: 1, max: b.pages, 'aria-label': t('goto'), oninput: e => { this.num.value = e.target.value; }, onchange: e => this.go(+e.target.value) });
    this.bm = B('mark', 'bookmark', () => this.bookmark());
    this.tools = h('div', { class: 'tools', role: 'toolbar' }, ['sel', 'hl', 'ul', 'st', 'note', 'ink', 'erase'].map(k => B(k, k, () => this.setTool(k), { 'data-k': k })),
      h('button', { type: 'button', class: 'ib', 'aria-label': t('color'), title: t('color'), onclick: e => popover(e.currentTarget.getBoundingClientRect(), h('div', { class: 'row' }, dots(this.color, c => { this.color = c; pref.set('color', c); this.dot.style.setProperty('--c', COLORS[c]); closePop(); }))) }, this.dot = h('i', { class: 'dot', style: { '--c': COLORS[this.color] } })),
      B('undo', 'undo', () => this.marks?.undo()), B('redo', 'redo', () => this.marks?.redo()));
    this.side = h('aside', { hidden: true });
    this.el = h('div', { id: 'reader', tabindex: '-1', role: 'dialog', 'aria-label': b.title, 'data-light': this.light, 'data-tool': 'sel', style: { '--cover': b.look.bg, '--coverink': inkOn(b.look.bg) } }, h('div', { class: 'room' }),
      h('header', {}, B('back', 'back', () => this.close()), h('div', { class: 'who' }, h('b', {}, b.title), h('small', {}, b.author)), B('list', 'panel', () => this.panel(this.tab ? null : 'toc')), B('find', 'find', () => this.panel('srch')), this.bm, B('view', 'view', e => this.viewMenu(e)), B('lamp', 'light', e => this.lightMenu(e)), B('info', 'info', () => this.cb.edit(b))),
      this.stage, this.tools, h('button', { type: 'button', class: 'turn l', 'aria-label': t('prev'), onclick: () => this.turn(-1) }, icon('back', 30)), h('button', { type: 'button', class: 'turn r', 'aria-label': t('next'), onclick: () => this.turn(1) }, icon('fwd', 30)),
      h('footer', {}, B('minus', 'zoomout', () => this.setZoom(this.zoom / 1.2)), B('plus', 'zoomin', () => this.setZoom(this.zoom * 1.2)), this.slide, h('span', { class: 'no' }, this.num, h('span', {}, `/ ${b.pages}`))), this.side);
    this.setTool('sel');
    this.stage.addEventListener('pointerdown', e => this.down(e)); this.stage.addEventListener('pointerup', e => setTimeout(() => this.up(e), 0));
    this.stage.addEventListener('wheel', e => this.wheel(e), { passive: false }); this.stage.addEventListener('scroll', () => this.scrolled(), { passive: true });
    this.selTimer = 0; this.onsel = () => { clearTimeout(this.selTimer); if (matchMedia('(pointer:coarse)').matches) this.selTimer = setTimeout(() => this.selected(), 500); }; document.addEventListener('selectionchange', this.onsel);
  }
  menu(e, L, cur, pick) { popover(e.currentTarget.getBoundingClientRect(), h('div', { class: 'menu' }, L.map(k => k === '-' ? h('hr') : h('button', { type: 'button', class: cur.includes(k) ? 'on' : null, onclick: () => { closePop(); pick(k); } }, LIGHTS.includes(k) && h('i', { class: 'lt ' + k }), t(LIGHTS.includes(k) ? k : 'v_' + k)))), { below: true }); }
  lightMenu(e) { this.menu(e, LIGHTS, [this.light], k => { this.light = k; pref.set('light', k); this.el.dataset.light = k; }); }
  viewMenu(e) { this.menu(e, ['book', 'scroll', '-', 'auto', 'one', 'two'], [this.mode, this.sides], k => { if (['book', 'scroll'].includes(k)) pref.set('mode', this.mode = k); else { pref.set('sides', this.sides = k); pref.set('mode', this.mode = 'book'); } this.zoom = 1; this.layout(); }); }
  // ---- opening and closing: the cover travels from the shelf and swings open
  fly(opening) {
    if (calm() || !this.from?.isConnected) { this.el.classList.add('open'); return null; }
    const a = this.from.getBoundingClientRect(), H = Math.min(innerHeight - 170, 760), W = Math.min(H / this.ratio, innerWidth * .8), two = innerWidth > 900;
    const img = h('img', { alt: '' }), f = h('div', { class: 'fly', style: { width: W + 'px', height: H + 'px', background: this.b.look.bg } }, img); coverUrl(this.b.id).then(u => img.src = u); document.body.append(f);
    const x = innerWidth / 2 - (two ? 0 : W / 2), y = (innerHeight - H) / 2 - 8;
    const run = f.animate([{ transform: `translate(${a.left}px,${a.top}px) scale(${a.width / W},${a.height / H})`, opacity: .4 }, { opacity: 1, offset: .25 }, { transform: `translate(${x}px,${y}px) scale(1)` }], { duration: 620, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'both' });
    return async () => { await run.finished; f.style.transformOrigin = '0 50%'; this.el.classList.add('open'); await f.animate([{ transform: `translate(${x}px,${y}px) perspective(2200px) rotateY(0)`, opacity: 1 }, { opacity: 1, offset: .6 }, { transform: `translate(${x}px,${y}px) perspective(2200px) rotateY(-150deg)`, opacity: 0 }], { duration: 620, easing: 'ease-in-out', fill: 'both' }).finished; f.remove(); };
  }
  async close() {
    if (this.gone) return; this.gone = true; closePop(); clearTimeout(this.selTimer); getSelection().removeAllRanges(); removeEventListener('keydown', this.keys); removeEventListener('resize', this.onsize); document.removeEventListener('selectionchange', this.onsel);
    for (const f of document.querySelectorAll('.fly')) f.remove();
    if (!this.b.gone) await save(this.b).catch(() => {}); document.documentElement.classList.remove('reading'); this.cb.closed();
    const at = document.querySelector(`[data-id="${this.b.id}"]`); at?.focus({ preventScroll: true });
    if (!calm()) await this.el.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.96)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished;
    this.io?.disconnect(); this.el.remove(); R = null; this.doc?.loadingTask.destroy();
  }
  // ---- layout
  get two() { return !this.scroll && (this.sides === 'two' || this.sides === 'auto' && this.stage.clientWidth > 860 && this.stage.clientWidth / this.stage.clientHeight > 1.02) && this.b.pages > 1; }
  async layout(first) {
    if (!this.doc) return; closePop(); this.io?.disconnect(); for (const v of this.views.values()) v.drop(); this.views.clear(); this.stage.replaceChildren(); this.flip = null;
    this.el.classList.toggle('scrolling', this.scroll); const sw = this.stage.clientWidth, sh = this.stage.clientHeight;
    if (this.scroll) {
      const w = Math.min(sw - 24, 820) * this.zoom, col = h('div', { class: 'col' }); this.stage.append(col);
      for (let n = 1; n <= this.b.pages; n++) { const v = new PageView(this, n, w, w * this.ratio); this.views.set(n, v); col.append(v.el); }
      this.io = new IntersectionObserver(es => { for (const e of es) { const v = e.target._v; if (e.isIntersecting) v.render(); else if (v.ready && Math.abs(v.n - this.page) > 12) this.swap(v); } }, { root: this.stage, rootMargin: '900px 0px' });
      for (const v of this.views.values()) this.io.observe(v.el);
      this.quiet = true; this.stage.scrollTop = this.views.get(this.page).el.offsetTop - 12; setTimeout(() => this.quiet = false, 120); this.place(this.page); return;
    }
    this.is2 = this.two; this.stage.classList.toggle('fit', this.zoom === 1); const side = innerWidth > 860 ? 196 : sw > 560 ? 84 : 24; let H = sh - 34, W = H / this.ratio; const max = (sw - side) / (this.is2 ? 2 : 1); if (W > max) { W = max; H = W * this.ratio; }
    this.W = Math.floor(W * this.zoom); this.H = Math.floor(H * this.zoom);
    this.l = h('div', { class: 'slot l' }); this.rr = h('div', { class: 'slot r' }); this.sl = h('i', { class: 'edge l' }); this.sr = h('i', { class: 'edge r' });
    this.bookEl = h('div', { class: 'book' + (this.is2 ? ' two' : ''), style: { width: this.W * (this.is2 ? 2 : 1) + 'px', height: this.H + 'px' } }, h('div', { class: 'boards' }), this.sl, this.sr, this.is2 && this.l, this.rr, h('div', { class: 'fold' }));
    this.stage.append(this.bookEl); await this.show(this.page, first);
    if (this.zoom > 1) { this.stage.scrollLeft = (this.stage.scrollWidth - sw) / 2; this.stage.scrollTop = 0; }
  }
  swap(v) { const n = new PageView(this, v.n, v.w, v.H); n.size(v.ratio); this.io.unobserve(v.el); v.task?.cancel(); v.el.replaceWith(n.el); this.views.set(v.n, n); this.io.observe(n.el); }
  view(n) {
    if (n < 1 || n > this.b.pages) return null; let v = this.views.get(n); if (!v) this.views.set(n, v = new PageView(this, n, this.W, this.H)); v.used = performance.now(); v.render(); return v;
  }
  pair(p) { return this.is2 ? [p - p % 2, p - p % 2 + 1] : [0, p]; }
  blank(l) { return h('div', { class: 'page endp ' + (l ? 'l' : 'r'), style: { width: this.W + 'px', height: this.H + 'px' } }); }
  el1(n, l) { return this.view(n)?.el || this.blank(l); }
  async show(p, hold) {
    const [a, b] = this.pair(p); if (this.is2) this.l.replaceChildren(this.el1(a, true)); this.rr.replaceChildren(this.el1(b)); this.place(p);
    if (hold) await Promise.race([Promise.all([this.views.get(a)?.ready, this.views.get(b)?.ready]), wait(2500)]); this.near();
  }
  near() { const [a, b] = this.pair(this.page), k = this.is2 ? 2 : 1; setTimeout(() => { if (this.gone || this.scroll) return; for (const n of [b + 1, b + k, a - 1, b - k]) this.view(n); this.trim(); }, 180); }
  trim() { const keep = this.pair(this.page), L = [...this.views.values()].filter(v => !keep.includes(v.n)).sort((x, y) => x.used - y.used); while (L.length > 8) { const v = L.shift(); v.drop(); this.views.delete(v.n); } }
  place(p) {
    this.page = p; const b = this.b, last = this.is2 && !this.scroll ? Math.min(b.pages, this.pair(p)[1]) : p; b.page = p; if (last >= b.pages && b.pages > 1 && b.status !== 'done') { b.status = 'done'; toast(t('finished')); }
    this.num.value = p; this.slide.value = p; this.slide.style.setProperty('--f', (p - 1) / Math.max(1, b.pages - 1) * 100 + '%'); this.bm.classList.toggle('on', this.pages().some(n => b.bookmarks.includes(n)));
    if (this.sl) { const thick = clamp(b.pages / 40, 3, 13), f = p / b.pages; this.sl.style.setProperty('--t', this.is2 ? thick * f + 2 + 'px' : '0px'); this.sr.style.setProperty('--t', thick * (1 - f) + 2 + 'px'); } this.keepPlace();
  }
  pages() { return this.is2 && !this.scroll ? this.pair(this.page).filter(n => n > 0 && n <= this.b.pages) : [this.page]; }
  go(p) {
    p = clamp(p, 1, this.b.pages); if (this.scroll) { const v = this.views.get(p); this.stage.scrollTo({ top: v.el.offsetTop - 12 }); this.place(p); return; }
    const a = this.pair(this.page), b = this.pair(p); if (a[1] === b[1]) return this.place(p); this.leaf(p, b[1] > a[1] ? 1 : -1);
  }
  turn(d) {
    if (this.scroll) return this.stage.scrollBy({ top: d * this.stage.clientHeight * .9, behavior: calm() ? 'auto' : 'smooth' });
    const base = this.pair(this.page), k = this.is2 ? 2 : 1; let n = this.is2 ? base[0] + d * k : base[1] + d; if (this.is2 && n === 0) n = 1; if (n < 1 || n > this.b.pages) return; this.go(n);
  }
  async leaf(p, d) {
    closePop(); getSelection().removeAllRanges(); this.flip?.finish(); if (this.flip) await this.flip.finished.catch(() => {});
    if (calm()) return this.show(p);
    const [oa, ob] = this.pair(this.page), [na, nb] = this.pair(p), two = this.is2, L = h('div', { class: 'leaf ' + (d > 0 ? 'f' : 'b'), style: { width: this.W + 'px', height: this.H + 'px' } });
    const front = h('div', { class: 'face' }), back = h('div', { class: 'face back' }); L.append(front, back);
    if (two) {
      if (d > 0) { front.append(this.rr.firstChild); this.rr.replaceChildren(this.el1(nb)); back.append(this.el1(na, true)); } else { front.append(this.l.firstChild); this.l.replaceChildren(this.el1(na, true)); back.append(this.el1(nb)); }
    } else if (d > 0) { front.append(this.rr.firstChild); this.rr.replaceChildren(this.el1(nb)); back.append(this.blank(true)); } else { front.append(this.el1(nb)); back.append(this.blank(true)); }
    front.append(h('i')); back.append(h('i')); this.bookEl.append(L); this.place(p);
    const K = !two && d < 0 ? [-180, 0] : [0, d > 0 ? -180 : 180], T = { duration: two ? 640 : 460, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'both' };
    const an = this.flip = L.animate([{ transform: `rotateY(${K[0]}deg)`, ...(!two && d < 0 && { opacity: 0 }) }, { transform: `rotateY(${K[1]}deg)`, ...(!two && d > 0 && { opacity: 0 }) }], T);
    for (const i of L.querySelectorAll('i')) i.animate([{ opacity: 0 }, { opacity: 1, offset: .5 }, { opacity: 0 }], T);
    await an.finished; if (this.flip === an) this.flip = null; if (!L.isConnected) return;
    if (two) (d > 0 ? this.l : this.rr).replaceChildren(back.firstChild); else if (d < 0) this.rr.replaceChildren(front.firstChild); L.remove(); this.near();
  }
  setZoom(z) { z = clamp(z, .6, 4); if (!this.scroll) z = Math.max(1, z); if (Math.abs(z - 1) < .05) z = 1; if (z === this.zoom) return; this.zoom = z; this.layout(); }
  scrolled() { if (!this.scroll || this.quiet || this.sq) return; this.sq = requestAnimationFrame(() => { this.sq = 0; const m = this.stage.scrollTop + this.stage.clientHeight * .4; let lo = 1, hi = this.b.pages; while (lo < hi) { const k = lo + hi + 1 >> 1; this.views.get(k).el.offsetTop <= m ? lo = k : hi = k - 1; } if (this.stage.scrollTop + this.stage.clientHeight >= this.stage.scrollHeight - 4) lo = this.b.pages; if (lo !== this.page) this.place(lo); }); }
  wheel(e) {
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); if (this.wz) return; this.wz = setTimeout(() => this.wz = 0, 120); return this.setZoom(this.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); }
    if (this.scroll || this.zoom > 1) return; e.preventDefault(); const now = performance.now(), v = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX; if (Math.abs(v) < 8 || now - (this.wt || 0) < 420) return; this.wt = now; this.turn(Math.sign(v));
  }
  key(e) {
    if (document.querySelector('dialog[open]')) return; const c = e.ctrlKey || e.metaKey, k = e.key;
    if (c && k.toLowerCase() === 'f') { e.preventDefault(); return this.panel('srch'); }
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') { if (k === 'Escape') { closePop(); e.target.blur(); this.el.focus(); } return; }
    if (c && k.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? this.marks.redo() : this.marks.undo(); } if (c && k.toLowerCase() === 'y') { e.preventDefault(); return this.marks.redo(); } if (c || e.altKey) return;
    if (k === 'Escape') { if (popOpen()) closePop(); else if (this.tool !== 'sel') this.setTool('sel'); else if (this.tab) this.panel(null); else this.close(); return; }
    if (e.target.type === 'range') return; const m = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[k];
    if (m) { e.preventDefault(); this.turn(m); } else if (k === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); this.turn(e.shiftKey ? -1 : 1); } else if (k === 'Home') this.go(1); else if (k === 'End') this.go(this.b.pages); else if (k === '+' || k === '=') this.setZoom(this.zoom * 1.2); else if (k === '-') this.setZoom(this.zoom / 1.2); else if (k === 'b') this.bookmark();
  }
  // ---- marking
  setTool(k) { this.tool = k; if (this.el) this.el.dataset.tool = k; for (const b of this.tools.querySelectorAll('[data-k]')) { b.classList.toggle('on', b.dataset.k === k); b.setAttribute('aria-pressed', b.dataset.k === k); } if (k === 'note') toast(t('notehint')); }
  spot(e) { const s = e.target.closest?.('.sheet'); if (!s) return null; const v = s.parentNode._v, r = s.getBoundingClientRect(); return { v, x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; }
  down(e) {
    this.from0 = [e.clientX, e.clientY, performance.now()]; if (e.button || !['ink', 'erase'].includes(this.tool)) return; const p = this.spot(e); if (!p) return; e.preventDefault(); this.stage.setPointerCapture(e.pointerId);
    const box = p.v.sheet.getBoundingClientRect(), at = q => [clamp((q.clientX - box.left) / box.width, 0, 1), clamp((q.clientY - box.top) / box.height, 0, 1)].map(n => +n.toFixed(5));
    let move, end; const rub = new Set();
    if (this.tool === 'ink') {
      const pts = [at(e)], live = document.createElementNS('http://www.w3.org/2000/svg', 'path'); for (const [k, v] of Object.entries({ fill: 'none', stroke: INKS[this.color], 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) live.setAttribute(k, v); p.v.svg.append(live);
      move = q => { for (const c of q.getCoalescedEvents?.() || [q]) { const n = at(c), l = pts[pts.length - 1]; if (Math.hypot(n[0] - l[0], n[1] - l[1]) > .0012) pts.push(n); } live.setAttribute('d', inkPath(pts, 1000 * p.v.ratio)); }; end = () => this.marks.add({ kind: 'ink', page: p.v.n, color: this.color, pts });
    } else { move = q => { const [x, y] = at(q), m = hit(this.marks.of(p.v.n).filter(m => !rub.has(m)), x, y, p.v.ratio, .012); if (m) { rub.add(m); this.marks.remove(m); } }; end = () => {}; move(e); }
    const stop = () => { this.stage.removeEventListener('pointermove', move); this.stage.removeEventListener('pointerup', stop); this.stage.removeEventListener('pointercancel', stop); end(); };
    this.stage.addEventListener('pointermove', move); this.stage.addEventListener('pointerup', stop); this.stage.addEventListener('pointercancel', stop); this.drew = true;
  }
  up(e) {
    if (this.drew) { this.drew = false; return; } const [x0, y0, t0] = this.from0 || [0, 0, 0], dx = e.clientX - x0, dy = e.clientY - y0;
    if (!getSelection().isCollapsed) return this.selected();
    if (e.pointerType === 'touch' && !this.scroll && this.zoom === 1 && Math.abs(dx) > 50 && Math.abs(dx) > 1.6 * Math.abs(dy) && performance.now() - t0 < 700) return this.turn(dx < 0 ? 1 : -1);
    if (Math.hypot(dx, dy) > 6 || e.target.closest('.pin')) return; const p = this.spot(e); if (!p) return;
    if (this.tool === 'note') { const [m] = this.marks.add({ kind: 'note', page: p.v.n, color: this.color, x: Math.min(.97, p.x), y: p.y, note: '' }); this.setTool('sel'); toast(''); return this.card(m, { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY + 14 }, true); }
    const m = hit(this.marks.of(p.v.n), p.x, p.y, p.v.ratio); if (m) this.card(m, { left: e.clientX, right: e.clientX, top: e.clientY - 6, bottom: e.clientY + 10 });
  }
  card(m, box, focus) { markCard(this.marks, m, box, focus); }
  selected() {
    if (this.gone || !this.marks) return; const L = readSelection([...this.views.values()].filter(v => v.text?.isConnected)); if (!L.length) return;
    const make = (kind, color = this.color) => { const out = this.marks.add(...L.map(s => ({ kind, color, ...s }))); getSelection().removeAllRanges(); closePop(); return out; };
    if (['hl', 'ul', 'st'].includes(this.tool)) return make(this.tool); if (this.tool !== 'sel') return;
    const r = getSelection().getRangeAt(0).getClientRects(), z = r[r.length - 1], box = { left: r[0].left, right: z.right, top: Math.min(r[0].top, z.top), bottom: Math.max(z.bottom, r[0].bottom) };
    const pick = c => { this.color = c; pref.set('color', c); this.dot.style.setProperty('--c', COLORS[c]); make('hl', c); };
    popover(box, h('div', { class: 'row' }, dots(null, pick), h('span', { class: 'sep' }), ibtn('ul', t('ul'), () => make('ul')), ibtn('st', t('st'), () => make('st')), ibtn('note', t('note'), () => { const m = make('hl'); this.card(m[m.length - 1], box, true); }), ibtn('copy', t('copy'), () => { copyText(L.map(s => s.text).join(' ')); closePop(); })));
  }
  bookmark() { const b = this.b, here = this.pages(), had = here.filter(n => b.bookmarks.includes(n)); if (had.length) b.bookmarks = b.bookmarks.filter(n => !had.includes(n)); else b.bookmarks = [...b.bookmarks, here[here.length - 1]].sort((x, y) => x - y); this.place(this.page); if (this.tab === 'marks') this.panel('marks'); save(b); }
  // ---- side panel
  async panel(tab, quiet) {
    const was = this.tab; this.tab = tab; this.side.hidden = !tab; this.el.classList.toggle('sided', !!tab); if (!!was !== !!tab && innerWidth > 1000) this.onsize();
    if (!tab) { if (this.query) { this.query = ''; for (const v of this.views.values()) v.found(); } this.el.focus(); return; }
    const body = h('div', { class: 'pb' }), L = this.side, top = quiet ? L.querySelector('.pb')?.scrollTop : 0;
    L.replaceChildren(h('nav', {}, ['toc', 'notes', 'marks', 'srch'].map(k => h('button', { type: 'button', class: k === tab ? 'on' : null, 'aria-pressed': k === tab, onclick: () => this.panel(k) }, t(k))), ibtn('close', t('close'), () => this.panel(null))), body);
    const none = k => body.append(h('p', { class: 'fine' }, t(k))), jump = n => { this.go(n); if (innerWidth < 700) this.panel(null); };
    if (tab === 'toc') {
      const o = await this.doc.getOutline().catch(() => null); if (this.tab !== 'toc' || !body.isConnected) return; if (!o?.length) return none('notoc');
      const to = async d => { if (typeof d === 'string') d = await this.doc.getDestination(d); const r = d?.[0]; if (r == null) return; jump((typeof r === 'number' ? r : await this.doc.getPageIndex(r)) + 1); };
      const walk = (I, k) => I.flatMap(i => [h('button', { type: 'button', class: 'it', style: { 'padding-left': 14 + k * 16 + 'px' }, onclick: () => to(i.dest).catch(() => {}) }, i.title), ...(k < 3 ? walk(i.items || [], k + 1) : [])]); body.append(...walk(o, 0));
    } else if (tab === 'notes') {
      const M = [...this.marks.list].filter(m => m.kind !== 'ink').sort((a, b) => a.page - b.page || (a.rects?.[0]?.[1] ?? a.y) - (b.rects?.[0]?.[1] ?? b.y)); if (!M.length) return none('nonotes');
      body.append(h('button', { type: 'button', class: 'ex', onclick: () => exportNotes(this.b, this.marks) }, icon('down', 18), t('exportnotes')), ...M.map(m => h('button', { type: 'button', class: 'nt', style: { '--c': COLORS[m.color] }, onclick: () => jump(m.page) }, h('small', {}, `${t('p')} ${m.page}`), m.text && h('q', { class: m.kind }, m.text), m.note && h('span', {}, m.note)))); if (top) body.scrollTop = top;
    } else if (tab === 'marks') { if (!this.b.bookmarks.length) return none('nomarks'); body.append(...this.b.bookmarks.map(n => h('button', { type: 'button', class: 'it', onclick: () => jump(n) }, `${t('page')} ${n}`))); }
    else {
      const st = h('p', { class: 'fine' }), out = h('div'); let w; const i = h('input', { type: 'search', id: 'findin', placeholder: t('findin'), 'aria-label': t('findin'), oninput: () => { clearTimeout(w); w = setTimeout(() => this.search(i.value, st, out, jump), 260); } }); body.append(i, st, out); i.focus();
    }
  }
  async search(q, st, out, jump) {
    const run = this.run = {}, f = this.query = fold(q).trim(); out.replaceChildren(); for (const v of this.views.values()) v.found(); if (f.length < 2) { this.query = ''; return st.textContent = ''; } let n = 0, seen = 0;
    for (let p = 1; p <= this.b.pages; p++) {
      const it = (await this.textOf(p)).items.filter(x => x.str != null).map(x => x.str + (x.hasEOL ? ' ' : '')).join(''); if (this.run !== run || this.gone || !out.isConnected) return; seen += it.length; const F = fold(it);
      for (let i = F.indexOf(f); i >= 0; i = F.indexOf(f, i + f.length)) { n++; if (n <= 400) out.append(h('button', { type: 'button', class: 'it hit', onclick: () => jump(p) }, h('small', {}, `${t('p')} ${p}`), h('span', {}, it.slice(Math.max(0, i - 36), i), h('mark', {}, it.slice(i, i + f.length)), it.slice(i + f.length, i + f.length + 60)))); }
      if (p % 8 === 0) { st.textContent = t('finding', p, this.b.pages); await wait(0); }
    }
    st.textContent = seen < 20 ? t('notext') : t('found', n);
  }
}
