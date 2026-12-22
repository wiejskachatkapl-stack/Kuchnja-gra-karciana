const VERSION = '1005';
const PREFIX = 'kuchnja:' + self.registration.scope + ':';
const CACHE = PREFIX + VERSION;
const ASSETS = [
  './','./index.html','./style.css?v=1005','./app.js?v=1005',
  './game-data.js?v=1005','./game-engine.js?v=1005','./game-ui.js?v=1005',
  './manifest.webmanifest','./icons/favicon.png','./icons/icon-192.png',
  './icons/icon-512.png','./icons/icon-maskable-512.png',
  './assets/tlo-kuchnja.png','./assets/tlo-kuchnja-pion.png','./assets/fartuch.png',
  './assets/dania/01-schabowy-z-ziemniakami.webp',
  './assets/dania/02-pierogi-ruskie.webp',
  './assets/dania/03-golabki.webp',
  './assets/dania/04-bigos.webp',
  './assets/dania/05-zurek.webp',
  './assets/dania/06-rosol.webp',
  './assets/dania/07-placki-ziemniaczane.webp',
  './assets/dania/08-kotlet-mielony-z-ziemniakami.webp',
  './assets/dania/09-fasolka-po-bretonsku.webp',
  './assets/dania/10-kopytka-z-boczkiem.webp',
  './assets/dania/11-nalesniki-z-serem.webp',
  './assets/dania/12-kapusniak.webp',
  './assets/dania/karty-dan.json',
  './assets/specjalne/dostawa.webp',
  './assets/specjalne/kradziez.webp',
  './assets/specjalne/nowa.webp',
  './assets/specjalne/ochrona.webp',
  './assets/specjalne/pomoc.webp',
  './assets/specjalne/promocja.webp',
  './assets/specjalne/przecena.webp',
  './assets/specjalne/targ.webp',
  './assets/specjalne/gaz.webp',
  './assets/specjalne/zabierz.webp',
  './assets/specjalne/przesolona.webp',
  './assets/specjalne/neutralizator.webp'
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
