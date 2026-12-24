// Shelves: each has a name and a design (wall, board, binding colours, an object standing at its end).
// A book's shelf is kept in book.topic; the shelves themselves live in one record, in the order they are shown.
import * as store from './store.js';
import { h, dialog, fold, hash, toast, CLOTH } from './util.js';
import { t } from './i18n.js';
import { changed } from './folder.js';
import { spine } from './look.js';

const svg = s => `<svg viewBox="0 0 90 120" width="90" height="120" aria-hidden="true">${s}</svg>`;
const blot = 'M45 54c-5-6-13-2-11 6-8-3-14 5-9 11 4 5 9 2 10 0-1 7-7 9-4 15 3 5 9 3 10-3 0 6 0 10 4 15z';
/** wall, board and its shaded edge as [light, dark]; pal = binding colours; bind = the pattern on the spine */
export const THEMES = {
  plain: { wall: ['#faf9f6', '#1e1f24'], board: ['#d9cdb8', '#6b5a45'], edge: ['#b9aa90', '#463a2c'], pal: CLOTH, bind: 'band', words: '',
    art: svg('<path d="M45 92C43 70 30 60 18 60c1 16 11 27 27 32zM45 92c0-26 8-42 26-50 3 22-6 42-26 50zM45 90c-6-20-6-42 1-58 9 15 8 40-1 58z" fill="#4e8a5b"/><path d="M45 92c0-26 8-42 26-50-9 18-16 34-26 50z" fill="#3b6f48"/><path d="M27 88h36l-5 32H32z" fill="#c96f4a"/><path d="M24 84h42v9H24z" fill="#dc835c"/>') },
  psych: { wall: ['#f1ebf6', '#231d2c'], board: ['#8d6f86', '#5a4557'], edge: ['#6d5267', '#3b2c39'], pal: ['#3d2f5b', '#7a5c9e', '#bd6680', '#2f6f73', '#d99a4e', '#4f5a8c'], bind: 'rings', words: 'psikoloj psycholog psikiyatr psychiatr terapi therap zihin mind bilis cognit norobilim klinik',
    art: svg(`<path d="M12 34h66v86H12z" fill="#4a3768"/><path d="M12 34h66v5H12z" fill="#67508b"/><path d="M19 42h52v70H19z" fill="#fbf8f2"/><g fill="#2c2440"><path d="${blot}"/><path d="${blot}" transform="matrix(-1 0 0 1 90 0)"/><circle cx="45" cy="105" r="2.5"/></g>`) },
  novel: { wall: ['#fbecea', '#2b1d1e'], board: ['#9a5340', '#6a3a2d'], edge: ['#743a2b', '#45241b'], pal: ['#7a2333', '#1f3b57', '#b04a35', '#2e5d4b', '#8b5e1a', '#4a2b45'], bind: 'gilt', words: 'roman novel fiction oyku hikaye story edebiyat literat polisiye fantas',
    art: svg('<path d="M34 62c-6-8 6-12 0-21M47 62c-6-8 6-12 0-21" fill="none" stroke="#b99a94" stroke-width="3" stroke-linecap="round"/><path d="M62 74c16-3 18 20-4 22" fill="none" stroke="#e9dcd3" stroke-width="6"/><path d="M16 68h50c0 26-8 40-25 40S16 94 16 68z" fill="#f6ece4"/><path d="M52 68h14c0 26-8 40-25 40 10-6 12-22 11-40z" fill="#e0cfc2"/><path d="M16 68h50v7H16z" fill="#7a2333"/><path d="M8 109h66c-3 7-9 11-16 11H24c-7 0-13-4-16-11z" fill="#e9dcd3"/>') },
  philo: { wall: ['#eef0f1', '#1f2225'], board: ['#c9c8c2', '#6c6d6b'], edge: ['#a3a29b', '#474846'], pal: ['#2c3e50', '#8c7748', '#52666f', '#97432f', '#5d5a72', '#3f5038'], bind: 'key', words: 'felsefe philosoph etik ethic mantik logic ontoloj',
    art: svg('<path d="M10 112h70v8H10zM17 104h56v8H17z" fill="#c4c0b6"/><path d="M25 46h40v58H25z" fill="#eeebe3"/><path d="M31 48v54M38 48v54M45 48v54M52 48v54M59 48v54" stroke="#cdc8bc" stroke-width="2.6"/><path d="M56 46h9v58h-9z" fill="#0000001a"/><path d="M15 28h60v8H15z" fill="#d8d4c9"/><path d="M18 36h54v7H18z" fill="#eeebe3"/><circle cx="21" cy="42" r="8" fill="#e2ded3"/><circle cx="69" cy="42" r="8" fill="#d3cec1"/><g fill="none" stroke="#a9a496" stroke-width="2"><circle cx="21" cy="42" r="4"/><circle cx="69" cy="42" r="4"/></g>') },
  history: { wall: ['#f2ecdc', '#25211a'], board: ['#7b5734', '#56402a'], edge: ['#573b20', '#35271a'], pal: ['#5a2d1a', '#7b4a21', '#2f3e2c', '#806022', '#3a2f4e', '#8c3527'], bind: 'raised', words: 'tarih histor osmanli ottoman arkeoloj archaeol savas war biyografi biograph',
    art: svg('<path d="M18 30h54v8H18zM18 112h54v8H18z" fill="#6b4526"/><path d="M22 38h5v74h-5zM63 38h5v74h-5z" fill="#8a5c34"/><path d="M31 38h28c0 22-9 27-12 37 3 10 12 15 12 37H31c0-22 9-27 12-37-3-10-12-15-12-37z" fill="#e6eef0" opacity=".85"/><path d="M36 52h18c-2 11-7 15-9 21-2-6-7-10-9-21zM45 86c5 8 11 12 13 26H32c2-14 8-18 13-26z" fill="#d9a441"/><path d="M44.2 73h1.600v16h-1.600z" fill="#d9a441"/>') },
  science: { wall: ['#e8f1f5', '#182228'], board: ['#9db0bb', '#52636d'], edge: ['#758b97', '#35434b'], pal: ['#0f4c75', '#1d7f76', '#cf5b3c', '#264653', '#4c62c9', '#7d5a9b'], bind: 'dots', words: 'bilim scien fizik physic biyoloj biolog kimya chemi matemat math tip medic yazilim kod code istatist statist',
    art: svg('<path d="M36 34h18v26l22 48c3 7-1 12-8 12H22c-7 0-11-5-8-12l22-48z" fill="#d9e8ee"/><path d="M27 86c12-6 22 5 36-1l12 25c2 6-1 10-7 10H22c-6 0-9-4-7-10z" fill="#1d9a8d"/><path d="M58 88l5-3 12 25c2 6-1 10-7 10h-8c6-6 4-20-2-32z" fill="#157a70"/><path d="M32 28h26v8H32z" fill="#b5cad4"/><circle cx="40" cy="104" r="4" fill="#8fe0d6"/><circle cx="52" cy="97" r="2.6" fill="#8fe0d6"/><circle cx="45" cy="74" r="2.6" fill="#1d9a8d"/>') },
  poetry: { wall: ['#eef4f2', '#1d2423'], board: ['#dcc9a6', '#75654a'], edge: ['#bda67d', '#4e4330'], pal: ['#c77d8e', '#6f93b8', '#8f7fb5', '#6f9e84', '#c99a4b', '#4d6485'], bind: 'thin', words: 'siir poe divan deneme essay',
    art: svg('<path d="M50 84C44 58 54 26 80 14c4 28-8 54-28 70z" fill="#8f7fb5"/><path d="M50 86C54 60 64 36 80 14c4 28-8 54-28 70z" fill="#6f619a"/><path d="M46 96C52 64 62 38 79 16" fill="none" stroke="#e9e4f4" stroke-width="2"/><path d="M26 92h38v5c8 3 10 9 10 23H16c0-14 2-20 10-23z" fill="#2f4250"/><path d="M30 84h30v9H30z" fill="#486172"/><path d="M24 106c2-4 5-6 9-6" fill="none" stroke="#88a3b4" stroke-width="3" stroke-linecap="round"/>') },
  papers: { wall: ['#eff0ef', '#202224'], board: ['#a5a9ab', '#575b5e'], edge: ['#7f8486', '#393c3e'], pal: ['#4b5b6b', '#7a8a99', '#6e6656', '#5b7a70', '#8a5a55', '#39434d'], bind: 'file', words: 'makale article paper dergi journal tez thes arastirma research rapor report',
    art: svg('<path d="M10 40h34v80H10z" fill="#5b7a70"/><path d="M46 34h34v86H46z" fill="#4b5b6b"/><path d="M36 40h8v80h-8zM72 34h8v86h-8z" fill="#00000024"/><path d="M16 50h20v24H16zM52 44h20v26H52z" fill="#f7f7f3"/><path d="M19 56h14M19 61h14M19 66h9M55 50h14M55 55h14M55 60h9" stroke="#9aa2a6" stroke-width="2"/><circle cx="26" cy="100" r="6" fill="#dfe5e3"/><circle cx="26" cy="100" r="3" fill="#33453f"/><circle cx="62" cy="98" r="6" fill="#dfe3e7"/><circle cx="62" cy="98" r="3" fill="#28323c"/>') },
  art: { wall: ['#fff8e6', '#242018'], board: ['#33322f', '#4d4b46'], edge: ['#171614', '#2c2b28'], pal: ['#d9482b', '#0f8f8c', '#c98a00', '#2b2a33', '#4f8a35', '#b8367d'], bind: 'block', words: 'sanat art resim muzik music sinema film tasarim design mimari architect fotograf photo',
    art: svg('<path d="M34 70L20 22M46 70V16M57 70l12-42" stroke="#c79a63" stroke-width="4.5" stroke-linecap="round"/><path d="M16 26c-3-8-1-14 0-18 5 3 9 8 9 15z" fill="#d9482b"/><path d="M41 18c-1-8 3-13 5-17 3 5 6 10 5 17z" fill="#0f8f8c"/><path d="M65 29c1-8 6-12 11-14 0 7-1 13-4 17z" fill="#e0a800"/><path d="M22 66h46l-4 54H26z" fill="#eceae4"/><path d="M54 66h14l-4 54H52z" fill="#d3cfc4"/><path d="M22 66h46l-1 9H23z" fill="#b8367d"/>') }
};
const ld = ([a, b]) => `light-dark(${a},${b})`;
export const dress = sh => { const T = THEMES[sh?.theme] || THEMES.plain; return { '--wall': ld(T.wall), '--board': ld(T.board), '--edge': ld(T.edge) }; };
export function ornament(theme) { const e = h('span', { class: 'orn', 'aria-hidden': 'true' }); e.innerHTML = (THEMES[theme] || THEMES.plain).art; return e; }   // fixed drawings from this file
export function guess(name) { const f = fold(name); for (const [k, T] of Object.entries(THEMES)) if (T.words && T.words.split(' ').some(w => f.split(/[^a-z]+/).some(x => x.startsWith(w)))) return k; return 'plain'; }

export let shelves = [];
const same = (a, b) => fold(a.trim()) === fold(b.trim());
export const find = name => name ? shelves.find(s => same(s.name, name)) : null;
export const saveShelves = () => store.put('files', { id: '_shelves', list: shelves }).then(changed);
export function ensure(name, theme, match = true) {
  name = name.trim(); if (!name) return null; let s = find(name);
  if (!s) { theme ||= guess(name); shelves.push(s = { name, theme, match: match && theme !== 'plain' }); saveShelves(); }
  return s;
}
/** Read the shelves; books that carry a shelf name from before get a shelf with a fitting design. */
export async function loadShelves(books, extra = []) {
  if (!shelves.length) shelves = (await store.get('files', '_shelves').catch(() => null))?.list || [];
  for (const s of extra) if (s?.name && !find(s.name)) shelves.push({ name: String(s.name), theme: THEMES[s.theme] ? s.theme : 'plain', match: !!s.match });
  const n = shelves.length; for (const b of books) if (b.topic) ensure(b.topic); if (extra.length || shelves.length !== n) await saveShelves();
}
export const label = s => s ? s.name : t('notopic');

// ---- pictures of a shelf
const row = (sh, kids, cls) => h('span', { class: 'mini ' + cls, style: dress(sh) }, kids, ornament(sh?.theme));
function tile(sh, { on, tag, pick }) {
  const T = THEMES[sh.theme] || THEMES.plain, s = hash(sh.name + sh.theme);
  return h('button', { type: 'button', class: 'tile' + (on ? ' on' : ''), 'aria-pressed': !!on, onclick: pick }, row(sh, [0, 1, 2, 3, 4].map(i => h('i', { style: { width: 9 + (s >> i * 3) % 6 + 'px', height: 36 + (s >> i * 2) % 17 + 'px', background: T.pal[(i + s) % T.pal.length] } })), 'sm'), h('b', {}, sh.name), tag && h('small', {}, tag));
}
const stand = name => ({ id: name, title: name.replace(/\.pdf$/i, '').replace(/[_+]+/g, ' ').trim(), author: '', pages: 160 + hash(name) % 420, ph: 640 + hash(name) % 180, look: { bg: CLOTH[hash(name) % CLOTH.length], style: 'band', plain: true } });
const themePick = (cur, pick) => h('div', { class: 'tiles th', role: 'group', 'aria-label': t('design') }, Object.keys(THEMES).map(k => tile({ name: t('th_' + k), theme: k }, { on: k === cur, pick: () => pick(k) })));

/** Ask where books go. items: [{name, book?}]. Resolves to the shelf name of each ('' = none), or null when cancelled. */
export function askShelf(items, { start, adding = true } = {}) {
  return new Promise(ok => {
    const last = shelves.find(s => s.name === start) || null, own = items.map(() => null);
    let sel = last, fresh = null, result = null;
    const suggest = () => ['psych', 'novel', 'philo', 'history', 'science', 'poetry', 'papers', 'art'].map(k => ({ name: t('sg_' + k), theme: k, match: true, idea: true })).filter(s => !find(s.name) && !shelves.some(x => x.theme === s.theme));
    const box = h('div', { class: 'ask' }), books = items.map(x => x.book || stand(x.name));
    const cur = () => fresh || sel;
    const paint = () => {
      const c = cur(), n = items.length;
      const show = row(c, books.slice(0, 7).map(b => spine(b, c)), 'big');
      const form = fresh && h('div', { class: 'newsh' }, h('label', {}, h('span', {}, t('shname')), nameIn), h('span', { class: 'lab' }, t('design')), themePick(fresh.theme, k => { fresh.theme = k; fresh.chosen = true; fresh.match = k !== 'plain'; paint(); }));
      const picks = !fresh && h('div', { class: 'tiles' }, shelves.map(s => tile(s, { on: s === sel, pick: () => { sel = s; paint(); } })), suggest().map(s => tile(s, { on: sel?.idea && sel.name === s.name, tag: t('idea'), pick: () => { sel = s; paint(); } })),
        h('button', { type: 'button', class: 'tile add', onclick: () => { fresh = { name: '', theme: 'plain', match: false }; nameIn.value = ''; paint(); nameIn.focus(); } }, h('span', { class: 'mini sm' }, '+'), h('b', {}, t('newshelf'))));
      const each = n > 1 && !fresh && h('details', { open: eachOpen, ontoggle: e => { eachOpen = e.target.open; } }, h('summary', {}, t('each')), h('div', { class: 'each' }, items.map((x, i) => h('label', {}, h('span', {}, books[i].title), h('select', { id: 'each' + i, onchange: e => { own[i] = e.target.value === '*' ? null : e.target.value; } }, [['*', sel ? sel.name : t('pickabove')], ...shelves.filter(s => s !== sel).map(s => [s.name, s.name]), ['', t('notopic')]].map(([v, l]) => h('option', { value: v, selected: v === (own[i] ?? '*') }, l)))))));
      box.replaceChildren(...[show, form, picks, each, h('div', { class: 'acts' }, h('button', { type: 'button', class: 'main', disabled: fresh ? !nameIn.value.trim() : !sel, onclick: () => {
        const s = fresh ? ensure(nameIn.value, fresh.theme, fresh.match) : sel.idea ? ensure(sel.name, sel.theme, true) : sel; if (fresh && n > 1) { sel = s; fresh = null; return paint(); }
        result = items.map((_, i) => own[i] ?? s.name); d.close();
      } }, fresh && n > 1 ? t('makeshelf') : t(adding ? 'toshelf' : 'placeit')), fresh ? h('button', { type: 'button', class: 'plain', onclick: () => { fresh = null; paint(); } }, t('back1')) : adding && h('button', { type: 'button', class: 'plain', onclick: () => { result = items.map((_, i) => own[i] ?? ''); d.close(); } }, t('noshelf')))].filter(Boolean));
    };
    let eachOpen = !adding;
    const nameIn = h('input', { id: 'shname', maxlength: '40', autocomplete: 'off', oninput: () => { if (!fresh.chosen) { const g = guess(nameIn.value); if (g !== fresh.theme) { fresh.theme = g; fresh.match = g !== 'plain'; const at = nameIn.selectionStart; paint(); nameIn.focus(); nameIn.setSelectionRange(at, at); } } box.querySelector('.acts .main').disabled = !nameIn.value.trim(); } });
    const d = dialog(items.length === 1 ? t('whichone') : t('whichmany', items.length), box, 'wide askd'); d.addEventListener('close', () => ok(result)); paint();
  });
}
/** Name, design and place of one shelf. done(oldName, newName | '' when removed) */
export function editShelf(sh, done) {
  const old = sh.name, n = { ...sh }, box = h('div', { class: 'ask' }), name = h('input', { id: 'shname', maxlength: '40', value: sh.name });
  const move = by => { const i = shelves.indexOf(sh), j = i + by; if (j < 0 || j >= shelves.length) return; shelves.splice(i, 1); shelves.splice(j, 0, sh); saveShelves(); done(old, old); paint(); };
  const paint = () => box.replaceChildren(row(n, ['Aa', 'Bb', 'Cc', 'Dd', 'Ee', 'Ff'].map((x, i) => spine({ ...stand(x + sh.name), title: [t('book'), t('note1'), t('article'), t('chapter'), t('thesis'), t('book')][i] }, n)), 'big'),
    h('label', {}, h('span', {}, t('shname')), name), h('span', { class: 'lab' }, t('design')), themePick(n.theme, k => { n.theme = k; if (k === 'plain') n.match = false; else if (sh.theme === 'plain') n.match = true; paint(); }),
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', id: 'shmatch', checked: n.match, onchange: e => { n.match = e.target.checked; paint(); } }), h('span', {}, h('b', {}, t('match')), h('small', {}, t('matchP')))),
    h('div', { class: 'acts' }, h('button', { type: 'button', class: 'main', onclick: async () => { const v = name.value.trim() || old, twin = find(v); if (twin && twin !== sh) return toast(t('shtwin')); Object.assign(sh, n, { name: v }); await saveShelves(); d.close(); done(old, v); } }, t('save')), h('button', { type: 'button', onclick: () => move(-1), disabled: shelves.indexOf(sh) === 0 }, t('up')), h('button', { type: 'button', onclick: () => move(1), disabled: shelves.indexOf(sh) === shelves.length - 1 }, t('downw')), h('span', { class: 'gap' }),
      h('button', { type: 'button', class: 'bad', onclick: e => e.target.parentNode.replaceChildren(h('span', {}, t('shsure')), h('button', { type: 'button', class: 'main red', onclick: async () => { shelves.splice(shelves.indexOf(sh), 1); await saveShelves(); d.close(); done(old, ''); } }, t('yes')), h('button', { type: 'button', class: 'plain', onclick: paint }, t('cancel'))) }, t('shdel'))));
  const d = dialog(t('editshelf'), box, 'wide askd'); paint();
}
