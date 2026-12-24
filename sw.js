// Keeps the app itself on the device so it opens without a connection. Books live in IndexedDB, not here.
const CACHE = 'stillshelf-0fd02ca7e5';
const FILES = ["./", "css/app.css", "css/reader.css", "fonts/figtree-latin-ext-wght-normal.woff2", "fonts/figtree-latin-wght-normal.woff2", "fonts/literata-latin-ext-wght-normal.woff2", "fonts/literata-latin-wght-normal.woff2", "icons/app-192.png", "icons/app-256.png", "icons/app-512.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon.svg", "index.html", "js/desktop.js", "js/details.js", "js/folder.js", "js/gestures.js", "js/guide.js", "js/i18n.js", "js/library.js", "js/look.js", "js/main.js", "js/marks.js", "js/notes.js", "js/online.js", "js/page.js", "js/palette.js", "js/pdf.js", "js/reader.js", "js/shelf.js", "js/shelves.js", "js/store.js", "js/util.js", "js/zip.js", "manifest.webmanifest", "vendor/pdfjs/LICENSE.txt", "vendor/pdfjs/cmaps.json", "vendor/pdfjs/fonts.json", "vendor/pdfjs/pdf.min.js", "vendor/pdfjs/pdf.worker.min.js", "vendor/pdfjs/wasm.json", "vendor/pdfjs/wasm/jbig2_nowasm_fallback.js", "vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('stillshelf-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
