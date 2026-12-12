'use strict';
/* Revolution Hub Mobile – Offline-Hülle. App-Dateien: zuerst Netz, sonst Zwischenspeicher. Fremde Server nie zwischenspeichern. */
const CACHE = 'rhm-v1';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/fb.js', 'js/net.js', 'js/ui.js', 'js/app.js', 'js/chats.js', 'js/library.js', 'js/transfer.js', 'js/tools.js', 'manifest.json', 'icons/icon.svg', 'icons/logo-mark.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/proxy/')) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
