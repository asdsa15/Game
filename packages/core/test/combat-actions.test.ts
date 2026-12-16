import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdCombatAction,
  cmdCombatPrepare,
  cmdEquipSkill,
  cmdStartCombat,
  cmdCombatWait,
  generateCombatActions,
  hashState,
  hasEffect,
  makeRng,
  migrateState,
  toLegacyView,
  type CombatActionInstance,
  type CombatState,
  type GameState,
} from '../src/index.ts';
import { foeTurn } from '../src/rules/combat-effects.ts';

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

function preBuffOf(state: GameState): Record<string, unknown> {
  return (state.domains.combat as Record<string, unknown>).preBuff as Record<string, unknown>;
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
    expect(actionsOf(lean).filter((item) => item.sub === 'skill')).toEqual([
      expect.objectContaining({
        arg: '直取',
        group: '基础',
        cost: { mp: 0, ticks: expect.any(Number) },
      }),
    ]);
    expect(actionsOf(lean).some((item) => item.sub === 'pill')).toBe(false);
    expect(action(lean, 'ext', 'bm_skill').reason).toBe('本命尚未铸成');
    expect(action(lean, 'ext', 'beast_atk').reason).toBe('尚无灵兽');
  });

  it.each([
    [{}, 4],
    [{ flags: { 'trial:trial01': true } }, 5],
    [{ flags: { 'trial:milestone:star3': true } }, 4],
    [{ quench: 4 }, 6],
    [{ sect: { rank: 1 } }, 6],
    [{ dungeonCleared: { yaowang: { count: 1, firstClearTurn: 0 } } }, 6],
  ] as const)('按进度开放自由槽且不丢旧档配招（%j，%i 格）', (milestone, limit) => {
    const oldSkills = ['liehuo', 'luoshi', 'leiming'];
    const available = (CONTENT.SKILLS as readonly { id: string }[])
      .map((row) => row.id)
      .filter((id) => id !== 'zhiquan' && !oldSkills.includes(id));
    let state = fresh({
      flags: {},
      quench: 0,
      sect: null,
      dungeonCleared: {},
      ...milestone,
      skillsEquip: ['zhiquan', ...oldSkills],
    });
    for (const id of available.slice(0, 4)) {
      state = apply(state, cmdEquipSkill, { id }, options).state;
    }
    expect(toLegacyView(state).skillsEquip).toEqual([
      ...oldSkills,
      ...available.slice(0, limit - oldSkills.length),
    ]);
    const battle = apply(state, cmdStartCombat, undefined, options).state;
    expect(actionsOf(battle).filter((item) => item.arg === '直取')).toHaveLength(1);
    expect(combatOf(act(battle, 'skill', '直取')).clock).toBeGreaterThan(0);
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

  it('战前备丹与战时共用额度、复用间隔和耗时，不能再免费连用', () => {
    const state = start({ hp: 1000, hpMax: 1000, bag: { pillHp: 2, pillMp: 2 } });
    const prepared = apply(state, cmdCombatPrepare, { id: 'pillHp' }, options).state;
    expect(combatOf(prepared)).toMatchObject({
      clock: 5,
      phase: 'cast',
      playerNextAt: 8,
      pillCount: 1,
      usedPill: true,
      lastPillId: 'pillHp',
      lastPillAt: 0,
    });
    expect(action(prepared, 'pill', 'pillHp').stock).toBe(1);

    const blockedPrepare = apply(prepared, cmdCombatPrepare, { id: 'pillHp' }, options);
    expect(blockedPrepare.state.domains.economy).toEqual(prepared.domains.economy);
    expect(
      blockedPrepare.events.some(
        (event) => event.type === 'notice' && event.text.includes('战前准备已结束'),
      ),
    ).toBe(true);

    let next = wait(prepared);
    expect(combatOf(next)).toMatchObject({ clock: 8, phase: 'player' });
    expect(action(next, 'pill', 'pillHp').reason).toContain('同种丹药需间隔 10 拍');
    const beforeReuse = structuredClone(next);
    const reused = act(next, 'pill', 'pillHp');
    expect(combatOf(reused)).toEqual(combatOf(beforeReuse));
    expect(reused.domains.economy).toEqual(beforeReuse.domains.economy);

    next = wait(next);
    expect(combatOf(next)).toMatchObject({ clock: 10, phase: 'player' });
    next = act(next, 'pill', 'pillMp');
    expect(combatOf(next)).toMatchObject({
      clock: 15,
      pillCount: 2,
      lastPillId: 'pillMp',
      lastPillAt: 10,
    });
    next = wait(next);
    next = wait(next);
    expect(combatOf(next)).toMatchObject({ clock: 20, phase: 'player' });
    const beforeLimit = structuredClone(next);
    const limited = apply(next, cmdCombatAction, { sub: 'pill', arg: 'pillHp' }, options);
    expect(combatOf(limited.state)).toMatchObject({ clock: 20, pillCount: 2 });
    expect(limited.state.domains.economy).toEqual(beforeLimit.domains.economy);
    expect(
      limited.events.some(
        (event) => event.type === 'notice' && event.text.includes('本场丹药已用尽'),
      ),
    ).toBe(true);
  });

  it('旧战前备丹标记也占一次丹药额度', () => {
    const state = start({ bag: { pillHp: 1 } });
    combatOf(state).usedPill = true;
    combatOf(state).pillCount = 0;
    const result = apply(state, cmdCombatPrepare, { id: 'pillHp' }, options);
    expect(result.state.domains.economy).toEqual(state.domains.economy);
    expect(combatOf(result.state).pillCount).toBe(1);
    expect(
      result.events.some((event) => event.type === 'notice' && event.text.includes('战前已备丹')),
    ).toBe(true);
  });

  it.each(['rank', 'power', 'hp', 'hpMax'] as const)(
    '开战拒绝敌人 %s 为 NaN，不写入战斗状态',
    (key) => {
      const state = fresh();
      expect(() => apply(state, cmdStartCombat, { foe: { [key]: Number.NaN } }, options)).toThrow();
      expect(state.meta.phase).toBe('play');
    },
  );

  it('blocked 命令在刷新行动或调度意图前返回，hash 与 RNG 不变', () => {
    const state = start({ bag: { pillHp: 1 } });
    const combat = combatOf(state);
    combat.phase = 'cast';
    combat.playerNextAt = 5;
    combat.intentQueue = [];
    combat.foeNextAt = null;
    combat.actions = [{ id: 'sentinel', sub: 'attack', arg: null }];
    const beforeHash = hashState(state);
    const beforeRng = { rngState: state.meta.rngState, rngDraws: state.meta.rngDraws };

    const result = apply(state, cmdCombatAction, { sub: 'attack' }, options);

    expect(hashState(result.state)).toBe(beforeHash);
    expect(result.state.meta).toMatchObject(beforeRng);
    expect(combatOf(result.state).actions).toEqual([{ id: 'sentinel', sub: 'attack', arg: null }]);
    expect(combatOf(result.state).intentQueue).toEqual([]);
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'notice', text: '正在恢复，请先等待' }),
    );
  });

  it('行动生成不消耗 RNG，也不为预览补排敌方意图', () => {
    const state = start();
    const combat = combatOf(state);
    combat.intentQueue = [];
    combat.foeNextAt = null;
    const rng = makeRng(state.meta.rngState);
    const ctx = { s: state, c: CONTENT, rng, emit: () => undefined, now: () => 0 };

    const actions = generateCombatActions(ctx, combat);

    expect(actions.length).toBeGreaterThan(0);
    expect(rng.draws()).toBe(0);
    expect(rng.state()).toBe(state.meta.rngState);
    expect(combat.intentQueue).toEqual([]);
    expect(combat.foeNextAt).toBeNull();
  });

  it.each([undefined, 'not-a-pill', 'pillHp'])(
    '丹药入口严格使用 id=%s，非法或缺货不补位、不推进、不耗 RNG',
    (id) => {
      const state = start({ bag: id === 'pillHp' ? {} : { pillHp: 1 } });
      const beforeHash = hashState(state);
      const beforeRng = { rngState: state.meta.rngState, rngDraws: state.meta.rngDraws };

      const result = apply(state, cmdCombatAction, { sub: 'pill', arg: id }, options);

      expect(hashState(result.state)).toBe(beforeHash);
      expect(result.state.meta).toMatchObject(beforeRng);
      expect((result.state.domains.economy as Record<string, unknown>).bag).toEqual(
        (state.domains.economy as Record<string, unknown>).bag,
      );
      expect(result.events).toContainEqual(
        expect.objectContaining({ type: 'notice', text: '没有此丹' }),
      );
    },
  );

  it('术法按转数与道脉白名单拒绝时不扣蓝、不推进，命中后放行', () => {
    const allowlist = {
      ...CONTENT,
      SKILL_ALLOWLIST: [
        { id: 'allow-liehuo', skill: '焚山掌', turn: 2, daotong: 'fire', art: 'fire-art' },
      ],
    };
    const base = { mp: 100, skillsEquip: ['liehuo'], xRealm: 1, daotong: 'fire' };
    for (const overrides of [{ xRealm: 0 }, { daotong: 'water' }]) {
      const state = start({ ...base, ...overrides });
      const beforeHash = hashState(state);
      const result = apply(
        state,
        cmdCombatAction,
        { sub: 'skill', arg: '焚山掌' },
        { content: allowlist, now: () => 0 },
      );
      expect(hashState(result.state)).toBe(beforeHash);
      expect(combatOf(result.state)).toMatchObject({ clock: 0, phase: 'player' });
      expect((result.state.domains.meta as Record<string, unknown>).mp).toBe(100);
      expect(result.events).toContainEqual(
        expect.objectContaining({ type: 'notice', text: expect.stringContaining('白名单') }),
      );
    }
    const allowed = apply(
      start(base),
      cmdCombatAction,
      { sub: 'skill', arg: '焚山掌' },
      { content: allowlist, now: () => 0 },
    );
    expect((allowed.state.domains.meta as Record<string, unknown>).mp).toBe(75);
    expect(combatOf(allowed.state).clock).toBeGreaterThan(0);

    const empty = apply(
      start({ ...base, daotong: 'water' }),
      cmdCombatAction,
      { sub: 'skill', arg: '焚山掌' },
      { content: { ...CONTENT, SKILL_ALLOWLIST: [] }, now: () => 0 },
    );
    expect((empty.state.domains.meta as Record<string, unknown>).mp).toBe(75);
  });

  it('火云符只增强一次火系术法，非火系术法不消费', () => {
    const plain = start({ mp: 1000, skillsEquip: ['liehuo'] });
    const boosted = start({ mp: 1000, skillsEquip: ['liehuo'], preBuff: { fire: 0.6 } });
    const plainResult = apply(plain, cmdCombatAction, { sub: 'skill', arg: '焚山掌' }, options);
    const boostedResult = apply(boosted, cmdCombatAction, { sub: 'skill', arg: '焚山掌' }, options);
    const plainDamage =
      Number(combatOf(plain).foe?.hp) - Number(combatOf(plainResult.state).foe?.hp);
    const boostedDamage =
      Number(combatOf(boosted).foe?.hp) - Number(combatOf(boostedResult.state).foe?.hp);

    expect(boostedDamage).toBeGreaterThan(Math.floor(plainDamage * 1.5));
    expect(preBuffOf(boostedResult.state).fire).toBe(0);
    expect(
      boostedResult.events.some(
        (event) => event.type === 'log' && event.text.includes('火云符加成'),
      ),
    ).toBe(true);

    const thunder = start({ mp: 1000, skillsEquip: ['leiming'], preBuff: { fire: 0.6 } });
    const thunderResult = apply(thunder, cmdCombatAction, { sub: 'skill', arg: '惊雷引' }, options);
    expect(preBuffOf(thunderResult.state).fire).toBe(0.6);
  });

  it('缚灵符对非蓄力施加压制，并实际降低目标下一次出手伤害', () => {
    const state = start({ hp: 1000, hpMax: 1000, talismans: { fuFu: 1 } });
    const intent = {
      id: 'test-attack',
      at: 10,
      type: 'attack',
      name: '测试攻击',
      tell: '攻击将出',
      interruptible: false,
      mul: 1,
      hits: 1,
    };
    combatOf(state).intentQueue = [intent];
    combatOf(state).foeNextAt = 10;
    const control = structuredClone(state);
    const used = act(state, 'tal', 'fuFu');

    expect(hasEffect(combatOf(used), 'foe', 'weaken')).toBe(true);
    expect(hasEffect(combatOf(used), 'foe', 'stun')).toBe(false);
    expect(hasEffect(combatOf(used), 'foe', 'calm')).toBe(false);
    combatOf(control).clock = 4;
    combatOf(control).phase = 'player';
    combatOf(control).playerNextAt = 4;
    combatOf(control).intentQueue = [intent];
    combatOf(control).foeNextAt = 10;
    const enemyDamage = (snapshot: GameState): number => {
      const before = Number((snapshot.domains.meta as Record<string, unknown>).hp);
      const ctx = {
        s: snapshot,
        c: CONTENT,
        rng: makeRng(12345),
        emit: () => undefined,
        now: () => 0,
      };
      expect(foeTurn(ctx, combatOf(snapshot))).toBe(true);
      return before - Number((snapshot.domains.meta as Record<string, unknown>).hp);
    };
    const normalDamage = enemyDamage(control);
    const weakenedDamage = enemyDamage(used);

    expect(normalDamage).toBeGreaterThan(0);
    expect(weakenedDamage).toBeGreaterThan(0);
    expect(weakenedDamage).toBeLessThan(normalDamage * 0.8);
  });

  it('缚灵符对蓄力只打断，不追加压制', () => {
    const state = start({ talismans: { fuFu: 1 } });
    const combat = combatOf(state);
    combat.intentQueue = [
      {
        id: 'test-charge',
        srcId: 'test-charge',
        at: 10,
        type: 'charge',
        name: '蓄力',
        tell: '正在蓄力',
        interruptible: true,
      },
      {
        id: 'test-burst',
        srcId: 'test-charge',
        at: 14,
        type: 'burst',
        name: '释放',
        tell: '重击将至',
        interruptible: false,
      },
    ];
    combat.foeNextAt = 10;

    const result = apply(state, cmdCombatAction, { sub: 'tal', arg: 'fuFu' }, options);
    const settled = combatOf(result.state);

    expect(hasEffect(settled, 'foe', 'stun')).toBe(true);
    expect(hasEffect(settled, 'foe', 'weaken')).toBe(false);
    expect(settled.intentQueue?.some((intent) => intent.srcId === 'test-charge')).toBe(false);
    expect(settled.foeNextAt).toBe(12);
    expect(
      result.events.some((event) => event.type === 'log' && event.text.includes('蓄力被打断')),
    ).toBe(true);
  });

  it('百魂幡按装备来源扣费，成本至少 5 并随气血上限增长', () => {
    const plain = act(start({ hp: 100, hpMax: 100, equipped: {} }), 'attack');
    expect((plain.domains.meta as Record<string, unknown>).hp).toBe(100);
    expect(
      apply(start({ equipped: {} }), cmdCombatAction, { sub: 'attack' }, options).events.some(
        (event) => event.type === 'log' && event.text.includes('反噬'),
      ),
    ).toBe(false);

    for (const [hpMax, cost] of [
      [200, 5],
      [2000, 20],
    ] as const) {
      const result = apply(
        start({ hp: hpMax, hpMax, equipped: { atk: 'wanyePiu' } }),
        cmdCombatAction,
        { sub: 'attack' },
        options,
      );
      expect((result.state.domains.meta as Record<string, unknown>).hp).toBe(hpMax - cost);
      expect(result.events).toContainEqual(
        expect.objectContaining({
          type: 'log',
          text: `百魂幡反噬，气血 −${cost}。`,
          cls: 'danger',
        }),
      );
    }
  });
});
