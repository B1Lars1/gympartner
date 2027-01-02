// Gjør at appen åpner uten nett (dårlig dekning i treningssenter).
// Øk VERSION ved hver endring av appen, ellers får ikke telefonen den nye versjonen.
const VERSION = 'v7';
const CACHE = `gympartner-${VERSION}`;
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/base.css',
  'css/home.css',
  'css/exercises.css',
  'css/workout.css',
  'css/timer.css',
  'css/stats.css',
  'js/theme.js',
  'js/app.js',
  'js/store.js',
  'js/ui.js',
  'js/figures.js',
  'js/exercise-sheets.js',
  'js/week.js',
  'js/pace.js',
  'js/confetti.js',
  'js/data/exercises.js',
  'js/data/howto.js',
  'js/data/program.js',
  'js/data/presets.js',
  'js/pages/home.js',
  'js/pages/edit.js',
  'js/pages/workout.js',
  'js/pages/run.js',
  'js/pages/timer.js',
  'js/pages/stats.js',
  'js/timer/engine.js',
  'js/timer/audio.js',
  'js/timer/editor.js',
  'fonts/gilda-display.woff2',
  'fonts/hanken-grotesk.woff2',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('gympartner-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request, { ignoreSearch: true })) ?? fetch(e.request)));
});
