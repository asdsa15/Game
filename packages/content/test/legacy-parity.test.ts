import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_MANIFEST } from '../src/index.ts';
import legacyManifest from '../tables/manifest.json' with { type: 'json' };
import dungeonBase from '../tables/dungeons.json' with { type: 'json' };
import realmOverlay from '../plan-b/overlay/realm.json' with { type: 'json' };
import socialOverlay from '../plan-b/overlay/social.json' with { type: 'json' };
import metaOverlay from '../plan-b/overlay/meta.json' with { type: 'json' };
import itemsOverlay from '../plan-b/overlay/items.json' with { type: 'json' };
import dungeonsOverlay from '../plan-b/overlay/dungeons.json' with { type: 'json' };

const NEW_TABLES = [
  'DAOTRACE_CAP',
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
  'DISASTER',
  'DUNGEONS',
  'DUNGEON_REWARDS',
  'DUNGEON_ROOMS',
  'TITLES',
  'CODEX',
  'SPIRITS',
  'SPIRITS_TEXTS',
  'SPIRIT_COMBOS',
  'SKILL_ALLOWLIST',
  'CAVE',
  'COMBAT_CAPS',
  'FOE_BASE',
  'SKILL_USES',
  'LOCATIONS',
  'NPC_EXT',
  'ROUTES',
  'TRIALS',
  'EVENT_THEMES',
  'QUESTS',
  'TRIB_LAYERS',
].sort();

/**
 * 旧版对照：把 `wxcs3-data.js` 在 vm 里重新跑一遍，逐表深比对。
 *
 * 这是 P1a 的验收线（方案 §9 写的是"文本总量差 <1%"），这里做得更狠：
 * **逐表 deepEqual**。文本差 1% 允许丢 900 字——一句判词、一段诗，
 * 丢了玩家不会报错，只会觉得"这里怎么没味道了"。所以不给自己留这个口子。
 *
 * 等 P6 旧版下线，这个测试改成对签入的 fixture 快照比对。
 */
function loadLegacy(): Record<string, unknown> {
  const manifest = JSON.parse(
    fs.readFileSync(new URL('../../../tools/legacy-manifest.json', import.meta.url), 'utf8'),
  ) as { core: Array<{ file: string; role: string }> };
  const dataFile = manifest.core.find((item) => item.role === 'data')!.file;
  const path = fileURLToPath(new URL('../../../' + dataFile, import.meta.url));
  const code = fs.readFileSync(path, 'utf8');
  const sandbox: Record<string, unknown> = {
    window: {},
    console,
    Math,
    Object,
    Array,
    JSON,
    String,
    Number,
    Boolean,
    Date,
    RegExp,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: dataFile, timeout: 20_000 });
  const data = (sandbox.window as { WXCS3_DATA?: Record<string, unknown> }).WXCS3_DATA;
  assert.ok(data, 'wxcs3-data.js 没有导出 WXCS3_DATA');
  return data;
}

describe('与旧版 wxcs3-data.js 的逐表对照', () => {
  const legacy = loadLegacy();

  it('旧版表名完整保留，仅新增秘境、方案 B 与道途上限表', () => {
    expect(Object.keys(legacy).sort()).toEqual(
      Object.keys(CONTENT)
        .filter((name) => !NEW_TABLES.includes(name))
        .sort(),
    );
    expect(
      Object.keys(CONTENT)
        .filter((name) => !(name in legacy))
        .sort(),
    ).toEqual(NEW_TABLES);
    expect(CONTENT_MANIFEST.legacyDigest).toBe(legacyManifest.digest);
  });

  it('每张旧表保持 deepEqual，仅精确豁免 NPC_POOL[].pref/art 与末尾追加结局', () => {
    for (const [name, value] of Object.entries(legacy)) {
      const expected = JSON.parse(JSON.stringify(value)) as unknown;
      if (name === 'NPC_POOL') {
        const expectedRows = expected as Record<string, unknown>[];
        const actual = (CONTENT[name] as Record<string, unknown>[]).map((row, index) => {
          assert.deepEqual(
            Object.keys(row).filter((key) => !['pref', 'art'].includes(key)),
            Object.keys(expectedRows[index]!),
          );
          const { pref, art, ...oldFields } = row;
          assert.ok(['zheng', 'mo', 'none'].includes(String(pref)));
          assert.equal(art, `npc_${String(row.id)}`);
          return oldFields;
        });
        assert.deepEqual(actual, expected, `表 ${name} 除 pref/art 外与旧版不一致`);
      } else if (['SHOP', 'MATERIAL_EXT', 'PILL_EXT'].includes(name)) {
        const added = ['unit', 'bundle', 'buyback'];
        const actual = (CONTENT[name] as Record<string, unknown>[]).map((row) =>
          Object.fromEntries(Object.entries(row).filter(([key]) => !added.includes(key))),
        );
        assert.deepEqual(actual, expected, `表 ${name} 除物品 overlay 字段外与旧版不一致`);
      } else if (name === 'ENDINGS') {
        const expectedRows = expected as Record<string, unknown>[];
        const actual = CONTENT[name] as Record<string, unknown>[];
        assert.deepEqual(actual.slice(0, expectedRows.length), expectedRows);
        assert.deepEqual(actual.slice(expectedRows.length), metaOverlay.ENDINGS);
        assert.deepEqual(
          actual.slice(expectedRows.length).map((row) => row.id),
          ['zhengjue', 'mojue', 'xieju', 'shenjun', 'shenge'],
        );
      } else {
        assert.deepEqual(CONTENT[name], expected, `表 ${name} 与旧版不一致`);
      }
    }
  });

  it('overlay 值与真源逐字一致且未扩大白名单', () => {
    assert.deepEqual(CONTENT.DAOTRACE_CAP, realmOverlay.DAOTRACE_CAP);
    const actualNpcPatches = (CONTENT.NPC_POOL as { id: string; pref: string; art: string }[]).map(
      ({ id, pref, art }) => ({ id, pref, art }),
    );
    assert.deepEqual(actualNpcPatches, socialOverlay.NPC_POOL);
    for (const group of [itemsOverlay, dungeonsOverlay]) {
      for (const [table, patches] of Object.entries(group)) {
        const fields = Object.keys(patches[0]!).filter((key) => key !== 'id');
        const actual = (CONTENT[table] as Record<string, unknown>[]).map((row) =>
          Object.fromEntries([['id', row.id], ...fields.map((key) => [key, row[key]])]),
        );
        assert.deepEqual(actual, patches, `${table} overlay 与真源不一致`);
      }
    }
    expect(CONTENT).not.toHaveProperty('realm');
    expect(CONTENT).not.toHaveProperty('social');
  });

  it('秘境三表除 v1.1 overlay 字段外保持原产物逐字一致', () => {
    const added = ['cond', 'lock', 'steps', 'picks'];
    for (const table of ['DUNGEONS', 'DUNGEON_ROOMS', 'DUNGEON_REWARDS'] as const) {
      const actual = (CONTENT[table] as Record<string, unknown>[]).map((row) =>
        Object.fromEntries(Object.entries(row).filter(([key]) => !added.includes(key))),
      );
      assert.deepEqual(actual, dungeonBase[table], `秘境表 ${table} 旧字段被改写`);
    }
  });

  it('文本总量与旧版一致（逐字相同，不是差 1% 以内）', () => {
    let legacyChars = 0;
    const walk = (v: unknown): void => {
      if (typeof v === 'string') legacyChars += v.length;
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(legacy);
    expect(CONTENT_MANIFEST.legacyDigest).toBe(legacyManifest.digest);
    expect(legacyManifest.textChars).toBe(legacyChars);
  });
});
