import { t } from './i18n.js';
export const $ = (s, r = document) => r.querySelector(s);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const wait = ms => new Promise(r => setTimeout(r, ms));
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const hosted = !!window.claude?.use;           // inside claude.ai: no outside requests, own download route

/** Build an element. Strings become text, never markup. */
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') for (const [a, b] of Object.entries(v)) e.style.setProperty(a, b);
    else if (k in e && typeof v !== 'string' && k !== 'list') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(x => x != null && x !== false));
  return e;
}
const I = {
 plus:'M12 5v14M5 12h14', check:'M5 12.5l4.5 4.5L19 7.5', help:'M9 9.2a3 3 0 1 1 4.3 2.7c-.9.5-1.3 1-1.3 2M12 17v.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', gear:'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5', back:'M15 5l-7 7 7 7', fwd:'M9 5l7 7-7 7', list:'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
 find:'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20', mark:'M7 4h10v16l-5-4-5 4z', lamp:'M8 4h8l3 8H5zM12 12v7M8 20h8', view:'M12 6v13M12 6C10 4.700 7 4.500 4 5v13c3-.5 6-.3 8 1 2-1.300 5-1.500 8-1V5c-3-.5-6-.3-8 1z', info:'M12 11v6M12 7.500v.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
 minus:'M5 12h14', sel:'M9 4h6M9 20h6M12 4v16', hl:'M5 20h14M8 15l-1-3 8-8 4 4-8 8zM8 15l3 1', free:'M4 20c3-3 5 1 8-2M9 14l7-9 4 3-7 9-4 .5z', ul:'M7 4v7a5 5 0 0 0 10 0V4M5 20h14', st:'M4 12h16M16.500 7.500C16 5.500 14.300 4.500 12 4.500c-2.600 0-4.500 1.300-4.500 3.500M7.500 16.500c.5 2 2.200 3 4.500 3 2.600 0 4.500-1.300 4.500-3.500', note:'M5 5h14v10l-4 4H5zM15 19v-4h4M8.500 9.500h7M8.500 13h4',
 ink:'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', erase:'M9 19l-5-5 9-9 7 7-7 7zM8 10l7 7M9 19h11', undo:'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10H9', redo:'M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h5', copy:'M9 9h10v11H9zM5 15V4h10', del:'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', close:'M6 6l12 12M18 6L6 18', edit:'M4 20l1-4L16 5l3 3L8 19z', shelf:'M5 5v13M9 5v13M13 5v13M16.500 6l3 12M3 20h18', grid:'M4 4h6v7H4zM14 4h6v7h-6zM4 14h6v6H4zM14 14h6v6h-6z', down:'M12 4v11M7 11l5 5 5-5M5 20h14'
};
export function icon(n, size = 22) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', I[n]); s.append(p); return s;
}
export const ibtn = (n, label, onclick, extra = {}) => h('button', { type: 'button', class: 'ib', 'aria-label': label, title: label, onclick, ...extra }, icon(n));

let tt;
export function toast(msg, stay) {
  const e = $('#toast'); clearTimeout(tt);
  e.textContent = msg; e.classList.toggle('on', !!msg);
  if (msg && !stay) tt = setTimeout(() => e.classList.remove('on'), 3600);
}
export function dialog(title, body, cls = '') {
  const d = h('dialog', { class: cls, 'aria-label': title },
    h('header', {}, h('h2', {}, title), ibtn('close', t('close'), () => d.close())), body);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('pointerdown', e => { if (e.target === d) d.close(); });
  document.body.append(d); d.showModal(); return d;
}
/** A small floating card next to a point or box; only one at a time. */
let pop = null;
export function closePop() { if (pop) { const p = pop; pop = null; p.remove(); p._done?.(); } }
export const popOpen = () => pop;
export function popover(box, kids, { cls = '', done, below = false } = {}) {
  closePop();
  const e = h('div', { class: 'pop ' + cls, role: 'dialog' }, kids); e._done = done;
  document.body.append(e); pop = e;
  const w = e.offsetWidth, hh = e.offsetHeight, mid = (box.left + box.right) / 2;
  let y = below ? box.bottom + 10 : box.top - hh - 10;
  if (y < 8) y = box.bottom + 10;
  if (y + hh > innerHeight - 8) y = Math.max(8, box.top - hh - 10);
  e.style.left = clamp(mid - w / 2, 8, Math.max(8, innerWidth - w - 8)) + 'px';
  e.style.top = clamp(y, 8, Math.max(8, innerHeight - hh - 8)) + 'px';
  return e;
}
// keep a small window clear of the on-screen keyboard
window.visualViewport?.addEventListener('resize', () => { if (!pop) return; const v = visualViewport, low = v.offsetTop + v.height - 8, r = pop.getBoundingClientRect(); if (r.bottom > low) pop.style.top = Math.max(v.offsetTop + 8, low - r.height) + 'px'; });
export let popShut = -1e9;   // when a press last closed a small window
addEventListener('pointerdown', e => { if (pop && !pop.contains(e.target)) { closePop(); popShut = performance.now(); } }, true);

let dl; if (hosted) dl = window.claude.use('downloads').catch(() => null);
export async function saveFile(filename, data) {
  filename = filename.replace(/[\\/:*?"<>|#&]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (hosted) {
    const d = await Promise.race([dl, wait(8000)]);
    if (!d) { toast(t('nosaveHere')); return false; }
    try { await d.save({ filename, data }); return true; }
    catch (e) { if (e?.code !== 'declined') toast(t('nosave')); return false; }
  }
  const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
  h('a', { href: u, download: filename }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000); return true;
}
export async function copyText(s) { try { await navigator.clipboard.writeText(s); toast(t('copied')); } catch { toast(t('nocopy')); } }
/** One output character per input character, so positions found in folded text fit the original. */
export const fold = s => Array.from({ length: s.length }, (_, i) => {
  const c = s[i]; if (c === 'ı' || c === 'İ') return 'i';
  return /\s/.test(c) ? ' ' : (c.normalize('NFD')[0] || c).toLowerCase()[0] || c;
}).join('');
export const hash = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619); return x >>> 0; };
export const pref = {
  get(k, d) { try { const v = localStorage.getItem('stillshelf.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('stillshelf.' + k, JSON.stringify(v)); } catch {} }
};
/** Cloth colours for books whose cover is plain paper. */
export const CLOTH = ['#1c2a63', '#7a2333', '#1f5a4c', '#b4552d', '#3b3f46', '#6a4a7c', '#8a6a1f', '#2f6690', '#a63d57', '#4d5d2c'];
