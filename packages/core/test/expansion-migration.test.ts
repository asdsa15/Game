import { describe, expect, it } from 'vitest';
import { CONTENT } from '@wendao/content';
import {
  apply,
  caveOf,
  codexOf,
  cmdCreate,
  createGame,
  CULTIVATE_DEFAULTS,
  daotraceOf,
  migrateState,
  spiritsOf,
  titlesOf,
  type GameState,
} from '../src/index.ts';

function v3(domains: Record<string, unknown>): GameState {
  const state = createGame({ seed: 'v3', contentVersion: '0.2.0', now: 0 });
  return {
    meta: { ...state.meta, stateVersion: 3, year: 400 },
    domains: { encounter: {}, cultivate: structuredClone(CULTIVATE_DEFAULTS), ...domains },
  };
}

function migrate(state: GameState): GameState {
  return migrateState(state, { contentVersion: '0.2.0', savedAt: 0, from: 'v3', seed: 'v3' });
}

describe('v3 → v4 扩展迁移', () => {
  it('新局创角初始化全部扩展域与十年地灾倒计时', () => {
    const fresh = createGame({ seed: 'new', contentVersion: '0.3.0', now: 0 });
    const state = apply(fresh, cmdCreate, undefined, { content: CONTENT }).state;
    expect(state.meta.stateVersion).toBe(5);
    expect(titlesOf(state)).toEqual({ owned: [], worn: null });
    expect(daotraceOf(state).traces).toEqual({});
    expect(codexOf(state).seen).toEqual({});
    expect(spiritsOf(state).owned).toEqual({});
    expect(caveOf(state).disaster).toEqual({ dueYear: 397, warned: false, activeId: null });
  });

  it('补齐五个扩展域与称号默认值，不删除旧域', () => {
    const state = migrate(v3({ economy: { stones: 9 }, legacy: { custom: 1 } }));
    expect(state.meta.stateVersion).toBe(5);
    expect(titlesOf(state)).toEqual({ owned: [], worn: null });
    expect(daotraceOf(state).traces).toEqual({});
    expect(codexOf(state).seen).toEqual({});
    expect(spiritsOf(state).owned).toEqual({});
    expect(state.domains.economy).toMatchObject({ stones: 9 });
    expect(state.domains.legacy).toMatchObject({ custom: 1 });
  });

  it('从现有道脉推导主修，副修与冷却为空', () => {
    const state = migrate(
      v3({ cultivate: { ...structuredClone(CULTIVATE_DEFAULTS), daotong: 'fire' } }),
    );
    expect(daotraceOf(state)).toMatchObject({ main: 'fire', sub: null, mainReadyTurn: 0 });
  });

  it('当前持有物写入图鉴 seen，已消耗旧物品仍可由旧档字段保留', () => {
    const state = migrate(
      v3({
        economy: { bag: { pillHp: 2 }, bagMat: { lanyouCao: 1 }, arts: ['old_art'] },
        legacy: { books: ['old_book'] },
      }),
    );
    expect(codexOf(state).seen).toMatchObject({
      pillHp: 2,
      lanyouCao: 1,
      old_art: 1,
      old_book: 1,
    });
  });

  it('单只主战兽迁移为灵虫，bond 转 xp 并标记出战', () => {
    const state = migrate(
      v3({
        encounter: {
          barn: [{ id: 'old_beast', name: '旧兽', bond: 37 }],
          warBeast: 0,
          beastBond: 37,
        },
      }),
    );
    expect(spiritsOf(state)).toMatchObject({
      owned: {
        old_beast: { count: 1, hunger: 0, refined: false, equipped: true, xp: 37 },
      },
      natalOwned: null,
    });
    expect(state.domains.beasts).toMatchObject({ barn: [{ id: 'old_beast', bond: 37 }] });
  });

  it('多只战兽仅所选出战，旧键完整保留', () => {
    const state = migrate(
      v3({
        encounter: {
          barn: [
            { id: 'beast_a', bond: 10 },
            { id: 'beast_b', bond: 20 },
          ],
          warBeast: 1,
        },
      }),
    );
    expect(spiritsOf(state).owned).toMatchObject({
      beast_a: { equipped: false, xp: 10 },
      beast_b: { equipped: true, xp: 20 },
    });
    expect(state.domains.beasts).toHaveProperty('barn');
    expect(state.domains.beasts).toHaveProperty('warBeast', 1);
  });

  it('v4→v5：legacyCreate 打标，灵兽七键迁入 beasts 域', () => {
    const state = migrate(v3({ encounter: { barn: [{ id: 'b1', bond: 5 }], warBeast: 0 } }));
    expect(state.meta.stateVersion).toBe(5);
    expect(state.domains.beasts).toMatchObject({
      barn: [{ id: 'b1', bond: 5 }],
      warBeast: 0,
      beastPower: 1,
      beastOfficer: false,
      yaoshou: false,
    });
    expect(state.domains.encounter).not.toHaveProperty('barn');
    expect(state.domains.meta).toMatchObject({ legacyCreate: true });
  });

  it('无战兽旧档得到空灵虫域且不报错', () => {
    const state = migrate(v3({ encounter: { barn: [], warBeast: 0 } }));
    expect(spiritsOf(state)).toEqual({ owned: {}, natalOwned: null });
  });

  it('旧仙窍设施保留并补经营字段，地灾默认十年后', () => {
    const state = migrate(v3({ economy: { cave: { facilities: { field: 2 } } } }));
    expect(caveOf(state)).toMatchObject({
      grade: 0,
      foundation: 0,
      plants: {},
      facilities: { field: 2 },
      disaster: { dueYear: 410, warned: false },
    });
    expect(state.domains.economy).toHaveProperty('cave.facilities.field', 2);
  });

  it('缺少仙窍域时按当前年份给出十年地灾默认值', () => {
    const state = createGame({ seed: 'cave', contentVersion: '0.3.0', now: 0 });
    state.meta.year = 500;
    expect(caveOf(state).disaster).toEqual({ dueYear: 510, warned: false, activeId: null });
  });

  it('已存在的扩展字段不被默认值覆盖', () => {
    const state = migrate(
      v3({
        daotrace: {
          traces: { fire: 50 },
          main: 'fire',
          sub: 'water',
          mainReadyTurn: 12,
          subReadyTurn: 8,
        },
        codex: { seen: { pillHp: 3 } },
        spirits: { owned: {}, natalOwned: 'sp_fire' },
        meta: { titles: { owned: ['t_old'], worn: 't_old' } },
        cave: { grade: 2, foundation: 100, disaster: { dueYear: 420, warned: true } },
      }),
    );
    expect(daotraceOf(state).traces.fire).toBe(50);
    expect(codexOf(state).seen.pillHp).toBe(3);
    expect(spiritsOf(state).natalOwned).toBe('sp_fire');
    expect(titlesOf(state).owned).toEqual(['t_old']);
    expect(caveOf(state)).toMatchObject({ grade: 2, disaster: { dueYear: 420, warned: true } });
  });
});
