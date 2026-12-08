const CACHE = 'aether-shell-v12';
const APP_SHELL = [
  '/',
  '/index.html',
  '/styles.css',
  '/src/app.js',
  '/src/core/agency.js',
  '/src/core/id.js',
  '/src/core/store.js',
  '/src/core/coordinator.js',
  '/src/core/model-lease.js',
  '/src/core/persistence.js',
  '/src/core/secure-sync.js',
  '/src/core/secure-key-store.js',
  '/src/core/encrypted-outbox.js',
  '/src/core/engine.js',
  '/src/core/intelligence.js',
  '/src/core/memory.js',
  '/src/core/models.js',
  '/src/core/personality.js',
  '/src/core/planner.js',
  '/src/core/research.js',
  '/src/core/sensors.js',
  '/src/core/voice.js',
  '/src/core/vision.js',
  '/src/core/runtime.js',
  '/src/core/tasks.js',
  '/src/core/context.js',
  '/src/core/cognition.js',
  '/src/core/providers/webllm.js',
  '/src/core/providers/remote.js',
  '/manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
  ));
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.location.origin) || new URL(event.request.url).pathname.startsWith('/api/')) return;
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(event.request, copy));
      return response;
    }).catch(() => event.request.mode === 'navigate' ? caches.match('/index.html') : Response.error()))
  );
});
