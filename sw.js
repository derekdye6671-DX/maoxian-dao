// 冒险岛 V1.1 预览站离线缓存：只管理 maoxian-dao-v44-preview- 命名空间。
// 不得删除正式站 maoxian-dao-official-*、正式站仍使用的 maoxian-dao-preview-*、上一版预览 maoxian-dao-v32-preview-*，
// 也不得删除旧站 quest-island 缓存。
importScripts("js/cache-policy.js");
const CACHE = "maoxian-dao-v44-preview-v1.1-tech-20261211-midnight";
const SHELL = ["./","index.html","plan.json","verified.json","js/island-engine.js","js/cache-policy.js","manifest.webmanifest"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(MaoxianDaoCachePolicy.cachesToDelete(ks, CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const key = e.request.url;
  if (path.endsWith("verified.json") || path.endsWith("/verified.json")) {
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(key, c)); } return r; })
      .catch(() => caches.match(key).then(m => m || Promise.reject("offline"))));
    return;
  }
  if (e.request.method === "GET") {
    e.respondWith(caches.match(key).then(m => m || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(key, c)); } return r; })));
  }
});
