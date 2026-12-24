// The shelf: filters, grouping, spines on boards, and the cover view.
import { h, $, fold, icon, ibtn, pref } from './util.js';
import { t, getLang } from './i18n.js';
import * as lib from './library.js';
import { spine, spineSize, hue } from './look.js';
import { KINDS, STATES } from './details.js';
import { shelves, find, dress, ornament, editShelf } from './shelves.js';

if (!pref.get('v14', '')) { pref.set('v14', '1'); pref.set('group', 'topic'); }   // shelves become the usual view once
const q = { text: '', year: '', author: '', kind: '', status: '', topic: '', group: pref.get('group', 'topic'), sort: pref.get('sort', 'added'), view: pref.get('view', 'shelf') };
let on = {};
const uniq = a => [...new Set(a)].filter(Boolean).sort((x, y) => String(x).localeCompare(String(y), getLang(), { numeric: true }));
const first = b => (b.author || '').split(/[,;&]/)[0].trim();
export const topics = () => shelves.map(s => s.name);

const SORT = {
  added: (a, b) => b.added - a.added, opened: (a, b) => b.opened - a.opened, title: (a, b) => a.title.localeCompare(b.title, getLang(), { numeric: true }),
  author: (a, b) => (first(a) || '\uffff').split(' ').pop().localeCompare((first(b) || '\uffff').split(' ').pop(), getLang()), color: (a, b) => hue(a.look.bg) - hue(b.look.bg), pages: (a, b) => b.pages - a.pages
};
const GROUP = {
  added: b => new Date(b.added).getFullYear(), author: b => first(b) || t('noauthor'), type: b => t(b.kind), status: b => t(b.status), topic: b => find(b.topic)?.name || '', none: () => ''
};
function select(k, label, opts, get = q[k]) {
  const s = h('select', { id: 'q-' + k, onchange: e => { q[k] = e.target.value; if (k === 'group' || k === 'sort') pref.set(k, q[k]); draw(); } }, opts.map(([v, n]) => h('option', { value: String(v), selected: String(v) === String(get) }, n)));
  return h('label', { class: q[k] && !['group', 'sort'].includes(k) ? 'set' : null }, h('span', {}, label), s);
}
function bar() {
  const B = lib.books, any = [['', t('all')]], own = l => any.concat(l.map(x => [x, x])), tr = l => any.concat(l.map(x => [x, t(x)]));
  for (const [k, l] of [['year', uniq(B.map(b => b.year))], ['author', uniq(B.map(first))], ['topic', topics()]]) if (q[k] && !l.map(String).includes(String(q[k]))) q[k] = '';
  $('#filters').replaceChildren(
    select('year', t('year'), own(uniq(B.map(b => b.year)).reverse())), select('author', t('author'), own(uniq(B.map(first)))), select('kind', t('type'), tr(KINDS.filter(k => B.some(b => b.kind === k)))),
    select('topic', t('topic'), own(topics())), select('status', t('status'), tr(STATES)),
    select('group', t('group'), ['topic', 'added', 'author', 'type', 'status', 'none'].map(g => [g, t('g_' + g)])), select('sort', t('sort'), Object.keys(SORT).map(s => [s, t('s_' + s)])),
    h('button', { type: 'button', class: 'plain', onclick: () => { Object.assign(q, { text: '', year: '', author: '', kind: '', status: '', topic: '' }); $('#search').value = ''; draw(); } }, t('reset')));
}
const label = b => [b.title, b.author, b.year].filter(Boolean).join(', ');
function onSpine(b) {
  const e = h('button', { type: 'button', class: 'bk', draggable: true, ondragstart: ev => { hide(); ev.dataTransfer.setData('text/x-book', b.id); ev.dataTransfer.effectAllowed = 'move'; }, 'data-id': b.id, 'aria-label': label(b), onclick: () => { hide(); on.open(b, e.querySelector('.spine')); },
    oncontextmenu: ev => { ev.preventDefault(); hide(); on.edit(b); }, onpointerenter: ev => ev.pointerType === 'mouse' && show(b, e), onpointerleave: later, onfocus: () => e.matches(':focus-visible') && show(b, e), onblur: later }, spine(b));
  return e;
}
function onCover(b) {
  const img = h('img', { alt: '', loading: 'lazy' }); lib.coverUrl(b.id).then(u => img.src = u);
  return h('div', { class: 'cc' }, h('button', { type: 'button', class: 'co', 'data-id': b.id, 'aria-label': label(b), onclick: () => on.open(b, img) }, img),
    h('div', { class: 'ct' }, h('div', {}, h('b', {}, b.title), h('small', {}, first(b))), ibtn('edit', t('edit'), () => on.edit(b))), bar1(b));
}
const bar1 = b => b.status === 'unread' ? null : h('span', { class: 'pr' }, h('i', { style: { width: (b.status === 'done' ? 100 : b.page / b.pages * 100) + '%' } }));

// the card beside a spine
let card, timer;
function hide() { clearTimeout(timer); card?.remove(); card = null; }
function later() { clearTimeout(timer); timer = setTimeout(hide, 260); }
function show(b, at) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    hide(); const src = await lib.coverUrl(b.id); if (!at.isConnected) return;
    card = h('div', { class: 'card', onpointerenter: () => clearTimeout(timer), onpointerleave: later }, h('img', { src, alt: '' }),
      h('div', {}, h('b', {}, b.title), h('small', {}, [b.author, b.publisher, b.year].filter(Boolean).join(', ')), h('small', {}, b.status === 'reading' ? `${t('p')} ${b.page} / ${b.pages}` : `${t(b.status)}, ${b.pages} ${t('pages')}`), bar1(b),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'main', onclick: () => { hide(); on.open(b, at.querySelector('.spine')); } }, t('open')), h('button', { type: 'button', onclick: () => { hide(); on.edit(b); } }, t('edit')))));
    document.body.append(card);
    const r = at.querySelector('.spine').getBoundingClientRect(), w = card.offsetWidth, H = card.offsetHeight;
    let x = r.right + 10; if (x + w > innerWidth - 8) x = r.left - w - 10; card.style.left = Math.max(8, x) + 'px'; card.style.top = Math.min(Math.max(8, r.top - 4), innerHeight - H - 8) + 'px';
  }, card ? 60 : 380);
}
addEventListener('scroll', hide, { passive: true });

// a book dragged from one shelf to another
const takes = name => q.group !== 'topic' ? {} : { ondragover: e => { if ([...e.dataTransfer.types].includes('text/x-book')) { e.preventDefault(); e.currentTarget.classList.add('into'); } }, ondragleave: e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.classList.remove('into'); },
  ondrop: async e => { const id = e.dataTransfer.getData('text/x-book'), b = lib.books.find(x => x.id === id); if (!b) return; e.preventDefault(); await lib.moveTo([b], name); draw(); } };
// the object at the end of a shelf shows only where there is room for it beside the last book
const settle = () => { for (const o of document.querySelectorAll('.shelf .orn')) { o.classList.remove('off'); const p = o.previousElementSibling; if (p && o.offsetTop > p.offsetTop) o.classList.add('off'); } };
addEventListener('resize', settle);
const reshelve = async (old, now) => { if (old !== now) for (const b of lib.books.filter(b => b.topic && b.topic === old)) { b.topic = now; await lib.save(b); } draw(); };

export function draw() {
  hide(); q.group = pref.get('group', 'topic'); bar();
  const B = lib.books, words = fold(q.text).split(' ').filter(Boolean);
  const L = B.filter(b => (!q.year || String(b.year) === q.year) && (!q.author || first(b) === q.author) && (!q.kind || b.kind === q.kind) && (!q.status || b.status === q.status) && (!q.topic || b.topic === q.topic)
    && words.every(w => fold([b.title, b.author, b.publisher, b.topic].join(' ')).includes(w))).sort(SORT[q.sort] || SORT.added);
  document.body.classList.toggle('empty', !B.length);
  $('#count').textContent = B.length ? t('count', L.length, B.length) : '';
  const last = B.filter(b => b.opened && b.status === 'reading').sort((a, b) => b.opened - a.opened)[0], rs = $('#resume');
  rs.replaceChildren(...(last ? [h('button', { type: 'button', onclick: () => on.open(last, document.querySelector(`[data-id="${last.id}"] .spine`)) }, h('span', {}, t('resume')), h('b', {}, last.title), h('span', {}, `${t('p')} ${last.page}`), icon('fwd', 18))] : []));
  const key = GROUP[q.group] || GROUP.added, groups = new Map();
  for (const b of L) { const k = key(b); groups.has(k) ? groups.get(k).push(b) : groups.set(k, [b]); }
  const byShelf = q.group === 'topic', bare = !words.length && !['year', 'author', 'kind', 'status', 'topic'].some(k => q[k]);
  if (byShelf && bare) for (const s of shelves) if (!groups.has(s.name)) groups.set(s.name, []);
  const G = [...groups], pos = k => k === '' ? 1e9 : shelves.findIndex(s => s.name === k); if (byShelf) G.sort((a, b) => pos(a[0]) - pos(b[0])); else if (q.group === 'added') G.sort((a, b) => b[0] - a[0]); else if (q.group !== 'none') G.sort((a, b) => String(a[0]).localeCompare(String(b[0]), getLang(), { numeric: true }));
  $('#shelves').replaceChildren(...G.map(([k, list]) => {
    const sh = byShelf ? find(k) : null, name = byShelf && !sh ? t('notopic') : String(k), cover = q.view === 'cover';
    return h('section', { 'data-shelf': byShelf ? k : null, ...(byShelf ? takes(k) : {}) }, name !== '' && h('div', { class: 'gh' }, h('h2', {}, name, sh && ibtn('edit', t('editshelf'), () => editShelf(sh, reshelve))), byShelf && !sh && list.length ? h('button', { type: 'button', onclick: () => lib.placeLoose(draw) }, t('placeall')) : null, h('span', {}, t('count', list.length, list.length))),
      h('div', { class: cover ? 'covers' : 'shelf', style: byShelf && !cover ? dress(sh) : null }, list.map(cover ? onCover : onSpine), !list.length && h('p', { class: 'bareshelf' }, t('emptyshelf')), byShelf && sh && !cover && ornament(sh.theme)));
  }), ...(B.length && !L.length && !G.length ? [h('p', { class: 'none' }, t('nomatch'))] : []));
  settle(); document.fonts?.ready.then(settle);
  const v = $('#viewbtn'); v.replaceChildren(icon(q.view === 'shelf' ? 'grid' : 'shelf')); v.title = t(q.view === 'shelf' ? 'coverview' : 'shelfview'); v.setAttribute('aria-label', v.title);
}
export function initShelf(handlers) {
  on = handlers; let w;
  $('#search').addEventListener('input', e => { q.text = e.target.value; clearTimeout(w); w = setTimeout(draw, 90); });
  $('#viewbtn').addEventListener('click', () => { q.view = q.view === 'shelf' ? 'cover' : 'shelf'; pref.set('view', q.view); draw(); });
}
