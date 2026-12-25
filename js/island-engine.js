/* 冒险岛正式版核心逻辑。
   浏览器和 Node 都能直接加载，不需要打包。
   负责：计划与本机状态分离、正式验收解析、统一奖励计算、备份校验与迁移、导入快照。 */
(function (root) {
  "use strict";

  const E = {};
  E.APP_VERSION = "official-v1.1-tech-20270104-r2";
  E.PLAN_VERSION = "v1.1-tech-2027-01-04-r1";
  E.STATE_VERSION = 2;
  /* 正式站必须继续使用历史存档键 maoxian-dao-preview-*，以便用户打开后仍能看到原有进度。
     不得改用预览专用键 maoxian-dao-v44-preview-*，也不得读写旧站 quest-island-*、
     上一版预览 maoxian-dao-v32-preview-* 或本轮预览 maoxian-dao-v44-preview-*。
     其他站点进度只能由用户主动选择备份文件后导入。 */
  E.STORAGE_KEY = "maoxian-dao-preview-v1";
  E.TAB_KEY = "maoxian-dao-preview-tab";
  E.SNAPSHOT_KEY = "maoxian-dao-preview-rollback-v1";
  E.VERIFIED_CACHE_KEY = "maoxian-dao-preview-verified-v1";
  E.OLD_SITE_KEYS = ["quest-island-v1", "quest-island-tab", "quest-island-rollback-v1"];
  E.OFFICIAL_SITE_KEYS = ["maoxian-dao-preview-v1", "maoxian-dao-preview-tab", "maoxian-dao-preview-rollback-v1", "maoxian-dao-preview-verified-v1"];
  E.V32_PREVIEW_KEYS = ["maoxian-dao-v32-preview-v1", "maoxian-dao-v32-preview-tab", "maoxian-dao-v32-preview-rollback-v1", "maoxian-dao-v32-preview-verified-v1"];
  E.V44_PREVIEW_KEYS = ["maoxian-dao-v44-preview-v1", "maoxian-dao-v44-preview-tab", "maoxian-dao-v44-preview-rollback-v1", "maoxian-dao-v44-preview-verified-v1"];
  E.FOREIGN_STORAGE_KEYS = E.OLD_SITE_KEYS.concat(E.V32_PREVIEW_KEYS, E.V44_PREVIEW_KEYS);
  E.FULL_ATTEND_COIN = 15;
  E.SEVEN_STREAK_COIN = 60;
  E.TASK_COIN = 45;
  E.BACKUP_SCHEMA = "quest-island-backup/v1";
  E.CHECKINS_SCHEMA = "quest12-checkins/v1";
  E.VERIFIED_SCHEMA = "quest-island-verified/v1";

  /* V1.1 新周期：正式 Week01 从 2027-01-04 起共 84 天，至 2027-03-28。
     Week00（12/11–12/13）为测试周，可展示任务但不计正式积分。
     历史缓冲期常量保留，仅用于解读旧验收编号，不再作为新周期暂停日。 */
  // 计分和历史验收按实际日期保留，课程起点单独调整。
  E.REWARD_START = "2026-12-14";
  E.MOVE_START = "2026-12-25";
  E.TRACK_END = "2027-09-12";
  E.isDeferred = day => day >= E.REWARD_START && day < E.START;
  E.START = "2027-01-04";
  E.CYCLE_START = "2027-01-04";
  E.CYCLE_END = "2027-03-28";
  E.WEEK0_START = "2026-12-11";
  E.WEEK0_END = "2026-12-13";
  E.REV = "2026-11-11";
  E.REV2 = "2026-11-23";
  E.REV3 = "2026-12-03";
  E.PLAN_DAYS = 84;
  E.TASK_SHIFT_START = "2026-11-26";
  E.TASK_SHIFT_DAYS = 7;
  E.BUFFER_START = "2026-11-26";
  E.BUFFER_END = "2026-12-02";
  E.LEGACY_START = "2026-11-09";
  E.PLAN_PAUSES = [];
  E.LEGACY_PLAN_PAUSES = [
    { date: "2026-11-26", label: "技术故障缓冲期" },
    { date: "2026-11-27", label: "claude灾难日" },
    { date: "2026-11-28", label: "技术故障缓冲期" },
    { date: "2026-11-29", label: "技术故障缓冲期" },
    { date: "2026-11-30", label: "技术故障缓冲期" },
    { date: "2026-12-01", label: "技术故障缓冲期" },
    { date: "2026-12-02", label: "技术故障缓冲期" }
  ];

  E.OLD_DAILY = [
    {id:"fit",  ico:"💪", name:"晨练（旧规则）", kind:"t", goal:45, unit:"分钟", coin:20, stat:"体力", meta:"计时 · 满 45 分钟"},
    {id:"steps",ico:"👟", name:"12000 步", kind:"t", goal:12000, unit:"步", coin:15, stat:"体力", meta:"计数 · 满 12000 步"},
    {id:"diet", ico:"🥗", name:"控制饮食", kind:"c", coin:10, stat:"体力", meta:"打卡"},
    {id:"eng",  ico:"🗣️", name:"ChatGPT 英语", kind:"c", coin:20, stat:"语言", meta:"打卡"},
    {id:"edit", ico:"🎬", name:"剪映（旧规则）", kind:"t", goal:30, unit:"分钟", coin:20, stat:"创作", meta:"计时 · 满 30 分钟"},
    {id:"ai",   ico:"🧠", name:"用其他 AI 做一件事", kind:"c", coin:10, stat:"智识", meta:"打卡"},
    {id:"cc",   ico:"🗝️", name:"AI 编程助手 / GitHub 练习", kind:"v", coin:35, stat:"技术", meta:"验收 · 确认后发金币"}
  ];
  E.DAILY_V2 = [
    {id:"fit",  ico:"💪", name:"晨练：波比 + 力量", kind:"c", coin:20, stat:"体力", meta:"打卡 · 100 个简易波比 + 一组自重力量（俯卧撑 15、深蹲 20、平板支撑 45 秒、弓步每条腿 10），两项都做完；酸痛日可用 ≥1 小时健步走代替力量"},
    {id:"steps",ico:"👟", name:"12000 步", kind:"t", goal:12000, unit:"步", coin:15, stat:"体力", meta:"计数 · 以手机或手环为准，满 12000 才算"},
    {id:"diet", ico:"🥗", name:"控制饮食", kind:"c", coin:10, stat:"体力", meta:"打卡 · 按自己的饮食计划执行并记下"},
    {id:"eng",  ico:"🗣️", name:"ChatGPT 英语", kind:"c", coin:20, stat:"语言", meta:"打卡 · 固定流程：让 ChatGPT 扮演本周场景里的对方，英文对话 10 轮 → 让它列出你的 3 个错误 → 你把这 3 句改对后重说一遍；每周至少 5 天"},
    {id:"cc",   ico:"🗝️", name:"今日主任务", kind:"v", coin:50, stat:"技术", meta:"验收 · 按下面「今天的任务」做，把证明发给 ChatGPT 做正式验收"}
  ];
  E.DAILY = [
    {id:"fit",  ico:"💪", name:"晨练：波比 + 力量", kind:"c", coin:45, stat:"体力", meta:"打卡 · 100 个简易波比 + 一组自重力量（俯卧撑 15、深蹲 20、平板支撑 45 秒、弓步每条腿 10），两项都做完；酸痛日可用 ≥1 小时健步走代替力量；去健身房的日子可用健身房训练代替"},
    {id:"steps",ico:"👟", name:"12000 步", kind:"t", goal:12000, unit:"步", coin:45, stat:"体力", meta:"计数 · 以手机或手环为准，满 12000 才算"},
    {id:"diet", ico:"🥗", name:"控制饮食", kind:"c", coin:45, stat:"体力", meta:"打卡 · 按自己的饮食计划执行并记下"},
    {id:"eng",  ico:"🗣️", name:"ChatGPT 英语", kind:"c", coin:45, stat:"语言", meta:"打卡 · 固定流程：让 ChatGPT 扮演本周场景里的对方，英文对话 10 轮 → 让它列出你的 3 个错误 → 你把这 3 句改对后重说一遍；每周至少 5 天"},
    {id:"cc",   ico:"🗝️", name:"今日主任务", kind:"v", coin:45, stat:"技术", meta:"验收 · 按下面「今天的任务」做，把证明发给 ChatGPT 做正式验收；周验收不另发重复奖励"},
    {id:"str",  ico:"🧘", name:"睡前拉伸 20 分钟", kind:"c", coin:45, stat:"体力", meta:"打卡 · 睡前拉伸满 20 分钟"}
  ];
  E.FINANCE = {id:"finance", ico:"💹", name:"财务/财报分析学习", kind:"c", coin:45, stat:"智识", meta:"打卡 · 30–45 分钟，按已有财报课程学习（正式授课、计算、复述/问答）；同一天多课不重复计次；每周至少 5 个不同日期，满 5 天后其余日子不要求该项（超额完成仍记进度并发金币）；第 3 周过渡期（12/3–12/6）满 4 天即可。新周期计分日与其他计入任务同额发 45 金币；Week 00 测试周不计分"};
  E.DAILY_V3 = E.DAILY.concat([E.FINANCE]);
  E.LEGACY_EXTRA = [
    {id:"edit", kind:"t", goal:30, coin:20, stat:"创作"},
    {id:"ai",   kind:"c", coin:10, stat:"智识"}
  ];
  /* who:"claude" 是历史兼容字段，只表示该关需要正式验收，并不要求用户使用 Claude 或 Claude Code。第 1–2 周关卡名称保留历史称呼。 */
  E.WEEKLY_OLD = [
    {id:"quest", ico:"🗝️", name:"周 Claude Code 关", coin:100, stat:"技术", who:"claude", verify:true, boss:true},
    {id:"git",   ico:"🐙", name:"周 GitHub 关",      coin:80,  stat:"技术", who:"claude", verify:true, boss:true},
    {id:"m_gpt", ico:"🤖", name:"ChatGPT 交付",     coin:25,  stat:"智识", who:"claude", verify:true},
    {id:"m_gem", ico:"✨", name:"Gemini 交付",      coin:25,  stat:"智识", who:"claude", verify:true},
    {id:"m_grok",ico:"⚡", name:"Grok 交付",        coin:25,  stat:"智识", who:"claude", verify:true},
    {id:"pub",   ico:"🎬", name:"发一条视频（可选）", coin:80,  stat:"创作", opt:true},
    {id:"review",ico:"📝", name:"周复盘六行",       coin:30,  stat:"意志"}
  ];
  E.WEEKLY_NEW = [
    {id:"content",ico:"🎬", name:"内容关",          coin:0, stat:"创作", who:"claude", verify:true, opt:true},
    {id:"quest", ico:"🗝️", name:"周技术验收",  coin:0,  stat:"技术", who:"claude", verify:true, boss:true},
    {id:"git",   ico:"🐙", name:"市场/开源样本",       coin:0,  stat:"技术", who:"claude", verify:true, opt:true},
    {id:"m_ai",  ico:"🤖", name:"三 AI 复盘",        coin:0,  stat:"智识", who:"claude", verify:true},
    {id:"tool_gpt", ico:"🔎", name:"ChatGPT 情报探索", coin:0, stat:"智识", who:"claude", verify:true},
    {id:"tool_grok", ico:"🔎", name:"Grok 情报探索", coin:0, stat:"智识", who:"claude", verify:true},
    {id:"tool_gem", ico:"🔎", name:"Gemini 情报探索", coin:0, stat:"智识", who:"claude", verify:true},
    {id:"prod",  ico:"📦", name:"产品关",          coin:0, stat:"智识", who:"claude", verify:true, opt:true},
    {id:"swim",  ico:"🏊", name:"游泳 ≥2500 米 + 健身房 ≥2 次", coin:45, stat:"体力"},
    {id:"review",ico:"📝", name:"周复盘六行",       coin:0,  stat:"意志"}
  ];
  E.WEEKLY = [...E.WEEKLY_OLD, ...E.WEEKLY_NEW.filter(t => !E.WEEKLY_OLD.some(o => o.id === t.id))];
  E.STATS = ["体力","语言","创作","技术","智识","意志"];
  E.LEVELS = [0,150,400,750,1200,1750,2400,3200,4100,5100,6300,7600,9000];
  E.TITLES = ["新手村民","见习冒险者","晨练学徒","剪辑新秀","双语旅人","AI 学者","工具匠人","频道开拓者","Skill 炼金师","一人公司船长","自律骑士","十二周传奇","冒险岛之王"];
  E.EXTRA_COIN = 60;
  E.LOOKS = [
    {id:"l1",  name:"星舰观测舱",   desc:"银色机能 · 观景舷窗", price:300, wk:1},
    {id:"l2",  name:"丝绒指令沙龙", desc:"深红丝绒 · 指令沙发", price:350, wk:2},
    {id:"l3",  name:"霓虹连接舱",   desc:"霓虹紧身 · 发光线缆", price:400, wk:3},
    {id:"l4",  name:"暗夜评审席",   desc:"黑色长袍 · 审判之椅", price:450, wk:4},
    {id:"l5",  name:"蒸汽仓库",     desc:"皮质护目 · 黄铜机器", price:500, wk:5},
    {id:"l6",  name:"岔路魅影",     desc:"紫色长裙 · 分叉回廊", price:550, wk:6},
    {id:"l7",  name:"夜色集市",     desc:"薄纱金饰 · 灯笼夜市", price:600, wk:7},
    {id:"l8",  name:"密室钥匙",     desc:"锁链黑裙 · 保险库门", price:700, wk:8},
    {id:"l9",  name:"禁书阅览室",   desc:"白衫眼镜 · 高架书架", price:750, wk:9},
    {id:"l10", name:"霓虹网页工坊", desc:"线路外套 · 全息键盘", price:800, wk:10},
    {id:"l11", name:"数据流光",     desc:"银色长裙 · 机房光流", price:850, wk:11},
    {id:"l12", name:"终章加冕",     desc:"蓝金礼服 · 王座加冕", price:1000, wk:12},
    {id:"l13", name:"晨练达人",   desc:"晨练累计 30 天自动解锁", auto:x=>x.fitDays>=30, cond:"晨练 "},
    {id:"l14", name:"英语旅人",   desc:"英语累计 30 天自动解锁", auto:x=>x.engDays>=30, cond:"英语 "},
    {id:"l15", name:"拓展探险家", desc:"完成 5 个拓展任务自动解锁", auto:x=>x.extrasDone>=5, cond:"拓展 "},
    {id:"l16", name:"午夜特工",   desc:"集齐图鉴 8/8 解锁的特典", hidden:true},
    {id:"l17", name:"圣诞特典", desc:"圣诞老人主题节日特典", price:1500, wk:2, special:"holiday", opensOn:"2026-12-21"},
    {id:"l18", name:"新年特典", desc:"元旦 Happy New Year 特典", price:1600, wk:3, special:"holiday", opensOn:"2026-12-28"},
    {id:"l19", name:"春节特典", desc:"春节饺子铺特典", price:2000, wk:8, special:"holiday", opensOn:"2027-02-01"},
    {id:"l20", name:"元宵特典", desc:"元宵灯笼夜景特典", price:1700, wk:10, special:"holiday", opensOn:"2027-02-15"},
    {id:"l21", name:"电梯战神", desc:"电梯隐藏款", price:1600, wk:4, special:"secret"},
    {id:"l22", name:"蒙眼诱惑", desc:"蒙眼比耶隐藏款", price:1700, wk:6, special:"secret"},
    {id:"l23", name:"泳池春光", desc:"泳池边隐藏款", price:1800, wk:8, special:"secret"},
    {id:"l24", name:"出水芙蓉", desc:"浴缸出水隐藏款", price:2000, wk:12, special:"secret"}
  ];
  E.LEGACY = {cap:120,phones:300,wizard:900,crown:2200,track:200,hoodie:450,cape:1200,staff:1100,robot:800,dragon:1600,stars:1000,
    shades:150,earrings:200,beret:400,fedora:900,trench:300,leather:500,suit:900,tech:1200,gown:1500,coffee:100,mic:250,camera:600,laptop:900,cat:350,dog:800,drone:1500,city:400,neon:700,sunset:1000,car:2000};
  // 节日特典沿用平移前各周首日，普通造型仍按当前课程周开放。
  E.lookOpen = function lookOpen(item, today){
    if(item.opensOn) return today >= item.opensOn;
    return !!item.wk && Math.max(1,Math.min(12,E.weekOf(today))) >= item.wk;
  };
  E.CARDS = [
    {id:"c1", name:"第一次全勤", hint:"任意一天应做项全部完成", ok:x=>x.maxRun>=1},
    {id:"c2", name:"首条视频", hint:"完成一次「发一条视频」", ok:x=>x.pubs>=1},
    {id:"c3", name:"七日连击", hint:"连续 7 天全勤", ok:x=>x.maxRun>=7},
    {id:"c4", name:"第一个 Boss", hint:"通过第 4 周 Boss（两关都过）", ok:x=>x.bossW.includes(4)},
    {id:"c5", name:"晋升 LV5", hint:"等级达到 5", ok:x=>x.lv>=5},
    {id:"c6", name:"二十一天", hint:"连续 21 天全勤", ok:x=>x.maxRun>=21},
    {id:"c7", name:"晋升 LV10", hint:"等级达到 10", ok:x=>x.lv>=10},
    {id:"c8", name:"十二周通关", hint:"通过第 12 周 Boss（两关都过）", ok:x=>x.bossW.includes(12)}
  ];
  E.REAL = [
    {id:"lv3",  name:"升到 LV3",  hint:"小奖励", ok:x=>x.lv>=3},
    {id:"lv6",  name:"升到 LV6",  hint:"小奖励", ok:x=>x.lv>=6},
    {id:"lv9",  name:"升到 LV9",  hint:"小奖励", ok:x=>x.lv>=9},
    {id:"lv12", name:"升到 LV12", hint:"小奖励", ok:x=>x.lv>=12},
    {id:"b4",   name:"打败第 4 周 Boss", hint:"中等奖励", ok:x=>x.bossW.includes(4)},
    {id:"b8",   name:"打败第 8 周 Boss", hint:"中等奖励", ok:x=>x.bossW.includes(8)},
    {id:"fin",  name:"第 12 周验收通过", hint:"大奖励，事先记下", ok:x=>x.bossW.includes(12)}
  ];

  E.SCHEMA_LABELS = {
    "quest-island-backup/v1": "旧版冒险岛备份（quest-island-backup/v1）",
    "quest12-checkins/v1": "进度导出（quest12-checkins/v1）"
  };

  E.INCOMPAT = {
    "quest-island-backup/v1": [
      "不会改网上的正式计划，也不会改正式验收清单。",
      "如果备份是较早时候导出的，那之后新打的卡不会出现在这份文件里。"
    ],
    "quest12-checkins/v1": [
      "不含临时任务。",
      "不含周复盘里登记的身体数据。",
      "不含产品任务「提前到哪一周」的安排。",
      "不含「现实奖励」里自己填写的内容和是否已兑现。",
      "不含提交验收时填写的网址和说明（只会尽量标出当时已提交、还在等待的状态）。",
      "文件里附带的计划快照不会覆盖网上的正式计划。",
      "文件里的金币、经验、等级只是导出时算出来的参考数字，导入后会按打卡记录 + 网上正式验收 + 统一规则重新计算。"
    ]
  };

  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const EXTRA_ID_RE = /^E\d+$/;
  const STATUS_OK = { pending:1, fail:1, pass:1 };
  const VERIFIED_KEY_RE = /^(d_\d{4}-\d{2}-\d{2}|w\d+_\w+|x_E\d+|t_\w+)$/;


  function isObj(v){ return !!v && typeof v === "object" && !Array.isArray(v); }
  function isStr(v){ return typeof v === "string"; }
  function isBool(v){ return typeof v === "boolean"; }
  function isNum(v){ return typeof v === "number" && Number.isFinite(v); }

  E.isPlainObject = isObj;

  E.todayStr = function todayStr(now){
    const d = now ? new Date(now) : new Date();
    return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
  };
  E.addDays = function addDays(s,n){
    const [y,m,d]=s.split("-").map(Number);
    const t=new Date(y,m-1,d+n);
    return t.getFullYear()+"-"+String(t.getMonth()+1).padStart(2,"0")+"-"+String(t.getDate()).padStart(2,"0");
  };
  E.diffDays = function diffDays(a,b){
    const p=s=>{const[y,m,d]=s.split("-").map(Number);return Date.UTC(y,m-1,d)};
    return Math.round((p(b)-p(a))/864e5);
  };
  E.isPlanPause = function isPlanPause(day){
    return E.isDeferred(day) || E.PLAN_PAUSES.some(p => p.date === day);
  };
  E.isWeek0 = function isWeek0(day){
    return !!day && day >= E.WEEK0_START && day <= E.WEEK0_END;
  };
  E.isCycleDay = function isCycleDay(day){
    return !!day && day >= E.CYCLE_START && day <= E.CYCLE_END;
  };
  /* Asia/Shanghai 当天 00:00 的 epoch ms。周验收/本地周自检用它区分上一周期历史与 Week00 起的提前完成。 */
  E.shanghaiMidnightMs = function shanghaiMidnightMs(day){
    const [y,m,d]=String(day||"").split("-").map(Number);
    if(!y||!m||!d) return NaN;
    return Date.UTC(y, m-1, d) - 8*3600*1000;
  };
  E.preWeek0CutoffMs = function preWeek0CutoffMs(){
    return E.shanghaiMidnightMs(E.WEEK0_START);
  };
  /* 旧周期本地周记录没有 at；保留在 wk 里不删，但不进入新周期完成态与金币。Week00 起点的 at 起算有效。 */
  E.isCycleLocalWeekly = function isCycleLocalWeekly(entry){
    return !!(entry && typeof entry.at === "number" && entry.at >= E.preWeek0CutoffMs());
  };
  /* 新周期本地周自检单独放在 wk[w].cur，避免给整周对象盖 at 时把旧周期的 swim/review/pub 重新算进新周期。
     没有 cur 时，仍承认上一版预览写下的顶层标记：顶层 at 不早于 Week00。 */
  E.cycleLocalWeeklyFlags = function cycleLocalWeeklyFlags(entry){
    if(!entry || typeof entry !== "object") return null;
    if(entry.cur && typeof entry.cur === "object"){
      if(typeof entry.cur.at === "number" && entry.cur.at < E.preWeek0CutoffMs()) return null;
      return { pub:!!entry.cur.pub, review:!!entry.cur.review, swim:!!entry.cur.swim };
    }
    if(!E.isCycleLocalWeekly(entry)) return null;
    return { pub:!!entry.pub, review:!!entry.review, swim:!!entry.swim };
  };
  E.toggleCycleWeekly = function toggleCycleWeekly(wk, w, id, now){
    const e = wk[w] || (wk[w] = {});
    let cur = e.cur;
    if(!cur || typeof cur !== "object"){
      cur = {};
      if(!e.cur && E.isCycleLocalWeekly(e)){
        if(e.pub) cur.pub = true;
        if(e.review) cur.review = true;
        if(e.swim) cur.swim = true;
      }
      e.cur = cur;
    }
    if(cur[id]) delete cur[id];
    else cur[id] = true;
    cur.at = typeof now === "number" ? now : Date.now();
    return !!cur[id];
  };
  E.pauseLabel = function pauseLabel(day){
    if (E.isWeek0(day)) return "Week 00 测试周";
    if(E.isDeferred(day)) return day<E.MOVE_START ? "计划延期历史" : "电脑迁移特殊期";
    const p = E.PLAN_PAUSES.find(x => x.date === day);
    return p ? p.label : "";
  };
  E.pauseOffset = function pauseOffset(day){
    let n = 0;
    for (const p of E.PLAN_PAUSES) if (day > p.date) n++;
    return n;
  };
  E.planDate = function planDate(day){
    const n = E.pauseOffset(day);
    return n ? E.addDays(day, -n) : day;
  };
  E.planEnd = function planEnd(){
    return E.addDays(E.START, E.PLAN_DAYS - 1 + E.PLAN_PAUSES.length);
  };
  /* pause 日也走 planDate，避免用日历日期把 11/30–12/2 误判进第 4 周。
     七天缓冲的 pauseOffset 会把这些日子映射回第 3 周的计划日。 */
  E.weekOf = function weekOf(s){
    if (E.isWeek0(s)) return 0;
    if (s > E.TRACK_END) return 37;
    if (s < E.START) return 0;
    return Math.floor(E.diffDays(E.START, E.planDate(s))/7)+1;
  };
  /* 四个字段必须分开，禁止对全部旧验收键统一加 7 天。
     - originalPlanDate：plan.json 原始未偏移日期（12/03 起 = 新日期 - 7）
     - officialVerifiedDay：旧正式站验收编号日期（11/26 为 -7，11/28 起为 -6，因正式站已含 11/27 暂停偏移）
     - 新版计划日期：调用方传入的 V4.4 日历日
     - 实际完成日期：用户提交，引擎不改写 */
  E.originalPlanDate = function originalPlanDate(day){
    if (!day || day <= "2026-11-25") return day;
    if (day >= E.BUFFER_START && day <= E.BUFFER_END) return null;
    if (day >= E.REWARD_START) return day;
    if (day >= "2026-12-03") return E.addDays(day, -E.TASK_SHIFT_DAYS);
    return day;
  };
  E.officialVerifiedDay = function officialVerifiedDay(day){
    if (!day || day <= "2026-11-25") return day;
    if (day >= E.REWARD_START) return day;
    if (day >= E.BUFFER_START && day <= E.BUFFER_END) return null;
    if (day === "2026-12-03") return "2026-11-26";
    if (day >= "2026-12-04") return E.addDays(day, -6);
    return day;
  };
  E.legacySourceDate = function legacySourceDate(day){
    return E.officialVerifiedDay(day);
  };
  E.canonicalVerifiedDay = function canonicalVerifiedDay(officialDay){
    if (!officialDay || officialDay <= "2026-11-25") return officialDay;
    /* 新周期验收编号与日历日一致，不再做旧缓冲期 +6 映射。 */
    if (officialDay >= E.REWARD_START) return officialDay;
    if (officialDay === "2026-11-27") return officialDay;
    if (officialDay === "2026-11-26") return "2026-12-03";
    if (officialDay >= "2026-11-28") return E.addDays(officialDay, 6);
    return officialDay;
  };
  E.priorLessonDay = function priorLessonDay(day){
    if(!E.isCycleDay(day)) return null;
    const old=E.addDays(day,-E.diffDays(E.REWARD_START,E.START));
    return E.isDeferred(old)?old:null;
  };
  E.dayVerifyKey = function dayVerifyKey(day){
    if (!day || E.isPlanPause(day) || E.isWeek0(day)) return null;
    if (day >= E.CYCLE_START) return "d_" + day;
    const official = E.officialVerifiedDay(day);
    return official ? "d_" + official : "d_" + day;
  };
  E.taskIdentity = function taskIdentity(v44Date){
    return {
      originalPlanDate: E.originalPlanDate(v44Date),
      officialVerifiedDay: E.officialVerifiedDay(v44Date),
      officialVerifiedKey: E.dayVerifyKey(v44Date),
      v44PlanDate: v44Date
    };
  };
  E.dayTask = function dayTask(day, days){
    if (E.isPlanPause(day)) return null;
    if (E.isWeek0(day)){
      const w0 = (E._plan && E._plan.WEEK0) || [];
      const hit = w0.find(x => x && x.date === day);
      return hit ? { t: hit.t, s: hit.s, p: hit.p || "" } : null;
    }
    const DAYS = days || (E._plan && E._plan.DAYS);
    if (!DAYS) return null;
    const w = E.weekOf(day);
    if (w<1 || w>12) return null;
    const pd = E.planDate(day);
    const [y,m,d] = pd.split("-").map(Number);
    return DAYS[w-1][(new Date(y, m-1, d).getDay()+6)%7];
  };
  E.weekSpan = function weekSpan(w){
    const end = E.TRACK_END;
    let first=null, last=null, pauses=[];
    for (let d=E.START; d<=end; d=E.addDays(d,1)){
      if (E.weekOf(d)===w){
        if (!first) first=d;
        last=d;
        if (E.isPlanPause(d)) pauses.push(d);
      }
    }
    const fmt = s => {
      const parts=s.split("-");
      return `${Number(parts[1])}/${parts[2]}`;
    };
    let label = first && last ? `${fmt(first)}–${fmt(last)}` : "";
    if (pauses.length){
      const disaster = pauses.filter(d => E.pauseLabel(d) === "claude灾难日");
      const firstP = pauses[0], lastP = pauses[pauses.length-1];
      if (disaster.length && firstP <= disaster[0] && disaster[disaster.length-1] <= lastP && pauses.length > 1){
        label += `（${fmt(firstP)}–${fmt(lastP)} 技术故障缓冲期，其中 ${disaster.map(d => fmt(d)+" claude灾难日").join("、")}）`;
      } else {
        label += "（" + pauses.map(d => `${fmt(d)} ${E.pauseLabel(d)}`).join("、") + "）";
      }
    }
    return { start:first, end:last, pauses, label };
  };
  E.fmtDate = function fmtDate(s){
    const[y,m,d]=s.split("-").map(Number);
    const w="日一二三四五六"[new Date(y,m-1,d).getDay()];
    return `${m}月${d}日 周${w}`;
  };
  E.validDate = function validDate(s){
    if(!DATE_RE.test(s)) return false;
    const[y,m,d]=s.split("-").map(Number);
    const t=new Date(y,m-1,d);
    return t.getFullYear()===y && t.getMonth()===m-1 && t.getDate()===d;
  };
  E.rulesFor = function rulesFor(day){ return day<E.REV?E.OLD_DAILY:day<E.REV2?E.DAILY_V2:day<E.REV3?E.DAILY:E.DAILY_V3; };
  E.needsVerify = function needsVerify(t){ return !!(t && (t.verify || t.who==="claude" || t.kind==="v")); };

  E.setPlan = function setPlan(plan){ E._plan = plan || null; return E._plan; };
  E.getPlan = function getPlan(){ return E._plan || null; };

  E.isToolQuest = function isToolQuest(id){
    return id==="tool_gpt" || id==="tool_grok" || id==="tool_gem";
  };
  E.weeklyFor = function weeklyFor(w, prodW){
    const PW = prodW !== undefined ? prodW : ((E._plan && (E._plan.PROD || E._plan.PROD_W)) || []);
    /* 新周期 W01–W12 都用新周任务，避免第 1–2 周沿用旧周任务并让旧验收再次加分。 */
    return E.WEEKLY_NEW.filter(t => {
      if (t.id==="prod") return !!PW[w-1];
      /* 历史周不新增探索关必做项；第 3 周起出现，过渡周不追罚（opt）。 */
      if (E.isToolQuest(t.id)) return w>=3;
      return true;
    }).map(t => {
      let out = t;
      if (w===3 && E.isToolQuest(t.id)) out = Object.assign({}, out, {opt:true, trans:true});
      /* V1.1：内容关/视频不是新周期强制技术任务；始终可选。 */
      if (t.id==="content") out = Object.assign({}, out, {opt:true});
      return out;
    });
  };

  E.emptyLocal = function emptyLocal(){
    return { v:E.STATE_VERSION, log:{}, wk:{}, ex:{}, sub:{}, pro:{}, pr:{}, tmp:{}, fit:{}, ail:{}, savedAt:0 };
  };

  E.normalizeLocal = function normalizeLocal(d){
    const base = E.emptyLocal();
    if(!isObj(d)) return base;
    base.v = E.STATE_VERSION;
    base.log = isObj(d.log) ? d.log : {};
    base.wk = isObj(d.wk) ? d.wk : {};
    base.ex = isObj(d.ex) ? d.ex : {};
    base.sub = isObj(d.sub) ? d.sub : {};
    base.pro = isObj(d.pro) ? d.pro : {};
    base.pr = isObj(d.pr) ? d.pr : {};
    base.tmp = isObj(d.tmp) ? d.tmp : {};
    base.fit = isObj(d.fit) ? d.fit : {};
    base.ail = isObj(d.ail) ? d.ail : {};
    base.savedAt = isNum(d.savedAt) ? d.savedAt : Date.now();
    return base;
  };

  E.packLocal = function packLocal(parts){
    return E.normalizeLocal(Object.assign({}, parts, { v:E.STATE_VERSION, savedAt: parts && parts.savedAt || Date.now() }));
  };

  E.clone = function clone(v){
    return JSON.parse(JSON.stringify(v));
  };

  E.parseVerified = function parseVerified(doc){
    const fail = function(errors){
      return { ok:false, errors:errors, items:null, maps: emptyMaps(), updatedAt:"", note:"", schema:"" };
    };
    if(!isObj(doc)) return fail(["验收清单不是有效的对象"]);
    if(doc.schema !== E.VERIFIED_SCHEMA) return fail(["验收清单缺少或不匹配 schema（需要 "+E.VERIFIED_SCHEMA+"）"]);
    if(!Object.prototype.hasOwnProperty.call(doc, "items") || !isObj(doc.items)){
      return fail(["验收清单缺少 items，或 items 不是对象"]);
    }
    const items = doc.items;
    const keys = Object.keys(items);
    if(!keys.length) return fail(["验收清单的 items 是空的"]);
    const errors = [];
    for(const [k,v] of Object.entries(items)){
      if(!isStr(k) || !VERIFIED_KEY_RE.test(k)) errors.push("验收编号「"+k+"」无效");
      if(!isObj(v)) { errors.push("验收条目「"+k+"」格式不对"); continue; }
      if(!STATUS_OK[v.status]) errors.push("验收条目「"+k+"」缺少状态，或状态不是 pending、fail 或 pass");
      if(!isStr(v.reply)) errors.push("验收条目「"+k+"」缺少结论");
      if(v.at != null && !(isNum(v.at) || isStr(v.at))) errors.push("验收条目「"+k+"」的时间格式不对");
    }
    if(errors.length) return fail(errors);
    return { ok:true, errors:[], items, maps: E.deriveVerifiedMaps(items), updatedAt:doc.updatedAt||"", note:doc.note||"", schema:doc.schema };
  };

  function emptyMaps(){ return { V:{}, VG:{}, VD:{}, VM:{}, VE:{}, VT:{} }; }

  E.deriveVerifiedMaps = function deriveVerifiedMaps(items){
    const maps = emptyMaps();
    if(!isObj(items)) return maps;
    for(const [key,s] of Object.entries(items)){
      if(!s || s.status!=="pass") continue;
      const r = s.reply || "已验收";
      let m;
      if(m=key.match(/^d_(\d{4}-\d{2}-\d{2})$/)){
        if(m[1]==="2026-11-27") continue;
        if(E.isWeek0(m[1])) continue;
        const canon = E.canonicalVerifiedDay(m[1]);
        if(!maps.VD[canon]) maps.VD[canon]=r;
      }
      else if(m=key.match(/^x_(E\d+)$/)) maps.VE[m[1]]=r;
      else if(m=key.match(/^t_(\w+)$/)) maps.VT[m[1]]=r;
      else if(m=key.match(/^w(\d+)_(\w+)$/)){
        /* 上一周期的周验收编号与新周期 W01–W12 相同。Week00 之前的验收只留在历史清单里；Week00 起的提前验收仍有效。 */
        if(typeof s.at==="number" && s.at < E.preWeek0CutoffMs()) continue;
        const w=+m[1], id=m[2];
        if(id==="quest") maps.V[w]=r;
        else if(id==="git") maps.VG[w]=r;
        else (maps.VM[w]||(maps.VM[w]={}))[id]=r;
      }
    }
    return maps;
  };

  E.verifiedOK = function verifiedOK(id, w, maps){
    if(!maps) return false;
    if(id==="quest") return maps.V[w];
    if(id==="git") return maps.VG[w];
    return maps.VM[w] && maps.VM[w][id];
  };

  E.derivePlayState = function derivePlayState(local){
    const L = E.normalizeLocal(local);
    const S = {
      log: L.log,
      weekly: {},
      owned: Array.isArray(L.pro.owned) ? L.pro.owned : [],
      look: L.pro.look || "l1",
      spent: Number(L.pro.spent) || 0,
      real: (L.pro.real && typeof L.pro.real==="object") ? L.pro.real : {},
      extra: {},
      extraNo: {}
    };
    for(const [w,e] of Object.entries(L.wk)){
      if(e && e.no) S.extraNo[w] = true;
      /* 旧存档 wk 周号与新周期碰撞；旧标记留在原处，只读取新周期 cur，或无 cur 时的新周期顶层 at。 */
      const flags = E.cycleLocalWeeklyFlags(e);
      if(!flags) continue;
      S.weekly[w] = flags;
    }
    for(const [id,x] of Object.entries(L.ex).sort((a,b)=>(a[1]&&a[1].at||0)-(b[1]&&b[1].at||0))){
      if(!x) continue;
      (S.extra[x.week]||(S.extra[x.week]=[])).push(id);
    }
    return S;
  };

  E.deriveAll = function deriveAll(opts){
    const local = opts.local || E.emptyLocal();
    const items = opts.verifiedItems || {};
    const S = E.derivePlayState(local);
    const maps = E.deriveVerifiedMaps(items);
    return { S, V:maps.V, VG:maps.VG, VD:maps.VD, VM:maps.VM, VE:maps.VE, VT:maps.VT };
  };

  E.done = function done(t, e, day, maps){
    if(t.kind==="v"){
      if(E.isPlanPause(day) && !E.isDeferred(day)) return false;
      if(e && (e.rest_excused || e.health_excused) && E.isTaskExcused(t, day, {[day]:e})) return false;
      return !!(maps && maps.VD && maps.VD[day]);
    }
    if(!e) return false;
    if(t.id==="fit" && e.recovery_done && !e.fit) return false;
    if(E.isTaskExcused(t, day, {[day]:e}) && !e[t.id]) return false;
    const v = e[t.id];
    return t.kind==="t" ? (Number(v)||0)>=t.goal : !!v;
  };

  // 迁移期各自然周独立统计，不把所有第 0 周记录相加。
  function habitWeek(day){
    return day >= E.REWARD_START ? Math.floor(E.diffDays(E.START,day)/7)+1 : E.weekOf(day);
  }
  E.engDaysInWeek = function engDaysInWeek(day, exclude, log){
    const w = habitWeek(day);
    let n=0;
    for(const [d,e] of Object.entries(log||{})){
      if(d!==exclude && habitWeek(d)===w && (day<E.REWARD_START)===(d<E.REWARD_START) && e && e.eng) n++;
    }
    return n;
  };

  E.financeQuota = function financeQuota(day){
    if (day >= E.CYCLE_START) return 5;
    return E.weekOf(day)===3 ? 4 : 5;
  };
  E.financeDaysInWeek = function financeDaysInWeek(day, exclude, log){
    const w = habitWeek(day);
    let n=0;
    for(const [d,e] of Object.entries(log||{})){
      if(d===exclude || d<E.REV3 || (E.isPlanPause(d) && !E.isDeferred(d))) continue;
      if(habitWeek(d)===w && (day<E.REWARD_START)===(d<E.REWARD_START) && e && e.finance) n++;
    }
    return n;
  };
  E.financeProgressLabel = function financeProgressLabel(day, log){
    const n = E.financeDaysInWeek(day, null, log);
    if (E.financeQuota(day)===4) return "财务 "+n+"/4（过渡周）";
    return "财务 "+n+"/5";
  };

  E.INTEL_STATUS = {
    clue: "情报线索",
    sourced: "来源核实",
    adapted: "适配与安全检查",
    taught: "教学演示",
    reproduced: "用户独立复现",
    pass: "正式验收通过"
  };
  E.intelAwardsCoins = function intelAwardsCoins(status){
    /* V4.4 预览：探索关只记录进度，暂不发放 25 金币。 */
    return false;
  };
  E.aiLessonTopic = function aiLessonTopic(w, plan){
    const list = (plan || E._plan || {}).AI_LESSONS || [];
    const row = list[w-1];
    if (!row) return "";
    return row.topic || "";
  };
  E.aiLessonsInWeek = function aiLessonsInWeek(w, local){
    const row = local && local.ail && (local.ail[String(w)] || local.ail[w]);
    return Array.isArray(row) ? row.filter(x => x && (x.topic || x.recap)) : [];
  };
  E.aiLessonProgress = function aiLessonProgress(w, local, plan){
    const done = Math.min(3, E.aiLessonsInWeek(w, local).length);
    return { done, need: 3, topic: E.aiLessonTopic(w, plan), label: "AI 基础课 "+done+"/3" };
  };
  E.sharedProofKeys = function sharedProofKeys(sub, verifiedItems, week){
    const buckets = {};
    const add = (key, url) => {
      const u = String(url||"").trim();
      if (!u) return;
      (buckets[u]||(buckets[u]=[])).push(key);
    };
    const items = verifiedItems || {};
    const recs = sub || {};
    for (const [k,v] of Object.entries(recs)){
      if (!v || !String(k).startsWith("w"+week+"_")) continue;
      add(k, v.url || v.sourceUrl);
    }
    for (const [k,v] of Object.entries(items)){
      if (!v || !String(k).startsWith("w"+week+"_")) continue;
      add(k, v.url || v.sourceUrl);
    }
    return Object.values(buckets).filter(arr => {
      const uniq = [...new Set(arr)];
      return uniq.length > 1;
    });
  };

  E.logEntry = function logEntry(day, log){ return (log||{})[day] || {}; };
  E.isRecoveryMarked = function isRecoveryMarked(day, log){
    const e = E.logEntry(day, log);
    return !!(e.recovery_done || e.rest_excused || e.health_excused);
  };
  E.isTaskExcused = function isTaskExcused(t, day, log){
    const e = E.logEntry(day, log);
    const id = t && t.id;
    if(!id) return false;
    if(e["excuse_"+id] || e["health_excuse_"+id] || e["rest_excuse_"+id]) return true;
    if(e.rest_excused || e.health_excused){
      return id==="fit" || id==="steps" || id==="str" || id==="cc";
    }
    if(e.recovery_done && id==="fit") return true;
    return false;
  };

  E.required = function required(t, day, log){
    if(E.isDeferred(day) || (day>E.CYCLE_END && t.id==="cc")) return false;
    if(E.isPlanPause(day) && t.id==="cc") return false;
    if(E.isWeek0(day)) return false;
    return requiredOnActiveDay(t, day, log);
  };

  function requiredOnActiveDay(t, day, log){
    if(E.isTaskExcused(t, day, log)) return false;
    if(day>=E.REV && t.id==="eng" && !((log||{})[day]||{}).eng && E.engDaysInWeek(day, day, log)>=5) return false;
    if(t.id==="finance"){
      if(day<E.REV3) return false;
      if(!((log||{})[day]||{}).finance && E.financeDaysInWeek(day, day, log)>=E.financeQuota(day)) return false;
    }
    return true;
  }

  E.isLeave = function isLeave(day, log){ return !!((log||{})[day] && (log||{})[day].leave); };

  /* 保护日：其余适用任务均完成时，恢复/休息/健康豁免可桥接连击；缓冲日仍只按暂停处理，不与恢复重复计数。 */
  E.isProtectedDay = function isProtectedDay(day, log, maps){
    if(E.isPlanPause(day) || E.isLeave(day, log)) return false;
    if(!E.isRecoveryMarked(day, log)) return false;
    const e = (log||{})[day];
    return E.rulesFor(day).filter(t=>E.required(t, day, log)).every(t=>E.done(t, e, day, maps));
  };

  /* 暂停日、请假日、达标的恢复保护日可桥接连续全勤，但不是普通全勤。 */
  E.isStreakBridge = function isStreakBridge(day, log, maps){
    if(E.isPlanPause(day) || E.isLeave(day, log)) return true;
    if(maps) return E.isProtectedDay(day, log, maps);
    return E.isRecoveryMarked(day, log);
  };

  E.dayFull = function dayFull(day, log, maps){
    if(E.isPlanPause(day) || E.isWeek0(day)) return false;
    if(E.isLeave(day, log)) return false;
    if(E.isRecoveryMarked(day, log)) return false;
    const e = (log||{})[day];
    return E.rulesFor(day).filter(t=>E.required(t, day, log)).every(t=>E.done(t, e, day, maps));
  };

  // 仅供历史展示和导出。旧导出的全勤标记不参与计分、解锁或连击。
  E.historicalFull = function historicalFull(day, log, maps){
    const entry=(log||{})[day];
    if(!entry || day>=E.START || E.isWeek0(day) || entry.leave || E.isRecoveryMarked(day,log)) return false;
    if(entry.historicalFull===true) return true;
    if(!E.isDeferred(day)) return E.dayFull(day,log,maps);
    return E.rulesFor(day).filter(t=>requiredOnActiveDay(t,day,log))
      .every(t=>E.done(t,entry,day,maps));
  };

  /* pause=中性缓冲日；leave=请假；protected=恢复保护；full=普通全勤；incomplete=普通日未全勤。 */
  E.dayAttendance = function dayAttendance(day, log, maps){
    if(E.isPlanPause(day)) return "pause";
    if(E.isLeave(day, log)) return "leave";
    if(E.isProtectedDay(day, log, maps)) return "protected";
    if(E.isRecoveryMarked(day, log)) return "incomplete";
    if(E.dayFull(day, log, maps)) return "full";
    return "incomplete";
  };

  E.weeklyOK = function weeklyOK(t, w, S, maps){
    const e = (S && S.weekly && S.weekly[w]) || {};
    if(E.needsVerify(t)) return !!E.verifiedOK(t.id, w, maps);
    return !!e[t.id];
  };

  E.repairDup = function repairDup(pro){
    const owned = Array.isArray(pro && pro.owned) ? pro.owned : [];
    const uniq = [...new Set(owned)];
    const sum = uniq.reduce((a,id)=>{
      const L = E.LOOKS.find(x=>x.id===id);
      return a+(L?(L.paidCap??L.price)||0:0);
    },0);
    const spent = Number(pro && pro.spent) || 0;
    const refund = Math.max(0, spent-sum);
    if(!refund && uniq.length===owned.length) return { refund:0, pro: pro||{} };
    const next = Object.assign({}, pro||{}, { owned:uniq, spent:spent-refund });
    return { refund, pro: next };
  };

  E.ensureSpentBase = function ensureSpentBase(local){
    const L = E.normalizeLocal(local);
    const pro = Object.assign({}, L.pro || {});
    if (!(typeof pro.spentBase === "number" && Number.isFinite(pro.spentBase))){
      pro.spentBase = Number(pro.spent) || 0;
      L.pro = pro;
    }
    return L;
  };

  E.compute = function compute(opts){
    const local = E.ensureSpentBase(opts.local);
    const items = opts.verifiedItems || {};
    const plan = opts.plan || E._plan || {};
    const today = opts.today || E.todayStr();
    const WEEKS = plan.WEEKS || [];
    const PROD_W = plan.PROD || plan.PROD_W || [];
    const maps = E.deriveVerifiedMaps(items);
    const S = E.derivePlayState(local);
    let coins=0, stats=Object.fromEntries(E.STATS.map(k=>[k,0]));
    const add=(c,k)=>{ coins+=c; stats[k]+=c; };
    const log = S.log;
    for(const day of new Set([...Object.keys(log), ...Object.keys(maps.VD)])){
      if(!E.isCycleDay(day) && !E.isDeferred(day)) continue;
      const e = log[day];
      for(const t of E.rulesFor(day)){
        if(!E.done(t,e,day,maps)) continue;
        // 原前三周已验收的同一课可复用，保留原日入账，不在新日再发。
        if(t.id==="cc" && E.isCycleDay(day)){
          const old=E.priorLessonDay(day);
          if(old && E.done(t,log[old],old,maps)) continue;
        }
        add(t.coin, t.stat);
      }
    }
    const bossW=[];
    for(let wk=1; wk<=12; wk++){
      const B = WEEKS[wk-1] && WEEKS[wk-1].boss;
      for(const t of E.weeklyFor(wk, PROD_W)) if(E.weeklyOK(t,wk,S,maps)) add(t.coin, t.stat);
      if(B && maps.V[wk]) bossW.push(wk);
    }
    const days = Object.keys(log).filter(day=>E.isCycleDay(day) && E.dayFull(day, log, maps)).sort();
    let run=0, prev=null, maxRun=0;
    const bridged=(a,b)=>{ for(let x=E.addDays(a,1); x<b; x=E.addDays(x,1)) if(!E.isStreakBridge(x, log, maps)) return false; return true; };
    for(const d of days){ run=(prev&&bridged(prev,d))?run+1:1; prev=d; maxRun=Math.max(maxRun,run); }
    let streak=0, d=today;
    if(!E.dayFull(d, log, maps) && !E.isStreakBridge(d, log, maps)) d=E.addDays(d,-1);
    while(d >= E.CYCLE_START && (E.dayFull(d, log, maps) || (E.isStreakBridge(d, log, maps) && d>E.START))){ if(E.dayFull(d, log, maps)) streak++; d=E.addDays(d,-1); }
    const xp=coins;
    let lv=0; while(lv+1<E.LEVELS.length && xp>=E.LEVELS[lv+1]) lv++;
    const pubs = Object.values(S.weekly).filter(e=>e&&e.pub).length + Object.keys(maps.VM).filter(w=>+w>=4 && maps.VM[w].content).length;
    const lastFull = E.dayFull(today, log, maps) || E.dayFull(E.addDays(today,-1), log, maps);
    const mood = E.isDeferred(today)?"calm":streak>=7?"star":streak>=1?"smile":(Object.keys(log).length&&!lastFull?"sad":"calm");
    const cnt = id => Object.keys(log).filter(day=>{
      if(!E.isCycleDay(day) && !E.isDeferred(day)) return false;
      const t=E.rulesFor(day).find(r=>r.id===id);
      return t && E.done(t, log[day], day, maps);
    }).length;
    const spentBase = (typeof local.pro.spentBase === "number" && Number.isFinite(local.pro.spentBase)) ? Number(local.pro.spentBase) : (Number(S.spent)||0);
    const cycleSpent = Math.max(0, (Number(S.spent)||0) - spentBase);
    const balance = Math.max(0, coins - cycleSpent);
    const out = { xp, coins:balance, earned:coins, spent:cycleSpent, spentTotal:S.spent, spentBase, stats, lv:lv+1, title:E.TITLES[lv], streak, maxRun, pubs, bossW, boss:bossW.length, mood, fitDays:cnt("fit"), engDays:cnt("eng"), financeDays:cnt("finance"), extrasDone:0 };
    out.cards = E.CARDS.filter(k=>k.ok(out)).map(k=>k.id);
    out.autos = E.LOOKS.filter(i=>i.auto && i.auto(out)).map(i=>i.id);
    return out;
  };

  /* ---------- 备份校验（失败则整份拒绝，不部分写入） ---------- */
  function errPush(errors, msg){ errors.push(msg); }

  function checkDateKeyed(obj, name, errors, valueCheck){
    if(obj==null) return;
    if(!isObj(obj)){ errPush(errors, name+" 应该是一份对照表，现在不是"); return; }
    for(const [k,v] of Object.entries(obj)){
      if(!E.validDate(k)) errPush(errors, name+" 里有无效日期「"+k+"」");
      if(valueCheck) valueCheck(k,v);
    }
  }

  function checkWeekKeyed(obj, name, errors, valueCheck){
    if(obj==null) return;
    if(!isObj(obj)){ errPush(errors, name+" 应该是一份对照表，现在不是"); return; }
    for(const [k,v] of Object.entries(obj)){
      const n = +k;
      if(!Number.isInteger(n) || n<1 || n>12) errPush(errors, name+" 里有无效周次「"+k+"」");
      if(valueCheck) valueCheck(k,v);
    }
  }

  function validateBackupV1(obj, errors){
    const keys = ["log","wk","ex","sub","pro","pr","tmp","fit","ail"];
    for(const k of keys){
      if(obj[k]==null) continue;
      if(!isObj(obj[k])) errPush(errors, "字段「"+k+"」格式不对，应该是一组记录");
    }
    if(isObj(obj.log)){
      checkDateKeyed(obj.log, "打卡记录", errors, (k,v)=>{
        if(!isObj(v)){ errPush(errors, "「"+k+"」那天的打卡记录格式不对"); return; }
        if(v.leave!=null && !isBool(v.leave)) errPush(errors, "「"+k+"」的请假标记格式不对");
        for(const [tid, val] of Object.entries(v)){
          if(tid==="leave") continue;
          if(!(isBool(val) || isNum(val) || val==null || isStr(val))) errPush(errors, "「"+k+"」的「"+tid+"」记录类型不对");
        }
      });
    }
    if(isObj(obj.wk)){
      checkWeekKeyed(obj.wk, "周打卡", errors, (k,v)=>{
        if(!isObj(v)) errPush(errors, "第 "+k+" 周的打卡记录格式不对");
      });
    }
    if(isObj(obj.ex)){
      for(const [id,x] of Object.entries(obj.ex)){
        if(!EXTRA_ID_RE.test(id)) errPush(errors, "拓展任务编号「"+id+"」无效");
        if(!isObj(x)){ errPush(errors, "拓展任务「"+id+"」格式不对"); continue; }
        if(x.week!=null && (!isNum(x.week) || x.week<1 || x.week>12)) errPush(errors, "拓展任务「"+id+"」的周次无效");
      }
    }
    if(isObj(obj.sub)){
      for(const [id,s] of Object.entries(obj.sub)){
        if(!isObj(s)){ errPush(errors, "提交记录「"+id+"」格式不对"); continue; }
        if(s.status!=null && !STATUS_OK[s.status]) errPush(errors, "提交记录「"+id+"」的状态不是 pending、fail 或 pass");
      }
    }
    if(isObj(obj.pro)){
      if(obj.pro.owned!=null && !Array.isArray(obj.pro.owned)) errPush(errors, "衣橱拥有列表格式不对");
      if(Array.isArray(obj.pro.owned) && obj.pro.owned.some(x=>typeof x!=="string")) errPush(errors, "衣橱拥有列表里有无效造型编号");
      if(obj.pro.look!=null && !isStr(obj.pro.look)) errPush(errors, "当前造型编号格式不对");
      if(obj.pro.spent!=null && !isNum(obj.pro.spent)) errPush(errors, "已花金币不是数字");
      if(obj.pro.real!=null && !isObj(obj.pro.real)) errPush(errors, "现实奖励记录格式不对");
    }
    if(isObj(obj.tmp)){
      for(const [id,t] of Object.entries(obj.tmp)){
        if(!isObj(t)) errPush(errors, "临时任务「"+id+"」格式不对");
        else if(t.name!=null && !isStr(t.name)) errPush(errors, "临时任务「"+id+"」的名称格式不对");
      }
    }
    if(isObj(obj.fit)){
      checkWeekKeyed(obj.fit, "周复盘身体数据", errors, (k,v)=>{
        if(!isObj(v)) errPush(errors, "第 "+k+" 周的身体数据格式不对");
      });
    }
    if(isObj(obj.ail)){
      checkWeekKeyed(obj.ail, "AI 基础课", errors, (k,v)=>{
        if(!Array.isArray(v)) errPush(errors, "第 "+k+" 周的 AI 基础课记录格式不对");
      });
    }
    if(isObj(obj.pr)){
      for(const [id,w] of Object.entries(obj.pr)){
        if(w!=null && (!isNum(w) || w<1 || w>12)) errPush(errors, "产品任务「"+id+"」的提前周次无效");
      }
    }
  }

  function validateCheckinsV1(obj, errors){
    if(obj.days==null || !isObj(obj.days)) errPush(errors, "进度导出缺少有效的每日记录（days）");
    else {
      checkDateKeyed(obj.days, "每日记录", errors, (k,v)=>{
        if(!isObj(v)){ errPush(errors, "「"+k+"」那天的记录格式不对"); return; }
        if(v.leave!=null && !isBool(v.leave)) errPush(errors, "「"+k+"」的请假标记格式不对");
        if(v.tasks!=null){
          if(!isObj(v.tasks)) errPush(errors, "「"+k+"」的任务列表格式不对");
          else {
            for(const [tid,t] of Object.entries(v.tasks)){
              if(!isObj(t)) errPush(errors, "「"+k+"」的「"+tid+"」格式不对");
            }
          }
        }
        if(v.week!=null && (!Number.isInteger(v.week) || ((v.week<1 || v.week>12) && v.week!==E.weekOf(k)))) errPush(errors, "「"+k+"」的周次无效");
      });
    }
    if(obj.weeks!=null){
      if(!isObj(obj.weeks)) errPush(errors, "每周记录（weeks）格式不对");
      else checkWeekKeyed(obj.weeks, "每周记录", errors, (k,v)=>{
        if(!isObj(v)) errPush(errors, "第 "+k+" 周的记录格式不对");
        if(v && v.extra!=null && !Array.isArray(v.extra)) errPush(errors, "第 "+k+" 周的拓展任务列表格式不对");
      });
    }
    if(obj.wardrobe!=null){
      if(!isObj(obj.wardrobe)) errPush(errors, "衣橱（wardrobe）格式不对");
      else {
        if(obj.wardrobe.owned!=null && !Array.isArray(obj.wardrobe.owned)) errPush(errors, "衣橱拥有列表格式不对");
        if(Array.isArray(obj.wardrobe.owned) && obj.wardrobe.owned.some(x=>typeof x!=="string")) errPush(errors, "衣橱拥有列表里有无效造型编号");
        if(obj.wardrobe.current!=null && !isStr(obj.wardrobe.current)) errPush(errors, "当前造型编号格式不对");
      }
    }
    if(obj.totals!=null){
      if(!isObj(obj.totals)) errPush(errors, "汇总数字（totals）格式不对");
      else if(obj.totals.spent!=null && !isNum(obj.totals.spent)) errPush(errors, "已花金币不是数字");
    }
    if(obj.plan!=null && !isObj(obj.plan)) errPush(errors, "附带的计划快照格式不对（导入时本来也不会用它覆盖正式计划）");
  }

  E.detectSchema = function detectSchema(obj){
    if(!isObj(obj)) return null;
    if(obj.schema===E.BACKUP_SCHEMA || obj.schema===E.CHECKINS_SCHEMA) return obj.schema;
    return null;
  };

  E.validateBackup = function validateBackup(obj){
    if(obj==null) return { ok:false, errors:["文件是空的"], schema:null, label:"", incompatibilities:[], warnings:[] };
    if(typeof obj === "string"){
      try { obj = JSON.parse(obj); }
      catch(e){ return { ok:false, errors:["文件不是有效的 JSON，打不开"], schema:null, label:"", incompatibilities:[], warnings:[] }; }
    }
    if(!isObj(obj)) return { ok:false, errors:["这不是一份备份对象"], schema:null, label:"", incompatibilities:[], warnings:[] };
    const schema = E.detectSchema(obj);
    if(!schema){
      const hint = obj.schema ? "不支持这种格式「"+obj.schema+"」" : "缺少格式标记（schema）";
      return { ok:false, errors:[hint + "。目前能导入：冒险岛备份 quest-island-backup/v1，或进度导出 quest12-checkins/v1。"], schema:obj.schema||null, label:"", incompatibilities:[], warnings:[] };
    }
    const errors = [];
    if(schema===E.BACKUP_SCHEMA) validateBackupV1(obj, errors);
    else validateCheckinsV1(obj, errors);
    const warnings = [];
    if(schema===E.BACKUP_SCHEMA && !isObj(obj.log) && !isObj(obj.pro)) warnings.push("这份备份几乎是空的。");
    if(schema===E.CHECKINS_SCHEMA && isObj(obj.days) && !Object.keys(obj.days).length) warnings.push("这份进度导出里没有每日记录。");
    return {
      ok: errors.length===0,
      errors,
      warnings,
      schema,
      label: E.SCHEMA_LABELS[schema] || schema,
      incompatibilities: (E.INCOMPAT[schema]||[]).slice()
    };
  };

  function migrateBackupV1(obj){
    const state = E.normalizeLocal({
      log: obj.log||{},
      wk: obj.wk||{},
      ex: obj.ex||{},
      sub: obj.sub||{},
      pro: obj.pro||{},
      pr: obj.pr||{},
      tmp: obj.tmp||{},
      fit: obj.fit||{},
      ail: obj.ail||{}
    });
    const fixed = E.repairDup(state.pro);
    state.pro = fixed.pro;
    return { state, refund: fixed.refund };
  }

  function truthyDone(task){
    if(!task) return false;
    if(task.done===true) return true;
    if(task.value===true) return true;
    return false;
  }

  function migrateCheckinsV1(obj){
    const log = {};
    const days = isObj(obj.days) ? obj.days : {};
    for(const [day, rec] of Object.entries(days)){
      if(!isObj(rec)) continue;
      const entry = {};
      if(rec.leave) entry.leave = true;
      if(day<E.START && (rec.fullAttendance===true || rec.historicalFull===true)) entry.historicalFull=true;
      const tasks = isObj(rec.tasks) ? rec.tasks : {};
      for(const [id, t] of Object.entries(tasks)){
        if(!isObj(t)) continue;
        if(id==="cc") continue; // 主任务是否完成以网上正式验收为准
        if("value" in t && t.value!=null) entry[id] = t.value;
        else if(truthyDone(t)) entry[id] = true;
      }
      if(Object.keys(entry).length) log[day] = entry;
    }
    const wk = {};
    const ex = {};
    const sub = {};
    const weeks = isObj(obj.weeks) ? obj.weeks : {};
    for(const [w, rec] of Object.entries(weeks)){
      if(!isObj(rec)) continue;
      const week = +w;
      const row = {};
      if(rec.pub && rec.pub.done) row.pub = true;
      if(rec.review && rec.review.done) row.review = true;
      if(rec.swim && rec.swim.done) row.swim = true;
      if(Object.keys(row).length){
        if(obj.plan && obj.plan.start===E.START) wk[w]={cur:row};
        else wk[w]=row;
      }
      const extras = Array.isArray(rec.extra) ? rec.extra : [];
      for(const item of extras){
        if(!item) continue;
        const id = isStr(item) ? item : item.id;
        if(!id || !EXTRA_ID_RE.test(id)) continue;
        ex[id] = { week, at: Date.now() };
        if(isObj(item) && item.submitted && !item.done && !item.verified){
          sub["x_"+id] = { kind:"extra", ref:id, week, url:"", note:"由进度导出恢复的「已提交」状态（无原网址和说明）", at:0, status:"pending" };
        }
      }
      for(const [id, t] of Object.entries(rec)){
        if(id==="extra" || id==="bossDefeated" || id==="pub" || id==="review" || id==="swim") continue;
        if(!isObj(t)) continue;
        if(t.submitted && !t.done && !t.verified){
          sub["w"+week+"_"+id] = { kind:"week", ref:id, week, url:"", note:"由进度导出恢复的「已提交」状态（无原网址和说明）", at:0, status:"pending" };
        }
      }
    }
    for(const [day, rec] of Object.entries(days)){
      const t = rec && rec.tasks && rec.tasks.cc;
      if(isObj(t) && t.submitted && !t.done && !t.verified){
        sub["d_"+day] = { kind:"day", ref:day, week: rec.week || E.weekOf(day), url:"", note:"由进度导出恢复的「已提交」状态（无原网址和说明）", at:0, status:"pending" };
      }
    }
    const wardrobe = isObj(obj.wardrobe) ? obj.wardrobe : {};
    const totals = isObj(obj.totals) ? obj.totals : {};
    const pro = {
      owned: Array.isArray(wardrobe.owned) ? wardrobe.owned.slice() : [],
      look: isStr(wardrobe.current) ? wardrobe.current : "l1",
      spent: isNum(totals.spent) ? totals.spent : 0
    };
    if(isNum(totals.spentBase) && totals.spentBase>=0 && totals.spentBase<=pro.spent) pro.spentBase=totals.spentBase;
    const fixed = E.repairDup(pro);
    const state = E.normalizeLocal({ log, wk, ex, sub, pro: fixed.pro, pr:{}, tmp:{}, fit:{} });
    return { state, refund: fixed.refund };
  }

  E.migrateBackup = function migrateBackup(obj){
    const v = E.validateBackup(obj);
    if(!v.ok) return Object.assign({ state:null, refund:0 }, v);
    const migrated = v.schema===E.BACKUP_SCHEMA ? migrateBackupV1(obj) : migrateCheckinsV1(obj);
    return Object.assign({}, v, migrated);
  };

  E.FIT_FIELDS = ["waist","weight","fat","dip","pull","push"];
  E.hasFitValues = function hasFitValues(obj){
    if(!obj) return false;
    const text = typeof obj === "string" ? obj : JSON.stringify(obj);
    if(/"(waist|weight|fat|dip|pull|push)"\s*:/.test(text) && /"(waist|weight|fat|dip|pull|push)"\s*:\s*[^n]/.test(text)){
      /* 仅用于测试断言：完整备份允许含身体数据；脱敏导出不得含这些键的数值。 */
    }
    const walk = (v, inFit) => {
      if(!v || typeof v!=="object") return false;
      if(Array.isArray(v)) return v.some(x => walk(x, inFit));
      for(const [k,val] of Object.entries(v)){
        if(k==="fit" && val && typeof val==="object"){
          for(const week of Object.values(val)){
            if(week && typeof week==="object"){
              for(const f of E.FIT_FIELDS){
                if(week[f]!=null && week[f]!=="") return true;
              }
            }
          }
        }
        if(E.FIT_FIELDS.includes(k) && val!=null && val!=="") return true;
        if(walk(val, inFit || k==="fit")) return true;
      }
      return false;
    };
    return typeof obj === "string" ? walk((()=>{ try{return JSON.parse(obj)}catch(e){return null} })(), false) : walk(obj, false);
  };
  E.stripFit = function stripFit(obj){
    const out = E.clone(obj);
    const walk = (v) => {
      if(!v || typeof v!=="object") return;
      if(Array.isArray(v)){ v.forEach(walk); return; }
      if(Object.prototype.hasOwnProperty.call(v, "fit")) delete v.fit;
      for(const f of E.FIT_FIELDS){ if(Object.prototype.hasOwnProperty.call(v, f)) delete v[f]; }
      Object.values(v).forEach(walk);
    };
    walk(out);
    return out;
  };
  E.makeBackupFile = function makeBackupFile(local, exportedAt){
    const s = E.normalizeLocal(local);
    return {
      schema: E.BACKUP_SCHEMA,
      exportedAt: exportedAt || new Date().toISOString(),
      log:s.log, wk:s.wk, ex:s.ex, sub:s.sub, pro:s.pro, pr:s.pr, tmp:s.tmp, fit:s.fit, ail:s.ail
    };
  };
  /* 给 Grok / 普通分享的导出：去掉身体数据。完整备份仍含 fit，仅用户主动保存。 */
  E.makeSanitizedExport = function makeSanitizedExport(doc){
    const out=E.stripFit(doc);
    // tasks.fit 是晨练打卡，与私密的周身体测量 fit 同名。只保留打卡值和完成状态。
    if(doc?.schema===E.CHECKINS_SCHEMA){
      for(const [day,rec] of Object.entries(doc.days||{})){
        const exercise=rec?.tasks?.fit;
        if(!exercise || !E.validDate(day)) continue;
        const value=exercise.value;
        if(isBool(value) || isNum(value) || value===null)
          out.days[day].tasks.fit={value,done:exercise.done===true};
      }
    }
    return out;
  };

  /* ---------- 快照 / 回滚（只存在本机，不上传） ---------- */
  E.takeSnapshot = function takeSnapshot(local, meta){
    return {
      at: new Date().toISOString(),
      appVersion: E.APP_VERSION,
      sourceSchema: (meta && meta.sourceSchema) || "",
      label: (meta && meta.label) || "导入前快照",
      previous: E.clone(E.normalizeLocal(local))
    };
  };

  E.snapshotToStorage = function snapshotToStorage(storage, snap){
    if(!storage) return false;
    try { storage.setItem(E.SNAPSHOT_KEY, JSON.stringify(snap)); return true; }
    catch(e){ return false; }
  };

  E.loadSnapshot = function loadSnapshot(storage){
    if(!storage) return null;
    try {
      const raw = storage.getItem(E.SNAPSHOT_KEY);
      if(!raw) return null;
      const s = JSON.parse(raw);
      if(!isObj(s) || !isObj(s.previous)) return null;
      return s;
    } catch(e){ return null; }
  };

  E.clearSnapshot = function clearSnapshot(storage){
    if(!storage) return;
    try { storage.removeItem(E.SNAPSHOT_KEY); } catch(e){}
  };

  E.readLocalFromStorage = function readLocalFromStorage(storage){
    if(!storage) return { ok:false, state:E.emptyLocal(), storageOK:false };
    try {
      const raw = storage.getItem(E.STORAGE_KEY);
      if(!raw) return { ok:true, state:E.emptyLocal(), storageOK:true };
      return { ok:true, state:E.normalizeLocal(JSON.parse(raw)), storageOK:true };
    } catch(e){
      return { ok:false, state:E.emptyLocal(), storageOK:false };
    }
  };

  E.writeLocalToStorage = function writeLocalToStorage(storage, local){
    if(!storage) return false;
    try {
      const s = E.normalizeLocal(local);
      s.savedAt = Date.now();
      storage.setItem(E.STORAGE_KEY, JSON.stringify(s));
      return true;
    } catch(e){ return false; }
  };

  E.saveVerifiedCache = function saveVerifiedCache(storage, doc, opts){
    if(!storage) return false;
    const parsed = E.parseVerified(doc);
    if(!parsed.ok) return false;
    opts = opts || {};
    if(opts.stale) return false;
    if(!opts.fromRemote){
      const existing = E.loadVerifiedCache(storage);
      if(existing && E.compareVerifiedFreshness(existing, parsed) > 0) return false;
    }
    try {
      storage.setItem(E.VERIFIED_CACHE_KEY, JSON.stringify({
        schema: E.VERIFIED_SCHEMA,
        savedAt: Date.now(),
        doc: { schema:doc.schema, updatedAt:doc.updatedAt||parsed.updatedAt||"", note:doc.note||parsed.note||"", items:parsed.items }
      }));
      return true;
    } catch(e){ return false; }
  };

  E.loadVerifiedCache = function loadVerifiedCache(storage){
    if(!storage) return null;
    try {
      const raw = storage.getItem(E.VERIFIED_CACHE_KEY);
      if(!raw) return null;
      const s = JSON.parse(raw);
      if(!isObj(s) || !isObj(s.doc)) return null;
      const parsed = E.parseVerified(s.doc);
      return parsed.ok ? parsed : null;
    } catch(e){ return null; }
  };

  E.VERIFIED_STATUS = { REMOTE:"remote", CACHE:"cache", UNAVAILABLE:"unavailable" };

  function validVerified(parsed){
    return !!(parsed && parsed.ok && isObj(parsed.items) && Object.keys(parsed.items).length);
  }

  /* 把清单的 updatedAt 或条目 at 解析成毫秒时间戳。无法解析则返回 null。 */
  E.parseVerifiedTime = function parseVerifiedTime(value){
    if(value==null || value==="") return null;
    if(typeof value==="number" && isFinite(value)) return value;
    if(typeof value==="string"){
      const t = Date.parse(value);
      return isFinite(t) ? t : null;
    }
    return null;
  };

  E.verifiedPassKeys = function verifiedPassKeys(items){
    if(!isObj(items)) return [];
    return Object.keys(items).filter(k => items[k] && items[k].status==="pass").sort();
  };

  /* 供比较用的新旧依据：根级 updatedAt、pass 编号集合、条目 at 的最大值。 */
  E.verifiedFreshness = function verifiedFreshness(parsed){
    if(!validVerified(parsed)) return null;
    const items = parsed.items;
    const passKeys = E.verifiedPassKeys(items);
    let maxAt = null;
    for(const v of Object.values(items)){
      const t = E.parseVerifiedTime(v && v.at);
      if(t!=null && (maxAt==null || t>maxAt)) maxAt = t;
    }
    return {
      updatedAt: parsed.updatedAt || "",
      updatedAtMs: E.parseVerifiedTime(parsed.updatedAt),
      passKeys: passKeys,
      passCount: passKeys.length,
      itemCount: Object.keys(items).length,
      maxAt: maxAt
    };
  };

  /* 返回 1 表示 a 更新，-1 表示 b 更新，0 表示无法判定或相同。
     规则：先比较根级 updatedAt；若一方无法解析则另一方优先；
     时间相同或都无法解析时，若一方的 pass 集合是另一方的真超集，则超集更新；
     再比较条目 at 的最大值。互有对方没有的 pass 时，不靠条目数判断。 */
  E.compareVerifiedFreshness = function compareVerifiedFreshness(a, b){
    const fa = E.verifiedFreshness(a);
    const fb = E.verifiedFreshness(b);
    if(!fa && !fb) return 0;
    if(!fa) return -1;
    if(!fb) return 1;
    if(fa.updatedAtMs!=null && fb.updatedAtMs!=null && fa.updatedAtMs!==fb.updatedAtMs){
      return fa.updatedAtMs>fb.updatedAtMs ? 1 : -1;
    }
    if(fa.updatedAtMs!=null && fb.updatedAtMs==null) return 1;
    if(fa.updatedAtMs==null && fb.updatedAtMs!=null) return -1;
    const aSet = new Set(fa.passKeys);
    const bSet = new Set(fb.passKeys);
    let aExtra=0, bExtra=0;
    for(const k of fa.passKeys) if(!bSet.has(k)) aExtra++;
    for(const k of fb.passKeys) if(!aSet.has(k)) bExtra++;
    if(aExtra>0 && bExtra===0) return 1;
    if(bExtra>0 && aExtra===0) return -1;
    if(fa.maxAt!=null && fb.maxAt!=null && fa.maxAt!==fb.maxAt){
      return fa.maxAt>fb.maxAt ? 1 : -1;
    }
    return 0;
  };

  function isStaleRemote(input){
    if(!input) return false;
    if(input.stale || input.remoteStale) return true;
    try { if(input.remoteDoc && input.remoteDoc.__stale) return true; } catch(e){}
    return false;
  }

  function cacheState(parsed, label, message, remoteErrors, chosenSource){
    const when = (parsed && parsed.updatedAt) || "";
    return {
      status: E.VERIFIED_STATUS.CACHE,
      available: true,
      trusted: true,
      items: parsed.items,
      parsed: parsed,
      sourceLabel: label,
      message: message,
      remoteErrors: remoteErrors || [],
      chosenSource: chosenSource || ""
    };
  }

  /* 根据远端结果、是否为 Service Worker 过期响应、本机缓存和本机会话，决定验收数据是否可用。
     新鲜且校验通过的远端清单才是 remote。过期响应即使格式有效也不得标为 remote。
     本机 localStorage 与会话 memory 按 updatedAt / pass 集合比较新旧，不能只看是否存在。 */
  E.resolveVerifiedLoad = function resolveVerifiedLoad(input){
    input = input || {};
    const cached = validVerified(input.cached) ? input.cached : null;
    const memory = validVerified(input.memory) ? input.memory : null;
    const stale = isStaleRemote(input);
    let remoteParsed = null;
    if(!input.networkError && input.remoteDoc != null){
      remoteParsed = E.parseVerified(input.remoteDoc);
    }
    if(!stale && validVerified(remoteParsed)){
      return {
        status: E.VERIFIED_STATUS.REMOTE,
        available: true,
        trusted: true,
        items: remoteParsed.items,
        parsed: remoteParsed,
        sourceLabel: "验收清单来自网上最新记录",
        message: "",
        remoteErrors: [],
        chosenSource: "remote"
      };
    }
    const remoteErrors = (remoteParsed && !remoteParsed.ok && remoteParsed.errors)
      ? remoteParsed.errors.slice()
      : [input.error || (stale
          ? "网上清单暂时读不到，只拿到了过期的离线副本"
          : (input.networkError ? "网上的验收清单暂时读不到" : "网上的验收清单格式有问题"))];
    const staleParsed = (stale && validVerified(remoteParsed)) ? remoteParsed : null;

    /* 保序：同等新旧时，localStorage 优先于 memory，两者都优先于 Service Worker 过期清单。 */
    const candidates = [];
    if(cached) candidates.push({ source:"localStorage", parsed:cached });
    if(memory) candidates.push({ source:"memory", parsed:memory });
    if(staleParsed) candidates.push({ source:"sw-stale", parsed:staleParsed });

    let best = null;
    for(const c of candidates){
      if(!best){ best = c; continue; }
      if(E.compareVerifiedFreshness(c.parsed, best.parsed) > 0) best = c;
    }

    if(best){
      const when = best.parsed.updatedAt || "";
      let sourceLabel, message;
      if(best.source==="sw-stale"){
        sourceLabel = when
          ? "验收结果来自离线缓存的验收清单（不是网上最新记录；清单更新于 "+when+"）"
          : "验收结果来自离线缓存的验收清单（不是网上最新记录）";
        message = "连不上冒险岛网站，显示的是离线缓存里的验收清单，不是网上最新记录";
      } else {
        const keptNewer = !!(staleParsed && E.compareVerifiedFreshness(best.parsed, staleParsed) > 0);
        sourceLabel = when
          ? (keptNewer
              ? "验收结果来自本机上次有效缓存（网上只读到更旧的离线副本，未采用；缓存清单更新于 "+when+"）"
              : "验收结果来自本机上次有效缓存（网上清单暂时不可用；缓存清单更新于 "+when+"）")
          : (keptNewer
              ? "验收结果来自本机上次有效缓存（网上只读到更旧的离线副本，未采用）"
              : "验收结果来自本机上次有效缓存（网上清单暂时不可用）");
        message = stale
          ? (keptNewer ? "离线副本比本机有效记录更旧，仍用本机上次有效记录，奖励不会因此倒退" : "没连上网，验收结果先用上次有效记录")
          : (input.networkError
              ? "没连上网，验收结果先用上次有效记录"
              : "网上的验收清单格式有问题，仍用上次有效的记录，奖励不会因此清零");
      }
      return cacheState(best.parsed, sourceLabel, message, remoteErrors, best.source);
    }

    return {
      status: E.VERIFIED_STATUS.UNAVAILABLE,
      available: false,
      trusted: false,
      items: null,
      parsed: null,
      sourceLabel: "验收数据不可用",
      message: "验收数据不可用。网上清单读不到，本机也没有上次有效记录。金币、经验和等级暂不作为最终结果显示，等成功加载有效验收清单后再恢复计算。",
      remoteErrors: remoteErrors,
      chosenSource: ""
    };
  };

  /* 模拟页面拉取验收后的采纳与缓存写入规则：只有新鲜远端才写入本机缓存；过期清单不得覆盖更新的本机记录。 */
  E.applyVerifiedFetch = function applyVerifiedFetch(storage, input){
    input = input || {};
    const cached = storage ? E.loadVerifiedCache(storage) : (input.cached || null);
    const state = E.resolveVerifiedLoad(Object.assign({}, input, { cached: cached, memory: input.memory || null }));
    let saved = false;
    if(state.status===E.VERIFIED_STATUS.REMOTE && !isStaleRemote(input) && !input.networkError && storage){
      const doc = {
        schema: (input.remoteDoc && input.remoteDoc.schema) || (state.parsed && state.parsed.schema) || E.VERIFIED_SCHEMA,
        updatedAt: (state.parsed && state.parsed.updatedAt) || "",
        note: (state.parsed && state.parsed.note) || "",
        items: state.items
      };
      saved = E.saveVerifiedCache(storage, doc, { fromRemote:true });
    }
    return { state: state, saved: saved, cached: storage ? E.loadVerifiedCache(storage) : cached };
  };

  E.canExportCheckins = function canExportCheckins(verifiedState){
    return !!(verifiedState && verifiedState.available && verifiedState.trusted &&
      (verifiedState.status===E.VERIFIED_STATUS.REMOTE || verifiedState.status===E.VERIFIED_STATUS.CACHE));
  };

  /* 依赖正式验收结果的任务对象：导出时会带 verified 字段（日主任务 cc、周 Claude 验收任务、拓展 extra）。 */
  function isOfficialVerifyExportTask(task){
    return isObj(task) && Object.prototype.hasOwnProperty.call(task, "verified");
  }

  function nullOfficialDone(task){
    if(isOfficialVerifyExportTask(task) && Object.prototype.hasOwnProperty.call(task, "done")) task.done = null;
  }

  /* 若在验收不可用时仍构造了导出对象，把所有依赖正式验收的 done 改成 null，避免把未知写成 false。
     保留 submitted，以及非验收类任务的本地完成状态。 */
  E.protectCheckinsExportFields = function protectCheckinsExportFields(doc, verifiedState){
    if(!doc || typeof doc!=="object") return doc;
    if(E.canExportCheckins(verifiedState)) return doc;
    if(doc.days && isObj(doc.days)){
      for(const day of Object.values(doc.days)){
        if(!isObj(day)) continue;
        day.fullAttendance = null;
        day.historicalFull = null;
        day.attendance = null;
        if(isObj(day.tasks)){
          for(const task of Object.values(day.tasks)) nullOfficialDone(task);
        }
      }
    }
    if(doc.weeks && isObj(doc.weeks)){
      for(const week of Object.values(doc.weeks)){
        if(!isObj(week)) continue;
        if(Object.prototype.hasOwnProperty.call(week, "bossDefeated")) week.bossDefeated = null;
        for(const [key, val] of Object.entries(week)){
          if(key==="bossDefeated") continue;
          if(key==="extra"){
            if(Array.isArray(val)){
              for(const item of val){
                if(isObj(item) && Object.prototype.hasOwnProperty.call(item, "done")) item.done = null;
              }
            }
            continue;
          }
          nullOfficialDone(val);
        }
      }
    }
    return doc;
  };

  /* 把验收可用状态转成页面展示。不可用时不得把 0 币或初始等级显示成可信最终值。 */
  E.rewardDisplay = function rewardDisplay(verifiedState, computed){
    const state = verifiedState || {};
    if(!state.available || !state.trusted){
      return {
        trusted: false,
        coins: null,
        xp: null,
        level: null,
        title: null,
        streak: null,
        coinsText: "不可用",
        xpText: "不可用",
        levelText: "等级不可用",
        titleText: "验收数据不可用",
        streakText: "不可用",
        sourceLabel: state.sourceLabel || "验收数据不可用",
        message: state.message || "验收数据不可用"
      };
    }
    const c = computed || {};
    return {
      trusted: true,
      coins: c.coins,
      xp: c.xp,
      level: c.lv,
      title: c.title,
      streak: c.streak,
      coinsText: String(c.coins),
      xpText: String(c.xp),
      levelText: "LV "+c.lv,
      titleText: c.title || "",
      streakText: String(c.streak),
      sourceLabel: state.sourceLabel || "",
      message: state.message || ""
    };
  };

  /* 导入：先完整校验，必须先成功保存完整快照，再整体替换。快照失败则立即中止，原存档不变。 */
  E.applyImport = function applyImport(storage, fileObj, currentLocal){
    const migrated = E.migrateBackup(fileObj);
    if(!migrated.ok) return { ok:false, errors:migrated.errors, schema:migrated.schema, label:migrated.label };
    const snap = E.takeSnapshot(currentLocal, { sourceSchema: migrated.schema, label:"导入前快照" });
    const savedSnap = E.snapshotToStorage(storage, snap);
    const loadedSnap = savedSnap ? E.loadSnapshot(storage) : null;
    if(!savedSnap || !loadedSnap || !loadedSnap.previous){
      return {
        ok:false,
        errors:["没能保存完整的导入前快照，导入已中止。原有存档没有改动。可能是存储空间不足。"],
        schema:migrated.schema,
        label:migrated.label,
        snapshotSaved:false
      };
    }
    const written = E.writeLocalToStorage(storage, migrated.state);
    if(!written){
      return { ok:false, errors:["校验通过，快照已保存，但没能写到这台设备。可能是无痕模式或存储已满。本次导入没有改进度。"], schema:migrated.schema, label:migrated.label, rolledBack:false, snapshotSaved:true };
    }
    return {
      ok:true,
      errors:[],
      warnings: migrated.warnings||[],
      schema: migrated.schema,
      label: migrated.label,
      incompatibilities: migrated.incompatibilities||[],
      state: migrated.state,
      refund: migrated.refund||0,
      snapshotSaved: true
    };
  };

  E.applyRollback = function applyRollback(storage){
    const snap = E.loadSnapshot(storage);
    if(!snap) return { ok:false, errors:["没有可以撤销的导入快照"] };
    const written = E.writeLocalToStorage(storage, snap.previous);
    if(!written) return { ok:false, errors:["找到了快照，但没能写回这台设备"] };
    E.clearSnapshot(storage);
    return { ok:true, errors:[], state: E.normalizeLocal(snap.previous), snapshot:snap };
  };


  /* 手机端长按「粘贴」时，若输入框在 position:fixed 且自身滚动、或继承 overflow-wrap:anywhere，
     WebKit 可能弹出菜单却插不进文字。这里提供与页面无关的插入实现，供页面监听 paste 时调用。 */
  E.PASTEABLE_INPUT_TYPES = { text:1, search:1, url:1, email:1, tel:1, password:1, number:1, "":1 };
  E.isEditableTextField = function isEditableTextField(el){
    if(!el) return false;
    if(el.disabled || el.readOnly || el.readonly) return false;
    const tag = String(el.tagName || "").toUpperCase();
    if(tag === "TEXTAREA") return true;
    if(tag !== "INPUT") return false;
    const type = String(el.type || "text").toLowerCase();
    return !!E.PASTEABLE_INPUT_TYPES[type];
  };
  E.shouldDeferDomReload = function shouldDeferDomReload(activeEl, pasteInProgress){
    return !!pasteInProgress || E.isEditableTextField(activeEl);
  };
  E.isPartialNumber = function isPartialNumber(s){
    return s === "" || /^-?\d*\.?\d*$/.test(String(s));
  };
  E.sanitizeNumberInsert = function sanitizeNumberInsert(before, insert, after){
    before = String(before || "");
    after = String(after || "");
    insert = insert == null ? "" : String(insert);
    if(E.isPartialNumber(before + insert + after)) return insert;
    const filtered = insert.replace(/[^\d.-]/g, "");
    if(E.isPartialNumber(before + filtered + after)) return filtered;
    let out = "";
    for(const ch of filtered){
      if(E.isPartialNumber(before + out + ch + after)) out += ch;
    }
    return out;
  };
  E.fieldMaxLength = function fieldMaxLength(el){
    if(!el) return Infinity;
    let raw = el.maxLength;
    if(raw == null && typeof el.getAttribute === "function") raw = el.getAttribute("maxlength");
    const n = Number(raw);
    if(!Number.isFinite(n) || n < 0) return Infinity;
    return n;
  };
  E.readClipboardText = function readClipboardText(ev){
    const data = ev && ev.clipboardData;
    if(!data || typeof data.getData !== "function") return { ok:false, text:"" };
    let text = "";
    try { text = data.getData("text/plain") || data.getData("text") || ""; }
    catch(e){ return { ok:false, text:"" }; }
    return { ok:true, text: String(text) };
  };
  E.dispatchFieldInputEvents = function dispatchFieldInputEvents(el, inserted){
    if(!el || typeof el.dispatchEvent !== "function") return;
    const fire = function(name, Ctor, opts){
      let ev = null;
      try { if(typeof Ctor === "function") ev = new Ctor(name, opts); }
      catch(e){}
      if(!ev){
        try { ev = new Event(name, { bubbles:true, cancelable:true }); }
        catch(e){}
      }
      if(ev) el.dispatchEvent(ev);
    };
    const InputCtor = (typeof InputEvent === "function") ? InputEvent : (typeof Event === "function" ? Event : null);
    fire("input", InputCtor, { bubbles:true, cancelable:true, inputType:"insertFromPaste", data: inserted == null ? null : String(inserted) });
    fire("change", typeof Event === "function" ? Event : null, { bubbles:true, cancelable:true });
  };
  E.insertTextInField = function insertTextInField(el, insert){
    if(!E.isEditableTextField(el)) return { applied:false, reason:"not-editable" };
    insert = insert == null ? "" : String(insert);
    const tag = String(el.tagName || "").toUpperCase();
    const type = tag === "INPUT" ? String(el.type || "text").toLowerCase() : "textarea";
    const value = el.value == null ? "" : String(el.value);
    let start = el.selectionStart;
    let end = el.selectionEnd;
    if(!isNum(start) || !isNum(end)){
      start = value.length;
      end = value.length;
    }
    if(start > end){ const tmp = start; start = end; end = tmp; }
    start = Math.max(0, Math.min(value.length, start));
    end = Math.max(0, Math.min(value.length, end));
    const before = value.slice(0, start);
    const after = value.slice(end);
    if(type === "number"){
      insert = E.sanitizeNumberInsert(before, insert, after);
    }
    const max = E.fieldMaxLength(el);
    const room = max - (before.length + after.length);
    if(room < insert.length) insert = insert.slice(0, Math.max(0, room));
    const next = before + insert + after;
    if(type === "number" && !E.isPartialNumber(next)) return { applied:false, reason:"invalid-number", value:value };
    el.value = next;
    const caret = before.length + insert.length;
    try {
      if(typeof el.setSelectionRange === "function") el.setSelectionRange(caret, caret);
      else { el.selectionStart = caret; el.selectionEnd = caret; }
    } catch(e){}
    E.dispatchFieldInputEvents(el, insert);
    return { applied:true, value:next, caret:caret, inserted:insert };
  };
  E.handlePasteEvent = function handlePasteEvent(ev, target){
    const el = target || (ev && (ev.target || ev.srcElement));
    if(!E.isEditableTextField(el)) return { applied:false, reason:"not-editable" };
    const clip = E.readClipboardText(ev);
    if(!clip.ok) return { applied:false, reason:"no-clipboard" };
    const result = E.insertTextInField(el, clip.text);
    if(result.applied && ev && typeof ev.preventDefault === "function") ev.preventDefault();
    return result;
  };

  root.IslandEngine = E;
  if(typeof module !== "undefined" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);
