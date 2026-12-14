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

const orderOf = (state: GameState): Record<string, unknown> =>
  (toLegacyView(state).miaoUp as Record<string, unknown>)?.order as Record<string, unknown>;

const orderState = (order: Record<string, unknown>): Record<string, unknown> => ({
  miaoUp: { box: 0, order },
});

describe('W5-4 神廷位阶', () => {
  it('表结构：5 阶 + 4 司 + 5 差事', () => {
    const rows = CONTENT.SHEN_ORDER as Record<string, unknown>[];
    const kind = (name: string) => rows.filter((row) => row.kind === name);
    expect(kind('rank')).toHaveLength(5);
    expect(kind('office')).toHaveLength(4);
    expect(kind('task')).toHaveLength(5);
  });

  it('神道之身方可在神廷录名，功德香火不足则拒', () => {
    const low = run(fresh({ cultivation: 'shen', merit: 10, xianghuo: 100 }), 'do_shenord', [
      'join',
    ]);
    expect(orderOf(low.state)).toBeUndefined();
    const ok = run(fresh({ cultivation: 'shen', merit: 60, xianghuo: 300 }), 'do_shenord', [
      'join',
    ]);
    expect(Number(orderOf(ok.state).rank)).toBe(1);
    const xian = run(fresh({ cultivation: 'xian', merit: 60, xianghuo: 300 }), 'do_shenord', [
      'join',
    ]);
    expect(orderOf(xian.state)).toBeUndefined();
  });

  it('升迁按功德/香火逐项提示，不只报一句不足', () => {
    const state = fresh({ ...orderState({ rank: 1 }), merit: 60, xianghuo: 300 });
    const result = run(state, 'do_shenord', ['up']);
    const text = result.events
      .filter((event) => event.type === 'log' || event.type === 'notice')
      .map((event) => String(event.text ?? ''))
      .join('\n');
    expect(text).toContain('功德');
    expect(text).toContain('香火');
    expect(Number(orderOf(result.state).rank)).toBe(1);
  });

  it('司职需庙祝以上，择定不改；职守每月一次', () => {
    const low = run(fresh({ ...orderState({ rank: 1 }) }), 'do_shenord', ['office', 'xiang']);
    expect(String(orderOf(low.state).office ?? '')).toBe('');
    const ok = run(fresh({ ...orderState({ rank: 2 }) }), 'do_shenord', ['office', 'xiang']);
    expect(orderOf(ok.state).office).toBe('xiang');
    const again = run(ok.state, 'do_shenord', ['office', 'dao']);
    expect(orderOf(again.state).office).toBe('xiang');
    const duty = run(
      fresh({ ...orderState({ rank: 2 }), merit: 100, xianghuo: 1000 }),
      'do_shenord',
      ['duty'],
    );
    expect(Number(orderOf(duty.state).dutyTurn)).toBeGreaterThanOrEqual(0);
    expect(Number(toLegacyView(duty.state).merit)).toBe(108);
  });

  it('月结发香火配额；职守未领记欠', async () => {
    const { settleShenOrderMonth } = await import('../src/rules/shenorder.ts');
    const settle = (state: GameState): GameState => {
      settleShenOrderMonth({
        s: state,
        c: CONTENT,
        rng: { next: () => 0.5 },
        emit: () => undefined,
      } as never);
      return state;
    };
    const paid = settle(fresh({ ...orderState({ rank: 2 }), xianghuo: 1000 }));
    expect(Number(toLegacyView(paid).xianghuo)).toBe(1025);
    expect(Number(orderOf(paid).arrears)).toBe(1);
    const onDuty = settle(
      fresh({ ...orderState({ rank: 2, dutyTurn: 1 }), xianghuo: 1000, turn: 1 }),
    );
    expect(Number(orderOf(onDuty).arrears)).toBe(0);
  });

  it('司香降低本命淬炼材料', () => {
    const state = fresh({
      ...orderState({ rank: 2, office: 'xiang' }),
      benming: { form: 'sword', tier: 2, temper: 0 },
      bagMat: { tieMu: 5 },
    });
    const result = run(state, 'do_bmtemper');
    expect(Number((toLegacyView(result.state).bagMat as Record<string, number>).tieMu)).toBe(4);
  });
});

describe('W5-3 愿债月结', () => {
  const loadFn = async () => (await import('../src/rules/world.ts')).settleVowMonth;

  function settleAt(
    fn: (ctx: never) => void,
    state: GameState,
    month: number,
  ): Record<string, unknown> {
    (state.meta as unknown as Record<string, unknown>).month = month;
    fn({ s: state, c: CONTENT, rng: { next: () => 0.5 }, emit: () => undefined } as never);
    return toLegacyView(state) as Record<string, unknown>;
  }

  it('未还愿债：怨念涨、虔诚降、欠缴入账，满季生息', async () => {
    const fn = await loadFn();
    const view = settleAt(fn, fresh({ vowDebt: 2, resentment: 0, piety: 1.2, arrears: 0 }), 3);
    expect(Number(view.resentment)).toBe(1);
    expect(Number(view.piety)).toBeCloseTo(1.18, 5);
    expect(Number(view.arrears)).toBe(1);
    expect(Number(view.vowDebt)).toBe(3);
  });

  it('无愿债不结算；司录逢双月整月宽限，奇数月照罚', async () => {
    const fn = await loadFn();
    const clear = settleAt(fn, fresh({ vowDebt: 0, resentment: 0 }), 6);
    expect(Number(clear.resentment)).toBe(0);
    const base = { vowDebt: 2, resentment: 0, piety: 1.2, arrears: 0 };
    const grace = settleAt(fn, fresh({ ...orderState({ rank: 2, office: 'lu' }), ...base }), 2);
    expect(Number(grace.resentment)).toBe(0);
    expect(Number(grace.arrears)).toBe(0);
    expect(Number(grace.vowDebt)).toBe(2);
    expect(Number(grace.piety)).toBeCloseTo(1.2, 5);
    const odd = settleAt(fn, fresh({ ...orderState({ rank: 2, office: 'lu' }), ...base }), 3);
    expect(Number(odd.arrears)).toBe(1);
    expect(Number(odd.vowDebt)).toBe(3);
  });
});
