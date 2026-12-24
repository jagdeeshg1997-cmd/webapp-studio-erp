// Webapp Studio ERP service worker. Makes the app installable and opens it even on a weak connection.
// Business data (/api) is never cached: it always comes live from the server.
const CACHE = 'ws-erp-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/favicon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/p/')) return;
  if (req.mode === 'navigate') {
    // Always try the network first so a new release shows straight away.
    e.respondWith(fetch(req).then((res) => {
      if (res.ok && url.pathname === '/') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('/', copy)); }
      return res;
    }).catch(() => caches.match('/')));
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    // Built files have a hash in their name, so a cached copy never goes stale.
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })));
  }
});

// ---------- commitment reminders ----------
// The push is empty; the text is fetched here with the user's own login, so client names never pass through Google or Apple.
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let alerts = [];
    try {
      const sub = await self.registration.pushManager.getSubscription();
      const res = await fetch('/api/push/pending', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ endpoint: sub.endpoint }) });
      if (res.ok) alerts = await res.json();
      else alerts = [{ title: 'You have a reminder', body: 'Open the ERP and sign in to see it.' }];
    } catch { alerts = [{ title: 'You have a reminder', body: 'Open the ERP to see it.' }]; }
    if (!alerts.length) alerts = [{ title: 'Check your calendar', body: 'Open the ERP to see your commitments.' }];
    await Promise.all(alerts.map((a) => self.registration.showNotification(a.title, {
      body: a.body || '', icon: '/icon-192.png', tag: a.commitment_id ? `c${a.commitment_id}` : 'ws-reminder', renotify: true,
      requireInteraction: !!a.commitment_id, data: { id: a.commitment_id || null },
      actions: a.commitment_id ? [{ action: 'done', title: 'Done' }, { action: 'snooze', title: 'In 15 min' }] : [],
    })));
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { id } = e.notification.data || {};
  const open = async () => {
    const url = `/#/calendar${id ? `?open=${id}` : ''}`;
    const [win] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!win) return self.clients.openWindow(url);
    await win.focus();
    win.postMessage({ go: url.slice(2) });
  };
  const act = async () => {
    const [path, body] = e.action === 'done' ? ['status', { status: 'done' }] : ['snooze', { minutes: 15 }];
    const res = await fetch(`/api/commitments/${id}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) }).catch(() => null);
    if (!res || !res.ok) await open();
  };
  e.waitUntil(id && e.action ? act() : open());
});
