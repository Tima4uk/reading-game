// Service Worker для офлайн-работы PWA «Словознайка»
const CACHE_NAME = 'slovo-pwa-v46';
const TTS_CACHE_NAME = 'slovo-tts-v1';

const PRECACHE_URLS = [
  './',
  './index.html',
  './style.css?v=46',
  './manifest.json',
  './assets/fonts/Propisi.ttf?v=46',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/audio/manifest.json?v=46',
  './assets/audio/ru/phonemes/b.mp3',
  './assets/audio/ru/phonemes/g.mp3',
  './assets/audio/ru/phonemes/d.mp3',
  './assets/audio/ru/phonemes/k.mp3',
  './assets/audio/ru/phonemes/p.mp3',
  './assets/audio/ru/phonemes/t.mp3',
  './assets/audio/ru/phonemes/ts.mp3',
  './assets/audio/ru/phonemes/ch.mp3',
  './assets/audio/pl/phonemes/f.mp3',
  './assets/audio/pl/phonemes/h.mp3',
  './assets/audio/pl/phonemes/j.mp3',
  './assets/audio/pl/phonemes/l_stroke.mp3',
  './assets/audio/pl/phonemes/n_acute.mp3',
  './assets/audio/pl/phonemes/s_acute.mp3',
  './assets/audio/pl/phonemes/w.mp3',
  './assets/audio/pl/phonemes/z_acute.mp3',
  './assets/audio/pl/phonemes/z_dot.mp3',
  './assets/audio/pl/phonemes/b.mp3',
  './assets/audio/pl/phonemes/c.mp3',
  './assets/audio/pl/phonemes/c_acute.mp3',
  './assets/audio/pl/phonemes/d.mp3',
  './assets/audio/pl/phonemes/g.mp3',
  './assets/audio/pl/phonemes/k.mp3',
  './assets/audio/pl/phonemes/p.mp3',
  './assets/audio/pl/phonemes/t.mp3',
  './assets/audio/en/phonemes/b.mp3',
  './assets/audio/en/phonemes/c.mp3',
  './assets/audio/en/phonemes/d.mp3',
  './assets/audio/en/phonemes/f.mp3',
  './assets/audio/en/phonemes/g.mp3',
  './assets/audio/en/phonemes/h.mp3',
  './assets/audio/en/phonemes/j.mp3',
  './assets/audio/en/phonemes/k.mp3',
  './assets/audio/en/phonemes/p.mp3',
  './assets/audio/en/phonemes/q.mp3',
  './assets/audio/en/phonemes/t.mp3',
  './assets/audio/en/phonemes/v.mp3',
  './assets/audio/en/phonemes/w.mp3',
  './assets/audio/en/phonemes/x.mp3',
  './src/after-primer.js?v=46',
  './src/alphabet.js?v=46',
  './src/app.js?v=46',
  './src/audio.js?v=46',
  './src/books-hub.js?v=46',
  './src/companion.js?v=46',
  './src/data.js?v=46',
  './src/kocham-czytac.js?v=46',
  './src/learning-store.js?v=46',
  './src/letter-lessons.js?v=46',
  './src/letter-puzzle.js?v=46',
  './src/letter-tracer.js?v=46',
  './src/parent-dashboard.js?v=46',
  './src/phonics.js?v=46',
  './src/player-context.js?v=46',
  './src/practice-lab.js?v=46',
  './src/reading-hub.js?v=46',
  './src/stickers.js?v=46',
  './src/sync.js?v=46',
  './src/voice-praise.js?v=46',
  './src/word-builder.js?v=46',
  './src/word-logic.js?v=46',
  './src/word-search.js?v=46',
  './src/word-translate.js?v=46',
  './src/words-hub.js?v=46'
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
