const CACHE = 'azkar-v1';
const FILES = [
  '/', '/style.css', '/app.js', '/data/azkar.json', '/manifest.webmanifest', '/icons/icon.svg',
  '/fonts/noto-naskh-arabic.woff2', '/fonts/amiri-quran.woff2',
  '/fonts/plex-looped-latin-400.woff2', '/fonts/plex-looped-thai-400.woff2',
  '/fonts/plex-looped-latin-600.woff2', '/fonts/plex-looped-thai-600.woff2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// ใช้ของใหม่จากเน็ตก่อน ถ้าไม่มีเน็ตใช้ของที่เก็บไว้ (ฟอนต์ใช้ที่เก็บไว้ก่อน)
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const key = e.request.mode === 'navigate' ? '/' : url.pathname;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const stored = await cache.match(key);
    if (stored && url.pathname.startsWith('/fonts/')) return stored;
    try {
      const fresh = await fetch(e.request);
      if (fresh.ok && FILES.includes(key)) e.waitUntil(cache.put(key, fresh.clone()));
      return fresh;
    } catch (err) {
      if (stored) return stored;
      throw err;
    }
  })());
});

self.addEventListener('push', (e) => {
  const { title = 'Azkar', body = 'ถึงเวลาอ่าน Azkar', url = '/' } = e.data?.json() ?? {};
  e.waitUntil(self.registration.showNotification(title, {
    body, tag: url, icon: '/icons/icon-192.png', badge: '/icons/badge-96.png', data: { url },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url ?? '/', location.origin).href;
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    if (!open) return self.clients.openWindow(url);
    await open.focus();
    return open.navigate(url);
  })());
});
