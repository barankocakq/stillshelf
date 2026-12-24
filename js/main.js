import { $, h, dialog, toast, hosted, pref, icon } from './util.js';
import { t, setLang, getLang } from './i18n.js';
import * as store from './store.js';
import * as lib from './library.js';
import { initShelf, draw, topics } from './shelf.js';
import { details } from './details.js';
import { openBook, closeBook } from './reader.js';
import * as folder from './folder.js';
import { desk, onDesk } from './desktop.js';
import { guide } from './guide.js';
import { initNotes, loadNotes } from './notes.js';
import { shelves } from './shelves.js';

setLang(pref.get('lang', (navigator.language || '').toLowerCase().startsWith('tr') ? 'tr' : 'en'));
const words = () => {
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t(e.dataset.t);
  if (document.body.dataset.tab) setTab(document.body.dataset.tab);
  for (const e of document.querySelectorAll('[data-l]')) { e.title = t(e.dataset.l); e.setAttribute('aria-label', e.title); }
};
const edit = b => details(b, { changed: draw, removed: x => { x.gone = true; closeBook(); draw(); }, topics: topics() });
const tab = () => document.body.dataset.tab;
const read = (b, from, at) => openBook(b, from, { closed: () => { draw(); if (tab() === 'notes') loadNotes(); }, edit }, at);
function setTab(k) {
  document.body.dataset.tab = k; for (const b of document.querySelectorAll('#tabs button')) { b.classList.toggle('on', b.dataset.tab === k); b.setAttribute('aria-pressed', b.dataset.tab === k); }
  const s = $('#search'); if (s.value) { s.value = ''; s.dispatchEvent(new Event('input')); } s.placeholder = t(k === 'notes' ? 'nsearch' : 'search'); s.setAttribute('aria-label', s.placeholder); if (k === 'notes') loadNotes();
}
const add = (files, to) => lib.addFiles(files, draw, to).then(() => { draw(); nag(); });

const day = ms => new Intl.DateTimeFormat(getLang(), { day: 'numeric', month: 'long', year: 'numeric' }).format(ms);
let setd = null;
const VERSION = '1.6';
function settings() {
  const again = () => { if (setd?.open) { const y = setd.scrollTop; setd.close(); settings(); setd.scrollTop = y; } }, B = (label, onclick, x = {}) => h('button', { type: 'button', onclick, ...x }, label);
  const file = h('input', { type: 'file', id: 'zipfile', accept: '.zip', hidden: true, onchange: async e => { const f = e.target.files[0]; setd.close(); if (f) { await lib.restore(f); draw(); } } });
  const ok = (yes, text) => h('p', { class: 'ok' + (yes ? '' : ' no') }, icon(yes ? 'check' : 'info', 20), h('span', {}, text));
  const status = h('div', {}), size = h('span', {}), bk = pref.get('backed', null), F = folder.state;
  navigator.storage?.persisted?.().then(p => status.replaceChildren(ok(p, t(p ? 'safe' : 'unsafe')))).catch(() => {});
  navigator.storage?.estimate?.().then(e => { size.textContent = '. ' + t('space', (e.usage / 1048576).toFixed(0) + ' MB'); }).catch(() => {});
  const d = setd = dialog(t('settings'), h('div', { class: 'set' },
    h('div', { class: 'two' }, h('label', {}, h('span', {}, t('lang')), h('select', { id: 'lang', onchange: e => { setLang(e.target.value); pref.set('lang', getLang()); words(); draw(); nag(); again(); } }, [['tr', 'Türkçe'], ['en', 'English']].map(([v, n]) => h('option', { value: v, selected: v === getLang() }, n)))), B(t('help'), () => { d.close(); guide(); }, { class: 'low' })),
    h('h3', {}, t('data')), h('p', {}, t('dataP')), status,
    h('p', {}, t('backupP')), h('div', { class: 'row' }, B(t('backup'), () => { d.close(); lib.backup().then(nag); }, { class: 'main', disabled: !lib.books.length }), B(t('restore'), () => file.click()), file),
    h('p', { class: 'fine' }, bk ? t('lastbk', day(bk.at)) : t('nobk'), size),
    folder.canFolder ? [h('b', {}, t('folder')), h('p', {}, t('folderP')), F.on && ok(true, t('folderon', F.name)), F.asks && ok(false, t('folderask', F.name)),
      h('div', { class: 'row' }, F.asks && B(t('allow'), () => folder.reconnect().then(again), { class: 'main' }), !F.on && !F.asks && B(t('pickf'), () => folder.pickFolder().then(again)), (F.on || F.asks) && B(t('stop'), () => folder.forget().then(again)), B(t('fromf'), async () => { const m = await folder.readFolder(); if (!m) return; d.close(); await lib.restore(m); draw(); }))] : h('p', { class: 'fine' }, t('nofolder')),
    h('h3', {}, t('app')), desk.installed && ok(true, t('installed')), desk.can && h('div', { class: 'row' }, B(t('install'), () => desk.ask(), { class: 'main' })), !desk.can && !desk.installed && h('p', {}, t(hosted ? 'insthost' : 'insthow')),
    ok(desk.offline, t(hosted ? 'offhosted' : desk.offline ? 'offon' : 'offwait')),
    !hosted && h('label', { class: 'chk' }, h('input', { type: 'checkbox', id: 'online', checked: pref.get('online', true), onchange: e => pref.set('online', e.target.checked) }), h('span', {}, h('b', {}, t('online')), h('small', {}, t('onlineP')))),
    h('p', { class: 'fine' }, hosted ? t('netoff') + ' ' : '', t('opensrc'), ' ', h('b', {}, t('version', VERSION)))));
}
// One quiet line when the library has grown and nothing has been backed up for a while.
function nag() {
  const n = lib.books.length, bk = pref.get('backed', { at: 0, n: 0 }), F = folder.state, e = $('#nag');
  if (desk.fresh) { e.hidden = false; return e.replaceChildren(h('span', {}, t('fresh')), h('button', { type: 'button', onclick: () => location.reload() }, t('reload'))); }
  const need = F.asks || !F.on && n >= 3 && (n - bk.n >= 3 || Date.now() - bk.at > 30 * 864e5) && Date.now() > pref.get('nag', 0);
  e.hidden = !need; if (!need) return;
  e.replaceChildren(h('span', {}, F.asks ? t('folderask', F.name) : t('bknag')), F.asks ? h('button', { type: 'button', onclick: () => folder.reconnect() }, t('allow')) : h('button', { type: 'button', onclick: () => lib.backup().then(nag) }, t('backup')),
    !F.asks && h('button', { type: 'button', class: 'plain', onclick: () => { pref.set('nag', Date.now() + 7 * 864e5); nag(); } }, t('later')) || '');
}

const pick = $('#pick');
for (const b of document.querySelectorAll('.addbtn')) b.addEventListener('click', () => pick.click());
pick.addEventListener('change', () => { const f = [...pick.files]; pick.value = ''; add(f); });
$('#setbtn').addEventListener('click', settings);
for (const b of document.querySelectorAll('.helpbtn')) b.addEventListener('click', () => guide());
addEventListener('keydown', e => { if (e.key === '?' && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) guide(document.documentElement.classList.contains('reading') ? 'read' : 'start'); });
let over = 0; const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', e => { if (hasFiles(e)) { over++; document.body.classList.add('over'); } });
addEventListener('dragleave', e => { if (hasFiles(e) && --over <= 0) { over = 0; document.body.classList.remove('over'); } });
addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); over = 0; document.body.classList.remove('over'); add([...e.dataTransfer.files], e.target.closest?.('[data-shelf]')?.dataset.shelf); });

// the empty shelf still looks like a shelf
const cloth = ['#1c2a63', '#7a2333', '#e9b23a', '#1f5a4c', '#f0532d', '#2f6690', '#3b3f46', '#a63d57', '#8cc0d8', '#8a6a1f', '#6a4a7c', '#d98c6a'];
$('.ghosts').append(...Array.from({ length: 34 }, (_, i) => h('i', { style: { width: 22 + i * 37 % 29 + 'px', height: 58 + i * 53 % 31 + '%', 'background-color': cloth[i * 7 % 12] } })));
initShelf({ open: read, edit }); initNotes((b, m) => read(b, null, m)); words(); setTab('books'); scrollTo(0, 0);
for (const b of document.querySelectorAll('#tabs button')) b.addEventListener('click', () => { setTab(b.dataset.tab); scrollTo(0, 0); });
await store.openStore(); await lib.load();
document.body.classList.remove('boot'); draw(); nag();
const fresh = () => { nag(); const f = document.activeElement; if (setd?.open && !(f && /INPUT|SELECT/.test(f.tagName))) { setd.close(); settings(); } };
onDesk(fresh); folder.initFolder(() => lib.books, nag, () => ({ shelves }));
if (store.volatile) { $('#warn').textContent = t('volatile'); $('#warn').hidden = false; }
window.launchQueue?.setConsumer(async p => { if (p.files?.length) add(await Promise.all(p.files.map(f => f.getFile()))); });
