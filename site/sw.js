// The game used to live at the site root and registered a service worker here.
// It now lives in play/ with its own worker, so this one removes itself.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.registration.unregister()));
