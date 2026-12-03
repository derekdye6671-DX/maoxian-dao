/* 预览站离线缓存策略：只清理本预览自己的 maoxian-dao-v44-preview- 前缀缓存。
   不得删除正式站 maoxian-dao-official-* / 正式站仍在用的 maoxian-dao-preview-*，
   不得删除上一版预览 maoxian-dao-v32-preview-*，也不得删除旧站 quest-island 缓存。 */
(function (root) {
  const P = {};
  P.CACHE_PREFIX = "maoxian-dao-v44-preview-";
  P.cachesToDelete = function cachesToDelete(keys, currentCache) {
    return (keys || []).filter(function (k) {
      return k.indexOf(P.CACHE_PREFIX) === 0 && k !== currentCache;
    });
  };
  root.MaoxianDaoCachePolicy = P;
  if (typeof module !== "undefined") module.exports = P;
})(typeof self !== "undefined" ? self : typeof global !== "undefined" ? global : this);
