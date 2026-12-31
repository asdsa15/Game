import { describe, expect, it } from 'vitest';
import type { CombatState } from '../src/state/combat.ts';
import { decideCombatStep } from '../src/rules/combat-policy.ts';

function baseCombat(overrides: Partial<CombatState> = {}): CombatState {
  return {
    phase: 'player',
    clock: 10,
    playerNextAt: 10,
    foeNextAt: 14,
    intentQueue: [
      {
        id: 'heavy_burst',
        srcId: 'heavy',
        at: 14,
        type: 'burst',
        name: '重击·释放',
        tell: '重击将至',
        interruptible: false,
        mul: 1.5,
        hits: 1,
      },
    ],
    effects: { me: [], foe: [] },
    actions: [
      {
        id: 'base:attack',
        source: 'base',
        sub: 'attack',
        arg: null,
        label: '普攻',
        ready: true,
        cost: { ticks: 3, mp: 0 },
        recovery: 1,
      },
      {
        id: 'base:defend',
        source: 'base',
        sub: 'defend',
        arg: null,
        label: '防御',
        ready: true,
        cost: { ticks: 2, mp: 0 },
        recovery: 0,
      },
      {
        id: 'base:observe',
        source: 'base',
        sub: 'observe',
        arg: null,
        label: '观察',
        ready: true,
        cost: { ticks: 2, mp: 0 },
        recovery: 0,
      },
      {
        id: 'base:cast',
        source: 'dao',
        sub: 'cast',
        arg: null,
        label: '道基功法',
        ready: true,
        cost: { ticks: 4, mp: 30 },
        recovery: 2,
      },
      {
        id: 'pill:heal',
        source: 'pill',
        sub: 'pill',
        arg: 'heal',
        label: '回春丹',
        ready: true,
        cost: { ticks: 4, mp: 0 },
        recovery: 2,
      },
      {
        id: 'base:flee',
        source: 'base',
        sub: 'flee',
        arg: null,
        label: '遁走',
        ready: true,
        cost: { ticks: 6, mp: 0 },
        recovery: 0,
      },
    ],
    ...overrides,
  } as CombatState;
}

const fullVitals = { hp: 100, hpMax: 100, mp: 80, mpMax: 100 };

describe('大改版 B3/B4 · 只读自动斗法策略', () => {
  it('恢复与敌方阶段返回强制等待（recovery / enemy），与手动主动等待区分', () => {
    const recovery = decideCombatStep(
      baseCombat({ phase: 'cast', clock: 3, playerNextAt: 4 }),
      fullVitals,
      { mode: 'manual', autoSkipForcedWait: true },
    );
    expect(recovery.kind).toBe('wait');
    expect(recovery.waitKind).toBe('recovery');

    const enemy = decideCombatStep(
      baseCombat({ phase: 'enemy', clock: 10, playerNextAt: 10 }),
      fullVitals,
      { mode: 'auto' },
    );
    expect(enemy.kind).toBe('wait');
    expect(enemy.waitKind).toBe('enemy');
  });

  it('已立守势面对重击时返回 hold（持守待击）', () => {
    const hold = decideCombatStep(
      baseCombat({ effects: { me: [{ id: 'd', type: 'defending' }], foe: [] } }),
      fullVitals,
      { mode: 'auto', preset: 'steady' },
    );
    expect(hold.kind).toBe('wait');
    expect(hold.waitKind).toBe('hold');
  });

  it('半自动在重击前首次暂停并去重', () => {
    const combat = baseCombat();
    const before = structuredClone(combat);
    const first = decideCombatStep(combat, fullVitals, { mode: 'semi', preset: 'steady' }, []);
    expect(first.kind).toBe('pause');
    expect(first.pauseCode).toBe('key_threat');
    expect(first.threatKey).toBe('heavy_burst:14:burst');
    expect(first.recommendations?.length).toBeGreaterThan(0);
    // 严格只读：不修改输入快照
    expect(combat).toEqual(before);

    const resumed = decideCombatStep(
      combat,
      fullVitals,
      { mode: 'semi', preset: 'steady' },
      [first.threatKey!],
    );
    expect(resumed.kind).toBe('action');
    expect(resumed.action?.sub).toBe('defend');
  });

  it('稳守与抢攻在重击余 4 拍时给出不同合法选择', () => {
    const combat = baseCombat();
    const steady = decideCombatStep(combat, fullVitals, { mode: 'auto', preset: 'steady' });
    const rush = decideCombatStep(combat, fullVitals, { mode: 'auto', preset: 'rush' });
    expect(steady.action?.sub).toBe('defend');
    expect(rush.action?.sub).toBe('cast');
  });

  it('触及气血底线或超出步数上限立即暂停', () => {
    const low = decideCombatStep(baseCombat(), { hp: 30, hpMax: 100, mp: 80, mpMax: 100 }, {
      mode: 'auto',
      hpStopRatio: 0.35,
    });
    expect(low.kind).toBe('pause');
    expect(low.pauseCode).toBe('low_hp');

    const capped = decideCombatStep(baseCombat(), fullVitals, { mode: 'auto', maxSteps: 10 }, [], 10);
    expect(capped.kind).toBe('pause');
    expect(capped.pauseCode).toBe('limit');
  });

  it('绝不自动使用未授权丹药、符箓或逃跑', () => {
    const onlyForbidden = baseCombat({
      actions: [
        {
          id: 'pill:heal',
          source: 'pill',
          sub: 'pill',
          arg: 'heal',
          label: '回春丹',
          ready: true,
          cost: { ticks: 4, mp: 0 },
          recovery: 2,
        },
        {
          id: 'base:flee',
          source: 'base',
          sub: 'flee',
          arg: null,
          label: '遁走',
          ready: true,
          cost: { ticks: 6, mp: 0 },
          recovery: 0,
        },
      ],
    });
    const decision = decideCombatStep(onlyForbidden, fullVitals, {
      mode: 'auto',
      allowConsumables: false,
    });
    expect(decision.kind).toBe('pause');
    expect(decision.pauseCode).toBe('no_safe_action');
  });
});
