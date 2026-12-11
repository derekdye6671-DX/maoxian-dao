#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const __dir = dirname(fileURLToPath(import.meta.url));
const root = join(__dir, '..');
const require = createRequire(import.meta.url);
const E = require(join(root, 'js/island-engine.js'));
const plan = JSON.parse(readFileSync(join(root, 'plan.json'), 'utf8'));
const checklist = readFileSync('/workspace/maoxian-v11-preview-work/新12周技术任务清单-V1.1.md', 'utf8');
E.setPlan(plan);
let passed=0, failed=0; const failures=[];
function ok(n,c,d){ if(c){passed++; console.log('  OK '+n);} else {failed++; failures.push(n+(d?' —— '+d:'')); console.log('  FAIL '+n+(d?' —— '+d:''));} }
function eq(n,a,b){ ok(n, Object.is(a,b) || JSON.stringify(a)===JSON.stringify(b), 'got '+JSON.stringify(a)+' want '+JSON.stringify(b)); }

console.log('A. dates & keys');
eq('START', E.START, '2026-12-14');
eq('CYCLE_END', E.CYCLE_END, '2027-03-07');
eq('planEnd', E.planEnd(), '2027-03-07');
eq('STORAGE_KEY', E.STORAGE_KEY, 'maoxian-dao-v44-preview-v1');
ok('not official key', E.STORAGE_KEY !== 'maoxian-dao-preview-v1');
eq('week0 Fri', E.weekOf('2026-12-11'), 0);
eq('week0 Sun', E.weekOf('2026-12-13'), 0);
eq('W01 Mon', E.weekOf('2026-12-14'), 1);
eq('W12 Sun', E.weekOf('2027-03-07'), 12);
eq('after end', E.weekOf('2027-03-08'), 13);
ok('isWeek0', E.isWeek0('2026-12-12'));
ok('not week0', !E.isWeek0('2026-12-14'));

console.log('B. day tasks vs attachment titles');
const expect = [
  ['2026-12-11','锁定 A1–A3 验收点、个人基线测试与工具可用性'],
  ['2026-12-12','Grok 开源侦察与 Gemini 截图排错试验'],
  ['2026-12-13','试运行多 AI 复盘与 Week 01 准备'],
  ['2026-12-14','AI 分类与个人基线'],
  ['2026-12-20','术语回忆与周总结'],
  ['2026-12-25','市场任务说明与独立复盘'],
  ['2027-01-04','多模态与截图排错'],
  ['2027-01-10','A1 PDCA 与下单元决策'],
  ['2027-02-01','.env、.gitignore 与密钥安全'],
  ['2027-02-06','A2 深度交叉评审与补缺'],
  ['2027-03-01','毕业实战需求与环境确认'],
  ['2027-03-07','12 周 PDCA 与 A 阶段结论'],
];
for (const [day, title] of expect) {
  const D = E.dayTask(day, plan.DAYS);
  eq('task '+day, D && D.t, title);
  ok('title in checklist: '+title, checklist.includes(title));
}

console.log('C. non-tech daily rules preserved (names/meta presence)');
const rules = E.rulesFor('2026-12-14');
eq('daily count', rules.length, 7);
ok('has fit', rules.some(t=>t.id==='fit' && t.name.includes('晨练')));
ok('has steps', rules.some(t=>t.id==='steps' && t.goal===12000));
ok('has diet', rules.some(t=>t.id==='diet'));
ok('has eng', rules.some(t=>t.id==='eng' && t.name.includes('英语')));
ok('has str', rules.some(t=>t.id==='str' && t.name.includes('拉伸')));
ok('has finance', rules.some(t=>t.id==='finance' && t.coin===0));
ok('tech coin 38', rules.find(t=>t.id==='cc').coin===38);
ok('fit coin 38', rules.find(t=>t.id==='fit').coin===38);

console.log('D. scoring: week0 no points; history kept; spentBase');
const local = E.emptyLocal();
local.log['2026-12-11']={fit:true,steps:12000,diet:true,eng:true,str:true,finance:true};
local.log['2026-12-14']={fit:true,steps:12000,diet:true,eng:true,str:true,finance:true};
local.pro={owned:['l1','l2'], look:'l2', spent:9999};
const maps = {VD:{'2026-12-14':'pass','2026-12-11':'pass'}, V:{}, VG:{}, VM:{}, VE:{}, VT:{}};
// week0 verified should not matter; cycle day needs verify for cc
const c = E.compute({local, verifiedItems: {
  'd_2026-12-14':{status:'pass', reply:'ok'},
  'd_2026-12-11':{status:'pass', reply:'ok'}
}, plan, today:'2026-12-14'});
eq('earned only cycle day tasks', c.earned, 38*6); // fit steps diet eng cc str; finance 0
ok('balance not negative from old spend', c.coins === c.earned);
eq('spentBase snap', c.spentBase, 9999);
eq('cycleSpent 0', c.spent, 0);
ok('owned kept in local', local.pro.owned.includes('l2'));
ok('history log kept', !!local.log['2026-12-11']);

const c2 = E.compute({local: Object.assign(E.emptyLocal(), {log: local.log, pro:{owned:['l2'],look:'l2',spent:9999,spentBase:9999}}), verifiedItems:{'d_2026-12-14':{status:'pass',reply:'ok'}}, plan, today:'2026-12-14'});
ok('no full attend coin', c2.earned === 38*6);

console.log('E. english scenes still present on weeks');
ok('W01 english scene', !!(plan.WEEKS[0].e && plan.WEEKS[0].e.length>5));
ok('W12 english scene', !!(plan.WEEKS[11].e && plan.WEEKS[11].e.length>5));

console.log('F. theme names/prices');
eq('l1 name', E.LOOKS[0].name, '星舰观测舱');
eq('l12 name', E.LOOKS[11].name, '终章加冕');
eq('l12 price', E.LOOKS[11].price, 1000);
eq('l1 price', E.LOOKS[0].price, 300);
eq('l2 price', E.LOOKS[1].price, 350);
eq('l11 price', E.LOOKS[10].price, 850);

console.log('G. verify keys');
eq('week0 key null', E.dayVerifyKey('2026-12-12'), null);
eq('cycle key', E.dayVerifyKey('2026-12-14'), 'd_2026-12-14');

console.log('RESULT', {passed, failed});
if (failed) { console.log(failures.join('\n')); process.exit(1); }
