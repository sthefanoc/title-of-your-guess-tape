const prefix = 'guess-tape-shell-',
  current = prefix + version;
async function load(path, install = false) {
  let cache;
  try {
    cache = await caches.open(current);
  } catch {
    if (install) throw Error('No storage');
  }
  const hit = await cache?.match(path).catch(() => null);
  if (hit) return hit;
  const response = await fetch(path, { credentials: 'omit', cache: 'no-store', redirect: 'error' });
  if (!response.ok) {
    if (install) throw Error('Unavailable shell');
    return response;
  }
  const bytes = await response.clone().arrayBuffer();
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
  if (hash !== hashes[path]) throw Error('Build changed');

  try {
    await cache?.put(path, response.clone());
  } catch (error) {
    if (install) throw error;
  }
  return response;
}
self.addEventListener('install', (event) =>
  event.waitUntil(Promise.all(shell.map((path) => load(path, true)))),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      // Storage may have been revoked between install and activation.
      for (const key of await caches.keys().catch(() => [])) {
        if (key.startsWith(prefix) && key !== current) await caches.delete(key).catch(() => false);
      }
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (event) => {
  const r = event.request,
    u = new URL(r.url);
  if (
    r.method !== 'GET' ||
    u.origin !== location.origin ||
    u.search ||
    !Object.hasOwn(hashes, u.pathname) ||
    r.headers.has('authorization') ||
    r.headers.has('range')
  )
    return;
  event.respondWith(load(u.pathname));
});
self.addEventListener('push', (event) =>
  event.waitUntil(
    self.registration.showNotification('99th Precinct • Morning Briefing', {
      body: 'Your daily case is ready, detective. Can you place the episode?',
      icon: '/icon192.png',
      badge: '/badge.png',
      tag: 'morning-case',
    }),
  ),
);
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const game = windows.find((client) => client.url === location.origin + '/');
      if (game) return game.focus();
      return self.clients.openWindow('/');
    })(),
  );
});
