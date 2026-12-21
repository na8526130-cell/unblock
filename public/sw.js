/* global self, importScripts, caches */
importScripts("/controller/controller.sw.js");

const APP_SHELL_CACHE = "kaito-shell-v1";
const SHELL_ASSETS = [
  "/manifest.webmanifest",
  "/icon.svg",
  "/pwa-192x192.png",
  "/pwa-512x512.png",
  "/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(APP_SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("kaito-shell-") && k !== APP_SHELL_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const controller = globalThis.$scramjetController;
  if (controller && typeof controller.shouldRoute === "function" && controller.shouldRoute(event)) {
    event.respondWith(controller.route(event));
    return;
  }

  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Never cache proxy/API/WebSocket/Scramjet worker paths
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/wisp/") ||
    url.pathname.startsWith("/~/") ||
    url.pathname.startsWith("/scramjet/") ||
    url.pathname.startsWith("/controller/") ||
    url.pathname.startsWith("/epoxy/") ||
    url.pathname.startsWith("/libcurl/")
  ) {
    return;
  }

  // Cache-first for icons/manifest only so dev JS/HMR never gets stale
  if (SHELL_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res.ok) {
              const clone = res.clone();
              caches.open(APP_SHELL_CACHE).then((c) => c.put(req, clone));
            }
            return res;
          }),
      ),
    );
  }
});
