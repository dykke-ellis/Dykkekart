// Enkel mellomlagring: appen og vrakdataene virker uten nett, nyeste versjon hentes når nett finnes.
const C = 'dykkekart-v5';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'vrak.json', 'dp.json', 'manifest.webmanifest', 'ikon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('dykkekart-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.pathname.includes('/sjekkliste/')) return;
  if (u.origin === location.origin || u.host === 'cdnjs.cloudflare.com') {
    e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
  }
});
