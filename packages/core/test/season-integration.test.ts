import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdStartCombat,
  cmdWorldAction,
  makeRng,
  migrateState,
  requireCombat,
  toLegacyView,
  type CmdCtx,
  type GameState,
} from '../src/index.ts';
import { monthlyHeal, monthXiuwei } from '../src/rules/cultivate.ts';
import { settleWin } from '../src/rules/combat-effects.ts';

function fresh(overrides: Record<string, unknown> = {}, seed = 42): GameState {
  const state = migrateState(
    { ...(fixture.state as Record<string, unknown>), fate: null, ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: String(seed) },
  );
  state.meta.rngState = seed >>> 0;
  state.meta.rngDraws = 0;
  return state;
}

function run(state: GameState, name: string, args: unknown[] = [], content = CONTENT) {
  // 本文件校验既有季节系数对战斗边界/收益的影响，不涉及内容抽取；
  // 关闭 contentDraw，避免 B0 接水的奇遇抽取额外消耗一次 RNG、挪动 roll 边界。
  return apply(
    state,
    cmdWorldAction,
    { name, args },
    { content, now: () => 0, contentDraw: false },
  );
}

function inCtx<R>(state: GameState, fn: (ctx: CmdCtx) => R): R {
  let value!: R;
  apply(
    state,
    (ctx) => {
      value = fn(ctx);
    },
    undefined,
    { content: CONTENT, now: () => 0 },
  );
  return value;
}

describe('G5 季节规则集成', () => {
  it('夏季月疗伤提高 10%', () => {
    const spring = inCtx(fresh({ month: 3, hp: 50, hpMax: 1000 }), (ctx) => monthlyHeal(ctx));
    const summer = inCtx(fresh({ month: 6, hp: 50, hpMax: 1000 }), (ctx) => monthlyHeal(ctx));
    expect(summer / spring).toBeCloseTo(1.1, 1);
  });

  it('冬季闭关修为提高 5%，非闭关不变', () => {
    const autumn = inCtx(fresh({ month: 9, meditate: true }), (ctx) => monthXiuwei(ctx));
    const winter = inCtx(fresh({ month: 12, meditate: true }), (ctx) => monthXiuwei(ctx));
    expect(winter / autumn).toBeCloseTo(1.05, 8);
    const normalAutumn = inCtx(fresh({ month: 9, meditate: false }), (ctx) => monthXiuwei(ctx));
    const normalWinter = inCtx(fresh({ month: 12, meditate: false }), (ctx) => monthXiuwei(ctx));
    expect(normalWinter).toBe(normalAutumn);
  });

  it('春季实际材料购入价降低 5%', () => {
    const material = (CONTENT.SHOP as Record<string, unknown>[]).find((row) => row.cat === 'mat')!;
    const price = Number(material.price);
    const spring = run(fresh({ month: 1, stones: 10000 }), 'do_buy', [String(material.id)]);
    const summer = run(fresh({ month: 4, stones: 10000 }), 'do_buy', [String(material.id)]);
    expect(toLegacyView(summer.state).stones).toBe(10000 - price);
    expect(toLegacyView(spring.state).stones).toBe(10000 - Math.round(price * 0.95));
  });

  it('春季采集稀有掉落率提高 5%', () => {
    let seed = 1;
    for (; seed < 10000; seed++) {
      const rng = makeRng(seed);
      const count = 2 + Math.floor(rng.next() * 2);
      for (let i = 0; i < count; i++) rng.next();
      const roll = rng.next();
      if (roll >= 0.1 && roll < 0.105) break;
    }
    const content = {
      ...CONTENT,
      REGIONS: [],
      GATHER_SPOTS: [{ id: 'spot', name: '药圃', drops: ['a', 'b'] }],
    };
    const spring = run(
      fresh({ month: 1, xRealm: 0, lingqi: 0 }, seed),
      'do_gather',
      ['spot', '1'],
      content,
    );
    const summer = run(
      fresh({ month: 4, xRealm: 0, lingqi: 0 }, seed),
      'do_gather',
      ['spot', '1'],
      content,
    );
    expect(Number((toLegacyView(spring.state).bagMat as Record<string, number>).b)).toBe(
      Number((toLegacyView(summer.state).bagMat as Record<string, number>).b) + 1,
    );
  });

  it('秋冬季实际遇敌边界按系数变化', () => {
    let seed = 1;
    for (; seed < 10000; seed++) {
      if (1 + Math.floor(makeRng(seed).next() * 100) === 82) break;
    }
    const autumn = run(fresh({ month: 9 }, seed), 'do_xing', ['wild']);
    const winter = run(fresh({ month: 10 }, seed), 'do_xing', ['wild']);
    expect(autumn.state.meta.phase).toBe('combat');
    expect(winter.state.meta.phase).toBe('play');
  });

  it('秋季战斗灵石掉落提高 5%', () => {
    const started = apply(fresh({ month: 9, stones: 0 }), cmdStartCombat, undefined, {
      content: CONTENT,
    }).state;
    const autumn = fresh({ month: 9, stones: 0 });
    autumn.domains.combat = structuredClone(started.domains.combat);
    autumn.meta.phase = 'combat';
    const winter = structuredClone(autumn);
    winter.meta.month = 10;
    const settle = (state: GameState) =>
      inCtx(state, (ctx) => {
        const combat = requireCombat(ctx.s);
        combat.foe!.rank = 0;
        combat.foe!.power = 10;
        settleWin(ctx, combat);
        return Number(toLegacyView(ctx.s).stones);
      });
    expect(settle(autumn)).toBe(105);
    expect(settle(winter)).toBe(100);
  });
});
