#!/usr/bin/env node
// 冒险岛正式版自检。只用脱敏夹具，不读取真实备份。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const __dir = dirname(fileURLToPath(import.meta.url));
const root = join(__dir, "..");
const fx = name => JSON.parse(readFileSync(join(__dir, "fixtures", name), "utf8"));
const raw = name => readFileSync(join(__dir, "fixtures", name), "utf8");

const require = createRequire(import.meta.url);
const Engine = require(join(root, "js/island-engine.js"));
const CachePolicy = require(join(root, "js/cache-policy.js"));
const plan = JSON.parse(readFileSync(join(root, "plan.json"), "utf8"));
Engine.setPlan(plan);

let passed = 0, failed = 0;
const failures = [];

function ok(name, cond, detail) {
  if (cond) { passed++; console.log("  ✓ " + name); }
  else { failed++; failures.push(name + (detail ? " —— " + detail : "")); console.log("  ✗ " + name + (detail ? " —— " + detail : "")); }
}
function eq(name, a, b) { ok(name, Object.is(a, b) || JSON.stringify(a)===JSON.stringify(b), "得到 "+JSON.stringify(a)+"，期望 "+JSON.stringify(b)); }

function memoryStorage() {
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: k => { m.delete(k); },
    _map: m
  };
}

console.log("1. 两种备份格式都能校验并迁移");
{
  const b = Engine.migrateBackup(fx("backup-v1-ok.json"));
  ok("backup/v1 校验通过", b.ok, (b.errors||[]).join("; "));
  eq("backup/v1 识别标签", b.label, Engine.SCHEMA_LABELS[Engine.BACKUP_SCHEMA]);
  ok("backup/v1 恢复打卡", !!b.state.log["2026-11-09"] && b.state.log["2026-11-09"].steps===12000);
  ok("backup/v1 恢复请假", b.state.log["2026-11-12"] && b.state.log["2026-11-12"].leave===true);
  ok("backup/v1 恢复衣橱", b.state.pro.look==="l2" && b.state.pro.owned.includes("l2") && b.state.pro.spent===300);
  ok("backup/v1 恢复临时任务", b.state.tmp.abc123 && b.state.tmp.abc123.name==="整理测试房间");
  ok("backup/v1 恢复身体数据字段（不打印数值）", !!(b.state.fit && b.state.fit["3"] && typeof b.state.fit["3"]==="object"));
  ok("backup/v1 恢复产品提前安排", b.state.pr.p2===4);
  ok("backup/v1 恢复提交记录", b.state.sub["d_2026-11-13"] && b.state.sub["d_2026-11-13"].status==="pending" && b.state.sub["d_2026-11-13"].url==="https://example.com/proof");
  ok("backup/v1 恢复现实奖励自填", b.state.pro.real && b.state.pro.real.lv3 && b.state.pro.real.lv3.done===true);

  const c = Engine.migrateBackup(fx("checkins-v1-ok.json"));
  ok("checkins/v1 校验通过", c.ok, (c.errors||[]).join("; "));
  eq("checkins/v1 识别标签", c.label, Engine.SCHEMA_LABELS[Engine.CHECKINS_SCHEMA]);
  ok("checkins/v1 恢复打卡", c.state.log["2026-11-09"] && c.state.log["2026-11-09"].fit===50 && c.state.log["2026-11-09"].steps===12000);
  ok("checkins/v1 恢复请假", c.state.log["2026-11-12"] && c.state.log["2026-11-12"].leave===true);
  ok("checkins/v1 不把主任务 cc 写进本机打卡（以网上验收为准）", !c.state.log["2026-11-09"] || c.state.log["2026-11-09"].cc===undefined);
  ok("checkins/v1 恢复衣橱和已花金币", c.state.pro.look==="l2" && c.state.pro.spent===300);
  ok("checkins/v1 恢复已领拓展", !!c.state.ex.E01 && !!c.state.ex.E02 && c.state.ex.E02.week===2);
  ok("checkins/v1 恢复自己打卡的周任务", c.state.wk["1"] && c.state.wk["1"].pub===true && c.state.wk["1"].review===true);
  ok("checkins/v1 把未完成但已提交的周任务标为 pending", c.state.sub["w2_quest"] && c.state.sub["w2_quest"].status==="pending");
  ok("checkins/v1 把未完成但已提交的拓展标为 pending", c.state.sub["x_E02"] && c.state.sub["x_E02"].status==="pending");
  ok("checkins/v1 不含临时任务/身体数据/产品提前/现实奖励", Object.keys(c.state.tmp).length===0 && Object.keys(c.state.fit).length===0 && Object.keys(c.state.pr).length===0 && !c.state.pro.real);
  ok("checkins/v1 列出无法兼容项", (c.incompatibilities||[]).some(x=>x.includes("临时任务")) && (c.incompatibilities||[]).some(x=>x.includes("身体数据")));
  ok("checkins/v1 附带计划快照不进入本机状态", !c.state.plan);
}

console.log("2. 坏文件被拒绝，不生成可写入状态");
{
  const cases = [
    ["bad-unknown-schema.json", "不支持"],
    ["bad-backup-missing-schema.json", "schema"],
    ["bad-backup-bad-date.json", "无效日期"],
    ["bad-backup-log-array.json", "对照表"],
    ["bad-backup-bad-status.json", "状态"],
    ["bad-checkins-days-missing.json", "days"]
  ];
  for (const [file, hint] of cases) {
    const r = Engine.migrateBackup(fx(file));
    ok(file+" 被拒绝", r.ok===false && !r.state, (r.errors||[]).join("; "));
  }
  const parse = Engine.validateBackup(raw("bad-not-json.txt"));
  ok("非 JSON 被拒绝并说明原因", parse.ok===false && parse.errors.some(e=>e.includes("JSON")));
}

console.log("3. 导入后可回滚");
{
  const storage = memoryStorage();
  const before = Engine.packLocal({
    log: { "2026-11-20": { fit:true, diet:true } },
    pro: { owned:[], look:"l1", spent:0 },
    tmp: { keepme: { name:"导入前的临时任务", type:"c" } }
  });
  Engine.writeLocalToStorage(storage, before);
  const file = fx("backup-v1-ok.json");
  const imported = Engine.applyImport(storage, file, before);
  ok("导入成功", imported.ok, (imported.errors||[]).join("; "));
  const after = Engine.readLocalFromStorage(storage).state;
  ok("导入后看到新打卡", !!after.log["2026-11-09"]);
  ok("导入后旧打卡被替换", !after.log["2026-11-20"]);
  ok("导入后有快照", !!Engine.loadSnapshot(storage));
  const rb = Engine.applyRollback(storage);
  ok("回滚成功", rb.ok, (rb.errors||[]).join("; "));
  const restored = Engine.readLocalFromStorage(storage).state;
  ok("回滚后恢复导入前的打卡", !!restored.log["2026-11-20"] && !restored.log["2026-11-09"]);
  ok("回滚后恢复导入前的临时任务", restored.tmp.keepme && restored.tmp.keepme.name==="导入前的临时任务");
  ok("回滚后快照已清除", !Engine.loadSnapshot(storage));
}

console.log("4. 奖励：pass 只计一次；pending / fail 不发奖；本机自称通过不算");
{
  const backup = fx("backup-v1-ok.json");
  const verified = fx("verified-mixed.json");
  const migrated = Engine.migrateBackup(backup);
  const today = "2026-11-27";
  const r1 = Engine.compute({ local: migrated.state, verifiedItems: verified.items, plan, today });

  // 手工按规则核算 11/09（旧规则，且 VD pass 所以 cc +35）
  // fit 50>=45 +20, steps 12000 +15, diet +10, eng +20, edit +20, ai +10, cc pass +35, 全勤 +15 = 145
  // 11/10: fit 45 +20, steps 8000 不计, diet +10, eng +20, 其余未达标；无 cc pass；不全勤 = 50
  // 11/11: fit +20, steps +15, diet +10, eng +20, cc pass +50, 全勤 +15 = 130
  // 11/12 leave: 0
  // 11/13: fit +20, steps +15, diet +10, eng +20, cc 是 fail 不计, 不全勤（缺主任务）= 65
  // 11/23: fit +20, steps +15, diet +10, eng +20, str +10, cc pending 不计, 不全勤 = 75
  // 周1: quest pass +100, git pass +80, m_gpt fail 不计, pub +80, review +30
  // extra E01 pass +60
  // 全勤天数：11/09 和 11/11，中间 11/10 不全勤、11/12 请假但不桥接？bridged: from 09 to 11, 10 is not leave and not in full days list so the full days are 09, 11.
  // days filter dayFull: 09 yes, 11 yes. bridged(09,11): for x=10; 10<11; isLeave(10)? no, return false. So run resets. maxRun=1, no streak7 bonus.
  // earned = 145+50+130+65+75 +100+80+80+30+60 = 815
  // spent 300, coins 515
  eq("核算：总获得金币", r1.earned, 815);
  eq("核算：扣除已花后的金币", r1.coins, 515);
  eq("经验等于总获得（含已花掉的）", r1.xp, 815);
  ok("fail 的主任务不计奖（13日没有 50 金币主任务）", r1.earned === 815);
  ok("pending 的主任务不计奖（23日没有 50 金币主任务）", r1.earned === 815);
  ok("fail 的周交付 m_gpt 不计 25 金币", r1.earned === 815);

  // 再算一次，结果不变（不会重复发放）
  const r2 = Engine.compute({ local: migrated.state, verifiedItems: verified.items, plan, today });
  eq("同样输入再算一次金币不变", r2.coins, r1.coins);

  // 即使 verified 里同一条出现两次也不可能（对象键唯一）；再测本机 sub.status=pass 但不在正式验收里
  const localOnly = Engine.normalizeLocal({
    log: { "2026-11-23": { fit:true, steps:12000, diet:true, eng:true, str:true } },
    sub: { "d_2026-11-23": { kind:"day", ref:"2026-11-23", week:3, status:"pass", url:"x", note:"本机自称通过" } },
    pro: { spent:0, owned:[], look:"l1" }
  });
  const r3 = Engine.compute({ local: localOnly, verifiedItems: {}, plan, today });
  // 只有 5 项自己打卡：20+15+10+20+10=75，主任务未在正式验收中，不全勤
  eq("本机自称 pass 但不在正式验收里，不计主任务金币", r3.earned, 75);

  // pending / fail 正式记录
  const r4 = Engine.compute({
    local: localOnly,
    verifiedItems: { "d_2026-11-23": { status:"pending", reply:"", at:"" } },
    plan, today
  });
  const r5 = Engine.compute({
    local: localOnly,
    verifiedItems: { "d_2026-11-23": { status:"fail", reply:"未过", at:"" } },
    plan, today
  });
  eq("正式 pending 不发主任务金币", r4.earned, 75);
  eq("正式 fail 不发主任务金币", r5.earned, 75);

  const r6 = Engine.compute({
    local: localOnly,
    verifiedItems: { "d_2026-11-23": { status:"pass", reply:"过", at:"" } },
    plan, today
  });
  // +50 主任务 +15 全勤 = 140
  eq("正式 pass 发且只发一次（主任务+全勤）", r6.earned, 140);
}

console.log("5. 计划与金币数字不是存档源头");
{
  const c = Engine.migrateBackup(fx("checkins-v1-ok.json"));
  const verified = fx("verified-mixed.json");
  const r = Engine.compute({ local:c.state, verifiedItems: verified.items, plan, today:"2026-11-27" });
  ok("不会采用 totals.coins=99999", r.coins !== 99999 && r.earned !== 99999);
  ok("不会采用 totals.level=99", r.lv !== 99);
  ok("已花金币仍按 totals.spent 迁移", c.state.pro.spent===300);
  ok("计算后的金币是获得值减已花", r.coins === r.earned - 300);
}

console.log("6. 验收状态区分 pending / fail / pass");
{
  const p = Engine.parseVerified(fx("verified-mixed.json"));
  ok("验收清单解析成功", p.ok);
  const maps = p.maps;
  ok("只有 pass 进入发奖对照表（主任务）", !!maps.VD["2026-11-09"] && !!maps.VD["2026-11-11"] && !maps.VD["2026-11-13"] && !maps.VD["2026-11-23"]);
  ok("fail / pending 不进入周关对照表", !maps.VM[1] || !maps.VM[1].m_gpt);
  ok("pass 的周关进入对照表", !!maps.V[1] && !!maps.VG[1]);
  const bad = Engine.parseVerified({ items: { "d_2026-11-09": { status:"done", reply:"x" } } });
  ok("非法验收状态被拒绝", bad.ok===false);
}

console.log("7. plan.json 仍是 12 周，来自 36 周总计划但不扩展玩法");
{
  ok("计划是 12 周", plan.WEEKS && plan.WEEKS.length===12);
  ok("注明来源是 36 周总计划", plan.fromPlan === "36周总计划v3.1");
  ok("第 2 周学习任务仍是 Claude Code 上手", plan.WEEKS[1].t === "Claude Code 上手");
}

console.log("8. 本站把 11/27 标注为 claude灾难日，并把之后的计划后移一天");
{
  Engine.setPlan(plan);
  ok("11/27 是暂停日", Engine.isPlanPause("2026-11-27") === true);
  eq("暂停日标签", Engine.pauseLabel("2026-11-27"), "claude灾难日");
  ok("暂停日没有当日主任务", Engine.dayTask("2026-11-27", plan.DAYS) === null);
  const moved = Engine.dayTask("2026-11-28", plan.DAYS);
  ok("11/28 接到原 11/27 的周五任务", !!(moved && String(moved.t).includes("素材清单")));
  const thu = Engine.dayTask("2026-11-26", plan.DAYS);
  ok("11/26 的任务保持不变", !!(thu && String(thu.t).includes("P1")));
  eq("11/09 仍在第 1 周", Engine.weekOf("2026-11-09"), 1);
  eq("11/26 仍在第 3 周", Engine.weekOf("2026-11-26"), 3);
  eq("11/27 仍显示为第 3 周暂停日", Engine.weekOf("2026-11-27"), 3);
  eq("11/28 仍算第 3 周", Engine.weekOf("2026-11-28"), 3);
  eq("11/30 仍算第 3 周", Engine.weekOf("2026-11-30"), 3);
  eq("12/01 进入第 4 周", Engine.weekOf("2026-12-01"), 4);
  eq("结束日延到 2027-02-01", Engine.planEnd(), "2027-02-01");
  eq("终章最后一天是 2027-02-01", Engine.weekOf("2027-02-01"), 12);
  eq("结束后的下一天不再算第 12 周", Engine.weekOf("2027-02-02"), 13);
  ok("暂停日不要求今日主任务", Engine.required({id:"cc", kind:"v"}, "2026-11-27", {}) === false);
  ok("普通日仍要求今日主任务", Engine.required({id:"cc", kind:"v"}, "2026-11-26", {}) === true);
  const s3 = Engine.weekSpan(3);
  ok("第 3 周日期含灾难日标注", !!(s3.label.includes("11/23") && s3.label.includes("11/30") && s3.label.includes("claude灾难日")));
  eq("第 2 周日期不变", Engine.weekSpan(2).label, "11/16–11/22");
}

console.log("9. 新旧本机存档键隔离，不自动读写旧站键");
{
  ok("正式版版本标记", Engine.APP_VERSION === "official-v2.1.4-20261128");
  ok("进度键是独立的", Engine.STORAGE_KEY === "maoxian-dao-preview-v1");
  ok("导航键是独立的", Engine.TAB_KEY === "maoxian-dao-preview-tab");
  ok("撤销快照键是独立的", Engine.SNAPSHOT_KEY === "maoxian-dao-preview-rollback-v1");
  ok("验收缓存键是独立的", Engine.VERIFIED_CACHE_KEY === "maoxian-dao-preview-verified-v1");
  ok("正式版为兼容预览站进度而保持原存档键名", Engine.STORAGE_KEY === "maoxian-dao-preview-v1" && Engine.TAB_KEY === "maoxian-dao-preview-tab" && Engine.SNAPSHOT_KEY === "maoxian-dao-preview-rollback-v1" && Engine.VERIFIED_CACHE_KEY === "maoxian-dao-preview-verified-v1");
  eq("旧站键名单完整且不会被当作本站键", Engine.OLD_SITE_KEYS, ["quest-island-v1", "quest-island-tab", "quest-island-rollback-v1"]);
  ok("本站键不在旧站键名单里", !Engine.OLD_SITE_KEYS.includes(Engine.STORAGE_KEY) && !Engine.OLD_SITE_KEYS.includes(Engine.TAB_KEY) && !Engine.OLD_SITE_KEYS.includes(Engine.SNAPSHOT_KEY) && !Engine.OLD_SITE_KEYS.includes(Engine.VERIFIED_CACHE_KEY));
  const storage = memoryStorage();
  const oldProgress = JSON.stringify({secret:"old-site-should-stay"});
  storage.setItem("quest-island-v1", oldProgress);
  storage.setItem("quest-island-tab", "today");
  storage.setItem("quest-island-rollback-v1", JSON.stringify({keep:true}));
  const read = Engine.readLocalFromStorage(storage);
  ok("读取新版存档时旧键仍在", storage.getItem("quest-island-v1") === oldProgress);
  ok("空的新键不会把旧站进度当成新版进度", !read.state.log || !Object.keys(read.state.log).length);
  const local = Engine.emptyLocal();
  local.log["2026-11-09"] = { steps:12000, fit:50 };
  ok("写入新版存档成功", Engine.writeLocalToStorage(storage, local) === true);
  ok("写入后旧站进度键一字未改", storage.getItem("quest-island-v1") === oldProgress);
  ok("写入后旧站导航键未改", storage.getItem("quest-island-tab") === "today");
  ok("新进度写在独立键里", !!storage.getItem("maoxian-dao-preview-v1"));
  const imported = Engine.applyImport(storage, fx("backup-v1-ok.json"), local);
  ok("导入成功", imported.ok, (imported.errors||[]).join("; "));
  ok("导入后旧站进度键仍一字未改", storage.getItem("quest-island-v1") === oldProgress);
  ok("导入快照写在新键", !!storage.getItem("maoxian-dao-preview-rollback-v1"));
  ok("导入未写入旧站回滚键", storage.getItem("quest-island-rollback-v1") === JSON.stringify({keep:true}));
  ok("正式版读写后旧站三键均未被改写", storage.getItem("quest-island-v1") === oldProgress && storage.getItem("quest-island-tab") === "today" && storage.getItem("quest-island-rollback-v1") === JSON.stringify({keep:true}));
}

console.log("10. 正式版激活只清理 maoxian-dao- 前缀缓存，不删除旧站缓存");
{
  eq("清理前缀是 maoxian-dao-", CachePolicy.CACHE_PREFIX, "maoxian-dao-");
  const current = "maoxian-dao-official-v2.1.4-20261128";
  const keys = [
    "quest-island",
    "quest-island-v1",
    "quest-island-pwa-20261126",
    "maoxian-dao",
    "maoxian-dao-preview-rebuild-20261127",
    "maoxian-dao-preview-v2.1-20261127",
    "maoxian-dao-preview-v2.1.1-20261128",
    "maoxian-dao-preview-v2.1.2-20261128",
    "maoxian-dao-preview-v2.1.3-20261128",
    "maoxian-dao-official-old",
    "maoxian-dao-official-v2.1.3-20261128",
    "maoxian-dao-official-v2.1.4-20261128",
    "other-app-cache"
  ];
  const del = CachePolicy.cachesToDelete(keys, current);
  ok("会清理更早的预览缓存", del.includes("maoxian-dao-preview-rebuild-20261127"));
  ok("会清理 V2.1 预览缓存", del.includes("maoxian-dao-preview-v2.1-20261127"));
  ok("会清理 V2.1.1 预览缓存", del.includes("maoxian-dao-preview-v2.1.1-20261128"));
  ok("会清理 V2.1.2 预览缓存", del.includes("maoxian-dao-preview-v2.1.2-20261128"));
  ok("会清理上一版预览 V2.1.3 缓存", del.includes("maoxian-dao-preview-v2.1.3-20261128"));
  ok("会清理更早的正式版缓存", del.includes("maoxian-dao-official-old"));
  ok("会清理上一版正式版 V2.1.3 缓存", del.includes("maoxian-dao-official-v2.1.3-20261128"));
  ok("不会清理当前正式版缓存", !del.includes(current));
  ok("不会删除名为 quest-island 的缓存", !del.includes("quest-island") && !del.includes("quest-island-v1") && !del.includes("quest-island-pwa-20261126"));
  ok("不会删除未带 maoxian-dao- 前缀的其他缓存", !del.includes("maoxian-dao") && !del.includes("other-app-cache"));
  eq("实际只会删旧的 maoxian-dao- 缓存", del.sort(), ["maoxian-dao-official-old", "maoxian-dao-official-v2.1.3-20261128", "maoxian-dao-preview-rebuild-20261127", "maoxian-dao-preview-v2.1-20261127", "maoxian-dao-preview-v2.1.1-20261128", "maoxian-dao-preview-v2.1.2-20261128", "maoxian-dao-preview-v2.1.3-20261128"].sort());
}

console.log("11. 快照保存失败必须中止导入，原存档不变");
{
  const before = Engine.emptyLocal();
  before.log["2026-11-20"] = { steps:12000, diet:true, eng:true, fit:true, str:true };
  const storage = memoryStorage();
  Engine.writeLocalToStorage(storage, before);
  const rawBefore = storage.getItem(Engine.STORAGE_KEY);
  const quota = {
    getItem: k => storage.getItem(k),
    setItem: (k, v) => {
      if (k === Engine.SNAPSHOT_KEY) {
        const err = new Error("QuotaExceededError");
        err.name = "QuotaExceededError";
        throw err;
      }
      storage.setItem(k, v);
    },
    removeItem: k => storage.removeItem(k)
  };
  const imported = Engine.applyImport(quota, fx("backup-v1-ok.json"), before);
  ok("存储空间不足时导入失败", imported.ok === false);
  ok("失败原因提到快照或存储", (imported.errors||[]).join("").includes("快照") || (imported.errors||[]).join("").includes("存储"));
  eq("原存档保持不变", storage.getItem(Engine.STORAGE_KEY), rawBefore);
  ok("没有留下不完整快照", storage.getItem(Engine.SNAPSHOT_KEY) == null);
  ok("快照标记为未保存", imported.snapshotSaved === false);

  const failWriteSnap = {
    getItem: k => storage.getItem(k),
    setItem: (k, v) => {
      if (k === Engine.SNAPSHOT_KEY) return; // 假装写入成功但实际没写进去
      storage.setItem(k, v);
    },
    removeItem: k => storage.removeItem(k)
  };
  const imported2 = Engine.applyImport(failWriteSnap, fx("backup-v1-ok.json"), before);
  ok("快照写入后读不回来时也中止导入", imported2.ok === false);
  eq("快照读回失败时原存档仍不变", storage.getItem(Engine.STORAGE_KEY), rawBefore);
}

console.log("12. verified.json 必须带 schema 和非空 items，损坏时保留上次有效记录");
{
  const good = fx("verified-mixed.json");
  const okp = Engine.parseVerified(good);
  ok("合法清单通过", okp.ok);
  ok("缺 schema 被拒绝", Engine.parseVerified({ items: good.items }).ok === false);
  ok("错误 schema 被拒绝", Engine.parseVerified({ schema:"wrong", items: good.items }).ok === false);
  ok("缺少 items 被拒绝", Engine.parseVerified({ schema: Engine.VERIFIED_SCHEMA }).ok === false);
  ok("items 为空对象被拒绝", Engine.parseVerified({ schema: Engine.VERIFIED_SCHEMA, items: {} }).ok === false);
  ok("items 是数组被拒绝", Engine.parseVerified({ schema: Engine.VERIFIED_SCHEMA, items: [] }).ok === false);
  ok("非法编号被拒绝", Engine.parseVerified({ schema: Engine.VERIFIED_SCHEMA, items: { "foo": { status:"pass", reply:"x" } } }).ok === false);
  ok("缺少状态被拒绝", Engine.parseVerified({ schema: Engine.VERIFIED_SCHEMA, items: { "d_2026-11-09": { reply:"x" } } }).ok === false);
  ok("缺少结论被拒绝", Engine.parseVerified({ schema: Engine.VERIFIED_SCHEMA, items: { "d_2026-11-09": { status:"pass" } } }).ok === false);
  const storage = memoryStorage();
  ok("成功清单写入上次有效缓存", Engine.saveVerifiedCache(storage, good) === true);
  const cached = Engine.loadVerifiedCache(storage);
  ok("能读回上次有效验收", !!(cached && cached.ok && cached.items["d_2026-11-09"]));
  const rGood = Engine.compute({ local: Engine.emptyLocal(), verifiedItems: cached.items, plan, today:"2026-11-27" });
  const rEmpty = Engine.compute({ local: Engine.emptyLocal(), verifiedItems: {}, plan, today:"2026-11-27" });
  ok("有效验收会计算出奖励", rGood.earned > 0);
  ok("空验收不应让已有奖励还在（对照）", rEmpty.earned === 0 || rEmpty.earned < rGood.earned);
  ok("损坏清单解析失败后缓存仍在", Engine.parseVerified({ schema: Engine.VERIFIED_SCHEMA, items: { bad: { status:"pass" } } }).ok === false && !!Engine.loadVerifiedCache(storage));
  const still = Engine.loadVerifiedCache(storage);
  const rKeep = Engine.compute({ local: Engine.emptyLocal(), verifiedItems: still.items, plan, today:"2026-11-27" });
  eq("损坏文件不会把上次有效奖励清零", rKeep.earned, rGood.earned);
}

console.log("13. 暂停日是中性缓冲：不计入全勤、不发 15 金币全勤奖、不失败、不打断连续全勤");
{
  const pass = day => ({ ["d_"+day]: { status:"pass", reply:"过", at:"" } });
  const fullDay = (day, extra={}) => {
    const e = { fit:true, steps:12000, diet:true, eng:true };
    if (day >= Engine.REV2) e.str = true; // 11/23 起拉伸是日常习惯
    return Object.assign(e, extra);
  };
  function pack(days, verifiedDays, today) {
    const log = {};
    const items = {};
    for (const [d, e] of Object.entries(days)) log[d] = e;
    for (const d of verifiedDays) Object.assign(items, pass(d));
    const local = Engine.normalizeLocal({ log, pro:{ spent:0, owned:[], look:"l1" } });
    return { local, items, r: Engine.compute({ local, verifiedItems: items, plan, today }) };
  }
  const habitCoins = 20+15+10+20+10; // fit steps diet eng str（11/27 已在计划 v3.1 之后）
  const fullCoins = habitCoins+50+15; // +cc +全勤 15 = 140

  // A. 11/26 全勤、11/27 不打卡、11/28 全勤，连续全勤应连续
  const a = pack({
    "2026-11-26": fullDay("2026-11-26"),
    "2026-11-28": fullDay("2026-11-28")
  }, ["2026-11-26","2026-11-28"], "2026-11-28");
  ok("A: 11/27 不打卡时仍不是请假", Engine.isLeave("2026-11-27", a.local.log) === false);
  ok("A: 11/27 不是普通全勤", Engine.dayFull("2026-11-27", a.local.log, Engine.deriveVerifiedMaps(a.items)) === false);
  eq("A: 11/27 出勤判定为暂停", Engine.dayAttendance("2026-11-27", a.local.log, Engine.deriveVerifiedMaps(a.items)), "pause");
  eq("A: 11/26 与 11/28 全勤被暂停日桥接，连续全勤为 2", a.r.streak, 2);
  eq("A: 最长连续全勤为 2，不被 11/27 中断", a.r.maxRun, 2);
  eq("A: 获得金币是两天全勤，不含暂停日 15 金币全勤奖", a.r.earned, fullCoins*2);

  // 对照：若 11/26 与 11/28 之间夹着普通未完成日，应被打断
  const broken = pack({
    "2026-11-25": fullDay("2026-11-25"),
    "2026-11-26": { fit:true, steps:12000 },
    "2026-11-28": fullDay("2026-11-28")
  }, ["2026-11-25","2026-11-28"], "2026-11-28");
  eq("普通未完成日仍会打断连续全勤", broken.r.streak, 1);
  eq("普通未完成日的最长连续仍为 1", broken.r.maxRun, 1);

  // 请假桥接仍有效，暂停日不会被当成自动请假
  const leaveBridge = pack({
    "2026-11-24": fullDay("2026-11-24"),
    "2026-11-25": { leave:true },
    "2026-11-26": fullDay("2026-11-26")
  }, ["2026-11-24","2026-11-26"], "2026-11-26");
  eq("请假仍可桥接连续全勤", leaveBridge.r.streak, 2);
  ok("暂停日 isLeave 仍为 false（不是自动请假）", Engine.isLeave("2026-11-27", {}) === false);
  ok("暂停日 isStreakBridge 为 true", Engine.isStreakBridge("2026-11-27", {}) === true);

  // B. 11/27 完成所有日常习惯，也不获得 15 金币全勤奖励
  const base = pack({ "2026-11-26": fullDay("2026-11-26") }, ["2026-11-26"], "2026-11-27");
  const withHabits = pack({
    "2026-11-26": fullDay("2026-11-26"),
    "2026-11-27": fullDay("2026-11-27")
  }, ["2026-11-26"], "2026-11-27");
  eq("B: 暂停日做完日常习惯只增加单项奖励", withHabits.r.earned, base.r.earned + habitCoins);
  eq("B: 差额正好是 75，而不是含 15 金币全勤奖的 90", withHabits.r.earned - base.r.earned, 75);
  ok("B: 即使日常习惯都做完，11/27 仍不是 dayFull", Engine.dayFull("2026-11-27", withHabits.local.log, Engine.deriveVerifiedMaps(withHabits.items)) === false);
  eq("B: 连续全勤不因为暂停日做完习惯而多计 1 天", withHabits.r.streak, base.r.streak);
  eq("B: 暂停日不计入全勤天数（maxRun 不变）", withHabits.r.maxRun, base.r.maxRun);

  // C. 11/27 没有完成日常习惯，不产生失败记录
  const noHabit = pack({ "2026-11-26": fullDay("2026-11-26") }, ["2026-11-26"], "2026-11-27");
  eq("C: 暂停日无打卡时出勤判定不是 incomplete", Engine.dayAttendance("2026-11-27", noHabit.local.log, Engine.deriveVerifiedMaps(noHabit.items)), "pause");
  ok("C: 本机 log 没有被自动写入失败或请假", noHabit.local.log["2026-11-27"] == null);
  eq("C: 11/26 全勤后的暂停日当前连续全勤保持", noHabit.r.streak, 1);
  ok("C: 暂停日无习惯时心情不是 sad", noHabit.r.mood !== "sad");

  // D. 11/26 以前的历史奖励和连续全勤统计保持不变
  const histDays = {};
  const histVerified = [];
  for (let d = 20; d <= 26; d++) {
    const day = "2026-11-" + String(d).padStart(2,"0");
    histDays[day] = fullDay(day);
    histVerified.push(day);
  }
  const at26 = pack(histDays, histVerified, "2026-11-26");
  const afterPause = pack(histDays, histVerified, "2026-11-28");
  const onPause = pack(histDays, histVerified, "2026-11-27");
  eq("D: 过了 11/27 之后，历史获得金币不变", afterPause.r.earned, at26.r.earned);
  eq("D: 暂停日当天历史获得金币也不变", onPause.r.earned, at26.r.earned);
  eq("D: 历史最长连续全勤不变", afterPause.r.maxRun, at26.r.maxRun);
  eq("D: 历史意志（含全勤与满 7 天奖励）不变", afterPause.r.stats["意志"], at26.r.stats["意志"]);
  eq("D: 暂停日后若尚未恢复打卡，当前连续全勤仍与 11/26 截止时一致", afterPause.r.streak, at26.r.streak);
  eq("D: 暂停日当天当前连续全勤也与 11/26 截止时一致", onPause.r.streak, at26.r.streak);
  // 7 天全勤应有 15*7 全勤奖 + 一次 60
  eq("D: 11/20–11/26 七天全勤仍有满 7 天奖励", at26.r.maxRun, 7);
  ok("D: 历史连续 7 天全勤的意志含 15*7+60", at26.r.stats["意志"] === 15*7+60);

  // 普通日规则不变：11/26 做完全勤仍得 15 金币全勤奖
  const only26 = pack({ "2026-11-26": fullDay("2026-11-26") }, ["2026-11-26"], "2026-11-26");
  eq("普通日全勤仍发放 15 金币全勤奖励", only26.r.earned, fullCoins);
  ok("普通日 dayFull 仍为 true", Engine.dayFull("2026-11-26", only26.local.log, Engine.deriveVerifiedMaps(only26.items)) === true);
}

console.log("14. 验收数据可用状态：首次损坏或断网不得用空对象算出可信奖励");
{
  const good = fx("verified-mixed.json");
  const damaged = { schema: Engine.VERIFIED_SCHEMA, items: { bad: { status:"pass" } } };
  const emptyItems = { schema: Engine.VERIFIED_SCHEMA, items: {} };
  const missingSchema = { items: good.items };

  const remoteOk = Engine.resolveVerifiedLoad({ remoteDoc: good, cached: null });
  eq("有效远端清单：状态是 remote", remoteOk.status, "remote");
  ok("有效远端清单：数据可用且可信", remoteOk.available === true && remoteOk.trusted === true && !!remoteOk.items["d_2026-11-09"]);
  const rRemote = Engine.compute({ local: Engine.emptyLocal(), verifiedItems: remoteOk.items, plan, today:"2026-11-27" });
  ok("有效远端清单：可正常计算奖励", rRemote.earned > 0);

  const firstBroken = Engine.resolveVerifiedLoad({ remoteDoc: damaged, cached: null });
  eq("首次安装、无缓存、损坏 JSON：状态是 unavailable", firstBroken.status, "unavailable");
  ok("首次损坏：没有 items，也不可信", firstBroken.available === false && firstBroken.trusted === false && firstBroken.items == null);
  eq("首次损坏：页面文案是验收数据不可用", firstBroken.sourceLabel, "验收数据不可用");

  const firstNet = Engine.resolveVerifiedLoad({ networkError:true, error:"网络失败", cached:null });
  eq("首次安装、无缓存、网络失败：状态是 unavailable", firstNet.status, "unavailable");
  ok("首次断网：不得把空对象当成正式验收", firstNet.items == null && firstNet.trusted === false);

  const firstEmpty = Engine.resolveVerifiedLoad({ remoteDoc: emptyItems, cached:null });
  eq("空 items 不算正式验收", firstEmpty.status, "unavailable");
  const firstNoSchema = Engine.resolveVerifiedLoad({ remoteDoc: missingSchema, cached:null });
  eq("缺 schema 不算正式验收", firstNoSchema.status, "unavailable");

  const storage = memoryStorage();
  ok("先写入有效缓存", Engine.saveVerifiedCache(storage, good) === true);
  const cached = Engine.loadVerifiedCache(storage);
  const cacheAfterBad = Engine.resolveVerifiedLoad({ remoteDoc: damaged, cached });
  eq("有缓存时远端损坏：状态是 cache", cacheAfterBad.status, "cache");
  ok("有缓存时远端损坏：使用缓存 items", !!(cacheAfterBad.available && cacheAfterBad.trusted && cacheAfterBad.items["d_2026-11-09"]));
  ok("有缓存时远端损坏：来源标记可见", String(cacheAfterBad.sourceLabel).includes("缓存"));
  const rCache = Engine.compute({ local: Engine.emptyLocal(), verifiedItems: cacheAfterBad.items, plan, today:"2026-11-27" });
  const rGood = Engine.compute({ local: Engine.emptyLocal(), verifiedItems: cached.items, plan, today:"2026-11-27" });
  eq("有缓存时远端损坏：计算结果与缓存一致", rCache.earned, rGood.earned);

  const cacheAfterNet = Engine.resolveVerifiedLoad({ networkError:true, error:"网络失败", cached });
  eq("有缓存时网络失败：状态是 cache", cacheAfterNet.status, "cache");
  ok("有缓存时网络失败：来源标记可见", String(cacheAfterNet.sourceLabel).includes("缓存"));

  const dispBad = Engine.rewardDisplay(firstBroken, { coins:0, xp:0, lv:1, title:"新手村民", streak:0 });
  ok("不可用时展示不可信", dispBad.trusted === false);
  ok("不可用时金币不是数字 0", dispBad.coins === null && dispBad.coinsText === "不可用");
  ok("不可用时经验不是数字 0", dispBad.xp === null && dispBad.xpText === "不可用");
  ok("不可用时等级不显示成 LV 1", dispBad.level === null && dispBad.levelText === "等级不可用");
  eq("不可用时来源是验收数据不可用", dispBad.sourceLabel, "验收数据不可用");

  const dispCache = Engine.rewardDisplay(cacheAfterBad, rCache);
  ok("缓存来源时展示可信数值", dispCache.trusted === true && dispCache.coins === rCache.coins);
  ok("缓存来源标记会带到展示层", String(dispCache.sourceLabel).includes("缓存"));

  const recovered = Engine.resolveVerifiedLoad({ remoteDoc: good, cached: null });
  eq("后续成功加载有效清单：恢复为 remote", recovered.status, "remote");
  const dispRemote = Engine.rewardDisplay(recovered, Engine.compute({ local: Engine.emptyLocal(), verifiedItems: recovered.items, plan, today:"2026-11-27" }));
  ok("恢复后金币、经验、等级重新作为最终结果", dispRemote.trusted === true && dispRemote.coins > 0 && dispRemote.levelText.startsWith("LV "));
  const afterEmpty = Engine.resolveVerifiedLoad({ remoteDoc: good, cached: null, memory: null });
  ok("从不可用恢复后 items 来自有效远端", !!afterEmpty.items && afterEmpty.trusted === true);
}

console.log("15. 过期的 Service Worker 验收清单不得冒充最新远端，也不得覆盖更新的本机缓存");
{
  const good = fx("verified-mixed.json");
  const olderItems = {
    "d_2026-11-09": { status:"pass", reply:"旧通过", at:"2026-11-09T20:00:00+08:00" }
  };
  const older = { schema: Engine.VERIFIED_SCHEMA, updatedAt:"2026-11-20T12:00:00+08:00", note:"更旧的离线副本", items: olderItems };
  const newer = { schema: Engine.VERIFIED_SCHEMA, updatedAt:"2026-11-26T12:47:00+08:00", note:"更新的本机缓存", items: good.items };
  const damaged = { schema: Engine.VERIFIED_SCHEMA, items: { bad: { status:"pass" } } };
  const olderParsed = Engine.parseVerified(older);
  const newerParsed = Engine.parseVerified(newer);
  ok("比较夹具都通过校验", olderParsed.ok && newerParsed.ok);
  ok("比较规则：updatedAt 更晚的视为更新", Engine.compareVerifiedFreshness(newerParsed, olderParsed) > 0);
  ok("比较规则：没有可解析 updatedAt 的一方不优先", Engine.compareVerifiedFreshness(newerParsed, Engine.parseVerified({ schema: Engine.VERIFIED_SCHEMA, items: olderItems })) > 0);

  const sameTimeFewer = Engine.parseVerified({ schema: Engine.VERIFIED_SCHEMA, updatedAt: newer.updatedAt, items: olderItems });
  ok("比较规则：时间相同且 pass 集合为真超集时，超集更新", Engine.compareVerifiedFreshness(newerParsed, sameTimeFewer) > 0);

  // A + D. 本机缓存更新，断网拿到更旧的 SW 过期清单
  const storage = memoryStorage();
  ok("先写入更新的本机验收缓存", Engine.saveVerifiedCache(storage, newer, { fromRemote:true }) === true);
  const beforeRaw = storage.getItem(Engine.VERIFIED_CACHE_KEY);
  const fetchedOld = Engine.applyVerifiedFetch(storage, { remoteDoc: older, stale:true, memory:null });
  eq("A: 本机较新时状态是 cache，不是 remote", fetchedOld.state.status, "cache");
  eq("A: 采用的是本机较新记录的 updatedAt", fetchedOld.state.parsed.updatedAt, newer.updatedAt);
  ok("A: 采用的 items 仍含本机较新的验收条目", !!fetchedOld.state.items["d_2026-11-11"] && !!fetchedOld.state.items["w1_quest"]);
  eq("A: 过期拉取不会写入本机缓存", fetchedOld.saved, false);
  eq("D: 过期响应没有覆盖本机缓存原文", storage.getItem(Engine.VERIFIED_CACHE_KEY), beforeRaw);
  eq("D: 读回的本机缓存仍是较新清单", Engine.loadVerifiedCache(storage).updatedAt, newer.updatedAt);
  const coinsLocal = Engine.compute({ local: Engine.emptyLocal(), verifiedItems: fetchedOld.state.items, plan, today:"2026-11-27" });
  const coinsOlder = Engine.compute({ local: Engine.emptyLocal(), verifiedItems: olderParsed.items, plan, today:"2026-11-27" });
  ok("A/D: 不会因为过期清单导致已验收奖励倒退", coinsLocal.earned > coinsOlder.earned);

  const refused = Engine.saveVerifiedCache(storage, older, { stale:true });
  eq("带 stale 标记时拒绝写入本机缓存", refused, false);
  const refusedDowngrade = Engine.saveVerifiedCache(storage, older);
  eq("默认写入也会拒绝用更旧清单覆盖本机缓存", refusedDowngrade, false);
  eq("拒绝后本机缓存仍是较新清单", Engine.loadVerifiedCache(storage).updatedAt, newer.updatedAt);

  // 本机会话 memory 比 localStorage 和 SW 过期清单都新时，应采用 memory
  const mid = { schema: Engine.VERIFIED_SCHEMA, updatedAt:"2026-11-22T12:00:00+08:00", note:"中间版", items: olderItems };
  const memStorage = memoryStorage();
  ok("本机先存一份中间版", Engine.saveVerifiedCache(memStorage, mid, { fromRemote:true }) === true);
  const memNewer = Engine.parseVerified(newer);
  const pickedMem = Engine.applyVerifiedFetch(memStorage, { remoteDoc: older, stale:true, memory: memNewer });
  eq("会话 memory 更新时采用 memory，而不是更旧的 SW 或本机缓存", pickedMem.state.parsed.updatedAt, newer.updatedAt);
  eq("会话更新时也不把过期清单写入本机", pickedMem.saved, false);
  eq("本机中间版缓存仍未被更旧的 SW 清单覆盖", Engine.loadVerifiedCache(memStorage).updatedAt, mid.updatedAt);

  // B + C. 本机无缓存，SW 返回有效旧清单
  const emptyStore = memoryStorage();
  const staleOnly = Engine.applyVerifiedFetch(emptyStore, { remoteDoc: older, stale:true, memory:null });
  eq("B: 无本机缓存时过期有效清单状态是 cache", staleOnly.state.status, "cache");
  ok("B: 不得标为 remote", staleOnly.state.status !== "remote");
  eq("B: 来源是 sw-stale", staleOnly.state.chosenSource, "sw-stale");
  ok("B: 使用经过校验的旧清单 items", !!staleOnly.state.items["d_2026-11-09"] && staleOnly.state.available && staleOnly.state.trusted);
  eq("B: 过期清单不会被写成最新本机缓存", staleOnly.saved, false);
  ok("C: 来源提示标明是离线缓存，不是网上最新", String(staleOnly.state.sourceLabel).includes("离线缓存") && String(staleOnly.state.sourceLabel).includes("不是网上最新记录"));
  const dispStale = Engine.rewardDisplay(staleOnly.state, Engine.compute({ local: Engine.emptyLocal(), verifiedItems: staleOnly.state.items, plan, today:"2026-11-27" }));
  ok("C: 展示层带来源提示，且不写成网上最新记录", String(dispStale.sourceLabel).includes("离线缓存") && !String(dispStale.sourceLabel).includes("来自网上最新记录"));

  // 也识别 remoteDoc.__stale，即使没有显式 stale 参数
  const tagged = Object.assign({}, older);
  Object.defineProperty(tagged, "__stale", { value:true });
  const viaFlag = Engine.resolveVerifiedLoad({ remoteDoc: tagged, cached:null, memory:null });
  eq("仅有 __stale 时也不能标为 remote", viaFlag.status, "cache");

  // E. 无效的过期清单不得作为可信验收记录
  const badStale = Engine.applyVerifiedFetch(memoryStorage(), { remoteDoc: damaged, stale:true, memory:null });
  eq("E: 无效过期清单且无本机缓存时是 unavailable", badStale.state.status, "unavailable");
  ok("E: 不可信，items 为 null", badStale.state.trusted === false && badStale.state.items == null);
  const badStaleButLocal = Engine.applyVerifiedFetch(storage, { remoteDoc: damaged, stale:true, memory:null });
  eq("E: 无效过期清单时仍保留本机有效缓存", badStaleButLocal.state.status, "cache");
  eq("E: 仍使用本机较新记录", badStaleButLocal.state.parsed.updatedAt, newer.updatedAt);

  // F. 网络恢复后，新鲜远端切换为 remote
  const recovered = Engine.applyVerifiedFetch(storage, { remoteDoc: good, stale:false, memory:null });
  eq("F: 成功获取最新远端后状态是 remote", recovered.state.status, "remote");
  eq("F: 来源是 remote", recovered.state.chosenSource, "remote");
  eq("F: 来源标签是网上最新记录", recovered.state.sourceLabel, "验收清单来自网上最新记录");
  ok("F: 新鲜远端会写入本机缓存", recovered.saved === true);
  eq("F: 本机缓存已换成远端清单的 updatedAt", Engine.loadVerifiedCache(storage).updatedAt, good.updatedAt);
}

console.log("16. 验收数据不可用时禁用导出给 Grok，备份到文件仍可用");
{
  const good = fx("verified-mixed.json");
  const remote = Engine.resolveVerifiedLoad({ remoteDoc: good, cached:null });
  const cacheState = Engine.resolveVerifiedLoad({ remoteDoc: good, stale:true, cached:null });
  const unavailable = Engine.resolveVerifiedLoad({ networkError:true, cached:null, memory:null });
  ok("remote 状态允许导出给 Grok", Engine.canExportCheckins(remote) === true);
  ok("cache 状态允许导出给 Grok", Engine.canExportCheckins(cacheState) === true);
  ok("unavailable 状态不允许导出给 Grok", Engine.canExportCheckins(unavailable) === false);
  ok("空状态也不允许导出给 Grok", Engine.canExportCheckins(null) === false);

  const sample = {
    days: {
      "2026-11-09": { fullAttendance:false, attendance:"incomplete", leave:false, tasks:{ cc:{ submitted:false, verified:null, done:false }, fit:{ value:true, done:true } } }
    },
    weeks: {
      "4": { bossDefeated:false, quest:{ submitted:false, verified:null, done:false } }
    }
  };
  const kept = Engine.protectCheckinsExportFields(JSON.parse(JSON.stringify(sample)), remote);
  eq("remote 导出不改写 fullAttendance", kept.days["2026-11-09"].fullAttendance, false);
  eq("remote 导出不改写 attendance", kept.days["2026-11-09"].attendance, "incomplete");
  eq("remote 导出不改写 tasks.cc.done", kept.days["2026-11-09"].tasks.cc.done, false);
  eq("remote 导出不改写 bossDefeated", kept.weeks["4"].bossDefeated, false);
  const keptCache = Engine.protectCheckinsExportFields(JSON.parse(JSON.stringify(sample)), cacheState);
  eq("cache 导出也不改写这些字段", keptCache.days["2026-11-09"].fullAttendance, false);
  eq("cache 导出的 bossDefeated 保持原值", keptCache.weeks["4"].bossDefeated, false);

  const guarded = Engine.protectCheckinsExportFields(JSON.parse(JSON.stringify(sample)), unavailable);
  eq("unavailable 时 fullAttendance 不得写成 false，应为 null", guarded.days["2026-11-09"].fullAttendance, null);
  eq("unavailable 时 attendance 不得写成未完成，应为 null", guarded.days["2026-11-09"].attendance, null);
  eq("unavailable 时 tasks.cc.done 不得写成 false，应为 null", guarded.days["2026-11-09"].tasks.cc.done, null);
  eq("unavailable 时 bossDefeated 不得写成 false，应为 null", guarded.weeks["4"].bossDefeated, null);
  eq("非验收字段（如日常习惯 done）保持不变", guarded.days["2026-11-09"].tasks.fit.done, true);

  const local = Engine.emptyLocal();
  local.log["2026-11-09"] = { fit:true, steps:12000 };
  const backup = Engine.makeBackupFile(local, "2026-11-28T00:00:00+08:00");
  ok("验收不可用时仍可生成备份文件", !!(backup && backup.schema===Engine.BACKUP_SCHEMA && backup.log["2026-11-09"]));
  eq("备份文件含本机打卡，不依赖验收清单", backup.log["2026-11-09"].steps, 12000);
  ok("备份校验通过", Engine.validateBackup(JSON.stringify(backup)).ok === true);
}

console.log("17. 验收不可用时周 Claude 任务与 extra 的 done 也不得写成 false");
{
  const good = fx("verified-mixed.json");
  const remote = Engine.resolveVerifiedLoad({ remoteDoc: good, cached:null });
  const cacheState = Engine.resolveVerifiedLoad({ remoteDoc: good, stale:true, cached:null });
  const unavailable = Engine.resolveVerifiedLoad({ networkError:true, cached:null, memory:null });

  const claude = (submitted, done) => ({ submitted, verified: done ? "已验收" : null, done });
  const sample = {
    days: {
      "2026-11-09": {
        fullAttendance:false, attendance:"incomplete", leave:false,
        tasks:{
          cc:{ submitted:true, verified:null, done:false },
          fit:{ value:true, done:true },
          steps:{ value:12000, done:true }
        }
      }
    },
    weeks: {
      "1": {
        quest: claude(true, false),
        git: claude(true, true),
        m_gpt: claude(false, false),
        m_gem: claude(true, false),
        m_grok: claude(false, false),
        pub:{ done:true },
        review:{ done:true },
        extra:[
          { id:"E01", title:"测试拓展甲", submitted:true, verified:null, done:false },
          { id:"E02", title:"测试拓展乙", submitted:true, verified:"已验收", done:true }
        ],
        bossDefeated:false
      },
      "4": {
        content: claude(true, true),
        quest: claude(true, false),
        git: claude(false, false),
        m_ai: claude(true, false),
        prod: claude(false, false),
        swim:{ done:true },
        review:{ done:false },
        extra:[ { id:"E03", title:"测试拓展丙", submitted:false, verified:null, done:false } ],
        bossDefeated:false
      }
    },
    wardrobe:{ owned:["l1","l2"], current:"l2" },
    totals:{ spent:300 }
  };

  // T1 unavailable
  const t1 = Engine.protectCheckinsExportFields(JSON.parse(JSON.stringify(sample)), unavailable);
  eq("T1: 第 1 周 quest.done 为 null", t1.weeks["1"].quest.done, null);
  eq("T1: 第 1 周 git.done 为 null", t1.weeks["1"].git.done, null);
  eq("T1: 第 1 周 m_gpt.done 为 null", t1.weeks["1"].m_gpt.done, null);
  eq("T1: 第 1 周 m_gem.done 为 null", t1.weeks["1"].m_gem.done, null);
  eq("T1: 第 1 周 m_grok.done 为 null", t1.weeks["1"].m_grok.done, null);
  eq("T1: 第 4 周 content.done 为 null", t1.weeks["4"].content.done, null);
  eq("T1: 第 4 周 quest.done 为 null", t1.weeks["4"].quest.done, null);
  eq("T1: 第 4 周 git.done 为 null", t1.weeks["4"].git.done, null);
  eq("T1: 第 4 周 m_ai.done 为 null", t1.weeks["4"].m_ai.done, null);
  eq("T1: 第 4 周 prod.done 为 null", t1.weeks["4"].prod.done, null);
  eq("T1: extra[0].done 为 null", t1.weeks["1"].extra[0].done, null);
  eq("T1: extra[1].done 为 null（即使原来是 true）", t1.weeks["1"].extra[1].done, null);
  eq("T1: 第 4 周 extra[0].done 为 null", t1.weeks["4"].extra[0].done, null);
  eq("T1: quest.submitted 保留原值 true", t1.weeks["1"].quest.submitted, true);
  eq("T1: m_gpt.submitted 保留原值 false", t1.weeks["1"].m_gpt.submitted, false);
  eq("T1: extra[0].submitted 保留原值 true", t1.weeks["1"].extra[0].submitted, true);
  eq("T1: 第 4 周 extra submitted 保留原值 false", t1.weeks["4"].extra[0].submitted, false);
  eq("T1: 日主任务 cc.submitted 保留原值 true", t1.days["2026-11-09"].tasks.cc.submitted, true);
  eq("T1: 非验收任务 pub.done 保留 true", t1.weeks["1"].pub.done, true);
  eq("T1: 非验收任务 review.done 保留 true", t1.weeks["1"].review.done, true);
  eq("T1: 非验收任务 swim.done 保留 true", t1.weeks["4"].swim.done, true);
  eq("T1: 非验收任务第 4 周 review.done 保留 false", t1.weeks["4"].review.done, false);
  eq("T1: 日常习惯 fit.done 保留 true", t1.days["2026-11-09"].tasks.fit.done, true);
  eq("T1: 衣橱数据不得修改", t1.wardrobe, { owned:["l1","l2"], current:"l2" });
  eq("T1: 已花金币不得修改", t1.totals.spent, 300);
  eq("T1: 请假标记不得修改", t1.days["2026-11-09"].leave, false);

  // T2 remote：通过为 true，未通过为 false，不得全部置 null
  const t2 = Engine.protectCheckinsExportFields(JSON.parse(JSON.stringify(sample)), remote);
  ok("T2: remote 仍允许导出给 Grok", Engine.canExportCheckins(remote) === true);
  eq("T2: 通过的周任务 git.done 为 true", t2.weeks["1"].git.done, true);
  eq("T2: 通过的内容关 content.done 为 true", t2.weeks["4"].content.done, true);
  eq("T2: 未通过的 quest.done 为 false", t2.weeks["1"].quest.done, false);
  eq("T2: 未通过的 m_ai.done 为 false", t2.weeks["4"].m_ai.done, false);
  eq("T2: 通过的 extra.done 为 true", t2.weeks["1"].extra[1].done, true);
  eq("T2: 未通过的 extra.done 为 false", t2.weeks["1"].extra[0].done, false);
  eq("T2: 本地周任务 review.done 仍为 true", t2.weeks["1"].review.done, true);

  // T3 cache
  const t3 = Engine.protectCheckinsExportFields(JSON.parse(JSON.stringify(sample)), cacheState);
  ok("T3: cache 仍允许导出给 Grok", Engine.canExportCheckins(cacheState) === true);
  eq("T3: 缓存来源下通过的 git.done 为 true", t3.weeks["1"].git.done, true);
  eq("T3: 缓存来源下未通过的 quest.done 为 false", t3.weeks["1"].quest.done, false);
  eq("T3: 缓存来源下通过的 extra.done 为 true", t3.weeks["1"].extra[1].done, true);
  eq("T3: 缓存来源下未通过的 extra.done 为 false", t3.weeks["1"].extra[0].done, false);
  ok("T3: 不得把所有验收字段错误置为 null", t3.weeks["1"].git.done !== null && t3.weeks["4"].content.done !== null && t3.weeks["1"].extra[1].done !== null);

  // T4 本地备份
  const local = Engine.emptyLocal();
  local.log["2026-11-09"] = { fit:true, steps:12000, diet:true, eng:true };
  local.pro = { owned:["l1","l2"], look:"l2", spent:300 };
  const backup = Engine.makeBackupFile(local, "2026-11-28T01:20:00+08:00");
  ok("T4: unavailable 时仍可备份到文件", !!(backup && backup.schema===Engine.BACKUP_SCHEMA));
  ok("T4: 备份含本机打卡", !!(backup.log["2026-11-09"] && backup.log["2026-11-09"].fit===true && backup.log["2026-11-09"].steps===12000));
  ok("T4: 备份含衣橱和已花金币", backup.pro.look==="l2" && backup.pro.owned.includes("l2") && backup.pro.spent===300);
  ok("T4: 备份校验通过", Engine.validateBackup(JSON.stringify(backup)).ok === true);
  ok("T4: 备份不依赖验收清单，不会因 unavailable 丢弃本机数据", !("verifiedAvailability" in backup) && !!backup.log["2026-11-09"]);

  // T5 导出给 Grok 的许可与安全网
  ok("T5: unavailable 仍然禁止导出给 Grok", Engine.canExportCheckins(unavailable) === false);
  ok("T5: remote 状态下导出许可仍为 true", Engine.canExportCheckins(remote) === true);
  ok("T5: cache 状态下导出许可仍为 true", Engine.canExportCheckins(cacheState) === true);
  const bypass = Engine.protectCheckinsExportFields(JSON.parse(JSON.stringify(sample)), unavailable);
  eq("T5: 即使直接保护导出对象，周验收 done 也是 null 而不是 false", bypass.weeks["1"].quest.done, null);
  eq("T5: 即使直接保护导出对象，extra.done 也是 null 而不是 false", bypass.weeks["1"].extra[0].done, null);
  eq("T5: remote 导出功能下字段保持真实 false/true", Engine.protectCheckinsExportFields(JSON.parse(JSON.stringify(sample)), remote).weeks["1"].quest.done, false);
}

if (failed) {
  console.log("\n失败 "+failed+" 项，通过 "+passed+" 项");
  for (const f of failures) console.log("  - "+f);
  process.exit(1);
} else {
  console.log("\n全部通过："+passed+" 项");
}
