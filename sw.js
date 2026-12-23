/* VocabForge service worker: lets Learn, Quiz and Ledger open with no connection.
   Network first, so a new version shows as soon as you're online; the saved copy
   is only used when the network fails. Requests to other sites (dictionary,
   Wiktionary, GitHub Gist sync) are left alone. */
const CACHE = 'vocabforge-v12';
const APP_SHELL = [
  './',
  'index.html',
  'styles.css?v=12',
  'js/data.js?v=12',
  'js/app.js?v=12',
  'manifest.webmanifest',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then(resp => {
        if (resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE).then(cache => cache.put(req, copy));
        }
        return resp;
      })
      .catch(async () => {
        const cached = await caches.match(req) || await caches.match(req, { ignoreSearch: true });
        if (cached) return cached;
        // Opening the app (also with ?lookup=word) falls back to the saved page.
        if (req.mode === 'navigate') return caches.match('index.html');
        return Response.error();
      })
  );
});
