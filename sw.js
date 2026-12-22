const VERSION = '1002';
const PREFIX = 'kuchnja:' + self.registration.scope + ':';
const CACHE = PREFIX + VERSION;
const ASSETS = [
  './','./index.html','./style.css?v=1002','./app.js?v=1002',
  './manifest.webmanifest','./icons/favicon.png','./icons/icon-192.png',
  './icons/icon-512.png','./icons/icon-maskable-512.png',
  './assets/tlo-kuchnja.png','./assets/tlo-kuchnja-pion.png','./assets/fartuch.png'
];
self.addEventListener('install',event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate',event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch',event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.match(request)) || (await caches.match(new URL('./index.html',self.registration.scope))) || Response.error()));
    return;
  }
  event.respondWith(caches.open(CACHE).then(async cache => {
    const found = await cache.match(request);
    if (found) return found;
    return fetch(request);
  }));
});
