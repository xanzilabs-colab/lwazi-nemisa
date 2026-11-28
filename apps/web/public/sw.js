const CACHE = "vula-shell-v3";
const SHELL = ["/", "/check/", "/study/", "/prepare/", "/journey/", "/business/", "/settings/", "/about/"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await Promise.all(SHELL.map((url) => cache.add(url).catch(() => undefined)));
      await cache.add("/models/vula_scam_model.json").catch(() => undefined);
      self.skipWaiting();
    }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
    ),
  );
  self.clients.claim();
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }
  const title = typeof payload.title === "string" ? payload.title : "Lwazi application update";
  const body = typeof payload.body === "string" ? payload.body : "An application needs your attention.";
  const url = typeof payload.url === "string" && payload.url.startsWith("/") ? payload.url : "/prepare/";
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: typeof payload.tag === "string" ? payload.tag : "lwazi-application",
    data: { url },
    renotify: true,
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destination = new URL(
    typeof event.notification.data?.url === "string" ? event.notification.data.url : "/prepare/",
    self.location.origin,
  );
  if (destination.origin !== self.location.origin) return;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
    const existing = clients.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) {
      await existing.navigate(destination.href);
      return existing.focus();
    }
    return self.clients.openWindow(destination.href);
  }));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    ["/favicon.ico", "/manifest.webmanifest"].includes(url.pathname) ||
    ["style", "script", "font", "image"].includes(request.destination);

  const isNavigation = request.mode === "navigate";
  if (isNavigation || isStaticAsset) {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE);
            await cache.put(request, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          if (isNavigation) return (await caches.match("/")) || Response.error();
          return Response.error();
        }),
    );
    return;
  }

  event.respondWith(caches.match(request).then((cached) => cached || fetch(request).catch(() => Response.error())));
});
