// The book card: details, cover, spine.
import { h, $, dialog, toast, hosted, icon } from './util.js';
import { t } from './i18n.js';
import * as store from './store.js';
import { coverUrl, setCover, save, remove } from './library.js';
import { openPdf, pageCanvas } from './pdf.js';
import { byWords, coverCanvas, imageCanvas, thumb } from './online.js';
import { spine, STYLES, CLOTH } from './look.js';
import { ensure, find, askShelf } from './shelves.js';
export const KINDS = ['book', 'article', 'chapter', 'thesis', 'other'], STATES = ['unread', 'reading', 'done'];

export async function details(b, { changed, removed, topics = [] }) {
  const field = (k, label, extra = {}) => h('label', { class: extra.cls }, h('span', {}, label), h('input', { id: 'f-' + k, name: k, value: String(b[k] ?? ''), ...extra, cls: null }));
  const pick = (k, label, opts) => h('label', {}, h('span', {}, label), h('select', { id: 'f-' + k, name: k }, opts.map(o => h('option', { value: o, selected: b[k] === o }, t(o)))));
  const img = h('img', { alt: t('cover') }), sp = h('div', { class: 'spbox' }), net = h('div', { class: 'net' });
  const paint = async () => { sp.replaceChildren(spine({ ...b, title: form?.elements.title.value || b.title }, find(form?.elements.topic.value || ''))); img.src = await coverUrl(b.id); };
  const recover = async (fn, from) => { try { toast(t('loading'), true); await setCover(b, await fn(), from); await save(b); toast(''); await paint(); changed(b); } catch (e) { console.error(e); toast(t(from === 'net' ? 'neterr' : 'readerr')); } };
  const num = h('input', { type: 'number', id: 'cpage', min: '1', max: String(b.pages), value: '1', 'aria-label': t('page') });
  const file = h('input', { type: 'file', id: 'cfile', accept: 'image/*', hidden: true, onchange: e => e.target.files[0] && recover(() => imageCanvas(e.target.files[0]), 'file') });
  const fromPage = () => recover(async () => { const { doc } = await openPdf((await store.get('files', b.id)).blob, b.password); try { return await pageCanvas(doc, Math.min(b.pages, Math.max(1, +num.value || 1)), 480); } finally { doc.loadingTask.destroy(); } }, 'page');
  const search = async () => {
    if (hosted) return net.replaceChildren(h('p', {}, t('netoff')));
    net.replaceChildren(h('p', {}, t('netwait')));
    try {
      const f = form.elements, r = await byWords((f.title.value + ' ' + f.author.value.split(',')[0]).trim());
      if (!r.length) return net.replaceChildren(h('p', {}, t('netnone')));
      net.replaceChildren(h('p', {}, t('netpick')), h('div', { class: 'hits' }, r.map(x => h('button', { type: 'button', onclick: () => {
        f.title.value = x.title; f.author.value = x.author || f.author.value; f.year.value ||= x.year || '';
        if (x.cover) recover(() => coverCanvas(x.cover), 'net'); net.replaceChildren();
      } }, x.cover ? h('img', { src: thumb(x.cover), alt: '', loading: 'lazy' }) : h('i'), h('span', {}, h('b', {}, x.title), h('small', {}, [x.author, x.year].filter(Boolean).join(', ')))))));
    } catch { net.replaceChildren(h('p', {}, t('neterr'))); }
  };
  const look = (k, v) => { b.look = { ...b.look, [k]: v, locked: true }; paint(); };
  const form = h('form', { class: 'det', onsubmit: async e => {
    e.preventDefault(); const f = form.elements;
    for (const k of ['title', 'author', 'publisher', 'topic', 'kind', 'status']) b[k] = f[k].value.trim();
    b.title ||= b.file; if (b.topic) b.topic = ensure(b.topic).name; b.year = parseInt(f.year.value) || null; await save(b); changed(b); d.close();
  } },
    h('div', { class: 'left' }, h('div', { class: 'cv' }, img, sp),
      h('div', { class: 'row' }, num, h('button', { type: 'button', onclick: fromPage }, t('c_page'))),
      h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => file.click() }, t('c_file')), h('button', { type: 'button', onclick: search }, t('c_net'))), file,
      h('fieldset', {}, h('legend', {}, t('spinecolor')), h('div', { class: 'sw' }, CLOTH.map(c => h('button', { type: 'button', style: { background: c }, 'aria-label': c, onclick: () => look('bg', c) })), h('input', { type: 'color', id: 'cbg', value: b.look.bg, 'aria-label': t('spinecolor'), oninput: e => look('bg', e.target.value) }))),
      h('fieldset', {}, h('legend', {}, t('spinestyle')), h('div', { class: 'row' }, STYLES.map(s => h('button', { type: 'button', onclick: () => look('style', s) }, t('st_' + s))), h('button', { type: 'button', onclick: () => { b.look = { ...b.look, locked: false }; paint(); } }, t('st_shelf'))))),
    h('div', { class: 'right' }, net, field('title', t('title'), { required: true }), field('author', t('author')), field('publisher', t('publisher')),
      h('div', { class: 'two' }, field('year', t('year'), { inputmode: 'numeric', maxlength: '4' }), field('topic', t('topic'), { list: 'topics', onchange: () => paint() }), h('button', { type: 'button', class: 'pickshelf', onclick: async () => { const p = await askShelf([{ name: b.title, book: b }], { start: form.elements.topic.value, adding: false }); if (p) { form.elements.topic.value = p[0]; paint(); } } }, t('pickshelf'))),
      h('datalist', { id: 'topics' }, topics.map(x => h('option', { value: x }))),
      h('div', { class: 'two' }, pick('kind', t('type'), KINDS), pick('status', t('status'), STATES)),
      h('p', { class: 'fine' }, `${b.pages} ${t('pages')}, ${(b.size / 1048576).toFixed(1)} MB, ${b.file}`),
      h('div', { class: 'acts' }, h('button', { class: 'main' }, t('save')), h('button', { type: 'button', class: 'plain', onclick: () => d.close() }, t('cancel')), h('span', { class: 'gap' }),
        h('button', { type: 'button', class: 'bad', onclick: e => { const p = e.target.parentNode; p.replaceChildren(h('span', {}, t('sure')), h('button', { type: 'button', class: 'main red', onclick: async () => { await remove(b); d.close(); removed(b); } }, t('yes')), h('button', { type: 'button', class: 'plain', onclick: () => d.close() }, t('cancel'))); } }, t('remove')))));
  const before = b.look, d = dialog(t('info'), form, 'wide'); let ok = false;
  form.addEventListener('submit', () => ok = true); d.addEventListener('close', () => { if (!ok && b.look !== before) { b.look = before; changed(b); } });
  paint();
}
