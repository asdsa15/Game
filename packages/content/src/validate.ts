import { CONTENT } from './content.ts';
import { TABLES_CONTRACT } from './contract.ts';
import { TABLE_SCHEMAS } from './schema.ts';

/**
 * 语义校验：类型管不到的那一半。
 *
 * 类型快照能保证"price 还是数字"，但保证不了"price 不是负数"，
 * 更保证不了"配方要的材料真的存在"。这一层逐条查后者，全部是**会真出事**的检查：
 *
 *   · id 重复      → 后一条静默覆盖前一条，玩家永远拿不到那件东西
 *   · 引用不存在   → 点了就报"材料不足"，其实是数据写错了名字
 *   · 价格为负     → 买一次倒赚灵石，经济曲线当场穿
 *   · 品相权重和≠1 → 高品质掉落率悄悄漂移
 *
 * 任何一条挂了都返回 issue（带表名与路径），由 CLI / 测试决定怎么报告。
 */

export interface Issue {
  table: string;
  path: string;
  message: string;
}

export interface ContentStats {
  tables: number;
  records: number;
  textChars: number;
}

type Dict = Record<string, unknown>;
/** 只取"对象行"。表里有纯字符串数组（如 TIANJIANG 十天干），不能当记录行处理。 */
const asArray = (v: unknown): Dict[] =>
  Array.isArray(v)
    ? v.filter((x): x is Dict => !!x && typeof x === 'object' && !Array.isArray(x))
    : [];
const asDict = (v: unknown): Dict => (v && typeof v === 'object' ? (v as Dict) : {});
const idsOf = (content: Dict, table: string): Set<string> => {
  const out = new Set<string>();
  for (const row of asArray(content[table])) {
    const id = row.id;
    if (typeof id === 'string' && id) out.add(id);
  }
  return out;
};
const namesOf = (content: Dict, table: string): Set<string> => {
  const out = new Set<string>();
  for (const row of asArray(content[table])) {
    const name = row.name;
    if (typeof name === 'string' && name) out.add(name);
  }
  return out;
};

function walkStrings(value: unknown, visit: (s: string) => void): void {
  if (typeof value === 'string') {
    visit(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const child of value) walkStrings(child, visit);
    return;
  }
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) walkStrings(child, visit);
  }
}

function countRecords(value: unknown): number {
  if (Array.isArray(value)) return value.length;
  return 1;
}

/* ---------- 1. 类型快照 ---------- */
function checkSchema(content: Dict, issues: Issue[]): void {
  for (const table of Object.keys(content)) {
    if (!(table in TABLE_SCHEMAS))
      issues.push({ table, path: '(root)', message: '内容表没有对应类型快照' });
  }
  for (const [table, schema] of Object.entries(TABLE_SCHEMAS)) {
    if (!(table in content))
      issues.push({ table, path: '(root)', message: '类型快照对应的内容表缺失' });
    const parsed = schema.safeParse(content[table]);
    if (parsed.success) continue;
    for (const err of parsed.error.issues.slice(0, 4)) {
      issues.push({
        table,
        path: err.path.join('.') || '(root)',
        message: `类型与快照不符：${err.message}`,
      });
    }
  }
}

/* ---------- 2. id 唯一 / 名称非空 ---------- */
function checkIdentities(content: Dict, issues: Issue[]): void {
  for (const [table, value] of Object.entries(content)) {
    const rows = asArray(value);
    if (!rows.length) continue;
    const seen = new Set<string>();
    rows.forEach((row, i) => {
      const id = row.id;
      if (typeof id === 'string') {
        if (!id) issues.push({ table, path: `[${i}].id`, message: 'id 为空串' });
        else if (seen.has(id)) issues.push({ table, path: `[${i}].id`, message: `id 重复：${id}` });
        else seen.add(id);
      }
      if ('name' in row) {
        const name = row.name;
        if (typeof name !== 'string' || !name.trim()) {
          issues.push({ table, path: `[${i}].name`, message: 'name 为空' });
        }
      }
    });
  }
}

/* ---------- 3. 数值域 ---------- */
function checkNumbers(content: Dict, issues: Issue[]): void {
  // 价格非负：全局唯一一条，`cost` / `stones` 不在此列——它们表示"增减量"，本来就允许为负
  for (const [table, value] of Object.entries(content)) {
    const rows = asArray(value);
    rows.forEach((row, i) => {
      if (!('price' in row)) return;
      const price = row.price;
      if (typeof price === 'number' && price < 0) {
        issues.push({ table, path: `[${i}].price`, message: `价格为负：${price}` });
      }
    });
  }

  // 品相权重必须和为 1：这是掉落期望值的唯一来源，漂了没人能看出来
  const quality = asArray(content.QUALITY);
  if (quality.length) {
    const sum = quality.reduce((acc, q) => acc + (typeof q.rate === 'number' ? q.rate : 0), 0);
    if (Math.abs(sum - 1) > 1e-9) {
      issues.push({ table: 'QUALITY', path: '[*].rate', message: `品相权重和应为 1，实际 ${sum}` });
    }
    quality.forEach((q, i) => {
      if (typeof q.rate === 'number' && (q.rate < 0 || q.rate > 1)) {
        issues.push({ table: 'QUALITY', path: `[${i}].rate`, message: `权重超出 0~1：${q.rate}` });
      }
    });
  }

  // 技艺等级：lv 递增、成功率 0~1
  let lastLv = 0;
  asArray(content.CRAFT_LEVELS).forEach((row, i) => {
    const lv = typeof row.lv === 'number' ? row.lv : 0;
    if (lv <= lastLv)
      issues.push({ table: 'CRAFT_LEVELS', path: `[${i}].lv`, message: 'lv 未递增' });
    lastLv = lv;
    if (typeof row.rate === 'number' && (row.rate < 0 || row.rate > 1)) {
      issues.push({
        table: 'CRAFT_LEVELS',
        path: `[${i}].rate`,
        message: `成功率超出 0~1：${row.rate}`,
      });
    }
  });

  // 区间表：min 不得大于 max（好感 / 锚定状态）
  for (const table of ['FAVOR_TIERS', 'ANCHOR_STATUS']) {
    asArray(content[table]).forEach((row, i) => {
      const min = row.min;
      const max = row.max;
      if (typeof min === 'number' && typeof max === 'number' && min > max) {
        issues.push({ table, path: `[${i}]`, message: `min(${min}) > max(${max})` });
      }
    });
  }

  // 回收渠道倍率必须为正，否则"卖出倒扣钱"这种荒谬结算就有了合法外衣
  // 〔2026-12-05 标注〕SELL_CHANNELS 目前 core 零读取（方案 §4.4 死表清单）。
  // 保留校验是为了"接回时不必重写"，但不要误以为它有消费者——真要接回，
  // 落点是 commands/world/economy.ts 的 doSell 渠道参数。
  asArray(content.SELL_CHANNELS).forEach((row, i) => {
    const mul = row.mul;
    if (typeof mul === 'number' && mul <= 0) {
      issues.push({
        table: 'SELL_CHANNELS',
        path: `[${i}].mul`,
        message: `渠道倍率应为正：${mul}`,
      });
    }
  });
}

/* ---------- 3b. 战斗上限 ---------- */
/**
 * 七个键的名字是 `packages/core/src/rules/combat-caps.ts` 的 TABLE_KEYS 逐字副本。
 * 必须同名：规则层找不到某个键时会**静默**回落到 DEFAULT_COMBAT_CAPS——表还在、
 * 看起来一切正常，其实那个 cap 根本没生效。所以缺键与多键都在这里报错，
 * 把"看着有其实没读"挡在构建期而不是线上。
 *
 * 区间上界按"这一项失控会出什么事"定，不按现值定：现值改了不该动这里，
 * 但把 PLAYER_GUARD_CAP 写到 1.5（伤害变负）必须当场红。
 */
const COMBAT_CAP_RULES: ReadonlyArray<{
  key: string;
  valid: (value: number) => boolean;
  rule: string;
}> = [
  {
    key: 'PLAYER_GUARD_CAP',
    valid: (v) => v > 0 && v <= 1,
    rule: '必须位于 (0, 1]：减伤比例超过 1，1 - guard 为负，伤害会变成加血',
  },
  {
    key: 'SHRED_CAP',
    valid: (v) => v > 0 && v <= 5,
    rule: '必须位于 (0, 5]：增伤倍率上界，5 已是"一刀五倍"的极限',
  },
  {
    key: 'BURN_MUL_CAP',
    valid: (v) => v > 0 && v <= 10,
    rule: '必须位于 (0, 10]：灼烧跳伤倍率上界（方案按 ×2 = 9%/跳设计）',
  },
  {
    key: 'POISON_PCT_CAP',
    valid: (v) => v > 0 && v <= 1,
    rule: '必须位于 (0, 1]：每跳占目标最大气血的比例，超过 1 是一跳必死',
  },
  {
    key: 'HEAL_BONUS_CAP',
    valid: (v) => v > 0 && v <= 5,
    rule: '必须位于 (0, 5]：治疗加成系数上界',
  },
  {
    key: 'CTRL_IMMUNE_TURNS',
    valid: (v) => Number.isInteger(v) && v >= 1 && v <= 20,
    rule: '必须为 1~20 的整数：硬控后的免疫回合数，0 等于没有免疫',
  },
  {
    key: 'MAX_TICKS',
    valid: (v) => Number.isInteger(v) && v >= 10 && v <= 100000,
    rule: '必须为 10~100000 的整数：整场战斗的拍上限，太小会误杀正常战斗',
  },
];

function checkCombatCaps(content: Dict, issues: Issue[]): void {
  const raw = content.COMBAT_CAPS;
  if (raw === undefined) {
    issues.push({
      table: 'COMBAT_CAPS',
      path: '(root)',
      message: '战斗上限表缺失：规则层会静默回落到默认值，表驱动等于没接',
    });
    return;
  }

  // 两种形态都合法，与规则层 readCombatCaps 保持一致：
  // 键值对象 { KEY: 值 } 与行数组 [{ id, value }]。
  const table: Dict = {};
  if (Array.isArray(raw)) {
    const seen = new Set<string>();
    raw.forEach((row, i) => {
      const item = asDict(row);
      const key = String(item.id ?? item.key ?? '');
      if (!key) {
        issues.push({ table: 'COMBAT_CAPS', path: `[${i}].id`, message: 'id 不能为空' });
        return;
      }
      if (seen.has(key)) {
        issues.push({ table: 'COMBAT_CAPS', path: `[${i}].id`, message: `id 重复：${key}` });
        return;
      }
      seen.add(key);
      table[key] = item.value ?? item.v;
    });
  } else {
    Object.assign(table, asDict(raw));
  }

  const known = new Set(COMBAT_CAP_RULES.map((item) => item.key));
  for (const key of Object.keys(table)) {
    if (!known.has(key)) {
      issues.push({
        table: 'COMBAT_CAPS',
        path: key,
        message: '未知键：规则层不读这个键，写进来只会制造"看着有其实没读"的假象',
      });
    }
  }

  for (const { key, valid, rule } of COMBAT_CAP_RULES) {
    if (!(key in table)) {
      issues.push({
        table: 'COMBAT_CAPS',
        path: key,
        message: '缺少必需的键：规则层会静默回落到默认值',
      });
      continue;
    }
    const value = table[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      issues.push({
        table: 'COMBAT_CAPS',
        path: key,
        message: `必须是有限数字：${String(value)}`,
      });
      continue;
    }
    if (!valid(value)) {
      issues.push({ table: 'COMBAT_CAPS', path: key, message: `${rule}，实际 ${value}` });
    }
  }
}

/* ---------- 3c. 敌人基准表 ---------- */
/**
 * `FOE_BASE`（路线图第 3 周）：普通敌人的绝对属性基准。
 *
 * 校验重点不是"数值好不好"，而是**字段与规则层对得上**：
 * `id`/`hp`/`power` 是 `cmdStartCombat` 真正读的四个字段之一，
 * `styleId` 必须能落到 `FOE_STYLES` 里，否则生成出的敌人拿不到招式。
 */
function checkFoeBase(content: Record<string, unknown>, issues: Issue[]): void {
  const rows = asArray(content.FOE_BASE);
  if (!rows.length) {
    issues.push({
      table: 'FOE_BASE',
      path: '',
      message: '敌人基准表为空：cmdStartCombat 会整体回落到橡皮筋推算',
    });
    return;
  }
  const styleIds = new Set(asArray(content.FOE_STYLES).map((row) => String(asDict(row).id ?? '')));
  const seen = new Set<string>();
  const realms = new Set(asArray(content.XIAN_REALMS).map((_, index) => String(index)));
  rows.forEach((row, i) => {
    const item = asDict(row);
    const id = String(item.id ?? '');
    if (!id) {
      issues.push({ table: 'FOE_BASE', path: `[${i}].id`, message: 'id 不能为空' });
      return;
    }
    if (seen.has(id)) {
      issues.push({ table: 'FOE_BASE', path: `[${i}].id`, message: `id 重复：${id}` });
      return;
    }
    seen.add(id);
    for (const field of ['hp', 'power']) {
      const value = item[field];
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        issues.push({
          table: 'FOE_BASE',
          path: `[${i}].${field}`,
          message: `必须是正数：${String(value)}（该字段会被直接注入 FoeState）`,
        });
      }
    }
    const styleId = String(item.styleId ?? '');
    if (!styleIds.has(styleId)) {
      issues.push({
        table: 'FOE_BASE',
        path: `[${i}].styleId`,
        message: `招式风格不存在：${styleId}（敌人会拿不到出招表）`,
      });
    }
    const realm = String(item.realm ?? '');
    if (realm && !realms.has(realm)) {
      issues.push({
        table: 'FOE_BASE',
        path: `[${i}].realm`,
        message: `境界下标超出 XIAN_REALMS：${realm}`,
      });
    }
  });
}

/* ---------- 4. 交叉引用 ---------- */
const DUNGEON_RELICS = new Set([
  'yaowang_lu',
  'jianzhong_feng',
  'guixu_jing',
  'tianji_pan',
  'leiyuan_ding',
  'xuehe_deng',
  'taixu_yin',
]);
const DUNGEON_ROOM_TYPES = new Set([
  'threshold',
  'explore',
  'puzzle',
  'encounter',
  'combat',
  'boss',
  'reward',
]);
const DUNGEON_EFFECTS = new Set([
  'none',
  'stones',
  'hpLoss',
  'mpLoss',
  'hpHeal',
  'mpHeal',
  'material',
  'pill',
  'talisman',
  'insight',
  'beastBond',
  'natalXp',
  'combat',
  'boss',
  'retreat',
  'relic',
  'gongfa',
  'clue',
]);
const DUNGEON_REWARD_KINDS = new Set([
  'material',
  'pill',
  'talisman',
  'relic',
  'gongfa',
  'book',
  'natalXp',
  'beastBond',
  'fame',
  'clue',
]);
function checkDungeons(content: Dict, issues: Issue[]): void {
  const dungeons = asArray(content.DUNGEONS);
  const rooms = asArray(content.DUNGEON_ROOMS);
  const rewards = asArray(content.DUNGEON_REWARDS);
  if (!dungeons.length && !rooms.length && !rewards.length) return;

  const dungeonIds = new Set(dungeons.map((row) => row.id));
  const roomIds = new Set(rooms.map((row) => row.id));
  const regions = idsOf(content, 'REGIONS');
  const scenes = asDict(content.SCENES);
  const realms = asArray(content.XIAN_REALMS);
  const rewardRefs: Record<string, Set<string>> = {
    material: idsOf(content, 'MATERIAL_EXT'),
    pill: idsOf(content, 'PILL_EXT'),
    talisman: idsOf(content, 'TALISMANS'),
    relic: DUNGEON_RELICS,
    gongfa: idsOf(content, 'GONGFA'),
    book: idsOf(content, 'DAOSHU'),
  };
  const reject = (table: string, path: string, message: string): void => {
    issues.push({ table, path, message });
  };
  const nonNegative = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0;

  for (const [i, dungeon] of dungeons.entries()) {
    const id = String(dungeon.id);
    const path = (field: string): string => `[${i}].${field}`;
    if (typeof dungeon.region === 'string' && !regions.has(dungeon.region))
      reject('DUNGEONS', path('region'), '区域不存在');
    if (typeof dungeon.entry === 'string' && !(dungeon.entry in scenes))
      reject('DUNGEONS', path('entry'), '入口场景不存在');
    const realmIndex = dungeon.minRealm;
    if (
      typeof realmIndex !== 'number' ||
      !Number.isInteger(realmIndex) ||
      realmIndex < 0 ||
      realmIndex >= realms.length
    ) {
      reject('DUNGEONS', path('minRealm'), '境界序号不存在');
    } else if (dungeon.minPos !== undefined) {
      const stages = realms[realmIndex]?.stages;
      if (
        !Array.isArray(stages) ||
        !nonNegative(dungeon.minPos) ||
        dungeon.minPos >= stages.length
      ) {
        reject('DUNGEONS', path('minPos'), '境界阶段序号不存在');
      }
    }
    for (const field of ['entryCost', 'cooldown'] as const) {
      if (!nonNegative(dungeon[field])) reject('DUNGEONS', path(field), '必须为非负整数');
    }
    if (!/^front_dungeon_[a-z0-9_]+$/.test(String(dungeon.artKey)))
      reject('DUNGEONS', path('artKey'), 'artKey 必须使用 front_dungeon_* 稳定命名');
    for (const field of ['bossPower', 'bossHp'] as const) {
      if (typeof dungeon[field] !== 'number' || dungeon[field] <= 0)
        reject('DUNGEONS', path(field), '必须为正数');
    }

    const owned = rooms
      .filter((room) => room.dungeonId === id)
      .sort((a, b) => Number(a.index) - Number(b.index));
    const roomList = Array.isArray(dungeon.rooms) ? dungeon.rooms.map(String) : [];
    if (owned.length < 5 || owned.length > 6)
      reject('DUNGEONS', path('rooms'), 'P0 秘境必须包含 5~6 个房间');
    if (JSON.stringify(roomList) !== JSON.stringify(owned.map((room) => room.id))) {
      reject('DUNGEONS', path('rooms'), 'rooms 必须按 index 顺序且与本秘境房间完全一致');
    }
    if (owned.some((room, index) => room.index !== index))
      reject('DUNGEONS', path('rooms'), '房间 index 必须从 0 连续递增');
    const types = new Set(owned.map((room) => room.type));
    if (owned[0]?.type !== 'threshold') reject('DUNGEONS', path('rooms'), '首房必须是入口房');
    for (const type of ['combat', 'boss', 'reward']) {
      if (!types.has(type)) reject('DUNGEONS', path('rooms'), `缺少 ${type} 房`);
    }
    if (
      !owned.some((room) =>
        asArray(room.options).some((option) => !['combat', 'boss'].includes(String(option.effect))),
      )
    ) {
      reject('DUNGEONS', path('rooms'), '至少需要一个非战斗选择');
    }
    const pool = `${id}_rewards`;
    if (!rewards.some((reward) => reward.dungeonId === id))
      reject('DUNGEONS', path('rooms'), '奖励表没有对应掉落');
    if (
      !rewards.some(
        (reward) => reward.dungeonId === id && reward.kind === 'relic' && reward.unique === true,
      )
    ) {
      reject('DUNGEONS', path('rooms'), '首通唯一遗物缺失');
    }
    for (const room of owned) {
      if (room.rewardPool !== undefined && room.rewardPool !== pool)
        reject('DUNGEON_ROOMS', id, 'rewardPool 与奖励池命名不符');
      if (room.type === 'reward' && room.rewardPool !== pool)
        reject('DUNGEON_ROOMS', id, '奖励房必须声明 rewardPool');
    }
  }

  for (const room of rooms) {
    const id = String(room.id);
    if (!dungeonIds.has(String(room.dungeonId))) reject('DUNGEON_ROOMS', id, '所属秘境不存在');
    if (!DUNGEON_ROOM_TYPES.has(String(room.type))) reject('DUNGEON_ROOMS', id, '房间类型非法');
    const options = asArray(room.options);
    if (!options.length) reject('DUNGEON_ROOMS', id, '至少需要一个选项');
    const keys = new Set<string>();
    for (const option of options) {
      const key = String(option.key);
      if (!key || keys.has(key))
        reject('DUNGEON_ROOMS', `${id}.options.${key}`, '选项 key 为空或重复');
      keys.add(key);
      if (!DUNGEON_EFFECTS.has(String(option.effect)))
        reject('DUNGEON_ROOMS', `${id}.${key}`, 'effect 非法');
      if (option.next !== undefined && !roomIds.has(String(option.next)))
        reject('DUNGEON_ROOMS', `${id}.${key}`, 'next 房间不存在');
      if (option.cost !== undefined && !nonNegative(option.cost))
        reject('DUNGEON_ROOMS', `${id}.${key}`, 'cost 必须为非负整数');
      if (
        option.rate !== undefined &&
        (typeof option.rate !== 'number' || option.rate < 0 || option.rate > 1)
      ) {
        reject('DUNGEON_ROOMS', `${id}.${key}`, 'rate 必须位于 0~1');
      }
      if (option.loot !== undefined) {
        const loot = rewards.find((reward) => reward.id === option.loot);
        if (!loot) reject('DUNGEON_ROOMS', `${id}.${key}`, 'loot 奖励不存在');
        else if (loot.dungeonId !== room.dungeonId)
          reject('DUNGEON_ROOMS', `${id}.${key}`, 'loot 不能跨秘境引用');
        else if (option.effect !== loot.kind)
          reject('DUNGEON_ROOMS', `${id}.${key}`, 'effect 与 loot.kind 不一致');
      }
    }
    if (
      room.type === 'reward' &&
      options.filter((option) => option.loot !== undefined).length < 3
    ) {
      reject('DUNGEON_ROOMS', id, '奖励房至少需要三个可选奖励');
    }
  }

  for (const [i, reward] of rewards.entries()) {
    const path = (field: string): string => `[${i}].${field}`;
    const kind = String(reward.kind);
    if (!dungeonIds.has(String(reward.dungeonId)))
      reject('DUNGEON_REWARDS', path('dungeonId'), '所属秘境不存在');
    if (!DUNGEON_REWARD_KINDS.has(kind)) reject('DUNGEON_REWARDS', path('kind'), '奖励类型非法');
    if (typeof reward.refId !== 'string' || !reward.refId)
      reject('DUNGEON_REWARDS', path('refId'), '奖励引用不能为空');
    else if (rewardRefs[kind] && !rewardRefs[kind].has(reward.refId))
      reject('DUNGEON_REWARDS', path('refId'), `奖励引用不存在：${reward.refId}`);
    if (!nonNegative(reward.count) || reward.count === 0)
      reject('DUNGEON_REWARDS', path('count'), '数量必须为正整数');
    if (typeof reward.weight !== 'number' || reward.weight <= 0)
      reject('DUNGEON_REWARDS', path('weight'), '权重必须为正数');
    if (kind === 'relic' && reward.unique !== true)
      reject('DUNGEON_REWARDS', path('unique'), '遗物必须唯一');
    if (typeof reward.rank !== 'string' || !['S', 'A', 'B'].includes(reward.rank))
      reject('DUNGEON_REWARDS', path('rank'), 'rank 仅支持 S/A/B');
  }
}

function checkRefs(content: Dict, issues: Issue[]): void {
  const materials = idsOf(content, 'MATERIAL_EXT');
  const craftables = new Set([
    ...idsOf(content, 'PILL_EXT'),
    ...idsOf(content, 'TALISMANS'),
    ...idsOf(content, 'ARTIFACT_EXT'),
    ...idsOf(content, 'ARRAY_DISKS'),
  ]);
  const arts = idsOf(content, 'CRAFT_ARTS');
  const gongfa = idsOf(content, 'GONGFA');
  const skillNames = namesOf(content, 'SKILLS');
  const daoshu = idsOf(content, 'DAOSHU');
  const encounters = idsOf(content, 'ENCOUNTERS');
  const transmissions = idsOf(content, 'TRANSMISSIONS');

  // 配方 → 材料 / 产物
  asArray(content.RECIPES).forEach((r, i) => {
    for (const key of Object.keys(asDict(r.mats))) {
      if (!materials.has(key)) {
        issues.push({ table: 'RECIPES', path: `[${i}].mats.${key}`, message: '材料不存在' });
      }
    }
    const out = r.out;
    if (typeof out === 'string' && !craftables.has(out)) {
      issues.push({ table: 'RECIPES', path: `[${i}].out`, message: `产物不存在：${out}` });
    }
  });

  // 技艺书 → 四艺
  asArray(content.CRAFT_BOOKS).forEach((b, i) => {
    const art = b.art;
    if (typeof art === 'string' && !arts.has(art)) {
      issues.push({ table: 'CRAFT_BOOKS', path: `[${i}].art`, message: `四艺不存在：${art}` });
    }
  });

  // 坊市 → 商品；灵脉契（fudi）是地产，单独放行。货架上既有成品也有材料。
  const shopItems = new Set([...craftables, ...materials]);
  asArray(content.SHOP).forEach((s, i) => {
    const id = s.id;
    if (typeof id !== 'string' || s.type === 'land') return;
    if (!shopItems.has(id)) {
      issues.push({ table: 'SHOP', path: `[${i}].id`, message: `货架商品无对应条目：${id}` });
    }
  });
  // 〔2026-12-05 标注〕SHOP_GONGFA 目前 core 零读取（方案 §4.4 死表清单）。
  // legacy 用它做藏经阁/功法商店，本项目未接；留校验不代表有消费者。
  asArray(content.SHOP_GONGFA).forEach((g, i) => {
    const id = g.id;
    if (typeof id === 'string' && !gongfa.has(id)) {
      issues.push({ table: 'SHOP_GONGFA', path: `[${i}].id`, message: `功法不存在：${id}` });
    }
  });
  asArray(content.GONGFA_EXT).forEach((g, i) => {
    const id = g.id;
    if (typeof id === 'string' && !gongfa.has(id)) {
      issues.push({ table: 'GONGFA_EXT', path: `[${i}].id`, message: `功法不存在：${id}` });
    }
  });

  // 杀招链 → 招式名（表里存的是名字不是 id，所以按 name 比）
  asArray(content.COMBOS).forEach((c, i) => {
    for (const field of ['prev', 'cur'] as const) {
      const name = c[field];
      if (typeof name === 'string' && !skillNames.has(name)) {
        issues.push({ table: 'COMBOS', path: `[${i}].${field}`, message: `招式不存在：${name}` });
      }
    }
  });

  // 奇遇/传法的 opts.act 是 `enc:<id>:<branch>` / `tx:<id>:<branch>`，指错了就是死链
  asArray(content.ENCOUNTERS).forEach((e, i) => {
    for (const opt of asArray(e.opts)) {
      const act = opt.act;
      if (typeof act === 'string' && act.startsWith('enc:')) {
        const target = act.split(':')[1] ?? '';
        if (!encounters.has(target)) {
          issues.push({
            table: 'ENCOUNTERS',
            path: `[${i}].opts.act`,
            message: `跳转目标不存在：${act}`,
          });
        }
      }
    }
    const book = asDict(e.bookOpt).book;
    if (typeof book === 'string' && !daoshu.has(book)) {
      issues.push({
        table: 'ENCOUNTERS',
        path: `[${i}].bookOpt.book`,
        message: `道书不存在：${book}`,
      });
    }
  });
  asArray(content.TRANSMISSIONS).forEach((t, i) => {
    for (const opt of asArray(t.opts)) {
      const act = opt.act;
      if (typeof act === 'string' && act.startsWith('tx:')) {
        const target = act.split(':')[1] ?? '';
        if (!transmissions.has(target)) {
          issues.push({
            table: 'TRANSMISSIONS',
            path: `[${i}].opts.act`,
            message: `跳转目标不存在：${act}`,
          });
        }
      }
    }
  });
}

/* ---------- 5. 方案 B：引用、唯一性、范围、配方与四源权重 ---------- */
const PLAN_B_ID = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const TITLE_CONDITION_KINDS = new Set([
  'achieve',
  'fate',
  'ending',
  'realm',
  'craft',
  'fame',
  'kill',
  'age',
]);
const TITLE_BONUS_KINDS = new Set([
  'life_max',
  'power',
  'craft_speed',
  'luck',
  'fame_gain',
  'lifespan',
]);
const CODEX_BONUS_KINDS = new Set(['insight', 'life_max', 'power', 'craft_speed']);
const SPIRIT_ROLES = new Set(['combat', 'gather', 'support', 'alchemy', 'scout']);
const SPIRIT_RARITIES = new Set(['common', 'rare', 'epic', 'legendary']);
const SPIRIT_SOURCE_KEYS = ['cave', 'market', 'expedition', 'ritual'];
const DAOTRACE_KEYS = TABLES_CONTRACT.enums.daotraceKeys;
const CAVE_KINDS = new Set(['生产', '防御', '仓储']);
const DISASTER_KINDS = new Set(['荒兽', '劫气']);

function checkPlanB(content: Dict, issues: Issue[]): void {
  const reject = (table: string, path: string, message: string): void => {
    issues.push({ table, path, message });
  };
  const materials = idsOf(content, 'MATERIAL_EXT');
  const craftables = new Set([
    ...idsOf(content, 'PILL_EXT'),
    ...idsOf(content, 'TALISMANS'),
    ...idsOf(content, 'ARTIFACT_EXT'),
    ...idsOf(content, 'ARRAY_DISKS'),
  ]);
  const itemRefs: Record<string, Set<string>> = {
    material: materials,
    pill: idsOf(content, 'PILL_EXT'),
    talisman: idsOf(content, 'TALISMANS'),
    artifact: idsOf(content, 'ARTIFACT_EXT'),
    array: idsOf(content, 'ARRAY_DISKS'),
  };
  const spirits = asArray(content.SPIRITS);
  const spiritIds = idsOf(content, 'SPIRITS');
  const spiritTexts = asArray(content.SPIRITS_TEXTS);
  const spiritCombos = asArray(content.SPIRIT_COMBOS);
  const skillAllowlist = asArray(content.SKILL_ALLOWLIST);
  // 白名单可覆盖 legacy SKILLS 与扩展表 SKILL_EXT（P1 新增流派招）——
  // 新招不在 legacy 基线里，但同样要走「转数·道脉」门禁，故一并纳入。
  const skillIds = new Set([...idsOf(content, 'SKILLS'), ...idsOf(content, 'SKILL_EXT')]);
  const daotongIds = new Set(Object.keys(asDict(content.DAOTONG)));
  const originIds = idsOf(content, 'ORIGINS');
  const achievements = idsOf(content, 'ACHIEVEMENTS');
  const endings = idsOf(content, 'ENDINGS');
  const arts = idsOf(content, 'CRAFT_ARTS');
  const isPositiveInt = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value > 0;
  const isNonNegativeInt = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0;
  const isProbability = (value: unknown): value is number =>
    typeof value === 'number' && value >= 0 && value <= 1;
  const checkId = (id: unknown, table: string, path: string): void => {
    if (typeof id !== 'string' || !PLAN_B_ID.test(id))
      reject(table, path, 'id 必须为 ASCII lower_snake');
  };
  const checkBonus = (bonus: unknown, allowed: Set<string>, table: string, path: string): void => {
    const value = asDict(bonus);
    if (!allowed.has(String(value.kind))) reject(table, `${path}.kind`, '加成类型非法');
    if (!isProbability(value.value) && !isPositiveInt(value.value))
      reject(table, `${path}.value`, '加成值必须为正数或 0~1 比率');
    if (
      ['craft_speed', 'luck', 'fame_gain'].includes(String(value.kind)) &&
      !isProbability(value.value)
    )
      reject(table, `${path}.value`, '比率加成必须位于 0~1');
  };

  const titles = asArray(content.TITLES);
  if (titles.length !== TABLES_CONTRACT.rows.TITLES)
    reject('TITLES', '(root)', `必须恰好包含 ${TABLES_CONTRACT.rows.TITLES} 条称号`);
  const titleKinds = new Set<string>();
  const caps = asDict(content.DAOTRACE_CAP);
  titles.forEach((row, i) => {
    const at = `[${i}]`;
    checkId(row.id, 'TITLES', `${at}.id`);
    const condition = asDict(row.condition);
    const kind = String(condition.type);
    titleKinds.add(kind);
    if (!TITLE_CONDITION_KINDS.has(kind)) reject('TITLES', `${at}.condition.type`, '条件类型非法');
    if (typeof condition.target !== 'string' || !condition.target)
      reject('TITLES', `${at}.condition.target`, '条件目标不能为空');
    if (!isPositiveInt(condition.value))
      reject('TITLES', `${at}.condition.value`, '条件值必须为正整数');
    if (kind === 'achieve' && !achievements.has(String(condition.target)))
      reject('TITLES', `${at}.condition.target`, '成就不存在');
    if (kind === 'ending' && !endings.has(String(condition.target)))
      reject('TITLES', `${at}.condition.target`, '结局不存在');
    if (kind === 'craft' && !arts.has(String(condition.target)))
      reject('TITLES', `${at}.condition.target`, '技艺不存在');
    if (kind === 'realm' && !(String(condition.target) in caps))
      reject('TITLES', `${at}.condition.target`, '境界不存在');
    const cond = asDict(row.cond);
    if (cond.type !== condition.type || cond.ref !== condition.target || cond.n !== condition.value)
      reject('TITLES', `${at}.cond`, 'condition/cond 双契约不一致');
    checkBonus(row.bonus, TITLE_BONUS_KINDS, 'TITLES', `${at}.bonus`);
    const bonus = asDict(row.bonus);
    const percent = ['craft_speed', 'luck', 'fame_gain'].includes(String(bonus.kind));
    if (percent) {
      if (bonus.pct !== bonus.value || !isProbability(bonus.pct))
        reject('TITLES', `${at}.bonus.pct`, '比率加成 pct 必须位于 0~1 且等于 value');
      if ('flat' in bonus) reject('TITLES', `${at}.bonus.flat`, '比率加成不得声明 flat');
    } else {
      if (bonus.flat !== bonus.value || !isPositiveInt(bonus.flat))
        reject('TITLES', `${at}.bonus.flat`, '固定加成 flat 必须为正整数且等于 value');
      if ('pct' in bonus) reject('TITLES', `${at}.bonus.pct`, '固定加成不得声明 pct');
    }
  });
  for (const kind of TITLE_CONDITION_KINDS)
    if (!titleKinds.has(kind)) reject('TITLES', '[*].condition.type', `缺少 ${kind} 条件`);

  if (
    Object.keys(caps).length !== DAOTRACE_KEYS.length ||
    DAOTRACE_KEYS.some((key) => !(key in caps))
  ) {
    reject('DAOTRACE_CAP', '(root)', '必须且只能包含练气至道胎五个境界');
  }
  let lastCap = 0;
  for (const key of DAOTRACE_KEYS) {
    const value = caps[key];
    if (!isPositiveInt(value) || value <= lastCap)
      reject('DAOTRACE_CAP', key, '道途上限必须为严格递增正整数');
    if (typeof value === 'number') lastCap = value;
  }

  const npcs = asArray(asDict(content.social).NPC_POOL);
  npcs.forEach((npc, i) => {
    if (!['zheng', 'mo', 'none'].includes(String(npc.pref)))
      reject('social', `NPC_POOL[${i}].pref`, '阵营偏好仅支持 zheng/mo/none');
  });

  const codex = asArray(content.CODEX);
  if (codex.length !== TABLES_CONTRACT.rows.CODEX)
    reject('CODEX', '(root)', `必须恰好包含 ${TABLES_CONTRACT.rows.CODEX} 组图鉴`);
  const groupIds = new Set<string>();
  const codexKinds = new Set<string>();
  codex.forEach((group, i) => {
    const at = `[${i}]`;
    const groupId = String(group.groupId);
    checkId(group.groupId, 'CODEX', `${at}.groupId`);
    if (groupIds.has(groupId)) reject('CODEX', `${at}.groupId`, 'groupId 重复');
    groupIds.add(groupId);
    if (!['turn', 'daotong'].includes(String(group.kind)))
      reject('CODEX', `${at}.kind`, 'kind 仅支持 turn/daotong');
    codexKinds.add(String(group.kind));
    const members = asArray(group.members);
    if (!members.length) reject('CODEX', `${at}.members`, '成员不能为空');
    const seen = new Set<string>();
    members.forEach((member, j) => {
      const kind = String(member.kind);
      const id = String(member.id);
      const refs = kind === 'spirit' ? spiritIds : itemRefs[kind];
      if (!refs?.has(id)) reject('CODEX', `${at}.members[${j}]`, `成员引用不存在：${kind}:${id}`);
      const key = `${kind}:${id}`;
      if (seen.has(key)) reject('CODEX', `${at}.members[${j}]`, '成员重复');
      seen.add(key);
    });
    if (JSON.stringify(group.memberIds) !== JSON.stringify(members.map((member) => member.id)))
      reject('CODEX', `${at}.memberIds`, 'members/memberIds 双契约不一致');
    if (!isPositiveInt(group.pointPer)) reject('CODEX', `${at}.pointPer`, 'pointPer 必须为正整数');
    checkBonus(group.bonus, CODEX_BONUS_KINDS, 'CODEX', `${at}.bonus`);
    const bonus = asDict(group.bonus);
    if (typeof bonus.value !== 'number' || bonus.pct !== bonus.value / 100)
      reject('CODEX', `${at}.bonus.pct`, 'bonus.pct 必须等于 value/100');
  });
  for (const kind of ['turn', 'daotong'])
    if (!codexKinds.has(kind)) reject('CODEX', '[*].kind', `缺少 ${kind} 图鉴组`);

  if (spirits.length !== TABLES_CONTRACT.rows.SPIRITS)
    reject('SPIRITS', '(root)', `必须恰好包含 ${TABLES_CONTRACT.rows.SPIRITS} 只灵虫`);
  let recipeCount = 0;
  spirits.forEach((spirit, i) => {
    const at = `[${i}]`;
    checkId(spirit.id, 'SPIRITS', `${at}.id`);
    if (typeof spirit.art !== 'string' || !spirit.art.trim())
      reject('SPIRITS', `${at}.art`, '美术键不能为空');
    if (!String(spirit.id).startsWith('sp_'))
      reject('SPIRITS', `${at}.id`, '灵虫 id 必须以 sp_ 开头');
    if (!Number.isInteger(spirit.turn) || Number(spirit.turn) < 1 || Number(spirit.turn) > 6)
      reject('SPIRITS', `${at}.turn`, 'turn 必须位于 1~6');
    if (!isPositiveInt(spirit.daotong)) reject('SPIRITS', `${at}.daotong`, 'daotong 必须为正整数');
    if (!SPIRIT_ROLES.has(String(spirit.role))) reject('SPIRITS', `${at}.role`, 'role 非法');
    if (!SPIRIT_RARITIES.has(String(spirit.rarity)))
      reject('SPIRITS', `${at}.rarity`, 'rarity 非法');
    if (!materials.has(String(spirit.feed)))
      reject('SPIRITS', `${at}.feed`, `饲料不存在：${spirit.feed}`);
    if (!isNonNegativeInt(spirit.hungerLimit) || Number(spirit.hungerLimit) < 6)
      reject('SPIRITS', `${at}.hungerLimit`, 'hungerLimit 必须为 ≥6 的整数');
    const base = asDict(spirit.base);
    for (const field of ['power', 'life', 'speed'])
      if (typeof base[field] !== 'number' || !(base[field] > 0))
        reject('SPIRITS', `${at}.base.${field}`, '基础属性必须为正数');
    const sources = asDict(spirit.spirit_sources);
    if (
      Object.keys(sources).length !== SPIRIT_SOURCE_KEYS.length ||
      SPIRIT_SOURCE_KEYS.some((key) => !(key in sources))
    ) {
      reject('SPIRITS', `${at}.spirit_sources`, '必须且只能包含四源权重');
    }
    let weight = 0;
    for (const key of SPIRIT_SOURCE_KEYS) {
      if (!isProbability(sources[key]))
        reject('SPIRITS', `${at}.spirit_sources.${key}`, '权重必须位于 0~1');
      else weight += sources[key];
    }
    if (Math.abs(weight - 1) > 1e-9)
      reject('SPIRITS', `${at}.spirit_sources`, `四源权重和应为 1，实际 ${weight}`);
    if (spirit.recipe !== undefined) {
      recipeCount += 1;
      const recipe = asDict(spirit.recipe);
      if (!craftables.has(String(recipe.out)))
        reject('SPIRITS', `${at}.recipe.out`, `产物不存在：${recipe.out}`);
      if (!isPositiveInt(recipe.cost))
        reject('SPIRITS', `${at}.recipe.cost`, '配方花费必须为正整数');
      const mats = asDict(recipe.mats);
      if (!Object.keys(mats).length) reject('SPIRITS', `${at}.recipe.mats`, '配方材料不能为空');
      for (const [material, count] of Object.entries(mats)) {
        if (!materials.has(material))
          reject('SPIRITS', `${at}.recipe.mats.${material}`, '材料不存在');
        if (!isPositiveInt(count))
          reject('SPIRITS', `${at}.recipe.mats.${material}`, '材料数量必须为正整数');
      }
    }
  });
  if (recipeCount !== TABLES_CONTRACT.rows.SPIRITS_RECIPES)
    reject(
      'SPIRITS',
      '[*].recipe',
      `必须恰好包含 ${TABLES_CONTRACT.rows.SPIRITS_RECIPES} 个内嵌配方`,
    );

  if (spiritTexts.length !== TABLES_CONTRACT.rows.SPIRITS_TEXTS)
    reject(
      'SPIRITS_TEXTS',
      '(root)',
      `必须恰好包含 ${TABLES_CONTRACT.rows.SPIRITS_TEXTS} 条灵虫文案`,
    );
  if (
    JSON.stringify(spiritTexts.map((row) => row.id)) !==
    JSON.stringify(spirits.map((row) => row.id))
  )
    reject('SPIRITS_TEXTS', '[*].id', '必须按 SPIRITS 顺序逐只对应');
  spiritTexts.forEach((row, i) => {
    const at = `[${i}]`;
    checkId(row.id, 'SPIRITS_TEXTS', `${at}.id`);
    if (typeof row.name !== 'string' || !row.name.trim())
      reject('SPIRITS_TEXTS', `${at}.name`, '名称不能为空');
    if (typeof row.desc !== 'string' || !row.desc.trim())
      reject('SPIRITS_TEXTS', `${at}.desc`, '描述不能为空');
    if (typeof row.art !== 'string' || !row.art.trim())
      reject('SPIRITS_TEXTS', `${at}.art`, '美术键不能为空');
    if (row.name !== spirits[i]?.name || row.art !== spirits[i]?.art)
      reject('SPIRITS_TEXTS', at, '名称/美术键必须与 SPIRITS 一致');
  });

  if (spiritCombos.length !== TABLES_CONTRACT.rows.SPIRIT_COMBOS)
    reject('SPIRIT_COMBOS', '(root)', `必须恰好包含 ${TABLES_CONTRACT.rows.SPIRIT_COMBOS} 组连招`);
  spiritCombos.forEach((row, i) => {
    const at = `[${i}]`;
    checkId(row.id, 'SPIRIT_COMBOS', `${at}.id`);
    if (typeof row.name !== 'string' || !row.name.trim())
      reject('SPIRIT_COMBOS', `${at}.name`, '名称不能为空');
    if (typeof row.art !== 'string' || !row.art.trim())
      reject('SPIRIT_COMBOS', `${at}.art`, '美术键不能为空');
    if (!Number.isInteger(row.turn) || Number(row.turn) < 1 || Number(row.turn) > 6)
      reject('SPIRIT_COMBOS', `${at}.turn`, 'turn 必须位于 1~6');
    if (!isPositiveInt(row.dao)) reject('SPIRIT_COMBOS', `${at}.dao`, '道途值必须为正整数');
    const members = Array.isArray(row.members) ? row.members.map(String) : [];
    const keep = Array.isArray(row.keep) ? row.keep.map(String) : [];
    if (members.length < 2) reject('SPIRIT_COMBOS', `${at}.members`, '至少需要两只灵虫');
    if (!keep.length) reject('SPIRIT_COMBOS', `${at}.keep`, '保留灵虫不能为空');
    if (new Set(members).size !== members.length)
      reject('SPIRIT_COMBOS', `${at}.members`, '成员不得重复');
    if (new Set(keep).size !== keep.length)
      reject('SPIRIT_COMBOS', `${at}.keep`, '保留灵虫不得重复');
    let dao = 0;
    for (const id of members) {
      const spirit = spirits.find((candidate) => candidate.id === id);
      if (!spirit) reject('SPIRIT_COMBOS', `${at}.members`, `灵虫不存在：${id}`);
      else {
        if (spirit.turn !== row.turn)
          reject('SPIRIT_COMBOS', `${at}.members`, `灵虫转数不一致：${id}`);
        dao += Number(spirit.daotong);
      }
    }
    for (const id of keep)
      if (!members.includes(id)) reject('SPIRIT_COMBOS', `${at}.keep`, `保留灵虫不在成员中：${id}`);
    if (row.dao !== dao) reject('SPIRIT_COMBOS', `${at}.dao`, '必须等于成员道途值之和');
  });

  if (skillAllowlist.length !== TABLES_CONTRACT.rows.SKILL_ALLOWLIST)
    reject(
      'SKILL_ALLOWLIST',
      '(root)',
      `必须恰好包含 ${TABLES_CONTRACT.rows.SKILL_ALLOWLIST} 条按转白名单`,
    );
  const skillGates = new Set<string>();
  skillAllowlist.forEach((row, i) => {
    const at = `[${i}]`;
    checkId(row.id, 'SKILL_ALLOWLIST', `${at}.id`);
    if (!skillIds.has(String(row.skill)))
      reject('SKILL_ALLOWLIST', `${at}.skill`, `技能不存在：${row.skill}`);
    if (!Number.isInteger(row.turn) || Number(row.turn) < 1 || Number(row.turn) > 6)
      reject('SKILL_ALLOWLIST', `${at}.turn`, 'turn 必须位于 1~6');
    if (!isPositiveInt(row.daotong))
      reject('SKILL_ALLOWLIST', `${at}.daotong`, '道途门槛必须为正整数');
    if (typeof row.art !== 'string' || !row.art.trim())
      reject('SKILL_ALLOWLIST', `${at}.art`, '美术键不能为空');
    const gate = `${row.skill}:${row.turn}`;
    if (skillGates.has(gate)) reject('SKILL_ALLOWLIST', at, '技能转数门禁重复');
    skillGates.add(gate);
  });

  const foundation = asArray(asDict(content.CAVE).FOUNDATION_OUT);
  if (foundation.length !== TABLES_CONTRACT.rows.CAVE_FOUNDATION_OUT)
    reject(
      'CAVE',
      'FOUNDATION_OUT',
      `必须恰好包含 ${TABLES_CONTRACT.rows.CAVE_FOUNDATION_OUT} 条洞府阶段`,
    );
  const foundationIds = new Set<string>();
  let lastFoundation = -1;
  foundation.forEach((row, i) => {
    const at = `FOUNDATION_OUT[${i}]`;
    checkId(row.id, 'CAVE', `${at}.id`);
    if (!CAVE_KINDS.has(String(row.kind))) reject('CAVE', `${at}.kind`, '类型非法');
    if (typeof row.art !== 'string' || !row.art.trim())
      reject('CAVE', `${at}.art`, '美术键不能为空');
    if (row.max_lv !== 5) reject('CAVE', `${at}.max_lv`, '设施上限必须为 5');
    if (row.out !== '@主道' && !materials.has(String(row.out)))
      reject('CAVE', `${at}.out`, `产出物品不存在：${row.out}`);
    if (!isNonNegativeInt(row.per_year)) reject('CAVE', `${at}.per_year`, '年产出必须为非负整数');
    const need = asDict(row.need);
    if (!isNonNegativeInt(need.stones))
      reject('CAVE', `${at}.need.stones`, '建设灵石必须为非负整数');
    if (foundationIds.has(String(row.id))) reject('CAVE', `${at}.id`, 'id 重复');
    foundationIds.add(String(row.id));
    if (!isNonNegativeInt(row.minFoundation) || Number(row.minFoundation) <= lastFoundation)
      reject('CAVE', `${at}.minFoundation`, '建设门槛必须严格递增且为非负整数');
    if (typeof row.minFoundation === 'number') lastFoundation = row.minFoundation;
    if (!isProbability(row.yieldBonus)) reject('CAVE', `${at}.yieldBonus`, '产出加成必须位于 0~1');
  });

  const facilities = asArray(asDict(content.CAVE).FACILITIES);
  if (
    facilities.length < TABLES_CONTRACT.rows.CAVE_FACILITIES_MIN ||
    facilities.length > TABLES_CONTRACT.rows.CAVE_FACILITIES_MAX
  )
    reject(
      'CAVE',
      'FACILITIES',
      `必须包含 ${TABLES_CONTRACT.rows.CAVE_FACILITIES_MIN}~${TABLES_CONTRACT.rows.CAVE_FACILITIES_MAX} 条设施`,
    );
  const facilityIds = new Set<string>();
  facilities.forEach((row, i) => {
    const at = `FACILITIES[${i}]`;
    checkId(row.id, 'CAVE', `${at}.id`);
    if (!CAVE_KINDS.has(String(row.kind))) reject('CAVE', `${at}.kind`, '类型非法');
    if (typeof row.art !== 'string' || !row.art.trim())
      reject('CAVE', `${at}.art`, '美术键不能为空');
    if (row.max_lv !== 5) reject('CAVE', `${at}.max_lv`, '设施上限必须为 5');
    if (facilityIds.has(String(row.id))) reject('CAVE', `${at}.id`, 'id 重复');
    facilityIds.add(String(row.id));
    if (!isPositiveInt(row.output) || !isPositiveInt(row.monthlyOutput))
      reject('CAVE', `${at}`, 'output/monthlyOutput 必须为正整数');
  });

  const plants = asArray(asDict(content.CAVE).PLANTS);
  if (plants.length !== TABLES_CONTRACT.rows.CAVE_PLANTS)
    reject('CAVE', 'PLANTS', `必须恰好包含 ${TABLES_CONTRACT.rows.CAVE_PLANTS} 条灵植`);
  const plantIds = new Set<string>();
  plants.forEach((row, i) => {
    const at = `PLANTS[${i}]`;
    checkId(row.id, 'CAVE', `${at}.id`);
    if (typeof row.art !== 'string' || !row.art.trim())
      reject('CAVE', `${at}.art`, '美术键不能为空');
    if (plantIds.has(String(row.id))) reject('CAVE', `${at}.id`, 'id 重复');
    plantIds.add(String(row.id));
    if (!materials.has(String(row.seedId))) reject('CAVE', `${at}.seedId`, '种源材料不存在');
    if (!isPositiveInt(row.output) || !isPositiveInt(row.monthlyYield))
      reject('CAVE', `${at}`, 'output/monthlyYield 必须为正整数');
    if (!materials.has(String(row.harvestItem)))
      reject('CAVE', `${at}.harvestItem`, '收获材料不存在');
  });

  const disasters = asArray(content.DISASTER);
  const severities = new Set<number>();
  disasters.forEach((row, i) => {
    const at = `[${i}]`;
    checkId(row.id, 'DISASTER', `${at}.id`);
    if (typeof row.omen !== 'string' || !row.omen.trim())
      reject('DISASTER', `${at}.omen`, '灾兆不能为空');
    if (!DISASTER_KINDS.has(String(row.kind))) reject('DISASTER', `${at}.kind`, '灾种类型非法');
    const dao = Array.isArray(row.dao) ? row.dao.map(String) : [];
    if (!dao.length) reject('DISASTER', `${at}.dao`, '道途归属不能为空');
    if (new Set(dao).size !== dao.length) reject('DISASTER', `${at}.dao`, '道途归属不得重复');
    for (const id of dao)
      if (!daotongIds.has(id)) reject('DISASTER', `${at}.dao`, `道途不存在：${id}`);
    if (!Number.isInteger(row.severity) || Number(row.severity) < 1 || Number(row.severity) > 4)
      reject('DISASTER', `${at}.severity`, 'severity 必须位于 1~4');
    if (typeof row.severity === 'number') {
      if (severities.has(row.severity)) reject('DISASTER', `${at}.severity`, 'severity 重复');
      severities.add(row.severity);
    }
    if (!isProbability(row.lossRate)) reject('DISASTER', `${at}.lossRate`, '损失率必须位于 0~1');
    if (!isNonNegativeInt(row.protection))
      reject('DISASTER', `${at}.protection`, '防护值必须为非负整数');
    if (typeof row.test !== 'string' || !row.test.trim())
      reject('DISASTER', `${at}.test`, '渡灾试炼不能为空');
    if (typeof row.line !== 'string' || !row.line.trim())
      reject('DISASTER', `${at}.line`, '灾厄台词不能为空');
  });
  for (const table of ['SHOP', 'MATERIAL_EXT', 'PILL_EXT']) {
    asArray(content[table]).forEach((row, i) => {
      const at = `[${i}]`;
      if (typeof row.unit !== 'string' || !row.unit.trim())
        reject(table, `${at}.unit`, '计量单位不能为空');
      if (!isPositiveInt(row.bundle)) reject(table, `${at}.bundle`, '捆数必须为正整数');
      if (
        !isNonNegativeInt(row.buyback) ||
        Number(row.buyback) > Number(row.price) / Number(row.bundle)
      )
        reject(table, `${at}.buyback`, '按件回收价必须为非负整数且不高于单位售价');
    });
  }

  const pickItemIds = new Set(Object.values(itemRefs).flatMap((ids) => [...ids]));
  for (const table of ['DUNGEONS', 'DUNGEON_ROOMS', 'DUNGEON_REWARDS']) {
    asArray(content[table]).forEach((row, i) => {
      const at = `[${i}]`;
      if (typeof row.cond !== 'string') reject(table, `${at}.cond`, '解锁条件必须为字符串');
      if (typeof row.lock !== 'string') reject(table, `${at}.lock`, '锁定原因必须为字符串');
      if (!isPositiveInt(row.steps)) reject(table, `${at}.steps`, '步数必须为正整数');
      const picks = asDict(row.picks);
      if (!row.cond && Object.keys(picks).length)
        reject(table, `${at}.picks`, '无条件时出身 picks 必须为空');
      for (const [origin, itemIds] of Object.entries(picks)) {
        if (!originIds.has(origin)) reject(table, `${at}.picks`, `出身不存在：${origin}`);
        if (!Array.isArray(itemIds) || !itemIds.length)
          reject(table, `${at}.picks.${origin}`, '物品列表不能为空');
        else {
          if (new Set(itemIds.map(String)).size !== itemIds.length)
            reject(table, `${at}.picks.${origin}`, '物品不得重复');
          for (const item of itemIds.map(String))
            if (!pickItemIds.has(item))
              reject(table, `${at}.picks.${origin}`, `物品不存在：${item}`);
        }
      }
      if (table === 'DUNGEONS' && Array.isArray(row.rooms) && row.steps !== row.rooms.length)
        reject(table, `${at}.steps`, '步数必须与房间数一致');
    });
  }
  if ('DISASTER' in asDict(content.COMBAT) || 'DISASTER' in asDict(content.CAVE))
    reject('DISASTER', '(root)', 'DISASTER 必须是唯一表名，不得嵌入 combat/cave');
}

/* ---------- 6. 世界扩展层：地点 / 路线 ---------- */
const LOCATION_KINDS = new Set(TABLES_CONTRACT.enums.locationKinds);
/** 与 `packages/core` 的命令表对齐：地点动作只是入口聚合，不许自造动作。 */
const LOCATION_ACTION_KINDS = new Set(TABLES_CONTRACT.enums.locationActionKinds);
const LOCATION_ART = /^front_(?:place|kind)_[a-z0-9]+(?:_[a-z0-9]+)*$/;
/** 事件主题八取值（对应 `front_event_<theme>_<n>` 的 21 张图）。 */
const EVENT_THEME_KINDS = new Set(TABLES_CONTRACT.enums.eventThemes);

function checkWorldExt(content: Dict, issues: Issue[]): void {
  const locations = asArray(content.LOCATIONS);
  const routes = asArray(content.ROUTES);
  if (!locations.length && !routes.length) return;
  const reject = (table: string, path: string, message: string): void => {
    issues.push({ table, path, message });
  };
  const regions = idsOf(content, 'REGIONS');
  const realms = asArray(content.XIAN_REALMS);
  const locationIds = new Set(locations.map((row) => row.id));

  for (const [i, row] of locations.entries()) {
    const at = `[${i}]`;
    if (!LOCATION_KINDS.has(String(row.kind))) reject('LOCATIONS', `${at}.kind`, '地点类型非法');
    if (typeof row.region === 'string' && !regions.has(row.region))
      reject('LOCATIONS', `${at}.region`, `州不存在：${String(row.region)}`);
    if (!LOCATION_ART.test(String(row.art)))
      reject('LOCATIONS', `${at}.art`, 'art 必须使用 front_place_* / front_kind_* 稳定命名');
    // 类型兜底图必须与地点类型同名，否则缺图会回落到另一个类型的画面上。
    if (String(row.art).startsWith('front_kind_') && row.art !== `front_kind_${String(row.kind)}`)
      reject('LOCATIONS', `${at}.art`, '类型兜底图与 kind 不一致');
    const actions = asArray(row.actions);
    if (!actions.length) reject('LOCATIONS', `${at}.actions`, '地点至少需要一个动作入口');
    const keys = new Set<string>();
    for (const action of actions) {
      const key = String(action.id);
      if (!key || keys.has(key)) reject('LOCATIONS', `${at}.actions.${key}`, '动作 id 为空或重复');
      keys.add(key);
      if (!LOCATION_ACTION_KINDS.has(String(action.kind)))
        reject('LOCATIONS', `${at}.actions.${key}`, '动作类型非法');
      if (typeof action.label !== 'string' || !action.label.trim())
        reject('LOCATIONS', `${at}.actions.${key}`, '动作文案为空');
    }
  }

  const pairs = new Set<string>();
  for (const [i, row] of routes.entries()) {
    const at = `[${i}]`;
    const from = String(row.from);
    const to = String(row.to);
    if (!locationIds.has(from)) reject('ROUTES', `${at}.from`, `地点不存在：${from}`);
    if (!locationIds.has(to)) reject('ROUTES', `${at}.to`, `地点不存在：${to}`);
    if (from === to) reject('ROUTES', `${at}.to`, '路线不能自连');
    const pair = [from, to].sort().join('|');
    if (pairs.has(pair)) reject('ROUTES', `${at}.id`, `路线重复：${pair}`);
    pairs.add(pair);
    if (!Number.isInteger(row.days) || Number(row.days) <= 0)
      reject('ROUTES', `${at}.days`, '行程天数必须为正整数');
    const realm = row.needRealm;
    if (!Number.isInteger(realm) || Number(realm) < 0 || Number(realm) >= realms.length)
      reject('ROUTES', `${at}.needRealm`, '建议境界序号不存在');
  }

  // TRIB_LAYERS（F20）：劫层是叠加在天劫上的加码，trib 必须指向既有天劫、rank 连续。
  const tribLayers = asArray(content.TRIB_LAYERS);
  if (tribLayers.length) {
    const tribIds = new Set(asArray(content.TRIBULATION).map((row) => row.id));
    const ranksByTrib = new Map<string, number[]>();
    for (const [i, row] of tribLayers.entries()) {
      const at = `[${i}]`;
      const trib = String(row.trib);
      if (!tribIds.has(trib)) reject('TRIB_LAYERS', `${at}.trib`, `天劫不存在：${trib}`);
      const rank = Number(row.rank);
      if (!Number.isInteger(rank) || rank < 1 || rank > 3) {
        reject('TRIB_LAYERS', `${at}.rank`, '劫层 rank 必须为 1~3');
      }
      const failMul = Number(row.failMul);
      if (!(failMul > 0 && failMul <= 0.5)) {
        reject('TRIB_LAYERS', `${at}.failMul`, '额外修为扣除必须落在 (0, 0.5]');
      }
      if (!ranksByTrib.has(trib)) ranksByTrib.set(trib, []);
      ranksByTrib.get(trib)!.push(rank);
    }
    for (const [trib, ranks] of ranksByTrib) {
      ranks.sort((a, b) => a - b);
      for (const [i, rank] of ranks.entries()) {
        if (rank !== i + 1) {
          reject('TRIB_LAYERS', trib, `劫层 rank 必须从 1 连续，实际 ${JSON.stringify(ranks)}`);
        }
      }
    }
  }

  // NPC_EXT（F8）：新 26 条人物。立绘键必须与 id 同构，且**不得与 NPC_POOL 相交**——
  // 两表都进关系面板，id 撞了会让 `doNpc('meet')` 随机到错的人。
  const npcExt = asArray(content.NPC_EXT);
  if (npcExt.length) {
    const legacyNpcIds = new Set(asArray(content.NPC_POOL).map((row) => row.id));
    const seenNpcNames = new Set<string>();
    for (const [i, row] of npcExt.entries()) {
      const at = `[${i}]`;
      const id = String(row.id);
      if (!/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(id))
        reject('NPC_EXT', `${at}.id`, `id 必须为 ASCII lower_snake：${id}`);
      if (legacyNpcIds.has(id)) reject('NPC_EXT', `${at}.id`, `与 NPC_POOL 冲突：${id}`);
      if (seenNpcNames.has(String(row.name))) reject('NPC_EXT', `${at}.name`, '名称重复');
      seenNpcNames.add(String(row.name));
      if (!locationIds.has(String(row.location)))
        reject('NPC_EXT', `${at}.location`, `地点不存在：${row.location}`);
      if (!regions.has(String(row.region)))
        reject('NPC_EXT', `${at}.region`, `州不存在：${row.region}`);
      if (row.art !== `front_npc_${id}`)
        reject('NPC_EXT', `${at}.art`, `立绘键必须为 front_npc_${id}：${row.art}`);
    }
  }

  // EVENT_THEMES（F14）：主题必须落在前端能解析的八主题内，且每个源事件都要有归属。
  const themes = asArray(content.EVENT_THEMES);
  if (!themes.length) return;
  const eventSourceIds: Record<string, Set<unknown>> = {
    EVENTS: new Set(asArray(content.EVENTS).map((row) => row.id)),
    ENCOUNTERS: new Set(asArray(content.ENCOUNTERS).map((row) => row.id)),
  };
  const seen = new Set<string>();
  for (const [i, row] of themes.entries()) {
    const at = `[${i}]`;
    const table = String(row.table);
    if (!Object.hasOwn(eventSourceIds, table)) {
      reject('EVENT_THEMES', `${at}.table`, `主题来源表非法：${table}`);
      continue;
    }
    const id = String(row.sourceId);
    const known = eventSourceIds[table]!;
    if (!known.has(id)) {
      reject('EVENT_THEMES', `${at}.sourceId`, `${table} 中不存在：${id}`);
    }
    if (!EVENT_THEME_KINDS.has(String(row.theme))) {
      reject('EVENT_THEMES', `${at}.theme`, `主题非法：${String(row.theme)}`);
    }
    const pair = `${table}:${id}`;
    if (seen.has(pair)) reject('EVENT_THEMES', `${at}.sourceId`, `重复登记：${pair}`);
    seen.add(pair);
    if (row.art !== undefined && !/^front_event_[a-z0-9_]+$/.test(String(row.art))) {
      reject('EVENT_THEMES', `${at}.art`, `显式插画必须是 front_event_*：${String(row.art)}`);
    }
  }
  for (const [table, ids] of Object.entries(eventSourceIds) as [string, Set<unknown>][]) {
    for (const id of ids) {
      if (!seen.has(`${table}:${String(id)}`))
        reject('EVENT_THEMES', table, `${String(id)} 缺主题登记`);
    }
  }
}

/* ---------- 汇总 ---------- */
export function validateContent(content: Readonly<Record<string, unknown>> = CONTENT): {
  issues: Issue[];
  stats: ContentStats;
} {
  const dict = content as Dict;
  const issues: Issue[] = [];
  let records = 0;
  let textChars = 0;

  for (const value of Object.values(dict)) {
    records += countRecords(value);
    walkStrings(value, (s) => {
      textChars += s.length;
    });
  }

  checkSchema(dict, issues);
  checkIdentities(dict, issues);
  checkNumbers(dict, issues);
  checkCombatCaps(dict, issues);
  checkFoeBase(dict, issues);
  checkDungeons(dict, issues);
  checkRefs(dict, issues);
  checkPlanB(dict, issues);
  checkWorldExt(dict, issues);

  return { issues, stats: { tables: Object.keys(dict).length, records, textChars } };
}
