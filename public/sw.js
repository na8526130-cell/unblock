/* global self, importScripts */
importScripts("/controller/controller.sw.js");

self.addEventListener("fetch", (event) => {
  const controller = globalThis.$scramjetController;
  if (controller && typeof controller.shouldRoute === "function" && controller.shouldRoute(event)) {
    event.respondWith(controller.route(event));
  }
});
