// 冒险岛正式版离线缓存：只管理 maoxian-dao- 命名空间（含历史上的 maoxian-dao-preview- 缓存），不得删除旧站 quest-island 的缓存
importScripts("js/cache-policy.js");
const CACHE = "maoxian-dao-official-v2.1.4-20261128";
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
        // 连不上网站时用上次存的计划/验收清单，并打上标记，让页面告诉用户这是旧的
        return m.blob().then(b => new Response(b, { headers: { "content-type": "application/json", "x-quest-stale": "1" } }));
      })));
  } else {
    e.respondWith(caches.match(key).then(m => m || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(key, c)); } return r; })));
  }
});
