# 冒险岛（预览 V3.0 / 计划 v3.2-2026-12-03）

这是冒险岛计划升级与日期迁移的**独立预览**，不是日常打卡正式站。请勿把这里当成正式打卡地址。

- **本预览地址（发布后）：** https://derekdye6671-dx.github.io/maoxian-dao-preview/
- **正式打卡地址（未改）：** https://derekdye6671-dx.github.io/maoxian-dao/
- **旧版（保留，不要当作每日打卡主站）：** https://derekdye6671-dx.github.io/quest-island/
- **本预览仓库：** https://github.com/derekdye6671-DX/maoxian-dao-preview
- **正式仓库 / 分支来源：** https://github.com/derekdye6671-DX/maoxian-dao 的 `preview/v3.2-20261203` 分支

## 这一版预览改了什么

- 2026-11-26（含）起的原始计划任务整体后移 7 天：11/26→12/3，依次类推。11/25 及以前不动。
- 11/26–12/2 为中性「技术故障缓冲期」：不算失败、不打断连击、不发 15 金币全勤奖。11/27 仍保留「claude灾难日」标签，已包含在这七天之内，不另增暂停日。12/4 不是暂停日。
- 第 3 周实际跨度 11/23–12/6；第 4 周 12/7–12/13（Boss 截止仍为 12/13）；最后一天 2027-02-07。整个 12 周仍为 84 个有效计划日。
- 2026-12-03 起新增每日习惯「财务/财报分析学习」（20 金币，智识），历史日期不追溯。
- 新增 AI 基础课周卡（x/3，暂不额外发金币）和每周三 AI 情报探索局（tool_gpt / tool_grok / tool_gem，各 25 金币，独立验收）。
- 不再要求必须使用 Claude Code；按已验证可用的 AI 编程工具替代，FCC 等未验证工具不能视为已经可用。

## 存档与缓存隔离（重要）

本预览与正式站、旧站虽然可能同属 `derekdye6671-dx.github.io` Origin，但：

- 本机存档键使用 `maoxian-dao-v32-preview-*`，**不会读写**正式站仍在用的 `maoxian-dao-preview-*`，也**不会读写**旧站 `quest-island-*`。
- 预览 Service Worker 只清理 `maoxian-dao-v32-preview-` 前缀的缓存，**不会删除**正式站 `maoxian-dao-official-*` 或正式站仍使用的 `maoxian-dao-preview-*` 缓存，也不会删除旧站缓存。
- 要从正式站核对本机进度，请先在正式站点「备份到文件」，再在本预览站手动导入。本轮若没有你的真实备份，请先导出后再实测导入。

## 文件

| 文件 | 内容 |
| --- | --- |
| `index.html` | 网页界面 |
| `js/island-engine.js` | 奖励计算、备份校验、导入和回滚的核心逻辑 |
| `js/cache-policy.js` | 预览站离线缓存清理范围（只动 `maoxian-dao-v32-preview-` 前缀） |
| `plan.json` | 12 周计划 v3.2-2026-12-03 |
| `verified.json` | 正式验收清单（本预览未改现有记录） |
| `manifest.webmanifest`、`sw.js`、`icons/` | 桌面安装与离线缓存 |
| `docs/` | 说明文档 |
| `tests/` | 用脱敏夹具做的自检 |

本地检查：在仓库目录运行 `node tests/run-tests.mjs`。
