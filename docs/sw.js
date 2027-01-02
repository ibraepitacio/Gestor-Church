/* Gestor Church iOS (PWA) — guarda a casca do aplicativo no aparelho.
   Os dados continuam vindo do mesmo servidor do Android.
   Atualizacao sozinha: rede primeiro revalidando (nunca serve a casca
   velha do cache HTTP), cache so como reserva sem internet, e a versao
   nova assume na hora (skipWaiting/clients.claim). */
var CACHE = 'gestor-church-ios-v1.6.30';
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

/* Busca revalidando com o servidor; se o Safari nao aceitar o modo de
   cache pedido, busca do jeito normal. */
function buscarRede(pedido) {
  return fetch(pedido, { cache: 'no-cache' }).catch(function () {
    return fetch(pedido);
  });
}

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      /* Arquivo a arquivo, sempre da rede: um arquivo que falhe nao
         impede a versao nova de assumir, e a casca guardada nunca e
         copia velha do cache HTTP. */
      return Promise.all(ARQUIVOS.map(function (arquivo) {
        return buscarRede(arquivo).then(function (resp) {
          if (resp && resp.status === 200) return c.put(arquivo, resp);
        }).catch(function () { /* sem rede agora: busca ao abrir */ });
      }));
    }).then(function () { return self.skipWaiting(); })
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
  // Casca do aplicativo: rede primeiro revalidando (atualiza sozinho ao
  // abrir/voltar), cache de reserva sem internet. Cache primeiro, ou
  // rede sem revalidar, segurava a versao velha no iPhone.
  e.respondWith(
    buscarRede(e.request).then(function (resp) {
      if (resp && resp.status === 200) {
        var copia = resp.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copia); });
      }
      return resp;
    }).catch(function () {
      return caches.match(e.request, { ignoreSearch: true })
        .then(function (guardado) {
          if (guardado) return guardado;
          // Abrindo sem internet e sem aquela pagina guardada: entrega
          // a casca principal em vez de tela de erro do Safari.
          if (e.request.mode === 'navigate')
            return caches.match('./index.html', { ignoreSearch: true });
          return guardado;
        });
    })
  );
});
