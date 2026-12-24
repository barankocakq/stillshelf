// The open book: two facing pages that turn, or a plain scroll; light, tools, notes and search.
import { $, h, ibtn, icon, clamp, calm, toast, pref, popover, closePop, popOpen, popShut, hosted, fold, copyText, wait } from './util.js';
import { t, getLang } from './i18n.js';
import * as store from './store.js';
import { save, coverUrl } from './library.js';
import { openPdf } from './pdf.js';
import { inkOn } from './look.js';
import { PageView } from './page.js';
import { Marks, readSelection, markCard, dots, sizes, hit, cut, cutText, drawn, topOf, strokeOf, exportNotes, COLORS, INKS, PENS, SIZES } from './marks.js';
import { Hands } from './gestures.js';
import { Palette } from './palette.js';

let R = null;
const LIGHTS = ['day', 'window', 'lamp', 'night'];
const later = f => { let x; return () => { clearTimeout(x); x = setTimeout(f, 400); }; };

export async function openBook(b, from, cb, at) {
  if (R) return; toast(''); R = new Reader(b, from, cb, at); if (!hosted) try { history.pushState({ book: 1 }, ''); } catch {} await R.start();
}
// the phone's Back button or gesture closes the book instead of leaving the app
addEventListener('popstate', () => R?.close(true));
export const closeBook = () => R?.close();
class Reader {
  constructor(b, from, cb, at) {
    this.b = b; this.from = from; this.cb = cb; this.views = new Map(); this.texts = new Map(); this.zoom = 1; this.color = pref.get('color', 'yellow'); this.tool = 'sel'; this.query = '';
    this.ratio = b.ph / b.pw; this.mode = pref.get('mode', 'book'); this.sides = pref.get('sides', 'auto'); this.light = pref.get('light', 'day'); this.page = clamp(b.page || 1, 1, b.pages);
    if (at) { this.page = clamp(at.page, 1, b.pages); this.peek = this.page; this.flash = at.id; setTimeout(() => { this.flash = null; }, 6000); }   // a visit from the notes shelf leaves the reading place alone
    this.hands = new Hands(this); this.penSeen = pref.get('pen', false) && Math.min(innerWidth, innerHeight) >= 600;     /* on a phone a pen tried once must not switch the finger off for good */ this.finger = pref.get('finger', null); this.pcolor = pref.get('pcolor', 'black'); this.width = { ink: 2.6, free: 22, ...pref.get('width', {}) }; if (!(this.width.erase >= 1)) this.width.erase = 9; this.whole = pref.get('whole', false);
    this.keepPlace = later(() => b.gone || save(b));
  }
  /** the text tools: a finger or pen drawn across words marks them */
  get marking() { return ['hl', 'ul', 'st'].includes(this.tool); }
  get minZoom() { return this.scroll && innerWidth > 860 ? .6 : 1; }
  get drawing() { return ['ink', 'free', 'erase'].includes(this.tool); }
  get fingerDraws() { return this.finger ?? !this.penSeen; }
  get nativePan() { return this.scroll && !this.drawing && !this.marking; }
  get scroll() { return this.mode === 'scroll'; }
  textOf(n) { if (!this.texts.has(n)) this.texts.set(n, this.doc.getPage(n).then(p => p.getTextContent())); return this.texts.get(n); }
  async start() {
    const b = this.b; this.ui(); document.body.append(this.el); document.documentElement.classList.add('reading'); this.keys = e => this.key(e); addEventListener('keydown', this.keys); this.el.focus();
    this.size0 = [innerWidth, innerHeight]; this.onsize = later(() => { const [w, h0] = this.size0, typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) && document.activeElement.type !== 'range'; if (innerWidth === w && innerHeight < h0 && typing) return; this.size0 = [innerWidth, innerHeight]; this.bar.apply(); this.layout(); });   // the on-screen keyboard is not a new screen size addEventListener('resize', this.onsize);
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
    this.tools = h('div', { class: 'tools', role: 'toolbar' }, ['sel', 'hl', 'ul', 'st', 'note', 'free', 'ink', 'erase'].map(k => B(k, k, e => this.tool === k && k !== 'sel' ? this.options(e) : this.setTool(k), { 'data-k': k })),
      h('button', { type: 'button', class: 'ib', 'aria-label': t('tooloptions'), title: t('tooloptions'), onclick: e => this.options(e) }, this.dot = h('i', { class: 'dot' })),
      B('undo', 'undo', () => this.marks?.undo()), B('redo', 'redo', () => this.marks?.redo()));
    // fingers get their answer the moment they lift, without waiting for the browser to decide it was a tap
    let press = null, acted = -1e9; this.tools.addEventListener('pointerdown', e => { press = { b: e.target.closest('button'), x: e.clientX, y: e.clientY }; });
    this.tools.addEventListener('pointerup', e => { if (press?.b && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 12) { press.b.click(); acted = performance.now(); } press = null; }); this.tools.addEventListener('pointercancel', () => { press = null; });
    this.tools.addEventListener('click', e => { if (e.isTrusted && performance.now() - Math.max(acted, this.bar.dropped || -1e9) < 500) { e.stopPropagation(); e.preventDefault(); } }, true);
    this.side = h('aside', { hidden: true }); this.ztag = h('div', { class: 'ztag', hidden: true }, this.zl = ibtn('back', t('prev'), () => this.turn(-1)), this.zpc = h('button', { type: 'button', title: t('zoomreset'), onclick: () => this.setZoom(1) }), this.zr = ibtn('fwd', t('next'), () => this.turn(1)));
    this.el = h('div', { id: 'reader', tabindex: '-1', role: 'dialog', 'aria-label': b.title, 'data-light': this.light, 'data-tool': 'sel', style: { '--cover': b.look.bg, '--coverink': inkOn(b.look.bg) } }, h('div', { class: 'room' }),
      h('header', {}, B('back', 'back', () => this.close()), h('div', { class: 'who' }, h('b', {}, b.title), h('small', {}, b.author)), B('list', 'panel', () => this.panel(this.tab ? null : 'toc')), B('find', 'find', () => this.panel('srch')), this.bm, B('view', 'view', e => this.viewMenu(e)), B('lamp', 'light', e => this.lightMenu(e)), B('info', 'info', () => this.cb.edit(b))),
      this.stage, this.ztag, this.tools, h('button', { type: 'button', class: 'turn l', 'aria-label': t('prev'), onclick: () => this.turn(-1) }, icon('back', 30)), h('button', { type: 'button', class: 'turn r', 'aria-label': t('next'), onclick: () => this.turn(1) }, icon('fwd', 30)),
      h('footer', {}, B('minus', 'zoomout', () => this.setZoom(this.zoom / 1.2)), B('plus', 'zoomin', () => this.setZoom(this.zoom * 1.2)), this.slide, h('span', { class: 'no' }, this.num, h('span', {}, `/ ${b.pages}`))), this.side);
    this.bar = new Palette(this.tools, this.el, () => this.layout()); this.setTool('sel');
    // the same for the page arrows and the buttons below: right after a stroke a browser may never report the tap as a click
    for (const box of this.el.querySelectorAll('.ztag, .turn, footer')) {
      let at = null, done = -1e9; box.addEventListener('pointerdown', e => { at = e.pointerType === 'mouse' ? null : { b: e.target.closest('button'), x: e.clientX, y: e.clientY }; });
      box.addEventListener('pointerup', e => { if (at?.b && !at.b.disabled && Math.hypot(e.clientX - at.x, e.clientY - at.y) < 14) { done = performance.now(); at.b.click(); } at = null; }); box.addEventListener('pointercancel', () => { at = null; });
      box.addEventListener('click', e => { if (e.isTrusted && performance.now() - done < 500 && e.target.closest('button')) { e.stopPropagation(); e.preventDefault(); } }, true);
    }
    const S = this.stage; this.ring = h('i', { class: 'ring', hidden: true }); this.el.append(this.ring);
    S.addEventListener('pointerdown', e => this.down(e));
    S.addEventListener('pointermove', e => { if (this.hands.on.has(e.pointerId)) this.hands.move(e); else { if (this.tool === 'erase' && e.pointerType !== 'touch') this.showRing(e); if (e.pointerType === 'mouse') this.hover(e); } });
    S.addEventListener('mousedown', e => { if (this.held) e.preventDefault(); });   // a press on blank paper starts no text selection
    const lift = (e, off) => { if (e.pointerType === 'pen' && this.hands.penDown) this.hands.pen(false); if (this.hands.up(e, off)) { this.drew = false; this.gesture = true; } if (!off) setTimeout(() => this.up(e), 0); };
    S.addEventListener('pointerup', e => lift(e)); S.addEventListener('pointercancel', e => lift(e, true)); S.addEventListener('pointerleave', () => { this.ring.hidden = true; this.aim(0); });
    // when the last finger is up nothing may stay behind, whatever the browser did with its pointer events
    this.empty = e => { this.nt = e.touches.length; if (!this.nt) setTimeout(() => { if (this.gone || this.nt) return; if (this.hands.on.size) this.hands.clear(); this.hands.palm.clear(); }, 60); }; for (const k of ['touchstart', 'touchend', 'touchcancel']) addEventListener(k, this.empty, { passive: true });
    // in the plain scroll the browser moves the page itself; two fingers are read from the touches, which keep coming after it has taken over
    const tw = e => this.hands.two([...e.touches].slice(0, 2).map(q => ({ x: q.clientX, y: q.clientY })));
    S.addEventListener('touchstart', e => { if (e.touches.length < 2) return; if (e.cancelable) e.preventDefault(); if (this.nativePan && !this.hands.pinch) { S.style.overflow = 'hidden'; this.hands.startPinch(tw(e)); this.fingers = true; } }, { passive: false });
    S.addEventListener('touchmove', e => { if (this.fingers && e.touches.length > 1) { if (e.cancelable) e.preventDefault(); if (this.hands.pinch) this.hands.movePinch(tw(e)); } }, { passive: false });
    for (const k of ['touchend', 'touchcancel']) S.addEventListener(k, e => { if (this.fingers && e.touches.length < 2) { this.fingers = false; S.style.overflow = ''; if (this.hands.pinch) this.hands.endPinch(); this.gesture = true; setTimeout(() => { this.gesture = false; }, 80); } });
    for (const k of ['gesturestart', 'gesturechange']) this.el.addEventListener(k, e => e.preventDefault()); S.addEventListener('contextmenu', e => { if (this.by !== 'mouse' && (this.drawing || this.marking)) e.preventDefault(); });
    this.stage.addEventListener('wheel', e => this.wheel(e), { passive: false }); this.stage.addEventListener('scroll', () => { this.scrolled(); if (this.zoom > 1) this.crisp(); }, { passive: true });
    this.selTimer = 0; this.onsel = () => { clearTimeout(this.selTimer); if (this.by !== 'mouse' && !this.drew) this.selTimer = setTimeout(() => this.selected(), 500); }; document.addEventListener('selectionchange', this.onsel);
  }
  menu(e, L, cur, pick) { popover(e.currentTarget.getBoundingClientRect(), h('div', { class: 'menu' }, L.map(k => k === '-' ? h('hr') : h('button', { type: 'button', class: cur.includes(k) ? 'on' : null, onclick: () => { closePop(); pick(k); } }, LIGHTS.includes(k) && h('i', { class: 'lt ' + k }), t(LIGHTS.includes(k) ? k : 'v_' + k)))), { below: true }); }
  lightMenu(e) { this.menu(e, LIGHTS, [this.light], k => { this.light = k; pref.set('light', k); this.el.dataset.light = k; }); }
  viewMenu(e) { this.menu(e, ['book', 'scroll', '-', 'auto', 'one', 'two'], [this.mode, this.sides], k => { if (['book', 'scroll'].includes(k)) pref.set('mode', this.mode = k); else { pref.set('sides', this.sides = k); pref.set('mode', this.mode = 'book'); } this.zoom = 1; this.zoomTag(); this.touchRule(); this.layout(); }); }
  // ---- opening and closing: the cover travels from the shelf and swings open
  fly(opening) {
    if (calm() || !this.from?.isConnected) { this.el.classList.add('open'); return null; }
    const a = this.from.getBoundingClientRect(), H = Math.min(innerHeight - 170, 760), W = Math.min(H / this.ratio, innerWidth * .8), two = innerWidth > 900;
    const img = h('img', { alt: '' }), f = h('div', { class: 'fly', style: { width: W + 'px', height: H + 'px', background: this.b.look.bg } }, img); coverUrl(this.b.id).then(u => img.src = u); document.body.append(f);
    const x = innerWidth / 2 - (two ? 0 : W / 2), y = (innerHeight - H) / 2 - 8;
    const run = f.animate([{ transform: `translate(${a.left}px,${a.top}px) scale(${a.width / W},${a.height / H})`, opacity: .4 }, { opacity: 1, offset: .25 }, { transform: `translate(${x}px,${y}px) scale(1)` }], { duration: 620, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'both' });
    return async () => { await run.finished; f.style.transformOrigin = '0 50%'; this.el.classList.add('open'); await f.animate([{ transform: `translate(${x}px,${y}px) perspective(2200px) rotateY(0)`, opacity: 1 }, { opacity: 1, offset: .6 }, { transform: `translate(${x}px,${y}px) perspective(2200px) rotateY(-150deg)`, opacity: 0 }], { duration: 620, easing: 'ease-in-out', fill: 'both' }).finished; f.remove(); };
  }
  async close(back) {
    if (this.gone) return; this.gone = true; if (!back && !hosted && history.state?.book) history.back(); for (const k of ['touchstart', 'touchend', 'touchcancel']) removeEventListener(k, this.empty); closePop(); clearTimeout(this.selTimer); getSelection().removeAllRanges(); removeEventListener('keydown', this.keys); removeEventListener('resize', this.onsize); document.removeEventListener('selectionchange', this.onsel);
    for (const f of document.querySelectorAll('.fly')) f.remove();
    if (!this.b.gone) await save(this.b).catch(() => {}); document.documentElement.classList.remove('reading'); this.cb.closed();
    const at = document.querySelector(`[data-id="${this.b.id}"]`); at?.focus({ preventScroll: true });
    if (!calm()) await this.el.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.96)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished;
    this.io?.disconnect(); this.el.remove(); for (const v of this.views.values()) v.free(); R = null; this.doc?.loadingTask.destroy();
  }
  // ---- layout
  get two() { return !this.scroll && (this.sides === 'two' || this.sides === 'auto' && this.stage.clientWidth > 860 && this.stage.clientWidth / this.stage.clientHeight > 1.02) && this.b.pages > 1; }
  async layout(first, held) {
    if (!this.doc) return; closePop(); this.turning?.quick(); this.io?.disconnect(); this.seeds = new Map(); this.seedDt = new Map(); for (const v of this.views.values()) { v.drop(); if (v.el.classList.contains('drawn')) this.seeds.set(v.n, v.canvas); if (v.dt) this.seedDt.set(v.n, v.dt); } this.views.clear(); this.stage.replaceChildren(); this.touchRule(); clearTimeout(this.seedT); this.seedT = setTimeout(() => { const used = new Set([...this.views.values()].map(v => v.canvas)); for (const c of this.seeds?.values() || []) if (!used.has(c)) c.width = c.height = 0; this.seeds = null; const kept = new Set([...this.views.values()].map(v => v.dt?.c)); for (const d of this.seedDt?.values() || []) if (!kept.has(d.c)) d.c.width = d.c.height = 0; this.seedDt = null; }, 1500);
    this.el.classList.toggle('scrolling', this.scroll); const sw = this.stage.clientWidth, sh = this.stage.clientHeight;
    if (this.scroll) {
      const w = Math.min(sw - 24, 820) * this.zoom, col = h('div', { class: 'col' }); this.stage.append(col);
      for (let n = 1; n <= this.b.pages; n++) { const v = new PageView(this, n, w, w * this.ratio); this.views.set(n, v); col.append(v.el); }
      this.io = new IntersectionObserver(es => { for (const e of es) { const v = e.target._v; if (e.isIntersecting) v.render(); else if (v.ready && Math.abs(v.n - this.page) > (this.zoom > 1.5 ? 2 : 8)) this.swap(v); } }, { root: this.stage, rootMargin: this.zoom > 1.5 ? '300px 0px' : '900px 0px' });
      for (const v of this.views.values()) this.io.observe(v.el);
      this.quiet = true; this.stage.scrollTop = this.views.get(this.page).el.offsetTop - 12; setTimeout(() => this.quiet = false, 120); this.place(this.page); held?.(); return;
    }
    this.is2 = this.two; this.stage.classList.toggle('fit', this.zoom === 1); const side = innerWidth > 860 ? 196 : sw > 560 ? 84 : 24; let H = sh - 34, W = H / this.ratio; const max = (sw - side) / (this.is2 ? 2 : 1); if (W > max) { W = max; H = W * this.ratio; }
    this.W = Math.floor(W * this.zoom); this.H = Math.floor(H * this.zoom);
    this.l = h('div', { class: 'slot l' }); this.rr = h('div', { class: 'slot r' }); this.sl = h('i', { class: 'edge l' }); this.sr = h('i', { class: 'edge r' });
    this.bookEl = h('div', { class: 'book' + (this.is2 ? ' two' : ''), style: { width: this.W * (this.is2 ? 2 : 1) + 'px', height: this.H + 'px' } }, h('div', { class: 'boards' }), this.sl, this.sr, this.is2 && this.l, this.rr, h('div', { class: 'fold' }));
    this.stage.append(this.bookEl); const ready = this.show(this.page, first); if (held) held(); else if (this.zoom > 1) { this.stage.scrollLeft = (this.stage.scrollWidth - sw) / 2; this.stage.scrollTop = 0; } await ready;
  }
  swap(v) { const n = new PageView(this, v.n, v.w, v.H); n.size(v.ratio); this.io.unobserve(v.el); v.task?.cancel(); v.el.replaceWith(n.el); v.free(); this.views.set(v.n, n); this.io.observe(n.el); }
  /** soon: a neighbour drawn ahead of time, in modest detail when zoomed so a phone's memory lasts */
  view(n, soon) {
    if (n < 1 || n > this.b.pages) return null; let v = this.views.get(n); if (!v) this.views.set(n, v = new PageView(this, n, this.W, this.H)); v.used = performance.now(); v.render(!soon); return v;
  }
  pair(p) { return this.is2 ? [p - p % 2, p - p % 2 + 1] : [0, p]; }
  blank(l) { return h('div', { class: 'page endp ' + (l ? 'l' : 'r'), style: { width: this.W + 'px', height: this.H + 'px' } }); }
  el1(n, l) { return this.view(n)?.el || this.blank(l); }
  async show(p, hold) {
    const [a, b] = this.pair(p); if (this.is2) this.l.replaceChildren(this.el1(a, true)); this.rr.replaceChildren(this.el1(b)); this.place(p);
    if (hold) await Promise.race([Promise.all([this.views.get(a)?.ready, this.views.get(b)?.ready]), wait(2500)]); this.near();
  }
  near() { const [a, b] = this.pair(this.page), k = this.is2 ? 2 : 1; setTimeout(() => { if (this.gone || this.scroll) return; for (const n of [b + 1, b + k, a - 1, b - k]) this.view(n, true); this.trim(); }, 180); }
  trim() { const keep = this.pair(this.page), L = [...this.views.values()].filter(v => !keep.includes(v.n)).sort((x, y) => x.used - y.used); while (L.length > (this.zoom > 1 || innerWidth <= 860 ? 4 : 8)) { const v = L.shift(); v.drop(); v.free(); this.views.delete(v.n); } }
  place(p) {
    this.page = p; if (this.peek && this.pair(this.peek)[1] !== this.pair(p)[1]) this.peek = 0; const b = this.b, last = this.is2 && !this.scroll ? Math.min(b.pages, this.pair(p)[1]) : p; if (this.bookEl && this.handy) this.zoomTag(); if (!this.peek) b.page = p; if (!this.peek && last >= b.pages && b.pages > 1 && b.status !== 'done') { b.status = 'done'; toast(t('finished')); }
    this.num.value = p; this.slide.value = p; this.slide.style.setProperty('--f', (p - 1) / Math.max(1, b.pages - 1) * 100 + '%'); this.bm.classList.toggle('on', this.pages().some(n => b.bookmarks.includes(n)));
    if (this.sl) { const thick = clamp(b.pages / 40, 3, 13), f = p / b.pages; this.sl.style.setProperty('--t', this.is2 ? thick * f + 2 + 'px' : '0px'); this.sr.style.setProperty('--t', thick * (1 - f) + 2 + 'px'); } this.keepPlace();
  }
  pages() { return this.is2 && !this.scroll ? this.pair(this.page).filter(n => n > 0 && n <= this.b.pages) : [this.page]; }
  go(p) {
    p = clamp(p, 1, this.b.pages); if (this.scroll) { const v = this.views.get(p); this.stage.scrollTo({ top: v.el.offsetTop - 12 }); this.place(p); return; }
    const a = this.pair(this.page), b = this.pair(p); if (a[1] === b[1]) return this.place(p); this.leaf(p, b[1] > a[1] ? 1 : -1);
  }
  /** the page a turn leads to, or 0 at either end of the book */
  next(d) { const [a, b] = this.pair(this.page); let n = this.is2 ? a + d * 2 : b + d; if (this.is2 && n === 0) n = 1; return n < 1 || n > this.b.pages ? 0 : n; }
  turn(d) {
    if (this.scroll) return this.stage.scrollBy({ top: d * this.stage.clientHeight * .9, behavior: calm() ? 'auto' : 'smooth' });
    this.turning?.quick(); const n = this.next(d); if (n) this.zoom > 1 && this.handy ? this.glide(n, d) : this.leaf(n, d);
  }
  leaf(p, d) { this.turning?.quick(); if (calm()) return this.show(p); this.fold(p, d).end(true); }
  /** Lift a sheet. to(0..1) moves it, end(true) lays it down on the other side, end(false) lets it fall back. */
  fold(p, d, hand) {
    this.turning?.quick(); closePop(); getSelection().removeAllRanges();
    const [na, nb] = this.pair(p), two = this.is2, L = h('div', { class: 'leaf ' + (d > 0 ? 'f' : 'b') + (two ? '' : ' slide'), style: { width: this.W + 'px', height: this.H + 'px' } }), front = h('div', { class: 'face' }), back = two && h('div', { class: 'face back' });
    let was, back1;
    if (two) { const from = d > 0 ? this.rr : this.l; was = from.firstChild; front.append(was); back1 = d > 0 ? this.el1(na, true) : this.el1(nb); from.replaceChildren(d > 0 ? this.el1(nb) : this.el1(na, true)); back.append(back1, h('i')); front.append(h('i')); }
    else if (d > 0) { was = this.rr.firstChild; front.append(was); this.rr.replaceChildren(this.el1(nb)); } else { was = this.el1(nb); front.append(was); }
    L.append(...[front, back].filter(Boolean)); this.bookEl.append(L);
    const shades = L.querySelectorAll('i'), draw = k => { T.at = k; L.style.transform = two ? `rotateY(${k * (d > 0 ? -180 : 180)}deg)` : `translateX(${-106 * (d > 0 ? k : 1 - k)}%)`; const o = Math.sin(Math.PI * k); for (const i of shades) i.style.opacity = o; };
    let raf, goal = false, over = false, placed = false;
    const finish = () => {
      if (over) return; over = true; cancelAnimationFrame(raf); this.turning = null;
      if (goal) { if (two) (d > 0 ? this.l : this.rr).replaceChildren(back1); else if (d < 0) this.rr.replaceChildren(was); if (!placed) this.place(p); }
      else if (two) (d > 0 ? this.rr : this.l).replaceChildren(was); else if (d > 0) this.rr.replaceChildren(was);
      L.remove(); this.near();
    };
    const T = this.turning = { at: 0, to: k => { if (!raf) draw(k); }, quick: finish, end: ok => {
      goal = ok; if (ok) { placed = true; this.place(p); } const from = T.at, to = ok ? 1 : 0, ms = hand ? Math.max(130, 430 * Math.abs(to - from)) : two ? 620 : 340, t0 = performance.now();
      const go = now => { const k = clamp((now - t0) / ms, 0, 1), e = hand ? 1 - (1 - k) ** 3 : k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2; draw(from + (to - from) * e); if (k < 1) raf = requestAnimationFrame(go); else finish(); }; raf = requestAnimationFrame(go);
    } };
    draw(0); return T;
  }
  /** Remember what lies under a point, to put it back there after the layout changes. */
  anchor(cx, cy) {
    const v = this.scroll ? (document.elementFromPoint(cx, cy)?.closest?.('.page')?._v || this.views.get(this.page)) : null, el = v ? v.el : this.bookEl, r = el.getBoundingClientRect(), fx = (cx - r.left) / r.width, fy = (cy - r.top) / r.height;
    return (x = cx, y = cy) => { const q = (v ? this.views.get(v.n).el : this.bookEl).getBoundingClientRect(); this.stage.scrollLeft += q.left + fx * q.width - x; this.stage.scrollTop += q.top + fy * q.height - y; };
  }
  /** Once the page has come to rest, sharpen what is on the screen and let go of the sharp pictures of pages left behind. */
  crisp(ms = 70) { if (!this.handy) return; clearTimeout(this.ct); this.ct = setTimeout(() => { if (this.gone || !this.doc) return; if (this.hands.pinch || this.hands.on.size || this.abort) return this.crisp(120);      // never in the way of a moving finger or pen
      const here = this.scroll ? [this.page - 1, this.page, this.page + 1, this.page + 2] : this.pair(this.page); for (const v of this.views.values()) if (here.includes(v.n)) v.detail(); else if (v.dt || v.next) v.plain(); }, ms); }
  /** Held in the hand: a phone or tablet, not a computer with a mouse. */
  get handy() { return matchMedia('(pointer:coarse)').matches; }
  /** Zoomed in by hand: the next page slides into the same window, at its top (or its end, when going back by pulling down). */
  glide(n, d, end) {
    this.turning?.quick(); closePop(); getSelection().removeAllRanges(); const S = this.stage, room = S.scrollWidth - S.clientWidth, left = room < S.clientWidth * .35 ? S.scrollLeft : 0;
    this.show(n); S.scrollLeft = left; S.scrollTop = end ? S.scrollHeight : 0; this.crisp(0);
    if (!calm()) this.bookEl.animate([{ transform: `translateX(${d * 56}px)`, opacity: .35 }, { transform: 'none', opacity: 1 }], { duration: 190, easing: 'cubic-bezier(.2,.7,.3,1)' });
  }
  /** Pulling past an edge: the page gives a little, and the arrow lights once letting go would turn. */
  give(x, y, d) { this.bookEl.style.transform = x || y ? `translate(${x}px,${y}px)` : ''; this.zl.classList.toggle('go', d < 0); this.zr.classList.toggle('go', d > 0); }
  zoomTag(z = this.zoom) { this.ztag.hidden = Math.abs(z - 1) < .04; this.zpc.textContent = new Intl.NumberFormat(getLang(), { style: 'percent' }).format(z); const on = this.handy && !this.scroll; this.ztag.classList.toggle('handy', on); this.zl.hidden = this.zr.hidden = !on; if (on && this.bookEl) { this.zl.disabled = !this.next(-1); this.zr.disabled = !this.next(1); } }
  setZoom(z, held) { z = clamp(z, this.minZoom, 4); if (Math.abs(z - 1) < .05) z = 1; if (z === this.zoom) return; this.zoom = z; this.zoomTag(); this.layout(false, held); this.crisp(30); }
  scrolled() { if (!this.scroll || this.quiet || this.sq) return; this.sq = requestAnimationFrame(() => { this.sq = 0; const m = this.stage.scrollTop + this.stage.clientHeight * .4; let lo = 1, hi = this.b.pages; while (lo < hi) { const k = lo + hi + 1 >> 1; this.views.get(k).el.offsetTop <= m ? lo = k : hi = k - 1; } if (this.stage.scrollTop + this.stage.clientHeight >= this.stage.scrollHeight - 4) lo = this.b.pages; if (lo !== this.page) this.place(lo); }); }
  wheel(e) {
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); if (this.wz) return; this.wz = setTimeout(() => this.wz = 0, 120); return this.setZoom(this.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), this.anchor(e.clientX, e.clientY)); }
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
  touchRule() { this.el.dataset.ta = this.nativePan ? 'pan' : 'none'; }
  setTool(k) { this.abort?.(); getSelection().removeAllRanges(); this.tool = k; if (this.el) { this.el.dataset.tool = k; this.touchRule(); } this.ring && (this.ring.hidden = true); this.showColor(); for (const b of this.tools.querySelectorAll('[data-k]')) { b.classList.toggle('on', b.dataset.k === k); b.setAttribute('aria-pressed', b.dataset.k === k); } if (k === 'note') toast(t('notehint')); }
  showColor() { const c = this.tool === 'ink' ? INKS[this.pcolor] : COLORS[this.color]; this.dot.style.setProperty('--c', c); this.bar?.show(this.tool, ['sel', 'erase'].includes(this.tool) ? null : c); }
  setColor(c) { if (this.tool === 'ink') pref.set('pcolor', this.pcolor = c); else pref.set('color', this.color = c); this.showColor(); }
  /** Colour, thickness and touch settings of the tool in hand. */
  options(e) {
    const k = this.tool, seg = (L, cur, pick) => h('div', { class: 'seg' }, L.map(([v, n]) => h('button', { type: 'button', class: v === cur ? 'on' : null, onclick: x => { for (const b of x.currentTarget.parentNode.children) b.classList.toggle('on', b === x.currentTarget); pick(v); } }, t(n))));
    popover(e.currentTarget.getBoundingClientRect(), [k !== 'erase' && h('div', { class: 'row' }, dots(k === 'ink' ? this.pcolor : this.color, c => this.setColor(c), k === 'ink' ? PENS : COLORS)), SIZES[k] && h('div', { class: 'row' }, sizes(k, this.width[k], w => { this.width[k] = w; pref.set('width', this.width); })),
      k === 'erase' && seg([[false, 'er_part'], [true, 'er_whole']], this.whole, v => pref.set('whole', this.whole = v)), this.drawing && (this.penSeen || navigator.maxTouchPoints > 0) && [h('small', {}, t('fingerq')), seg([[true, 'f_draw'], [false, 'f_move']], this.fingerDraws, v => pref.set('finger', this.finger = v))]], { cls: 'op' });
  }
  showRing(e) { const p = this.spot(e); this.ring.hidden = !p; if (p) { const d = this.width.erase * 2; this.ring.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - d / 2}px;top:${e.clientY - d / 2}px`; } }
  spot(e, s = e.target.closest?.('.sheet')) { if (!s?.isConnected) return null; const v = s.parentNode._v, r = s.getBoundingClientRect(); return { v, x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; }
  /** True where a mouse press is not meant for words, a mark or a drawing: the room around the book, margins, empty and scanned paper. */
  bare(e) {
    const S = this.stage, b = S.getBoundingClientRect(); if (e.clientX - b.left > S.clientWidth || e.clientY - b.top > S.clientHeight || e.target.closest?.('.pin')) return false;   // scrollbars, note pins
    const p = this.spot(e); if (!p) return true; if (this.drawing || this.tool === 'note' || hit(this.marks.of(p.v.n), p.x, p.y, p.v.ratio)) return false; if (e.target.closest('.textLayer span')) return false;
    // a margin beside, above or below the text counts as blank; the gaps between lines and paragraphs do not
    let l = 1e9, r = -1e9, u = 1e9, d = -1e9; for (const s of p.v.el.querySelectorAll('.textLayer span:not(.markedContent)')) { const q = s.getBoundingClientRect(); if (!q.width || !s.textContent.trim()) continue; if (e.clientY > q.top - 30 && e.clientY < q.bottom + 30) { l = Math.min(l, q.left); r = Math.max(r, q.right); } if (e.clientX > q.left - 20 && e.clientX < q.right + 20) { u = Math.min(u, q.top); d = Math.max(d, q.bottom); } }
    return !(e.clientX > l - 14 && e.clientX < r + 14 && e.clientY > u - 20 && e.clientY < d + 20);
  }
  sideOf(x) { const r = this.bookEl.getBoundingClientRect(); return x < r.left + r.width / 2 ? -1 : 1; }
  /** the arrow at the side a click would turn to lights up; the pointer itself stays as it is */
  aim(d) { for (const k of ['l', 'r']) this.el.classList.toggle('aim-' + k, k === (d < 0 ? 'l' : d > 0 ? 'r' : '')); this.el.classList.toggle('canpan', d === 'pan'); }
  hover(e) { if (this.hv || e.buttons) return; this.hv = requestAnimationFrame(() => { this.hv = 0; if (this.gone || !this.marks || !this.doc) return; if (!this.bare(e)) return this.aim(0); if (this.scroll || this.zoom > 1) return this.aim(this.zoom > 1 ? 'pan' : 0); const d = this.sideOf(e.clientX); this.aim(this.next(d) ? d : 0); }); }
  down(e) {
    const type = e.pointerType, touch = type === 'touch', S = this.stage, pin = e.target.closest?.('.pin'); this.by = type; this.el.dataset.by = type;
    if (e.isPrimary && this.abort) this.abort();      // a stroke whose end never arrived
    this.held = false; this.gesture = false; this.drew = false; this.sheet0 = e.target.closest?.('.sheet'); this.pin0 = pin; this.from0 = [e.clientX, e.clientY, performance.now()];
    if (!this.doc || !this.marks) return;
    if (type === 'mouse' && e.button === 0 && this.bare(e)) {
      this.held = true; this.calmed = !getSelection().isCollapsed || performance.now() - popShut < 60; getSelection().removeAllRanges(); if (/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) this.el.focus({ preventScroll: true }); S.setPointerCapture(e.pointerId); return this.hands.down(e);
    }
    const p = this.spot(e), work = this.drawing || this.marking && type !== 'mouse';
    if (type === 'pen' && work) { if (!this.penSeen) { pref.set('pen', this.penSeen = true); if (this.finger == null) toast(t('penfound')); } this.abort?.(); this.hands.pen(true); }
    // The stage keeps hold of the finger: pages are redrawn under it, and events sent to a page that is gone would be lost.
    if (type !== 'mouse' && !pin && !(this.nativePan && touch)) try { S.setPointerCapture(e.pointerId); } catch {}
    if (touch || type === 'pen' && !work) { this.hands.down(e); if (work && touch && !this.fingerDraws && !this.hinted) { this.hinted = true; toast(t('fingeroff')); } if (this.hands.on.size !== 1 || !work || !this.fingerDraws) return; }
    if (e.button > 0 && e.button !== 5 || !work || pin && !touch || !p) return;
    if (this.marking && e.button !== 5) return this.sweep(e, p.v); e.preventDefault(); this.stroke(e, p, this.tool);
  }
  /** Follow one pointer until it lifts. move(e) for every step, end(ok) once; this.abort() gives up. */
  track(id, move, end) {
    const S = this.stage, mv = q => { if (q.pointerId === id) move(q); }, stop = ok => q => { if (q && q.pointerId !== id) return; S.removeEventListener('pointermove', mv); S.removeEventListener('pointerup', done); S.removeEventListener('pointercancel', drop); this.abort = null; end(ok); }, done = stop(true), drop = stop(false);
    S.addEventListener('pointermove', mv); S.addEventListener('pointerup', done); S.addEventListener('pointercancel', drop); this.abort = () => drop();
  }
  /** Highlight, underline or strike the words between the start of the drag and the finger. */
  sweep(e, v) {
    if (!v.text) return; const W = v.words(), kind = this.tool, B = v.sheet.getBoundingClientRect(), at = q => [(q.clientX - B.left) / B.width, (q.clientY - B.top) / B.height];
    if (!W.length) { if (kind === 'hl') { e.preventDefault(); return this.stroke(e, this.spot(e), 'free'); } return toast(t('notextpage')); }      // a scanned page has no words: paint instead
    const near = ([x, y]) => { let best = 0, far = 1e9; W.forEach(({ r: [a, b, w, hh] }, i) => { const dx = Math.max(a - x, 0, x - a - w), dy = Math.max(b - y, 0, y - b - hh) * v.ratio, d = Math.hypot(dx, dy * 3); if (d < far) { far = d; best = i; } }); return [best, far * B.width]; };
    const p0 = at(e), [i0, far0] = near(p0); if (far0 > 34) return;       // started on blank paper: that is a page turn
    const live = v.live(), R = 1000 * v.ratio; let i1 = i0, moved = false, raf = 0; const [x0, y0] = [e.clientX, e.clientY];
    const range = () => { const [a, z] = i0 < i1 ? [W[i0], W[i1]] : [W[i1], W[i0]], g = document.createRange(); g.setStart(a.node, a.from); g.setEnd(z.node, z.to); return g; };
    const show = () => { raf = 0; const L = []; for (const w of W.slice(Math.min(i0, i1), Math.max(i0, i1) + 1)) { const l = L[L.length - 1], [a, b, ww, hh] = w.r; if (l && Math.abs(l[1] - b) < hh * .5 && a > l[0]) l[2] = a + ww - l[0]; else L.push([a, b, ww, hh]); } live.paint([{ kind, color: this.color, rects: L }], R); };
    this.drew = true;
    this.track(e.pointerId, q => { if (!moved && Math.hypot(q.clientX - x0, q.clientY - y0) < 7) return; moved = true; i1 = near(at(q))[0]; raf ||= requestAnimationFrame(show); }, ok => {
      cancelAnimationFrame(raf); live.remove(); if (!moved) { this.drew = false; return; } if (!ok) return; const L = readSelection([v], range()); if (L.length) this.marks.add(...L.map(s => ({ kind, color: this.color, ...s })));
    });
  }
  /** Pen, free highlighter and eraser. */
  stroke(e, p, tool) {
    const id = e.pointerId, v = p.v, box = v.sheet.getBoundingClientRect(), rubbing = tool === 'erase' || e.button === 5 || (e.buttons & 32) > 0, press = e.pointerType === 'pen' && tool === 'ink' && e.pressure > 0 && e.pressure !== .5;
    const at = q => [clamp((q.clientX - box.left) / box.width, 0, 1), clamp((q.clientY - box.top) / box.height, 0, 1)], n5 = a => a.map(n => +n.toFixed(5));
    let move, end;
    if (!rubbing) {
      const kind = tool, m = { kind, page: v.n, color: kind === 'ink' ? this.pcolor : this.color, w: this.width[kind], pts: [n5(press ? [...at(e), e.pressure] : at(e))] }, live = v.live(), R = 1000 * v.ratio;
      let raf = 0; const show = () => { raf = 0; live.paint([m], R); }; show(); let soft = at(e), tip = soft;
      move = q => { const C = q.getCoalescedEvents?.() || []; for (const c of C.length ? C : [q]) { tip = at(c); soft = soft.map((a, i) => a + (tip[i] - a) * .62); const l = m.pts[m.pts.length - 1]; if (Math.hypot(soft[0] - l[0], (soft[1] - l[1]) * v.ratio) > .0011) m.pts.push(n5(press ? [...soft, c.pressure || l[2]] : soft)); } raf ||= requestAnimationFrame(show); };
      end = ok => { cancelAnimationFrame(raf); live.remove(); if (!ok) return; const l = m.pts[m.pts.length - 1]; if (Math.hypot(tip[0] - l[0], tip[1] - l[1]) > .0006) m.pts.push(n5(press ? [...tip, l[2]] : tip)); this.marks.add(m); };
    } else {
      // work on a copy while rubbing; one undo step at the end
      let list = this.marks.of(v.n), last = at(e); const orig = new Set(list), r = this.width.erase / box.width;     /* the eraser keeps its size on the screen, so zooming in makes it finer */
      const rub = (x, y) => { let hitAny = false; list = list.flatMap(m => { if (m.kind === 'note') return [m]; const ink = drawn(m); if (this.whole) { if (!hit([m], x, y, v.ratio, r)) return [m]; hitAny = true; return []; } const c = ink ? cut(m, x, y, r, v.ratio) : cutText(m, x, y, v, 2 / box.width); if (!c) return [m]; hitAny = true; return ink ? c.map((pts, i) => ({ ...m, id: null, pts, note: i ? '' : m.note })) : c; }); return hitAny; };
      const go = q => { const p = at(q), n = Math.max(1, Math.ceil(Math.hypot(p[0] - last[0], (p[1] - last[1]) * v.ratio) / Math.min(r * .7, 4 / box.width))); let any = false; for (let i = 1; i <= n; i++) any = rub(last[0] + (p[0] - last[0]) * i / n, last[1] + (p[1] - last[1]) * i / n) || any; last = p; if (any) { v.over = list; v.marks(); } this.showRing(q); };
      move = go; go(e); end = ok => { v.over = null; if (e.pointerType !== 'mouse') this.ring.hidden = true; const now = new Set(list), gone = [...orig].filter(m => !now.has(m)), made = list.filter(m => !orig.has(m)).map(m => this.marks.fresh(m)); if (ok && gone.length) this.marks.step([...gone.map(m => [m, null]), ...made.map(m => [null, m])]); else v.marks(); };
    }
    this.drew = true; this.track(id, move, end);
  }
  up(e) {
    if (this.gesture) { this.gesture = false; return; } if (this.drew) { this.drew = false; return; } if (this.gone) return; const [x0, y0, t0] = this.from0 || [0, 0, 0], dx = e.clientX - x0, dy = e.clientY - y0;
    if (!getSelection().isCollapsed) return this.selected();
    if (Math.hypot(dx, dy) > 6 || this.pin0) return;
    if (this.held) { this.held = false; if (this.tool === 'note') this.setTool('sel'); else if (!this.calmed && !this.scroll && this.zoom === 1) this.turn(this.sideOf(e.clientX)); return; }   // the first click only puts away a selection or a small window
    const p = this.spot(e, this.sheet0), found = p && this.tool !== 'note' && !this.drawing && hit(this.marks.of(p.v.n), p.x, p.y, p.v.ratio);
    if (e.pointerType !== 'mouse' && !found && this.tool !== 'note' && performance.now() - t0 < 400) {
      const b = this.stage.getBoundingClientRect(), k = (e.clientX - b.left) / b.width, now = performance.now(), again = this.tap && now - this.tap[0] < 320 && Math.hypot(e.clientX - this.tap[1], e.clientY - this.tap[2]) < 30; this.tap = again ? null : [now, e.clientX, e.clientY];
      if (!this.scroll && (k < .15 || k > .85)) return this.turn(k < .5 ? -1 : 1);
      if (again) return this.setZoom(this.zoom > 1 ? 1 : 2.2, this.zoom > 1 && !this.scroll ? null : this.anchor(e.clientX, e.clientY));
    }
    if (!p) return;
    if (this.tool === 'note') { const [m] = this.marks.add({ kind: 'note', page: p.v.n, color: this.color, x: Math.min(.97, p.x), y: p.y, note: '' }); this.setTool('sel'); toast(''); return this.card(m, { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY + 14 }, true); }
    if (found) this.card(found, { left: e.clientX, right: e.clientX, top: e.clientY - 6, bottom: e.clientY + 10 });
  }
  card(m, box, focus) { markCard(this.marks, m, box, focus); }
  selected() {
    if (this.gone || !this.marks) return; const L = readSelection([...this.views.values()].filter(v => v.text?.isConnected)); if (!L.length) return;
    const make = (kind, color = this.color) => { const out = this.marks.add(...L.map(s => ({ kind, color, ...s }))); getSelection().removeAllRanges(); closePop(); return out; };
    if (this.marking) return make(this.tool); if (this.tool !== 'sel') return;
    const r = getSelection().getRangeAt(0).getClientRects(), z = r[r.length - 1], box = { left: r[0].left, right: z.right, top: Math.min(r[0].top, z.top), bottom: Math.max(z.bottom, r[0].bottom) };
    const pick = c => { pref.set('color', this.color = c); this.showColor(); make('hl', c); };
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
      const M = [...this.marks.list].filter(m => m.text || m.note).sort((a, b) => a.page - b.page || topOf(a) - topOf(b)); if (!M.length) return none('nonotes');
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
