import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { apply, cmdWorldAction, migrateState, toLegacyView, type GameState } from '../src/index.ts';

const options = { content: CONTENT, now: () => 0 };

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, options);
}

const shenBase = {
  cultivation: 'shen',
  pillar: 0,
  xianghuo: 5000,
  followers: 100,
  xRealm: 3,
  xiuwei: 0,
  body: 'plain',
};

describe('W5-1 化香为气', () => {
  it('神道可化香火为修为，按柱位系数折算', () => {
    const result = run(fresh({ ...shenBase }), 'do_xiangqi', ['100']);
    const view = toLegacyView(result.state);
    expect(Number(view.xianghuo)).toBe(4900);
    // 一柱 coeff 0.6：100 × 0.6 = 60 修为
    expect(Number(view.xiuwei)).toBe(60);
    expect(Number(view.xiangExchangeMonth)).toBe(100);
  });

  it('先天道体香火之化 ×1.5，月限额度不变', () => {
    const dao = run(fresh({ ...shenBase, body: 'dao' }), 'do_xiangqi', ['100']);
    expect(Number(toLegacyView(dao.state).xiuwei)).toBe(90);
    const plain = run(fresh({ ...shenBase, body: 'plain' }), 'do_xiangqi', ['100']);
    expect(Number(toLegacyView(plain.state).xiuwei)).toBe(60);
  });

  it('仙道之身不可化香为气；月限用尽后拒绝', () => {
    expect(() => run(fresh({ ...shenBase, cultivation: 'xian' }), 'do_xiangqi', ['10'])).toThrow();
    const capped = fresh({ ...shenBase, xiangExchangeMonth: 999999 });
    const result = run(capped, 'do_xiangqi', ['10']);
    expect(Number(toLegacyView(result.state).xianghuo)).toBe(5000);
    expect(result.events.some((event) => event.type === 'log')).toBe(true);
  });
});
describe('W5-2 柱位折抵口径', () => {
  it('神道门槛里出现柱位折抵行，且标明三关不可免', async () => {
    const { breakGate } = await import('../src/rules/break.ts');
    const state = fresh({ ...shenBase, pillar: 1, xianghuo: 3000 });
    const gate = breakGate({
      s: state,
      c: CONTENT,
      rng: { next: () => 0.5 },
      emit: () => undefined,
    } as never);
    const row = gate.rows.find((item) => item.id === 'pillar');
    expect(row).toBeDefined();
    expect(row?.ok).toBe(true);
    expect(String(row?.hint)).toContain('三关不可免');
  });
});
