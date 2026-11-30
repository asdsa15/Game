import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdCreate,
  cmdWorldAction,
  createGame,
  migrateState,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}
function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}
function createWithFruit(
  daoFruit: Record<string, unknown>,
  cultivation: 'xian' | 'shen' | 'both' = 'xian',
) {
  const state = createGame({ seed: 'fruit', contentVersion: CONTENT_VERSION, now: 0 });
  state.domains.encounter = { daoFruit };
  return apply(state, cmdCreate, { cultivation }, { content: CONTENT, now: () => 0 });
}

describe('P3b 百世道果域', () => {
  it('按本世最突出行为结道果并带上具体信息', () => {
    const craft = run(
      fresh({
        pages: 1,
        tally: { craft: 10 },
        learnedRecipes: [],
        learnedArts: [],
        craft: { dan: 0, qi: 0, fu: 0, zhen: 0 },
      }),
      'do_legacy',
      ['treasure'],
    );
    expect(toLegacyView(craft.state).daoFruit).toMatchObject({
      kind: 'craft',
      label: '丹火余温',
      applied: false,
    });
    const blood = run(
      fresh({ pages: 1, karma: 40, tally: { kill: 2 }, npcs: {}, bloodDebt: 0 }),
      'do_legacy',
      ['treasure'],
    );
    expect(toLegacyView(blood.state).daoFruit).toMatchObject({ kind: 'blood', karma: 4 });
  });

  it('四艺道果在创角时兑现配方且只兑现一次', () => {
    const result = createWithFruit({
      kind: 'craft',
      label: '丹火余温',
      recipe: 'dan_huichun',
      applied: false,
    });
    const view = toLegacyView(result.state);
    expect(view.learnedRecipes).toContain('dan_huichun');
    expect((view.daoFruit as Record<string, unknown>).applied).toBe(true);
    const again = createWithFruit({
      kind: 'craft',
      label: '丹火余温',
      recipe: 'dan_huichun',
      applied: true,
    });
    expect(toLegacyView(again.state).learnedRecipes).not.toContain('dan_huichun');
  });

  it('旧部道果提高故人初始好感并留下旧信', () => {
    const result = createWithFruit({
      kind: 'school',
      npcId: 'guqingxuan',
      npcName: '顾清玄',
      schoolName: '青庐',
      applied: false,
    });
    const view = toLegacyView(result.state);
    expect(
      (view.npcs as Record<string, { fav: number; oldBond: boolean }>).guqingxuan,
    ).toMatchObject({ fav: 35, oldBond: true });
    expect(view.oldLetter).toMatchObject({ id: 'guqingxuan', from: '青庐' });
  });

  it('旧庙道果只对神道给予信众与每月香火责任', () => {
    const shen = createWithFruit(
      { kind: 'shen', templeName: '旧庙', merit: 3, applied: false },
      'shen',
    );
    const shenView = toLegacyView(shen.state);
    expect(shenView.followers).toBe(160);
    expect(shenView.xianghuo).toBe(60);
    expect(shenView.daoFruit).toMatchObject({ temple: true });
    const xian = createWithFruit(
      { kind: 'shen', templeName: '旧庙', merit: 3, applied: false },
      'xian',
    );
    expect(toLegacyView(xian.state).followers).toBe(100);
    expect(toLegacyView(xian.state).daoFruit).toMatchObject({ temple: false });
  });

  it('无功道果不加组织负担，只扩展命格候选', () => {
    const result = createWithFruit({ kind: 'free', label: '无牵无挂', applied: false });
    const view = toLegacyView(result.state);
    expect(view.npcs).toEqual({});
    expect(view.stones).toBe(200);
    expect(view.daoFruit).toMatchObject({ kind: 'free', applied: true });
  });
});
