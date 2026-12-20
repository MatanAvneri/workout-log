// Offline shell: serve from cache, refresh the cache in the background.
// "no-cache" makes that refresh ask the server each time instead of trusting the browser's own HTTP cache.
// No user data passes through here. Add new files to FILES.
// ponytail: stale-while-revalidate per file, so a deploy lands on the second launch and one launch
// can mix old and new files. Bump C on a breaking change; switch to a versioned precache if that bites.
const C = "workout-log-v10"; // a new name gives a new version a clean, complete cache
const FILES = ["./", "styles.css", "js/app.js", "js/model.js", "js/io.js", "js/views.js", "js/cloud.js", "js/sync.js", "js/timer.js", "vendor/preact.mjs", "vendor/htm.mjs", "manifest.webmanifest", "icon.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return; // only our own files
  e.respondWith(caches.open(C).then(c => c.match(e.request).then(hit => {
    const net = fetch(e.request, { cache: "no-cache" }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!hit) return net;
    e.waitUntil(net.catch(() => {}));
    return hit;
  })));
});
