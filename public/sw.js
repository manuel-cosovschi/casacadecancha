// Service Worker para notificaciones push del admin de Casaca de Cancha.

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'Casaca de Cancha', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Casaca de Cancha';
  const options = {
    body: data.body || 'Tenés novedades en tu tienda.',
    icon: '/apple-icon',
    badge: '/apple-icon',
    data: { url: data.url || '/admin/pedidos' },
    tag: data.tag || 'cdc-order',
    renotify: true,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/admin/pedidos';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.includes('/admin') && 'focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    }),
  );
});

// ---------------------------------------------------------------------------
// App de la vendedora sin conexión: guarda la pantalla, el código y las fotos.
// Nunca guarda /api: una venta se registra en la base o no se registra.
// ---------------------------------------------------------------------------
const CAJA = 'casaca-caja-v1';
const MAX_ARCHIVOS = 160;

async function guardar(request, response) {
  const cache = await caches.open(CAJA);
  await cache.put(request, response);
  const claves = await cache.keys();
  for (const vieja of claves.slice(0, Math.max(0, claves.length - MAX_ARCHIVOS))) {
    if (!vieja.url.endsWith('/vendedor')) await cache.delete(vieja);
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const propio = url.origin === self.location.origin;

  if (propio && request.mode === 'navigate' && url.pathname === '/vendedor') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok && !res.redirected) event.waitUntil(guardar('/vendedor', res.clone()));
          return res;
        })
        .catch(async () => (await caches.match('/vendedor')) || Response.error()),
    );
    return;
  }

  const deLaCaja = (request.referrer || '').startsWith(`${self.location.origin}/vendedor`);
  const fijo = propio && url.pathname.startsWith('/_next/static/');
  const foto = propio
    ? url.pathname.startsWith('/productos/')
    : url.pathname.startsWith('/storage/v1/object/public/');
  if (deLaCaja && (fijo || foto)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(propio ? request : new Request(request.url, { mode: 'cors', credentials: 'omit' })).then((res) => {
            if (res.ok) event.waitUntil(guardar(request, res.clone()));
            return res;
          }),
      ),
    );
  }
});
