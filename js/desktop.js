// Installing the app: through the Claude desktop app for the claude.ai link, through the browser on its own address.
import { hosted } from './util.js';
export const desk = { can: false, installed: matchMedia('(display-mode: standalone)').matches, offline: false, ask: null };
let told = () => {};
export const onDesk = f => { told = f; };
if (hosted) window.claude.use('desktop').then(async d => {
  if (!d) return;
  if (d.app) {            // running in its own window: give it the Stillshelf icon
    desk.installed = true;
    const b = await (await fetch('icons/app-256.png')).blob(), r = new FileReader();
    r.onload = () => d.app.dock.setIcon(r.result).catch(console.error); r.readAsDataURL(b);
  }
  const s = await d.install.state(); if (s === 'installed') desk.installed = true;
  if (s === 'available') { desk.can = true; desk.ask = async () => { const r = await d.install.request(); if (r === 'installed') { desk.can = false; desk.installed = true; told(); } }; }
  told();
}).catch(console.error);
else {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); desk.can = true; desk.ask = async () => { e.prompt(); const r = await e.userChoice; if (r.outcome === 'accepted') { desk.can = false; desk.installed = true; told(); } }; told(); });
  addEventListener('appinstalled', () => { desk.can = false; desk.installed = true; told(); });
  if (isSecureContext && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { desk.offline = true; told(); }).catch(() => {});
}
