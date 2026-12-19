// Network-first so updates show up immediately; cache keeps the app working offline in the gym.
const CACHE = 'ritmo-v21';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'data.js', 'reps.js', 'stats.js', 'coach.js', 'voice.js', 'body.js', 'plan.js', 'sync.js', 'ai.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'assets/fonts/manrope-latin.woff2', 'assets/fonts/manrope-latin-ext.woff2'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    const copy = r.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request)));
});
