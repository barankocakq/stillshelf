// Fingers on the page: swipe to turn with the sheet following the hand, two fingers to zoom and move, a drag to pan when zoomed.
// The mouse comes here too when it takes hold of blank paper, and a pen when no drawing tool is in hand.
// While a pen draws, and just after, touches are taken for the palm and ignored.
import { clamp } from './util.js';
export class Hands {
  constructor(r) { this.r = r; this.on = new Map(); this.palm = new Set(); this.mode = null; this.penAt = -1e9; }
  get stage() { return this.r.stage; }
  /** Forget every finger. A finger the browser never reported as lifted must not block the next one. */
  clear() { this.on.clear(); this.palm.clear(); if (this.drag) { this.drag.end(false); this.drag = null; } if (this.pinch) this.endPinch(true); this.mode = null; cancelAnimationFrame(this.glide); this.show(); }
  show() { const m = this.mode; this.r.el.classList.toggle('dragging', m === 'turn' || m === 'pan'); }
  pen(down) { this.penDown = down; this.penAt = performance.now(); if (down) { const L = [...this.on.keys()]; this.clear(); for (const id of L) this.palm.add(id); } }
  down(e) {
    if (e.isPrimary && this.on.size) this.clear();     // the first finger of a new touch: nothing else can be down
    if (e.pointerType === 'touch' && (this.penDown || performance.now() - this.penAt < 350)) { this.palm.add(e.pointerId); return; }
    cancelAnimationFrame(this.glide); const now = performance.now();
    this.on.set(e.pointerId, { mouse: e.pointerType === 'mouse', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: now, vx: 0, vy: 0, at: now, over: 0 });
    if (this.on.size === 1) { this.mode = getSelection().isCollapsed ? null : 'none'; return; }
    if (this.on.size === 2) { this.r.abort?.(); this.drag?.end(false); this.drag = null; this.startPinch(this.two()); }
  }
  move(e) {
    const p = this.on.get(e.pointerId); if (!p) return; const now = performance.now(), dt = Math.max(1, now - p.at), dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.vx = p.vx * .6 + dx / dt * .4; p.vy = p.vy * .6 + dy / dt * .4; p.x = e.clientX; p.y = e.clientY; p.at = now;
    if (this.pinch) return this.on.size > 1 && this.movePinch(this.two()); if (this.on.size !== 1 || this.r.abort) return;
    const X = p.x - p.x0, Y = p.y - p.y0, r = this.r, S = this.stage;
    if (!this.mode) {
      if (Math.hypot(X, Y) < 8) return;
      if (r.nativePan && !p.mouse || !getSelection().isCollapsed) this.mode = 'none';
      else if (r.scroll || r.zoom > 1) this.mode = 'pan';
      else if (Math.abs(X) < 12 || Math.abs(X) < .6 * Math.abs(Y)) return;      // not sideways yet; it may still become a turn
      else { this.dir = X < 0 ? 1 : -1; const n = r.next(this.dir); this.mode = n ? 'turn' : 'none'; if (n) this.drag = r.fold(n, this.dir, true); }
      this.show(); p.edge = this.mode === 'pan' && (S.scrollLeft < 2 && X > 0 || S.scrollLeft > S.scrollWidth - S.clientWidth - 2 && X < 0);      // only a pull that begins at the page's edge may leave the page
    }
    if (this.mode === 'pan') { const l = S.scrollLeft; S.scrollLeft -= dx; S.scrollTop -= dy; if (Math.abs(S.scrollLeft - l) < .5) p.over += dx; else p.over = 0; }
    if (this.mode === 'turn') { const far = Math.max(0, -X * this.dir); this.drag.to(r.is2 ? Math.acos(clamp(1 - far * 1.2 / r.W, -1, 1)) / Math.PI : clamp(far / r.W, 0, 1)); }
  }
  /** true when the touch was a gesture or a palm, not a tap */
  up(e, cancelled) {
    if (this.palm.delete(e.pointerId)) return true; const p = this.on.get(e.pointerId); if (!p) return false; this.on.delete(e.pointerId);
    if (this.pinch) { if (this.on.size < 2) { this.endPinch(); this.mode = 'none'; } return true; }
    const m = this.mode, still = performance.now() - p.at > 90; if (!this.on.size) { this.mode = null; this.show(); }
    if (m === 'turn' && this.drag) { const v = still ? 0 : -p.vx * this.dir, d = this.drag; this.drag = null; d.end(!cancelled && v > -.25 && (d.at > .3 || v > .25)); }
    if (m === 'pan' && !cancelled) { if (!this.r.scroll && p.edge && Math.abs(p.over) > 56 && Math.abs(p.over) > .8 * Math.abs(p.y - p.y0)) this.r.turnOver(p.over < 0 ? 1 : -1); else if (!still) this.coast(p.vx, p.vy); }
    return m === 'turn' || m === 'pan';
  }
  coast(vx, vy) { let last = performance.now(); const go = now => { const dt = Math.min(40, now - last); last = now; this.stage.scrollLeft -= vx * dt; this.stage.scrollTop -= vy * dt; const k = Math.exp(-dt / 325); vx *= k; vy *= k; if (Math.hypot(vx, vy) > .02) this.glide = requestAnimationFrame(go); }; this.glide = requestAnimationFrame(go); }
  two([a, b] = [...this.on.values()]) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; }
  startPinch(c) { const el = this.r.scroll ? this.stage.firstElementChild : this.r.bookEl; if (!el || this.pinch) return; this.r.turning?.quick(); const r = el.getBoundingClientRect(); this.pinch = { c, el, s: 1, now: c, hold: this.r.anchor(c.x, c.y) }; el.style.transformOrigin = `${c.x - r.left}px ${c.y - r.top}px`; el.style.willChange = 'transform'; }
  movePinch(c) { const q = this.pinch, z = this.r.zoom; q.s = clamp(c.d / q.c.d, this.r.minZoom * .85 / z, 4 / z); q.now = c; q.raf ||= requestAnimationFrame(() => { q.raf = 0; q.el.style.transform = `translate(${q.now.x - q.c.x}px,${q.now.y - q.c.y}px) scale(${q.s})`; this.r.zoomTag(z * q.s); }); }
  endPinch(drop) {
    const q = this.pinch, r = this.r; this.pinch = null; cancelAnimationFrame(q.raf); q.el.style.transform = q.el.style.willChange = '';
    if (drop) return r.zoomTag();
    if (Math.abs(q.s - 1) < .04) { r.zoomTag(); this.stage.scrollLeft -= q.now.x - q.c.x; this.stage.scrollTop -= q.now.y - q.c.y; return; }
    r.setZoom(r.zoom * q.s, () => q.hold(q.now.x, q.now.y)); r.zoomTag();
  }
}
