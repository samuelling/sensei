// Freehands service worker: the app works with no connection.
// Network first for the app's own files, so updates arrive as soon as you are online;
// the cached copy is used when the network is not there. Nothing else is cached,
// and requests to other sites (the Claude API) are never touched.
const CACHE = 'sensei-v8';
const FILES = [
  './',
  'index.html',
  'icon.svg',
  'manifest.webmanifest',
  'draw/',
  'draw/index.html',
  'piano/',
  'piano/index.html',
  'css/app.css',
  'css/sensei.css',
  'js/app.js',
  'js/sensei.js',
  'js/ui/claude.js',
  'js/ui/demo.js',
  'js/ui/artrefs.js',
  'js/ui/dropbox.js',
  'js/ui/pad.js',
  'js/ui/photos.js',
  'js/core/critique.js',
  'js/core/curriculum.js',
  'js/core/demos.js',
  'js/core/exercises.js',
  'js/core/geometry.js',
  'js/core/progress.js',
  'js/core/scenes.js',
  'js/core/staircase.js',
  'js/core/studio.js',
  'js/core/teacher.js',
  'js/core/why.js',
  'js/drills/index.js',
  'piano/css/app.css',
  'piano/js/analysis.js',
  'piano/js/app.js',
  'piano/js/audio.js',
  'piano/js/curriculum.js',
  'piano/js/drills.js',
  'piano/js/generic.js',
  'piano/js/input.js',
  'piano/js/notation.js',
  'piano/js/pieces.js',
  'piano/js/reading.js',
  'piano/js/roll.js',
  'piano/js/runner.js',
  'piano/js/sensei.js',
  'piano/js/sight.js',
  'piano/js/store.js',
  'piano/js/teach.js',
  'piano/js/theory.js',
  'piano/js/ui.js',
  'piano/js/drops/index.js',
  'piano/vendor/vexflow.js',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
