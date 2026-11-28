// Retires the service worker of earlier OpenMUN versions.
//
// Older builds installed a Workbox service worker that served a cached copy of the app. The current
// app has none, so without this file a returning visitor's browser would keep that old copy, which
// no longer speaks to the server. Browsers check this address for updates: this version replaces
// the old worker, deletes its caches, unregisters itself and reloads open pages from the network.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
    await self.registration.unregister();
    const windows = await self.clients.matchAll({ type: 'window' });
    for (const client of windows) client.navigate(client.url);
  })());
});
