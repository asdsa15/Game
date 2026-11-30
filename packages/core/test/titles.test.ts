import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdWorldAction,
  cmdSetFlag,
  hashState,
  migrateState,
  requireCultivate,
  titlesOf,
  toLegacyView,
  type CmdCtx,
  type GameState,
} from '../src/index.ts';
import { aggregateBonuses } from '../src/rules/bonus.ts';
import { computePower } from '../src/rules/combat-model.ts';
import { recalcCaps, syncLifeBonus } from '../src/rules/cultivate.ts';
import { refreshTitles } from '../src/rules/titles.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function inCtx<R>(
  state: GameState,
  content: Readonly<Record<string, unknown>>,
  fn: (ctx: CmdCtx) => R,
): R {
  let value!: R;
  apply(
    state,
    (ctx) => {
      value = fn(ctx);
    },
    undefined,
    { content, now: () => 0 },
  );
  return value;
}

const conditions = [
  { id: 't_ach', cond: { type: 'achieve', ref: 'dao_start', n: 1 } },
  { id: 't_fate', cond: { type: 'fate', ref: 'fuxin' } },
  { id: 't_end', cond: { type: 'ending', ref: 'shizun' } },
  { id: 't_realm', cond: { type: 'realm', n: 3 } },
  { id: 't_craft', cond: { type: 'craft', ref: 'dan', n: 100 } },
  { id: 't_fame', cond: { type: 'fame', n: 1000 } },
  { id: 't_kill', cond: { type: 'kill', n: 10 } },
  { id: 't_age', cond: { type: 'age', n: 150 } },
].map((row) => ({ ...row, name: row.id, desc: '' }));

describe('G6 称号规则', () => {
  it('八类条件均可自动授予', () => {
    const state = fresh({
      ach: { dao_start: 1 },
      fate: { id: 'fuxin' },
      endingId: 'shizun',
      xRealm: 3,
      craft: { dan: 100 },
      fame: 1000,
      tally: { kill: 10 },
      age: 150,
    });
    const result = apply(
      state,
      cmdSetFlag,
      { key: 'title-check' },
      { content: { TITLES: conditions }, now: () => 0 },
    );
    expect(titlesOf(result.state).owned).toEqual(conditions.map((row) => row.id));
    expect(result.events.filter((event) => event.type === 'notice')).toHaveLength(8);
  });

  it('重复结算去重且不覆盖旧称号', () => {
    const content = { TITLES: conditions };
    const state = fresh({ ach: { dao_start: 1 }, age: 150 });
    const once = apply(state, cmdSetFlag, { key: 'title-check' }, { content }).state;
    const twice = apply(once, cmdSetFlag, { key: 'title-check-2' }, { content }).state;
    expect(titlesOf(twice).owned).toEqual(['t_ach', 't_age']);
    expect(inCtx(twice, content, refreshTitles)).toEqual([]);
  });

  it('兼容内容流的 condition/target/value 与 bonus.value', () => {
    const state = fresh({ ach: { dao_start: 1 }, lifeMax: 200 });
    const granted = apply(state, cmdSetFlag, { key: 'title-check' }, { content: CONTENT }).state;
    expect(titlesOf(granted).owned).toContain('title_first_breath');
    const worn = apply(
      granted,
      cmdWorldAction,
      {
        name: 'do_title_wear',
        args: ['title_first_breath'],
      },
      { content: CONTENT },
    ).state;
    expect(requireCultivate(worn).lifeMax).toBe(220);
  });

  it('缺失 TITLES 表安全返回且不创建称号域', () => {
    const state = fresh();
    delete state.domains.meta;
    const result = apply(state, () => {}, undefined, { content: {}, now: () => 0 }).state;
    expect(result.domains.meta).toBeUndefined();
  });

  it('佩戴校验归属并保持单佩戴', () => {
    const content = {
      TITLES: [
        { id: 'a', name: '甲', desc: '', cond: { type: 'age', n: 0 } },
        { id: 'b', name: '乙', desc: '', cond: { type: 'age', n: 0 } },
      ],
    };
    const state = fresh({ titles: { owned: ['a', 'b'], worn: 'a' } });
    const result = apply(
      state,
      cmdWorldAction,
      { name: 'do_title_wear', args: ['b'] },
      { content },
    );
    expect(titlesOf(result.state)).toEqual({ owned: ['a', 'b'], worn: 'b' });
    expect(() =>
      apply(state, cmdWorldAction, { name: 'do_title_wear', args: ['missing'] }, { content }),
    ).toThrow();
  });

  it('life_max 影响寿元且切换称号可逆', () => {
    const content = {
      TITLES: [
        {
          id: 'life',
          name: '寿者',
          desc: '',
          cond: { type: 'age', n: 0 },
          bonus: { kind: 'life_max', pct: 0.03 },
        },
        {
          id: 'power',
          name: '勇者',
          desc: '',
          cond: { type: 'age', n: 0 },
          bonus: { kind: 'power', pct: 0.1 },
        },
      ],
    };
    const state = fresh({ lifeMax: 200, titles: { owned: ['life', 'power'], worn: null } });
    const life = apply(
      state,
      cmdWorldAction,
      { name: 'do_title_wear', args: ['life'] },
      { content },
    ).state;
    expect(requireCultivate(life).lifeMax).toBe(206);
    const power = apply(
      life,
      cmdWorldAction,
      { name: 'do_title_wear', args: ['power'] },
      { content },
    ).state;
    expect(requireCultivate(power).lifeMax).toBe(200);
  });

  it('syncLifeBonus 保留称号寿元，recalcCaps 不重复叠加', () => {
    const content = {
      ...CONTENT,
      TITLES: [
        {
          id: 'life',
          name: '寿者',
          desc: '',
          cond: { type: 'age', n: 0 },
          bonus: { kind: 'life_max', pct: 0.03 },
        },
      ],
    };
    const state = fresh({
      lifeMax: 206,
      gongfa: ['guixi'],
      daogong: 'guixi',
      titles: { owned: ['life'], worn: 'life' },
    });
    inCtx(state, content, (ctx) => {
      syncLifeBonus(ctx);
      recalcCaps(ctx, true);
    });
    const next = apply(
      state,
      (ctx) => {
        syncLifeBonus(ctx);
        recalcCaps(ctx, true);
      },
      undefined,
      { content },
    ).state;
    expect(requireCultivate(next).lifeMax).toBe(216);
  });

  it('power 增益进入战力且预留 tianyi 聚合键', () => {
    const content = {
      ...CONTENT,
      TITLES: [
        {
          id: 'power',
          name: '战力',
          desc: '',
          cond: { type: 'age', n: 0 },
          bonus: { kind: 'power', pct: 0.2 },
        },
      ],
    };
    const plain = fresh({ titles: { owned: ['power'], worn: null } });
    const worn = fresh({ titles: { owned: ['power'], worn: 'power' } });
    const base = inCtx(plain, content, computePower);
    expect(inCtx(worn, content, computePower)).toBe(Math.round(base * 1.2));
    expect(inCtx(worn, content, aggregateBonuses).tianyi).toEqual({ pct: 0, flat: 0 });
  });

  it('craft_speed 同时接入炼制进度与品相路径', () => {
    const content = {
      ...CONTENT,
      TITLES: [
        {
          id: 'craft',
          name: '丹心',
          desc: '',
          cond: { type: 'age', n: 0 },
          bonus: { kind: 'craft_speed', ref: 'dan', pct: 1 },
        },
      ],
      RECIPES: [
        { id: 'test_dan', kind: 'dan', mats: { herb: 1 }, out: 'pillHp', need: 1, base: 1 },
      ],
    };
    const state = fresh({
      titles: { owned: ['craft'], worn: 'craft' },
      craft: { dan: 0 },
      craftLv: { dan: 1 },
      bagMat: { herb: 1 },
      bag: {},
      xun: 0,
    });
    const result = apply(
      state,
      cmdWorldAction,
      { name: 'do_craftgo', args: ['test_dan'] },
      { content },
    );
    const view = toLegacyView(result.state);
    expect(view.craft).toMatchObject({ dan: 16 });
    expect(view.craftedQ).toMatchObject({ pillHp: [{ q: 'shang', n: 1 }] });
  });

  it('失败佩戴不破坏原快照', () => {
    const content = { TITLES: [{ id: 'a', name: '甲', desc: '', cond: { type: 'age', n: 0 } }] };
    const state = fresh({ titles: { owned: [], worn: null } });
    const before = hashState(state);
    expect(() =>
      apply(state, cmdWorldAction, { name: 'do_title_wear', args: ['a'] }, { content }),
    ).toThrow();
    expect(hashState(state)).toBe(before);
  });
});
