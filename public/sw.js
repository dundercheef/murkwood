// Offline support. App shell: network first (so new versions land), cache as fallback.
// Patch data and art: cache first, because a given patch folder never changes.
// GitHub API calls are never cached here; the app keeps its own copy for offline.
const SHELL = 'shell-v3';
const DATA = 'data-v2'; // v2: tree.json and gems.json gained game ids for .build files

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()),
));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (/\/data\/\d+\.\d+\.\d+\//.test(url.pathname)) {
    e.respondWith(caches.open(DATA).then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }));
    return;
  }
  e.respondWith(fetch(e.request, e.request.mode === 'navigate' ? { cache: 'no-store' } : {}).then((res) => {
    if (res.ok) {
      const copy = res.clone(); // clone now: the page consumes the body right after
      e.waitUntil(caches.open(SHELL).then((c) => c.put(e.request, copy)));
    }
    return res;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (await caches.match(self.registration.scope)) || Response.error()));
});
