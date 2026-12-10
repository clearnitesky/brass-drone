// Offline cache: serve the app's files from cache, refresh them in the background.
// Bump VERSION when files change so phones pick up the new copy.
const VERSION = 'brass-drone-v2';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/main.js',
  'js/ui.js',
  'js/spectrum.js',
  'js/presets.js',
  'js/scenes.js',
  'js/state.js',
  'js/tuning.js',
  'js/synth/constants.js',
  'js/synth/effects.js',
  'js/synth/engine.js',
  'js/synth/rhythm.js',
  'js/synth/shapes.js',
  'js/synth/voice.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(e.request, { ignoreSearch: true });
      const network = fetch(e.request)
        .then((res) => {
          if (res.ok) cache.put(e.request, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached ?? network;
    }),
  );
});
