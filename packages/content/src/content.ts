import { DUNGEON_TABLES, DUNGEON_TABLE_NAMES } from './tables.dungeon.generated.ts';
import {
  PLAN_B_OVERLAYS,
  PLAN_B_OVERLAY_TABLE_NAMES,
  PLAN_B_PATCH_TABLE_NAMES,
  PLAN_B_TABLE_NAMES,
  PLAN_B_TABLES,
} from './tables.plan-b.generated.ts';
import { TABLE_GROUPS, TABLE_NAMES } from './tables.generated.ts';
import {
  WORLD_EXT_MANIFEST,
  WORLD_EXT_TABLE_NAMES,
  WORLD_EXT_TABLES,
} from './tables.world-ext.generated.ts';

/**
 * 内容总表。
 *
 * 旧版把 116 张表写在 `wxcs3-data.js` 的一个对象里，谁都能改、改完没人验。
 * 现在：数据是 JSON（逐表可 diff），类型是签入的快照（改类型必须改快照），
 * 语义由 `validate.ts` 逐条查（id 唯一、引用存在、价格非负）。
 * 秘境三表由内容包生成器独立登记，方案 B 八表与 overlay 再由独立生成器叠加。
 * 旧提取 JSON 不被方案 B 改写；合并顺序稳定为 116 → 3 → overlay → 8 → world-ext。
 * world-ext 只追加新表（地点 / 路线…），不 overlay 旧表。
 *
 * `CONTENT` 在加载时深冻结：规则层只许读。要改内容，改表、重新生成，不要运行时打补丁。
 */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

export type TableName =
  | (typeof TABLE_NAMES)[number]
  | (typeof DUNGEON_TABLE_NAMES)[number]
  | (typeof PLAN_B_TABLE_NAMES)[number]
  | (typeof PLAN_B_OVERLAY_TABLE_NAMES)[number]
  | (typeof PLAN_B_PATCH_TABLE_NAMES)[number]
  | (typeof WORLD_EXT_TABLE_NAMES)[number];

const merged: Record<string, unknown> = {};
for (const group of [...Object.values(TABLE_GROUPS), DUNGEON_TABLES]) {
  for (const [table, data] of Object.entries(group as Record<string, unknown>)) {
    merged[table] = data;
  }
}

// overlay 只扩展白名单字段；旧 realm/social/items/dungeons JSON 仍由各自生成器独立维护。
for (const table of PLAN_B_PATCH_TABLE_NAMES) {
  const overlay = (
    ['SHOP', 'MATERIAL_EXT', 'PILL_EXT'].includes(table)
      ? PLAN_B_OVERLAYS.items
      : PLAN_B_OVERLAYS.dungeons
  ) as Record<string, { id: string }[]>;
  const patches = overlay[table];
  if (!patches) throw new Error(`内容 overlay 表不存在：${table}`);
  const patchById = new Map(patches.map((row) => [row.id, row]));
  merged[table] = (merged[table] as Record<string, unknown>[]).map((row) => ({
    ...row,
    ...patchById.get(String(row.id)),
  }));
}
Object.assign(merged, PLAN_B_OVERLAYS.realm);
const legacyNpcs = merged.NPC_POOL as Record<string, unknown>[];
const npcPatchById = new Map(
  (PLAN_B_OVERLAYS.social.NPC_POOL as { id: string; pref: string; art: string }[]).map((row) => [
    row.id,
    row,
  ]),
);
merged.NPC_POOL = legacyNpcs.map((npc) => {
  const patch = npcPatchById.get(String(npc.id));
  return { ...npc, pref: patch?.pref, art: patch?.art };
});
merged.ENDINGS = [
  ...(merged.ENDINGS as Record<string, unknown>[]),
  ...PLAN_B_OVERLAYS.meta.ENDINGS,
];
Object.assign(merged, PLAN_B_TABLES);
// 世界扩展层：只追加新表，不改写旧表（生成器已断言表名不冲突）。
Object.assign(merged, WORLD_EXT_TABLES);

export const CONTENT: Readonly<Record<string, unknown>> = deepFreeze(merged);
export const CONTENT_MANIFEST = WORLD_EXT_MANIFEST;
export const CONTENT_VERSION: string = WORLD_EXT_MANIFEST.contentVersion;
export const CONTENT_DIGEST: string = WORLD_EXT_MANIFEST.digest;
export const CONTENT_TABLE_NAMES: readonly string[] = [
  ...TABLE_NAMES,
  ...DUNGEON_TABLE_NAMES,
  ...PLAN_B_OVERLAY_TABLE_NAMES,
  ...PLAN_B_TABLE_NAMES,
  ...WORLD_EXT_TABLE_NAMES,
].sort();

/** 取一张表并断言它存在——比 `CONTENT.X as T` 好，错表名会立刻炸而不是 undefined。 */
export function table<T = unknown>(name: string): T {
  const value = CONTENT[name];
  if (value === undefined) throw new Error(`内容表不存在：${name}`);
  return value as T;
}
