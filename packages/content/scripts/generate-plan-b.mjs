#!/usr/bin/env node
/**
 * 方案 B 独立内容层：读取真源与 overlay，稳定合并旧 119 表并生成契约。
 *
 * 旧提取器与秘境生成器仍各自拥有原产物；本层不写 realm/social/combat/economy。
 * CONTENT 的合并顺序固定为 legacy 116 → dungeon 3 → overlay → plan B 8。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.join(ROOT, 'plan-b');
const CHECK = process.argv.includes('--check');
const LEGACY_DOMAINS = [
  'meta',
  'realm',
  'char',
  'gongfa',
  'combat',
  'craft',
  'economy',
  'social',
  'world',
  'shinto',
];
const TABLE_NAMES = [
  'TITLES',
  'CODEX',
  'SPIRITS',
  'SPIRITS_TEXTS',
  'SPIRIT_COMBOS',
  'SKILL_ALLOWLIST',
  'CAVE',
  'DISASTER',
  'CREATION_WEIGHTS',
  'NATAL_GROWTH',
  'SECT_GROWTH',
  'SHEN_ORDER',
  'TIANJIANG_OFFICES',
  'CLAN_GROWTH',
  'BEAST_GROWTH',
  'BEAST_SPECIES',
  'BEAST_FORMATION',
  'BREAK_GATES',
  'BREAK_DESTINY',
  'SHEN_LOCATIONS',
  'SHENXING_TIERS',
  'VOWS',
  'HIGH_COMBAT_TEXT',
'TIANJIANG_ROSTER',
  'CREATION_EXTRA',
];
const PATCH_TABLE_NAMES = [
  'SHOP',
  'MATERIAL_EXT',
  'PILL_EXT',
  'DUNGEONS',
  'DUNGEON_ROOMS',
  'DUNGEON_REWARDS',
];
const ID = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const SOURCE_KEYS = ['cave', 'market', 'expedition', 'ritual'];
const TITLE_CONDITIONS = new Set([
  'achieve',
  'fate',
  'ending',
  'realm',
  'craft',
  'fame',
  'kill',
  'age',
]);
const TITLE_BONUSES = new Set([
  'life_max',
  'power',
  'craft_speed',
  'luck',
  'fame_gain',
  'lifespan',
]);
const TITLE_PCT_BONUSES = new Set(['craft_speed', 'luck', 'fame_gain']);
const TITLE_FLAT_BONUSES = new Set(['life_max', 'power', 'lifespan']);
const CODEX_BONUSES = new Set(['insight', 'life_max', 'power', 'craft_speed']);
const SPIRIT_ROLES = new Set(['combat', 'gather', 'support', 'alchemy', 'scout']);
const SPIRIT_RARITIES = new Set(['common', 'rare', 'epic', 'legendary']);
const CAVE_KINDS = new Set(['生产', '防御', '仓储']);
const DISASTER_KINDS = new Set(['荒兽', '劫气']);

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const digestOf = (value) =>
  crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const assert = (condition, message) => {
  if (!condition) throw new Error(`方案 B：${message}`);
};
const assertRows = (value, count, label) => {
  assert(Array.isArray(value) && value.length === count, `${label} 必须为 ${count} 条记录`);
};
const assertId = (id, label) => {
  assert(typeof id === 'string' && ID.test(id), `${label} 必须是 ASCII lower_snake：${id}`);
};
const exactKeys = (row, keys, label) => {
  assert(
    isObject(row) && JSON.stringify(Object.keys(row)) === JSON.stringify(keys),
    `${label} 字段必须且只能为 ${keys.join('/')}`,
  );
};
const uniqueIds = (rows, field, label) => {
  const seen = new Set();
  for (const [index, row] of rows.entries()) {
    const id = row[field];
    assertId(id, `${label}[${index}].${field}`);
    assert(!seen.has(id), `${label}.${field} 重复：${id}`);
    seen.add(id);
  }
  return seen;
};
const idsOf = (value) =>
  new Set(Array.isArray(value) ? value.map((row) => row.id).filter(Boolean) : []);
const positiveInt = (value) => Number.isInteger(value) && value > 0;
const nonNegativeInt = (value) => Number.isInteger(value) && value >= 0;
const probability = (value) => typeof value === 'number' && value >= 0 && value <= 1;

function walkStrings(value, visit) {
  if (typeof value === 'string') visit(value);
  else if (Array.isArray(value)) value.forEach((child) => walkStrings(child, visit));
  else if (isObject(value)) Object.values(value).forEach((child) => walkStrings(child, visit));
}

function kindOf(value) {
  if (Array.isArray(value)) return 'array';
  if (value === null) return 'null';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  if (typeof value === 'string' || typeof value === 'boolean' || typeof value === 'object')
    return typeof value;
  return 'any';
}

/** 从已校验真源推断严格类型快照； schema 随生成物签入，不在运行时自证。 */
function infer(samples) {
  const present = samples.filter((value) => value !== null && value !== undefined);
  const nullable = present.length !== samples.length || undefined;
  if (!present.length) return nullable ? { t: 'any', nullable } : { t: 'any' };
  const kinds = new Set(present.map(kindOf));
  if (kinds.has('number') && kinds.has('integer')) kinds.delete('integer');
  if (kinds.size > 1) return nullable ? { t: 'any', nullable } : { t: 'any' };
  const kind = [...kinds][0];
  if (kind === 'array') {
    const node = { t: 'array', of: infer(present.flat()) };
    return nullable ? { ...node, nullable } : node;
  }
  if (kind === 'object') {
    const keys = new Set(present.flatMap((value) => Object.keys(value)));
    const fields = {};
    const optional = [];
    for (const key of keys) {
      const values = present.map((value) => value[key]).filter((value) => value !== undefined);
      fields[key] = infer(values);
      if (present.some((value) => !(key in value))) optional.push(key);
    }
    const node = optional.length ? { t: 'object', fields, optional } : { t: 'object', fields };
    return nullable ? { ...node, nullable } : node;
  }
  const node = { t: kind };
  return nullable ? { ...node, nullable } : node;
}

const pkg = readJson(path.join(ROOT, 'package.json'));
assert(typeof pkg.version === 'string' && pkg.version.trim(), 'package.json 缺少 version');
const source = Object.fromEntries(
  TABLE_NAMES.map((name) => [
    name,
    readJson(path.join(SOURCE, 'tables', `${name.toLowerCase()}.json`)),
  ]),
);
const overlays = {
  realm: readJson(path.join(SOURCE, 'overlay', 'realm.json')),
  social: readJson(path.join(SOURCE, 'overlay', 'social.json')),
  meta: readJson(path.join(SOURCE, 'overlay', 'meta.json')),
  items: readJson(path.join(SOURCE, 'overlay', 'items.json')),
  dungeons: readJson(path.join(SOURCE, 'overlay', 'dungeons.json')),
};
const legacy = {};
for (const domain of LEGACY_DOMAINS) {
  Object.assign(legacy, readJson(path.join(ROOT, 'tables', `${domain}.json`)));
}
const base = { ...legacy, ...readJson(path.join(ROOT, 'tables', 'dungeons.json')) };
const legacyManifest = readJson(path.join(ROOT, 'tables', 'manifest.json'));
const baseManifest = readJson(path.join(ROOT, 'tables', 'dungeon-manifest.json'));
// 旧提取 116 表 + combat 域两张补充表（COMBAT_CAPS / FOE_BASE）= 118，再加秘境 3 表 = 121。
assert(
  Object.keys(base).length === 122,
  '合并基线必须是旧 119 表（116 + COMBAT_CAPS + FOE_BASE + SKILL_USES）+ 秘境 3 表',
);
assert(baseManifest.tables === 122 && digestOf(base) === baseManifest.digest, '旧 122 表清单过期');
assert(
  legacyManifest.digest === baseManifest.legacyDigest,
  'legacyDigest 必须从旧提取清单原样传递',
);

const materials = idsOf(base.MATERIAL_EXT);
const craftables = new Set([
  ...idsOf(base.PILL_EXT),
  ...idsOf(base.TALISMANS),
  ...idsOf(base.ARTIFACT_EXT),
  ...idsOf(base.ARRAY_DISKS),
]);
const itemRefs = {
  material: materials,
  pill: idsOf(base.PILL_EXT),
  talisman: idsOf(base.TALISMANS),
  artifact: idsOf(base.ARTIFACT_EXT),
  array: idsOf(base.ARRAY_DISKS),
};

// 称号：条件八类全覆盖，成就/结局/技艺/境界必须引用真实锚点。
const titles = source.TITLES;
assertRows(titles, 16, 'TITLES');
uniqueIds(titles, 'id', 'TITLES');
const conditions = new Set();
for (const [index, row] of titles.entries()) {
  const at = `TITLES[${index}]`;
  assert(typeof row.name === 'string' && row.name.trim(), `${at}.name 为空`);
  assert(typeof row.desc === 'string' && row.desc.trim(), `${at}.desc 为空`);
  assert(isObject(row.condition) && TITLE_CONDITIONS.has(row.condition.type), `${at} 条件类型非法`);
  conditions.add(row.condition.type);
  assert(
    typeof row.condition.target === 'string' && row.condition.target.trim(),
    `${at} 条件目标为空`,
  );
  assert(isObject(row.cond), `${at}.cond 必须为对象`);
  assert(
    row.cond.type === row.condition.type &&
      row.cond.ref === row.condition.target &&
      row.cond.n === row.condition.value,
    `${at} condition/cond 双契约不一致`,
  );
  assert(positiveInt(row.condition.value), `${at} 条件值必须为正整数`);
  if (row.condition.type === 'achieve')
    assert(idsOf(base.ACHIEVEMENTS).has(row.condition.target), `${at} 成就不存在`);
  if (row.condition.type === 'ending')
    assert(idsOf(base.ENDINGS).has(row.condition.target), `${at} 结局不存在`);
  if (row.condition.type === 'craft')
    assert(idsOf(base.CRAFT_ARTS).has(row.condition.target), `${at} 技艺不存在`);
  if (row.condition.type === 'realm')
    assert(row.condition.target in overlays.realm.DAOTRACE_CAP, `${at} 境界不存在`);
  assert(isObject(row.bonus) && TITLE_BONUSES.has(row.bonus.kind), `${at} 加成类型非法`);
  assert(
    probability(row.bonus.value) ? row.bonus.value >= 0 : row.bonus.value > 0,
    `${at} 加成值非法`,
  );
  if (TITLE_PCT_BONUSES.has(row.bonus.kind))
    assert(
      probability(row.bonus.value) && row.bonus.pct === row.bonus.value,
      `${at} 比率加成必须位于 0~1 且 pct 与 value 一致`,
    );
  if (TITLE_FLAT_BONUSES.has(row.bonus.kind))
    assert(
      positiveInt(row.bonus.value) && row.bonus.flat === row.bonus.value,
      `${at} 固定加成必须为正整数且 flat 与 value 一致`,
    );
  assert(
    TITLE_PCT_BONUSES.has(row.bonus.kind) ? !('flat' in row.bonus) : !('pct' in row.bonus),
    `${at} bonus 加成分支不唯一`,
  );
}
assert(conditions.size === TITLE_CONDITIONS.size, 'TITLES 条件必须覆盖八种类型');

// 图鉴：组成员不得重复或跨表错引。
const spirits = source.SPIRITS;
assertRows(spirits, 66, 'SPIRITS');
const spiritIds = uniqueIds(spirits, 'id', 'SPIRITS');
for (const id of spiritIds) assert(id.startsWith('sp_'), `SPIRITS id 必须以 sp_ 开头：${id}`);
const codex = source.CODEX;
assertRows(codex, 12, 'CODEX');
uniqueIds(codex, 'groupId', 'CODEX');
const codexKinds = new Set();
for (const [index, group] of codex.entries()) {
  const at = `CODEX[${index}]`;
  assert(typeof group.name === 'string' && group.name.trim(), `${at}.name 为空`);
  assert(['turn', 'daotong'].includes(group.kind), `${at}.kind 非法`);
  codexKinds.add(group.kind);
  assert(Array.isArray(group.members) && group.members.length > 0, `${at}.members 为空`);
  const seen = new Set();
  for (const member of group.members) {
    assert(isObject(member) && typeof member.id === 'string', `${at} 成员格式错误`);
    const refs = member.kind === 'spirit' ? spiritIds : itemRefs[member.kind];
    assert(refs?.has(member.id), `${at} 成员引用不存在：${member.kind}:${member.id}`);
    const key = `${member.kind}:${member.id}`;
    assert(!seen.has(key), `${at} 成员重复：${key}`);
    seen.add(key);
  }
  assert(
    JSON.stringify(group.memberIds) === JSON.stringify(group.members.map((member) => member.id)),
    `${at} members/memberIds 双契约不一致`,
  );
  assert(positiveInt(group.pointPer), `${at}.pointPer 必须为正整数`);
  assert(isObject(group.bonus) && CODEX_BONUSES.has(group.bonus.kind), `${at}.bonus 非法`);
  assert(
    probability(group.bonus.value) ? group.bonus.value >= 0 : group.bonus.value > 0,
    `${at} 加成值非法`,
  );
  if (group.bonus.kind === 'craft_speed') assert(probability(group.bonus.value), `${at} 比率越界`);
  assert(
    typeof group.bonus.pct === 'number' && group.bonus.pct === group.bonus.value / 100,
    `${at} bonus.pct 必须等于 value/100`,
  );
}
assert(codexKinds.size === 2, 'CODEX 必须同时包含 turn 与 daotong 组');

// 灵虫：四源权重逐只归一，四十个内嵌配方的材料与产物均真实存在。
let recipes = 0;
for (const [index, spirit] of spirits.entries()) {
  const at = `SPIRITS[${index}]`;
  assert(typeof spirit.name === 'string' && spirit.name.trim(), `${at}.name 为空`);
  assert(typeof spirit.art === 'string' && spirit.art.trim(), `${at}.art 为空`);
  assert(Number.isInteger(spirit.turn) && spirit.turn >= 1 && spirit.turn <= 6, `${at}.turn 越界`);
  assert(positiveInt(spirit.daotong), `${at}.daotong 必须为正整数`);
  assert(SPIRIT_ROLES.has(spirit.role), `${at}.role 非法`);
  assert(SPIRIT_RARITIES.has(spirit.rarity), `${at}.rarity 非法`);
  assert(materials.has(spirit.feed), `${at}.feed 材料不存在：${spirit.feed}`);
  assert(
    nonNegativeInt(spirit.hungerLimit) && spirit.hungerLimit >= 6,
    `${at}.hungerLimit 必须 ≥6`,
  );
  assert(isObject(spirit.base), `${at}.base 必须为对象`);
  for (const field of ['power', 'life', 'speed'])
    assert(
      typeof spirit.base[field] === 'number' && spirit.base[field] > 0,
      `${at}.base.${field} 必须为正数`,
    );
  assert(isObject(spirit.spirit_sources), `${at}.spirit_sources 缺失`);
  assert(
    JSON.stringify(Object.keys(spirit.spirit_sources).sort()) ===
      JSON.stringify([...SOURCE_KEYS].sort()),
    `${at}.spirit_sources 必须且只能包含四源`,
  );
  for (const key of SOURCE_KEYS)
    assert(probability(spirit.spirit_sources[key]), `${at}.spirit_sources.${key} 越界`);
  const sum = SOURCE_KEYS.reduce((total, key) => total + spirit.spirit_sources[key], 0);
  assert(Math.abs(sum - 1) <= 1e-9, `${at}.spirit_sources 权重和为 ${sum}`);
  if (spirit.recipe !== undefined) {
    recipes += 1;
    assert(isObject(spirit.recipe) && craftables.has(spirit.recipe.out), `${at}.recipe.out 不存在`);
    assert(positiveInt(spirit.recipe.cost), `${at}.recipe.cost 必须为正整数`);
    assert(
      isObject(spirit.recipe.mats) && Object.keys(spirit.recipe.mats).length > 0,
      `${at}.recipe.mats 为空`,
    );
    for (const [material, count] of Object.entries(spirit.recipe.mats)) {
      assert(materials.has(material), `${at}.recipe 材料不存在：${material}`);
      assert(positiveInt(count), `${at}.recipe 材料数量必须为正整数：${material}`);
    }
  }
}
assert(recipes === 46, 'SPIRITS 必须恰好包含 46 个内嵌配方');

const spiritTexts = source.SPIRITS_TEXTS;
assertRows(spiritTexts, 66, 'SPIRITS_TEXTS');
uniqueIds(spiritTexts, 'id', 'SPIRITS_TEXTS');
assert(
  JSON.stringify(spiritTexts.map((row) => row.id)) === JSON.stringify(spirits.map((row) => row.id)),
  'SPIRITS_TEXTS 必须按 SPIRITS 顺序逐只对应',
);
for (const [index, row] of spiritTexts.entries()) {
  const at = `SPIRITS_TEXTS[${index}]`;
  const spirit = spirits[index];
  exactKeys(row, ['id', 'name', 'desc', 'art'], at);
  assert(typeof row.name === 'string' && row.name.trim(), `${at}.name 为空`);
  assert(typeof row.desc === 'string' && row.desc.trim(), `${at}.desc 为空`);
  assert(typeof row.art === 'string' && row.art.trim(), `${at}.art 为空`);
  assert(row.name === spirit.name && row.art === spirit.art, `${at} 与 SPIRITS 名称/美术键不一致`);
}

const spiritCombos = source.SPIRIT_COMBOS;
assertRows(spiritCombos, 24, 'SPIRIT_COMBOS');
uniqueIds(spiritCombos, 'id', 'SPIRIT_COMBOS');
const spiritById = new Map(spirits.map((row) => [row.id, row]));
for (const [index, row] of spiritCombos.entries()) {
  const at = `SPIRIT_COMBOS[${index}]`;
  exactKeys(row, ['id', 'name', 'turn', 'dao', 'members', 'keep', 'art'], at);
  assert(typeof row.name === 'string' && row.name.trim(), `${at}.name 为空`);
  assert(typeof row.art === 'string' && row.art.trim(), `${at}.art 为空`);
  assert(Number.isInteger(row.turn) && row.turn >= 1 && row.turn <= 6, `${at}.turn 越界`);
  assert(positiveInt(row.dao), `${at}.dao 必须为正整数`);
  assert(Array.isArray(row.members) && row.members.length >= 2, `${at}.members 至少需要两只灵虫`);
  assert(Array.isArray(row.keep) && row.keep.length > 0, `${at}.keep 不能为空`);
  const members = new Set(row.members);
  const keep = new Set(row.keep);
  assert(members.size === row.members.length, `${at}.members 重复`);
  assert(keep.size === row.keep.length, `${at}.keep 重复`);
  let dao = 0;
  for (const id of row.members) {
    const spirit = spiritById.get(id);
    assert(spirit, `${at}.members 引用不存在：${id}`);
    assert(spirit.turn === row.turn, `${at}.members 灵虫转数不一致：${id}`);
    dao += spirit.daotong;
  }
  for (const id of row.keep) assert(members.has(id), `${at}.keep 不属于 members：${id}`);
  assert(row.dao === dao, `${at}.dao 必须等于成员道途值之和`);
}

const skillAllowlist = source.SKILL_ALLOWLIST;
assertRows(skillAllowlist, 60, 'SKILL_ALLOWLIST');
uniqueIds(skillAllowlist, 'id', 'SKILL_ALLOWLIST');
const skillIds = idsOf(base.SKILLS);
const skillGates = new Set();
for (const [index, row] of skillAllowlist.entries()) {
  const at = `SKILL_ALLOWLIST[${index}]`;
  exactKeys(row, ['id', 'skill', 'turn', 'daotong', 'art'], at);
  assert(skillIds.has(row.skill), `${at}.skill 不存在：${row.skill}`);
  assert(Number.isInteger(row.turn) && row.turn >= 1 && row.turn <= 6, `${at}.turn 越界`);
  assert(positiveInt(row.daotong), `${at}.daotong 必须为正整数`);
  assert(typeof row.art === 'string' && row.art.trim(), `${at}.art 为空`);
  const gate = `${row.skill}:${row.turn}`;
  assert(!skillGates.has(gate), `${at} 技能转数门禁重复`);
  skillGates.add(gate);
}

const foundation = source.CAVE?.FOUNDATION_OUT;
assert(
  isObject(source.CAVE) &&
    JSON.stringify(Object.keys(source.CAVE)) === '["FOUNDATION_OUT","FACILITIES","PLANTS"]',
  'CAVE 必须且只能包含 FOUNDATION_OUT、FACILITIES、PLANTS',
);
assertRows(foundation, 8, 'CAVE.FOUNDATION_OUT');
uniqueIds(foundation, 'id', 'CAVE.FOUNDATION_OUT');
let lastFoundation = -1;
for (const [index, row] of foundation.entries()) {
  const at = `CAVE.FOUNDATION_OUT[${index}]`;
  assert(typeof row.name === 'string' && row.name.trim(), `${at}.name 为空`);
  assert(CAVE_KINDS.has(row.kind), `${at}.kind 非法`);
  assert(typeof row.art === 'string' && row.art.trim(), `${at}.art 为空`);
  assert(row.max_lv === 5, `${at}.max_lv 必须为 5`);
  assert(row.out === '@主道' || materials.has(row.out), `${at}.out 引用不存在：${row.out}`);
  assert(nonNegativeInt(row.per_year), `${at}.per_year 必须为非负整数`);
  exactKeys(row.need, ['stones'], `${at}.need`);
  assert(nonNegativeInt(row.need.stones), `${at}.need.stones 必须为非负整数`);
  assert(
    nonNegativeInt(row.minFoundation) && row.minFoundation > lastFoundation,
    `${at} 门槛未严格递增`,
  );
  lastFoundation = row.minFoundation;
  assert(probability(row.yieldBonus), `${at}.yieldBonus 越界`);
}
const facilities = source.CAVE.FACILITIES;
assert(
  Array.isArray(facilities) && facilities.length >= 4 && facilities.length <= 6,
  'CAVE.FACILITIES 必须包含 4~6 条设施',
);
uniqueIds(facilities, 'id', 'CAVE.FACILITIES');
for (const [index, row] of facilities.entries()) {
  const at = `CAVE.FACILITIES[${index}]`;
  assert(typeof row.name === 'string' && row.name.trim(), `${at}.name 为空`);
  assert(CAVE_KINDS.has(row.kind), `${at}.kind 非法`);
  assert(typeof row.art === 'string' && row.art.trim(), `${at}.art 为空`);
  assert(row.max_lv === 5, `${at}.max_lv 必须为 5`);
  assert(positiveInt(row.output) && positiveInt(row.monthlyOutput), `${at} 月产出必须为正整数`);
}
const plants = source.CAVE.PLANTS;
assertRows(plants, 4, 'CAVE.PLANTS');
uniqueIds(plants, 'id', 'CAVE.PLANTS');
for (const [index, row] of plants.entries()) {
  const at = `CAVE.PLANTS[${index}]`;
  assert(typeof row.name === 'string' && row.name.trim(), `${at}.name 为空`);
  assert(typeof row.art === 'string' && row.art.trim(), `${at}.art 为空`);
  assert(materials.has(row.seedId), `${at}.seedId 材料不存在：${row.seedId}`);
  assert(positiveInt(row.output) && positiveInt(row.monthlyYield), `${at} 产出必须为正整数`);
  assert(materials.has(row.harvestItem), `${at}.harvestItem 材料不存在：${row.harvestItem}`);
}

const disasters = source.DISASTER;
assertRows(disasters, 4, 'DISASTER');
uniqueIds(disasters, 'id', 'DISASTER');
assert(new Set(disasters.map((row) => row.severity)).size === 4, 'DISASTER severity 必须唯一');
for (const [index, row] of disasters.entries()) {
  const at = `DISASTER[${index}]`;
  assert(
    typeof row.name === 'string' && row.name.trim() && typeof row.desc === 'string',
    `${at} 文本为空`,
  );
  assert(typeof row.omen === 'string' && row.omen.trim(), `${at}.omen 为空`);
  assert(DISASTER_KINDS.has(row.kind), `${at}.kind 非法`);
  assert(Array.isArray(row.dao) && row.dao.length > 0, `${at}.dao 不能为空`);
  assert(new Set(row.dao).size === row.dao.length, `${at}.dao 重复`);
  for (const dao of row.dao) assert(dao in base.DAOTONG, `${at}.dao 不存在：${dao}`);
  assert(
    Number.isInteger(row.severity) && row.severity >= 1 && row.severity <= 4,
    `${at}.severity 越界`,
  );
  assert(probability(row.lossRate), `${at}.lossRate 越界`);
  assert(nonNegativeInt(row.protection), `${at}.protection 必须为非负整数`);
  assert(typeof row.test === 'string' && row.test.trim(), `${at}.test 为空`);
  assert(typeof row.line === 'string' && row.line.trim(), `${at}.line 为空`);
}

// overlay：realm 只许新增道途上限；social 只许为每个旧 NPC 追加 pref/art；meta 只许追加阵营结局。
assert(
  isObject(overlays.realm) && JSON.stringify(Object.keys(overlays.realm)) === '["DAOTRACE_CAP"]',
  'realm overlay 只允许新增 DAOTRACE_CAP',
);
assert(!('DAOTRACE_CAP' in base), '旧 realm 已存在 DAOTRACE_CAP');
const caps = overlays.realm.DAOTRACE_CAP;
assert(isObject(caps), 'DAOTRACE_CAP 必须为对象');
assert(
  JSON.stringify(Object.keys(caps)) === '["lianqi","zhuji","zifu","jindan","daotai"]',
  'DAOTRACE_CAP 键必须按练气至道胎顺序排列',
);
let lastCap = 0;
for (const value of Object.values(caps)) {
  assert(positiveInt(value) && value > lastCap, 'DAOTRACE_CAP 必须为严格递增正整数');
  lastCap = value;
}
assert(
  isObject(overlays.social) && JSON.stringify(Object.keys(overlays.social)) === '["NPC_POOL"]',
  'social overlay 只允许扩展 NPC_POOL',
);
const npcs = base.NPC_POOL;
const prefRows = overlays.social.NPC_POOL;
assertRows(prefRows, npcs.length, 'social.NPC_PREF');
uniqueIds(prefRows, 'id', 'social.NPC_PREF');
const npcIds = new Set(npcs.map((npc) => npc.id));
const npcPatchById = new Map();
for (const row of prefRows) {
  assert(
    JSON.stringify(Object.keys(row)) === '["id","pref","art"]',
    'social overlay 只允许 id/pref/art',
  );
  assert(npcIds.has(row.id), `social overlay NPC 不存在：${row.id}`);
  assert(['zheng', 'mo', 'none'].includes(row.pref), `social overlay pref 非法：${row.id}`);
  assert(row.art === `npc_${row.id}`, `social overlay art 必须与 NPC ID 对应：${row.id}`);
  npcPatchById.set(row.id, row);
}
assert(npcPatchById.size === npcs.length, 'social overlay 必须覆盖每个 NPC 且不得重复');
assert(
  isObject(overlays.meta) && JSON.stringify(Object.keys(overlays.meta)) === '["ENDINGS"]',
  'meta overlay 只允许扩展 ENDINGS',
);
const endingRows = overlays.meta.ENDINGS;
assertRows(source.TIANJIANG_ROSTER, 22, 'TIANJIANG_ROSTER');
assertRows(source.CREATION_EXTRA, 3, 'CREATION_EXTRA');
assertRows(endingRows, 5, 'meta.ENDINGS');
assert(
  JSON.stringify(endingRows.map((row) => row.id)) === '["zhengjue","mojue","xieju","shenjun","shenge"]',
  'meta overlay 必须按顺序追加 zhengjue/mojue/xieju/shenjun/shenge',
);
for (const [index, row] of endingRows.entries()) {
  const at = `meta.ENDINGS[${index}]`;
  assert(
    JSON.stringify(Object.keys(row)) === '["id","name","kind","cond","text","after","verse"]',
    `${at} 字段不完整`,
  );
  for (const field of ['name', 'kind', 'cond', 'text', 'after', 'verse'])
    assert(typeof row[field] === 'string' && row[field].trim(), `${at}.${field} 为空`);
}
assert(
  !endingRows.some((row) => idsOf(base.ENDINGS).has(row.id)),
  'meta overlay 不得改写旧结局 id',
);
assert(!TABLE_NAMES.some((name) => name in base), '方案 B 表名与旧 119 表冲突');
for (const domain of LEGACY_DOMAINS) {
  const domainJson = readJson(path.join(ROOT, 'tables', `${domain}.json`));
  assert(!('DISASTER' in domainJson), 'DISASTER 不得同时出现在旧 combat/cave 等域');
}

function checkedPatch(table, rows, keys) {
  assertRows(rows, base[table].length, `${table} overlay`);
  assert(new Set(rows.map((row) => row.id)).size === rows.length, `${table} overlay id 重复`);
  assert(
    JSON.stringify(rows.map((row) => row.id)) === JSON.stringify(base[table].map((row) => row.id)),
    `${table} overlay 必须按旧表顺序完整覆盖且不得新增 id`,
  );
  return base[table].map((row, index) => {
    const patch = rows[index];
    exactKeys(patch, ['id', ...keys], `${table} overlay[${index}]`);
    return { ...row, ...Object.fromEntries(keys.map((key) => [key, patch[key]])) };
  });
}

assert(
  isObject(overlays.items) &&
    JSON.stringify(Object.keys(overlays.items)) === '["SHOP","MATERIAL_EXT","PILL_EXT"]',
  'items overlay 只允许扩展 SHOP/MATERIAL_EXT/PILL_EXT',
);
const patchedItems = {};
for (const table of ['SHOP', 'MATERIAL_EXT', 'PILL_EXT']) {
  const rows = checkedPatch(table, overlays.items[table], ['unit', 'bundle', 'buyback']);
  rows.forEach((row, index) => {
    const patch = overlays.items[table][index];
    const at = `${table} overlay[${index}]`;
    assert(typeof patch.unit === 'string' && patch.unit.trim(), `${at}.unit 为空`);
    assert(positiveInt(patch.bundle), `${at}.bundle 必须为正整数`);
    assert(
      nonNegativeInt(patch.buyback) && patch.buyback <= row.price / patch.bundle,
      `${at}.buyback 必须为非负整数且不高于单位售价`,
    );
  });
  patchedItems[table] = rows;
}

assert(
  isObject(overlays.dungeons) &&
    JSON.stringify(Object.keys(overlays.dungeons)) ===
      '["DUNGEONS","DUNGEON_ROOMS","DUNGEON_REWARDS"]',
  'dungeons overlay 只允许扩展秘境三表',
);
const originIds = idsOf(base.ORIGINS);
const pickItemIds = new Set([
  ...materials,
  ...idsOf(base.PILL_EXT),
  ...idsOf(base.TALISMANS),
  ...idsOf(base.ARTIFACT_EXT),
  ...idsOf(base.ARRAY_DISKS),
]);
const patchedDungeons = {};
for (const table of ['DUNGEONS', 'DUNGEON_ROOMS', 'DUNGEON_REWARDS']) {
  const rows = checkedPatch(table, overlays.dungeons[table], ['cond', 'lock', 'steps', 'picks']);
  rows.forEach((row, index) => {
    const patch = overlays.dungeons[table][index];
    const at = `${table} overlay[${index}]`;
    assert(typeof patch.cond === 'string', `${at}.cond 必须为字符串`);
    assert(typeof patch.lock === 'string', `${at}.lock 必须为字符串`);
    assert(positiveInt(patch.steps), `${at}.steps 必须为正整数`);
    assert(isObject(patch.picks), `${at}.picks 必须为对象`);
    if (!patch.cond) assert(Object.keys(patch.picks).length === 0, `${at} 无条件时 picks 必须为空`);
    for (const [origin, itemIds] of Object.entries(patch.picks)) {
      assert(originIds.has(origin), `${at}.picks 出身不存在：${origin}`);
      assert(Array.isArray(itemIds) && itemIds.length > 0, `${at}.picks.${origin} 不能为空`);
      assert(new Set(itemIds).size === itemIds.length, `${at}.picks.${origin} 物品重复`);
      for (const item of itemIds) assert(pickItemIds.has(item), `${at}.picks 物品不存在：${item}`);
    }
    if (table === 'DUNGEONS')
      assert(patch.steps === row.rooms.length, `${at}.steps 与房间数不一致`);
  });
  patchedDungeons[table] = rows;
}

const merged = {
  ...base,
  ...patchedItems,
  ...patchedDungeons,
  ...overlays.realm,
  NPC_POOL: npcs.map((npc) => {
    const patch = npcPatchById.get(npc.id);
    return { ...npc, pref: patch.pref, art: patch.art };
  }),
  ENDINGS: [...base.ENDINGS, ...endingRows],
  ...source,
};
// combat 域多两张内容层补充表（COMBAT_CAPS / FOE_BASE，见 tools/extract-content.mjs 的
// EXTRA_TABLES），它们随旧提取产物一起签入，所以基线变成 121，合并总数变成 130。
assert(
Object.keys(merged).length === 148,
  `合并结果必须是 148 张表，实际 ${Object.keys(merged).length}`,
);
assert(!('DISASTER' in base), 'DISASTER 表名与旧表冲突');

// 精确回验：除白名单新增字段与新表外，任何旧值变化都拒绝生成。
for (const [name, value] of Object.entries(base)) {
  if (name === 'NPC_POOL') {
    assert(
      JSON.stringify(merged.NPC_POOL.map(({ pref: _pref, art: _art, ...npc }) => npc)) ===
        JSON.stringify(value),
      'social overlay 改写了旧 NPC 字段',
    );
  } else if (name === 'ENDINGS') {
    assert(
      JSON.stringify(merged.ENDINGS.slice(0, value.length)) === JSON.stringify(value) &&
        JSON.stringify(merged.ENDINGS.slice(value.length)) === JSON.stringify(endingRows),
      'meta overlay 只能原样追加 zhengjue/mojue 结局',
    );
  } else if (PATCH_TABLE_NAMES.includes(name)) {
    const added = ['SHOP', 'MATERIAL_EXT', 'PILL_EXT'].includes(name)
      ? ['unit', 'bundle', 'buyback']
      : ['cond', 'lock', 'steps', 'picks'];
    const oldRows = merged[name].map((row) =>
      Object.fromEntries(Object.entries(row).filter(([key]) => !added.includes(key))),
    );
    assert(JSON.stringify(oldRows) === JSON.stringify(value), `${name} overlay 改写了旧字段`);
  } else {
    assert(JSON.stringify(merged[name]) === JSON.stringify(value), `旧表被改写：${name}`);
  }
}
assert(
  JSON.stringify(merged.DAOTRACE_CAP) === JSON.stringify(caps),
  'realm overlay 道途上限不一致',
);

const schema = Object.fromEntries(TABLE_NAMES.map((name) => [name, infer([source[name]])]));
schema.DAOTRACE_CAP = infer([merged.DAOTRACE_CAP]);
schema.NPC_POOL = infer([merged.NPC_POOL]);
schema.ENDINGS = infer([merged.ENDINGS]);
for (const name of PATCH_TABLE_NAMES) schema[name] = infer([merged[name]]);
const extension = { tables: source, overlays };
const records = Object.values(merged).reduce(
  (sum, value) => sum + (Array.isArray(value) ? value.length : 1),
  0,
);
let textChars = 0;
walkStrings(merged, (text) => {
  textChars += text.length;
});
const manifest = {
  contentVersion: pkg.version,
  digest: digestOf(merged),
  legacyDigest: legacyManifest.digest,
  baseDigest: digestOf(base),
  extensionDigest: digestOf(extension),
  tables: Object.keys(merged).length,
  records,
  textChars,
  domains: {
    ...baseManifest.domains,
    realm: baseManifest.domains.realm + 1,
    plan_b: TABLE_NAMES.length,
  },
};
const generated = [
  '// AUTO-GENERATED by packages/content/scripts/generate-plan-b.mjs — 不要手改。',
  '// 真源位于 plan-b/；旧 119 表保持原产物，overlay 仅在 CONTENT 合并时应用。',
  "import manifest from '../tables/plan-b-manifest.json' with { type: 'json' };",
  "import shapes from '../tables/plan-b.schema.json' with { type: 'json' };",
  "import titles from '../plan-b/tables/titles.json' with { type: 'json' };",
  "import codex from '../plan-b/tables/codex.json' with { type: 'json' };",
  "import spirits from '../plan-b/tables/spirits.json' with { type: 'json' };",
  "import spiritsTexts from '../plan-b/tables/spirits_texts.json' with { type: 'json' };",
  "import spiritCombos from '../plan-b/tables/spirit_combos.json' with { type: 'json' };",
  "import skillAllowlist from '../plan-b/tables/skill_allowlist.json' with { type: 'json' };",
  "import cave from '../plan-b/tables/cave.json' with { type: 'json' };",
  "import disaster from '../plan-b/tables/disaster.json' with { type: 'json' };",
  "import creationWeights from '../plan-b/tables/creation_weights.json' with { type: 'json' };",
  "import natalGrowth from '../plan-b/tables/natal_growth.json' with { type: 'json' };",
  "import sectGrowth from '../plan-b/tables/sect_growth.json' with { type: 'json' };",
  "import shenOrder from '../plan-b/tables/shen_order.json' with { type: 'json' };",
  "import tianjiangOffices from '../plan-b/tables/tianjiang_offices.json' with { type: 'json' };",
  "import clanGrowth from '../plan-b/tables/clan_growth.json' with { type: 'json' };",
  "import beastGrowth from '../plan-b/tables/beast_growth.json' with { type: 'json' };",
  "import beastSpecies from '../plan-b/tables/beast_species.json' with { type: 'json' };",
  "import beastFormation from '../plan-b/tables/beast_formation.json' with { type: 'json' };",
  "import breakGates from '../plan-b/tables/break_gates.json' with { type: 'json' };",
  "import breakDestiny from '../plan-b/tables/break_destiny.json' with { type: 'json' };",
  "import shenLocations from '../plan-b/tables/shen_locations.json' with { type: 'json' };",
  "import shenxingTiers from '../plan-b/tables/shenxing_tiers.json' with { type: 'json' };",
  "import vows from '../plan-b/tables/vows.json' with { type: 'json' };",
  "import highCombatText from '../plan-b/tables/high_combat_text.json' with { type: 'json' };",
  "import tianjiangRoster from '../plan-b/tables/tianjiang_roster.json' with { type: 'json' };",
  "import creationExtra from '../plan-b/tables/creation_extra.json' with { type: 'json' };",
  "import realmOverlay from '../plan-b/overlay/realm.json' with { type: 'json' };",
  "import socialOverlay from '../plan-b/overlay/social.json' with { type: 'json' };",
  "import metaOverlay from '../plan-b/overlay/meta.json' with { type: 'json' };",
  "import itemsOverlay from '../plan-b/overlay/items.json' with { type: 'json' };",
  "import dungeonsOverlay from '../plan-b/overlay/dungeons.json' with { type: 'json' };",
  '',
  'export const PLAN_B_MANIFEST = manifest;',
  'export const PLAN_B_TABLE_SHAPES = shapes;',
  'export const PLAN_B_TABLES = {',
  '  TITLES: titles,',
  '  CODEX: codex,',
  '  SPIRITS: spirits,',
  '  SPIRITS_TEXTS: spiritsTexts,',
  '  SPIRIT_COMBOS: spiritCombos,',
  '  SKILL_ALLOWLIST: skillAllowlist,',
  '  CAVE: cave,',
  '  DISASTER: disaster,',
  '  CREATION_WEIGHTS: creationWeights,',
  '  NATAL_GROWTH: natalGrowth,',
  '  SECT_GROWTH: sectGrowth,',
  '  SHEN_ORDER: shenOrder,',
  '  TIANJIANG_OFFICES: tianjiangOffices,',
  '  CLAN_GROWTH: clanGrowth,',
  '  BEAST_GROWTH: beastGrowth,',
  '  BEAST_SPECIES: beastSpecies,',
  '  BEAST_FORMATION: beastFormation,',
  '  BREAK_GATES: breakGates,',
  '  BREAK_DESTINY: breakDestiny,',
  '  SHEN_LOCATIONS: shenLocations,',
  '  SHENXING_TIERS: shenxingTiers,',
  '  VOWS: vows,',
  '  HIGH_COMBAT_TEXT: highCombatText,',
  '  TIANJIANG_ROSTER: tianjiangRoster,',
  '  CREATION_EXTRA: creationExtra,',
  '};',
  'export const PLAN_B_OVERLAYS = {',
  '  realm: realmOverlay,',
  '  social: socialOverlay,',
  '  meta: metaOverlay,',
  '  items: itemsOverlay,',
  '  dungeons: dungeonsOverlay,',
  '};',
  'export const PLAN_B_TABLE_NAMES = [',
  ...TABLE_NAMES.map((name) => `  '${name}',`),
  '] as const;',
  "export const PLAN_B_OVERLAY_TABLE_NAMES = ['DAOTRACE_CAP'] as const;",
  'export const PLAN_B_PATCH_TABLE_NAMES = [',
  ...PATCH_TABLE_NAMES.map((name) => `  '${name}',`),
  '] as const;',
  '',
].join('\n');

const outputs = new Map([
  ['tables/plan-b.schema.json', JSON.stringify(schema, null, 2) + '\n'],
  ['tables/plan-b-manifest.json', JSON.stringify(manifest, null, 2) + '\n'],
  ['src/tables.plan-b.generated.ts', generated],
]);
const changed = [];
for (const [file, content] of outputs) {
  const absolute = path.join(ROOT, file);
  const previous = fs.existsSync(absolute) ? fs.readFileSync(absolute, 'utf8') : null;
  if (previous === content) continue;
  changed.push(file);
  if (!CHECK) fs.writeFileSync(absolute, content, 'utf8');
}
console.log(
  `${CHECK ? '校验' : '生成'}方案 B：${manifest.tables} 表 / ${manifest.records} 条 / 指纹 ${manifest.digest}`,
);
if (CHECK && changed.length) {
  console.error(
    `方案 B 产物过期：${changed.join(', ')}；请运行 npm -w @wendao/content run generate:plan-b`,
  );
  process.exitCode = 1;
}
