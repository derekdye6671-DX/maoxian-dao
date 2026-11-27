#!/usr/bin/env node
// 冒险岛预览重建版自检。只用脱敏夹具，不读取真实备份。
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

if (failed) {
  console.log("\n失败 "+failed+" 项，通过 "+passed+" 项");
  for (const f of failures) console.log("  - "+f);
  process.exit(1);
} else {
  console.log("\n全部通过："+passed+" 项");
}
