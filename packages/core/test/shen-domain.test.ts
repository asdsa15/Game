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

const options = { content: CONTENT, now: () => 0 };

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), cultivation: 'shen', ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, options);
}

const domainOf = (state: GameState): Record<string, unknown> =>
  toLegacyView(state).shenDomain as Record<string, unknown>;

const inDongtian = (state: GameState): boolean => Boolean(toLegacyView(state).inDongtian);

const rank = (value: number) => ({ miaoUp: { order: { rank: value } } });

describe('W7-1 神域进出节点', () => {
  it('准入逐项拒绝：未立神道 / 位阶不足 / 香火不足 / 尚在洞天', () => {
    expect(() => run(fresh({ cultivation: 'xian', xianghuo: 900 }), 'do_shenenter')).toThrow(
      /未立神道/,
    );
    expect(() => run(fresh({ ...rank(1), xianghuo: 900 }), 'do_shenenter')).toThrow(/位阶不足/);
    expect(() => run(fresh({ ...rank(3), xianghuo: 100 }), 'do_shenenter')).toThrow(/香火不足/);
    expect(() =>
      run(fresh({ ...rank(3), xianghuo: 900, inDongtian: true }), 'do_shenenter'),
    ).toThrow(/尚在洞天/);
  });

  it('过门扣香火并落域，重复进入被拒', () => {
    const entered = run(fresh({ ...rank(3), xianghuo: 500 }), 'do_shenenter');
    expect(toLegacyView(entered.state).xianghuo).toBe(450);
    expect(domainOf(entered.state).inDomain).toBe(true);
    expect(
      entered.events.some((event) => event.type === 'log' && String(event.text).includes('神域门')),
    ).toBe(true);
    expect(() => run(entered.state, 'do_shenenter')).toThrow(/已在神域/);
  });

  it('神域与洞天互斥：在域内过天门被拒，退出后可进', () => {
    const logs = (result: { events: Array<Record<string, unknown>> }): string =>
      result.events
        .filter((event) => event.type === 'log')
        .map((event) => String(event.text ?? ''))
        .join('\n');
    // 先按正途受箓（do_lu），确保天门准入条件只差「不在神域」这一项。
    const withLu = run(fresh({ ...rank(3), xianghuo: 900 }), 'do_lu', ['明霜松岭']);
    const entered = run(withLu.state, 'do_shenenter');
    const blocked = run(entered.state, 'do_gate', ['natural']);
    expect(logs(blocked)).not.toContain('入洞天');

    const out = run(entered.state, 'do_shenexit');
    expect(domainOf(out.state).inDomain).toBe(false);
    expect(logs(out)).toContain('踏出神域门');
    const gate = run(out.state, 'do_gate', ['natural']);
    expect(logs(gate)).toContain('入洞天');
  });

  it('不在神域时退域被拒', () => {
    expect(() => run(fresh({ ...rank(3), xianghuo: 500 }), 'do_shenexit')).toThrow(/本不在神域/);
  });

  it('争位三试：不在域/位阶不足/试资不足被拒，过关后香火照扣、胜负自洽', () => {
    expect(() => run(fresh({ ...rank(5), xianghuo: 5000 }), 'do_shenclaim')).toThrow(/身在神域/);

    const lowRank = run(fresh({ ...rank(4), xianghuo: 5000 }), 'do_shenenter').state;
    expect(() => run(lowRank, 'do_shenclaim')).toThrow(/位阶不足/);

    const poor = run(fresh({ ...rank(5), xianghuo: 200 }), 'do_shenenter').state;
    expect(() => run(poor, 'do_shenclaim')).toThrow(/试资不足/);

    const entered = run(fresh({ ...rank(5), xianghuo: 5000 }), 'do_shenenter').state;
    const claimed = run(entered, 'do_shenclaim');
    const state = domainOf(claimed.state);
    expect(['won', 'lost']).toContain(String(state.claim));
    expect(Number(state.months)).toBe(0);
    // 过门 50 + 试资 1000，失败再扣反扑 500，故一定少于 4950。
    expect(Number(toLegacyView(claimed.state).xianghuo)).toBeLessThan(4950);
  });

  it('守位满十年且香火未断：法相归位走 shenjun，未满仍走法相线', () => {
    const ready = fresh({
      cultivation: 'shen',
      xianghuo: 5000,
      merit: 300,
      shenDomain: { inDomain: false, months: 120, claim: 'won', struck: 0, ready: true },
    });
    const finished = run(ready, 'do_zhenjun');
    expect(toLegacyView(finished.state).endingId).toBe('shenjun');
    expect(finished.state.meta.phase).toBe('over');

    const young = fresh({
      cultivation: 'shen',
      xianghuo: 5000,
      merit: 300,
      shenDomain: { inDomain: false, months: 12, claim: 'won', struck: 0, ready: false },
    });
    expect(toLegacyView(run(young, 'do_zhenjun').state).endingId).toBe('shizun');
  });

  it('域内月结计守位月数，未争位不扣守位供奉', () => {
    const entered = run(fresh({ ...rank(3), xianghuo: 900 }), 'do_shenenter');
    const after = apply(
      entered.state,
      cmdAdvanceXun,
      { n: 9 },
      { content: CONTENT, now: () => 0 },
    ).state;
    expect(Number(domainOf(after).months)).toBeGreaterThan(0);
    // 未争位（claim 空）不扣 holdCost：香火只受既有月供收入影响，不减 120/月。
    expect(Number(domainOf(after).struck)).toBe(0);
  });
});