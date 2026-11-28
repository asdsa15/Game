// 纯规则层专项：验证从 game.js 下沉的纪事分类与文本工具。
// 用法：node tools/test_rules.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const { loadLegacy } = require('./legacy-loader');

const window = {};
const ctx = { window, console, Math, Object, Array, JSON, String, Number, Date };
ctx.globalThis = ctx;
vm.createContext(ctx);
loadLegacy(ctx, 'rules');

const RULES = window.WXCS3_RULES;
let pass = 0;
let fail = 0;
function ok(cond, name) {
  if (cond) {
    pass++;
    console.log('  ✔', name);
  } else {
    fail++;
    console.log('  ✘', name);
  }
}

ok(RULES.guessCat('炼一炉丹，丹成', '') === 'craft', '四艺关键词优先归为 craft');
ok(RULES.guessCat('炸炉了', 'danger') === 'craft', 'danger 不覆盖四艺事故优先级');
ok(RULES.guessCat('你被击中', 'danger') === 'combat', 'danger 默认归为 combat');
ok(RULES.guessCat('买入灵石', '') === 'trade', '交易关键词归为 trade');
ok(RULES.guessCat('师父来访', '') === 'npc', '人事关键词归为 npc');
ok(RULES.guessCat('打坐修为增加', '') === 'cult', '修行关键词归为 cult');
ok(RULES.guessCat('遇见奇遇', '') === 'enc', '奇遇关键词归为 enc');
ok(RULES.guessCat('听说世道变了', '') === 'story', '世情关键词归为 story');
ok(RULES.guessCat('', '') === 'misc', '无匹配时归为 misc');
ok(RULES.catName('craft') === '四艺' && RULES.catName('not-real') === '杂记', 'catName 保持中文名与兜底');
ok(RULES.stripTags('<b>文本</b>') === '文本', 'stripTags 保持标签清理结果');
ok(RULES.LOG_CATS.length === 8 && RULES.LOG_CATS[0].id === 'combat' &&
  RULES.LOG_CATS[7].id === 'misc', 'LOG_CATS 继续暴露 8 类稳定顺序');

console.log(`RULES: ${pass} 通过 / ${fail} 失败`);
if (fail) process.exit(1);
