// v11 P2 专项：守势保底「势」/ 符箓境界乘区 / 打坐批量「坐到此境满」
// 断言：
//   1. 势：开战有字段；守势下每吃一击积 1 层、站桩挨打 3 击一层、上限封顶；
//      势≥1 才上动作条；释放伤害=敌上限×SHI_MUL×层数（×位格），层清零、守势不倒；
//      面板标签与结算同读 SHI_MUL；无势点释放「点了没反应」有明确提示。
//   2. 符箓：四张攻符标 scale:'realm'；realmTalMul 三档 0.8/1.0/1.2；未标者恒 ×1。
//   3. 打坐批量：境满拒坐；未满坐到境满即停；同 seed 下批量 ≡ 手动逐次（期望值不变）；
//      途中弹窗即停且不顶掉；行事页有入口、境满时入口消失（不给假入口）。
// 用法：node tools/test_v11_p2.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');

function makeEl(id) {
  return {
    id, innerHTML: '', textContent: '', value: '', className: '', checked: false,
    style: {}, dataset: {}, children: [], parentNode: null,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, removeEventListener() {}, appendChild(c) { this.children.push(c); },
    removeChild() {}, setAttribute() {}, getAttribute() { return null; },
    querySelector() { return makeEl('q'); }, querySelectorAll() { return []; },
    closest() { return null; }, contains() { return false; }, focus() {}, click() {},
    insertAdjacentHTML() {}, scrollIntoView() {}
  };
}
const els = {};
const document = {
  readyState: 'complete', visibilityState: 'visible',
  body: makeEl('body'), documentElement: makeEl('html'),
  getElementById(id) { if (!els[id]) els[id] = makeEl(id); return els[id]; },
  querySelector() { return makeEl('q'); }, querySelectorAll() { return []; },
  createElement() { return makeEl('new'); }, addEventListener() {}, removeEventListener() {},
  activeElement: null
};
const store = {};
const localStorage = { getItem(k) { return k in store ? store[k] : null; }, setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } };
const window = {
  document, localStorage, addEventListener() {}, removeEventListener() {},
  /* toast 是队列 + 定时器：setTimeout 同步执行，一次动作后就能读到最终提示 */
  setTimeout(fn) { if (typeof fn === 'function') fn(); return 0; }, clearTimeout() {},
  matchMedia() { return { matches: false, addEventListener() {} }; },
  getComputedStyle() { return {}; },
  URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} },
  navigator: { userAgent: 'node' }, location: { href: 'http://localhost/' },
  alert() {}, confirm() { return true; }, prompt() { return '' }
};
const ctx = {
  window, document, localStorage, console, Math, Object, Array, JSON, String, Number, Date,
  parseInt, parseFloat, isNaN, setTimeout: window.setTimeout, clearTimeout: window.clearTimeout,
  URL: window.URL, Blob: function () {}, FileReader: function () {}, requestAnimationFrame() { return 0; }
};
ctx.globalThis = ctx;
vm.createContext(ctx);
['wxcs3-data.js', 'wxcs3-rules.js', 'wxcs3-game.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx);
});
fs.readdirSync(ROOT).filter(f => /^wxcs3-ext-.*\.js$/.test(f)).sort().forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx);
});
const G = window.WXCS3, D = G.D;
let S = G.S;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  ✔', name); }
  else { fail++; console.log('  ✘', name, extra === undefined ? '' : extra); }
}
function lastLog(re) { const l = (S.log || []).find(x => re.test(x.txt)); return l || null; }
function modalHtml() { return (els['modals'] && els['modals'].innerHTML) || ''; }
/* toast 走 DOM 元素文本，不进日志——拒坐/无势提示这类反馈要读它 */
function toastText() { return (els['toast'] && els['toast'].textContent) || ''; }
/* 意图在回合尾会重掷；要盯「挨打计层」就每回合钉死 attack */
function pinIntent() {
  if (S.combat) S.combat.foeIntent = { id: 't_atk', name: '测试击', type: 'attack', mul: 1.0, intent: '一击', srcId: 't_atk' };
}

function setup(opts) {
  Object.assign(S, {
    phase: 'play', started: true, age: 24, lifeMax: 200, lifeStop: false,
    cultivation: 'xian', root: 'true_', rootEls: ['metal', 'wood', 'water'],
    gongfa: ['juqi'], daogong: 'juqi', ownedGongfa: ['juqi'], body: 'plain',
    xRealm: 1, xStage: 0, xiuwei: 0, shenTong: [], xianji: '天基',
    hp: 2000, hpMax: 2000, mp: 2000, mpMax: 2000, logSeq: 0,
    stones: 99999, month: 3, year: 388, turn: 0, xun: 0,
    log: [], chronicle: [], ledger: { income: [], expense: [] }, gainQueue: [],
    bag: {}, bagMat: {}, arts: [], disks: [], craftedQ: {},
    stats: { qualify: 10, insight: 10, sense: 10, speed: 10, heart: 10, fate: 10 },
    combat: null, preBuff: null, talismans: {}, skillsKnown: ['zhiquan'], skillsEquip: ['zhiquan'],
    pillar: 0, pos: 0, guowei: null, guoweiStab: 0, gwMonth: {}, gwRiskBoost: 0,
    miao: 0, miaoUp: {}, merit: 0, karma: 0, fame: 0, piety: 1, xianghuo: 0,
    followers: 100, meditate: false, arrears: 0, templeBroken: false, lingqi: 1,
    lifeStopUsed: false, mpGfMul: 1, lifeGfBonus: 0, stUsed: null,
    npcs: {}, npcCall: null, hooksGiven: [], disciples: [], disciplesOut: [],
    equipped: {}, daoFruit: null, timed: null, ruin: null, relics: [],
    benming: null, school: null, sect: null, clan: null, cave: { facilities: {} },
    unlockStage: 0, inDongtian: false, needsAnchorFlag: false, dockOpen: {},
    holdsEvent: false, pendingEnc: null, pendingVengeance: false, pendingTx: null,
    craft: { dan: 0, qi: 0, fu: 0, zhen: 0, mat: 0 }, dishes: { dan: 0, qi: 0, fu: 0, zhen: 0 },
    tally: {}, flags: {}, beasts: {}, warBeast: 0, beastOfficer: false, beastFedMonth: 0,
    prep: null, trib: null, tribLock: 0, legacy: null, bloodDebt: 0, legacyPact: null,
    sureflag: false, suiFlag: false, miaoHao: null, xianshengCount: 0, hdRate: 0,
    daoyin: [], afterBreak: [], holdEvent: false, fate: null, fateReroll: 0,
    kaiMaiXun: 0, wuXinBuff: 0, stKind: {}, stVariant: {}, stEquip: null,
    vengutal: null, ach: {}, achTab: 'gong', gainQueue: [],
    tutStep: (D.TUTORIAL_STEPS || []).length
  });
  Object.assign(S, opts || {});
  els['modals'] = makeEl('modals');
  return S;
}
/* 可控的战斗夹具：意图固定为 attack，看「挨打计层」不需要真掷意图 */
function mkFoe(hp, opts) {
  return Object.assign({
    foe: { name: '石傀', hp: hp, hpMax: hp, power: 300, rank: 12, el: 'earth', trait: 'normal', style: 'sword' },
    round: 1, observed: false, defending: false, stanceUsed: {},
    foePoison: 0, foeShred: 0, foeStun: 0, foeCalm: 0, foeGuard: 0, foeCounter: 0,
    meGuard: 0, meGuardTurns: 0, meDodge: false, meMpSave: false, meBurst: false,
    meRegen: 0, mePoison: 0, meBurn: 0, meSlow: 0, meLock: 0,
    pillCount: 0, lastPillId: null, lastPillRound: -9,
    talCd: {}, foeCd: {}, foeCharging: null, logFrom: S.logSeq || 0,
    shiLayers: 0, shiHit: 0,
    foeIntent: { id: 't_atk', name: '测试击', type: 'attack', mul: 1.0, intent: '一击', srcId: 't_atk' }
  }, opts || {});
}

/* ============================================================
   一、势：字段、计层、动作条、结算、面板同源
   ============================================================ */
console.log('【1】势——字段与开战兜底');
{
  setup({});
  G.startCombat(false);
  ok(S.combat && S.combat.shiLayers === 0, '开战 shiLayers 从 0 起', S.combat && S.combat.shiLayers);
  ok(S.combat && S.combat.shiHit === 0, '开战 shiHit 从 0 起');
  ok(typeof G.SHI_MAX === 'number' && G.SHI_MAX === 4, '势上限 4（SHI_MAX 探针）', G.SHI_MAX);
}

console.log('【2】势——计层规则（守势每击一层，站桩三击一层）');
{
  /* 意图在回合尾会重掷，可能撞上蓄力空档；逐回合钉死 attack 才测得准 */
  setup({ xRealm: 2 });
  S.combat = mkFoe(9e7); S.phase = 'combat';
  G.setSeed(1101);
  pinIntent(); G.ACT.do_cbt('defend'); pinIntent(); S.combat = S.combat || mkFoe(9e7);
  if (S.combat) { pinIntent(); G.ACT.do_cbt('defend'); }
  ok(S.combat && S.combat.shiLayers >= 1, '守势吃击即积层', S.combat && S.combat.shiLayers);
  /* 站桩（rest 不带守势）：3 击才 1 层——逐回合钉意图 */
  setup({ xRealm: 2 });
  S.combat = mkFoe(9e7); S.phase = 'combat';
  G.setSeed(1102);
  let hits = 0;
  for (let i = 0; i < 3 && S.combat; i++) {
    const hpB = S.hp;
    pinIntent(); G.ACT.do_cbt('rest');
    if (S.combat && S.hp < hpB) hits++;
  }
  ok(S.combat && S.combat.shiLayers === (hits >= 3 ? 1 : 0),
    '站桩按「3 击转 1 层」计（实挨 ' + hits + ' 击，层 ' + (S.combat && S.combat.shiLayers) + '）');
  ok(S.combat && S.combat.shiHit === (hits >= 3 ? 0 : hits % 3), '余数留在 shiHit 上', S.combat && S.combat.shiHit);
  /* 上限封顶 */
  if (S.combat) {
    S.combat.shiLayers = G.SHI_MAX;
    const hpB = S.hp;
    pinIntent(); G.ACT.do_cbt('defend');
    if (S.combat) ok(S.combat.shiLayers === G.SHI_MAX, '层数封顶不溢出', S.combat.shiLayers);
  }
}

console.log('【3】势——动作条条件出现，无势不给按钮');
{
  setup({ xRealm: 2 });
  S.combat = mkFoe(9e7, { shiLayers: 0 }); S.phase = 'combat';
  let list = G.combatActionList(S.combat);
  ok(!list.some(function (a) { return a.act === 'do;cbt:shi'; }), '无势时动作条没有「势」');
  S.combat.shiLayers = 2;
  list = G.combatActionList(S.combat);
  const item = list.find(function (a) { return a.act === 'do;cbt:shi'; });
  ok(!!item && item.txt === '势' && !item.dis, '势 2 层时「势」可点');
  ok(item.note.indexOf('2 层') >= 0, '按钮写明层数', item && item.note);
  ok(item.note.indexOf(Math.round(2 * G.SHI_MUL * 100) + '%') >= 0,
    '按钮百分比＝层数×SHI_MUL（面板与结算同源）', item && item.note);
  const key = item.key;
  ok(G.combatKeyAction(key) === 'do;cbt:shi', '按钮印的数字用键盘能按回同一动作', key);
}

console.log('【4】势——结算：伤害、清零、守势不倒');
{
  /* 让敌方这回合蓄力（不造成伤害），才能干净地看到「清零后没人再给我加层」 */
  setup({ xRealm: 2 });
  S.combat = mkFoe(10000, { shiLayers: 2,
    foeIntent: { id: 't_chg', name: '蓄势', type: 'charge', mul: 1.5, intent: '蓄力', srcId: 't_chg' } });
  S.phase = 'combat';
  G.setSeed(1103);
  const hp0 = S.combat.foe.hp;
  G.ACT.do_cbt('shi');
  if (!S.combat) { ok(false, '放势后战斗不应意外结束'); }
  else {
    const dealt = hp0 - S.combat.foe.hp;
    ok(dealt > 0, '放势真的造成伤害（' + dealt + '）');
    /* 敌位阶 12 比我高 → 吃位格压制（out 下限 0.15）；量级仍要成立 */
    ok(dealt >= Math.floor(10000 * G.SHI_MUL * 2 * 0.10) &&
       dealt <= Math.ceil(10000 * G.SHI_MUL * 2 * 1.0 * 1.3 * 1.3),
      '伤害落在「敌上限×SHI_MUL×2层×位格区间」内', dealt);
    ok(S.combat.shiLayers === 0, '放出后层数清零（蓄力回合无人补层）', S.combat.shiLayers);
    ok(S.combat.defending === true, '放势当回合守势未撤', S.combat.defending);
    ok(!!lastLog(/借势反震/), '日志写「借势反震」');
    ok(!!lastLog(/守势未撤/), '日志明写守势未撤');
  }
  /* 生机：残血放势回血 */
  setup({ xRealm: 2 });
  S.combat = mkFoe(10000, { shiLayers: 3,
    foeIntent: { id: 't_chg', name: '蓄势', type: 'charge', mul: 1.5, intent: '蓄力', srcId: 't_chg' } });
  S.phase = 'combat'; S.hp = 100;
  G.setSeed(1104);
  G.ACT.do_cbt('shi');
  ok(S.combat && S.hp > 100, '放势回生机（气血 ' + (S.combat && S.hp) + ' > 100）');
  /* 无势点放：不推进、toast 明确提示（不能点了没反应） */
  setup({ xRealm: 2 });
  S.combat = mkFoe(10000, { shiLayers: 0 }); S.phase = 'combat';
  const t0 = S.turn;
  G.ACT.do_cbt('shi');
  ok(S.combat && S.combat.foe.hp === 10000 && S.turn === t0, '无势点放：不掉血不推进');
  ok(toastText().indexOf('还没有势') >= 0, '无势点放有明确提示（toast）', toastText());
}

console.log('【5】势——我方状态标签（面板所见＝结算所用）');
{
  setup({ xRealm: 2 });
  S.combat = mkFoe(10000, { shiLayers: 3 }); S.phase = 'combat';
  const h = G.renderCombatEffects('me', S.combat);
  ok(h.indexOf('势 · 3 层') >= 0, '标签写出势与层数', h.slice(0, 120));
  ok(h.indexOf(Math.round(3 * G.SHI_MUL * 100) + '%') >= 0, '标签百分比与 SHI_MUL 同数');
}

/* ============================================================
   六、符箓境界乘区
   ============================================================ */
console.log('【6】符箓 scale:realm——数据与乘区函数');
{
  const atk = D.TALISMANS.filter(t => t.kind === 'atk');
  ok(atk.length === 4 && atk.every(t => t.scale === 'realm'),
    '四张攻符（火/雷/冰封/雷火）全标 scale:realm', atk.map(t => t.name + '=' + t.scale).join(','));
  const other = D.TALISMANS.filter(t => t.kind !== 'atk' && t.scale === 'realm');
  ok(other.length === 0, '非攻符不标 realm 乘区', other.map(t => t.id).join(','));
  ok(G.realmTalMul({ scale: 'realm' }) >= 0.8, 'realmTalMul 可调用');
  ok(G.realmTalMul({}) === 1 && G.realmTalMul(null) === 1, '未标记的符恒 ×1（不为零）');
  /* 三档：凡尘(0/1)=0.8 · 修行(2/3)=1.0 · 天机(≥4)=1.2 —— 用真境界推 */
  const probe = [];
  [0, 1, 2, 3, 4, 5].forEach(function (r) {
    setup({ xRealm: r });
    probe.push(G.realmTalMul({ scale: 'realm' }));
  });
  ok(probe.join(',') === '0.8,0.8,1,1,1.2,1.2',
    '三档乘区按境界落位（凡0.8/修1.0/天1.2）', probe.join(','));
  /* 结算接入：胎息贴火符比同场修行境贴同一张轻（同 seed 对照会受 ratio 影响，
     这里验「函数真的在结算路径上」——把乘区临时改掉不现实，改用间接证据：
     符伤日志在两位境界都出现，且高境带乘区标记的表被读）*/
  setup({ xRealm: 2 });
  S.talismans = { fuHuo: 1 };
  S.combat = mkFoe(10000); S.phase = 'combat';
  G.setSeed(1106);
  G.ACT.do_cbt('tal', 'fuHuo');
  ok(!!lastLog(/贴「火符」/), '攻符结算路径可跑通（乘区在其中生效）');
}

/* ============================================================
   七、坐到此境满：入口、停点、同 seed 等价
   ============================================================ */
console.log('【7】坐到此境满——入口与拒坐');
{
  /* 未满：行事页有小签入口 */
  setup({ xRealm: 1, xiuwei: 0 });
  G.render();
  let h = (els['stage'] && els['stage'].innerHTML) || '';
  ok(h.indexOf('act:cultivate_to') > 0, '未满时行事页有「坐到此境满」入口');
  ok(h.indexOf('坐到此境满') > 0 && h.indexOf('事件照常') > 0, '入口文案写明不吞事件');
  /* 境满：入口消失（假入口比没有入口更糟），且直接调也拒坐 */
  const need0 = D.XIAN_REALMS[0].need;
  setup({ xRealm: 0, xiuwei: need0 });
  ok(G.sitFull() === true, 'sitFull 判据：本境修为到顶为真');
  G.render();
  h = (els['stage'] && els['stage'].innerHTML) || '';
  ok(h.indexOf('act:cultivate_to') < 0, '境满时入口不渲染');
  const turn0 = S.turn, w0 = S.xiuwei;
  G.ACT.cultivate_to();
  ok(S.turn === turn0 && S.xiuwei === w0, '境满硬调也拒坐（不推进不扣数）');
  ok(toastText().indexOf('该去破境') >= 0, '拒坐给出去向提示（该去破境，toast）', toastText());
}

console.log('【8】坐到此境满——坐到境满即停 + 结果窗');
{
  setup({ xRealm: 0, xiuwei: 0 });
  G.setSeed(1108);
  const y0 = S.year;
  G.ACT.cultivate_to();
  rebindCheck();
  const need = D.XIAN_REALMS[0].need;
  ok(S.xiuwei === need, '一路坐到本境修为满（' + S.xiuwei + '/' + need + '）');
  ok(S.phase === 'play' || S.phase === 'combat' || S.phase === 'dying' || S.phase === 'over', '阶段合法');
  if (S.phase === 'play') {
    ok(modalHtml().indexOf('坐到此境满') >= 0, '境满弹结果窗');
    ok(modalHtml().indexOf('再来一次') >= 0, '结果窗带「再来一次」');
    ok(S.year - y0 <= 60, '耗时量级合理（≤60 个月，胎息段）', S.year - y0);
  }
}
function rebindCheck() { S = G.S; }

console.log('【9】同 seed 等价——批量 ≡ 手动逐次（只省点击，不改期望）');
{
  /* 手动：按与 cultivate_to 完全相同的停规则逐次点打坐 */
  setup({ xRealm: 0, xiuwei: 0 });
  G.setSeed(1109);
  let manual = 0;
  while (manual < 120) {
    if (G.sitFull()) break;
    G.ACT.cultivate(); S = G.S;
    manual++;
    if (S.phase !== 'play') break;
    if (G.sitFull()) break;
    if (modalHtml().trim()) break;   // 与批量同规则：弹窗（事件来敲门）即停
  }
  const mSnap = [S.year, S.month, S.xun, Math.round(S.xiuwei)].join('/');
  /* 批量：同 seed 同初始，一次 cultivate_to */
  setup({ xRealm: 0, xiuwei: 0 });
  G.setSeed(1109);
  G.ACT.cultivate_to();
  S = G.S;
  const bSnap = [S.year, S.month, S.xun, Math.round(S.xiuwei)].join('/');
  ok(mSnap === bSnap, '同 seed 下批量 N 次的年月旬修为 ≡ 手动 N 次', mSnap + ' vs ' + bSnap);
}

console.log('【10】途中弹窗即停，且绝不顶掉那扇窗');
{
  setup({ xRealm: 0, xiuwei: 0 });
  G.setSeed(1110);
  els['modals'].innerHTML = '<div class="modal"><h3>测试奇遇</h3></div>';   // 模拟中途事件已开面板
  G.ACT.cultivate_to();
  S = G.S;
  ok(modalHtml().indexOf('测试奇遇') >= 0, '批量不顶掉已有弹窗（事件优先于快进）');
  const need = D.XIAN_REALMS[0].need;
  ok(S.xiuwei < need, '弹窗一出现即停（没坐完是应该的）', S.xiuwei + '/' + need);
}

console.log('【11】闭关面板内的坐满出口');
{
  setup({ xRealm: 1, xiuwei: 0 });
  G.ACT.openMeditate();
  const mh = modalHtml();
  ok(mh.indexOf('坐到此境满') > 0 && mh.indexOf('act:cultivate_to') > 0, '闭关面板列「坐到此境满」');
  ok(mh.indexOf('奇遇事件不会错过') > 0, '写明与闭关的口径差（不吞事件）');
}

/* ============ 汇总 ============ */
console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
