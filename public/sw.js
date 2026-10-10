// Self-unregistering Service Worker for localhost cleanup
// Destrói qualquer cache remanescente e desativa o worker imediatamente
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => {
        clients.forEach((client) => {
          if (client.url && 'navigate' in client) {
            client.navigate(client.url);
          }
        });
      })
  );
});

// Nunca intercepta nem coloca nada em cache para evitar esquemas inválidos (como chrome-extension://)
self.addEventListener('fetch', () => {
  return;
});
