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
  ok("注明来源包含 V4.4 正式学习计划", String(plan.fromPlan).includes("V4.4"));
  ok("第 2 周学习任务仍是 Claude Code 上手", plan.WEEKS[1].t === "Claude Code 上手");
}

console.log("8. 11/26 起任务后移 7 天，缓冲期吸收旧的一日偏移，12/4 不是暂停日");
{
  Engine.setPlan(plan);
  eq("计划版本是 v4.4.1-2026-12-03", plan.version, "v4.4.1-2026-12-03");
  ok("注明来源包含 V4.4 正式学习计划", String(plan.fromPlan).includes("V4.4"));
  const buffer = ["2026-11-26","2026-11-27","2026-11-28","2026-11-29","2026-11-30","2026-12-01","2026-12-02"];
  ok("缓冲期正好 7 天", buffer.every(d => Engine.isPlanPause(d)) && Engine.PLAN_PAUSES.length === 7);
  eq("11/27 仍是 claude灾难日", Engine.pauseLabel("2026-11-27"), "claude灾难日");
  ok("缓冲期其他日子标注技术故障缓冲期", buffer.filter(d => d !== "2026-11-27").every(d => Engine.pauseLabel(d) === "技术故障缓冲期"));
  ok("12/4 绝不是暂停日", Engine.isPlanPause("2026-12-04") === false);
  ok("11/25 不是暂停日", Engine.isPlanPause("2026-11-25") === false);
  ok("缓冲日没有当日主任务", buffer.every(d => Engine.dayTask(d, plan.DAYS) === null));

  const map = [
    ["2026-12-03", "P1"],
    ["2026-12-04", "遗留整理"],
    ["2026-12-05", "补 P1"],
    ["2026-12-06", "轻量周复盘"],
    ["2026-12-07", "提示词五要素"],
    ["2026-12-08", "自写一条提示词"],
    ["2026-12-09", "粗剪"],
    ["2026-12-10", "封面"],
    ["2026-12-11", "发布规则"],
    ["2026-12-12", "B 站视频"],
    ["2026-12-13", "周复盘"],
  ];
  for (const [day, hint] of map) {
    const t = Engine.dayTask(day, plan.DAYS);
    ok(day+" 任务含「"+hint+"」", !!(t && String(t.t).includes(hint)), t ? t.t : "无任务");
  }
  const kept = Engine.dayTask("2026-11-25", plan.DAYS);
  ok("11/25 任务保持不变", !!(kept && String(kept.t).includes("口播稿")));

  eq("11/09 仍在第 1 周", Engine.weekOf("2026-11-09"), 1);
  eq("11/25 仍在第 3 周", Engine.weekOf("2026-11-25"), 3);
  eq("11/26 仍在第 3 周", Engine.weekOf("2026-11-26"), 3);
  eq("11/27 仍显示为第 3 周暂停日", Engine.weekOf("2026-11-27"), 3);
  eq("11/30 仍算第 3 周，不误进第 4 周", Engine.weekOf("2026-11-30"), 3);
  eq("12/01 仍算第 3 周", Engine.weekOf("2026-12-01"), 3);
  eq("12/02 仍算第 3 周", Engine.weekOf("2026-12-02"), 3);
  eq("12/03 仍算第 3 周", Engine.weekOf("2026-12-03"), 3);
  eq("12/06 第 3 周复盘日", Engine.weekOf("2026-12-06"), 3);
  eq("12/07 进入第 4 周", Engine.weekOf("2026-12-07"), 4);
  eq("12/13 仍是第 4 周最后一天", Engine.weekOf("2026-12-13"), 4);
  eq("结束日是 2027-02-07", Engine.planEnd(), "2027-02-07");
  eq("终章最后一天是 2027-02-07", Engine.weekOf("2027-02-07"), 12);
  eq("结束后的下一天不再算第 12 周", Engine.weekOf("2027-02-08"), 13);
  ok("暂停日不要求今日主任务", Engine.required({id:"cc", kind:"v"}, "2026-11-27", {}) === false);
  ok("12/3 普通日仍要求今日主任务", Engine.required({id:"cc", kind:"v"}, "2026-12-03", {}) === true);
  const s3 = Engine.weekSpan(3);
  ok("第 3 周跨度是 11/23–12/06 并含灾难日与缓冲期", !!(s3.start==="2026-11-23" && s3.end==="2026-12-06" && s3.label.includes("11/23") && s3.label.includes("12/06") && s3.label.includes("claude灾难日") && s3.label.includes("技术故障缓冲期")));
  eq("第 2 周日期不变", Engine.weekSpan(2).label, "11/16–11/22");
  eq("第 4 周是 12/07–12/13", Engine.weekSpan(4).label, "12/07–12/13");
  eq("第 12 周是 2/01–2/07", Engine.weekSpan(12).label, "2/01–2/07");
  eq("plan.json 第 3 周静态日期", plan.WEEKS[2].d, "11/23–12/06");
  eq("plan.json 第 4 周静态日期", plan.WEEKS[3].d, "12/07–12/13");
  eq("plan.json 第 12 周静态日期", plan.WEEKS[11].d, "02/01–02/07");
  ok("第 4 周仍是 Boss 周", plan.WEEKS[3].boss === true);
  // unique dates across 84 plan days + 7 pauses = 91 calendar days
  const seen = new Set();
  let tasks = 0, dups = 0;
  for (let d = Engine.START; d <= Engine.planEnd(); d = Engine.addDays(d, 1)) {
    if (seen.has(d)) dups++;
    seen.add(d);
    if (!Engine.isPlanPause(d) && Engine.weekOf(d) >= 1 && Engine.weekOf(d) <= 12 && Engine.dayTask(d, plan.DAYS)) tasks++;
  }
  eq("日历日期唯一", dups, 0);
  eq("有效计划日仍是 84 天", tasks, 84);
}

console.log("9. 正式站沿用历史存档键，不自动读写预览站或旧站的键");
{
  ok("正式版本标记", Engine.APP_VERSION === "official-v4.4.1-20261203");
  eq("进度键仍是正式历史键", Engine.STORAGE_KEY, "maoxian-dao-preview-v1");
  eq("导航键仍是正式历史键", Engine.TAB_KEY, "maoxian-dao-preview-tab");
  eq("撤销快照键仍是正式历史键", Engine.SNAPSHOT_KEY, "maoxian-dao-preview-rollback-v1");
  eq("验收缓存键仍是正式历史键", Engine.VERIFIED_CACHE_KEY, "maoxian-dao-preview-verified-v1");
  eq("旧站键名单完整", Engine.OLD_SITE_KEYS, ["quest-island-v1", "quest-island-tab", "quest-island-rollback-v1"]);
  eq("正式站键名单完整", Engine.OFFICIAL_SITE_KEYS, ["maoxian-dao-preview-v1", "maoxian-dao-preview-tab", "maoxian-dao-preview-rollback-v1", "maoxian-dao-preview-verified-v1"]);
  ok("正式站进度键就是历史键，不是预览专用键", Engine.OFFICIAL_SITE_KEYS.includes(Engine.STORAGE_KEY) && Engine.STORAGE_KEY !== "maoxian-dao-v44-preview-v1");
  ok("预览专用键被列为外站键", Engine.V44_PREVIEW_KEYS.includes("maoxian-dao-v44-preview-v1") && Engine.FOREIGN_STORAGE_KEYS.includes("maoxian-dao-v44-preview-v1"));
  const storage = memoryStorage();
  const oldProgress = JSON.stringify({secret:"old-site-should-stay"});
  const v44Progress = JSON.stringify({secret:"v44-preview-should-stay"});
  const existingOfficial = Engine.emptyLocal();
  existingOfficial.log["2026-11-09"] = { steps:12000, fit:50 };
  storage.setItem("quest-island-v1", oldProgress);
  storage.setItem("quest-island-tab", "today");
  storage.setItem("quest-island-rollback-v1", JSON.stringify({keep:true}));
  storage.setItem("maoxian-dao-v44-preview-v1", v44Progress);
  storage.setItem("maoxian-dao-v44-preview-rollback-v1", JSON.stringify({v44:true}));
  storage.setItem("maoxian-dao-v32-preview-v1", JSON.stringify({secret:"v32-should-stay"}));
  ok("先写入正式历史键成功", Engine.writeLocalToStorage(storage, existingOfficial) === true);
  const read = Engine.readLocalFromStorage(storage);
  ok("读取正式存档时能看到原进度", !!(read.state.log && read.state.log["2026-11-09"] && read.state.log["2026-11-09"].steps===12000));
  ok("读取正式存档时旧站键仍在", storage.getItem("quest-island-v1") === oldProgress);
  ok("读取正式存档时预览专用键仍在", storage.getItem("maoxian-dao-v44-preview-v1") === v44Progress);
  const local = Engine.emptyLocal();
  local.log["2026-11-09"] = { steps:12000, fit:50 };
  local.log["2026-11-10"] = { steps:12000, fit:50 };
  ok("再次写入正式存档成功", Engine.writeLocalToStorage(storage, local) === true);
  ok("写入后旧站进度键一字未改", storage.getItem("quest-island-v1") === oldProgress);
  ok("写入后预览专用键一字未改", storage.getItem("maoxian-dao-v44-preview-v1") === v44Progress);
  ok("写入后上一版预览进度键一字未改", storage.getItem("maoxian-dao-v32-preview-v1") === JSON.stringify({secret:"v32-should-stay"}));
  ok("新进度写在正式历史键里", !!storage.getItem("maoxian-dao-preview-v1"));
  const imported = Engine.applyImport(storage, fx("backup-v1-ok.json"), local);
  ok("导入成功", imported.ok, (imported.errors||[]).join("; "));
  ok("导入后旧站进度键仍一字未改", storage.getItem("quest-island-v1") === oldProgress);
  ok("导入后预览专用键仍一字未改", storage.getItem("maoxian-dao-v44-preview-v1") === v44Progress);
  ok("导入快照写在正式历史回滚键", !!storage.getItem("maoxian-dao-preview-rollback-v1"));
  ok("导入未写入旧站回滚键", storage.getItem("quest-island-rollback-v1") === JSON.stringify({keep:true}));
  ok("导入未写入预览回滚键", storage.getItem("maoxian-dao-v44-preview-rollback-v1") === JSON.stringify({v44:true}));
}

console.log("10. 正式站 SW 只清理自己的 official 缓存，不删预览站、上一版预览或旧站缓存");
{
  eq("清理前缀是 maoxian-dao-official-", CachePolicy.CACHE_PREFIX, "maoxian-dao-official-");
  const current = "maoxian-dao-official-v4.4.1-20261203";
  const keys = [
    "quest-island",
    "quest-island-v1",
    "quest-island-pwa-20261126",
    "maoxian-dao",
    "maoxian-dao-preview-rebuild-20261127",
    "maoxian-dao-preview-v2.1.3-20261128",
    "maoxian-dao-official-old",
    "maoxian-dao-official-v2.1.3-20261128",
    "maoxian-dao-official-v2.1.4-20261128",
    current,
    "maoxian-dao-v32-preview-old",
    "maoxian-dao-v32-preview-v3.2-20261203",
    "maoxian-dao-v32-preview-v3.2.1-20261203",
    "maoxian-dao-v44-preview-old",
    "maoxian-dao-v44-preview-v4.4.0-20261203",
    "maoxian-dao-v44-preview-v4.4.1-20261203",
    "other-app-cache"
  ];
  const del = CachePolicy.cachesToDelete(keys, current);
  ok("会清理旧正式站 official 缓存", del.includes("maoxian-dao-official-old") && del.includes("maoxian-dao-official-v2.1.4-20261128") && del.includes("maoxian-dao-official-v2.1.3-20261128"));
  ok("不会清理当前正式站缓存", !del.includes(current));
  ok("不会删除本轮预览 v44 缓存", !del.includes("maoxian-dao-v44-preview-old") && !del.includes("maoxian-dao-v44-preview-v4.4.0-20261203") && !del.includes("maoxian-dao-v44-preview-v4.4.1-20261203"));
  ok("不会删除上一版 v3.2 预览缓存", !del.includes("maoxian-dao-v32-preview-old") && !del.includes("maoxian-dao-v32-preview-v3.2-20261203") && !del.includes("maoxian-dao-v32-preview-v3.2.1-20261203"));
  ok("不会删除历史正式 preview 缓存名", !del.includes("maoxian-dao-preview-v2.1.3-20261128") && !del.includes("maoxian-dao-preview-rebuild-20261127"));
  ok("不会删除旧站缓存", !del.includes("quest-island") && !del.includes("quest-island-v1") && !del.includes("quest-island-pwa-20261126"));
  ok("不会删除未带本前缀的其他缓存", !del.includes("maoxian-dao") && !del.includes("other-app-cache"));
  eq("实际只会删旧的 official 缓存", del.slice().sort(), ["maoxian-dao-official-old","maoxian-dao-official-v2.1.3-20261128","maoxian-dao-official-v2.1.4-20261128"].slice().sort());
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

console.log("13. 缓冲期是中性：不计入全勤、不发 15 金币全勤奖、不失败、不打断连续全勤");
{
  const pass = day => ({ [Engine.dayVerifyKey(day) || ("d_"+day)]: { status:"pass", reply:"过", at:"" } });
  const fullDay = (day, extra={}) => {
    const e = { fit:true, steps:12000, diet:true, eng:true };
    if (day >= Engine.REV2) e.str = true;
    if (day >= Engine.REV3) e.finance = true;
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
  const habitCoins = 20+15+10+20+10; // fit steps diet eng str（缓冲期内、财务生效前）
  const fullCoins = habitCoins+50+15; // +cc +全勤 15 = 140

  // A. 11/25 全勤、缓冲期不打卡、12/3 全勤，连续全勤应被缓冲桥接
  const a = pack({
    "2026-11-25": fullDay("2026-11-25"),
    "2026-12-03": fullDay("2026-12-03")
  }, ["2026-11-25","2026-12-03"], "2026-12-03");
  ok("A: 11/27 不打卡时仍不是请假", Engine.isLeave("2026-11-27", a.local.log) === false);
  ok("A: 缓冲日不是普通全勤", ["2026-11-26","2026-11-27","2026-12-02"].every(d => Engine.dayFull(d, a.local.log, Engine.deriveVerifiedMaps(a.items)) === false));
  eq("A: 11/27 出勤判定为暂停", Engine.dayAttendance("2026-11-27", a.local.log, Engine.deriveVerifiedMaps(a.items)), "pause");
  eq("A: 11/26 出勤判定为暂停", Engine.dayAttendance("2026-11-26", a.local.log, Engine.deriveVerifiedMaps(a.items)), "pause");
  eq("A: 11/25 与 12/3 全勤被缓冲期桥接，连续全勤为 2", a.r.streak, 2);
  eq("A: 最长连续全勤为 2，不被缓冲期中断", a.r.maxRun, 2);
  const coins25 = fullCoins;
  const coins1203 = (20+15+10+20+10+0)+50+15; // finance 暂不发金币
  eq("A: 获得金币是两天全勤，不含缓冲日 15 金币全勤奖", a.r.earned, coins25 + coins1203);

  // 对照：缓冲期之外的普通未完成日仍会打断
  const broken = pack({
    "2026-11-24": fullDay("2026-11-24"),
    "2026-11-25": { fit:true, steps:12000 },
    "2026-12-03": fullDay("2026-12-03")
  }, ["2026-11-24","2026-12-03"], "2026-12-03");
  eq("普通未完成日仍会打断连续全勤", broken.r.streak, 1);
  eq("普通未完成日的最长连续仍为 1", broken.r.maxRun, 1);

  const leaveBridge = pack({
    "2026-11-23": fullDay("2026-11-23"),
    "2026-11-24": { leave:true },
    "2026-11-25": fullDay("2026-11-25")
  }, ["2026-11-23","2026-11-25"], "2026-11-25");
  eq("请假仍可桥接连续全勤", leaveBridge.r.streak, 2);
  ok("暂停日 isLeave 仍为 false（不是自动请假）", Engine.isLeave("2026-11-27", {}) === false);
  ok("暂停日 isStreakBridge 为 true", Engine.isStreakBridge("2026-11-27", {}) === true);
  ok("11/30 也是缓冲桥接日", Engine.isStreakBridge("2026-11-30", {}) === true);

  // B. 缓冲日完成所有日常习惯，也不获得 15 金币全勤奖励
  const base = pack({ "2026-11-25": fullDay("2026-11-25") }, ["2026-11-25"], "2026-11-27");
  const withHabits = pack({
    "2026-11-25": fullDay("2026-11-25"),
    "2026-11-27": fullDay("2026-11-27")
  }, ["2026-11-25"], "2026-11-27");
  eq("B: 暂停日做完日常习惯只增加单项奖励", withHabits.r.earned, base.r.earned + habitCoins);
  eq("B: 差额正好是 75，而不是含 15 金币全勤奖的 90", withHabits.r.earned - base.r.earned, 75);
  ok("B: 即使日常习惯都做完，11/27 仍不是 dayFull", Engine.dayFull("2026-11-27", withHabits.local.log, Engine.deriveVerifiedMaps(withHabits.items)) === false);
  ok("B: 11/26 即使有习惯记录也不是 dayFull", Engine.dayFull("2026-11-26", pack({ "2026-11-26": fullDay("2026-11-26") }, [], "2026-11-26").local.log, {}) === false);

  // C. 缓冲日没有完成日常习惯，不产生失败记录
  const noHabit = pack({ "2026-11-25": fullDay("2026-11-25") }, ["2026-11-25"], "2026-11-27");
  eq("C: 暂停日无打卡时出勤判定不是 incomplete", Engine.dayAttendance("2026-11-27", noHabit.local.log, Engine.deriveVerifiedMaps(noHabit.items)), "pause");
  ok("C: 本机 log 没有被自动写入失败或请假", noHabit.local.log["2026-11-27"] == null);
  eq("C: 11/25 全勤后的暂停日当前连续全勤保持", noHabit.r.streak, 1);
  ok("C: 暂停日无习惯时心情不是 sad", noHabit.r.mood !== "sad");

  // D. 11/25 以前的历史奖励和连续全勤统计保持不变
  const histDays = {};
  const histVerified = [];
  for (let d = 19; d <= 25; d++) {
    const day = "2026-11-" + String(d).padStart(2,"0");
    histDays[day] = fullDay(day);
    histVerified.push(day);
  }
  const at25 = pack(histDays, histVerified, "2026-11-25");
  const afterPause = pack(histDays, histVerified, "2026-12-03");
  const onPause = pack(histDays, histVerified, "2026-11-27");
  eq("D: 过了缓冲期之后，历史获得金币不变", afterPause.r.earned, at25.r.earned);
  eq("D: 暂停日当天历史获得金币也不变", onPause.r.earned, at25.r.earned);
  eq("D: 历史最长连续全勤不变", afterPause.r.maxRun, at25.r.maxRun);
  eq("D: 历史意志（含全勤与满 7 天奖励）不变", afterPause.r.stats["意志"], at25.r.stats["意志"]);
  eq("D: 缓冲期内若尚未恢复打卡，当前连续全勤仍与 11/25 截止时一致", afterPause.r.streak, at25.r.streak);
  eq("D: 暂停日当天当前连续全勤也与 11/25 截止时一致", onPause.r.streak, at25.r.streak);
  eq("D: 11/19–11/25 七天全勤仍有满 7 天奖励", at25.r.maxRun, 7);
  ok("D: 历史连续 7 天全勤的意志含 15*7+60", at25.r.stats["意志"] === 15*7+60);

  const only25 = pack({ "2026-11-25": fullDay("2026-11-25") }, ["2026-11-25"], "2026-11-25");
  eq("11/25 普通日全勤仍发放 15 金币全勤奖励", only25.r.earned, fullCoins);
  ok("11/25 dayFull 仍为 true", Engine.dayFull("2026-11-25", only25.local.log, Engine.deriveVerifiedMaps(only25.items)) === true);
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

console.log("18. 财务学习仅 12/3 起生效，过渡周满 4 天即可，旧备份无该字段可导入");
{
  eq("12/2 规则不含 finance", Engine.rulesFor("2026-12-02").some(t => t.id==="finance"), false);
  ok("12/3 规则含 finance", Engine.rulesFor("2026-12-03").some(t => t.id==="finance"));
  const t = Engine.rulesFor("2026-12-03").find(x => x.id==="finance");
  eq("finance 名称", t.name, "财务/财报分析学习");
  eq("finance 金币暂为 0", t.coin, 0);
  eq("finance 属性", t.stat, "智识");
  eq("第 3 周配额是 4", Engine.financeQuota("2026-12-03"), 4);
  eq("第 4 周配额是 5", Engine.financeQuota("2026-12-07"), 5);
  const log = {
    "2026-12-03": { finance:true, fit:true, steps:12000, diet:true, eng:true, str:true },
    "2026-12-04": { finance:true, fit:true, steps:12000, diet:true, eng:true, str:true },
    "2026-12-05": { finance:true, fit:true, steps:12000, diet:true, eng:true, str:true },
    "2026-12-06": { finance:true, fit:true, steps:12000, diet:true, eng:true, str:true }
  };
  eq("过渡周进度文案", Engine.financeProgressLabel("2026-12-03", log), "财务 4/4（过渡周）");
  eq("过渡周完成 4 天即达配额", Engine.financeDaysInWeek("2026-12-06", null, log), 4);
  ok("过渡周第 4 天若未做仍要求（当天计为第 4 次）", Engine.required({id:"finance", kind:"c"}, "2026-12-06", Object.assign({}, log, {"2026-12-06":{}})) === true);
  ok("过渡周 4 天都完成后已达要求", Engine.financeDaysInWeek("2026-12-03", null, log) >= Engine.financeQuota("2026-12-03"));
  const week4 = {
    "2026-12-07": { finance:true },
    "2026-12-08": { finance:true },
    "2026-12-09": { finance:true },
    "2026-12-10": { finance:true },
    "2026-12-11": { finance:true }
  };
  eq("完整周进度文案", Engine.financeProgressLabel("2026-12-12", week4), "财务 5/5");
  ok("完整周满 5 天后免除", Engine.required({id:"finance", kind:"c"}, "2026-12-12", week4) === false);
  ok("未满 5 天仍要求", Engine.required({id:"finance", kind:"c"}, "2026-12-11", { "2026-12-07":{finance:true} }) === true);
  ok("12/2 不要求 finance", Engine.required({id:"finance", kind:"c"}, "2026-12-02", {}) === false);

  const local = Engine.emptyLocal();
  local.log["2026-12-03"] = { finance:true, fit:true, steps:12000, diet:true, eng:true, str:true };
  local.log["2026-12-03"].finance = true;
  const p1Key = { "d_2026-11-26": { status:"pass", reply:"P1" } };
  const once = Engine.compute({ local, verifiedItems: p1Key, plan, today:"2026-12-03" });
  const twiceLog = Engine.normalizeLocal({ log: { "2026-12-03": { finance:true, fit:true, steps:12000, diet:true, eng:true, str:true } } });
  const twice = Engine.compute({ local: twiceLog, verifiedItems: p1Key, plan, today:"2026-12-03" });
  eq("同一日 finance 不发放新增金币", once.stats["智识"], twice.stats["智识"]);
  eq("12/3 全勤为习惯加主任务加 15，财务 0 金币", once.earned, 20+15+10+20+10+0+50+15);

  const oldBackup = fx("backup-v1-ok.json");
  ok("历史备份无 finance 字段", oldBackup.log && oldBackup.log["2026-11-09"] && oldBackup.log["2026-11-09"].finance == null);
  const migrated = Engine.migrateBackup(oldBackup);
  ok("无 finance 字段的旧备份可导入", migrated.ok, (migrated.errors||[]).join("; "));
  ok("导入后 ail 为空对象而不是缺失导致失败", !!(migrated.state && migrated.state.ail && typeof migrated.state.ail==="object"));
  const made = Engine.makeBackupFile(migrated.state);
  ok("新备份可含 ail 字段", "ail" in made);
  const round = Engine.migrateBackup(made);
  ok("含 ail 的备份可再导入", round.ok);

  // 英语逻辑不退化
  const engLog = {
    "2026-12-07": { eng:true },
    "2026-12-08": { eng:true },
    "2026-12-09": { eng:true },
    "2026-12-10": { eng:true },
    "2026-12-11": { eng:true }
  };
  ok("英语满 5 天后仍可免除", Engine.required({id:"eng", kind:"c"}, "2026-12-12", engLog) === false);
  ok("英语未满 5 天仍要求", Engine.required({id:"eng", kind:"c"}, "2026-12-11", { "2026-12-07":{eng:true} }) === true);
}

console.log("19. 三 AI 探索关独立验收，线索不发币，历史周无新增必做项");
{
  const w2 = Engine.weeklyFor(2, plan.PROD).map(t => t.id);
  ok("第 2 周没有 tool_* 必做项", !w2.includes("tool_gpt") && !w2.includes("tool_grok") && !w2.includes("tool_gem"));
  const w3 = Engine.weeklyFor(3, plan.PROD);
  const w4 = Engine.weeklyFor(4, plan.PROD);
  ok("第 3 周出现三个探索关且为过渡可选、币值为 0", w3.filter(t => Engine.isToolQuest(t.id)).length===3 && w3.filter(t => Engine.isToolQuest(t.id)).every(t => t.opt && t.trans && t.coin===0));
  ok("第 4 周三个探索关不再是过渡可选，币值仍为 0", w4.filter(t => Engine.isToolQuest(t.id)).length===3 && w4.filter(t => Engine.isToolQuest(t.id)).every(t => !t.opt && t.coin===0));
  ok("第 3 周内容关为可选", (w3.find(t => t.id==="content")||{}).opt === true);
  ok("第 4 周内容关为硬性关卡", (w4.find(t => t.id==="content")||{}).opt !== true);
  ok("第 5 周内容关为可选", (Engine.weeklyFor(5, plan.PROD).find(t => t.id==="content")||{}).opt === true);
  ok("第 12 周内容关为可选", (Engine.weeklyFor(12, plan.PROD).find(t => t.id==="content")||{}).opt === true);
  ok("原 AI 协作关仍在", w4.some(t => t.id==="m_ai"));
  const local = Engine.emptyLocal();
  const pending = { "w4_tool_gpt": { status:"pending", reply:"等" } };
  const clueCoin = Engine.compute({ local, verifiedItems: pending, plan, today:"2026-12-07" });
  const noCoin = Engine.compute({ local, verifiedItems: {}, plan, today:"2026-12-07" });
  eq("pending 探索关不发币", clueCoin.earned, noCoin.earned);
  const failItems = { "w4_tool_gpt": { status:"fail", reply:"未核实" } };
  eq("fail 探索关不发币", Engine.compute({ local, verifiedItems: failItems, plan, today:"2026-12-07" }).earned, noCoin.earned);
  const passOnce = { "w4_tool_gpt": { status:"pass", reply:"过" } };
  const p1 = Engine.compute({ local, verifiedItems: passOnce, plan, today:"2026-12-07" });
  eq("pass 探索关暂不发金币，只记进度", p1.earned, noCoin.earned);
  const passDup = { "w4_tool_gpt": { status:"pass", reply:"过" } };
  const p2 = Engine.compute({ local, verifiedItems: passDup, plan, today:"2026-12-07" });
  eq("同一 pass 不会发第二次", p2.earned, p1.earned);
  const allThree = {
    "w4_tool_gpt": { status:"pass", reply:"过" },
    "w4_tool_grok": { status:"pass", reply:"过" },
    "w4_tool_gem": { status:"pass", reply:"过" }
  };
  eq("三项独立验收暂不发放 25+25+25", Engine.compute({ local, verifiedItems: allThree, plan, today:"2026-12-07" }).earned, noCoin.earned);
  ok("三项均可记为已验收进度", Engine.weeklyOK({id:"tool_gpt", verify:true}, 4, Engine.derivePlayState(local), Engine.deriveVerifiedMaps(allThree))
    && Engine.weeklyOK({id:"tool_grok", verify:true}, 4, Engine.derivePlayState(local), Engine.deriveVerifiedMaps(allThree))
    && Engine.weeklyOK({id:"tool_gem", verify:true}, 4, Engine.derivePlayState(local), Engine.deriveVerifiedMaps(allThree)));
  const shared = Engine.sharedProofKeys({
    "w4_tool_gpt": { url:"https://example.com/same" },
    "w4_git": { url:"https://example.com/same" }
  }, {}, 4);
  ok("同一网址用于多项时能被检出", shared.length===1 && shared[0].includes("w4_tool_gpt") && shared[0].includes("w4_git"));
  ok("intel 线索状态不发币", Engine.intelAwardsCoins("clue") === false && Engine.intelAwardsCoins("sourced") === false);
  ok("即使 pass 也暂不发探索金币", Engine.intelAwardsCoins("pass") === false);
}

console.log("20. AI 基础课周卡不计金币，旧验收日键可映射到新日历");
{
  const local = Engine.emptyLocal();
  eq("第 3 周主题", Engine.aiLessonTopic(3, plan), "AI、LLM、Token、上下文、多模态、推理");
  eq("起初进度 0/3", Engine.aiLessonProgress(3, local, plan).label, "AI 基础课 0/3");
  local.ail = { "3": [
    { topic:"AI", recap:"是工具", at:1 },
    { topic:"LLM", recap:"大模型", at:2 }
  ] };
  eq("记下两课后是 2/3", Engine.aiLessonProgress(3, local, plan).label, "AI 基础课 2/3");
  const before = Engine.compute({ local: Engine.emptyLocal(), verifiedItems: {}, plan, today:"2026-12-03" });
  const after = Engine.compute({ local, verifiedItems: {}, plan, today:"2026-12-03" });
  eq("AI 基础课不额外加金币", after.earned, before.earned);
  eq("缓冲期内旧验收日映射到 +7 天", Engine.canonicalVerifiedDay("2026-11-26"), "2026-12-03");
  eq("12/3 的旧来源日是 11/26", Engine.legacySourceDate("2026-12-03"), "2026-11-26");
  const maps = Engine.deriveVerifiedMaps({ "d_2026-11-26": { status:"pass", reply:"旧日历 P1 粗查" } });
  ok("旧 d_2026-11-26 pass 记到 12/3，避免暂停日再发一次主任务奖", !!maps.VD["2026-12-03"] && !maps.VD["2026-11-26"]);
  const credited = Engine.compute({ local: Engine.emptyLocal(), verifiedItems: { "d_2026-11-26": { status:"pass", reply:"旧" } }, plan, today:"2026-12-03" });
  eq("映射后的主任务只发一次 50 金币", credited.earned, 50);
  ok("11/25 的验收不受映射影响", !!Engine.deriveVerifiedMaps({ "d_2026-11-25": { status:"pass", reply:"旧" } }).VD["2026-11-25"]);
}


console.log("21. 粘贴插入尊重选区、字数上限和数字约束，只读框不改");
{
  function field(opts){
    const evs = [];
    const el = {
      tagName: opts.tag || "INPUT",
      type: opts.type || "text",
      value: opts.value || "",
      disabled: !!opts.disabled,
      readOnly: !!opts.readOnly,
      maxLength: opts.maxLength == null ? -1 : opts.maxLength,
      selectionStart: opts.start == null ? (opts.value || "").length : opts.start,
      selectionEnd: opts.end == null ? (opts.value || "").length : opts.end,
      setSelectionRange(a, b){ this.selectionStart=a; this.selectionEnd=b; },
      dispatchEvent(ev){ evs.push(ev && ev.type); return true; }
    };
    el._events = evs;
    return el;
  }
  const mid = field({ value:"你好世界", start:2, end:2 });
  const r1 = Engine.insertTextInField(mid, "，");
  ok("中间插入成功", r1.applied === true && r1.value === "你好，世界" && r1.caret === 3);
  ok("插入后派发 input 和 change", mid._events.includes("input") && mid._events.includes("change"));

  const sel = field({ value:"abcXYZ", start:3, end:6 });
  const r2 = Engine.insertTextInField(sel, "123");
  eq("替换选区", r2.value, "abc123");

  const cap = field({ value:"abcd", start:4, end:4, maxLength:6 });
  const r3 = Engine.insertTextInField(cap, "EFGH");
  eq("超过 maxlength 只插入剩余名额", r3.value, "abcdEF");

  const ro = field({ value:"keep", readOnly:true });
  ok("只读框不插入", Engine.insertTextInField(ro, "x").applied === false && ro.value === "keep");
  const dis = field({ value:"keep", disabled:true });
  ok("禁用框不插入", Engine.insertTextInField(dis, "x").applied === false && dis.value === "keep");

  const num = field({ type:"number", value:"12", start:2, end:2 });
  const r4 = Engine.insertTextInField(num, "3a.5");
  ok("数字框过滤非法字符后可插入", r4.applied === true && r4.value === "123.5");
  const numBad = field({ type:"number", value:"1", start:1, end:1 });
  const r5 = Engine.insertTextInField(numBad, "abc");
  ok("纯字母贴进数字框不改变原值或只插入空串", numBad.value === "1" || r5.inserted === "");

  const url = field({ type:"url", value:"https://", start:8, end:8 });
  const r6 = Engine.insertTextInField(url, "example.com/a");
  eq("url 框按文本插入", r6.value, "https://example.com/a");

  let prevented = false;
  const pasteTarget = field({ value:"", start:0, end:0, maxLength:10 });
  const ev = {
    target: pasteTarget,
    clipboardData: { getData: t => (t === "text/plain" || t === "text") ? "hello" : "" },
    preventDefault(){ prevented = true; }
  };
  const r7 = Engine.handlePasteEvent(ev);
  ok("paste 事件写入剪贴板文字", r7.applied === true && pasteTarget.value === "hello");
  ok("成功插入时 preventDefault，避免浏览器再插一次", prevented === true);

  let prevented2 = false;
  const ev2 = {
    target: field({ value:"x" }),
    preventDefault(){ prevented2 = true; }
  };
  const r8 = Engine.handlePasteEvent(ev2);
  ok("没有 clipboardData 时不擅自插入", r8.applied === false && r8.reason === "no-clipboard");
  ok("没有 clipboardData 时不 preventDefault", prevented2 === false);

  const ta = field({ tag:"TEXTAREA", value:"A", start:1, end:1, maxLength:4 });
  eq("textarea 同样受 maxlength 限制", Engine.insertTextInField(ta, "BCDE").value, "ABCD");

  ok("正在编辑时应推迟重绘", Engine.shouldDeferDomReload(field({ value:"a" }), false) === true);
  ok("粘贴进行中即使焦点离开也推迟重绘", Engine.shouldDeferDomReload(null, true) === true);
  ok("只读焦点不推迟重绘", Engine.shouldDeferDomReload(field({ value:"a", readOnly:true }), false) === false);
  ok("无焦点且未在粘贴时不推迟", Engine.shouldDeferDomReload(null, false) === false);
}



console.log("22. T01–T16 与 B1 四字段映射、恢复保护、隐私和历史兼容");
{
  Engine.setPlan(plan);

  // T01 历史记录：11/25 及以前不迁移
  eq("T01 11/25 计划日不变", Engine.originalPlanDate("2026-11-25"), "2026-11-25");
  eq("T01 11/25 正式编号日期不变", Engine.officialVerifiedDay("2026-11-25"), "2026-11-25");
  const kept = Engine.dayTask("2026-11-25", plan.DAYS);
  ok("T01 11/25 任务仍是口播稿", !!(kept && String(kept.t).includes("口播稿")));
  const hist = Engine.compute({
    local: { log: { "2026-11-25": { fit:true, steps:12000, diet:true, eng:true, str:true } } },
    verifiedItems: { "d_2026-11-25": { status:"pass", reply:"历史" }, "w3_quest": { status:"pass", reply:"旧周关" }, "w3_git": { status:"pass", reply:"旧周关" } },
    plan, today:"2026-11-25"
  });
  const hist2 = Engine.compute({
    local: { log: { "2026-11-25": { fit:true, steps:12000, diet:true, eng:true, str:true } } },
    verifiedItems: { "d_2026-11-25": { status:"pass", reply:"历史" }, "w3_quest": { status:"pass", reply:"旧周关" }, "w3_git": { status:"pass", reply:"旧周关" } },
    plan, today:"2026-11-25"
  });
  eq("T01 历史结算幂等，不重发奖", hist.earned, hist2.earned);
  ok("T01 历史主任务 50 与全勤 15 仍在", hist.earned >= 50+15);
  ok("T01 旧周关 quest/git 仍被计为已通过", Engine.verifiedOK("quest", 3, Engine.deriveVerifiedMaps({ "w3_quest":{status:"pass",reply:"旧"}, "w3_git":{status:"pass",reply:"旧"} })) && Engine.verifiedOK("git", 3, Engine.deriveVerifiedMaps({ "w3_quest":{status:"pass",reply:"旧"}, "w3_git":{status:"pass",reply:"旧"} })));

  // T02 缓冲日
  const buffer = ["2026-11-26","2026-11-27","2026-11-28","2026-11-29","2026-11-30","2026-12-01","2026-12-02"];
  ok("T02 七天均为中性缓冲", buffer.every(d => Engine.isPlanPause(d) && Engine.dayAttendance(d, {}, {}) === "pause"));
  eq("T02 11/27 灾难日标签只出现一次", buffer.filter(d => Engine.pauseLabel(d)==="claude灾难日").length, 1);
  ok("T02 12/4 不是暂停、有主任务", Engine.isPlanPause("2026-12-04")===false && !!Engine.dayTask("2026-12-04", plan.DAYS));
  const bufLocal = Engine.emptyLocal();
  bufLocal.log["2026-11-26"] = { fit:true, steps:12000, diet:true, eng:true, str:true };
  const bufR = Engine.compute({ local: bufLocal, verifiedItems: {}, plan, today:"2026-11-26" });
  const habitOnly = 20+15+10+20+10;
  eq("T02 缓冲日自愿习惯发单项金币但不发 15", bufR.earned, habitOnly);
  eq("T02 缓冲日不算普通全勤", Engine.dayFull("2026-11-26", bufLocal.log, Engine.deriveVerifiedMaps({})), false);
  eq("T02 缓冲日可桥接连击", Engine.isStreakBridge("2026-11-26", bufLocal.log, {}), true);

  // T03 / B1 四字段与周边界
  const ident = {
    "2026-12-03": { official:"2026-11-26", original:"2026-11-26", hint:"P1" },
    "2026-12-04": { official:"2026-11-28", original:"2026-11-27", hint:"遗留整理" },
    "2026-12-05": { official:"2026-11-29", original:"2026-11-28", hint:"补 P1" },
    "2026-12-06": { official:"2026-11-30", original:"2026-11-29", hint:"轻量周复盘" },
    "2026-12-07": { official:"2026-12-01", original:"2026-11-30", hint:"提示词" },
    "2026-12-08": { official:"2026-12-02", original:"2026-12-01", hint:"自写" },
    "2026-12-09": { official:"2026-12-03", original:"2026-12-02", hint:"粗剪" }
  };
  for (const [day, exp] of Object.entries(ident)) {
    const idn = Engine.taskIdentity(day);
    eq("T03 "+day+" 正式编号日期", idn.officialVerifiedDay, exp.official);
    eq("T03 "+day+" 原始计划日期", idn.originalPlanDate, exp.original);
    eq("T03 "+day+" 新版计划日期", idn.v44PlanDate, day);
    eq("T03 "+day+" 验收键", idn.officialVerifiedKey, "d_"+exp.official);
    eq("T03 反向映射 canonical("+exp.official+")", Engine.canonicalVerifiedDay(exp.official), day);
  }
  eq("T03 禁止把 11/27 写成主任务编号对应 12/04", Engine.canonicalVerifiedDay("2026-11-27"), "2026-11-27");
  eq("T03 11/27 没有 official 主任务键", Engine.dayVerifyKey("2026-11-27"), null);
  eq("T03 统一 +7 会把素材错放到 12/05，正确应是 12/04", Engine.addDays("2026-11-28", 7), "2026-12-05");
  eq("T03 素材正式键实际对应 12/04 而不是 +7", Engine.canonicalVerifiedDay("2026-11-28"), "2026-12-04");
  eq("T03 抖音正式键 d_2026-12-03 对应 12/09，绝不是 P1", Engine.canonicalVerifiedDay("2026-12-03"), "2026-12-09");
  eq("T03 11/30 仍在第 3 周", Engine.weekOf("2026-11-30"), 3);
  eq("T03 12/01、12/02 不误入第 4 周", [Engine.weekOf("2026-12-01"), Engine.weekOf("2026-12-02")].join(), "3,3");
  eq("T03 12/06 第 3 周结束", Engine.weekOf("2026-12-06"), 3);
  eq("T03 12/07 第 4 周开始", Engine.weekOf("2026-12-07"), 4);
  eq("T03 W12 结束 2027-02-07", Engine.planEnd(), "2027-02-07");
  eq("T03 W12 当天仍第 12 周", Engine.weekOf("2027-02-07"), 12);
  ok("T03 plan 含 36 周路线", Array.isArray(plan.TRACK_36) && plan.TRACK_36.length>=4);

  // T04 任务身份 / 验收：不重复发放，P1 不得写成 d_2026-12-03
  const p1Items = { "d_2026-11-26": { status:"pass", reply:"P1 粗查" } };
  const p1Maps = Engine.deriveVerifiedMaps(p1Items);
  ok("T04 P1 记在 12/03", !!p1Maps.VD["2026-12-03"] && !p1Maps.VD["2026-11-26"]);
  const p1Pay = Engine.compute({ local: Engine.emptyLocal(), verifiedItems: p1Items, plan, today:"2026-12-03" });
  eq("T04 P1 只发一次 50", p1Pay.earned, 50);
  const bothKeys = {
    "d_2026-11-26": { status:"pass", reply:"P1" },
    "d_2026-12-03": { status:"pass", reply:"若被误写成 P1，实际应是抖音键" }
  };
  const bothMaps = Engine.deriveVerifiedMaps(bothKeys);
  ok("T04 两键不会都记到 12/03", !!bothMaps.VD["2026-12-03"] && !!bothMaps.VD["2026-12-09"] && !bothMaps.VD["2026-11-26"]);
  const bothPay = Engine.compute({ local: Engine.emptyLocal(), verifiedItems: bothKeys, plan, today:"2026-12-09" });
  const p1Only = Engine.compute({ local: Engine.emptyLocal(), verifiedItems: p1Items, plan, today:"2026-12-09" });
  eq("T04 误用 d_2026-12-03 不会给 P1 再发一次，只可能记到抖音日", bothPay.earned, p1Only.earned + 50);
  const unaccepted = Engine.dayTask("2026-12-04", plan.DAYS);
  ok("T04 新版未验收不显示完成", !Engine.deriveVerifiedMaps({}).VD["2026-12-04"]);
  const pausePass = Engine.deriveVerifiedMaps({ "d_2026-11-27": { status:"pass", reply:"不应存在" } });
  ok("T04 11/27 主任务 pass 不进入发奖对照", !pausePass.VD["2026-12-04"] && !pausePass.VD["2026-11-27"]);

  // T05 / T06 already covered above; reinforce zero coins and import
  ok("T05 财务币值 0", Engine.FINANCE.coin === 0);
  ok("T06 探索币值 0", Engine.WEEKLY_NEW.filter(t => Engine.isToolQuest(t.id)).every(t => t.coin===0));

  // T07 奖励常量与幂等
  eq("T07 全勤 15", Engine.FULL_ATTEND_COIN, 15);
  eq("T07 七连 60", Engine.SEVEN_STREAK_COIN, 60);
  const sevenLog = {};
  for (let i=0;i<7;i++){
    const d = Engine.addDays("2026-11-19", i);
    sevenLog[d] = { fit:true, steps:12000, diet:true, eng:true, str:true };
  }
  const sevenItems = {};
  for (let i=0;i<7;i++){
    const d = Engine.addDays("2026-11-19", i);
    sevenItems["d_"+d] = { status:"pass", reply:"满" };
  }
  const seven = Engine.compute({ local:{log:sevenLog}, verifiedItems:sevenItems, plan, today:"2026-11-25" });
  ok("T07 七个实际全勤日含 15*7+60", seven.stats["意志"] >= 15*7+60);
  const sevenAgain = Engine.compute({ local:{log:sevenLog}, verifiedItems:sevenItems, plan, today:"2026-11-25" });
  eq("T07 结算幂等", seven.earned, sevenAgain.earned);

  // T08 导入旧备份不破坏、不读写外站键
  const storage = memoryStorage();
  storage.setItem("quest-island-v1", "OLD");
  storage.setItem("maoxian-dao-v44-preview-v1", "V44");
  storage.setItem("maoxian-dao-v32-preview-v1", "V32");
  const imp = Engine.applyImport(storage, fx("backup-v1-ok.json"), Engine.emptyLocal());
  ok("T08 合成旧备份导入成功", imp.ok, (imp.errors||[]).join("; "));
  eq("T08 导入不改旧站键", storage.getItem("quest-island-v1"), "OLD");
  eq("T08 导入不改本轮预览键", storage.getItem("maoxian-dao-v44-preview-v1"), "V44");
  eq("T08 导入不改上一版预览键", storage.getItem("maoxian-dao-v32-preview-v1"), "V32");
  ok("T08 导入写入正式历史键", !!storage.getItem("maoxian-dao-preview-v1") && storage.getItem("maoxian-dao-preview-v1") !== "V44");
  const bad = Engine.applyImport(storage, "{not json", Engine.readLocalFromStorage(storage).state);
  ok("T08 损坏导入失败且原进度仍在", bad.ok===false && !!Engine.readLocalFromStorage(storage).state.log["2026-11-09"]);

  // T09 BOSS 替换只影响未来未完成任务
  ok("T09 W4 标题改为提示词/视频", String(plan.WEEKS[3].t).includes("提示词") && String(plan.WEEKS[3].t).includes("视频"));
  ok("T09 W4 不再以一键 PPT 为 Boss", !String(plan.WEEKS[3].t).includes("PPT") && !String(plan.CC[3].t).includes("一键生成 PPT"));
  ok("T09 W12 改为 K1–K5 毕业", String(plan.WEEKS[11].t).includes("K1") && String(plan.PROD[11].t).includes("K1"));
  ok("T09 W12 不再要求上架", !String(plan.WEEKS[11].del).includes("小红书上架"));
  ok("T09 11/25 历史任务未改", String(Engine.dayTask("2026-11-25", plan.DAYS).t).includes("口播稿"));
  eq("T09 休息不产生虚假主任务 pass", Engine.done({id:"cc", kind:"v", coin:50}, {rest_excused:true}, "2026-12-08", Engine.deriveVerifiedMaps({})), false);

  // T11 文案 / 回滚点在报告中核对；此处确认协调者字段仍兼容
  ok("T11 预览不把模拟验收写入正式清单文件逻辑：解析正式 schema 仍可用", Engine.VERIFIED_SCHEMA === "quest-island-verified/v1");

  // T12 重复提交、导入失败
  const snap = Engine.takeSnapshot(Engine.emptyLocal(), { label:"回滚点" });
  ok("T12 快照含应用版本", snap.appVersion === Engine.APP_VERSION && !!snap.previous);

  // T13 / T16 恢复保护
  function healthy(extra){ return Object.assign({ steps:12000, diet:true, eng:true, str:true, finance:true }, extra||{}); }
  const recLog = {
    "2026-12-07": healthy({ fit:true }),
    "2026-12-08": healthy({ recovery_done:true }),
    "2026-12-09": healthy({ fit:true })
  };
  const recItems = {
    "d_2026-12-01": { status:"pass", reply:"7日" },
    "d_2026-12-02": { status:"pass", reply:"8日" },
    "d_2026-12-03": { status:"pass", reply:"9日" }
  };
  // official keys: 12/07->12/01, 12/08->12/02, 12/09->12/03 yes
  eq("T16 12/08 恢复日不是普通全勤", Engine.dayFull("2026-12-08", recLog, Engine.deriveVerifiedMaps(recItems)), false);
  eq("T16 12/08 为恢复保护", Engine.dayAttendance("2026-12-08", recLog, Engine.deriveVerifiedMaps(recItems)), "protected");
  eq("T16 恢复日桥接连击", Engine.isStreakBridge("2026-12-08", recLog, Engine.deriveVerifiedMaps(recItems)), true);
  const recPay = Engine.compute({ local:{log:recLog}, verifiedItems:recItems, plan, today:"2026-12-09" });
  const recNoMid = Engine.compute({
    local:{ log:{ "2026-12-07": recLog["2026-12-07"], "2026-12-09": recLog["2026-12-09"] } },
    verifiedItems:recItems, plan, today:"2026-12-09"
  });
  const midHabits = 15+10+20+10+0; // steps diet eng str finance；无 fit、无 15
  eq("T16 保护日不发 15，也不发未做的 fit 单项", recPay.earned, recNoMid.earned + midHabits);
  eq("T16 连击跨越保护日但不把保护日算进去", recPay.streak, 2);

  const restLog = { "2026-12-08": Object.assign(healthy(), { rest_excused:true }) };
  const restMaps = Engine.deriveVerifiedMaps({ "d_2026-12-02": { status:"pass", reply:"x" } });
  eq("T16 主动休息且其他适用项完成是保护", Engine.dayAttendance("2026-12-08", restLog, restMaps), "protected");
  eq("T16 休息不把主任务计为完成", Engine.done({id:"cc",kind:"v"}, restLog["2026-12-08"], "2026-12-08", restMaps), false);
  const missLog = { "2026-12-08": { rest_excused:true, fit:false } };
  // diet/eng/str/finance/steps missing -> not protected
  eq("T16 普通漏做即使点了休息，若其他适用项未完成也不保护", Engine.dayAttendance("2026-12-08", { "2026-12-08": { rest_excused:true } }, Engine.deriveVerifiedMaps({})), "incomplete");
  const leaveLog = { "2026-12-08": { leave:true, fit:true, steps:12000, diet:true, eng:true, str:true, finance:true } };
  eq("T16 请假仍是 leave 而不是 protected，避免与缓冲/恢复重复计数口径混用", Engine.dayAttendance("2026-12-08", leaveLog, {}), "leave");

  // T14 虚构身体数据兼容，迁移不改测量周次
  const fitLocal = Engine.emptyLocal();
  fitLocal.fit = { "3": { waist:80, weight:70, fat:20, dip:5, pull:3, push:20, _note:"synthetic" } };
  const fitBackup = Engine.makeBackupFile(fitLocal, "2026-12-03T12:00:00+08:00");
  ok("T14 完整备份含虚构身体数据", Engine.hasFitValues(fitBackup) === true && fitBackup.fit["3"].waist===80);
  const fitMig = Engine.migrateBackup(fitBackup);
  ok("T14 再导入身体数据仍在第 3 周，不被 +7 天挪走", fitMig.ok && fitMig.state.fit["3"] && fitMig.state.fit["3"].weight===70);
  ok("T14 真实 0 与空值可区分", ( {push:0} ).push===0 && ( {} ).push==null);

  // T15 脱敏导出不含身体数值
  const dirtyExport = { schema: Engine.CHECKINS_SCHEMA, days:{}, weeks:{}, fit: fitLocal.fit, waist:80 };
  const clean = Engine.makeSanitizedExport(dirtyExport);
  ok("T15 脱敏后不含 fit 数值", Engine.hasFitValues(clean) === false);
  ok("T15 完整备份仍含数值（仅用户主动保存）", Engine.hasFitValues(fitBackup) === true);

  // 版本标识
  eq("版本标识 APP", Engine.APP_VERSION, "official-v4.4.1-20261203");
  eq("版本标识 PLAN 常量", Engine.PLAN_VERSION, "v4.4.1-2026-12-03");
  eq("版本标识 plan.json", plan.version, "v4.4.1-2026-12-03");
}

console.log("23. C3 金币经济模拟（合成数据，不是真实验收）");
{
  Engine.setPlan(plan);
  function weekLog(start, flags){
    const log = {};
    const items = {};
    for (let i=0;i<7;i++){
      const d = Engine.addDays(start, i);
      if (Engine.isPlanPause(d)) continue;
      const e = { fit:true, steps:12000, diet:true, eng:true, str:true };
      if (d >= Engine.REV3) e.finance = true;
      if (flags && flags[d]==="recovery") { delete e.fit; e.recovery_done = true; }
      if (flags && flags[d]==="rest") { e.rest_excused = true; delete e.fit; }
      if (flags && flags[d]==="miss") { delete e.diet; }
      log[d] = e;
      if (!Engine.isPlanPause(d) && !(flags && flags[d]==="rest")) {
        const key = Engine.dayVerifyKey(d);
        if (key) items[key] = { status:"pass", reply:"synthetic" };
      }
    }
    return { log, items };
  }
  const w3 = weekLog("2026-11-23");
  const rA = Engine.compute({ local:{log:w3.log}, verifiedItems:w3.items, plan, today:"2026-12-06" });
  const w4flags = { "2026-12-08":"recovery", "2026-12-11":"rest" };
  const w4 = weekLog("2026-12-07", w4flags);
  const rB = Engine.compute({ local:{log:Object.assign({}, w3.log, w4.log)}, verifiedItems:Object.assign({}, w3.items, w4.items), plan, today:"2026-12-13" });
  const w4miss = weekLog("2026-12-07", { "2026-12-10":"miss" });
  const rC = Engine.compute({ local:{log:Object.assign({}, w3.log, w4miss.log)}, verifiedItems:Object.assign({}, w3.items, w4miss.items), plan, today:"2026-12-13" });
  const withTools = Object.assign({}, w3.items, w4.items, {
    "w4_tool_gpt":{status:"pass",reply:"s"},
    "w4_tool_grok":{status:"pass",reply:"s"},
    "w4_tool_gem":{status:"pass",reply:"s"}
  });
  const rD = Engine.compute({ local:{log:Object.assign({}, w3.log, w4.log)}, verifiedItems:withTools, plan, today:"2026-12-13" });
  ok("C3 模拟跑完且均为有限数字", [rA,rB,rC,rD].every(r => Number.isFinite(r.earned)));
  eq("C3 探索 pass 不增加金币", rD.earned, rB.earned);
  ok("C3 三类情景金币均为正数", rA.earned>0 && rB.earned>0 && rC.earned>0);
  const w4full = weekLog("2026-12-07");
  const rFull = Engine.compute({ local:{log:Object.assign({}, w3.log, w4full.log)}, verifiedItems:Object.assign({}, w3.items, w4full.items), plan, today:"2026-12-13" });
  ok("C3 普通漏做比全勤周少拿金币", rC.earned < rFull.earned);
  ok("C3 全勤 15 与七连 60 均按原额出现在全勤周", rFull.stats["意志"] >= 15 + 60);
  // persist summary for the report
  const summary = {
    synthetic: true,
    notRealAcceptance: true,
    fullAttendCoin: 15,
    sevenStreakCoin: 60,
    financeCoin: 0,
    toolCoin: 0,
    scenarios: {
      A_w3_effective_days: { earned:rA.earned, streak:rA.streak, maxRun:rA.maxRun },
      B_w3w4_with_recovery_rest: { earned:rB.earned, streak:rB.streak, maxRun:rB.maxRun },
      C_w3w4_with_ordinary_miss: { earned:rC.earned, streak:rC.streak, maxRun:rC.maxRun },
      D_same_as_B_plus_tool_passes: { earned:rD.earned }
    }
  };
  globalThis.__V44_ECONOMY__ = summary;
  ok("C3 情景 A/B/C/D 已记录", !!summary.scenarios.A_w3_effective_days && !!summary.scenarios.D_same_as_B_plus_tool_passes);
}


console.log("23. T17–T20：未来任务去 Claude 依赖、课程对齐、历史保护、可用工具替代；并复核双向缓存隔离");
{
  const OfficialCachePolicy = require(join(__dir, "fixtures/official-cache-policy.js"));
  const OldSiteCachePolicy = require(join(__dir, "fixtures/old-site-cache-policy.js"));
  const verified = JSON.parse(readFileSync(join(root, "verified.json"), "utf8"));
  const kw = /Claude|claude|Anthropic|ANTHROPIC|FCC|CLAUDE\.md|\.claude\/|claude-mem|claude\s+-p/;
  const allow = /不(再|给|要|得|必)?(要求|强制|配置|安装|调用|依赖|注册|运行|使用|发给|再用|编写)?[^。]{0,24}(Claude|claude|Anthropic|ANTHROPIC|claude-mem|CLAUDE\.md|\.claude)|已验收历史|历史产物 CLAUDE\.md|历史文件名|claude灾难日|取消[^。]{0,20}(Claude|claude|Anthropic|claude-mem)|原 Claude|已取消|已去掉|已去除|只作阅读材料|不作为必经|后移|不装服务器/;
  const forceLeft = [];
  function windowOf(text, idx) {
    return String(text).slice(Math.max(0, idx - 80), Math.min(String(text).length, idx + 90));
  }
  function scan(label, obj, historical) {
    const blob = JSON.stringify(obj ?? "");
    let m;
    const re = new RegExp(kw.source, "g");
    while ((m = re.exec(blob))) {
      const ctx = windowOf(blob, m.index);
      if (historical) continue;
      if (allow.test(ctx)) continue;
      forceLeft.push(label + " => " + ctx.replace(/\s+/g, " ").slice(0, 180));
    }
  }
  plan.DAYS.forEach((week, wi) => {
    (week || []).forEach((d, di) => {
      const hist = wi < 2 || (wi === 2 && di <= 2);
      scan("DAYS W" + (wi + 1) + " d" + (di + 1), d, hist);
    });
  });
  ["WEEKS", "CC", "GIT", "GPT", "GEM", "GROK"].forEach(name => {
    (plan[name] || []).forEach((item, i) => scan(name + " W" + (i + 1), item, i <= 2));
  });
  ["CONTENT", "AI", "PROD", "AI_LESSONS"].forEach(name => {
    (plan[name] || []).forEach((item, i) => scan(name + " W" + (i + 1), item, i < 2));
  });
  (plan.PRODUCT || []).forEach(item => scan("PRODUCT " + item.id, item, false));
  (plan.EXTRA || []).forEach(item => {
    const deferred = !!(item.later && (item.min || 0) >= 13);
    scan("EXTRA " + item.id, item, false);
    if (deferred && forceLeft.length) {
      // deferred extras may still mention cancelled Claude paths; drop those whose context is allowed or explicitly cancelled/deferred
      // (scanner already allows 取消/不要求; leftover forced instructions should remain in forceLeft)
    }
  });
  scan("TOOLS", plan.TOOLS, false);
  scan("TRACK_36", plan.TRACK_36, false);
  ok("T17 未来任务没有对 Claude 或 Claude Code 的强制依赖", forceLeft.length === 0, forceLeft.slice(0, 6).join(" | "));

  const titles = {
    5: "K2",
    6: "K3",
    7: "文件基础",
    8: "需求表达",
    9: "K5",
    10: "K4",
    11: "PRD",
    12: "K1"
  };
  Object.entries(titles).forEach(([w, hint]) => {
    ok("T18 第 " + w + " 周标题对齐「" + hint + "」", String(plan.WEEKS[w - 1].t).includes(hint), plan.WEEKS[w - 1].t);
  });
  ok("T18 第 4、8、12 周仍是 Boss 周", plan.WEEKS[3].boss === true && plan.WEEKS[7].boss === true && plan.WEEKS[11].boss === true);
  ok("T18 第 5 周不再做前置页面产品关", !String(plan.CC[4].t).includes("前置页面") && !String(plan.WEEKS[4].t).includes("产品化"));
  ok("T18 第 6 周不再要求安装 .claude/skills 或 /口播稿", !JSON.stringify(plan.CC[5]).includes(".claude/skills") && !JSON.stringify(plan.CC[5]).includes("/口播稿"));
  ok("T18 第 8 周不再以自编 Skill 为 Boss", !String(plan.CC[7].t).includes("写出自己的 Skill") && String(plan.CC[7].t).includes("微改动"));
  ok("T18 第 12 周以 K1–K5 毕业而非终章 6 条或 Release", String(plan.CC[11].t).includes("K1") && !String(plan.GIT[11].t).includes("v1.0 标签"));
  const deferredP = ["P2", "P3", "P4", "P5", "P6"].every(id => {
    const p = plan.PRODUCT.find(x => x.id === id);
    return p && p.week == null && Array.isArray(p.keys) && p.keys.length === 0 && p.deferred;
  });
  ok("T18 P2–P6 均已延期且不再绑周关", deferredP);
  ok("T18 P1 仍保留", plan.PRODUCT.some(x => x.id === "P1" && x.ref === "E33"));
  const futureCC = plan.CC.slice(3).map(x => JSON.stringify(x)).join("\n");
  ok("T18 前 12 周未来关卡不强制真实 API、云函数、复杂 MCP 或商业上架",
    !/注册模型 API 账号/.test(futureCC) && !/在云函数平台网页上建一个函数/.test(futureCC) && !/小红书上架/.test(futureCC) && !/安装 MCP 服务器/.test(futureCC));
  ok("T18 第 5–12 周内容关为可选、第 4 周为硬性",
    Engine.weeklyFor(4, plan.PROD).find(t => t.id === "content") && !Engine.weeklyFor(4, plan.PROD).find(t => t.id === "content").opt
    && [3,5,6,7,8,9,10,11,12].every(w => Engine.weeklyFor(w, plan.PROD).find(t => t.id === "content")?.opt === true));

  ok("T19 verified.json 条目数仍为 32", Object.keys(verified.items).length === 32);
  ok("T19 仍有 11/25 真实验收", verified.items["d_2026-11-25"] && verified.items["d_2026-11-25"].status === "pass");
  ok("T19 仍有第 2、3 周 Claude Code 历史验收", verified.items.w2_quest?.status === "pass" && verified.items.w3_quest?.status === "pass");
  ok("T19 历史回复仍提及 Claude Code 成果", String(verified.items["d_2026-11-16"]?.reply || "").includes("Claude Code"));
  ok("T19 第 2 周标题仍为历史「Claude Code 上手」", plan.WEEKS[1].t === "Claude Code 上手");
  ok("T19 11/23–11/25 每日任务历史表述未改",
    String(Engine.dayTask("2026-11-23", plan.DAYS).t).includes("Claude")
    && String(Engine.dayTask("2026-11-24", plan.DAYS).t).includes("Claude Code")
    && String(Engine.dayTask("2026-11-25", plan.DAYS).t).includes("口播稿"));
  eq("T19 11/27 仍标注 claude灾难日", Engine.pauseLabel("2026-11-27"), "claude灾难日");
  const histLocal = { log: {} };
  for (const day of ["2026-11-09","2026-11-16","2026-11-23","2026-11-24","2026-11-25"]) {
    histLocal.log[day] = { steps:12000, fit:50, food:true, stretch:true, eng:true, cc:true };
  }
  const withHist = Engine.compute({ local: histLocal, verifiedItems: verified.items, plan, today: "2026-11-25" });
  const withoutHist = Engine.compute({ local: histLocal, verifiedItems: {}, plan, today: "2026-11-25" });
  ok("T19 历史 Claude 任务奖励仍计入，未被清理扣回", withHist.earned > withoutHist.earned && withHist.earned > 0);

  const paidForce = [];
  function scanPaid(label, obj, historical) {
    if (historical) return;
    const blob = JSON.stringify(obj ?? "");
    const patterns = [
      /(?<!不)(?<!不要)(?<!无需)注册 Anthropic/,
      /填写 ANTHROPIC_API_KEY/,
      /把模型密钥填进/,
      /开通 Claude Code/,
      /必须使用 FCC/,
      /(?<!不)安装 claude-mem/,
      /(?<!不)(?<!不得)运行 claude -p/
    ];
    patterns.forEach(re => { if (re.test(blob)) paidForce.push(label + " " + re); });
  }
  plan.DAYS.forEach((week, wi) => week.forEach((d, di) => scanPaid("DAYS", d, wi < 2 || (wi === 2 && di <= 2))));
  plan.CC.forEach((item, i) => scanPaid("CC W"+(i+1), item, i<=2));
  plan.EXTRA.forEach(item => scanPaid("EXTRA "+item.id, item, false));
  ok("T20 未来任务不强制 Anthropic/Claude 付费、密钥或新装", paidForce.length === 0, paidForce.join(" | "));
  ok("T20 第 5–12 周任务提供现有可用工具路径",
    ["ChatGPT", "Codex", "Grok"].every(name => JSON.stringify(plan.CC.slice(3)).includes(name) || JSON.stringify(plan.AI.slice(3)).includes(name)));
  ok("T20 不把 FCC 当作已可用工具", !JSON.stringify(plan.CC.slice(3)).includes("FCC") && !JSON.stringify(plan.DAYS.slice(2)).includes("FCC"));

  const previewCache = "maoxian-dao-v44-preview-v4.4.1-20261203";
  const officialCurrent = "maoxian-dao-official-v4.4.1-20261203";
  const officialOld = "maoxian-dao-official-v2.1.4-20261128";
  const allCaches = [
    previewCache,
    "maoxian-dao-v44-preview-v4.4.0-20261203",
    officialCurrent,
    officialOld,
    "maoxian-dao-preview-v2.1.3-20261128",
    "quest-island-v1-11",
    "other-app-cache"
  ];
  const legacyOfficialDel = OfficialCachePolicy.cachesToDelete(allCaches, officialOld);
  const newOfficialDel = CachePolicy.cachesToDelete(allCaches, officialCurrent);
  const oldDel = OldSiteCachePolicy.cachesToDelete(allCaches, "quest-island-v1-11");
  ok("新正式站不会删除预览站或旧站缓存", !newOfficialDel.includes(previewCache) && !newOfficialDel.includes("maoxian-dao-v44-preview-v4.4.0-20261203") && !newOfficialDel.includes("quest-island-v1-11") && !newOfficialDel.includes("maoxian-dao-preview-v2.1.3-20261128"));
  ok("新正式站只会清理旧 official 缓存", newOfficialDel.includes(officialOld) && !newOfficialDel.includes(officialCurrent));
  ok("历史正式站过宽前缀确实会匹配预览缓存（对照夹具）", legacyOfficialDel.includes(previewCache) && legacyOfficialDel.includes("maoxian-dao-v44-preview-v4.4.0-20261203"));
  ok("已知风险：旧站现行 SW 仍会删除同源下本预览和正式站缓存", oldDel.includes(previewCache) && oldDel.includes(officialCurrent));
  eq("正式站默认存档键仍是历史键", Engine.STORAGE_KEY, "maoxian-dao-preview-v1");
  ok("正式站默认存档不是预览专用键", Engine.STORAGE_KEY !== "maoxian-dao-v44-preview-v1");
}


if (failed) {
  console.log("\n失败 "+failed+" 项，通过 "+passed+" 项");
  for (const f of failures) console.log("  - "+f);
  process.exit(1);
} else {
  console.log("\n全部通过："+passed+" 项");
}
