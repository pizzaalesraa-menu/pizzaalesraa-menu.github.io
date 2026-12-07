/* Pizza Al Esraa menu app shell. Network-first: the menu is edited daily,
   so a cached copy is only a fallback when the phone is offline. */
var CACHE = 'esraa-app-v2';
var SHELL = ["/app-preview/", "/app-preview/manifest.webmanifest", "/app-preview/icon-192.png", "/app-preview/icon-512.png"];
var MAX_ENTRIES = 80;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function skip(url) {
  /* never touch the editor, the stats dashboard or the lite copy */
  var p = url.pathname;
  return /edit|admin|dashboard|stats/i.test(p) || p.indexOf('/lite/') === 0;
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;   /* GoatCounter, WhatsApp, maps */
  if (skip(url)) return;

  e.respondWith((async function () {
    var cache = await caches.open(CACHE);
    try {
      var fresh = await fetch(req, req.mode === 'navigate' ? { cache: 'no-cache' } : undefined);
      if (fresh && fresh.ok && fresh.type === 'basic') {
        var keys = await cache.keys();
        if (req.mode === 'navigate' || keys.length < MAX_ENTRIES) cache.put(req, fresh.clone());
        /* keep the bare start URL fresh too: that is what the offline fallback reads */
        if (req.mode === 'navigate') cache.put(new Request("/app-preview/"), fresh.clone());
      }
      return fresh;
    } catch (err) {
      var hit = await cache.match(req, { ignoreSearch: true });
      if (!hit && req.mode === 'navigate') hit = await cache.match("/app-preview/");
      if (hit) {
        if (req.mode === 'navigate') {
          try {
            var txt = await hit.clone().text();
            if (txt.indexOf('<body data-cached') < 0) {
              /* tell the customer this page came from the saved copy */
              txt = txt.replace('<body', '<body data-cached="1"');
              return new Response(txt, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
            }
          } catch (e2) {}
        }
        return hit;
      }
      throw err;
    }
  })());
});
