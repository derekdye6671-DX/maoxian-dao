// 冒险岛 V3.2 预览站离线缓存：只管理 maoxian-dao-v32-preview- 命名空间。
// 不得删除正式站 maoxian-dao-official-*、正式站仍使用的 maoxian-dao-preview-*，也不得删除旧站 quest-island 缓存。
importScripts("js/cache-policy.js");
const CACHE = "maoxian-dao-v32-preview-v3.2.1-20261203";
const SHELL = ["./", "index.html", "js/island-engine.js", "js/cache-policy.js", "manifest.webmanifest", "icons/icon-192-v2.png", "icons/icon-512-v2.png", "icons/apple-touch-icon-v2.png", "plan.json", "verified.json"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(MaoxianDaoCachePolicy.cachesToDelete(ks, CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const key = url.origin + url.pathname;
  const fresh = /\/(plan|verified)\.json$/.test(url.pathname) || e.request.mode === "navigate";
  if (fresh) {
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(key, c)); } return r; })
      .catch(() => caches.match(key).then(m => {
        if (!m) return caches.match("index.html");
        if (e.request.mode === "navigate") return m;
        return m.blob().then(b => new Response(b, { headers: { "content-type": "application/json", "x-quest-stale": "1" } }));
      })));
  } else {
    e.respondWith(caches.match(key).then(m => m || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(key, c)); } return r; })));
  }
});
