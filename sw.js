// Service worker: funciona sin conexión.
const CACHE = 'musicman-v20';
const ASSETS = ['./', 'index.html', 'styles.css?v=20', 'manifest.webmanifest', 'icons/favicon-ondam.svg', 'icons/ondam-32.png', 'icons/apple-touch-ondam.png', 'privacy.html', 'support.html', 'licenses.html', 'fonts/figtree-latin.woff2',
  'js/app.js?v=20', 'js/pitch.js?v=20', 'js/analysis.js?v=20', 'js/audio.js?v=20', 'js/db.js?v=20', 'js/draw.js?v=20', 'js/tracker.js?v=20', 'js/fft.js?v=20', 'js/chords.js?v=20', 'js/chordshapes.js?v=20', 'js/chordsview.js?v=20', 'js/metronome.js?v=20', 'js/metroview.js?v=20', 'js/native.js?v=20'];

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
