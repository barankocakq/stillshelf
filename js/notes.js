// The notes shelf: every quote and note from every book, in one place.
import * as store from './store.js';
import * as lib from './library.js';
import { h, $, fold, icon, ibtn, copyText, saveFile, pref } from './util.js';
import { t, getLang } from './i18n.js';
import { COLORS, drawn, topOf, markdown } from './marks.js';
import { spine } from './look.js';

const q = { text: '', book: '', topic: '', kind: '', color: '', group: pref.get('ngroup', 'book') };
let open = () => {}, all = [], shown = 60;
const kindOf = m => drawn(m) ? 'note' : m.kind;
const month = m => new Intl.DateTimeFormat(getLang(), { month: 'long', year: 'numeric' }).format(m.made);
const GROUP = { book: x => x.b.id, topic: x => x.b.topic || t('notopic'), color: x => x.m.color, date: x => month(x.m) };

export function initNotes(fn) {
  open = fn; let w;
  $('#search').addEventListener('input', e => { if (document.body.dataset.tab !== 'notes') return; q.text = e.target.value; clearTimeout(w); w = setTimeout(() => { shown = 60; draw(); }, 90); });
}
export async function loadNotes() {
  const books = new Map(lib.books.map(b => [b.id, b]));
  all = (await store.all('marks')).filter(m => (m.text || m.note) && books.has(m.book)).map(m => ({ m, b: books.get(m.book) }));
  q.text = $('#search').value; draw();
}
function draw() {
  const el = $('#notes'), B = [...new Map(all.map(x => [x.b.id, x.b])).values()].sort((a, b) => a.title.localeCompare(b.title, getLang())), T = [...new Set(B.map(b => b.topic).filter(Boolean))].sort((a, b) => a.localeCompare(b, getLang()));
  if (q.book && !B.some(b => b.id === q.book)) q.book = ''; if (q.topic && !T.includes(q.topic)) q.topic = '';
  const words = fold(q.text).split(' ').filter(Boolean);
  const L = all.filter(({ m, b }) => (!q.book || b.id === q.book) && (!q.topic || b.topic === q.topic) && (!q.color || m.color === q.color) && (!q.kind || (q.kind === 'noted' ? m.note : kindOf(m) === q.kind)) && words.every(w => fold([m.text, m.note, b.title, b.author].join(' ')).includes(w)));
  const by = (a, b) => q.group === 'date' || q.group === 'color' ? b.m.made - a.m.made : a.b.title.localeCompare(b.b.title, getLang()) || a.m.page - b.m.page || topOf(a.m) - topOf(b.m); L.sort(by);
  const sel = (k, label, opts) => h('label', { class: q[k] && k !== 'group' ? 'set1' : null }, h('span', {}, label), h('select', { id: 'n-' + k, onchange: e => { q[k] = e.target.value; if (k === 'group') pref.set('ngroup', q.group); shown = 60; draw(); $('#n-' + k)?.focus(); } }, opts.map(([v, n]) => h('option', { value: v, selected: v === q[k] }, n))));
  const any = [['', t('all')]];
  const bar = h('div', { class: 'nbar' }, sel('book', t('book'), any.concat(B.map(b => [b.id, b.title]))), sel('topic', t('topic'), any.concat(T.map(x => [x, x]))), sel('kind', t('type'), any.concat([['hl', t('k_hl')], ['ul', t('k_ul')], ['st', t('k_st')], ['noted', t('k_noted')]])), sel('color', t('color'), any.concat(Object.keys(COLORS).map(c => [c, t(c)]))), sel('group', t('group'), [['book', t('book')], ['topic', t('topic')], ['color', t('color')], ['date', t('date')]]),
    h('button', { type: 'button', disabled: !L.length, onclick: () => { const G = new Map(); for (const x of L) G.has(x.b) ? G.get(x.b).push(x.m) : G.set(x.b, [x.m]); saveFile(`Stillshelf - ${t('notes')}.md`, [...G].map(([b, ms]) => markdown(b, ms)).join('\n\n')); } }, icon('down', 18), t('exportnotes')));
  const groups = new Map(); for (const x of L.slice(0, shown)) { const k = GROUP[q.group](x); groups.has(k) ? groups.get(k).push(x) : groups.set(k, [x]); }
  const size = k => L.filter(x => GROUP[q.group](x) === k).length;
  const card = ({ m, b }) => h('article', { style: { '--c': COLORS[m.color] || '#ccc' } },
    h('button', { type: 'button', class: 'go', 'aria-label': `${b.title}, ${t('page')} ${m.page}`, onclick: () => open(b, m) }, m.text && h('q', { class: kindOf(m) }, m.text), m.note && h('p', {}, !m.text && h('i', {}), m.note)),
    h('footer', {}, h('span', {}, q.group !== 'book' && h('b', {}, b.title), `${t('p')} ${m.page}`), ibtn('copy', t('copy'), () => copyText([m.text, m.note].filter(Boolean).join('\n')))));
  const head = (k, b) => q.group === 'book' ? h('div', { class: 'nh' }, h('div', {}, h('h2', {}, b.title), b.author && h('small', {}, b.author)), h('span', {}, t('ncount', size(k)))) : h('div', { class: 'nh' }, h('h2', {}, q.group === 'color' && h('i', { class: 'dot', style: { '--c': COLORS[k] } }), q.group === 'color' ? t(k) : k), h('span', {}, t('ncount', size(k))));
  el.replaceChildren(...(all.length ? [bar, ...(L.length ? [...groups].map(([k, xs]) => h('section', { class: q.group === 'book' ? 'withbook' : null }, q.group === 'book' && h('div', { class: 'stand', 'aria-hidden': 'true' }, spine(xs[0].b)), h('div', {}, head(k, xs[0].b), h('div', { class: 'cards' }, xs.map(card))))) : [h('p', { class: 'none' }, t('nonematch'))]),
    L.length > shown && h('button', { type: 'button', class: 'more', onclick: () => { shown += 120; draw(); } }, t('more', L.length - shown))].filter(Boolean)
    : [h('div', { class: 'nempty' }, h('p', { class: 'gp', 'aria-hidden': 'true' }, t('sampleA'), h('mark', {}, t('sampleB')), t('sampleC')), h('h2', {}, t('nemptyT')), h('p', {}, t('nemptyP')))]));
}
