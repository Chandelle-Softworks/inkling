// Offline after the first visit: network first (so a deploy shows up on the next open), the last good copy when offline.
const C = "inkling-v1";
// Share target (manifest.webmanifest): another app's Share menu POSTs the picture here. A page can't read a POST,
// so the file is stashed in Cache Storage and the app opens at ?shared=1; src/share.ts takes it out (once).
// Keep the cache name and the "shared-image" key in step with src/share.ts.
const S = "inkling-share-v1";
async function shareTarget(request) {
  try {
    const form = await request.formData();
    const file = form.get("image");
    if (file && typeof file !== "string" && file.size > 0) {
      const cache = await caches.open(S);
      await cache.put(new URL("shared-image", self.registration.scope), new Response(file, { headers: { "Content-Type": file.type || "image/png" } }));
      return Response.redirect(new URL("./?shared=1", self.registration.scope), 303);
    }
  } catch { /* nothing usable was shared: just open the app */ }
  return Response.redirect(new URL("./", self.registration.scope), 303);
}
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method === "POST" && u.origin === location.origin && u.pathname.endsWith("/share-target")) { e.respondWith(shareTarget(e.request)); return; }
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match("./"))));
});
