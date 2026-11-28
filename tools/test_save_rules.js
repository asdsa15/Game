// 存档规则层专项：验证纯预检、迁移与批量默认值，不依赖 DOM 或 localStorage。
// 用法：node tools/test_save_rules.js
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
const SAVE = RULES.save;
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
function state(extra) {
  return Object.assign({ started: true, name: '测试道友', dao: '清微' }, extra || {});
}

ok(!!SAVE && SAVE.version === '10.2', '存档命名空间保留 SAVE_VER=10.2');
ok(SAVE.envelope === RULES.envelope && SAVE.checkSaveVersion === RULES.checkSaveVersion,
  '原有顶层存档入口继续兼容');

ok(SAVE.validateSave(state()).ok === true, '裸状态存档可识别');
ok(SAVE.validateSave(SAVE.envelope(state())).state.dao === '清微', '信封存档可提取内层状态');
ok(SAVE.validateSave({ save: SAVE.envelope(state()) }).ok === true, '槽位记录形式可识别');
ok(SAVE.validateSave(SAVE.envelope({ started: false })).ok === false, '未开局存档被拒绝');
ok(SAVE.validateSave({ foo: 1 }).ok === false, '无法识别的对象被拒绝');
ok(SAVE.validateSave({ format: 'wxcs3-all', slots: {} }).ok === false, '备份包不能当作单档载入');
ok(SAVE.validateSave({ format: 'wxcs3-save', version: '8.1', state: state() }).ok === true,
  '旧版本信封仍按原兼容策略读取');

ok(JSON.stringify(SAVE.normalizeBatchN(4, 3, 12)) === JSON.stringify({ shop: 4, gather: 3, craft: 4 }),
  '裸数字批量值继续铺开并按上限收敛');
ok(JSON.stringify(SAVE.normalizeBatchN({ shop: 0, gather: 99, craft: -2 }, 3, 12)) ===
  JSON.stringify({ shop: 0, gather: 3, craft: 1 }), '批量对象保留买满语义与边界');
const batchInput = { shop: 2, gather: 3, craft: 4 };
SAVE.normalizeBatchN(batchInput, 3, 12);
ok(JSON.stringify(batchInput) === JSON.stringify({ shop: 2, gather: 3, craft: 4 }),
  '批量标准化不修改输入对象');

const oldBenming = { artId: 'jiuzhuan', name: '问道剑', tier: 9, xp: 120, dmg: -3 };
const migratedBenming = SAVE.migrateBenming(oldBenming, { rootEls: ['fire'] });
ok(migratedBenming.ver === 2 && migratedBenming.form === 'sword' && migratedBenming.el === 'fire',
  '旧本命迁移保持器形、五行与版本');
ok(migratedBenming.tier === 4 && migratedBenming.xp === 100 && migratedBenming.dmg === 0,
  '本命残缺/越界字段按原规则收敛');
const benmingOnce = JSON.stringify(migratedBenming);
SAVE.migrateBenming(migratedBenming, { rootEls: ['fire'] });
ok(JSON.stringify(migratedBenming) === benmingOnce, '本命迁移幂等');

const talState = { arts: ['huoyuyuan', 'duzuo', 'huoyuyuan', 'jinchuan'], talismans: { huoyuyuan: 2 } };
SAVE.migrateTalismans(talState);
ok(JSON.stringify(talState.arts) === JSON.stringify(['duzuo']), '旧符箓从法器数组迁出且保留破宝锥');
ok(talState.talismans.huoyuyuan === 4 && talState.talismans.jinchuan === 1,
  '符箓迁移按出现次数累加');
const talOnce = JSON.stringify(talState);
SAVE.migrateTalismans(talState);
ok(JSON.stringify(talState) === talOnce, '符箓迁移幂等');

const backup = {
  format: 'wxcs3-all',
  version: '10.2',
  slots: {
    5: { save: SAVE.envelope(state({ dao: '五' })) },
    1: state({ dao: '一' })
  }
};
const backupBefore = JSON.stringify(backup);
const checkedBackup = SAVE.validateSlotBackup(backup);
ok(checkedBackup.ok === true, '合法全槽位备份通过预检');
ok(checkedBackup.records.map(function (r) { return r.key; }).join(',') === '1,5',
  '备份记录按槽位号稳定排序');
ok(JSON.stringify(backup) === backupBefore, '备份预检不修改输入');

ok(SAVE.validateSlotBackup({ format: 'wxcs3-all', slots: { 6: state() } }).ok === false,
  '越界槽位键被拒绝');
ok(SAVE.validateSlotBackup({ format: 'wxcs3-all', slots: { '01': state() } }).ok === false,
  '非规范槽位键被拒绝');
ok(SAVE.validateSlotBackup({ format: 'wxcs3-all', slots: { 1: { started: false } } }).ok === false,
  '备份中的未开局记录被拒绝');
ok(SAVE.validateSlotBackup({ format: 'wxcs3-save', slots: { 1: state() } }).ok === false,
  '错误外层格式被拒绝');
ok(SAVE.validateSlotBackup({ format: 'wxcs3-all', slots: {} }).ok === false,
  '空备份包被拒绝');
const mixedBad = SAVE.validateSlotBackup({
  format: 'wxcs3-all',
  slots: { 1: state(), 2: { started: false } }
});
ok(mixedBad.ok === false && mixedBad.records.length === 0,
  '任一坏记录导致整包预检失败，不返回半套可写记录');

console.log('\nSAVE_RULES: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
