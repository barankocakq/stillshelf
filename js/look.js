// A PDF has no spine. Its colour and artwork come from the cover, its thickness from the page count.
import { h, hash, clamp, CLOTH } from './util.js';
import { find, THEMES } from './shelves.js';
export { CLOTH } from './util.js';
export const STYLES = ['solid', 'band', 'art', 'label'];
const hex = a => '#' + a.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
export const rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
export const inkOn = bg => lum(rgb(bg)) > .28 ? '#16181d' : '#ffffff';
export const hue = s => { const [r, g, b] = rgb(s), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; if (d < 18) return 400 + M; const x = M === r ? (g - b) / d % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return (x * 60 + 360) % 360; };

/** What a cover gives its spine: {plain, bg, strip, style}. */
export function readCover(canvas, seed) {
  const w = 32, H = 48, c = h('canvas'); c.width = w; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, 0, 0, w, H);
  const d = x.getImageData(0, 0, w, H).data, bins = new Map(); let light = 0, vivid = 0, dark = 0;
  for (let i = 0; i < d.length; i += 4) {
    const p = [d[i], d[i + 1], d[i + 2]], M = Math.max(...p), m = Math.min(...p), sat = M ? (M - m) / M : 0;
    if (m > 222) light++; if (sat > .28 && M > 50) vivid++; if (M < 70) dark++;
    const k = p.map(v => v >> 5).join(), b = bins.get(k) || [0, 0, 0, 0, 0];
    b[0] += p[0]; b[1] += p[1]; b[2] += p[2]; b[3]++; b[4] += m > 222 ? .25 : 1 + sat * 1.6; bins.set(k, b);
  }
  const n = w * H, plain = light / n > .6 && vivid / n < .16, s = hash(seed);
  const top = [...bins.values()].sort((a, b) => b[4] - a[4])[0];
  const bg = plain ? CLOTH[s % CLOTH.length] : hex([0, 1, 2].map(i => top[i] / top[3]));
  // the liveliest upright slice of the cover
  let best = 0, at = 0; const sw = 5;
  for (let sx = 0; sx <= w - sw; sx++) {
    let sum = 0, sq = 0, k = 0;
    for (let y = 0; y < H; y++) for (let q = sx; q < sx + sw; q++) { const i = (y * w + q) * 4, v = d[i] + d[i + 1] + d[i + 2]; sum += v; sq += v * v; k++; }
    const va = sq / k - (sum / k) ** 2; if (va > best) { best = va; at = sx; }
  }
  const o = h('canvas'); o.width = 56; o.height = 360;
  o.getContext('2d').drawImage(canvas, at / w * canvas.width, 0, sw / w * canvas.width, canvas.height, 0, 0, 56, 360);
  return { plain, bg, strip: o.toDataURL('image/jpeg', .78), style: plain ? ['band', 'solid'][s >> 4 & 1] : ['art', 'label', 'art', 'solid'][s >> 4 & 3] };
}
export function spineSize(b) {
  const j = hash(b.id) % 13 - 6;
  return { w: Math.round(clamp(20 + b.pages * .05, 24, 64)), h: Math.round(clamp(118 + (b.ph || 700) * .085 + j, 150, 200)) };
}
/** The binding a shelf gives a book: the shelf colour closest to its cover, so books stay recognisable and still belong together. */
function bound(b, sh) {
  const T = THEMES[sh.theme], c = rgb(b.look.bg), far = p => { const q = rgb(p); return Math.hypot((c[0] - q[0]) * .9, (c[1] - q[1]) * 1.2, (c[2] - q[2]) * .8); };
  const near = [...T.pal].sort((x, y) => far(x) - far(y)), i = b.look.plain ? hash(b.id) % T.pal.length : hash(b.id) >> 2 & 1, bg = b.look.plain ? T.pal[i] : near[i];
  return { bg, style: 'th b-' + T.bind, two: T.pal[(T.pal.indexOf(bg) + 2) % T.pal.length] };
}
export function spine(b, sh = find(b.topic)) {
  const L = sh?.match && THEMES[sh.theme] && !b.look.locked ? bound(b, sh) : b.look, th = L.style.startsWith('th');
  const { w, h: H } = spineSize(b), bg = L.bg, short = b.title.split(/[:：–—]|\s-\s/)[0].trim() || b.title;
  // the largest type that still fits the title along the spine, on two lines when the spine is wide enough
  const art = clamp(1 - (short.length * 7.6 + 30) / H, .1, .34), room = th ? H - 70 : L.style === 'art' ? H * (1 - art) - 20 : L.style === 'label' ? H * .74 - 30 : H - 42, longest = Math.max(...short.split(' ').map(x => x.length));
  const fit = n => Math.min(w * (n > 1 ? .36 : .52), 20, room * (n > 1 ? .86 : 1) / (Math.max(short.length / n, longest) * .56)), lines = w >= 38 && fit(2) > fit(1) ? 2 : 1, fs = clamp(fit(lines), 13, 20);
  return h('span', { class: `spine s-${L.style}${lines > 1 ? ' two2' : ''}`, style: { '--w': w + 'px', '--h': H + 'px', '--bg': bg, '--fg': inkOn(bg), '--fs': fs + 'px', '--n': lines, '--a': art * 100 + '%', '--b2': L.two || bg, '--ff': hash(b.id) >> 3 & 1 ? 'var(--serif)' : 'var(--sans)' } },
    (L.style === 'art' || L.style === 'label') && h('i', { class: 'art', style: { 'background-image': `url(${L.strip})` } }),
    h('span', { class: 'tx' }, h('b', {}, short), b.author && w >= 26 && short.length * fs * .56 / lines + b.author.length * 6.5 < room && h('small', {}, b.author.split(/[,;&]/)[0])));
}
