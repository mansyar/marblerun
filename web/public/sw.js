const CACHE_NAME = "skyrail-v5";
const CORE_ASSETS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/assets/textures/particles/soft.png",
  "/assets/textures/materials/ceramic/base_color.jpg",
  "/assets/textures/materials/ceramic/normal.jpg",
  "/assets/textures/materials/ceramic/roughness.jpg",
  "/assets/textures/materials/metal/base_color.jpg",
  "/assets/textures/materials/metal/normal.jpg",
  "/assets/textures/materials/metal/metallic_roughness.png",
];

function putInCache(req, res) {
  if (res && res.ok && req.url.startsWith(self.location.origin)) {
    const copy = res.clone();
    const url = new URL(req.url);
    caches.open(CACHE_NAME).then((cache) => {
      cache.put(req, copy).then(() => {
        // Prune older content-hashed versions (?v=<old>) of the same GLB so Android storage stays tidy.
        if (url.pathname.startsWith("/assets/models/") && url.searchParams.has("v")) {
          cache.keys().then((keys) => {
            for (const k of keys) {
              const ku = new URL(k.url);
              if (ku.pathname === url.pathname && ku.search !== url.search) {
                cache.delete(k);
              }
            }
          });
        }
      });
    });
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || !req.url.startsWith(self.location.origin)) return;

  const url = new URL(req.url);
  if (url.pathname.startsWith("/api/")) return;

  // Network-first for HTML navigations so new deploys aren't stuck on stale index.html.
  if (req.mode === "navigate" || url.pathname === "/" || url.pathname === "/index.html") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          putInCache(req, res);
          return res;
        })
        .catch(() => caches.match(req).then((c) => c || caches.match("/index.html"))),
    );
    return;
  }

  // Stale-while-revalidate only for unhashed textures/manifest.
  // Versioned GLBs (?v=<hash>) use cache-first below; unversioned GLBs use network-first so JS/GLB can never skew.
  const isModel = url.pathname.startsWith("/assets/models/");
  if (isModel && !url.searchParams.has("v")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          putInCache(req, res);
          return res;
        })
        .catch(() => caches.match(req)),
    );
    return;
  }

  const isMutableAsset =
    url.pathname.startsWith("/assets/textures/") ||
    url.pathname === "/manifest.webmanifest";

  if (isMutableAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const net = fetch(req)
          .then((res) => {
            putInCache(req, res);
            return res;
          })
          .catch(() => cached);
        return cached || net;
      }),
    );
    return;
  }

  // Cache-first for hashed JS/CSS bundles and icons.
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        putInCache(req, res);
        return res;
      });
    }),
  );
});
