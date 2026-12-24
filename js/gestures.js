// Fingers on the page: swipe to turn with the sheet following the hand, two fingers to zoom and move, a drag to pan when zoomed.
// The mouse comes here too when it takes hold of blank paper. A pen never does; while it writes, and just after, touches are taken for the palm and ignored.
import { clamp } from './util.js';
export class Hands {
  constructor(r) { this.r = r; this.on = new Map(); this.palm = new Set(); this.mode = null; this.penAt = -1e9; }
  get stage() { return this.r.stage; }
  pen(down) { this.penDown = down; this.penAt = performance.now(); if (down) { for (const id of this.on.keys()) this.palm.add(id); this.on.clear(); this.drag?.end(false); this.drag = null; this.pinch = null; this.mode = null; cancelAnimationFrame(this.glide); } }
  down(e) {
    if (this.penDown || performance.now() - this.penAt < 350) { this.palm.add(e.pointerId); return; }
    cancelAnimationFrame(this.glide); const now = performance.now();
    this.on.set(e.pointerId, { mouse: e.pointerType === 'mouse', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: now, vx: 0, vy: 0, at: now });
    if (this.on.size === 1) { this.mode = getSelection().isCollapsed ? null : 'none'; return; }
    if (this.on.size === 2) { this.r.abort?.(); this.drag?.end(false); this.drag = null; this.startPinch(); }
  }
  move(e) {
    const p = this.on.get(e.pointerId); if (!p) return; const now = performance.now(), dt = Math.max(1, now - p.at), dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.vx = p.vx * .6 + dx / dt * .4; p.vy = p.vy * .6 + dy / dt * .4; p.x = e.clientX; p.y = e.clientY; p.at = now;
    if (this.pinch) return this.movePinch(); if (this.on.size !== 1 || this.r.abort) return;
    const X = p.x - p.x0, Y = p.y - p.y0, r = this.r;
    if (!this.mode) {
      if (Math.hypot(X, Y) < 9) return;
      if (r.nativePan && !p.mouse || !getSelection().isCollapsed) this.mode = 'none';
      else if (r.scroll || r.zoom > 1) this.mode = 'pan';
      else if (now - p.t > 450 && !p.mouse || Math.abs(X) < 1.1 * Math.abs(Y)) this.mode = 'none';   // a long press selects text; a vertical drag does nothing
      else { this.dir = X < 0 ? 1 : -1; const n = r.next(this.dir); this.mode = n ? 'turn' : 'none'; if (n) { this.stage.setPointerCapture(e.pointerId); this.drag = r.fold(n, this.dir, true); } }
      if (this.mode === 'pan') this.stage.setPointerCapture(e.pointerId);
    }
    if (this.mode === 'pan') { this.stage.scrollLeft -= dx; this.stage.scrollTop -= dy; }
    if (this.mode === 'turn') { const far = Math.max(0, -X * this.dir); this.drag.to(r.is2 ? Math.acos(clamp(1 - far * 1.2 / r.W, -1, 1)) / Math.PI : clamp(far / r.W, 0, 1)); }
  }
  /** true when the touch was a gesture or a palm, not a tap */
  up(e, cancelled) {
    if (this.palm.delete(e.pointerId)) return true; const p = this.on.get(e.pointerId); if (!p) return false; this.on.delete(e.pointerId);
    if (this.pinch) { if (this.on.size < 2) { this.endPinch(); this.mode = 'none'; } return true; }
    const m = this.mode, still = performance.now() - p.at > 90; if (!this.on.size) this.mode = null;
    if (m === 'turn' && this.drag) { const v = still ? 0 : -p.vx * this.dir; this.drag.end(!cancelled && v > -.25 && (this.drag.at > .33 || v > .3)); this.drag = null; }
    if (m === 'pan' && !cancelled && !still) this.coast(p.vx, p.vy);
    return m === 'turn' || m === 'pan';
  }
  coast(vx, vy) { let last = performance.now(); const go = now => { const dt = Math.min(40, now - last); last = now; this.stage.scrollLeft -= vx * dt; this.stage.scrollTop -= vy * dt; const k = Math.exp(-dt / 300); vx *= k; vy *= k; if (Math.hypot(vx, vy) > .02) this.glide = requestAnimationFrame(go); }; this.glide = requestAnimationFrame(go); }
  two() { const [a, b] = [...this.on.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; }
  startPinch() { const c = this.two(), el = this.r.scroll ? this.stage.firstElementChild : this.r.bookEl; if (!el) return; const r = el.getBoundingClientRect(); this.pinch = { c, el, s: 1, now: c, hold: this.r.anchor(c.x, c.y) }; el.style.transformOrigin = `${c.x - r.left}px ${c.y - r.top}px`; }
  movePinch() { const q = this.pinch, c = this.two(), z = this.r.zoom; q.s = clamp(c.d / q.c.d, (this.r.scroll ? .6 : .85) / z, 4 / z); q.now = c; q.el.style.transform = `translate(${c.x - q.c.x}px,${c.y - q.c.y}px) scale(${q.s})`; }
  endPinch() {
    const q = this.pinch, r = this.r; this.pinch = null; q.el.style.transform = '';
    if (Math.abs(q.s - 1) < .05) { this.stage.scrollLeft -= q.now.x - q.c.x; this.stage.scrollTop -= q.now.y - q.c.y; return; }
    r.setZoom(r.zoom * q.s, () => q.hold(q.now.x, q.now.y));
  }
}
