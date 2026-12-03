# 冒险岛（正式版 V4.4.1 / 计划 v4.4.1-2026-12-03）

这是冒险岛的日常打卡正式站。

- **正式打卡地址：** https://derekdye6671-dx.github.io/maoxian-dao/
- **正式仓库：** https://github.com/derekdye6671-DX/maoxian-dao
- **旧版（保留，不要当作每日打卡主站）：** https://derekdye6671-dx.github.io/quest-island/
- **预览站（隔离，非正式打卡地址）：** https://derekdye6671-dx.github.io/maoxian-dao-preview/

## 这一版改了什么

- 按已批准的 V4.4 正式学习计划完成日期迁移、课程对齐、恢复保护与经济规则。
- 2026-11-26（含）起的原始计划任务整体后移 7 天：11/26→12/3，依次类推。11/25 及以前不动。验收编号不得对全部旧键统一加 7 天。
- 11/26–12/2 为中性「技术故障缓冲期」：不算失败、不打断连击、不发 15 金币全勤奖。11/27 仍保留「claude灾难日」标签，已包含在这七天之内，不另增暂停日。12/4 不是暂停日。
- 第 3 周实际跨度 11/23–12/6；第 4 周 12/7–12/13；最后一天 2027-02-07。整个 12 周仍为 84 个有效计划日。
- 2026-12-03 起可记录每日「财务/财报分析学习」和每周三 AI 情报探索，只记进度，暂不发放新增金币。全勤奖励仍为 15 金币，七连仍为 60 金币。
- 未来学习任务不再要求使用 Claude、Claude Code 或 Anthropic API。教学与验收由 ChatGPT 接管；技术开发由已验证可用的 Codex、Grok Bot 或其他编程智能体承担。FCC 等未验证工具不能视为已经可用。已验收的历史成果和奖励保留。

## 存档与缓存隔离（重要）

本正式站与预览站、旧站同属 `derekdye6671-dx.github.io` Origin，但：

- 本机存档键继续使用历史键 `maoxian-dao-preview-*`，打开后仍使用原正式站进度。**不会读写**预览站 `maoxian-dao-v44-preview-*`、上一版预览 `maoxian-dao-v32-preview-*`，也**不会读写**旧站 `quest-island-*`。
- 正式站 Service Worker 只清理 `maoxian-dao-official-` 前缀的本站缓存，**不会删除**预览站、上一版预览或旧站缓存。
- 旧站现行 Service Worker 仍可能删除同源下其他站点缓存。这是旧站的历史行为，本轮未修改旧站。

## 文件

| 文件 | 内容 |
| --- | --- |
| `index.html` | 网页界面 |
| `js/island-engine.js` | 奖励计算、备份校验、导入和回滚的核心逻辑 |
| `js/cache-policy.js` | 正式站离线缓存清理范围（只动 `maoxian-dao-official-` 前缀） |
| `plan.json` | 12 周计划 v4.4.1-2026-12-03 |
| `verified.json` | 正式验收清单（发布时只增不减真实验收，不写入合成记录） |
| `manifest.webmanifest`、`sw.js`、`icons/` | 桌面安装与离线缓存 |
| `docs/` | 说明文档 |
| `tests/` | 用脱敏夹具做的自检 |

本地检查：在仓库目录运行 `node tests/run-tests.mjs`。
