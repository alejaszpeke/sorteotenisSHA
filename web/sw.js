/* Service worker: hace la app instalable y que abra rápido / sin señal.
   - Página e íconos: primero la red (para que siempre llegue la última versión), si no hay red, lo guardado.
   - Llamadas al servidor (script.google.com): nunca se guardan. */
// Un prefijo por entorno: /, /dev/ y /dev2/ comparten dominio y no deben borrarse la caché entre sí.
var PREFIX = 'tenis-sha-__ENV__-', CACHE = PREFIX + '__VERSION__';
var SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-180.png', './icons/icon-32.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return (k.indexOf(PREFIX) === 0 && k !== CACHE) || /^tenis-sha-[0-9a-f]{10}$/.test(k); /* + cachés viejas sin entorno */ }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(fetch(req).then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () {
    return caches.match(req).then(function (r) { return r || caches.match('./index.html'); });
  }));
});
