/* Gestor Church iOS (PWA) — guarda a casca do aplicativo no aparelho.
   Os dados continuam vindo do mesmo servidor do Android. */
var CACHE = 'gestor-church-ios-v1.6.1';
var ARQUIVOS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './qrcode.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/logo-gestor-church.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(ARQUIVOS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('message', function (e) {
  if (e.data && e.data.tipo === 'pular-espera') self.skipWaiting();
});
self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (nomes) {
      return Promise.all(nomes.map(function (n) {
        return n === CACHE ? null : caches.delete(n);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  // Servidor de dados e sites externos: sempre rede, sem cache.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Casca do aplicativo: rede primeiro (atualiza sozinho ao abrir),
  // cache de reserva sem internet. Cache primeiro segurava a versao
  // velha no iPhone e ele nao atualizava sozinho.
  e.respondWith(
    fetch(e.request).then(function (resp) {
      if (resp && resp.ok) {
        var copia = resp.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copia); });
      }
      return resp;
    }).catch(function () {
      return caches.match(e.request, { ignoreSearch: true });
    })
  );
});
