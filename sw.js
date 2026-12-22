const VERSION = '1007';
const PREFIX = 'kuchnja:' + self.registration.scope + ':';
const CACHE = PREFIX + VERSION;
const ASSETS = [
  './','./index.html','./style.css?v=1007','./app.js?v=1007',
  './game-data.js?v=1007','./game-engine.js?v=1007','./game-ui.js?v=1007',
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
  './assets/specjalne/neutralizator.webp',
  './assets/specjalne/specjalista.webp',
  './assets/reklamy/kuchnja.webp',
  './assets/skladniki/biala-kielbasa.webp',
  './assets/skladniki/boczek.webp',
  './assets/skladniki/bulka-tarta.webp',
  './assets/skladniki/cebula.webp',
  './assets/skladniki/cukier-waniliowy.webp',
  './assets/skladniki/cukier.webp',
  './assets/skladniki/czosnek.webp',
  './assets/skladniki/fasola.webp',
  './assets/skladniki/jajko.webp',
  './assets/skladniki/kapusta-biala.webp',
  './assets/skladniki/kapusta-kiszona.webp',
  './assets/skladniki/kielbasa.webp',
  './assets/skladniki/kurczak.webp',
  './assets/skladniki/lisc-laurowy.webp',
  './assets/skladniki/majeranek.webp',
  './assets/skladniki/maka.webp',
  './assets/skladniki/makaron.webp',
  './assets/skladniki/marchew.webp',
  './assets/skladniki/maslo.webp',
  './assets/skladniki/mieso-mielone.webp',
  './assets/skladniki/mleko.webp',
  './assets/skladniki/olej.webp',
  './assets/skladniki/passata-pomidorowa.webp',
  './assets/skladniki/pieprz.webp',
  './assets/skladniki/pietruszka.webp',
  './assets/skladniki/ryz.webp',
  './assets/skladniki/schab.webp',
  './assets/skladniki/seler.webp',
  './assets/skladniki/smalec.webp',
  './assets/skladniki/smietana.webp',
  './assets/skladniki/sol.webp',
  './assets/skladniki/suszone-grzyby.webp',
  './assets/skladniki/suszone-sliwki.webp',
  './assets/skladniki/twarog.webp',
  './assets/skladniki/wieprzowina.webp',
  './assets/skladniki/zakwas-zytni.webp',
  './assets/skladniki/ziele-angielskie.webp',
  './assets/skladniki/ziemniaki.webp'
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
