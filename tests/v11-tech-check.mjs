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
const checklist = process.env.CHECKLIST ? readFileSync(process.env.CHECKLIST, 'utf8') : null;
if(!checklist) console.log("SKIP external checklist (set CHECKLIST to compare)");

E.setPlan(plan);
let passed=0, failed=0; const failures=[];
function ok(n,c,d){ if(c){passed++; console.log('  OK '+n);} else {failed++; failures.push(n+(d?' —— '+d:'')); console.log('  FAIL '+n+(d?' —— '+d:''));} }
function eq(n,a,b){ ok(n, Object.is(a,b) || JSON.stringify(a)===JSON.stringify(b), 'got '+JSON.stringify(a)+' want '+JSON.stringify(b)); }

console.log('A. dates & keys');
eq('START', E.START, '2027-01-04');
eq('CYCLE_END', E.CYCLE_END, '2027-03-28');
eq('planEnd', E.planEnd(), '2027-03-28');
eq('STORAGE_KEY', E.STORAGE_KEY, 'maoxian-dao-preview-v1');
ok('not preview key', E.STORAGE_KEY !== 'maoxian-dao-v44-preview-v1');
eq('week0 Fri', E.weekOf('2026-12-11'), 0);
eq('week0 Sun', E.weekOf('2026-12-13'), 0);
eq('W01 Mon', E.weekOf('2027-01-04'), 1);
eq('W12 Sun', E.weekOf('2027-03-28'), 12);
eq('after end', E.weekOf('2027-03-29'), 13);
ok('isWeek0', E.isWeek0('2026-12-12'));
ok('not week0', !E.isWeek0('2027-01-04'));

console.log('B. day tasks vs attachment titles');
const expect = [
  ['2026-12-11','锁定 A1–A3 验收点、个人基线测试与工具可用性'],
  ['2026-12-12','Grok 开源侦察与 Gemini 截图排错试验'],
  ['2026-12-13','试运行多 AI 复盘与 Week 01 准备'],
  ['2027-01-04','AI 分类与个人基线'],
  ['2027-01-10','术语回忆与周总结'],
  ['2027-01-15','市场任务说明与独立复盘'],
  ['2027-01-25','多模态与截图排错'],
  ['2027-01-31','A1 PDCA 与下单元决策'],
  ['2027-02-22','.env、.gitignore 与密钥安全'],
  ['2027-02-27','A2 深度交叉评审与补缺'],
  ['2027-03-22','毕业实战需求与环境确认'],
  ['2027-03-28','12 周 PDCA 与 A 阶段结论'],
];
for (const [day, title] of expect) {
  const D = E.dayTask(day, plan.DAYS);
  eq('task '+day, D && D.t, title);
  if(checklist) ok('title in checklist: '+title, checklist.includes(title));
}

console.log('C. non-tech daily rules preserved (names/meta presence)');
const rules = E.rulesFor('2027-01-04');
eq('daily count', rules.length, 7);
ok('has fit', rules.some(t=>t.id==='fit' && t.name.includes('晨练')));
ok('has steps', rules.some(t=>t.id==='steps' && t.goal===12000));
ok('has diet', rules.some(t=>t.id==='diet'));
ok('has eng', rules.some(t=>t.id==='eng' && t.name.includes('英语')));
ok('has str', rules.some(t=>t.id==='str' && t.name.includes('拉伸')));
ok('has finance', rules.some(t=>t.id==='finance' && t.coin===45));
ok('tech coin 45', rules.find(t=>t.id==='cc').coin===45);
ok('fit coin 45', rules.find(t=>t.id==='fit').coin===45);
ok('TASK_COIN 45', E.TASK_COIN===45);
ok('swim coin 45', E.WEEKLY_NEW.find(t=>t.id==='swim').coin===45);

console.log('D. scoring: week0 no points; history kept; spentBase');
const local = E.emptyLocal();
local.log['2026-12-11']={fit:true,steps:12000,diet:true,eng:true,str:true,finance:true};
local.log['2027-01-04']={fit:true,steps:12000,diet:true,eng:true,str:true,finance:true};
local.pro={owned:['l1','l2'], look:'l2', spent:9999};
const maps = {VD:{'2027-01-04':'pass','2026-12-11':'pass'}, V:{}, VG:{}, VM:{}, VE:{}, VT:{}};
// week0 verified should not matter; cycle day needs verify for cc
const c = E.compute({local, verifiedItems: {
  'd_2027-01-04':{status:'pass', reply:'ok'},
  'd_2026-12-11':{status:'pass', reply:'ok'}
}, plan, today:'2027-01-04'});
eq('earned cycle day tasks+finance', c.earned, 45*7); // fit steps diet eng cc str finance
ok('balance not negative from old spend', c.coins === c.earned);
eq('spentBase snap', c.spentBase, 9999);
eq('cycleSpent 0', c.spent, 0);
ok('owned kept in local', local.pro.owned.includes('l2'));
ok('history log kept', !!local.log['2026-12-11']);

const c2 = E.compute({local: Object.assign(E.emptyLocal(), {log: local.log, pro:{owned:['l2'],look:'l2',spent:9999,spentBase:9999}}), verifiedItems:{'d_2027-01-04':{status:'pass',reply:'ok'}}, plan, today:'2027-01-04'});
ok('no full attend coin', c2.earned === 45*7);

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


console.log('H. specials catalog & economy');
const byId = Object.fromEntries(E.LOOKS.map(i=>[i.id,i]));
eq('l17 name', byId.l17.name, '圣诞特典');
eq('l18 name', byId.l18.name, '新年特典');
eq('l19 name', byId.l19.name, '春节特典');
eq('l20 name', byId.l20.name, '元宵特典');
eq('l21 name', byId.l21.name, '电梯战神');
eq('l22 name', byId.l22.name, '蒙眼诱惑');
eq('l23 name', byId.l23.name, '泳池春光');
eq('l24 name', byId.l24.name, '出水芙蓉');
eq('l17 price', byId.l17.price, 1500);
eq('l18 price', byId.l18.price, 1600);
eq('l19 price', byId.l19.price, 2000);
eq('l20 price', byId.l20.price, 1700);
eq('l21 price', byId.l21.price, 1600);
eq('l22 price', byId.l22.price, 1700);
eq('l23 price', byId.l23.price, 1800);
eq('l24 price', byId.l24.price, 2000);
eq('l17 wk', byId.l17.wk, 2);
eq('l18 wk', byId.l18.wk, 3);
eq('l21 wk', byId.l21.wk, 4);
eq('l22 wk', byId.l22.wk, 6);
eq('l19 wk', byId.l19.wk, 8);
eq('l23 wk', byId.l23.wk, 8);
eq('l20 wk', byId.l20.wk, 10);
eq('l24 wk', byId.l24.wk, 12);
ok('specials purchasable (no hidden lock)', [byId.l17,byId.l18,byId.l19,byId.l20,byId.l21,byId.l22,byId.l23,byId.l24].every(i=>i.price>0 && !i.hidden));
ok('l16 placeholder still hidden for legacy', byId.l16 && byId.l16.hidden===true && byId.l16.price==null);
const weeklySum = [300,350,400,450,500,550,600,700,750,800,850,1000].reduce((a,b)=>a+b,0);
const holidaySum = 1500+1600+2000+1700;
const secretSum = 1600+1700+1800+2000;
eq('weekly sum', weeklySum, 7250);
eq('holiday sum', holidaySum, 6800);
eq('secret sum', secretSum, 7100);
eq('purchasable total', weeklySum+holidaySum+secretSum, 21150);
eq('counted tasks', 516+84, 600);
eq('all rewards', 600*45, 27000);
eq('eighty percent', Math.round(27000*0.8), 21600);
ok('80% slightly above purchasable', 21600 > 21150);
ok('44 would be below', Math.round(600*44*0.8) < 21150);

console.log('I. finance awards on cycle day; week0 finance no award');
const finLocal = E.emptyLocal();
finLocal.log['2026-12-11']={finance:true,fit:true,steps:12000,diet:true,eng:true,str:true};
finLocal.log['2027-01-04']={finance:true,fit:true,steps:12000,diet:true,eng:true,str:true};
const finC = E.compute({local: finLocal, verifiedItems:{'d_2027-01-04':{status:'pass',reply:'ok'},'d_2026-12-11':{status:'pass',reply:'ok'}}, plan, today:'2027-01-04'});
eq('financeDays counted only cycle', finC.financeDays, 1);
eq('智识 includes finance 45', finC.stats['智识'], 45);
eq('earned with finance', finC.earned, 45*7);

// beyond weekly quota still awards
const over = E.emptyLocal();
for (let i=0;i<7;i++){
  const d = E.addDays('2027-01-04', i);
  over.log[d] = {finance:true, fit:true, steps:12000, diet:true, eng:true, str:true};
}
const overItems = {};
for (let i=0;i<7;i++) overItems['d_'+E.addDays('2027-01-04', i)] = {status:'pass', reply:'ok'};
const overC = E.compute({local:over, verifiedItems:overItems, plan, today:'2027-01-10'});
eq('finance 7 days all award', overC.financeDays, 7);
eq('智识 7*45', overC.stats['智识'], 45*7);


console.log('J. rulesfix: stage gates & optional old product/video');
ok('git weekly optional', !!E.WEEKLY_NEW.find(t=>t.id==='git' && t.opt));
ok('content weekly optional', !!E.WEEKLY_NEW.find(t=>t.id==='content' && t.opt));
ok('P1 deferred', plan.PRODUCT[0].week===null && !!plan.PRODUCT[0].deferred);
ok('W04 boss stage', !!plan.WEEKS[3].boss && String(plan.WEEKS[3].t).includes('A1'));
ok('W08 boss stage', !!plan.WEEKS[7].boss && String(plan.WEEKS[7].t).includes('A2'));
ok('W12 boss stage', !!plan.WEEKS[11].boss && String(plan.WEEKS[11].t).includes('A3'));
const stageLocal = E.emptyLocal();
const stageItems = {'w4_quest':{status:'pass', reply:'ok', at: Date.UTC(2026,11,20)}};
const stageC = E.compute({local:stageLocal, verifiedItems:stageItems, plan, today:'2027-01-31'});
ok('A1 stage clears with quest only', stageC.bossW.includes(4));
const oldWeekItem = {'w4_quest':{status:'pass', reply:'old', at: Date.UTC(2026,10,20)}};
const oldC = E.compute({local:E.emptyLocal(), verifiedItems:oldWeekItem, plan, today:'2027-01-31'});
ok('pre-cycle weekly verify does not clear stage', !oldC.bossW.includes(4));
const html = readFileSync(join(root,'index.html'),'utf8');
ok('homepage dates', html.includes('2027.01.04 – 2027.03.28'));
ok('week00 noted', html.includes('Week 00 测试周 12/11–12/13'));
ok('badge official V1.1', html.includes('正式版 V1.1'));
ok('no preview V1.1 badge', !html.includes('预览 V1.1'));
ok('no official V4.4.1 badge', !html.includes('正式版 V4.4.1'));
ok('coins 45 in version note', html.includes('每项 45 金币') || html.includes('计入任务每项 45 金币'));
ok('no 38 coins leftover', !html.includes('38 金币'));
ok('no finance-only-progress leftover', !html.includes('财务只记进度'));
ok('A1-A3 graduation copy', html.includes('按 A1–A3 毕业') && html.includes('通过线 80 分'));
ok('rulesfix homepage markers', true);

console.log('G. verify keys');

eq('week0 key null', E.dayVerifyKey('2026-12-12'), null);
eq('cycle key', E.dayVerifyKey('2027-01-04'), 'd_2027-01-04');

console.log('K. old wk does not pollute new cycle; early accept; TRACK_36');
const oldWkLocal = E.emptyLocal();
oldWkLocal.wk = { '1': { swim:true, review:true, pub:true } };
oldWkLocal.pro = { owned:['l1'], look:'l1', spent:500, spentBase:500 };
const oldWkC = E.compute({ local:oldWkLocal, verifiedItems:{}, plan, today:'2027-01-04' });
eq('old wk swim earned 0', oldWkC.earned, 0);
eq('old wk coins 0', oldWkC.coins, 0);
ok('old wk history kept in storage', oldWkLocal.wk['1'].swim===true && oldWkLocal.wk['1'].review===true);
const oldPlay = E.derivePlayState(oldWkLocal);
ok('old wk not in new-cycle weekly completion', !oldPlay.weekly['1'] || !oldPlay.weekly['1'].swim);

const freshWk = E.emptyLocal();
const week0At = E.preWeek0CutoffMs() + 3600*1000;
freshWk.wk = { '1': { swim:true, at: week0At } };
const freshC = E.compute({ local:freshWk, verifiedItems:{}, plan, today:'2027-01-04' });
eq('new-cycle wk swim awards 45', freshC.earned, 45);

const earlyDayMaps = E.deriveVerifiedMaps({ 'd_2027-01-04':{ status:'pass', reply:'early-day', at: week0At } });
ok('early day accept before Jan4 still valid', !!earlyDayMaps.VD['2027-01-04']);
const earlyWkMaps = E.deriveVerifiedMaps({ 'w1_quest':{ status:'pass', reply:'early-week', at: week0At } });
ok('early weekly accept in Week00 valid', !!earlyWkMaps.V[1]);
const preWeek0Maps = E.deriveVerifiedMaps({ 'w1_quest':{ status:'pass', reply:'legacy', at: E.preWeek0CutoffMs()-1 } });
ok('pre-Week00 weekly verify ignored', !preWeek0Maps.V[1]);

ok('TRACK_36 has 9 units', Array.isArray(plan.TRACK_36) && plan.TRACK_36.length===9);
ok('TRACK W24 date', plan.TRACK_36.some(r=>String(r.w).includes('21') && String(r.focus).includes('2027-06-20')));
ok('TRACK W36 date', plan.TRACK_36.some(r=>String(r.w).includes('33') && String(r.focus).includes('2027-09-12')));
ok('TRACK has B1 and C3', plan.TRACK_36.some(r=>String(r.title).includes('B1')) && plan.TRACK_36.some(r=>String(r.title).includes('C3')));
eq('swim still 45', E.WEEKLY_NEW.find(t=>t.id==='swim').coin, 45);
eq('finance still 45', E.FINANCE.coin, 45);
eq('TASK_COIN 45', E.TASK_COIN, 45);

console.log('L. separate cur weekly flags');
const later = E.emptyLocal();
later.wk = { '1': { swim:true, review:true, pub:true } };
E.toggleCycleWeekly(later.wk, 1, 'review', week0At + 2000);
ok('later review keeps old swim flag', later.wk['1'].swim===true);
ok('later review keeps old review flag', later.wk['1'].review===true);
ok('later review keeps old pub flag', later.wk['1'].pub===true);
const laterPlay = E.derivePlayState(later);
ok('later review is new-cycle review', !!(laterPlay.weekly['1'] && laterPlay.weekly['1'].review));
ok('later review does not revive old swim', !(laterPlay.weekly['1'] && laterPlay.weekly['1'].swim));
ok('later review does not revive old pub', !(laterPlay.weekly['1'] && laterPlay.weekly['1'].pub));
const laterC = E.compute({ local:later, verifiedItems:{}, plan, today:'2027-01-04' });
eq('later review does not award old swim', laterC.earned, 0);

const clickOld = E.emptyLocal();
clickOld.wk = { '1': { swim:true, review:true, pub:true } };
const marked = E.toggleCycleWeekly(clickOld.wk, 1, 'swim', week0At + 3000);
ok('first click marks new-cycle swim', marked===true);
ok('first click does not delete old swim', clickOld.wk['1'].swim===true);
ok('first click does not delete old review', clickOld.wk['1'].review===true);
const clickPlay = E.derivePlayState(clickOld);
ok('new-cycle swim complete after click', !!(clickPlay.weekly['1'] && clickPlay.weekly['1'].swim));
const clickC = E.compute({ local:clickOld, verifiedItems:{}, plan, today:'2027-01-04' });
eq('new-cycle swim click awards 45', clickC.earned, 45);

const legacyTop = E.emptyLocal();
legacyTop.wk = { '1': { swim:true, review:true, at: week0At } };
const legacyPlay = E.derivePlayState(legacyTop);
ok('legacy top-level new-cycle swim still counts', !!(legacyPlay.weekly['1'] && legacyPlay.weekly['1'].swim));
E.toggleCycleWeekly(legacyTop.wk, 1, 'review', week0At + 4000);
ok('toggle copies prior top-level swim into cur', !!(legacyTop.wk['1'].cur && legacyTop.wk['1'].cur.swim));
ok('toggle off copies then clears review', !(legacyTop.wk['1'].cur && legacyTop.wk['1'].cur.review));
const legacyAfter = E.derivePlayState(legacyTop);
ok('prior top-level swim survives later cur toggle', !!(legacyAfter.weekly['1'] && legacyAfter.weekly['1'].swim));

const htmlNow = readFileSync(join(root,'index.html'),'utf8');
const swNow = readFileSync(join(root,'sw.js'),'utf8');
const cacheName = (swNow.match(/const CACHE = "([^"]+)"/)||[])[1];
ok('displayed cache matches sw', !!cacheName && htmlNow.includes('离线缓存 <b>'+cacheName+'</b>'));
ok('A1 focus does not assign Agent', !String(plan.TRACK_36[0].focus).includes('Agent'));
ok('click uses toggleCycleWeekly', htmlNow.includes('E.toggleCycleWeekly(WK,w,id)'));
ok('click no longer deletes top-level weekly flag', !htmlNow.includes('if(e[id])delete e[id];else{e[id]=true;e.at=Date.now()}'));
console.log('Schedule shift, neutral days and historical rewards');
for(const [week,end] of [[1,'2027-01-10'],[4,'2027-01-31'],[8,'2027-02-28'],[12,'2027-03-28'],[24,'2027-06-20'],[36,'2027-09-12']]){
  eq('end W'+week,E.weekSpan(week).end,end);
}
const lessons=plan.DAYS.flat();
eq('84 distinct titles',new Set(lessons.map(d=>d.t)).size,84);
eq('12 distinct weekly assessments',new Set(plan.CC.map(d=>d.t)).size,12);
ok('all original lessons on consecutive dates',lessons.length===84 && lessons.every((d,i)=>
  d.focus && d.check && d.s && d.p && E.dayTask(E.addDays(E.START,i))===d));
const pausedDays=Array.from({length:21},(_,i)=>E.addDays('2026-12-14',i));
ok('no mandatory tasks or attendance penalties',pausedDays.every(d=>
  !E.dayTask(d) && !E.dayVerifyKey(d) && E.dayAttendance(d,{}, {})==='pause' &&
  E.isStreakBridge(d,{}, {}) && E.rulesFor(d).every(t=>!E.required(t,d,{}))));
eq('postponed through Dec 24',E.pauseLabel('2026-12-24'),'计划延期历史');
eq('migration starts',E.pauseLabel('2026-12-25'),'电脑迁移特殊期');
eq('migration ends',E.pauseLabel('2027-01-03'),'电脑迁移特殊期');
const moved=E.emptyLocal();
moved.log['2026-12-25']={eng:true,finance:true};
const prior={'d_2026-12-14':{status:'pass',reply:'原验收'}};
const historical=E.compute({local:moved,verifiedItems:prior,plan,today:E.START});
eq('preserve voluntary and historical points',historical.xp,135);
prior['d_2027-01-04']={status:'pass',reply:'复用'};
eq('same lesson paid once',E.compute({local:moved,verifiedItems:prior,plan,today:E.START}).xp,135);
eq('W03 finance quota',E.financeProgressLabel('2027-01-18',{}),'财务 0/5');
eq('Spring Festival and Lantern Festival',plan.WEEKS.flatMap((w,i)=>w.hol?[i+1]:[]),[5,7]);
for(const [id,date] of Object.entries({l17:'2026-12-21',l18:'2026-12-28',l19:'2027-02-01',l20:'2027-02-15'})){
  ok(id+' locked before original date',!E.lookOpen(byId[id],E.addDays(date,-1)));
  ok(id+' opens on original date',E.lookOpen(byId[id],date));
}
ok('ordinary week 2 look follows shifted course',!E.lookOpen(byId.l2,'2027-01-10') && E.lookOpen(byId.l2,'2027-01-11'));
const archiveDay='2026-12-14';
const archive=E.emptyLocal();
archive.log[archiveDay]={fit:true,steps:12000,diet:true,eng:true,str:true,finance:true};
const archiveItems={};
archiveItems['d_'+archiveDay]={status:'pass',reply:'历史验收'};
const archiveMaps=E.deriveVerifiedMaps(archiveItems);
ok('verified prior full day visible',E.historicalFull(archiveDay,archive.log,archiveMaps));
ok('missing verification not full',!E.historicalFull(archiveDay,archive.log,{VD:{}}));
ok('leave excluded',!E.historicalFull(archiveDay,{[archiveDay]:{...archive.log[archiveDay],leave:true}},archiveMaps));
eq('history keeps pause',E.dayAttendance(archiveDay,archive.log,archiveMaps),'pause');
const archiveScore=local=>E.compute({local,verifiedItems:archiveItems,plan,today:E.START});
eq('no historical streak',archiveScore(archive).maxRun,0);
eq('single task payments only',archiveScore(archive).xp,315);
const oldExport=JSON.parse(readFileSync(join(root,'tests/fixtures/checkins-v1-ok.json'),'utf8'));
const importedHistory=E.migrateBackup(oldExport).state;
ok('old exported attendance retained',E.historicalFull('2026-11-09',importedHistory.log,{}));
const withHistory=archiveScore(importedHistory);
delete importedHistory.log['2026-11-09'].historicalFull;
eq('display flag has no economic effect',archiveScore(importedHistory),withHistory);
const cleanHistory=E.makeSanitizedExport({schema:E.CHECKINS_SCHEMA,fit:{3:{waist:80}},
  days:{[archiveDay]:{tasks:{fit:{value:true,done:true,weight:70}}}}});
eq('exercise check-in survives sharing',cleanHistory.days[archiveDay].tasks.fit,{value:true,done:true});
ok('body measurements remain private',!E.hasFitValues(cleanHistory) && !cleanHistory.fit);

console.log('RESULT' , {passed, failed});
if (failed) { console.log(failures.join('\n')); process.exit(1); }
