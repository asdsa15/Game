#!/usr/bin/env node
/**
 * 战斗平衡静态校验（《战斗与经济优化方案》§6.2 的 L1 层）。
 *
 *   npm run check:balance
 *
 * 只做**静态表断言**，不跑模拟、不依赖构建产物。口径依据见
 * `docs/05_架构方案/战斗平衡口径定义_20261205.md`：
 * - L1（本脚本）：表结构与区间，阻塞 CI
 * - L2（后续）：套利/出售价不变量
 * - L3（后续）：TTK/胜率分布，只报告不阻塞
 *
 * 为什么 L1 值得独立成门禁：这几张表是「游戏规则的数值入口」，
 * 改错一个键名或越界一个值，运行时不会报错——规则层会静默回落默认值，
 * 表现是「表看着有、其实没生效」。只有静态断言能抓住这种失效。
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const TABLES = path.join(ROOT, 'packages/content/tables');

const issues = [];
function fail(table, detail) {
  issues.push({ table, detail });
}

function readTable(name) {
  const file = path.join(TABLES, name + '.json');
  if (!fs.existsSync(file)) {
    fail(name, '表文件不存在，规则层会整体回落默认值');
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    fail(name, 'JSON 解析失败：' + String((error && error.message) || error));
    return null;
  }
}

/* ---------- 1. COMBAT_CAPS：七键齐全且在区间 ---------- */
// 键名与区间是 `packages/core/src/rules/combat-caps.ts` 的 TABLE_KEYS 与
// `packages/content/src/validate.ts` 的 COMBAT_CAP_RULES 的副本。
// 三处任一改名，这里会红——这正是我们要的：不要让「表与代码对不上」静默通过。
const CAP_RULES = [
  {
    key: 'PLAYER_GUARD_CAP',
    min: 0.5,
    max: 1,
    why: '低于 0.5 等于没有减伤上限；大于 1 会让 1-guard 为负、伤害变负',
  },
  {
    key: 'SHRED_CAP',
    min: 0.5,
    max: 5,
    why: '破甲增伤上限；过小让 shred 形同虚设，过大等于没有上限',
  },
  {
    key: 'BURN_MUL_CAP',
    min: 1,
    max: 10,
    why: '灼烧跳伤倍率；基础 4.5%，×10 就是每跳 45% 最大气血',
  },
  { key: 'POISON_PCT_CAP', min: 0.01, max: 1, why: '中毒每跳占比；超过 1 等于一击必杀' },
  { key: 'HEAL_BONUS_CAP', min: 0, max: 5, why: '治疗加成系数；过大让回血快过掉血' },
  { key: 'CTRL_IMMUNE_TURNS', min: 1, max: 20, why: '硬控免疫回合；为 0 则连续硬控无限生效' },
  {
    key: 'MAX_TICKS',
    min: 10,
    max: 100000,
    why: '战斗时间上限；过小会误判正常战斗超时，过大等于没有上限',
  },
];

function checkCombatCaps() {
  const table = readTable('combat');
  if (!table) return;
  const caps = table.COMBAT_CAPS;
  if (!caps || typeof caps !== 'object' || Array.isArray(caps)) {
    fail('COMBAT_CAPS', '缺失或形态错误（应为键值对象）');
    return;
  }
  for (const rule of CAP_RULES) {
    const value = caps[rule.key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      fail('COMBAT_CAPS.' + rule.key, '缺失或非数字：' + String(value) + '（' + rule.why + '）');
      continue;
    }
    if (value < rule.min || value > rule.max) {
      fail(
        'COMBAT_CAPS.' + rule.key,
        '值为 ' + value + '，应在 [' + rule.min + ', ' + rule.max + '] 内（' + rule.why + '）',
      );
    }
  }
  const known = new Set(CAP_RULES.map((r) => r.key));
  for (const key of Object.keys(caps)) {
    if (!known.has(key))
      fail('COMBAT_CAPS.' + key, '未知键：规则层不读它，写进来只制造「看着有其实没读」');
  }
}

/* ---------- 2. FOE_BASE：结构合法且不触发位格压制 ---------- */
function checkFoeBase() {
  const table = readTable('combat');
  if (!table) return;
  const rows = table.FOE_BASE;
  if (!Array.isArray(rows) || !rows.length) {
    fail('FOE_BASE', '缺失或为空：cmdStartCombat 会整体回落到橡皮筋推算');
    return;
  }
  const styles = new Set((table.FOE_STYLES || []).map((s) => String(s.id)));
  const realms = readTable('realm');
  const realmCount = realms && Array.isArray(realms.XIAN_REALMS) ? realms.XIAN_REALMS.length : 0;
  const seen = new Set();
  rows.forEach((row, index) => {
    const id = String(row.id || '');
    const where = 'FOE_BASE[' + index + ']' + (id ? '.' + id : '');
    if (!id) {
      fail(where, 'id 不能为空');
      return;
    }
    if (seen.has(id)) fail(where, 'id 重复');
    seen.add(id);
    for (const field of ['hp', 'power']) {
      const value = row[field];
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        fail(where + '.' + field, '必须是正数：' + String(value) + '（该字段直接注入 FoeState）');
      }
    }
    if (!styles.has(String(row.styleId))) {
      fail(where + '.styleId', '招式风格不存在：' + String(row.styleId) + '（敌人会拿不到出招表）');
    }
    if (realmCount && (Number(row.realm) < 0 || Number(row.realm) >= realmCount)) {
      fail(where + '.realm', '境界下标越界：' + String(row.realm) + '（共 ' + realmCount + ' 境）');
    }
    // 位格压制：gapMul 在 gap>=1 时让玩家伤害只剩 45%。同境界敌人不该触发。
    const expectedRank = Number(row.realm) * 6;
    if (Number(row.rank) !== expectedRank) {
      fail(
        where + '.rank',
        '为 ' +
          row.rank +
          '，同境界应为 ' +
          expectedRank +
          '（差距会触发 gapMul 压制，玩家伤害 ×0.45）',
      );
    }
  });
}

/* ---------- 3. SKILL_USES：只约束强招 ---------- */
function checkSkillUses() {
  const table = readTable('combat');
  if (!table) return;
  const uses = table.SKILL_USES;
  if (!Array.isArray(uses) || !uses.length) {
    fail('SKILL_USES', '缺失或为空：术法将只剩灵力约束，强招可无限放');
    return;
  }
  const skills = readTable('gongfa');
  const byName = new Map(
    (skills && Array.isArray(skills.SKILLS) ? skills.SKILLS : []).map((s) => [String(s.name), s]),
  );
  for (const [index, row] of uses.entries()) {
    const name = String(row.name || '');
    const where = 'SKILL_USES[' + index + ']' + (name ? '.' + name : '');
    const skill = byName.get(name);
    if (!skill) {
      fail(where, '名字对不上 SKILLS：规则层永远查不到，次数限制形同虚设');
      continue;
    }
    const cap = Number(row.uses);
    if (!Number.isInteger(cap) || cap <= 0) {
      fail(where + '.uses', '必须是正整数：' + String(row.uses));
    }
    // 只约束强招：普招限次会让「平实一击」不可用
    if (Number(skill.mul) < 1.5) {
      fail(where + '.uses', '该术法 mul=' + skill.mul + '（<1.5），普招不该限次');
    }
  }
}

/* ---------- 执行 ---------- */
checkCombatCaps();
checkFoeBase();
checkSkillUses();

if (issues.length) {
  console.error('[balance] 战斗平衡静态校验失败，共 ' + issues.length + ' 项：');
  for (const item of issues) console.error('  ✗ ' + item.table + ' — ' + item.detail);
  console.error('');
  console.error('口径定义见 docs/05_架构方案/战斗平衡口径定义_20261205.md');
  process.exit(1);
}

const combat = JSON.parse(fs.readFileSync(path.join(TABLES, 'combat.json'), 'utf8'));
console.log(
  '[balance] L1 静态校验通过：COMBAT_CAPS ' +
    CAP_RULES.length +
    ' 键 · FOE_BASE ' +
    combat.FOE_BASE.length +
    ' 条 · SKILL_USES ' +
    combat.SKILL_USES.length +
    ' 条',
);
