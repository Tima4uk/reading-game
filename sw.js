// Service Worker для офлайн-работы PWA «Словознайка»
const CACHE_NAME = 'slovo-pwa-v42';
const TTS_CACHE_NAME = 'slovo-tts-v1';

const PRECACHE_URLS = [
  './',
  './index.html',
  './style.css?v=42',
  './manifest.json',
  './assets/fonts/Propisi.ttf?v=42',
  './src/app.js?v=42',
  './src/sync.js?v=42',
  './src/audio.js?v=42',
  './src/voice-praise.js?v=42',
  './src/learning-store.js?v=42',
  './src/parent-dashboard.js?v=42',
  './src/letter-tracer.js?v=42',
  './src/practice-lab.js?v=42',
  './src/kocham-czytac.js?v=42',
  './src/after-primer.js?v=42'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        PRECACHE_URLS.map((url) => cache.add(new Request(url, { cache: 'reload' })))
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== TTS_CACHE_NAME)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Нейронная озвучка (/api/tts): Cache-First для мгновенного повтора и работы в офлайне
  if (url.pathname === '/api/tts') {
    event.respondWith(
      caches.open(TTS_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const netRes = await fetch(req);
        if (netRes && netRes.status === 200) {
          cache.put(req, netRes.clone());
        }
        return netRes;
      })
    );
    return;
  }

  // Остальные API-запросы (синхронизация, голосовые похвалы) никогда не кэшируем
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  const isAssetOrFont =
    (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com';

  if (isAssetOrFont) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((netRes) => {
          if (netRes && netRes.status === 200) {
            const copy = netRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return netRes;
        });
      })
    );
    return;
  }

  // Оболочка приложения, HTML, JS, CSS: Network-First с фолбэком в кэш для офлайна
  event.respondWith(
    fetch(req)
      .then((netRes) => {
        if (netRes && netRes.status === 200) {
          const copy = netRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return netRes;
      })
      .catch(async () => {
        const cached = await caches.match(req, { ignoreSearch: false });
        if (cached) return cached;
        if (req.mode === 'navigate') {
          const fallback = await caches.match('./index.html');
          if (fallback) return fallback;
        }
        return caches.match(req, { ignoreSearch: true });
      })
  );
});
