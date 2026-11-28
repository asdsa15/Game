import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdCombatAction,
  cmdCombatWait,
  cmdStartCombat,
  ensureCombatClock,
  makeRng,
  migrateState,
  tickCombatEffects,
  toLegacyView,
  type CombatActionInstance,
  type CombatState,
  type GameState,
  type IntentState,
} from '../src/index.ts';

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

function actionsOf(state: GameState): CombatActionInstance[] {
  return combatOf(state).actions as CombatActionInstance[];
}

function action(state: GameState, sub: string, arg?: string): CombatActionInstance {
  const found = actionsOf(state).find(
    (item) => item.sub === sub && (item.arg ?? undefined) === arg,
  );
  expect(found, `${sub}:${arg ?? ''} 应存在行动实例`).toBeDefined();
  return found as CombatActionInstance;
}

function act(state: GameState, sub: string, arg?: unknown): GameState {
  return apply(state, cmdCombatAction, { sub, arg }, options).state;
}

function wait(state: GameState): GameState {
  return apply(state, cmdCombatWait, undefined, options).state;
}

function setIntents(state: GameState, intents: IntentState[]): GameState {
  const combat = combatOf(state);
  combat.intentQueue = intents;
  combat.foeNextAt = intents[0]?.at ?? null;
  return state;
}

describe('P2 意图时间轴与距离', () => {
  it('敌方按意图拍推进，蓄力后自动衔接释放', () => {
    const charge: IntentState = {
      id: 'charge',
      srcId: 'charge',
      at: 10,
      type: 'charge',
      name: '聚煞',
      tell: '黑气汇聚，下一拍重击',
      interruptible: true,
      mul: 1.6,
    };
    const burst: IntentState = {
      id: 'burst',
      srcId: 'charge',
      at: 14,
      type: 'burst',
      name: '聚煞·释放',
      tell: '重击落下',
      interruptible: false,
      mul: 1.6,
    };
    const guard: IntentState = {
      id: 'guard',
      srcId: 'guard',
      at: 20,
      type: 'guard',
      name: '收势',
      tell: '护住周身',
      interruptible: false,
      v: 0.35,
    };
    let state = setIntents(start(), [charge, burst, guard]);
    const hpBefore = Number(toLegacyView(state).hp);

    state = wait(state);
    expect(combatOf(state).round).toBe(1);
    expect(combatOf(state).foeNextAt).toBe(14);
    expect(combatOf(state).intentQueue?.map((item) => item.type)).toEqual(['burst', 'guard']);
    expect(Number(toLegacyView(state).hp)).toBe(hpBefore);

    state = wait(state);
    expect(combatOf(state).round).toBe(2);
    expect(combatOf(state).foeNextAt).toBe(20);
    expect(Number(toLegacyView(state).hp)).toBeLessThan(hpBefore);
  });

  it('符箓打断蓄力，移除释放拍并延后下一意图', () => {
    const charge: IntentState = {
      id: 'charge',
      srcId: 'charge',
      at: 10,
      type: 'charge',
      name: '蓄力重剑',
      tell: '可打断',
      interruptible: true,
      mul: 2,
    };
    const burst: IntentState = {
      id: 'burst',
      srcId: 'charge',
      at: 14,
      type: 'burst',
      name: '蓄力重剑·释放',
      tell: '重击',
      interruptible: false,
      mul: 2,
    };
    let state = setIntents(start({ talismans: { fuLei: 1 } }), [charge, burst]);
    const used = act(state, 'tal', 'fuLei');
    expect(combatOf(used).clock).toBe(4);
    expect(combatOf(used).foeNextAt).toBe(12);
    expect(combatOf(used).intentQueue).toHaveLength(1);
    expect(combatOf(used).intentQueue?.[0]?.at).toBe(12);
    expect(combatOf(used).effects?.foe?.some((effect) => effect.type === 'stun')).toBe(true);

    state = wait(used);
    expect(combatOf(state)).toMatchObject({ clock: 6, phase: 'player', round: 0 });
    state = wait(state);
    expect(combatOf(state).round).toBe(1);
    expect(combatOf(state).foeNextAt).toBe(22);
    expect(combatOf(state).intentQueue?.[0]?.at).toBe(22);
  });

  it('三档移动行动按距离门禁灵兽攻击，每意图周期限一次', () => {
    let state = start({
      barn: [{ id: 'huyao', name: '狐妖', el: 'wood', bond: 60, power: 1 }],
      warBeast: 0,
    });
    expect(action(state, 'move', 'near')).toMatchObject({ ready: true, targetPosition: 'near' });
    expect(action(state, 'move', 'mid').reason).toBe('已在此距离');
    expect(action(state, 'ext', 'beast_atk')).toMatchObject({
      ready: false,
      requiredRange: 'near',
      rangeOk: false,
    });

    const blocked = act(state, 'ext', 'beast_atk');
    expect(combatOf(blocked).clock).toBe(0);
    state = act(state, 'move', 'near');
    expect(combatOf(state)).toMatchObject({ clock: 2, position: { me: 'near', foe: 'mid' } });
    expect(action(state, 'move', 'far').reason).toBe('本轮意图已移动过');
    expect(action(state, 'ext', 'beast_atk').ready).toBe(true);
    state = act(state, 'ext', 'beast_atk');
    expect(combatOf(state).clock).toBe(6);
  });
});

describe('P2 统一效果与逻辑拍结算', () => {
  it('DOT 只在 tickAt 跳伤，并在 endAt 到期移除', () => {
    const state = start();
    const combat = combatOf(state);
    const foe = combat.foe as Record<string, unknown>;
    const hpBefore = Number(foe.hp);
    combat.effects = {
      me: [],
      foe: [
        {
          id: 'burn-test',
          type: 'burn',
          source: 'test',
          startAt: 0,
          tickAt: 6,
          endAt: 14,
          ticksLeft: 2,
          mul: 1,
        },
      ],
    };
    const ctx = {
      s: state,
      c: CONTENT,
      rng: makeRng(1),
      emit: () => undefined,
      now: () => 0,
    };

    expect(tickCombatEffects(ctx, combat, 5)).toBe(true);
    expect(Number(foe.hp)).toBe(hpBefore);
    expect(tickCombatEffects(ctx, combat, 6)).toBe(true);
    expect(Number(foe.hp)).toBeLessThan(hpBefore);
    expect(combat.effects.foe?.[0]?.tickAt).toBe(10);
    expect(tickCombatEffects(ctx, combat, 14)).toBe(true);
    expect(combat.effects.foe).toHaveLength(0);
  });

  it('守势在敌方攻击事件后清除，不残留到下一拍', () => {
    let state = start();
    state = setIntents(state, [
      {
        id: 'attack',
        srcId: 'attack',
        at: 10,
        type: 'attack',
        name: '疾剑',
        tell: '直刺',
        interruptible: false,
        mul: 1,
      },
    ]);
    state = act(state, 'defend');
    expect(combatOf(state).effects?.me?.some((effect) => effect.type === 'defending')).toBe(true);
    state = wait(state);
    expect(combatOf(state).effects?.me?.some((effect) => effect.type === 'defending')).toBe(false);
  });

  it('P0/P1 标量状态迁移为效果实例后删除旧字段', () => {
    const state = start();
    const combat = combatOf(state);
    Reflect.deleteProperty(combat, 'effects');
    combat.foeBurn = 2;
    combat.foeBurnMul = 1;
    combat.meGuard = 0.25;
    combat.meGuardTurns = 2;
    combat.defending = true;
    ensureCombatClock(combat);

    expect(combat.effects?.foe?.some((effect) => effect.type === 'burn')).toBe(true);
    expect(combat.effects?.me?.some((effect) => effect.type === 'meGuard')).toBe(true);
    expect(combat.effects?.me?.some((effect) => effect.type === 'defending')).toBe(true);
    expect(combat.foeBurn).toBeUndefined();
    expect(combat.foeBurnMul).toBeUndefined();
    expect(combat.meGuard).toBeUndefined();
    expect(combat.meGuardTurns).toBeUndefined();
    expect(combat.defending).toBeUndefined();
  });
});
