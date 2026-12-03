/* 正式版离线缓存策略：只清理 maoxian-dao- 前缀的旧缓存（含历史上的 maoxian-dao-preview-*），不得删除旧站 quest-island 缓存。 */
(function (root) {
  "use strict";
  const P = {};
  P.CACHE_PREFIX = "maoxian-dao-";
  P.cachesToDelete = function cachesToDelete(keys, currentCache) {
    return (keys || []).filter(function (k) {
      return k.indexOf(P.CACHE_PREFIX) === 0 && k !== currentCache;
    });
  };
  root.MaoxianDaoCachePolicy = P;
  if (typeof module !== "undefined" && module.exports) module.exports = P;
})(typeof globalThis !== "undefined" ? globalThis : this);
