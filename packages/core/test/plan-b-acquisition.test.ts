import { describe, expect, it } from 'vitest';
import { cmdWorldAction } from '../src/commands/world/index.ts';
import { createGame } from '../src/create.ts';
import type { CmdCtx } from '../src/engine/ctx.ts';
import { makeRng } from '../src/engine/rng.ts';
import { CULTIVATE_DEFAULTS } from '../src/state/cultivate.ts';
import { DAOTRACE_DEFAULTS } from '../src/state/daotrace.ts';
import {
  DUNGEON_DEFAULTS,
  dungeonOf,
  type DungeonReward,
  type DungeonRun,
} from '../src/state/dungeon.ts';
import { spiritsOf } from '../src/state/spirits.ts';
import { codexGroupViews } from '../src/rules/codex.ts';
import { claimDungeon, chooseDungeon, grantDungeonReward } from '../src/rules/dungeon.ts';
import { applyEffect } from '../src/rules/world.ts';

const dungeon = (id: string, daotong?: string) => ({
  id,
  name: id,
  region: 'test',
  entry: 'test',
  minRealm: 0,
  entryCost: 0,
  cooldown: 0,
  desc: '',
  artKey: '',
  bossName: '',
  bossPower: 0,
  bossHp: 0,
  rooms: 2,
  ...(daotong === undefined ? {} : { daotong }),
});

const reward = (kind: string, refId: string, count = 1): DungeonReward => ({
  id: `${kind}:${refId}`,
  dungeonId: 'main',
  rank: 'A',
  kind,
  refId,
  count,
  weight: 1,
  unique: false,
});

const content = {
  DUNGEONS: [dungeon('main', 'dungeonFire'), dungeon('fallback'), dungeon('spiritDungeon')],
  DUNGEON_ROOMS: [
    {
      id: 'spirit-entry',
      dungeonId: 'spiritDungeon',
      index: 0,
      type: 'threshold',
      options: [{ key: 'step', effect: 'none', next: 1 }],
    },
    {
      id: 'spirit-reward',
      dungeonId: 'spiritDungeon',
      index: 1,
      type: 'reward',
      options: [],
      rewardPool: ['spirit-drop'],
    },
  ],
  DUNGEON_REWARDS: [
    { id: 'spirit-drop', dungeonId: 'spiritDungeon', kind: 'spirit', refId: 'spirit', count: 2 },
  ],
  CODEX: [
    {
      groupId: 'all',
      name: '初见',
      kind: 'turn',
      members: ['herb', 'spirit'],
      pointPer: 1,
      bonus: { kind: 'power', pct: 0.01 },
    },
  ],
  SPIRITS: [{ id: 'spirit', name: '测试灵虫' }],
  MATERIAL_EXT: [{ id: 'herb', name: '草药', price: 10 }],
  PILL_EXT: [{ id: 'pill', name: '丹药' }],
  TALISMANS: [{ id: 'fu', name: '符箓' }],
  GONGFA_EXT: [{ id: 'gongfa', name: '功法' }],
  DAOSHU: [{ id: 'book', name: '道书' }],
  ARTIFACT_EXT: [{ id: 'artifact', name: '法宝' }],
  ARRAY_DISKS: [{ id: 'disk', name: '阵盘' }],
  RECIPES: [{ id: 'recipe', name: '丹方' }],
};

function ctx(): CmdCtx {
  const state = createGame({ seed: 'plan-b', contentVersion: 'test', now: 0 });
  state.meta.phase = 'play';
  state.meta.started = true;
  state.domains.cultivate = { ...structuredClone(CULTIVATE_DEFAULTS), daotong: 'currentFire' };
  state.domains.encounter = structuredClone(DUNGEON_DEFAULTS);
  state.domains.daotrace = structuredClone(DAOTRACE_DEFAULTS);
  state.domains.codex = { seen: {} };
  state.domains.spirits = { owned: {}, natalOwned: null };
  return { s: state, c: content, rng: makeRng(1), emit: () => {}, now: () => 0 };
}

function active(id = 'main', extra: Partial<DungeonRun> = {}): CmdCtx {
  const value = ctx();
  value.s.domains.encounter = {
    ...structuredClone(DUNGEON_DEFAULTS),
    dungeon: {
      id,
      difficulty: 'normal',
      room: 0,
      route: [],
      flags: {},
      loot: [],
      enteredAtTurn: 0,
      seed: 'plan-b',
      pendingReward: [],
      ...extra,
    },
  };
  return value;
}

describe('方案 B 获得与图鉴', () => {
  it('首次首通优先使用副本道途，重复通关不再加道痕', () => {
    const first = active('main', { pendingReward: [reward('material', 'herb')] });
    claimDungeon(first, 0);
    expect(first.s.domains.daotrace).toMatchObject({ traces: { dungeonFire: 10 } });
    expect(dungeonOf(first.s).dungeonCleared.main).toMatchObject({ count: 1, firstClearTurn: 0 });

    const repeated = active('main', { pendingReward: [reward('material', 'herb')] });
    repeated.s.meta.turn = 12;
    repeated.s.domains.encounter = {
      ...(repeated.s.domains.encounter as Record<string, unknown>),
      dungeonCleared: { main: { count: 2, firstClearTurn: 7 } },
    };
    claimDungeon(repeated, 0);
    expect(repeated.s.domains.daotrace).toMatchObject({ traces: {} });
    expect(dungeonOf(repeated.s).dungeonCleared.main).toEqual({ count: 3, firstClearTurn: 7 });
  });

  it('副本未定义道途时首通使用当前道途', () => {
    const value = active('fallback', { pendingReward: [reward('material', 'herb')] });
    claimDungeon(value, 0);
    expect(value.s.domains.daotrace).toMatchObject({ traces: { currentFire: 10 } });
  });

  it('DUNGEON_REWARDS 的 spirit 奖励通过 acquireSpirit 入库并记图鉴', () => {
    const value = active('spiritDungeon');
    chooseDungeon(value, 'step');
    expect(dungeonOf(value.s).dungeon?.pendingReward).toEqual([
      expect.objectContaining({ kind: 'spirit', refId: 'spirit', count: 2 }),
    ]);
    claimDungeon(value, 0);
    expect(spiritsOf(value.s).owned.spirit?.count).toBe(2);
    expect(value.s.domains.codex).toMatchObject({ seen: { spirit: 2 } });
  });

  it('副本各获得类型只记一次，材料丹符按数量累计', () => {
    const cases: Array<[string, string, number, number]> = [
      ['material', 'herb', 2, 2],
      ['pill', 'pill', 3, 3],
      ['talisman', 'fu', 4, 4],
      ['relic', 'relic', 1, 1],
      ['gongfa', 'gongfa', 1, 1],
      ['book', 'book', 1, 1],
      ['artifact', 'artifact', 1, 1],
      ['disk', 'disk', 1, 1],
      ['recipe', 'recipe', 1, 1],
      ['spirit', 'spirit', 2, 2],
    ];
    for (const [kind, id, count, seen] of cases) {
      const value = ctx();
      grantDungeonReward(value, reward(kind, id, count));
      expect(value.s.domains.codex).toMatchObject({ seen: { [id]: seen } });
    }
  });

  it('唯一奖励已拥有而折价时不重复记图鉴', () => {
    const value = ctx();
    value.s.domains.encounter = {
      ...(value.s.domains.encounter as Record<string, unknown>),
      relics: ['relic'],
    };
    grantDungeonReward(value, { ...reward('relic', 'relic'), unique: true });
    expect(value.s.domains.codex).toMatchObject({ seen: {} });
  });

  it('applyEffect 补齐藏品与灵虫获得，重复效果不重复记藏品', () => {
    const value = ctx();
    const effect = {
      mat: ['herb', 2],
      gongfa: 'gongfa',
      book: 'book',
      artifact: 'artifact',
      art: 'artifact',
      disk: 'disk',
      recipe: 'recipe',
      spirit: ['spirit', 2],
    };
    applyEffect(value, effect);
    expect(value.s.domains.codex).toMatchObject({
      seen: {
        herb: 2,
        gongfa: 1,
        book: 1,
        artifact: 1,
        disk: 1,
        recipe: 1,
        spirit: 2,
      },
    });
    applyEffect(value, effect);
    expect(value.s.domains.codex).toMatchObject({
      seen: {
        herb: 4,
        gongfa: 1,
        book: 1,
        artifact: 1,
        disk: 1,
        recipe: 1,
        spirit: 4,
      },
    });
    expect(spiritsOf(value.s).owned.spirit?.count).toBe(4);
  });

  it('图鉴获得后消耗材料不会拆齐', () => {
    const value = active('main', {
      pendingReward: [reward('material', 'herb')],
      loot: [reward('spirit', 'spirit')],
    });
    claimDungeon(value, 0);
    expect(codexGroupViews(value)[0]).toMatchObject({ seen: 2, total: 2, complete: true });
    cmdWorldAction(value, { name: 'do_sellmat', args: ['herb'] });
    expect(value.s.domains.economy).toMatchObject({ bagMat: { herb: 0 } });
    expect(codexGroupViews(value)[0]).toMatchObject({ seen: 2, total: 2, complete: true });
  });
});
