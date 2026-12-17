// Service Worker для офлайн-работы PWA «Словознайка»
const CACHE_NAME = 'slovo-pwa-v49';
const TTS_CACHE_NAME = 'slovo-tts-v1';

const PRECACHE_URLS = [
  './',
  './index.html',
  './style.css?v=49',
  './manifest.json',
  './assets/fonts/Propisi.ttf?v=49',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/audio/manifest.json?v=49',
  './assets/audio/ru/phonemes/a.mp3?v=49',
  './assets/audio/ru/phonemes/b.mp3?v=49',
  './assets/audio/ru/phonemes/v.mp3?v=49',
  './assets/audio/ru/phonemes/g.mp3?v=49',
  './assets/audio/ru/phonemes/d.mp3?v=49',
  './assets/audio/ru/phonemes/e.mp3?v=49',
  './assets/audio/ru/phonemes/yo.mp3?v=49',
  './assets/audio/ru/phonemes/zh.mp3?v=49',
  './assets/audio/ru/phonemes/z.mp3?v=49',
  './assets/audio/ru/phonemes/i.mp3?v=49',
  './assets/audio/ru/phonemes/j.mp3?v=49',
  './assets/audio/ru/phonemes/k.mp3?v=49',
  './assets/audio/ru/phonemes/l.mp3?v=49',
  './assets/audio/ru/phonemes/m.mp3?v=49',
  './assets/audio/ru/phonemes/n.mp3?v=49',
  './assets/audio/ru/phonemes/o.mp3?v=49',
  './assets/audio/ru/phonemes/p.mp3?v=49',
  './assets/audio/ru/phonemes/r.mp3?v=49',
  './assets/audio/ru/phonemes/s.mp3?v=49',
  './assets/audio/ru/phonemes/t.mp3?v=49',
  './assets/audio/ru/phonemes/u.mp3?v=49',
  './assets/audio/ru/phonemes/f.mp3?v=49',
  './assets/audio/ru/phonemes/kh.mp3?v=49',
  './assets/audio/ru/phonemes/ts.mp3?v=49',
  './assets/audio/ru/phonemes/ch.mp3?v=49',
  './assets/audio/ru/phonemes/sh.mp3?v=49',
  './assets/audio/ru/phonemes/shch.mp3?v=49',
  './assets/audio/ru/phonemes/hard_sign.mp3?v=49',
  './assets/audio/ru/phonemes/y.mp3?v=49',
  './assets/audio/ru/phonemes/soft_sign.mp3?v=49',
  './assets/audio/ru/phonemes/eh.mp3?v=49',
  './assets/audio/ru/phonemes/yu.mp3?v=49',
  './assets/audio/ru/phonemes/ya.mp3?v=49',
  './assets/audio/pl/phonemes/a.mp3?v=49',
  './assets/audio/pl/phonemes/a_ogonek.mp3?v=49',
  './assets/audio/pl/phonemes/b.mp3?v=49',
  './assets/audio/pl/phonemes/c.mp3?v=49',
  './assets/audio/pl/phonemes/c_acute.mp3?v=49',
  './assets/audio/pl/phonemes/d.mp3?v=49',
  './assets/audio/pl/phonemes/e.mp3?v=49',
  './assets/audio/pl/phonemes/e_ogonek.mp3?v=49',
  './assets/audio/pl/phonemes/f.mp3?v=49',
  './assets/audio/pl/phonemes/g.mp3?v=49',
  './assets/audio/pl/phonemes/h.mp3?v=49',
  './assets/audio/pl/phonemes/i.mp3?v=49',
  './assets/audio/pl/phonemes/j.mp3?v=49',
  './assets/audio/pl/phonemes/k.mp3?v=49',
  './assets/audio/pl/phonemes/l.mp3?v=49',
  './assets/audio/pl/phonemes/l_stroke.mp3?v=49',
  './assets/audio/pl/phonemes/m.mp3?v=49',
  './assets/audio/pl/phonemes/n.mp3?v=49',
  './assets/audio/pl/phonemes/n_acute.mp3?v=49',
  './assets/audio/pl/phonemes/o.mp3?v=49',
  './assets/audio/pl/phonemes/o_acute.mp3?v=49',
  './assets/audio/pl/phonemes/p.mp3?v=49',
  './assets/audio/pl/phonemes/r.mp3?v=49',
  './assets/audio/pl/phonemes/s.mp3?v=49',
  './assets/audio/pl/phonemes/s_acute.mp3?v=49',
  './assets/audio/pl/phonemes/t.mp3?v=49',
  './assets/audio/pl/phonemes/u.mp3?v=49',
  './assets/audio/pl/phonemes/w.mp3?v=49',
  './assets/audio/pl/phonemes/y.mp3?v=49',
  './assets/audio/pl/phonemes/z.mp3?v=49',
  './assets/audio/pl/phonemes/z_acute.mp3?v=49',
  './assets/audio/pl/phonemes/z_dot.mp3?v=49',
  './assets/audio/en/phonemes/a.mp3?v=49',
  './assets/audio/en/phonemes/b.mp3?v=49',
  './assets/audio/en/phonemes/c.mp3?v=49',
  './assets/audio/en/phonemes/d.mp3?v=49',
  './assets/audio/en/phonemes/e.mp3?v=49',
  './assets/audio/en/phonemes/f.mp3?v=49',
  './assets/audio/en/phonemes/g.mp3?v=49',
  './assets/audio/en/phonemes/h.mp3?v=49',
  './assets/audio/en/phonemes/i.mp3?v=49',
  './assets/audio/en/phonemes/j.mp3?v=49',
  './assets/audio/en/phonemes/k.mp3?v=49',
  './assets/audio/en/phonemes/l.mp3?v=49',
  './assets/audio/en/phonemes/m.mp3?v=49',
  './assets/audio/en/phonemes/n.mp3?v=49',
  './assets/audio/en/phonemes/o.mp3?v=49',
  './assets/audio/en/phonemes/p.mp3?v=49',
  './assets/audio/en/phonemes/q.mp3?v=49',
  './assets/audio/en/phonemes/r.mp3?v=49',
  './assets/audio/en/phonemes/s.mp3?v=49',
  './assets/audio/en/phonemes/t.mp3?v=49',
  './assets/audio/en/phonemes/u.mp3?v=49',
  './assets/audio/en/phonemes/v.mp3?v=49',
  './assets/audio/en/phonemes/w.mp3?v=49',
  './assets/audio/en/phonemes/x.mp3?v=49',
  './assets/audio/en/phonemes/y.mp3?v=49',
  './assets/audio/en/phonemes/z.mp3?v=49',
  './assets/audio/ru/digraphs/zhi.mp3?v=49',
  './assets/audio/ru/digraphs/shi.mp3?v=49',
  './assets/audio/ru/digraphs/cha.mp3?v=49',
  './assets/audio/ru/digraphs/shcha.mp3?v=49',
  './assets/audio/ru/digraphs/chu.mp3?v=49',
  './assets/audio/ru/digraphs/shchu.mp3?v=49',
  './assets/audio/ru/digraphs/chk.mp3?v=49',
  './assets/audio/ru/digraphs/yo_digraph.mp3?v=49',
  './assets/audio/pl/digraphs/sz.mp3?v=49',
  './assets/audio/pl/digraphs/cz.mp3?v=49',
  './assets/audio/pl/digraphs/rz.mp3?v=49',
  './assets/audio/pl/digraphs/ch.mp3?v=49',
  './assets/audio/pl/digraphs/dz.mp3?v=49',
  './assets/audio/pl/digraphs/dz_dot.mp3?v=49',
  './assets/audio/pl/digraphs/dz_acute.mp3?v=49',
  './assets/audio/en/digraphs/ck.mp3?v=49',
  './assets/audio/en/digraphs/sh.mp3?v=49',
  './assets/audio/en/digraphs/ch.mp3?v=49',
  './assets/audio/en/digraphs/th.mp3?v=49',
  './assets/audio/en/digraphs/ng.mp3?v=49',
  './assets/audio/en/digraphs/wh.mp3?v=49',
  './assets/audio/en/digraphs/ph.mp3?v=49',
  './assets/audio/en/digraphs/qu.mp3?v=49',
  './assets/audio/en/digraphs/oo.mp3?v=49',
  './assets/audio/en/digraphs/ee.mp3?v=49',
  './assets/audio/ru/letters/a.mp3?v=49',
  './assets/audio/ru/letters/b.mp3?v=49',
  './assets/audio/ru/letters/v.mp3?v=49',
  './assets/audio/ru/letters/g.mp3?v=49',
  './assets/audio/ru/letters/d.mp3?v=49',
  './assets/audio/ru/letters/e.mp3?v=49',
  './assets/audio/ru/letters/yo.mp3?v=49',
  './assets/audio/ru/letters/zh.mp3?v=49',
  './assets/audio/ru/letters/z.mp3?v=49',
  './assets/audio/ru/letters/i.mp3?v=49',
  './assets/audio/ru/letters/j.mp3?v=49',
  './assets/audio/ru/letters/k.mp3?v=49',
  './assets/audio/ru/letters/l.mp3?v=49',
  './assets/audio/ru/letters/m.mp3?v=49',
  './assets/audio/ru/letters/n.mp3?v=49',
  './assets/audio/ru/letters/o.mp3?v=49',
  './assets/audio/ru/letters/p.mp3?v=49',
  './assets/audio/ru/letters/r.mp3?v=49',
  './assets/audio/ru/letters/s.mp3?v=49',
  './assets/audio/ru/letters/t.mp3?v=49',
  './assets/audio/ru/letters/u.mp3?v=49',
  './assets/audio/ru/letters/f.mp3?v=49',
  './assets/audio/ru/letters/kh.mp3?v=49',
  './assets/audio/ru/letters/ts.mp3?v=49',
  './assets/audio/ru/letters/ch.mp3?v=49',
  './assets/audio/ru/letters/sh.mp3?v=49',
  './assets/audio/ru/letters/shch.mp3?v=49',
  './assets/audio/ru/letters/hard_sign.mp3?v=49',
  './assets/audio/ru/letters/y.mp3?v=49',
  './assets/audio/ru/letters/soft_sign.mp3?v=49',
  './assets/audio/ru/letters/eh.mp3?v=49',
  './assets/audio/ru/letters/yu.mp3?v=49',
  './assets/audio/ru/letters/ya.mp3?v=49',
  './assets/audio/pl/letters/a.mp3?v=49',
  './assets/audio/pl/letters/a_ogonek.mp3?v=49',
  './assets/audio/pl/letters/b.mp3?v=49',
  './assets/audio/pl/letters/c.mp3?v=49',
  './assets/audio/pl/letters/c_acute.mp3?v=49',
  './assets/audio/pl/letters/d.mp3?v=49',
  './assets/audio/pl/letters/e.mp3?v=49',
  './assets/audio/pl/letters/e_ogonek.mp3?v=49',
  './assets/audio/pl/letters/f.mp3?v=49',
  './assets/audio/pl/letters/g.mp3?v=49',
  './assets/audio/pl/letters/h.mp3?v=49',
  './assets/audio/pl/letters/i.mp3?v=49',
  './assets/audio/pl/letters/j.mp3?v=49',
  './assets/audio/pl/letters/k.mp3?v=49',
  './assets/audio/pl/letters/l.mp3?v=49',
  './assets/audio/pl/letters/l_stroke.mp3?v=49',
  './assets/audio/pl/letters/m.mp3?v=49',
  './assets/audio/pl/letters/n.mp3?v=49',
  './assets/audio/pl/letters/n_acute.mp3?v=49',
  './assets/audio/pl/letters/o.mp3?v=49',
  './assets/audio/pl/letters/o_acute.mp3?v=49',
  './assets/audio/pl/letters/p.mp3?v=49',
  './assets/audio/pl/letters/r.mp3?v=49',
  './assets/audio/pl/letters/s.mp3?v=49',
  './assets/audio/pl/letters/s_acute.mp3?v=49',
  './assets/audio/pl/letters/t.mp3?v=49',
  './assets/audio/pl/letters/u.mp3?v=49',
  './assets/audio/pl/letters/w.mp3?v=49',
  './assets/audio/pl/letters/y.mp3?v=49',
  './assets/audio/pl/letters/z.mp3?v=49',
  './assets/audio/pl/letters/z_acute.mp3?v=49',
  './assets/audio/pl/letters/z_dot.mp3?v=49',
  './assets/audio/en/letters/a.mp3?v=49',
  './assets/audio/en/letters/b.mp3?v=49',
  './assets/audio/en/letters/c.mp3?v=49',
  './assets/audio/en/letters/d.mp3?v=49',
  './assets/audio/en/letters/e.mp3?v=49',
  './assets/audio/en/letters/f.mp3?v=49',
  './assets/audio/en/letters/g.mp3?v=49',
  './assets/audio/en/letters/h.mp3?v=49',
  './assets/audio/en/letters/i.mp3?v=49',
  './assets/audio/en/letters/j.mp3?v=49',
  './assets/audio/en/letters/k.mp3?v=49',
  './assets/audio/en/letters/l.mp3?v=49',
  './assets/audio/en/letters/m.mp3?v=49',
  './assets/audio/en/letters/n.mp3?v=49',
  './assets/audio/en/letters/o.mp3?v=49',
  './assets/audio/en/letters/p.mp3?v=49',
  './assets/audio/en/letters/q.mp3?v=49',
  './assets/audio/en/letters/r.mp3?v=49',
  './assets/audio/en/letters/s.mp3?v=49',
  './assets/audio/en/letters/t.mp3?v=49',
  './assets/audio/en/letters/u.mp3?v=49',
  './assets/audio/en/letters/v.mp3?v=49',
  './assets/audio/en/letters/w.mp3?v=49',
  './assets/audio/en/letters/x.mp3?v=49',
  './assets/audio/en/letters/y.mp3?v=49',
  './assets/audio/en/letters/z.mp3?v=49',
  './src/after-primer.js?v=49',
  './src/alphabet.js?v=49',
  './src/app.js?v=49',
  './src/audio.js?v=49',
  './src/books-hub.js?v=49',
  './src/companion.js?v=49',
  './src/data.js?v=49',
  './src/kocham-czytac.js?v=49',
  './src/learning-store.js?v=49',
  './src/letter-lessons.js?v=49',
  './src/letter-puzzle.js?v=49',
  './src/letter-tracer.js?v=49',
  './src/parent-dashboard.js?v=49',
  './src/phonics.js?v=49',
  './src/player-context.js?v=49',
  './src/practice-lab.js?v=49',
  './src/reading-hub.js?v=49',
  './src/stickers.js?v=49',
  './src/sync.js?v=49',
  './src/voice-praise.js?v=49',
  './src/word-builder.js?v=49',
  './src/word-logic.js?v=49',
  './src/word-search.js?v=49',
  './src/word-translate.js?v=49',
  './src/words-hub.js?v=49'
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
