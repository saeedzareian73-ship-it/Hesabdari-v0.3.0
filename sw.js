/* Service Worker دفتر حساب: نسخهٔ GitHub Pages */
const CACHE_PREFIX = 'daftar-hesab-';
const CACHE_NAME = 'daftar-hesab-v16-pages';
const CORE_FILES = [
  './public/persian.js?v=16','./public/assistant.js?v=16',
  './', './index.html', './public/styles.css?v=16', './public/app.js?v=16', './public/cloudflare-config.js?v=16',
  './public/cloudflare-cloud.js?v=16', './manifest.webmanifest', './public/icon-192.png', './public/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_FILES);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const url = new URL(request.url);
  const configPath = new URL('./public/cloudflare-config.js?v=16', self.registration.scope).pathname;
  try {
    const response = await fetch(new Request(request, { cache: url.pathname === configPath ? 'no-store' : 'no-cache' }));
    if (response?.ok) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === 'navigate') return (await cache.match('./index.html')) || Promise.reject(error);
    throw error;
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // نشست، درخواست‌های مجوز و داده‌های حسابداری نباید وارد Cache Storage شوند.
  if (url.pathname.startsWith(new URL('./api/', self.registration.scope).pathname)) return;
  event.respondWith(networkFirst(request).catch(async () => {
    if (request.mode === 'navigate') {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match('./index.html')) || Response.error();
    }
    return Response.error();
  }));
});

self.addEventListener('notificationclick',event=>{
  if(event.notification.tag!=='dh-due')return;
  event.notification.close();
  event.waitUntil((async()=>{
    const tabs=await self.clients.matchAll({type:'window'});
    const tab=tabs.find(t=>t.url.startsWith(self.registration.scope));
    if(tab)return tab.focus();
    return self.clients.openWindow(self.registration.scope);
  })());
});
