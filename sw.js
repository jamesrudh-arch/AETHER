const CACHE = 'aether-shell-v13';
const APP_SHELL_PATHS = [
  './',
  './index.html',
  './styles.css',
  './src/app.js',
  './src/core/agency.js',
  './src/core/id.js',
  './src/core/store.js',
  './src/core/coordinator.js',
  './src/core/model-lease.js',
  './src/core/persistence.js',
  './src/core/secure-sync.js',
  './src/core/secure-key-store.js',
  './src/core/encrypted-outbox.js',
  './src/core/engine.js',
  './src/core/intelligence.js',
  './src/core/memory.js',
  './src/core/models.js',
  './src/core/personality.js',
  './src/core/planner.js',
  './src/core/research.js',
  './src/core/sensors.js',
  './src/core/voice.js',
  './src/core/vision.js',
  './src/core/runtime.js',
  './src/core/tasks.js',
  './src/core/context.js',
  './src/core/cognition.js',
  './src/core/paths.js',
  './src/core/providers/webllm.js',
  './src/core/providers/remote.js',
  './node_modules/@mlc-ai/web-llm/lib/index.js',
  './manifest.webmanifest'
];

function appRoot() {
  return new URL('./', self.registration.scope);
}

function appShellUrls() {
  const root = appRoot();
  return APP_SHELL_PATHS.map((path) => new URL(path, root).toString());
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(appShellUrls())));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
  ));
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin || new URL(event.request.url).pathname.includes('/api/')) return;
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(event.request, copy));
      return response;
    }).catch(() => event.request.mode === 'navigate' ? caches.match(new URL('./index.html', appRoot()).toString()) : Response.error()))
  );
});
