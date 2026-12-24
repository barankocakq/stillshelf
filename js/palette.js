// The tool palette can be carried: drop it on any side of the screen, or in a corner to fold it into one small button.
import { h, icon, pref, clamp, calm, closePop } from './util.js';
import { t } from './i18n.js';
const SIDES = ['l', 'r', 't', 'b'], CORNERS = ['tl', 'tr', 'bl', 'br'], small = () => innerWidth <= 860;
export class Palette {
  /** bar: the toolbar; root: the reader; moved(): called when the page has more or less room than before */
  constructor(bar, root, moved) {
    this.bar = bar; this.root = root; this.moved = moved; this.hint = h('i', { class: 'dock', hidden: true }); this.ghost = h('div', { class: 'tools mini ghost', hidden: true }); root.append(this.hint, this.ghost);
    this.grip = h('button', { type: 'button', class: 'grip', title: t('bargrip'), 'aria-label': t('bargrip'), onclick: () => this.put(this.at, { b: 'br', r: 'br', l: 'bl', t: 'tr' }[this.at]),
      onkeydown: e => { const k = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 't', ArrowDown: 'b' }[e.key]; if (k) { e.preventDefault(); e.stopPropagation(); this.put(k); this.grip.focus(); } } }, h('i'));
    this.chip = h('button', { type: 'button', class: 'chip', onclick: () => this.put(this.at) }); bar.prepend(this.grip); bar.append(this.chip); this.apply();
    bar.addEventListener('pointerdown', e => this.down(e)); bar.addEventListener('dragstart', e => e.preventDefault());
  }
  get key() { return small() ? 'barS' : 'barL'; }
  /** read the place kept for this screen size and stand there */
  apply() {
    const s = pref.get(this.key, null) || {}, d = this.root.dataset, was = d.bar; this.at = SIDES.includes(s.at) ? s.at : small() ? 'b' : 'l'; this.mini = CORNERS.includes(s.mini) ? s.mini : null;
    d.bar = this.mini || this.at; this.bar.classList.toggle('mini', !!this.mini); this.bar.setAttribute('aria-orientation', 'lr'.includes(this.at) ? 'vertical' : 'horizontal'); return was !== d.bar;
  }
  put(at, mini = null, from = this.bar.getBoundingClientRect()) {
    closePop(); pref.set(this.key, { at, mini }); const was = this.root.dataset.bar, tb = x => x === 't' || x === 'b'; this.apply(); const now = this.root.dataset.bar;
    if (tb(was) !== tb(now) || tb(now) && was !== now) this.moved();
    if (!calm()) { const r = this.bar.getBoundingClientRect(), x = from.left + from.width / 2 - r.left - r.width / 2, y = from.top + from.height / 2 - r.top - r.height / 2; this.bar.animate([{ transform: `translate(${x}px,${y}px) scale(.7)`, opacity: .6 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
  }
  /** what the folded button shows: the tool in hand and its colour */
  show(tool, color) { this.chip.replaceChildren(icon(tool, 24)); this.chip.style.setProperty('--c', color || 'transparent'); this.chip.title = t('baropen'); this.chip.setAttribute('aria-label', `${t('baropen')}: ${t(tool)}`); }
  place(x, y) {
    const r = this.root.getBoundingClientRect(), W = r.width, H = r.height; x -= r.left; y -= r.top; const cx = Math.min(150, W * .24), cy = Math.min(190, H * .24);
    if ((x < cx || x > W - cx) && (y < cy || y > H - cy)) return (y < H / 2 ? 't' : 'b') + (x < W / 2 ? 'l' : 'r');
    return [['l', x], ['r', W - x], ['t', y], ['b', H - y]].sort((a, b) => a[1] - b[1])[0][0];
  }
  down(e) {
    if (e.isPrimary) this.stop?.(); if (e.button > 0 || this.held) return; const long = !this.mini && (this.bar.scrollHeight > this.bar.clientHeight + 2 || this.bar.scrollWidth > this.bar.clientWidth + 2); if (long && !e.target.closest('.grip')) return;   // a bar too long for the screen scrolls; its handle still carries it
    const x0 = e.clientX, y0 = e.clientY, id = e.pointerId, G = this.ghost; let on = false, to; this.held = true; try { this.bar.setPointerCapture(id); } catch {}
    const move = q => {
      if (q.pointerId !== id) return; if (!on) { if (Math.hypot(q.clientX - x0, q.clientY - y0) < 12) return; on = true; closePop(); const c = this.chip.cloneNode(true); G.replaceChildren(c); G.hidden = false; this.root.classList.add('carry'); }
      const r = this.root.getBoundingClientRect(); G.style.transform = `translate(${clamp(q.clientX - r.left - 28, 4, r.width - 60)}px,${clamp(q.clientY - r.top - 28, 4, r.height - 60)}px)`; to = this.place(q.clientX, q.clientY); this.hint.hidden = false; this.hint.dataset.at = to;
    };
    const end = q => {
      if (q && q.pointerId !== id) return; removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); this.held = this.stop = null; if (!on) return;
      const from = G.getBoundingClientRect(); this.root.classList.remove('carry'); G.hidden = this.hint.hidden = true; G.replaceChildren(); this.dropped = performance.now();
      if (!q || q.type === 'pointercancel') return; to.length === 2 ? this.put(this.at, to, from) : this.put(to, null, from);
    }; this.stop = end;
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }
}
