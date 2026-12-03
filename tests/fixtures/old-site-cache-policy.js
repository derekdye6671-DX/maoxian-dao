/* 旧站 quest-island 现行 Service Worker 的清理规则快照（只用于测试，不修改旧站）。
   现行旧站 activate：caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
   即删除同源下除当前 quest-island 缓存外的全部缓存。 */
(function (root) {
  "use strict";
  const P = {};
  P.CACHE = "quest-island-v1-11";
  P.cachesToDelete = function cachesToDelete(keys, currentCache) {
    const current = currentCache || P.CACHE;
    return (keys || []).filter(function (k) { return k !== current; });
  };
  root.QuestIslandLegacyCachePolicy = P;
  if (typeof module !== "undefined" && module.exports) module.exports = P;
})(typeof globalThis !== "undefined" ? globalThis : this);
