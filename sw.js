// Service worker: funciona sin conexión.
const CACHE = 'musicman-v17';
const ASSETS = ['./', 'index.html', 'styles.css?v=17', 'manifest.webmanifest', 'icons/favicon-ondam.svg', 'icons/ondam-32.png', 'icons/apple-touch-ondam.png', 'privacy.html', 'support.html', 'fonts/figtree-latin.woff2',
  'js/app.js?v=17', 'js/pitch.js?v=17', 'js/analysis.js?v=17', 'js/audio.js?v=17', 'js/db.js?v=17', 'js/draw.js?v=17', 'js/tracker.js?v=17', 'js/fft.js?v=17', 'js/chords.js?v=17', 'js/chordshapes.js?v=17', 'js/chordsview.js?v=17', 'js/metronome.js?v=17', 'js/metroview.js?v=17', 'js/native.js?v=17'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));
// Red primero, caché como respaldo. «no-cache» obliga a preguntar al servidor si hay versión
// nueva (en vez de fiarse de la caché del navegador), así una actualización llega entera.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const sameOrigin = new URL(e.request.url).origin === self.location.origin;
  e.respondWith(fetch(e.request, sameOrigin ? { cache: 'no-cache' } : undefined).then((r) => {
    const copy = r.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request)));
});
