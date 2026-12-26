const C = "night-city-v3";
const SHELL = ["./", "./index.html", "./icon-192.png", "./manifest.webmanifest", "./ux.css", "./themes.css", "./poi.css", "./poi.js"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("night-city-") && k !== C).map(k => caches.delete(k))))
    .then(() => clients.claim())
));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) {
      const cp = r.clone();
      e.waitUntil(caches.open(C).then((c) => c.put(e.request, cp)));
    }
    return r;
  }).catch(async () => (await caches.match(e.request)) || (e.request.mode === "navigate" ? await caches.match("./index.html") : undefined) || Response.error()));
});
