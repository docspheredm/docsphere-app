/* ScanVeil service worker
 * - Caches the app shell + OCR engine so the app works fully offline (airplane mode).
 * - NEVER caches user images: they only exist in page memory (blob:/canvas).
 * - Android share target: holds a shared image in memory just long enough to
 *   hand it to the page, then forgets it.
 */
const VERSION = "sv-v1";
const SHELL = `${VERSION}-shell`;
const PRECACHE = ["/", "/about", "/manifest.webmanifest", "/icons/icon-192.png", "/ocr/worker.min.js", "/ocr/lang/eng.traineddata.gz"];
let pendingShare = null;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.method === "POST" && url.pathname === "/share-target") {
    e.respondWith(
      (async () => {
        const form = await req.formData();
        const file = form.get("image");
        pendingShare = file instanceof File ? file : null;
        return Response.redirect("/?shared=1", 303);
      })(),
    );
    return;
  }
  if (req.method !== "GET") return;

  // App shell & engine assets: cache-first (they contain no user data)
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/ocr/") || url.pathname.startsWith("/icons/")) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
    return;
  }
  // Pages: network-first, fall back to cached shell
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(SHELL).then((c) => c.put(url.pathname === "/" ? "/" : req, copy));
        return res;
      }).catch(() => caches.match(req).then((r) => r || caches.match("/"))),
    );
  }
});

self.addEventListener("message", (e) => {
  if (e.data === "GET_SHARED") {
    e.source?.postMessage({ type: "SHARED_FILE", file: pendingShare });
    pendingShare = null; // hand over once, then forget
  }
});
