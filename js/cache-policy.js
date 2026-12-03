/* 正式站离线缓存策略：只清理本正式站的 maoxian-dao-official- 前缀缓存。
   不得删除预览站 maoxian-dao-v44-preview-* / 上一版预览 maoxian-dao-v32-preview-*，
   不得删除旧站 quest-island 缓存，也不得用过宽的 maoxian-dao- 前缀误删其他站点。
   历史正式缓存名 maoxian-dao-preview-* 不再纳入自动清理，以免与存档键命名空间混淆。 */
(function (root) {
  "use strict";
  const P = {};
  P.CACHE_PREFIX = "maoxian-dao-official-";
  P.cachesToDelete = function cachesToDelete(keys, currentCache) {
    return (keys || []).filter(function (k) {
      return k.indexOf(P.CACHE_PREFIX) === 0 && k !== currentCache;
    });
  };
  root.MaoxianDaoCachePolicy = P;
  if (typeof module !== "undefined" && module.exports) module.exports = P;
})(typeof globalThis !== "undefined" ? globalThis : this);
