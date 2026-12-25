// 冒险岛正式版离线缓存：只管理 maoxian-dao-official- 命名空间。
// 不得删除预览站 maoxian-dao-v44-preview-*、上一版预览 maoxian-dao-v32-preview-*，
// 也不得删除旧站 quest-island 缓存。
importScripts("js/cache-policy.js");
const CACHE = "maoxian-dao-official-v1.1-tech-20270104-r2";
const SHELL = ["./","index.html","plan.json","verified.json","js/island-engine.js","js/cache-policy.js","manifest.webmanifest"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(path=>new Request(path,{cache:"reload"})))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(MaoxianDaoCachePolicy.cachesToDelete(ks, CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const key = e.request.url;
  if(path.endsWith("/plan.json")){
    e.respondWith(caches.open(CACHE).then(c=>c.match("plan.json")).then(r=>r || fetch(e.request)));
    return;
  }
  if (path.endsWith("verified.json") || path.endsWith("/verified.json")) {
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(key, c)); } return r; })
      .catch(() => caches.open(CACHE).then(c=>c.match(key)).then(m => m || Promise.reject("offline"))));
    return;
  }
  if (e.request.method === "GET") {
    e.respondWith(caches.open(CACHE).then(c=>c.match(key)).then(m => m || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(key, c)); } return r; })));
  }
});
