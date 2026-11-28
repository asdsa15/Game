import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdCombatAction,
  cmdCombatPrepare,
  cmdStartCombat,
  cmdCombatWait,
  migrateState,
  type CombatActionInstance,
  type CombatState,
  type GameState,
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

function act(state: GameState, sub: string, arg?: unknown): GameState {
  return apply(state, cmdCombatAction, { sub, arg }, options).state;
}

function wait(state: GameState): GameState {
  return apply(state, cmdCombatWait, undefined, options).state;
}

function action(state: GameState, sub: string, arg?: string): CombatActionInstance {
  const found = actionsOf(state).find(
    (item) => item.sub === sub && (item.arg ?? undefined) === arg,
  );
  expect(found, `${sub}:${arg ?? ''} 应存在行动实例`).toBeDefined();
  return found as CombatActionInstance;
}

describe('P1 动态行动实例', () => {
  it('开战生成稳定 id、耗时、恢复、范围与 UI 字段', () => {
    const state = start();
    const actions = actionsOf(state);
    for (const sub of ['attack', 'defend', 'rest', 'observe', 'talk', 'flee']) {
      expect(action(state, sub)).toMatchObject({
        id: `base:${sub}`,
        source: 'base',
        ready: true,
        reason: null,
        disabled: false,
        fitsWindow: true,
        range: 'mid',
      });
    }
    expect(action(state, 'attack')).toMatchObject({
      cost: { ticks: 3, mp: 0 },
      recovery: 1,
      cooldown: 0,
      castTime: 0,
    });
    expect(actions.map((item) => item.id)).toEqual(actions.map((item) => item.id));
    expect(new Set(actions.map((item) => item.id)).size).toBe(actions.length);
    expect(start().domains.combat).toEqual(state.domains.combat);
  });

  it('术法、神通、符丹、灵兽和本命按真实配置生成', () => {
    const state = start({
      skillsEquip: ['liehuo'],
      shenTong: ['测试神通（术）'],
      bag: { pillHp: 1 },
      talismans: { fuHuo: 1 },
      benming: { form: 'sword', name: '照影剑', tier: 2, dmg: 0 },
      barn: [{ id: 'huyao', name: '狐妖', el: 'wood', bond: 60, power: 1 }],
      warBeast: 0,
      beastPower: 1.6,
    });
    expect(action(state, 'skill', '焚山掌')).toMatchObject({ ready: true, cost: { mp: 25 } });
    expect(action(state, 'shentong', '测试神通（术）')).toMatchObject({
      ready: true,
      usesLeft: 1,
    });
    expect(action(state, 'tal', 'fuHuo')).toMatchObject({ ready: true, stock: 1 });
    expect(action(state, 'pill', 'pillHp')).toMatchObject({ ready: true, stock: 1, usesLeft: 2 });
    expect(action(state, 'ext', 'beast_atk')).toMatchObject({
      ready: false,
      source: 'beast',
      requiredRange: 'near',
      rangeOk: false,
    });
    expect(action(state, 'ext', 'beast_atk').reason).toContain('距离不够');
    expect(action(state, 'ext', 'beast_skill')).toMatchObject({ ready: true });
    expect(action(state, 'ext', 'bm_skill')).toMatchObject({
      ready: false,
      cost: { mp: 12 },
      requiredRange: 'near',
      rangeOk: false,
    });
    expect(action(state, 'ext', 'bm_pre').reason).toBe('本命尚未阶成（需三阶）');

    const lean = start({ skillsEquip: [], shenTong: [], bag: {}, talismans: {} });
    expect(actionsOf(lean).some((item) => item.sub === 'skill')).toBe(false);
    expect(actionsOf(lean).some((item) => item.sub === 'pill')).toBe(false);
    expect(action(lean, 'ext', 'bm_skill').reason).toBe('本命尚未铸成');
    expect(action(lean, 'ext', 'beast_atk').reason).toBe('尚无灵兽');
  });

  it('不可用实例保留并给出灵力、库存次数、条件与冷却原因', () => {
    const state = start({
      mp: 0,
      skillsEquip: ['liehuo'],
      shenTong: ['测试神通（术）'],
      bag: { pillHp: 1 },
      talismans: { fuHuo: 1 },
    });
    expect(action(state, 'skill', '焚山掌')).toMatchObject({
      ready: false,
      disabled: true,
      reason: '灵力不足（需 25）',
    });
    expect(action(state, 'shentong', '测试神通（术）').reason).toContain('灵力不足');
    expect(action(state, 'pill', 'pillHp')).toMatchObject({ ready: true, usesLeft: 2 });
    expect(action(state, 'shi').reason).toBe('尚无势可借');
    expect(action(state, 'favor').reason).toBe('此刻无人可援');
    expect(action(state, 'quanbing').reason).toBe('仅神道可用');

    const limited = start({ bag: { pillHp: 1 } });
    combatOf(limited).pillCount = 2;
    const afterWait = wait(limited);
    expect(action(afterWait, 'pill', 'pillHp')).toMatchObject({
      ready: false,
      usesLeft: 0,
      reason: '本场丹药已用尽（每场两次）',
    });

    const observed = act(start(), 'observe');
    expect(action(observed, 'observe')).toMatchObject({
      ready: false,
      cooldownRemaining: 8,
      reason: '尚需 8 拍恢复',
    });
  });

  it('意图窗口不足的行动实例明确不可用', () => {
    let state = act(start(), 'attack');
    state = wait(state);
    state = act(state, 'attack');
    state = wait(state);
    expect(action(state, 'attack')).toMatchObject({
      ready: false,
      fitsWindow: false,
      reason: '此行动需 3 拍，赶不及敌方意图',
    });
    expect(act(state, 'attack').domains.combat).toEqual(state.domains.combat);
  });

  it('无效行动不推进时钟，也不扣除背包或灵力', () => {
    const state = start({ mp: 0, skillsEquip: ['liehuo'], bag: { pillHp: 1 } });
    const before = structuredClone(state);
    const result = apply(state, cmdCombatAction, { sub: 'skill', arg: '焚山掌' }, options);
    expect(combatOf(result.state)).toMatchObject({ clock: 0, phase: 'player' });
    expect(combatOf(result.state).actions).toEqual(combatOf(before).actions);
    expect(result.state.domains.economy).toEqual(before.domains.economy);
    expect(
      result.events.some((event) => event.type === 'notice' && event.text.includes('灵力不足')),
    ).toBe(true);

    combatOf(state).pillCount = 2;
    const full = structuredClone(state);
    const blocked = act(state, 'pill', 'pillHp');
    expect(combatOf(blocked)).toMatchObject({
      clock: combatOf(full).clock,
      phase: combatOf(full).phase,
      pillCount: 2,
    });
    expect(action(blocked, 'pill', 'pillHp').reason).toBe('本场丹药已用尽（每场两次）');
    expect(blocked.domains.economy).toEqual(full.domains.economy);
  });

  it('丹药成功行动推进时钟并刷新背包行动，不再免费', () => {
    const state = start({ bag: { pillHp: 1 } });
    const used = act(state, 'pill', 'pillHp');
    expect(combatOf(used)).toMatchObject({ clock: 5, phase: 'cast', pillCount: 1 });
    expect(actionsOf(used).some((item) => item.sub === 'pill')).toBe(false);
    expect(action(used, 'attack').reason).toBe('正在恢复，请先等待');
    expect(combatOf(state).clock).toBe(0);
  });

  it('同种丹药按 10 拍间隔拦截，到达间隔后不依赖 round 放行', () => {
    let state = start({ bag: { pillHp: 2 } });
    state = act(state, 'pill', 'pillHp');
    expect(combatOf(state)).toMatchObject({ clock: 5, lastPillAt: 0, pillCount: 1 });
    expect(combatOf(state).lastPillRound).toBeUndefined();

    state = wait(state);
    expect(combatOf(state)).toMatchObject({ clock: 8, phase: 'player', round: 0 });
    expect(action(state, 'pill', 'pillHp').reason).toContain('同种丹药需间隔 10 拍');
    const before = structuredClone(state);
    const blocked = act(state, 'pill', 'pillHp');
    expect(combatOf(blocked)).toEqual(combatOf(before));
    expect(blocked.domains.economy).toEqual(before.domains.economy);

    state = wait(state);
    expect(combatOf(state)).toMatchObject({ clock: 10, phase: 'player', round: 1 });
    expect(action(state, 'pill', 'pillHp').ready).toBe(true);
    state = act(state, 'pill', 'pillHp');
    expect(combatOf(state)).toMatchObject({ clock: 15, lastPillAt: 10, pillCount: 2 });
  });

  it('本命出鞘成为耗时行动且每场限一次', () => {
    const state = start({ benming: { form: 'bell', name: '守命钟', tier: 3, dmg: 0 } });
    expect(action(state, 'ext', 'bm_pre')).toMatchObject({ ready: true, usesLeft: 1 });
    const used = act(state, 'ext', 'bm_pre');
    expect(combatOf(used)).toMatchObject({ clock: 4, phase: 'cast', bmPreUsed: true, bmVeil: 1 });
    const recovered = wait(used);
    expect(action(recovered, 'ext', 'bm_pre')).toMatchObject({
      ready: false,
      usesLeft: 0,
      reason: '本场已出鞘',
    });
  });

  it('敌方行动后重算行动，反映状态与冷却变化', () => {
    let state = start({ talismans: { fuHuo: 2 } });
    combatOf(state).cooldowns = { observe: 10 };
    state = act(state, 'tal', 'fuHuo');
    state = wait(state);
    expect(action(state, 'tal', 'fuHuo').reason).toBe('尚需 2 拍恢复');
    const oldActions = combatOf(state).actions;
    const advanced = wait(state);
    expect(combatOf(advanced)).toMatchObject({ clock: 10, phase: 'player', round: 1 });
    expect(combatOf(advanced).actions).not.toBe(oldActions);
    expect(action(advanced, 'tal', 'fuHuo')).toMatchObject({ ready: true, cooldownRemaining: 0 });
    expect(action(advanced, 'observe')).toMatchObject({ ready: true, cooldownRemaining: 0 });
  });

  it('准备仅限开战零拍，战中不能免费用符丹或改势', () => {
    const state = start({ bag: { pillHp: 2 } });
    const prepared = apply(state, cmdCombatPrepare, { id: 'pillHp' }, options).state;
    expect(combatOf(prepared)).toMatchObject({ clock: 0, usedPill: true });
    expect(action(prepared, 'pill', 'pillHp').stock).toBe(1);

    const fought = act(prepared, 'defend');
    const before = structuredClone(fought);
    const blocked = apply(fought, cmdCombatPrepare, { id: 'pillHp' }, options);
    expect(combatOf(blocked.state)).toEqual(combatOf(before));
    expect(blocked.state.domains.economy).toEqual(before.domains.economy);
    expect(
      blocked.events.some(
        (event) => event.type === 'notice' && event.text.includes('战前准备已结束'),
      ),
    ).toBe(true);
  });
});
