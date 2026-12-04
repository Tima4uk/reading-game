// Service Worker для офлайн-работы PWA «Словознайка»
const CACHE_NAME = 'slovo-pwa-v39';

const PRECACHE_URLS = [
  './',
  './index.html',
  './style.css?v=39',
  './manifest.json',
  './assets/fonts/MiamaNuevaMedium.ttf?v=39',
  './src/app.js?v=39',
  './src/sync.js?v=39',
  './src/audio.js?v=39',
  './src/letter-tracer.js?v=39',
  './src/practice-lab.js?v=39',
  './src/kocham-czytac.js?v=39',
  './src/after-primer.js?v=39'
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
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // API-запросы синхронизации никогда не кэшируем (в том числе кросс-доменные к VPS)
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
