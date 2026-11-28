import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  CONTENT,
  CONTENT_MANIFEST,
  CONTENT_TABLE_NAMES,
  TABLE_SCHEMAS,
  validateContent,
} from '../src/index.ts';

const asArray = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v : []);

describe('内容包结构', () => {
  it('119 张表，与清单一致', () => {
    expect(CONTENT_TABLE_NAMES.length).toBe(119);
    expect(Object.keys(CONTENT).length).toBe(119);
    expect(CONTENT_MANIFEST.tables).toBe(119);
    expect(CONTENT_MANIFEST.domains.dungeons).toBe(3);
  });

  it('每张表都有 schema，且表名集合与 schema 集合一致', () => {
    const schemaKeys = Object.keys(TABLE_SCHEMAS).sort();
    const contentKeys = Object.keys(CONTENT).sort();
    expect(schemaKeys).toEqual(contentKeys);
  });

  it('内容是深冻结的：规则层只能读', () => {
    expect(Object.isFrozen(CONTENT)).toBe(true);
    expect(Object.isFrozen(CONTENT.XIAN_REALMS)).toBe(true);
    const first = asArray(CONTENT.XIAN_REALMS)[0];
    expect(Object.isFrozen(first)).toBe(true);
  });

  it('清单里的计数与真实数据对得上', () => {
    const { stats } = validateContent();
    expect(stats.tables).toBe(CONTENT_MANIFEST.tables);
    expect(stats.records).toBe(CONTENT_MANIFEST.records);
    expect(stats.textChars).toBe(CONTENT_MANIFEST.textChars);
  });

  it('汇总指纹是实际 119 表内容，并保留旧版独立指纹', () => {
    const digest = createHash('sha256').update(JSON.stringify(CONTENT)).digest('hex').slice(0, 16);
    expect(CONTENT_MANIFEST.digest).toBe(digest);
    expect(CONTENT_MANIFEST.legacyDigest).toBe('ce7cca50c29007f7');
    expect(CONTENT_MANIFEST.extensionDigest).toMatch(/^[a-f0-9]{16}$/);
  });
});

describe('内容语义校验', () => {
  it('0 个 issue（类型 / id 唯一 / 数值域 / 交叉引用）', () => {
    const { issues } = validateContent();
    expect(issues.map((i) => `[${i.table}] ${i.path}: ${i.message}`)).toEqual([]);
  });

  it('品相权重和恰好为 1', () => {
    const sum = asArray(CONTENT.QUALITY).reduce((acc, q) => acc + Number(q.rate ?? 0), 0);
    expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
  });

  it('配方引用的材料全部存在（抽样验证校验器本身有效）', () => {
    const materials = new Set(asArray(CONTENT.MATERIAL_EXT).map((m) => m.id));
    for (const recipe of asArray(CONTENT.RECIPES)) {
      for (const key of Object.keys((recipe.mats as Record<string, number>) ?? {})) {
        expect(materials.has(key)).toBe(true);
      }
    }
  });

  it('校验器能抓到人为制造的坏数据（不是永远返回空）', () => {
    const broken = {
      ...CONTENT,
      QUALITY: [{ id: 'fei', rate: 0.5 }],
      RECIPES: [{ id: 'x', mats: { notARealMaterial: 1 }, out: 'nope' }],
    };
    const { issues } = validateContent(broken);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.some((i) => i.table === 'QUALITY')).toBe(true);
    expect(issues.some((i) => i.table === 'RECIPES')).toBe(true);
  });
});

describe('秘境 P0 内容契约', () => {
  it('三本秘境、16 个房间、15 条奖励，房间数符合 5/5/6', () => {
    const dungeons = asArray(CONTENT.DUNGEONS);
    const rooms = asArray(CONTENT.DUNGEON_ROOMS);
    expect(dungeons.map((row) => row.id)).toEqual(['yaowang_gu', 'jianzhong', 'guixu']);
    expect(rooms).toHaveLength(16);
    expect(asArray(CONTENT.DUNGEON_REWARDS)).toHaveLength(15);
    expect(dungeons.map((row) => asArray(row.rooms).length)).toEqual([5, 5, 6]);
  });

  it('每本都有入口、非战斗选择、普通战斗、首领与奖励房', () => {
    const rooms = asArray(CONTENT.DUNGEON_ROOMS);
    for (const dungeon of asArray(CONTENT.DUNGEONS)) {
      const owned = rooms.filter((room) => room.dungeonId === dungeon.id);
      expect(owned[0]?.type).toBe('threshold');
      expect(owned.some((room) => room.type === 'combat')).toBe(true);
      expect(owned.some((room) => room.type === 'boss')).toBe(true);
      expect(owned.some((room) => room.type === 'reward')).toBe(true);
      expect(
        owned.some((room) =>
          asArray(room.options).some(
            (option) => !['combat', 'boss'].includes(String(option.effect)),
          ),
        ),
      ).toBe(true);
    }
  });

  it('奖励均引用真实系统 ID，唯一遗物来自现有 RELICS', () => {
    const refs: Record<string, Set<unknown>> = {
      material: new Set(asArray(CONTENT.MATERIAL_EXT).map((row) => row.id)),
      pill: new Set(asArray(CONTENT.PILL_EXT).map((row) => row.id)),
      talisman: new Set(asArray(CONTENT.TALISMANS).map((row) => row.id)),
      gongfa: new Set(asArray(CONTENT.GONGFA).map((row) => row.id)),
      relic: new Set(['yaowang_lu', 'jianzhong_feng', 'guixu_jing']),
    };
    const rewards = asArray(CONTENT.DUNGEON_REWARDS);
    for (const reward of rewards) expect(refs[String(reward.kind)]?.has(reward.refId)).toBe(true);
    expect(
      rewards
        .filter((reward) => reward.kind === 'relic')
        .map((reward) => reward.refId)
        .sort(),
    ).toEqual(['guixu_jing', 'jianzhong_feng', 'yaowang_lu']);
    expect(
      rewards.filter((reward) => reward.kind === 'relic').every((reward) => reward.unique === true),
    ).toBe(true);
  });

  it('校验器能抓到秘境死链与错误奖励引用', () => {
    const rooms = asArray(CONTENT.DUNGEON_ROOMS).map((room) => ({
      ...room,
      options: asArray(room.options).map((option) => ({ ...option })),
    }));
    rooms[0]!.options = [
      { key: 'bad', label: '坏选项', note: '', effect: 'none', next: 'missing_room' },
    ];
    const rewards = asArray(CONTENT.DUNGEON_REWARDS).map((reward) => ({ ...reward }));
    rewards[0]!.refId = 'missing_reward_ref';
    const { issues } = validateContent({
      ...CONTENT,
      DUNGEON_ROOMS: rooms,
      DUNGEON_REWARDS: rewards,
    });
    expect(
      issues.some((issue) => issue.table === 'DUNGEON_ROOMS' && issue.message.includes('next')),
    ).toBe(true);
    expect(
      issues.some((issue) => issue.table === 'DUNGEON_REWARDS' && issue.path.endsWith('refId')),
    ).toBe(true);
  });
});
