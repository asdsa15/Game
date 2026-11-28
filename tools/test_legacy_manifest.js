// 旧脚本 manifest 与通用加载器专项。
const vm = require('vm');
const { manifest, legacyFiles, loadLegacy } = require('./legacy-loader');

let pass = 0;
let fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('  ✔', name); }
  else { fail++; console.log('  ✘', name); }
}

const full = legacyFiles('full');
ok(full.length === 19, 'full profile 包含 5 个核心脚本与 14 个功能扩展');
ok(full[0] === 'legacy/data/wxcs3-data.js' && full[4] === 'legacy/engine/wxcs3-game.js', '核心脚本顺序保持 data→art→icons→rules→game');
ok(full[full.length - 1] === 'legacy/engine/wxcs3-ext-95-fruit.js', '扩展按 manifest 显式顺序加载');
ok(full.indexOf('wxcs3-ext-demo.js') < 0, 'demo 模板不进入 full profile');
ok(legacyFiles('engine').length === 3, 'engine profile 只加载 data/rules/game');
ok(legacyFiles('world').length === 17, 'world profile 加载全部生产扩展');
ok(legacyFiles('sim').length === 16 && legacyFiles('sim').indexOf('legacy/engine/wxcs3-ext-93-timed.js') < 0,
  'sim profile 保留除时限事件外的扩展语义');
ok(legacyFiles('iconsWorld').indexOf('legacy/web/wxcs3-icons.js') >= 0, 'iconsWorld profile 保留图标层');
ok(legacyFiles('ritual').join(',') === 'legacy/data/wxcs3-data.js,legacy/engine/wxcs3-rules.js,legacy/web/wxcs3-art.js,legacy/engine/wxcs3-game.js',
  'ritual profile 保留原专项测试顺序');

let unknown = false;
try { legacyFiles('missing'); } catch (e) { unknown = true; }
ok(unknown, '未知 profile 显式失败');

const ruleWindow = {};
const ruleCtx = { window: ruleWindow, console, Math, Object, Array, JSON, String, Number, Date };
ruleCtx.globalThis = ruleCtx;
vm.createContext(ruleCtx);
loadLegacy(ruleCtx, 'rules');
ok(!!ruleWindow.WXCS3_RULES && ruleWindow.WXCS3_RULES.SAVE_VER === '10.2',
  'rules profile 可独立加载规则层');

const gameWindow = { addEventListener() {}, removeEventListener() {} };
const gameCtx = {
  window: gameWindow,
  document: { readyState: 'loading', addEventListener() {} },
  console, Math, Object, Array, JSON, String, Number, Date, parseInt, parseFloat, isNaN
};
gameCtx.globalThis = gameCtx;
vm.createContext(gameCtx);
loadLegacy(gameCtx, 'world');
ok(!!gameWindow.WXCS3 && !!gameWindow.WXCS3_EXT, 'world profile 可加载引擎与扩展');
ok(!gameWindow.WXCS3_EXT_ACT || !gameWindow.WXCS3_EXT_ACT.hello, '加载器不会混入 demo 的 hello 动作');
ok(manifest.extensions.length === 14 && manifest.excluded.length === 1, 'manifest 明确区分生产扩展与模板');

console.log('\nLEGACY_MANIFEST: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
