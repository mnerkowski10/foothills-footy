// Foothills Skills service worker: lets the app install on a phone and open offline.
const V = 'ffskills-v2';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'data.js', 'firebase/config.js', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-touch-icon.png', 'favicon-32.png'];
const CDN = ['irp.cdn-website.com', 'fonts.gstatic.com', 'fonts.googleapis.com'];   // logo, posters, coach voice, fonts
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const url = new URL(r.url);
  // App files: network first and checked with the server each time, so updates show up straight away; the saved copy when offline.
  if (url.origin === location.origin) {
    e.respondWith(fetch(r, { cache: 'no-cache' }).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; })
      .catch(() => caches.match(r, { ignoreSearch: true }).then(hit => hit || caches.match('index.html'))));
    return;
  }
  // Pictures, coach voice and fonts: saved copy first. Videos and Firebase always come from the network.
  if (CDN.includes(url.hostname)) {
    e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => {
      if (res && (res.ok || res.type === 'opaque')) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); }
      return res;
    })));
  }
});
