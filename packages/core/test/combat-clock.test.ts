import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdCombatAction,
  cmdCombatPill,
  cmdCombatWait,
  cmdStartCombat,
  ensureCombatClock,
  makeRng,
  migrateState,
  resolveCombo,
  type CombatState,
  type GameState,
} from '../src/index.ts';
import { advanceCombatClock } from '../src/rules/combat-clock.ts';
import { settleLose, settleWin } from '../src/rules/combat-effects.ts';

const options = { content: CONTENT, now: () => 0 };

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function start(overrides: Record<string, unknown> = {}): GameState {
  return apply(fresh(overrides), cmdStartCombat, undefined, options).state;
}

function combatOf(state: GameState): CombatState {
  return (state.domains.combat as Record<string, unknown>).combat as CombatState;
}

function act(state: GameState, sub: string, arg?: unknown): GameState {
  return apply(state, cmdCombatAction, { sub, arg }, options).state;
}

function wait(state: GameState): GameState {
  return apply(state, cmdCombatWait, undefined, options).state;
}

describe('战斗上限：MAX_TICKS 时间上限', () => {
  it('时钟越过 MAX_TICKS 后必定结束战斗，不会无限拖', () => {
    // 直接构造一个已接近上限的战斗：把 clock 推到 MAX_TICKS 之上再推进。
    const state = start();
    const combat = combatOf(state);
    combat.clock = 10_000;
    ensureCombatClock(combat);
    const ctx = {
      s: state,
      c: CONTENT,
      rng: makeRng(1),
      emit: () => undefined,
      now: () => 0,
    } as never;
    const ended = advanceCombatClock(ctx, combat);
    expect(ended).toBe(false);
    // 结算后必须离开 combat 相位（胜或负都算，但不能继续挂着）
    expect(state.meta.phase).not.toBe('combat');
  });

  it('未越过上限时战斗继续', () => {
    const state = start();
    const combat = combatOf(state);
    ensureCombatClock(combat);
    combat.clock = 1;
    const ctx = {
      s: state,
      c: CONTENT,
      rng: makeRng(1),
      emit: () => undefined,
      now: () => 0,
    } as never;
    advanceCombatClock(ctx, combat);
    expect(state.meta.phase).toBe('combat');
  });
});

describe('P0 动态战术时钟', () => {
  it('开战即建立逻辑时钟与下一敌方意图', () => {
    const combat = combatOf(start());
    expect(combat).toMatchObject({
      ver: 2,
      clock: 0,
      phase: 'player',
      playerNextAt: 0,
      foeNextAt: 10,
      cooldowns: {},
      cast: null,
    });
  });

  it('玩家行动只推进自身耗时，不自动触发敌方行动', () => {
    const started = start();
    const hpBefore = (started.domains.cultivate as Record<string, unknown>).hp;
    const foeBefore = combatOf(started).foe?.hp;
    const acted = act(started, 'attack');
    const combat = combatOf(acted);

    expect(combat.clock).toBe(3);
    expect(combat.phase).toBe('cast');
    expect(combat.playerNextAt).toBe(4);
    expect(combat.round).toBe(0);
    expect(combat.foe?.hp).toBeLessThan(Number(foeBefore));
    expect((acted.domains.cultivate as Record<string, unknown>).hp).toBe(hpBefore);
  });

  it('同一敌方意图窗口内可以完成多个短动作', () => {
    let state = act(start(), 'attack');
    state = wait(state);
    expect(combatOf(state)).toMatchObject({ clock: 4, phase: 'player', round: 0 });
    state = act(state, 'attack');
    expect(combatOf(state)).toMatchObject({ clock: 7, phase: 'cast', round: 0 });
    state = wait(state);
    expect(combatOf(state)).toMatchObject({ clock: 8, phase: 'player', round: 0 });
  });

  it('同一意图窗口内两招按逻辑拍连招，round 始终不参与', () => {
    let state = apply(
      fresh({ mp: 1000, mpMax: 1000, skillsEquip: ['leiming', 'shenying'] }),
      cmdStartCombat,
      { foe: { hp: 1_000_000_000, hpMax: 1_000_000_000, power: 1_000_000_000 } },
      options,
    ).state;
    combatOf(state).position = { me: 'far', foe: 'mid' };
    const first = apply(state, cmdCombatAction, { sub: 'skill', arg: '惊雷引' }, options);
    expect(first.state.meta.phase, JSON.stringify(first.events)).toBe('combat');
    state = first.state;
    expect(combatOf(state)).toMatchObject({ clock: 4, round: 0, prevSkillAt: 0 });
    expect(combatOf(state).prevSkillRound).toBeUndefined();

    state = wait(state);
    expect(combatOf(state)).toMatchObject({ clock: 6, round: 0 });
    const result = apply(state, cmdCombatAction, { sub: 'skill', arg: '神霄御剑' }, options);
    expect(
      result.events.some(
        (event) => event.type === 'log' && event.cls === 'combo' && event.text.includes('雷落九霄'),
      ),
    ).toBe(true);
    expect(combatOf(result.state)).toMatchObject({ clock: 10, round: 0, prevSkillAt: 6 });
  });

  it('守势剑招在同一逻辑窗口生效，并要求 defending 效果仍在', () => {
    let state = apply(
      fresh({ mp: 1000, mpMax: 1000, skillsEquip: ['liuJian', 'jianqi'] }),
      cmdStartCombat,
      { foe: { hp: 1_000_000_000, hpMax: 1_000_000_000, power: 1_000_000_000 } },
      options,
    ).state;
    combatOf(state).position = { me: 'near', foe: 'mid' };
    const first = apply(state, cmdCombatAction, { sub: 'skill', arg: '流转剑罡' }, options);
    expect(first.state.meta.phase, JSON.stringify(first.events)).toBe('combat');
    state = first.state;
    expect(combatOf(state)).toMatchObject({ lastGuardAt: 0, prevSkillAt: 0 });
    expect(combatOf(state).effects?.me?.some((effect) => effect.type === 'defending')).toBe(true);

    state = wait(state);
    const result = apply(state, cmdCombatAction, { sub: 'skill', arg: '剑气纵横' }, options);
    expect(
      result.events.some(
        (event) => event.type === 'log' && event.cls === 'combo' && event.text.includes('流转不绝'),
      ),
    ).toBe(true);
    expect(combatOf(result.state)).toMatchObject({ clock: 10, round: 0, lastGuardAt: 6 });
  });

  it('赶不上敌方意图的行动不会执行或推进时钟', () => {
    let state = act(start(), 'attack');
    state = wait(state);
    state = act(state, 'attack');
    state = wait(state);
    const before = combatOf(state);
    const hpBefore = (state.domains.cultivate as Record<string, unknown>).hp;
    const blocked = act(state, 'attack');

    expect(combatOf(blocked)).toMatchObject({ clock: before.clock, phase: before.phase });
    expect((blocked.domains.cultivate as Record<string, unknown>).hp).toBe(hpBefore);
    const advanced = wait(blocked);
    expect(combatOf(advanced).round).toBe(1);
    expect(combatOf(advanced).foeNextAt).toBe(20);
  });

  it('资源不足的无效行动不推进时钟', () => {
    const state = start({ mp: 0 });
    const result = apply(state, cmdCombatAction, { sub: 'skill', arg: '焚山掌' }, options);
    expect(combatOf(result.state).clock).toBe(0);
    expect(
      result.events.some((event) => event.type === 'notice' && event.text.includes('灵力不足')),
    ).toBe(true);
  });

  it('冷却按逻辑拍恢复，暂停不会扣冷却', () => {
    const observed = act(start(), 'observe');
    expect(combatOf(observed)).toMatchObject({ clock: 2, phase: 'player' });
    expect(combatOf(observed).cooldowns?.observe).toBe(10);
    const blocked = act(observed, 'observe');
    expect(combatOf(blocked).clock).toBe(2);
    const advanced = wait(blocked);
    expect(combatOf(advanced).clock).toBe(10);
    expect(combatOf(advanced).cooldowns?.observe).toBe(10);
  });

  it('旧战斗状态在首次命令时补全 ver:2 时钟字段', () => {
    const legacy = start();
    const domain = legacy.domains.combat as Record<string, unknown>;
    const old = { ...(domain.combat as Record<string, unknown>) };
    for (const key of [
      'ver',
      'clock',
      'phase',
      'playerNextAt',
      'foeNextAt',
      'cooldowns',
      'cast',
      'queue',
      'position',
      'intentQueue',
      'effects',
    ])
      delete old[key];
    domain.combat = old;
    const acted = act(legacy, 'attack');
    expect(combatOf(acted)).toMatchObject({ ver: 2, clock: 3, phase: 'cast', foeNextAt: 10 });
  });

  it('P1 旧 round 窗口迁移到当前逻辑拍并保留连招与守势', () => {
    const legacy = {
      clock: 12,
      round: 4,
      prevSkillName: '上一招',
      prevSkillRound: 3,
      lastGuardRound: 3,
      defending: true,
      lastPillId: 'pillHp',
      lastPillRound: 3,
    } as CombatState;
    ensureCombatClock(legacy);

    expect(legacy).toMatchObject({ prevSkillAt: 12, lastGuardAt: 12, lastPillAt: 12 });
    expect(legacy.prevSkillRound).toBeUndefined();
    expect(legacy.lastGuardRound).toBeUndefined();
    expect(legacy.lastPillRound).toBeUndefined();
    expect(legacy.defending).toBeUndefined();
    expect(legacy.effects?.me?.some((effect) => effect.type === 'defending')).toBe(true);
    expect(
      resolveCombo([{ id: 'seq', prev: '上一招', cur: '本招', cond: 'seq' }], {
        name: '本招',
        kind: 'normal',
        combat: legacy,
        hpRatio: 0.8,
      })?.id,
    ).toBe('seq');
  });

  it('P0 无 clock 旧档按相对回合保留有效窗口，清理过期时间戳', () => {
    const valid = {
      round: 4,
      prevSkillName: '上一招',
      prevSkillRound: 3,
      lastGuardRound: 3,
      defending: true,
    } as CombatState;
    ensureCombatClock(valid);
    expect(valid).toMatchObject({ clock: 0, prevSkillAt: 0, lastGuardAt: 0 });

    const stale = {
      clock: 20,
      round: 4,
      prevSkillName: '上一招',
      prevSkillRound: 2,
      prevSkillAt: 3,
      lastGuardRound: 2,
      defending: true,
      lastPillId: 'pillHp',
      lastPillRound: 2,
    } as CombatState;
    ensureCombatClock(stale);
    expect(stale.prevSkillAt).toBe(3);
    expect(stale.lastGuardAt).toBeUndefined();
    expect(stale.lastPillAt).toBeUndefined();
    expect(stale.prevSkillRound).toBeUndefined();
    expect(stale.lastGuardRound).toBeUndefined();
    expect(stale.lastPillRound).toBeUndefined();
    expect(stale.effects?.me?.some((effect) => effect.type === 'defending')).toBe(true);
  });

  it('兼容丹药入口也转为耗时行动', () => {
    const started = start();
    const before = Number(
      ((started.domains.economy as Record<string, unknown>).bag as Record<string, number>).pillHp,
    );
    const used = apply(started, cmdCombatPill, { id: 'pillHp' }, options).state;
    const after = Number(
      ((used.domains.economy as Record<string, unknown>).bag as Record<string, number>).pillHp,
    );
    expect(after).toBe(before - 1);
    expect(combatOf(used)).toMatchObject({ clock: 5, phase: 'cast', round: 0 });
  });

  it('同一命令序列得到相同战斗时钟与随机结果', () => {
    const run = () => {
      let state = start();
      state = act(state, 'attack');
      state = wait(state);
      state = act(state, 'attack');
      state = wait(state);
      state = wait(state);
      return state;
    };
    expect(run()).toEqual(run());
  });

  it('过期敌方事件不能把战斗时钟拨回，下一意图从当前拍重排', () => {
    const state = start();
    const combat = combatOf(state);
    combat.clock = 12;
    combat.playerNextAt = 12;
    combat.intentQueue = [
      {
        id: 'stale-intent',
        at: 5,
        type: 'attack',
        name: '过期攻击',
        tell: '攻击将出',
        interruptible: false,
      },
    ];
    combat.foeNextAt = 5;
    const ctx = {
      s: state,
      c: CONTENT,
      rng: makeRng(state.meta.rngState),
      emit: () => undefined,
      now: () => 0,
    };

    expect(advanceCombatClock(ctx, combat)).toBe(true);
    expect(combat.clock).toBe(12);
    expect(combat.foeNextAt).toBe(22);
  });

  it('普通战斗胜利仍只推进一旬', () => {
    const state = start();
    const beforeXun = state.meta.xun;
    const ctx = {
      s: state,
      c: CONTENT,
      rng: makeRng(1),
      emit: () => undefined,
      now: () => 0,
    };

    settleWin(ctx, combatOf(state));

    expect(state.meta.phase).toBe('play');
    expect((state.domains.combat as Record<string, unknown>).combat).toBeNull();
    expect(state.meta.xun).toBe(beforeXun + 1);
  });

  it.each([
    [0, 'dying'],
    [1, 'play'],
  ] as const)('败北 seed=%s 的 %s 分支都清理战斗态', (seed, phase) => {
    const state = start();
    const ctx = {
      s: state,
      c: CONTENT,
      rng: makeRng(seed),
      emit: () => undefined,
      now: () => 0,
    };

    settleLose(ctx, combatOf(state));

    expect(state.meta.phase).toBe(phase);
    expect((state.domains.combat as Record<string, unknown>).combat).toBeNull();
  });
});
