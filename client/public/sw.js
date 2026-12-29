// Keeps a copy of the game on the device so it opens while the server sleeps.
// Only responses marked X-Game are saved, never the host's "loading" page.
const CACHE = 'dogfight-v1';

async function save(cache, request) {
  const res = await fetch(request, { cache: 'no-cache' });
  if (res.ok && res.headers.has('X-Game')) await cache.put(request, res.clone());
  return res;
}

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  const page = await save(cache, '/');
  const files = (await page.clone().text()).match(/\/assets\/[^"']+/g) ?? [];
  await Promise.all(files.map(f => save(cache, f)));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname === '/health') return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request);
    const fresh = save(cache, e.request);
    if (!saved) return fresh;
    e.waitUntil(fresh.catch(() => {})); // update for next time
    return saved;
  })());
});
