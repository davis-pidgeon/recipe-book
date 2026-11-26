const STATIC_CACHE = "rb-static-v1";
const PAGE_CACHE = "rb-pages-v1";

const PRECACHE_URLS = [
  "/offline",
  "/apple-icon.png",
  "/icon.png",
  "/icon-192.png",
  "/icon-512.png",
  "/manifest.webmanifest",
];

const CACHEABLE_APP_PREFIXES = ["/recipes", "/plan", "/grocery"];

function isCacheableAppPath(pathname) {
  if (pathname === "/") return true;
  return CACHEABLE_APP_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([STATIC_CACHE, PAGE_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_AUTH_CACHE") {
    event.waitUntil(caches.delete(PAGE_CACHE));
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  if (url.pathname === "/api/logout") {
    event.waitUntil(caches.delete(PAGE_CACHE));
    return;
  }

  if (request.method !== "GET") return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/login") return;

  // Static Next assets, illustrations, and PWA icons: cache-first with background refresh
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/illustrations/") ||
    PRECACHE_URLS.includes(url.pathname)
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.status === 200 && res.type === "basic") {
              cache.put(request, res.clone());
            }
            return res;
          })
          .catch(() => null);
        return cached || (await networkPromise) || new Response("", { status: 504 });
      }),
    );
    return;
  }

  // Document navigations to protected app routes: network-first, cache 200 only, fallback to cache/offline
  if (request.mode === "navigate" && isCacheableAppPath(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAGE_CACHE);
        try {
          const res = await fetch(request);
          const finalUrl = res.url ? new URL(res.url) : url;
          if (
            res &&
            res.status === 200 &&
            res.type === "basic" &&
            !res.redirected &&
            finalUrl.pathname !== "/login"
          ) {
            await cache.put(request, res.clone());
          }
          return res;
        } catch {
          const exact = await cache.match(request);
          if (exact) return exact;
          const byPath = await cache.match(url.pathname);
          if (byPath) return byPath;
          const offline = await caches.match("/offline");
          return (
            offline ||
            new Response("Offline — please reconnect and try again.", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            })
          );
        }
      })(),
    );
  }
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = { title: "Recipe Book", body: event.data.text() };
  }
  const title = data.title || "Recipe Book";
  const options = {
    body: data.body || "",
    icon: data.icon || "/icon-192.png",
    badge: data.badge || "/icon-192.png",
    data: {
      url: data.url || "/plan",
    },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetPath = (event.notification.data && event.notification.data.url) || "/plan";
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ("focus" in client) {
          client.focus();
          if ("navigate" in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    }),
  );
});
