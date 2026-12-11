/* V4.4 金币经济模拟：仅用合成数据，不是真实验收，不写入正式站。 */
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const Engine = require(path.join(root, "js/island-engine.js"));
const plan = JSON.parse(fs.readFileSync(path.join(root, "plan.json"), "utf8"));
Engine.setPlan(plan);

function weekLog(start, flags={}) {
  const log = {}, items = {};
  for (let i = 0; i < 7; i++) {
    const d = Engine.addDays(start, i);
    if (Engine.isPlanPause(d)) continue;
    const e = { fit: true, steps: 12000, diet: true, eng: true, str: true };
    if (d >= Engine.REV3) e.finance = true;
    if (flags[d] === "recovery") { delete e.fit; e.recovery_done = true; }
    if (flags[d] === "rest") { e.rest_excused = true; delete e.fit; }
    if (flags[d] === "miss") { delete e.diet; }
    log[d] = e;
    if (flags[d] !== "rest") {
      const key = Engine.dayVerifyKey(d);
      if (key) items[key] = { status: "pass", reply: "synthetic" };
    }
  }
  return { log, items };
}
function merge(...parts) {
  const log = {}, items = {};
  for (const p of parts) Object.assign(log, p.log), Object.assign(items, p.items);
  return { log, items };
}
function run(localParts, today, extraItems) {
  const m = merge(...localParts);
  return Engine.compute({ local: { log: m.log }, verifiedItems: Object.assign({}, m.items, extraItems || {}), plan, today });
}

const w3a = weekLog("2026-11-23");
const w3b = weekLog("2026-12-03"); // 12/03-12/06 plus would overflow into W4; slice in merge is ok if we start 12/03 for 4 days only
// rebuild w3 remainder cleanly: 12/03-12/06
const w3rest = { log: {}, items: {} };
for (const d of ["2026-12-03","2026-12-04","2026-12-05","2026-12-06"]) {
  const part = weekLog(d, {});
  w3rest.log[d] = part.log[d];
  Object.assign(w3rest.items, { [Engine.dayVerifyKey(d)]: { status:"pass", reply:"synthetic" } });
}
const w4 = weekLog("2026-12-07");
const w5 = weekLog("2026-12-14");
const w6 = weekLog("2026-12-21");
const w4protect = weekLog("2026-12-07", { "2026-12-08":"recovery", "2026-12-11":"rest" });
const w4miss = weekLog("2026-12-07", { "2026-12-10":"miss" });

const rW3 = run([w3a, w3rest], "2026-12-06");
const rFull4 = run([w3a, w3rest, w4, w5, w6], "2026-12-27");
const rProtect = run([w3a, w3rest, w4protect, w5, w6], "2026-12-27");
const rMiss = run([w3a, w3rest, w4miss, w5, w6], "2026-12-27");
const rTools = run([w3a, w3rest, w4, w5, w6], "2026-12-27", {
  "w4_tool_gpt":{status:"pass",reply:"s"},
  "w4_tool_grok":{status:"pass",reply:"s"},
  "w4_tool_gem":{status:"pass",reply:"s"},
  "w5_tool_gpt":{status:"pass",reply:"s"},
  "w5_tool_grok":{status:"pass",reply:"s"},
  "w5_tool_gem":{status:"pass",reply:"s"},
  "w6_tool_gpt":{status:"pass",reply:"s"},
  "w6_tool_grok":{status:"pass",reply:"s"},
  "w6_tool_gem":{status:"pass",reply:"s"}
});
const rFinanceIf20 = { note:"对照：若财务按未批准的 20/次发放，仅作模拟，不启用" };
// count finance days in full 4-week pack
const full = merge(w3a, w3rest, w4, w5, w6);
let financeDays = 0;
for (const [d,e] of Object.entries(full.log)) if (e.finance && d>="2026-12-03" && !Engine.isPlanPause(d)) financeDays++;
rFinanceIf20.financeDays = financeDays;
rFinanceIf20.extraIfAwarded = financeDays * 20;
rFinanceIf20.fullEarnedPlusFinance = rFull4.earned + financeDays * 20;
rFinanceIf20.toolExtraIf25 = 9 * 25;

const out = {
  synthetic: true,
  notRealAcceptance: true,
  ranAt: "2026-12-03 上海时间",
  fullAttendCoin: 15,
  sevenStreakCoin: 60,
  financeCoinEnabled: 45,
  toolCoinEnabled: 0,
  window: "合成第3周有效日（11/23–25 与 12/03–06）及第4–6周（12/07–12/27）",
  scenarios: {
    S1_W3_effective_only: { earned: rW3.earned, streak: rW3.streak, maxRun: rW3.maxRun, will: rW3.stats["意志"] },
    S2_four_weeks_all_actual_full: { earned: rFull4.earned, streak: rFull4.streak, maxRun: rFull4.maxRun, will: rFull4.stats["意志"] },
    S3_four_weeks_with_two_protected_days: { earned: rProtect.earned, streak: rProtect.streak, maxRun: rProtect.maxRun, will: rProtect.stats["意志"] },
    S4_four_weeks_with_one_ordinary_miss: { earned: rMiss.earned, streak: rMiss.streak, maxRun: rMiss.maxRun, will: rMiss.stats["意志"] },
    S5_same_as_S2_plus_nine_tool_passes: { earned: rTools.earned, sameAsS2: rTools.earned === rFull4.earned }
  },
  counterfactual: rFinanceIf20,
  suggestion: {
    keepFull15AndSeven60: true,
    keepFinanceAndToolsAtZeroUntilApproved: true,
    recoveryStayConservative: true,
    notes: [
      "全勤 15 与七连 60 保持原额，历史结算口径不变。",
      "新增财务若按 20/次，仅本窗口就会多发 "+(financeDays*20)+" 金币；探索若按 25/项，9 次即多 225。建议仍暂不启用，待更长周期与衣橱价格一起再批。",
      "恢复保护日不发 15、不计入七连，比改成等效全勤更不容易通胀，也符合已批准的保守方案。",
      "本次模拟未计入周关、BOSS 翻倍、游泳 40、复盘 30 等，只比较日常全勤与新增项。"
    ]
  }
};
const dest = path.join(root, "tests/economy-sim-result.json");
fs.writeFileSync(dest, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
