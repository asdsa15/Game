// 仪式插画接线专项：键选择 + 仙道大/小阶 + 天劫 + 神道破柱后续流程
// 用法：node tools/test_ritual.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
const { loadLegacy } = require('./legacy-loader');

function makeEl(id) {
  return {
    id, innerHTML: '', textContent: '', value: '', className: '', checked: false,
    style: {}, dataset: {}, children: [], parentNode: null, scrollTop: 0,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, removeEventListener() {}, appendChild() {}, removeChild() {},
    setAttribute() {}, getAttribute() { return null; }, querySelector() { return makeEl('q'); },
    querySelectorAll() { return []; }, closest() { return null; }, contains() { return false; },
    focus() {}, click() {}, insertAdjacentHTML() {}, scrollIntoView() {}
  };
}
const els = {};
const document = {
  readyState: 'complete', visibilityState: 'visible',
  body: makeEl('body'), documentElement: makeEl('html'),
  getElementById(id) { if (!els[id]) els[id] = makeEl(id); return els[id]; },
  querySelector() { return makeEl('q'); }, querySelectorAll() { return []; },
  createElement() { return makeEl('new'); }, addEventListener() {}, removeEventListener() {}
};
const store = {};
const localStorage = {
  getItem(k) { return k in store ? store[k] : null; },
  setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; }
};
const window = {
  document, localStorage, addEventListener() {}, removeEventListener() {},
  setTimeout() { return 0; }, clearTimeout() {}, innerWidth: 1280, innerHeight: 800,
  matchMedia() { return { matches: false, addEventListener() {} }; },
  getComputedStyle() { return {}; }, URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} },
  navigator: { userAgent: 'node' }, location: { href: 'http://localhost/' },
  alert() {}, confirm() { return true; }, prompt() { return ''; }
};
const ctx = {
  window, document, localStorage, console, Math, Object, Array, JSON, String, Number, Date,
  parseInt, parseFloat, isNaN, setTimeout: window.setTimeout, clearTimeout: window.clearTimeout,
  URL: window.URL, Blob: function () {}, FileReader: function () {}, requestAnimationFrame() { return 0; }
};
ctx.globalThis = ctx;
vm.createContext(ctx);
loadLegacy(ctx, 'ritual');
const G = window.WXCS3;
const D = G.D;
const S = G.S;
let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  ✔ ' + name); }
  else { fail++; console.log('  ✘ ' + name, extra === undefined ? '' : extra); }
}
function modal() { return els.modals ? els.modals.innerHTML : ''; }
function hasArt(key) { return modal().includes('art/scenes/' + key + '.jpg'); }
function setup(opts) {
  Object.assign(S, {
    phase: 'play', started: true, age: 40, lifeMax: 400, lifeStop: false,
    cultivation: 'xian', root: 'true_', rootEls: ['jin', 'mu', 'shui'],
    gongfa: ['juqi'], daogong: 'juqi', ownedGongfa: ['juqi'], body: 'plain',
    xRealm: 0, xStage: 0, xiuwei: 0, shenTong: [], logSeq: 0,
    hp: 10000, hpMax: 10000, mp: 10000, mpMax: 10000,
    stones: 999999, month: 3, year: 388, turn: 0,
    log: [], chronicle: [], ledger: { income: [], expense: [] },
    bag: {}, bagMat: {}, arts: [], disks: [], craftedQ: {},
    stats: { qualify: 20, insight: 20, sense: 20, speed: 20, heart: 20, fate: 20 },
    combat: null, preBuff: null, talismans: {}, skillsKnown: [], skillsEquip: [],
    pillar: 0, pos: 0, guowei: null, miao: '野祀', miaoUp: {},
    followers: 10000, piety: 1, xianghuo: 100000000, meditate: false,
    arrears: 0, templeBroken: false, lingqi: 3,
    lifeStopUsed: false, mpGfMul: 1, lifeGfBonus: 0, stUsed: null,
    npcs: {}, npcCall: null, hooksGiven: [], disciples: [], disciplesOut: [],
    equipped: {}, daoFruit: null, timed: null, ruin: null, relics: [],
    benming: null, school: null, sect: null, clan: null, cave: { facilities: {} },
    unlockStage: 0, inDongtian: false, needsAnchorFlag: false, dockOpen: {},
    holdsEvent: true, pendingEnc: null, pendingVengeance: false, pendingTx: null,
    craft: { dan: 0, qi: 0, fu: 0, zhen: 0, mat: 0 }, dishes: { dan: 0, qi: 0, fu: 0, zhen: 0 },
    tally: {}, flags: {}, beasts: {}, warBeast: 0, beastOfficer: false, beastFedMonth: 0,
    ach: { dao_daotai: true },
    prep: null, trib: null, tribLock: 0, legacy: null, bloodDebt: 0, legacyPact: null,
    sureflag: false, suiFlag: false, miaoHao: null, xianshengCount: 0, hdRate: 0,
    tutStep: (D.TUTORIAL_STEPS || []).length,
    afterBreak: [], breakPop: null, pendingQuanbing: false,
    lu: null, luHistory: [], daoyin: [
      { kind: 'gan', g: 0 }, { kind: 'gan', g: 1 }, { kind: 'zhi', z: 0 }, { kind: 'zhi', z: 1 }
    ]
  });
  Object.assign(S, opts || {});
  G.setSeed(20261126);
}

console.log('=== 1. 19 个仪式键与兜底 ===');
D.XIAN_REALMS.forEach(function (r) { ok(G.ritualArtKey('break', r.idx) === 'break_' + r.idx, '仙道 ' + r.name + ' → break_' + r.idx); });
D.PILLARS.forEach(function (p) { ok(G.ritualArtKey('pillar', p.idx) === 'pillar_' + p.idx, p.title + ' → pillar_' + p.idx); });
D.TRIBULATION.forEach(function (t) { ok(G.tribArtKey(t.id) === 'trib_' + t.id, t.name + ' → trib_' + t.id); });
ok(G.ritualArtKey('break', 99) === 'break', '越界破境键回退 break');
ok(G.ritualArtKey('pillar', -1) === 'break', '越界破柱键回退 break');
ok(G.tribArtKey('unknown') === 'break', '未知天劫回退 break');
setup({ justBroke: true, xRealm: 3 });
ok(G.sceneArtKey() === 'break_3', 'justBroke 场景横幅取当前大境专属键');

console.log('=== 2. 天劫进入弹窗即显示对应图 ===');
function seedForTribulation(id) {
  for (let seed = 1; seed < 1000; seed++) {
    G.setSeed(seed);
    if (G.tribRoll() === id) return seed;
  }
  throw new Error('找不到天劫种子：' + id);
}
D.TRIBULATION.forEach(function (t) {
  setup({ xRealm: 1, xStage: D.XIAN_REALMS[1].stages.length - 1, trib: null });
  G.setSeed(seedForTribulation(t.id));
  G.ACT.do_xbreak();
  ok(hasArt('trib_' + t.id), t.name + '渡劫弹窗显示 trib_' + t.id);
  ok(!hasArt('break_1'), t.name + '渡劫弹窗不误用破境图');
});

console.log('=== 3. 小阶不误用大境图，大境界成功显示专属图 ===');
setup({ xRealm: 1, xStage: 0, trib: null });
G.ACT.do_xbreak();
ok(S.xStage === 1 && !hasArt('break_1'), '练气小阶成功不显示大境图');
for (let realm = 0; realm < 5; realm++) {
  const trib = D.TRIBULATION[realm % 5];
  setup({ xRealm: realm, xStage: D.XIAN_REALMS[realm].stages.length - 1, trib: null });
  G.setSeed(seedForTribulation(trib.id));
  G.ACT.do_xbreak();
  ok(hasArt('trib_' + trib.id), '渡劫确认显示 ' + trib.name);
  G.ACT.do_tribGo();
  ok(S.xRealm === realm + 1, '大境界成功进入 ' + D.XIAN_REALMS[realm + 1].name);
  ok(hasArt('break_' + (realm + 1)), '成功诗窗显示 break_' + (realm + 1));
}

console.log('=== 4. 神道破柱成功图与后续流程 ===');
setup({ cultivation: 'shen', pillar: 0, lu: null, tribLock: 0 });
G.ACT.do_pilbreak('self');
ok(S.pillar === 1 && hasArt('pillar_1'), '破柱成功先显示 pillar_1');
ok(S.pendingQuanbing === true, '成功弹窗保留 pendingQuanbing，不另建状态');
G.ACT.do_pilbreak_done();
ok(modal().includes('受箓 · 天授'), '确认后进入原受箓流程');
G.dispatch('do;lu:' + encodeURIComponent(D.LU[0].name));
ok(S.pendingQuanbing === false && modal().includes('本命权柄'), '受箓后继续原权柄流程');
setup({ cultivation: 'shen', pillar: 2, lu: { rank: '黄', name: '已有箓', eff: '' } });
G.ACT.do_pilbreak('self');
ok(S.pillar === 3 && hasArt('pillar_3'), '已有箓时也先显示 pillar_3');
G.ACT.do_pilbreak_done();
ok(!S.pendingQuanbing && modal().includes('本命权柄'), '已有箓时确认后直达权柄');

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败');
if (fail) process.exit(1);
