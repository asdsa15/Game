// 随机源模块专项：验证 rules 层工厂与 game.js 兼容入口的序列、seed 和重置语义。
// 用法：node tools/test_rng.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const { loadLegacy } = require('./legacy-loader');

const window = {};
const ctx = {
  window,
  document: { readyState: 'loading', addEventListener() {} },
  console, Math, Object, Array, JSON, String, Number, Date,
  parseInt, parseFloat, isNaN,
};
ctx.globalThis = ctx;
vm.createContext(ctx);
loadLegacy(ctx, 'engine');

const RULES = window.WXCS3_RULES;
const G = window.WXCS3;
const EXPECTED = [
  0.9797282677609473,
  0.3067522644996643,
  0.484205421525985,
  0.817934412509203,
  0.5094283693470061,
  0.34747186047025025,
  0.07375754183158278,
  0.7663964673411101,
];

let pass = 0;
let fail = 0;
function ok(cond, name, extra) {
  if (cond) {
    pass++;
    console.log('  ✔', name);
  } else {
    fail++;
    console.log('  ✘', name, extra === undefined ? '' : extra);
  }
}
function sequence(rng, count) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(rng());
  return out;
}

ok(!!RULES && typeof RULES.createRng === 'function', 'rules 层导出 createRng');
ok(!!G && typeof G.setSeed === 'function' && typeof G.getSeed === 'function' && typeof G.rng === 'function',
  'game.js 保留 setSeed/getSeed/rng 兼容入口');

const first = RULES.createRng();
ok(first.setSeed(12345) === 12345, '数字 seed 原样转 32 位后返回');
ok(first.currentSeed() === 12345, 'currentSeed 返回当前 seed');
ok(JSON.stringify(sequence(first.rng, EXPECTED.length)) === JSON.stringify(EXPECTED),
  '固定 seed 的 mulberry32 序列与拆分前一致');

const second = RULES.createRng();
second.setSeed(12345);
ok(JSON.stringify(sequence(second.rng, EXPECTED.length)) === JSON.stringify(EXPECTED),
  '同 seed 的独立实例序列可复现');

const textSeed = RULES.createRng();
ok(textSeed.setSeed('abc') === 440920331, '字符串 seed 继续使用 hashStr');
ok(JSON.stringify(sequence(textSeed.rng, 4)) === JSON.stringify(sequence(RULES.mulberry32(440920331), 4)),
  '字符串 seed 的随机序列与拆分前一致');

const originalRandom = Math.random;
let fallbackCalls = 0;
try {
  Math.random = function () { fallbackCalls++; return 0.25; };
  const reset = RULES.createRng();
  reset.setSeed(7);
  ok(reset.setSeed(null) === null && reset.currentSeed() === null, 'setSeed(null) 清除 seed 与 PRNG');
  ok(reset.rng() === 0.25 && fallbackCalls === 1, '清除 seed 后回退 Math.random');
} finally {
  Math.random = originalRandom;
}

const originalMulberry = RULES.mulberry32;
let wrapperCalls = 0;
try {
  RULES.mulberry32 = function (seed) {
    wrapperCalls++;
    return originalMulberry(seed);
  };
  const wrapped = RULES.createRng();
  wrapped.setSeed(99);
  ok(wrapperCalls === 1, 'createRng 动态调用 RULES.mulberry32，保留 sim 游标包装能力');
} finally {
  RULES.mulberry32 = originalMulberry;
}

const tools = RULES.createRng();
tools.setSeed(12345);
ok(tools.rnd(100) === 98, 'rnd(n) 保持原区间与随机消耗');
ok(tools.rnd100() === 31, 'rnd100() 复用同一随机序列');
ok(tools.pick(['a', 'b', 'c']) === 'b', 'pick() 保持原索引算法');
const pickSource = ['a', 'b', 'c', 'd'];
ok(JSON.stringify(tools.pickN(pickSource, 3)) === JSON.stringify(['d', 'b', 'a']),
  'pickN() 保持原抽取顺序与随机消耗');
ok(JSON.stringify(pickSource) === JSON.stringify(['a', 'b', 'c', 'd']), 'pickN() 不修改原数组');

ok(RULES.clamp(-1, 0, 10) === 0 && RULES.clamp(11, 0, 10) === 10, 'clamp 纯函数行为不变');
ok(RULES.numOr(NaN, 7) === 7 && RULES.numOr(3, 7) === 3, 'numOr 纯函数行为不变');
ok(RULES.clampNum(undefined, 1, 5) === 1 && RULES.clampNum(NaN, 1, 5, 3) === 3 &&
  RULES.clampNum(9, 1, 5) === 5, 'clampNum 保留默认值与边界语义');
ok(RULES.esc(`<&>"'`) === '&lt;&amp;&gt;&quot;&#39;', 'esc 保持 HTML 转义结果');

G.setSeed(12345);
ok(G.getSeed() === 12345, 'game.js 兼容入口返回同一 seed');
ok(JSON.stringify(sequence(G.rng, EXPECTED.length)) === JSON.stringify(EXPECTED),
  'game.js 兼容入口序列与 rules 工厂一致');
G.setSeed(null);
ok(G.getSeed() === null, 'game.js 兼容入口支持清除 seed');

console.log(`RNG: ${pass} 通过 / ${fail} 失败`);
if (fail) process.exit(1);
