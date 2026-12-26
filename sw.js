// Agenda do Davi (celular): guarda a agenda para abrir sem internet e troca sozinho quando sai versão nova.
'use strict';
const VERSAO = '1.7.0-ba66b3ae';
const CACHE = 'agenda-' + VERSAO;
const ARQUIVOS = ["./","./api-web.js","./app.js","./celular.css","./celular.js","./dinheiro.js","./estilo.css","./habitos.js","./icone-192.png","./icone-512.png","./icone-mascara-512.png","./index.html","./logica.js","./manifest.webmanifest"];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('agenda-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // planilha: sempre direto, nunca guardada
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request))));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
