const APP_ROOT = "/3628/";
const CACHE = "3628-shell-00a0ef935514da0c";
const FILES = ["/3628/_expo/static/js/web/index-ad466a0d5eba692f644cf6e485768314.js","/3628/assets/assets/studio-background.1595cb404496e57374d86c463283895c.png","/3628/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Feather.ca4b48e04dc1ce10bfbddb262c8b835f.ttf","/3628/book/access.css","/3628/book/app.js","/3628/book/booking-calendar.css","/3628/book/brand.css","/3628/book/calendar.js","/3628/book/customer-id.js","/3628/book/display.js","/3628/book/glass.css","/3628/book/i18n.js","/3628/book/jay-background.png","/3628/book/jay.css","/3628/book/kirs-entrance.png","/3628/book/kirs.css","/3628/book/logo.svg","/3628/book/pricing.js","/3628/book/style.css","/3628/favicon.ico","/3628/icons/icon-180.png","/3628/icons/icon-192.png","/3628/icons/icon-512.png","/3628/manifest.webmanifest","/3628/metadata.json","/3628/register-pwa.js","/3628/"];
const STATIC = new Set(FILES);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('3628-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(APP_ROOT)) return;
  if (url.pathname.startsWith(`${APP_ROOT}book`)) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).then(response => {
      if (response.ok) return response;
      return caches.match(APP_ROOT).then(cached => cached || response);
    }).catch(() => caches.match(APP_ROOT).then(cached => cached || Response.error())));
  } else if (STATIC.has(url.pathname)) {
    event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
  }
});
