#!/usr/bin/env node
/**
 * 世界扩展层（world-ext）：读取真源，逐条断言，生成类型快照与指纹。
 *
 * 与 `generate-plan-b.mjs` 同一套做法：真源是 JSON，产物签入仓库，`--check` 只比对不落盘。
 * 本层**只追加新表**，不 overlay 任何旧表（旧表改写一律拒绝），所以合并顺序固定为
 * `legacy 122 → plan B 8 + DAOTRACE_CAP → world-ext`。
 *
 * 为什么这里要重算一遍合并结果：`CONTENT_DIGEST` 必须是**最终 133 张表**的指纹，
 * 而合并逻辑活在 `src/content.ts`（TS，浏览器可运行）。生成器无法 import 它，
 * 只能按同样顺序重放一遍；重放一旦漂移，`content.test.ts` 里
 * 「digest === sha256(JSON.stringify(CONTENT))」会立刻红——测试就是这条重放的守卫。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.join(ROOT, 'world-ext');
const CHECK = process.argv.includes('--check');

/** 本层登记的表。加表 = 这里加名字 + world-ext/tables 下加文件；数量断言同步加一。 */
const TABLE_NAMES = [
  'LOCATIONS',
  'ROUTES',
  'TRIALS',
  'EVENT_THEMES',
  'QUESTS',
  'TRIB_LAYERS',
  'NPC_EXT',
];
const EXPECTED_ROWS = {
  LOCATIONS: 49,
  ROUTES: 28,
  TRIALS: 15,
  EVENT_THEMES: 135,
  QUESTS: 16,
  TRIB_LAYERS: 10,
  NPC_EXT: 26,
};
/** 事件主题的八个取值：前端 `eventThemeSceneKey()` 只认这八个，多一个就是死图。 */
const EVENT_THEMES = new Set([
  'calamity',
  'danger',
  'enlighten',
  'hermit',
  'human',
  'market',
  'secret',
  'spirit',
]);
/** 主题表可以指向的源表（旧事件 60 条 + 奇遇 75 条）。 */
const EVENT_SOURCES = new Set(['EVENTS', 'ENCOUNTERS']);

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
const PLAN_B_TABLE_NAMES = [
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
const ITEM_PATCH_TABLES = ['SHOP', 'MATERIAL_EXT', 'PILL_EXT'];

const LOCATION_KINDS = new Set([
  'sect',
  'market',
  'village',
  'cave',
  'dungeon_gate',
  'ruin',
  'danger',
  'spirit_land',
  'temple',
]);
/** 动作入口只允许指向既有 core 命令（方案 B §F5「动作入口聚合」）。 */
const ACTION_KINDS = new Set(['explore', 'market', 'rest', 'meet', 'combat', 'ruinsearch']);

/**
 * 州 → 建议境界下限（对应 `REGIONS.suggest` 的起始境界）。
 * 路线 `needRealm` 必须等于两端州的下限取大者；`REGIONS` 文案一变这里就对不上。
 */
const REGION_REALM_FLOOR = {
  qingyue: { realm: 0, name: '胎息' },
  nanyue: { realm: 1, name: '练气' },
  zhongzhou: { realm: 2, name: '筑基' },
  xisha: { realm: 3, name: '紫府' },
  beiyuan: { realm: 4, name: '金丹' },
};

const ID = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const ART = /^front_(?:place|kind)_[a-z0-9]+(?:_[a-z0-9]+)*$/;

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const digestOf = (value) =>
  crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const assert = (condition, message) => {
  if (!condition) throw new Error(`世界扩展：${message}`);
};
const assertRows = (value, count, label) => {
  assert(Array.isArray(value) && value.length === count, `${label} 必须为 ${count} 条记录`);
};
const exactKeys = (row, keys, label) => {
  assert(
    isObject(row) && JSON.stringify(Object.keys(row)) === JSON.stringify(keys),
    `${label} 字段必须且只能为 ${keys.join('/')}`,
  );
};
const assertId = (id, label) => {
  assert(typeof id === 'string' && ID.test(id), `${label} 必须是 ASCII lower_snake：${id}`);
};
const uniqueIds = (rows, label) => {
  const seen = new Set();
  for (const [index, row] of rows.entries()) {
    assertId(row.id, `${label}[${index}].id`);
    assert(!seen.has(row.id), `${label}.id 重复：${row.id}`);
    seen.add(row.id);
  }
  return seen;
};
const positiveInt = (value) => Number.isInteger(value) && value > 0;
const text = (value) => typeof value === 'string' && value.trim().length > 0;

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

/** 与 generate-plan-b.mjs 同一份推断器：从已校验真源推出严格类型快照。 */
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

/* ---------- 读真源与上游清单 ---------- */
const pkg = readJson(path.join(ROOT, 'package.json'));
const planBManifest = readJson(path.join(ROOT, 'tables', 'plan-b-manifest.json'));
assert(
typeof planBManifest.digest === 'string' && planBManifest.tables === 148,
  '上游 plan-b 清单必须是 148 表，请先重跑 generate:plan-b',
);

/** 表名 → 真源文件名（下划线转连字符：EVENT_THEMES → event-themes.json）。 */
const fileNameOf = (name) => `${name.toLowerCase().replace(/_/g, '-')}.json`;
const source = Object.fromEntries(
  TABLE_NAMES.map((name) => [name, readJson(path.join(SOURCE, 'tables', fileNameOf(name)))]),
);
assert(
  JSON.stringify(Object.keys(source)) === JSON.stringify(TABLE_NAMES),
  `world-ext 真源必须且只能为 ${TABLE_NAMES.join('/')}`,
);

const regions = readJson(path.join(ROOT, 'tables', 'world.json')).REGIONS;
const realms = readJson(path.join(ROOT, 'tables', 'realm.json')).XIAN_REALMS;
const regionIds = new Set(regions.map((row) => row.id));
assert(regionIds.size === 5, 'REGIONS 必须为 5 州');
assert(
  JSON.stringify([...regionIds].sort()) === JSON.stringify(Object.keys(REGION_REALM_FLOOR).sort()),
  'REGION_REALM_FLOOR 必须与 REGIONS 的 5 个州 id 一一对应',
);
for (const region of regions) {
  const floor = REGION_REALM_FLOOR[region.id];
  assert(
    String(region.suggest).startsWith(floor.name),
    `${region.id} 的 suggest 起始境界应为 ${floor.name}，实际 ${region.suggest}`,
  );
}

/* ---------- LOCATIONS ---------- */
const locations = source.LOCATIONS;
assertRows(locations, EXPECTED_ROWS.LOCATIONS, 'LOCATIONS');
const locationIds = uniqueIds(locations, 'LOCATIONS');
const kindByLocation = new Map();
const regionByLocation = new Map();
const perRegion = new Map([...regionIds].map((id) => [id, 0]));
for (const [index, row] of locations.entries()) {
  const at = `LOCATIONS[${index}]`;
  exactKeys(row, ['id', 'name', 'kind', 'region', 'desc', 'art', 'actions'], at);
  assert(text(row.name), `${at}.name 为空`);
  assert(text(row.desc), `${at}.desc 为空`);
  assert(LOCATION_KINDS.has(row.kind), `${at}.kind 非法：${row.kind}`);
  assert(regionIds.has(row.region), `${at}.region 不存在：${row.region}`);
  assert(ART.test(row.art), `${at}.art 必须是 front_place_* / front_kind_*：${row.art}`);
  // 类型兜底图必须与地点类型同名，否则「缺图回落」会回落到另一个类型的画面上。
  const kindArt = row.art.startsWith('front_kind_');
  if (kindArt) assert(row.art === `front_kind_${row.kind}`, `${at}.art 与 kind 不一致：${row.art}`);
  assert(Array.isArray(row.actions) && row.actions.length > 0, `${at}.actions 不能为空`);
  const actionIds = new Set();
  for (const action of row.actions) {
    assert(isObject(action), `${at}.actions 必须是对象`);
    assertId(action.id, `${at}.actions.id`);
    assert(!actionIds.has(action.id), `${at}.actions.id 重复：${action.id}`);
    actionIds.add(action.id);
    assert(text(action.label), `${at}.actions.${action.id}.label 为空`);
    assert(ACTION_KINDS.has(action.kind), `${at}.actions.${action.id}.kind 非法`);
  }
  kindByLocation.set(row.id, row.kind);
  regionByLocation.set(row.id, row.region);
  perRegion.set(row.region, perRegion.get(row.region) + 1);
}
for (const [region, count] of perRegion) {
  assert(count >= 8, `${region} 的地点少于 8 个，实际 ${count}`);
}
assert(
  [...perRegion.values()].reduce((sum, count) => sum + count, 0) === locations.length,
  'LOCATIONS 州分布统计与总数不一致',
);

/* ---------- ROUTES ---------- */
const routes = source.ROUTES;
assertRows(routes, EXPECTED_ROWS.ROUTES, 'ROUTES');
uniqueIds(routes, 'ROUTES');
const pairs = new Set();
const touched = new Map([...locationIds].map((id) => [id, 0]));
const crossPairs = new Set();
for (const [index, row] of routes.entries()) {
  const at = `ROUTES[${index}]`;
  exactKeys(row, ['id', 'from', 'to', 'days', 'needRealm', 'desc'], at);
  assert(text(row.desc), `${at}.desc 为空`);
  assert(locationIds.has(row.from), `${at}.from 不存在：${row.from}`);
  assert(locationIds.has(row.to), `${at}.to 不存在：${row.to}`);
  assert(row.from !== row.to, `${at} 不能自连`);
  const pair = [row.from, row.to].sort().join('|');
  assert(!pairs.has(pair), `${at} 路线重复：${pair}`);
  pairs.add(pair);
  assert(positiveInt(row.days) && row.days <= 30, `${at}.days 必须为 1~30 的正整数`);
  assert(
    Number.isInteger(row.needRealm) && row.needRealm >= 0 && row.needRealm < realms.length,
    `${at}.needRealm 必须是境界序号`,
  );
  const fromRegion = regionByLocation.get(row.from);
  const toRegion = regionByLocation.get(row.to);
  const floor = Math.max(REGION_REALM_FLOOR[fromRegion].realm, REGION_REALM_FLOOR[toRegion].realm);
  assert(
    row.needRealm === floor,
    `${at}.needRealm 应取两端州建议境界的较大者 ${floor}（${realms[floor].name}），实际 ${row.needRealm}`,
  );
  if (fromRegion !== toRegion) crossPairs.add([fromRegion, toRegion].sort().join('|'));
  touched.set(row.from, touched.get(row.from) + 1);
  touched.set(row.to, touched.get(row.to) + 1);
}
assert(crossPairs.size >= 6, `州际路线必须覆盖至少 6 组州对，实际 ${crossPairs.size}`);
for (const region of regionIds) {
  const intra = routes.filter(
    (row) => regionByLocation.get(row.from) === region && regionByLocation.get(row.to) === region,
  );
  assert(intra.length >= 1, `${region} 缺少州内路线`);
}

/* ---------- TRIALS ---------- */
const trials = source.TRIALS;
assertRows(trials, EXPECTED_ROWS.TRIALS, 'TRIALS');
uniqueIds(trials, 'TRIALS');
const trialIds = new Set(trials.map((row) => row.id));
// 叙事禁虚构：奖励必须指向真实存在的物品。
const craftTable = readJson(path.join(ROOT, 'tables', 'craft.json'));
const economyTable = readJson(path.join(ROOT, 'tables', 'economy.json'));
const itemIds = new Set();
for (const key of ['MATERIAL_EXT', 'PILL_EXT', 'TALISMANS', 'ARTIFACT_EXT', 'ARRAY_DISKS']) {
  for (const row of craftTable[key] ?? []) itemIds.add(row.id);
}
for (const row of economyTable.SHOP ?? []) {
  if (row && row.id) itemIds.add(row.id);
}
const REWARD_KINDS = new Set(['stones', 'material', 'pill', 'talisman', 'artifact', 'disk']);
const TRIAL_ID = /^trial_[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const TRIAL_ART = /^front_(?:trial_boss_\d+|(?:place|kind)_[a-z0-9]+(?:_[a-z0-9]+)*)$/;
for (const [index, row] of trials.entries()) {
  const at = `TRIALS[${index}]`;
  exactKeys(
    row,
    [
      'id',
      'name',
      'region',
      'place',
      'order',
      'minRealm',
      'steps',
      'bossName',
      'bossArt',
      'bossPower',
      'bossHp',
      'star',
      'cond',
      'lock',
      'reward',
      'desc',
    ],
    at,
  );
  assert(TRIAL_ID.test(row.id), `${at}.id 必须形如 trial_*：${row.id}`);
  assert(text(row.name), `${at}.name 为空`);
  assert(regionIds.has(row.region), `${at}.region 不存在：${row.region}`);
  assert(
    Number.isInteger(row.minRealm) && row.minRealm >= 0 && row.minRealm < realms.length,
    `${at}.minRealm 必须是境界序号`,
  );
  assert(locationIds.has(row.place), `${at}.place 不存在于 LOCATIONS：${row.place}`);
  assert(
    regionByLocation.get(row.place) === row.region,
    `${at}.place ${row.place} 不在 region ${row.region} 内`,
  );
  assert(positiveInt(row.order), `${at}.order 必须为正整数`);
  assert(positiveInt(row.steps) && row.steps <= 30, `${at}.steps 必须为 1~30`);
  assert(Number.isInteger(row.star) && row.star >= 1 && row.star <= 3, `${at}.star 必须为 1~3`);
  assert(text(row.desc), `${at}.desc 为空`);
  // boss* 字段：空串 = 无 Boss 关卡（9 关）；有 Boss 关必须给全 bossName/bossArt/bossPower/bossHp。
  if (row.bossName || row.bossArt) {
    assert(text(row.bossName), `${at}.bossName 为空`);
    assert(
      TRIAL_ART.test(row.bossArt),
      `${at}.bossArt 必须是 front_trial_boss_* / front_place_* / front_kind_*：${row.bossArt}`,
    );
    assert(positiveInt(row.bossPower), `${at}.bossPower 必须为正整数`);
    assert(positiveInt(row.bossHp), `${at}.bossHp 必须为正整数`);
  } else {
    assert(
      row.bossName === '' && row.bossArt === '' && row.bossPower === 0 && row.bossHp === 0,
      `${at} 无 Boss 关必须将 boss* 字段置空/0`,
    );
  }
  // cond：空 = 首关无前置；否则 trial:<前置关卡>。
  if (row.cond) {
    assert(
      row.cond.startsWith('trial:') && trialIds.has(row.cond.slice('trial:'.length)),
      `${at}.cond 必须指向既有关卡：${row.cond}`,
    );
  }
  // 州内 order 连续：每关 order 从 1 起连续递增（解锁链可读）。
  assert(Array.isArray(row.reward) && row.reward.length > 0, `${at}.reward 不能为空`);
  for (const [rIndex, reward] of row.reward.entries()) {
    const rat = `${at}.reward[${rIndex}]`;
    assert(isObject(reward), `${rat} 必须是对象`);
    assert(REWARD_KINDS.has(reward.kind), `${rat}.kind 非法：${reward.kind}`);
    assert(Number.isInteger(reward.count) && reward.count > 0, `${rat}.count 必须为正整数`);
    if (reward.kind !== 'stones') {
      assert(
        typeof reward.refId === 'string' && itemIds.has(reward.refId),
        `${rat}.refId 必须指向真实物品：${reward.refId}`,
      );
    }
  }
}
// 州内 order 连续（解锁链可读）。
const ordersByRegion = new Map([...regionIds].map((id) => [id, []]));
for (const row of trials) ordersByRegion.get(row.region).push(row.order);
for (const [region, orders] of ordersByRegion) {
  orders.sort((a, b) => a - b);
  for (const [i, order] of orders.entries()) {
    assert(order === i + 1, `${region} 的关卡 order 必须从 1 连续，实际 ${JSON.stringify(orders)}`);
  }
}

/* ---------- EVENT_THEMES ---------- */
const eventThemes = source.EVENT_THEMES;
assertRows(eventThemes, EXPECTED_ROWS.EVENT_THEMES, 'EVENT_THEMES');
const worldTable = readJson(path.join(ROOT, 'tables', 'world.json'));
const sourceIds = {
  EVENTS: new Set((worldTable.EVENTS ?? []).map((row) => row.id)),
  ENCOUNTERS: new Set((worldTable.ENCOUNTERS ?? []).map((row) => row.id)),
};
const themed = new Set();
const EVENT_ART = /^front_event_[a-z0-9_]+$/;
for (const [index, row] of eventThemes.entries()) {
  const at = `EVENT_THEMES[${index}]`;
  // 字段名用 sourceId 而不是 id：checkIdentities 会按表做**全局 id 唯一**校验，
  // 而 EVENTS 与 ENCOUNTERS 里本来就有同名 id（storm / jade…），用 id 会造出假冲突。
  const keys =
    row.art === undefined ? ['table', 'sourceId', 'theme'] : ['table', 'sourceId', 'theme', 'art'];
  exactKeys(row, keys, at);
  assert(EVENT_SOURCES.has(row.table), `${at}.table 非法：${row.table}`);
  assert(
    sourceIds[row.table].has(row.sourceId),
    `${at}.sourceId 在 ${row.table} 中不存在：${row.sourceId}`,
  );
  assert(EVENT_THEMES.has(row.theme), `${at}.theme 必须是八主题之一：${row.theme}`);
  // 同一源事件只许有一条主题：重复会让前端按表序取到不确定的那条。
  const pair = `${row.table}:${row.sourceId}`;
  assert(!themed.has(pair), `${at} 重复登记：${pair}`);
  themed.add(pair);
  // 显式 art 必须指向 front_event_*（主题图 / 专图都在这个前缀下）。
  if (row.art !== undefined)
    assert(EVENT_ART.test(row.art), `${at}.art 必须是 front_event_*：${row.art}`);
}
// 全覆盖：两条源表里的每个事件都必须在主题表里有归属，否则前端只能靠关键词兜底。
for (const table of ['EVENTS', 'ENCOUNTERS']) {
  for (const id of sourceIds[table]) {
    assert(themed.has(`${table}:${id}`), `${table} 的 ${id} 缺主题登记`);
  }
}
assert(themed.size === EXPECTED_ROWS.EVENT_THEMES, '主题表存在重复登记');

/* ---------- QUESTS ---------- */
const quests = source.QUESTS;
assertRows(quests, EXPECTED_ROWS.QUESTS, 'QUESTS');
uniqueIds(quests, 'QUESTS');
/** 进度源必须落在内核**真实写入**的字段上，否则委托永远做不完且没人能发现。 */
const QUEST_KINDS = new Set(['realm', 'kill', 'trial', 'place', 'tally']);
/** 允许的 tally 计数键（core 里 bump 出来的那几个）。 */
const QUEST_TALLY_KEYS = new Set(['foundedSect', 'beastTame', 'gate', 'leftSect', 'pillUsed']);
for (const [index, row] of quests.entries()) {
  const at = `QUESTS[${index}]`;
  exactKeys(
    row,
    ['id', 'name', 'kind', 'n', 'key', 'desc', 'text', 'giver', 'region', 'reward', 'after'],
    at,
  );
  assert(text(row.name), `${at}.name 为空`);
  assert(text(row.desc), `${at}.desc 为空`);
  assert(QUEST_KINDS.has(row.kind), `${at}.kind 非法：${row.kind}`);
  assert(positiveInt(row.n), `${at}.n 必须为正整数`);
  if (row.kind === 'tally') {
    assert(QUEST_TALLY_KEYS.has(row.key), `${at}.key 必须是内核真实计数键：${row.key}`);
  } else {
    assert(row.key === '', `${at}.key 只允许 tally 类使用`);
  }
  if (row.region !== '') assert(regionIds.has(row.region), `${at}.region 不存在：${row.region}`);
  assert(Array.isArray(row.reward) && row.reward.length > 0, `${at}.reward 不能为空`);
  for (const [rIndex, reward] of row.reward.entries()) {
    const rat = `${at}.reward[${rIndex}]`;
    assert(isObject(reward), `${rat} 必须是对象`);
    assert(REWARD_KINDS.has(reward.kind), `${rat}.kind 非法：${reward.kind}`);
    assert(positiveInt(reward.count), `${rat}.count 必须为正整数`);
    if (reward.kind !== 'stones') {
      assert(
        typeof reward.refId === 'string' && itemIds.has(reward.refId),
        `${rat}.refId 必须指向真实物品：${reward.refId}`,
      );
    }
  }
}

/* ---------- TRIB_LAYERS ---------- */
const layers = source.TRIB_LAYERS;
assertRows(layers, EXPECTED_ROWS.TRIB_LAYERS, 'TRIB_LAYERS');
uniqueIds(layers, 'TRIB_LAYERS');
const combatTable = readJson(path.join(ROOT, 'tables', 'combat.json'));
const tribIds = new Set((combatTable.TRIBULATION ?? []).map((row) => row.id));
const LAYER_REWARD_KINDS = new Set(['stones', 'material', 'pill', 'talisman']);
for (const [index, row] of layers.entries()) {
  const at = `TRIB_LAYERS[${index}]`;
  exactKeys(row, ['id', 'name', 'rank', 'trib', 'failMul', 'reward', 'text'], at);
  assert(text(row.name), `${at}.name 为空`);
  assert(text(row.text), `${at}.text 为空`);
  assert(tribIds.has(row.trib), `${at}.trib 必须是既有天劫：${row.trib}`);
  assert(
    Number.isInteger(row.rank) && row.rank >= 1 && row.rank <= 3,
    `${at}.rank 必须为 1~3（劫层上限三层）`,
  );
  // 额外修为扣除必须落在 0~0.5：叠上天劫本身的两次折扣也不能把修为清零。
  assert(
    typeof row.failMul === 'number' && row.failMul > 0 && row.failMul <= 0.5,
    `${at}.failMul 必须为 (0, 0.5]`,
  );
  assert(isObject(row.reward), `${at}.reward 必须是对象`);
  assert(LAYER_REWARD_KINDS.has(row.reward.kind), `${at}.reward.kind 非法：${row.reward.kind}`);
  assert(positiveInt(row.reward.count), `${at}.reward.count 必须为正整数`);
  if (row.reward.kind !== 'stones') {
    assert(
      typeof row.reward.refId === 'string' && itemIds.has(row.reward.refId),
      `${at}.reward.refId 必须指向真实物品：${row.reward.refId}`,
    );
  }
}
// 同一 trib 的 rank 必须从 1 连续：缺层会让"第几次破境走第几层"错位。
const ranksByTrib = new Map();
for (const row of layers) {
  if (!ranksByTrib.has(row.trib)) ranksByTrib.set(row.trib, []);
  ranksByTrib.get(row.trib).push(row.rank);
}
for (const [trib, ranks] of ranksByTrib) {
  ranks.sort((a, b) => a - b);
  for (const [i, rank] of ranks.entries()) {
    assert(rank === i + 1, `${trib} 的 layer rank 必须从 1 连续，实际 ${JSON.stringify(ranks)}`);
  }
}

/* ---------- NPC_EXT ---------- */
/**
 * F8 的 26 条新 NPC。旧 19 条留在 `NPC_POOL`（走 plan-b `npc_<id>` 256×256），
 * 本表**只放新 26 条**，立绘走 `front_npc_<id>`（512×512 方图）。
 * 两表 id 不得相交：`NPC_POOL` 是内核认识的熟人池（`doNpc` / 关系命令按 id 取名），
 * 同名会在「遇见」时随机到错误的人。
 */
const NPC_ROLES = /^[\u4e00-\u9fa5A-Za-z0-9·（）()]+$/;
const npcExt = source.NPC_EXT;
assertRows(npcExt, EXPECTED_ROWS.NPC_EXT, 'NPC_EXT');
const legacyNpcs = readJson(path.join(ROOT, 'tables', 'social.json')).NPC_POOL;
const legacyNpcIds = new Set(legacyNpcs.map((row) => row.id));
for (const [index, row] of npcExt.entries()) {
  const at = `NPC_EXT[${index}]`;
  exactKeys(row, ['id', 'name', 'role', 'region', 'location', 'look', 'art'], at);
  assert(text(row.name), `${at}.name 为空`);
  assert(text(row.role) && NPC_ROLES.test(row.role), `${at}.role 含非法字符：${row.role}`);
  assert(text(row.look), `${at}.look 为空`);
  assert(regionIds.has(row.region), `${at}.region 不存在：${row.region}`);
  assert(locationIds.has(row.location), `${at}.location 不存在于 LOCATIONS：${row.location}`);
  // 州与地点必须自洽：NPC 挂在州外的地点上，界面按州筛选时会出现「查无此人」。
  assert(
    regionByLocation.get(row.location) === row.region,
    `${at}.location ${row.location} 不在 region ${row.region} 内`,
  );
  // 立绘键必须与 id 严格对应，解析函数 `npcExtSceneKey()` 就是按这个规则拼的。
  assert(row.art === `front_npc_${row.id}`, `${at}.art 必须为 front_npc_${row.id}：${row.art}`);
  assert(!legacyNpcIds.has(row.id), `${at}.id 与 NPC_POOL 冲突，应合并而非新增：${row.id}`);
}
// 名称同样不许撞：同名 NPC 在关系面板里无法区分。
const npcExtNames = new Set();
for (const [index, row] of npcExt.entries()) {
  assert(!npcExtNames.has(row.name), `NPC_EXT[${index}].name 重复：${row.name}`);
  npcExtNames.add(row.name);
  assert(
    !legacyNpcs.some((legacy) => legacy.name === row.name),
    `NPC_EXT[${index}].name 与 NPC_POOL 重名：${row.name}`,
  );
}
// 每个州都要有新 NPC 覆盖，否则该州人物面板只会剩旧 19 条里的零星几位。
for (const region of regionIds) {
  assert(
    npcExt.some((row) => row.region === region),
    `州 ${region} 没有任何 NPC_EXT 人物`,
  );
}

/* ---------- 重放合并（只为算最终指纹；漂移由 content.test.ts 兜住） ---------- */
const base = {};
for (const domain of LEGACY_DOMAINS) {
  Object.assign(base, readJson(path.join(ROOT, 'tables', `${domain}.json`)));
}
Object.assign(base, readJson(path.join(ROOT, 'tables', 'dungeons.json')));

const overlays = {
  realm: readJson(path.join(ROOT, 'plan-b', 'overlay', 'realm.json')),
  social: readJson(path.join(ROOT, 'plan-b', 'overlay', 'social.json')),
  meta: readJson(path.join(ROOT, 'plan-b', 'overlay', 'meta.json')),
  items: readJson(path.join(ROOT, 'plan-b', 'overlay', 'items.json')),
  dungeons: readJson(path.join(ROOT, 'plan-b', 'overlay', 'dungeons.json')),
};
const planBTables = Object.fromEntries(
  PLAN_B_TABLE_NAMES.map((name) => [
    name,
    readJson(path.join(ROOT, 'plan-b', 'tables', `${name.toLowerCase()}.json`)),
  ]),
);

const merged = { ...base };
for (const table of PATCH_TABLE_NAMES) {
  const overlay = ITEM_PATCH_TABLES.includes(table) ? overlays.items : overlays.dungeons;
  const patchById = new Map(overlay[table].map((row) => [row.id, row]));
  merged[table] = merged[table].map((row) => ({ ...row, ...patchById.get(String(row.id)) }));
}
Object.assign(merged, overlays.realm);
const npcPatchById = new Map(overlays.social.NPC_POOL.map((row) => [row.id, row]));
merged.NPC_POOL = merged.NPC_POOL.map((npc) => {
  const patch = npcPatchById.get(String(npc.id));
  return { ...npc, pref: patch?.pref, art: patch?.art };
});
merged.ENDINGS = [...merged.ENDINGS, ...overlays.meta.ENDINGS];
Object.assign(merged, planBTables);

assert(
  Object.keys(merged).length === planBManifest.tables,
  `重放合并应为 ${planBManifest.tables} 张表，实际 ${Object.keys(merged).length}`,
);
assert(digestOf(merged) === planBManifest.digest, '重放合并指纹与 plan-b 清单不一致');

// world-ext 只许追加，不许覆盖旧表名。
for (const name of TABLE_NAMES) assert(!(name in merged), `world-ext 表名与旧表冲突：${name}`);
Object.assign(merged, source);

const expectedTables = planBManifest.tables + TABLE_NAMES.length;
assert(
  Object.keys(merged).length === expectedTables,
  `合并结果必须是 ${expectedTables} 张表，实际 ${Object.keys(merged).length}`,
);

/* ---------- 产物 ---------- */
const schema = Object.fromEntries(TABLE_NAMES.map((name) => [name, infer([source[name]])]));
const extension = { tables: source };
const records =
  planBManifest.records +
  TABLE_NAMES.reduce(
    (sum, name) => sum + (Array.isArray(source[name]) ? source[name].length : 1),
    0,
  );
let extensionChars = 0;
walkStrings(extension, (value) => {
  extensionChars += value.length;
});

const manifest = {
  contentVersion: pkg.version,
  digest: digestOf(merged),
  legacyDigest: planBManifest.legacyDigest,
  baseDigest: planBManifest.digest,
  extensionDigest: digestOf(extension),
  tables: Object.keys(merged).length,
  records,
  textChars: planBManifest.textChars + extensionChars,
  domains: {
    ...planBManifest.domains,
    world_ext: TABLE_NAMES.length,
  },
};

/** 表名数组：够短就单行，超宽才一行一个——两种形态都必须与 prettier 的结果一致。 */
function constArray(name, values) {
  const inline = `export const ${name} = [${values.map((value) => `'${value}'`).join(', ')}] as const;`;
  if (inline.length <= 100) return [inline];
  return [`export const ${name} = [`, ...values.map((value) => `  '${value}',`), '] as const;'];
}

const generated = [
  '// AUTO-GENERATED by packages/content/scripts/generate-world-ext.mjs — 不要手改。',
  '// 真源位于 world-ext/tables/；本层只追加新表，不改写任何旧表。',
  "import manifest from '../tables/world-ext-manifest.json' with { type: 'json' };",
  "import shapes from '../tables/world-ext.schema.json' with { type: 'json' };",
  "import locations from '../world-ext/tables/locations.json' with { type: 'json' };",
  "import routes from '../world-ext/tables/routes.json' with { type: 'json' };",
  "import trials from '../world-ext/tables/trials.json' with { type: 'json' };",
  "import eventThemes from '../world-ext/tables/event-themes.json' with { type: 'json' };",
  "import quests from '../world-ext/tables/quests.json' with { type: 'json' };",
  "import tribLayers from '../world-ext/tables/trib-layers.json' with { type: 'json' };",
  "import npcExt from '../world-ext/tables/npc-ext.json' with { type: 'json' };",
  '',
  'export const WORLD_EXT_MANIFEST = manifest;',
  'export const WORLD_EXT_TABLE_SHAPES = shapes;',
  'export const WORLD_EXT_TABLES = {',
  '  LOCATIONS: locations,',
  '  ROUTES: routes,',
  '  TRIALS: trials,',
  '  EVENT_THEMES: eventThemes,',
  '  QUESTS: quests,',
  '  TRIB_LAYERS: tribLayers,',
  '  NPC_EXT: npcExt,',
  '};',
  ...constArray('WORLD_EXT_TABLE_NAMES', TABLE_NAMES),
  '',
].join('\n');

const outputs = new Map([
  ['tables/world-ext.schema.json', JSON.stringify(schema, null, 2) + '\n'],
  ['tables/world-ext-manifest.json', JSON.stringify(manifest, null, 2) + '\n'],
  ['src/tables.world-ext.generated.ts', generated],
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
  `${CHECK ? '校验' : '生成'}世界扩展：${manifest.tables} 表 / ${manifest.records} 条 / 指纹 ${manifest.digest}`,
);
if (CHECK && changed.length) {
  console.error(
    `世界扩展产物过期：${changed.join(', ')}；请运行 npm -w @wendao/content run generate:world-ext`,
  );
  process.exitCode = 1;
}
