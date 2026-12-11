import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdAdvanceXun,
  cmdWorldAction,
  migrateState,
  toLegacyView,
  type GameState,
} from '../src/index.ts';
import { settleTianjiangMonth } from '../src/rules/tianjiang.ts';

const options = { content: CONTENT, now: () => 0 };

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), cultivation: 'shen', ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function run(state: GameState, args: unknown[]) {
  return apply(state, cmdWorldAction, { name: 'do_tianjiang', args }, options);
}

const view = (state: GameState): Record<string, unknown> =>
  toLegacyView(state) as Record<string, unknown>;

/** 已敕封天将存 meta.flags.tianjiang（不新增域键，避免黄金 stateHash 漂移）。 */
const granted = (state: GameState): string[] => {
  const flags = view(state).flags as Record<string, unknown> | undefined;
  return Array.isArray(flags?.tianjiang) ? flags!.tianjiang.map(String) : [];
};

describe('W6-3 天将敕封', () => {
  it('表结构：六部天将，各有立绘、成本与月供', () => {
    const rows = CONTENT.TIANJIANG_OFFICES as Record<string, unknown>[];
    expect(rows).toHaveLength(6);
    expect(rows.map((row) => row.id)).toEqual(['cai', 'dou', 'huo', 'lei', 'shui', 'wen']);
    for (const row of rows) {
      expect(String(row.art)).toBe(`front_tianjiang_${String(row.id)}`);
      expect(Number((row.cost as Record<string, unknown>).xianghuo)).toBeGreaterThan(0);
      expect(Number((row.cost as Record<string, unknown>).merit)).toBeGreaterThan(0);
      expect(Number((row.upkeep as Record<string, unknown>).xianghuo)).toBeGreaterThan(0);
    }
  });

  it('非神道之身不可敕封；香火/功德不足逐项拒绝', () => {
    expect(() =>
      run(fresh({ cultivation: 'xian', xianghuo: 5000, merit: 500 }), ['grant', 'dou']),
    ).toThrow(/须神道之身/);
    expect(() => run(fresh({ xianghuo: 10, merit: 500 }), ['grant', 'dou'])).toThrow(/香火不足/);
    expect(() => run(fresh({ xianghuo: 5000, merit: 1 }), ['grant', 'dou'])).toThrow(/功德不足/);
    expect(() => run(fresh({ xianghuo: 5000, merit: 500 }), ['grant', 'nope'])).toThrow(
      /没有这一部天将/,
    );
  });

  it('敕封成功扣香火功德，最多三位；重复与超员拒绝，可解印', () => {
    const ok = run(fresh({ xianghuo: 5000, merit: 500 }), ['grant', 'dou']);
    expect(granted(ok.state)).toEqual(['dou']);
    expect(Number(view(ok.state).xianghuo)).toBe(5000 - 400);
    expect(Number(view(ok.state).merit)).toBe(500 - 60);

    expect(() => run(ok.state, ['grant', 'dou'])).toThrow(/已在坛前/);

    let state = ok.state;
    for (const id of ['cai', 'huo']) state = run(state, ['grant', id]).state;
    expect(granted(state)).toHaveLength(3);
    expect(() => run(state, ['grant', 'lei'])).toThrow(/坛位已满/);

    const revoked = run(state, ['revoke', 'dou']).state;
    expect(granted(revoked)).toEqual(['cai', 'huo']);
  });

  it('月结按位扣供养，香火不足者当月经不起而自归天界', () => {
    // dou 28 + shui 22；香火 800 扣完仍有余额，两位都在
    const rich = fresh({ xianghuo: 800, flags: { tianjiang: ['dou', 'shui'] } });
    settleTianjiangMonth({
      s: rich,
      c: CONTENT,
      rng: { next: () => 0.5 },
      emit: () => undefined,
    } as never);
    expect(granted(rich)).toEqual(['dou', 'shui']);
    expect(Number(view(rich).xianghuo)).toBe(800 - 50);

    // 香火 30：先供 dou(28)，余 2 不够 shui(22)，shui 自归
    const poor = fresh({ xianghuo: 30, flags: { tianjiang: ['dou', 'shui'] } });
    settleTianjiangMonth({
      s: poor,
      c: CONTENT,
      rng: { next: () => 0.5 },
      emit: () => undefined,
    } as never);
    expect(granted(poor)).toEqual(['dou']);
    expect(Number(view(poor).xianghuo)).toBe(2);
  });

  it('回归：月结真实链路（过旬→跨月）必须扣天将月供，断供者自归天界', () => {
    // 此前 settleTianjiangMonth 被 import 却从未在 settleWorldMonth 里调用，
    // 单元测试直接调用函数因而全绿，但真实游玩里天将月供从不扣除。
    const rich = fresh({ xianghuo: 800, flags: { tianjiang: ['dou', 'shui'] } });
    const advanced = apply(rich, cmdAdvanceXun, { n: 3 }, options);
    // dou 28 + shui 22 = 50；香火 800 扣完仍有余额，两位都在
    expect(granted(advanced.state)).toEqual(['dou', 'shui']);
    expect(Number(view(advanced.state).xianghuo)).toBe(800 - 50);

    // 香火 30：先供 dou(28)，余 2 不够 shui(22)，shui 当月自归天界
    const poor = fresh({ xianghuo: 30, flags: { tianjiang: ['dou', 'shui'] } });
    const broke = apply(poor, cmdAdvanceXun, { n: 3 }, options);
    expect(granted(broke.state)).toEqual(['dou']);
    expect(Number(view(broke.state).xianghuo)).toBe(2);
  });
});
