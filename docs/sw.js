'use strict';
const CACHE_PREFIX = 'crypto-news-';
const CACHE_NAME = CACHE_PREFIX + 'v1';
const SCOPE = new URL('./', self.location.href);
const at = path => new URL(path, SCOPE).href;

const PRECACHE = [
  './index.html', './charts.html', './tips.html',
  './style.css', './app.js', './charts.css', './charts.js', './tips.css', './tips.js',
  './pwa.css', './pwa.js', './manifest.webmanifest', './data/news.json',
  './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
  './offline.html'
];

// One offline copy per file, regardless of version or news timestamp queries.
function cacheKey(url) {
  const u = new URL(url);
  u.search = '';
  u.hash = '';
  if (u.href === SCOPE.href) return at('./index.html');
  return u.href;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(PRECACHE.map(async path => {
      const url = at(path);
      // A failed optional offline copy must not prevent installation.
      try {
        const response = await fetch(url, {cache: 'no-cache'});
        if (response.ok && response.type === 'basic') {
          await cache.put(cacheKey(url), response);
        }
      } catch (err) {
        // Runtime requests will cache the file when it is next loaded.
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.href.startsWith(SCOPE.href)) return;
  if (url.pathname === new URL('./sw.js', SCOPE).pathname) return;
  if (request.headers.has('range')) return;
  // Only handle the app's own pages, assets and news data.
  const isDocument = request.mode === 'navigate';
  if (!isDocument && !/\.(?:html|css|js|json|webmanifest|png|svg|ico|jpe?g|webp)$/i.test(url.pathname)) return;

  let store = Promise.resolve();
  const network = (async () => {
    let response;
    try {
      // Revalidate with the server so a normal reload sees new deployments,
      // despite GitHub Pages allowing browser caching for several minutes.
      const cacheMode = request.cache === 'no-store' || request.cache === 'reload' ? request.cache : 'no-cache';
      response = await fetch(request, {cache: cacheMode});
    } catch (err) {
      try {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(cacheKey(url));
        if (cached) return cached;
        if (isDocument) {
          const offline = await cache.match(at('./offline.html'));
          if (offline) return offline;
        }
      } catch (_) {}
      throw err;
    }
    if (response.status === 200 && response.type === 'basic') {
      const copy = response.clone();
      store = caches.open(CACHE_NAME)
        .then(cache => cache.put(cacheKey(url), copy))
        .catch(() => {});
      // Make the next page load go through this worker instead of reusing
      // the browser's cached copy of the script or stylesheet.
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'no-store');
      return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
    }
    return response;
  })();

  event.respondWith(network);
  event.waitUntil(network.then(() => store, () => {}));
});
