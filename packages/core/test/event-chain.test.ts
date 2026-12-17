import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdWorldAction,
  eventChainView,
  migrateState,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

const options = { content: CONTENT, now: () => 0 };

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'chain' },
  );
}

const view = (state: GameState): Record<string, unknown> =>
  toLegacyView(state) as Record<string, unknown>;

function run(state: GameState, args: unknown[]) {
  return apply(state, cmdWorldAction, { name: 'do_chain', args }, options);
}

const chainOf = (state: GameState): Record<string, unknown> =>
  (view(state).flags as Record<string, unknown>).eventChain as Record<string, unknown>;

describe('Feat-5B · 多幕事件链', () => {
  it('引子 → 追踪 → 斗法逐幕推进；第一幕扣灵石，未到幕末不可抉择', () => {
    const start = fresh({ stones: 100 });
    expect(eventChainView(view(start), CONTENT)?.active).toBe(false);

    const one = run(start, ['start', 'qingfu']).state;
    expect(chainOf(one).step).toBe(1);
    expect(eventChainView(view(one), CONTENT)?.active).toBe(true);

    const two = run(one, ['advance']).state;
    expect(chainOf(two).step).toBe(2);
    expect(Number(view(two).stones)).toBe(50);

    const three = run(two, ['advance']).state;
    expect(chainOf(three).step).toBe(3);
    expect(() => run(three, ['choose', 'return'])).toThrow(/尚未走到收束/);
  });

  it('第三幕开真实斗法，战斗挂在 chain 来源上', () => {
    let state = fresh({ stones: 100 });
    state = run(state, ['start', 'qingfu']).state;
    state = run(state, ['advance']).state;
    state = run(state, ['advance']).state;
    const fighting = run(state, ['fight']).state;
    const combat = (fighting.domains.combat as Record<string, unknown>).combat as Record<
      string,
      unknown
    >;
    expect((combat.origin as Record<string, unknown>).kind).toBe('chain');
    expect((combat.foe as Record<string, unknown>).name).toBe('青蚨妖');
    expect(fighting.meta.phase).toBe('combat');
  });

  it('第四幕抉择结算：还钱加功德、写 done 并清空当前链', () => {
    const state = fresh({
      merit: 0,
      flags: { eventChain: { id: 'qingfu', step: 4, startedAt: 1 } },
    });
    const result = run(state, ['choose', 'return']).state;
    expect(Number(view(result).merit)).toBe(20);
    const flags = view(result).flags as Record<string, unknown>;
    expect(flags.eventChain).toBeUndefined();
    expect(flags.eventChainDone).toContain('qingfu');
    const next = eventChainView(view(result), CONTENT);
    expect(next?.id).not.toBe('qingfu');
    expect(next?.done).toBe(false);
  });

  it('幕间与断线文案全部取自内容表', () => {
    const row = (CONTENT.EVENT_CHAINS as Record<string, unknown>[])[0] as {
      steps: { logText?: string }[];
      abandonText?: string;
    };
    let state = fresh({ stones: 100 });
    state = run(state, ['start', 'qingfu']).state;
    state = run(state, ['advance']).state;
    state = run(state, ['advance']).state;
    const actTwo = String(row.steps[1]?.logText ?? '');
    expect(actTwo.length).toBeGreaterThan(0);
    const logs = (view(state).log as Record<string, unknown>[]) ?? [];
    expect(logs.some((entry) => String(entry.txt ?? '').includes(actTwo))).toBe(true);

    const abandoned = run(state, ['abandon']).state;
    const after = (view(abandoned).log as Record<string, unknown>[]) ?? [];
    expect(
      after.some((entry) => String(entry.txt ?? '').includes(String(row.abandonText ?? ''))),
    ).toBe(true);
  });

  it('多条链时显示未了结的一条，进行中的链优先', () => {
    const rows = CONTENT.EVENT_CHAINS as Record<string, unknown>[];
    const second = { ...rows[0], id: 'second', title: '第二桩' };
    const content = { ...CONTENT, EVENT_CHAINS: [rows[0], second] };

    const next = eventChainView({ flags: { eventChainDone: ['qingfu'] } }, content);
    expect(next?.id).toBe('second');
    expect(next?.done).toBe(false);

    const active = eventChainView(
      { flags: { eventChain: { id: 'second', step: 2, startedAt: 3 } } },
      content,
    );
    expect(active?.id).toBe('second');
    expect(active?.active).toBe(true);
    expect(active?.step).toBe(2);
  });
});
