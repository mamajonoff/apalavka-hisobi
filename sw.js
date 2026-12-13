/* Internet bo'lsa yangi versiyani oladi, bo'lmasa keshdan ishlaydi */
const CACHE = 'apalavka-v18';
const FILES = ['./', 'index.html', 'style.css', 'calc.js', 'view3d.js', 'app.js','manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    /* no-cache: brauzerning eski nusxasi yangi fayllarga aralashib ketmasin */
    fetch(event.request.url, { cache: 'no-cache' })
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
