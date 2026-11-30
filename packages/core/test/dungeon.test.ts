import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdCombatAction,
  cmdWorldAction,
  createGame,
  domainOf,
  dungeonOf,
  getDungeonInfo,
  hashState,
  makeRng,
  migrateState,
  requireDungeon,
  STATE_VERSION,
  toLegacyView,
  WORLD_ACTIONS,
  type CombatState,
  type DungeonReward,
  type GameState,
} from '../src/index.ts';
import { settleLose, settleWin } from '../src/rules/combat-effects.ts';

const DUNGEON_ID = 'test_mijing';
const rewards: DungeonReward[] = [
  {
    id: 'r-mat',
    dungeonId: DUNGEON_ID,
    rank: 'A',
    kind: 'material',
    refId: 'testHerb',
    count: 2,
    weight: 3,
    unique: false,
  },
  {
    id: 'r-pill',
    dungeonId: DUNGEON_ID,
    rank: 'A',
    kind: 'pill',
    refId: 'pillHp',
    count: 1,
    weight: 2,
    unique: false,
  },
  {
    id: 'r-tal',
    dungeonId: DUNGEON_ID,
    rank: 'B',
    kind: 'talisman',
    refId: 'fuHuo',
    count: 1,
    weight: 2,
    unique: false,
  },
  {
    id: 'r-relic',
    dungeonId: DUNGEON_ID,
    rank: 'S',
    kind: 'relic',
    refId: 'testRelic',
    count: 1,
    weight: 1,
    unique: true,
  },
];

const MOCK_CONTENT = {
  ...CONTENT,
  DUNGEONS: [
    {
      id: DUNGEON_ID,
      name: '试炼秘境',
      region: 'qingyue',
      entry: '青岳山口',
      minRealm: 0,
      minPos: 0,
      entryCost: 30,
      cooldown: 6,
      desc: '石门后藏着试炼。',
      artKey: 'test-mijing',
      bossName: '试炼守境者',
      bossPower: 12,
      bossHp: 120,
      rooms: 5,
    },
  ],
  DUNGEON_ROOMS: [
    {
      id: 'room-0',
      dungeonId: DUNGEON_ID,
      index: 0,
      type: 'threshold',
      title: '入口',
      text: '石门',
      options: [
        { key: 'step', label: '入内', note: '踏过石门', effect: 'none', next: 1, flag: 'entered' },
      ],
    },
    {
      id: 'room-1',
      dungeonId: DUNGEON_ID,
      index: 1,
      type: 'explore',
      title: '药圃',
      text: '药草',
      options: [
        { key: 'heal', label: '调息', note: '回复气血', effect: 'hpHeal', amount: 20, next: 2 },
        { key: 'hurt', label: '涉险', note: '损失气血', effect: 'hpLoss', amount: 10, next: 2 },
        {
          key: 'gather',
          label: '采药',
          note: '暂存材料',
          effect: 'material',
          loot: { refId: 'testHerb', count: 2 },
          next: 2,
        },
        { key: 'insight', label: '观纹', note: '悟性提升', effect: 'insight', amount: 1, next: 2 },
        { key: 'costly', label: '购买线索', note: '灵石 500', effect: 'none', cost: 500, next: 2 },
        {
          key: 'gamble',
          label: '试探',
          note: '五成成功',
          effect: 'stones',
          amount: 50,
          rate: 0.5,
          next: 2,
        },
      ],
    },
    {
      id: 'room-2',
      dungeonId: DUNGEON_ID,
      index: 2,
      type: 'combat',
      title: '守门人',
      text: '战斗',
      options: [
        { key: 'fight', label: '战斗', note: '迎战', effect: 'combat', loot: ['r-mat', 'r-pill'] },
      ],
    },
    {
      id: 'room-3',
      dungeonId: DUNGEON_ID,
      index: 3,
      type: 'boss',
      title: '首领',
      text: '首领战',
      options: [
        { key: 'boss', label: '挑战首领', note: '秘境首领', effect: 'boss' },
        {
          key: 'formula',
          label: '破解阵纹',
          note: '直接通过',
          effect: 'insight',
          rate: 1,
          next: 4,
          flag: 'boss_weakened',
        },
      ],
    },
    {
      id: 'room-4',
      dungeonId: DUNGEON_ID,
      index: 4,
      type: 'reward',
      title: '藏宝室',
      text: '三选一',
      options: [],
      rewardPool: ['r-mat', 'r-pill', 'r-tal', 'r-relic'],
    },
  ],
  DUNGEON_REWARDS: rewards,
  MATERIAL_EXT: [{ id: 'testHerb', name: '试炼草', eff: '测试材料' }],
};

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: MOCK_CONTENT, now: () => 0 });
}

function runWith(
  state: GameState,
  content: Record<string, unknown>,
  name: string,
  args: unknown[] = [],
) {
  return apply(state, cmdWorldAction, { name, args }, { content, now: () => 0 });
}

function dungeonContent(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    ...MOCK_CONTENT,
    DUNGEONS: [{ ...MOCK_CONTENT.DUNGEONS[0], ...overrides }],
  };
}

function active(room = 0, extra: Record<string, unknown> = {}): GameState {
  const state = fresh({
    place: 'qingyue',
    stones: 1000,
    hp: 80,
    hpMax: 100,
    mp: 60,
    mpMax: 100,
    fame: 0,
    beastBond: 0,
    insightXp: 0,
  });
  const snapshot = dungeonOf(state);
  state.domains.encounter = {
    ...(state.domains.encounter as Record<string, unknown>),
    ...snapshot,
    dungeonKnown: { [DUNGEON_ID]: true },
    dungeon: {
      id: DUNGEON_ID,
      difficulty: 'normal',
      room,
      route: [],
      flags: {},
      loot: [],
      enteredAtTurn: state.meta.turn,
      seed: state.meta.seed,
      pendingReward: [],
      ...extra,
    },
  };
  return state;
}

function combatOf(state: GameState): CombatState {
  return (state.domains.combat as Record<string, unknown>).combat as CombatState;
}

describe('秘境 P0 核心', () => {
  it('注册世界动作、encounter 路由与创建默认值', () => {
    for (const name of [
      'do_dungeonenter',
      'do_dungeonchoose',
      'do_dungeonretreat',
      'do_dungeonclaim',
    ]) {
      expect(WORLD_ACTIONS).toContain(name);
    }
    expect(domainOf('dungeon')).toBe('encounter');
    expect(domainOf('dungeonCooldown')).toBe('encounter');
    const state = createGame({ seed: '42', contentVersion: CONTENT_VERSION, now: 0 });
    expect(dungeonOf(state).dungeon).toBeNull();
    expect(state.domains.encounter).toMatchObject({ dungeonKnown: {}, dungeonCleared: {} });
  });

  it('进入校验地点、资源、冷却与已有副本，并扣一旬', () => {
    const entered = run(fresh({ place: 'qingyue', stones: 100 }), 'do_dungeonenter', [DUNGEON_ID]);
    expect(requireDungeon(entered.state)).toMatchObject({
      id: DUNGEON_ID,
      room: 0,
      difficulty: 'normal',
    });
    expect(toLegacyView(entered.state).stones).toBe(70);
    expect(entered.state.meta.xun).toBe(1);
    expect(dungeonOf(entered.state).dungeonKnown[DUNGEON_ID]).toBe(true);
    expect(() =>
      run(fresh({ place: 'beiyuan', stones: 100 }), 'do_dungeonenter', [DUNGEON_ID]),
    ).toThrow();
    expect(() =>
      run(fresh({ place: 'qingyue', stones: 0 }), 'do_dungeonenter', [DUNGEON_ID]),
    ).toThrow();
    expect(() => run(entered.state, 'do_dungeonenter', [DUNGEON_ID])).toThrow('已有一处秘境');
  });

  it('进入解释 flag/realm/origin 条件、lock 文案并仅校验展示 steps', () => {
    const content = dungeonContent({
      cond: 'flag:ready && realm:1 && origin:farm',
      lock: '山口封印尚未解开',
      steps: 5,
    });
    expect(getDungeonInfo(fresh(), content).dungeons[0]).toMatchObject({ steps: 5 });
    expect(() =>
      runWith(
        fresh({ place: 'qingyue', stones: 100, flags: {}, xRealm: 1, origin: 'farm' }),
        content,
        'do_dungeonenter',
        [DUNGEON_ID],
      ),
    ).toThrow('山口封印尚未解开');
    expect(() =>
      runWith(
        fresh({ place: 'qingyue', stones: 100, flags: { ready: true }, xRealm: 0, origin: 'farm' }),
        content,
        'do_dungeonenter',
        [DUNGEON_ID],
      ),
    ).toThrow('山口封印');
    expect(() =>
      runWith(
        fresh({ place: 'qingyue', stones: 100, flags: { ready: true }, xRealm: 1, origin: 'hunt' }),
        content,
        'do_dungeonenter',
        [DUNGEON_ID],
      ),
    ).toThrow('山口封印');
    const entered = runWith(
      fresh({
        place: 'qingyue',
        stones: 100,
        flags: { ready: true },
        xRealm: 1,
        origin: { id: 'farm' },
      }),
      content,
      'do_dungeonenter',
      [DUNGEON_ID],
    );
    expect(requireDungeon(entered.state).id).toBe(DUNGEON_ID);
    const before = fresh({ place: 'qingyue', stones: 100 });
    expect(() =>
      runWith(before, dungeonContent({ steps: 4 }), 'do_dungeonenter', [DUNGEON_ID]),
    ).toThrow('steps');
    expect(toLegacyView(before).stones).toBe(100);
  });

  it('首通 claim 按当前出身追加真实物品 picks，重复首通与换出身均不重复', () => {
    const content = {
      ...dungeonContent({ picks: { farm: ['originHerb'], hunt: ['pillHp'] } }),
      MATERIAL_EXT: [
        ...MOCK_CONTENT.MATERIAL_EXT,
        { id: 'originHerb', name: '出身灵草', eff: '首通出身奖励' },
      ],
    };
    const firstState = active(4, { pendingReward: [rewards[2]] });
    firstState.domains.meta = {
      ...(firstState.domains.meta as Record<string, unknown>),
      origin: 'farm',
    };
    const first = runWith(firstState, content, 'do_dungeonclaim', [0]);
    expect((toLegacyView(first.state).bagMat as Record<string, number>).originHerb).toBe(1);
    expect(dungeonOf(first.state).dungeonCleared[DUNGEON_ID]?.count).toBe(1);
    const repeatedState = structuredClone(first.state);
    repeatedState.domains.encounter = {
      ...(repeatedState.domains.encounter as Record<string, unknown>),
      dungeon: requireDungeon(active(4, { pendingReward: [rewards[2]] })),
      dungeonCleared: dungeonOf(first.state).dungeonCleared,
    };
    const repeated = runWith(repeatedState, content, 'do_dungeonclaim', [0]);
    expect((toLegacyView(repeated.state).bagMat as Record<string, number>).originHerb).toBe(1);
    const switchedState = active(4, { pendingReward: [rewards[2]] });
    switchedState.domains.encounter = {
      ...(switchedState.domains.encounter as Record<string, unknown>),
      dungeonCleared: dungeonOf(first.state).dungeonCleared,
    };
    switchedState.domains.meta = {
      ...(switchedState.domains.meta as Record<string, unknown>),
      origin: 'hunt',
    };
    const pillsBefore = (toLegacyView(switchedState).bag as Record<string, number>).pillHp ?? 0;
    const switchedClaim = runWith(switchedState, content, 'do_dungeonclaim', [0]);
    expect(dungeonOf(switchedClaim.state).dungeonCleared[DUNGEON_ID]?.count).toBe(2);
    expect((toLegacyView(switchedClaim.state).bag as Record<string, number>).pillHp ?? 0).toBe(
      pillsBefore,
    );
  });

  it('房间选择校验选项、资源与条件，并记录 route/flags', () => {
    const stepped = run(active(), 'do_dungeonchoose', ['step']);
    expect(requireDungeon(stepped.state)).toMatchObject({ room: 1, flags: { entered: true } });
    expect(requireDungeon(stepped.state).route).toEqual([
      { roomId: 'room-0', room: 0, key: 'step', effect: 'none', success: true },
    ]);
    expect(stepped.state.meta.xun).toBe(1);
    expect(() => run(stepped.state, 'do_dungeonchoose', ['missing'])).toThrow('没有此选项');
    const poor = active(1);
    poor.domains.economy = { ...(poor.domains.economy as Record<string, unknown>), stones: 0 };
    expect(() => run(poor, 'do_dungeonchoose', ['costly'])).toThrow('资源不足');
  });

  it('执行非战斗结构化效果并推进一旬', () => {
    const healed = run(active(1), 'do_dungeonchoose', ['heal']);
    expect(toLegacyView(healed.state).hp).toBe(100);
    expect(requireDungeon(healed.state).room).toBe(2);
    expect(healed.state.meta.xun).toBe(1);
    const hurt = run(active(1), 'do_dungeonchoose', ['hurt']);
    expect(toLegacyView(hurt.state).hp).toBe(70);
    const insight = run(active(1), 'do_dungeonchoose', ['insight']);
    expect((toLegacyView(insight.state).stats as Record<string, number>).insight).toBe(11);
    const gathered = run(active(1), 'do_dungeonchoose', ['gather']);
    expect(requireDungeon(gathered.state).loot).toHaveLength(1);
    expect(
      (toLegacyView(gathered.state).bagMat as Record<string, number>).testHerb,
    ).toBeUndefined();
  });

  it('combat/boss 使用真实战斗并写入 dungeon origin 与指定首领', () => {
    const normal = run(active(2), 'do_dungeonchoose', ['fight']);
    expect(normal.state.meta.phase).toBe('combat');
    expect(combatOf(normal.state).origin).toEqual({ kind: 'dungeon', roomId: 'room-2' });
    expect(requireDungeon(normal.state).loot).toEqual([]);
    const boss = run(active(3), 'do_dungeonchoose', ['boss']);
    expect(boss.state.meta.phase).toBe('combat');
    expect(combatOf(boss.state).origin).toEqual({ kind: 'dungeon', roomId: 'room-3' });
    expect(combatOf(boss.state).foe).toMatchObject({
      name: '试炼守境者',
      power: 12,
      hp: 120,
      hpMax: 120,
    });
  });

  it('胜利回跳 reward 房并生成三选一，不发普通战斗掉落且只推进一旬', () => {
    const state = run(active(3), 'do_dungeonchoose', ['boss']).state;
    const beforeStones = Number(toLegacyView(state).stones);
    const beforeXun = state.meta.xun;
    const ctx = {
      s: state,
      c: MOCK_CONTENT,
      rng: makeRng(state.meta.rngState),
      emit: () => undefined,
      now: () => 0,
    };
    settleWin(ctx, combatOf(state));
    expect(state.meta.phase).toBe('play');
    expect(
      state.domains.combat && (state.domains.combat as Record<string, unknown>).combat,
    ).toBeNull();
    expect(requireDungeon(state)).toMatchObject({ room: 4 });
    expect(requireDungeon(state).pendingReward).toHaveLength(3);
    expect(Number(toLegacyView(state).stones)).toBe(beforeStones);
    expect(state.meta.xun).toBe(beforeXun + 1);
  });

  it('普通战斗胜利才暂存掉落，随后撤退可带回；开战时不入库且只推进一旬', () => {
    const state = run(active(2), 'do_dungeonchoose', ['fight']).state;
    const beforeXun = state.meta.xun;
    expect(requireDungeon(state).loot).toEqual([]);
    expect((toLegacyView(state).bagMat as Record<string, number>).testHerb).toBeUndefined();
    const ctx = {
      s: state,
      c: MOCK_CONTENT,
      rng: makeRng(state.meta.rngState),
      emit: () => undefined,
      now: () => 0,
    };
    settleWin(ctx, combatOf(state));
    expect(requireDungeon(state)).toMatchObject({ room: 3, pendingReward: [] });
    expect(requireDungeon(state).loot).toEqual([rewards[0], rewards[1]]);
    expect((toLegacyView(state).bagMat as Record<string, number>).testHerb).toBeUndefined();
    expect(state.meta.xun).toBe(beforeXun + 1);

    const retreated = run(state, 'do_dungeonretreat');
    expect((toLegacyView(retreated.state).bagMat as Record<string, number>).testHerb).toBe(2);
    const solved = run(active(3), 'do_dungeonchoose', ['formula']);
    expect(requireDungeon(solved.state)).toMatchObject({ room: 4, flags: { boss_weakened: true } });
    expect(requireDungeon(solved.state).pendingReward).toHaveLength(3);
  });

  it('真实内容表可进入药王谷并解析材料掉落引用', () => {
    const entered = apply(
      fresh({ place: 'qingyue', stones: 100 }),
      cmdWorldAction,
      {
        name: 'do_dungeonenter',
        args: ['yaowang_gu'],
      },
      { content: CONTENT, now: () => 0 },
    );
    const stepped = apply(
      entered.state,
      cmdWorldAction,
      {
        name: 'do_dungeonchoose',
        args: ['enter'],
      },
      { content: CONTENT, now: () => 0 },
    );
    const gathered = apply(
      stepped.state,
      cmdWorldAction,
      {
        name: 'do_dungeonchoose',
        args: ['collect'],
      },
      { content: CONTENT, now: () => 0 },
    );
    expect(requireDungeon(gathered.state).room).toBe(2);
    expect(requireDungeon(gathered.state).loot[0]).toMatchObject({
      id: 'yw_guling',
      refId: 'gulingHua',
    });
  });

  it('入口撤退免费，深处撤退一旬并保留 50% 暂存战利品', () => {
    const entry = run(active(0), 'do_dungeonretreat');
    expect(dungeonOf(entry.state).dungeon).toBeNull();
    expect(entry.state.meta.xun).toBe(0);
    const deep = run(active(1, { loot: rewards.slice(0, 3) }), 'do_dungeonretreat');
    expect(dungeonOf(deep.state).dungeon).toBeNull();
    expect(deep.state.meta.xun).toBe(1);
    expect((toLegacyView(deep.state).bagMat as Record<string, number>).testHerb).toBe(2);
  });

  it('claim 发奖、清副本并记录首通、次数、最佳与冷却', () => {
    const state = active(4, { pendingReward: rewards.slice(0, 3), loot: [rewards[0]] });
    const claimed = run(state, 'do_dungeonclaim', [1]);
    const snapshot = dungeonOf(claimed.state);
    expect(snapshot.dungeon).toBeNull();
    expect(snapshot.dungeonCleared[DUNGEON_ID]).toMatchObject({ count: 1 });
    expect(snapshot.dungeonBest[DUNGEON_ID]).toBe(0);
    expect(snapshot.dungeonCooldown[DUNGEON_ID]).toBe(claimed.state.meta.turn + 6);
    expect((toLegacyView(claimed.state).bag as Record<string, number>).pillHp).toBeGreaterThan(0);
    expect((toLegacyView(claimed.state).bagMat as Record<string, number>).testHerb).toBe(2);
    expect(() => run(claimed.state, 'do_dungeonenter', [DUNGEON_ID])).toThrow('冷却');
    claimed.state.meta.turn = snapshot.dungeonCooldown[DUNGEON_ID] ?? 0;
    expect(() => run(claimed.state, 'do_dungeonenter', [DUNGEON_ID])).not.toThrow();
  });

  it('险境结算按 1.35 提高奖励数量', () => {
    const state = active(4, { difficulty: 'hard', pendingReward: [rewards[0]!], loot: [] });
    const claimed = run(state, 'do_dungeonclaim', [0]);
    expect((toLegacyView(claimed.state).bagMat as Record<string, number>).testHerb).toBe(3);
  });

  it('唯一遗物与已学功法不重复，折算为灵石和悟性经验', () => {
    const relicState = active(4, { pendingReward: [rewards[3]] });
    relicState.domains.encounter = {
      ...(relicState.domains.encounter as Record<string, unknown>),
      relics: ['testRelic'],
    };
    const relic = run(relicState, 'do_dungeonclaim', [0]);
    expect(toLegacyView(relic.state).relics).toEqual(['testRelic']);
    expect(Number(toLegacyView(relic.state).stones)).toBe(1150);
    const gongfa: DungeonReward = {
      id: 'r-gf',
      dungeonId: DUNGEON_ID,
      rank: 'S',
      kind: 'gongfa',
      refId: 'juqi',
      count: 1,
      weight: 1,
      unique: true,
    };
    const learned = run(active(4, { pendingReward: [gongfa] }), 'do_dungeonclaim', [0]);
    expect(toLegacyView(learned.state).ownedGongfa).toEqual(['juqi']);
    expect(Number(toLegacyView(learned.state).insightXp)).toBeGreaterThanOrEqual(3);
  });

  it('奖励 helper 覆盖材料、丹符、遗物、功法、道书、本命、羁绊、声望与线索', () => {
    const cases: Array<[DungeonReward, (state: GameState) => void]> = [
      [
        rewards[0]!,
        (state) => expect((toLegacyView(state).bagMat as Record<string, number>).testHerb).toBe(2),
      ],
      [
        rewards[1]!,
        (state) =>
          expect((toLegacyView(state).bag as Record<string, number>).pillHp).toBeGreaterThan(0),
      ],
      [
        rewards[2]!,
        (state) =>
          expect((toLegacyView(state).talismans as Record<string, number>).fuHuo).toBeGreaterThan(
            0,
          ),
      ],
      [rewards[3]!, (state) => expect(toLegacyView(state).relics).toContain('testRelic')],
      [
        {
          id: 'gf',
          dungeonId: DUNGEON_ID,
          rank: 'S',
          kind: 'gongfa',
          refId: 'newGf',
          count: 1,
          weight: 1,
          unique: true,
        },
        (state) => expect(toLegacyView(state).ownedGongfa).toContain('newGf'),
      ],
      [
        {
          id: 'book',
          dungeonId: DUNGEON_ID,
          rank: 'A',
          kind: 'book',
          refId: 'newBook',
          count: 1,
          weight: 1,
          unique: true,
        },
        (state) => expect(toLegacyView(state).books).toContain('newBook'),
      ],
      [
        {
          id: 'natal',
          dungeonId: DUNGEON_ID,
          rank: 'A',
          kind: 'natalXp',
          refId: '',
          count: 5,
          weight: 1,
          unique: false,
        },
        (state) => expect((toLegacyView(state).benming as Record<string, number>).xp).toBe(5),
      ],
      [
        {
          id: 'bond',
          dungeonId: DUNGEON_ID,
          rank: 'A',
          kind: 'beastBond',
          refId: '',
          count: 5,
          weight: 1,
          unique: false,
        },
        (state) => expect(toLegacyView(state).beastBond).toBe(5),
      ],
      [
        {
          id: 'fame',
          dungeonId: DUNGEON_ID,
          rank: 'A',
          kind: 'fame',
          refId: '',
          count: 5,
          weight: 1,
          unique: false,
        },
        (state) => expect(toLegacyView(state).fame).toBe(5),
      ],
      [
        {
          id: 'clue',
          dungeonId: DUNGEON_ID,
          rank: 'A',
          kind: 'clue',
          refId: DUNGEON_ID,
          count: 1,
          weight: 1,
          unique: false,
        },
        (state) => expect(dungeonOf(state).dungeonKnown[DUNGEON_ID]).toBe(true),
      ],
    ];
    for (const [reward, check] of cases) {
      const state = active(4, { pendingReward: [reward] });
      state.domains.meta = {
        ...(state.domains.meta as Record<string, unknown>),
        benming: { form: 'sword', xp: 0 },
      };
      check(run(state, 'do_dungeonclaim', [0]).state);
    }
  });

  it('旧 v3 档缺秘境字段按空状态读取，不升版本', () => {
    const state = fresh();
    delete state.domains.encounter;
    expect(state.meta.stateVersion).toBe(STATE_VERSION);
    expect(dungeonOf(state)).toMatchObject({
      dungeon: null,
      dungeonKnown: {},
      dungeonCooldown: {},
    });
    expect(getDungeonInfo(state, MOCK_CONTENT).current).toBeNull();
    expect(getDungeonInfo(state, MOCK_CONTENT).dungeons[0]).toMatchObject({
      id: DUNGEON_ID,
      known: false,
      cleared: false,
      cooldownTurns: 6,
    });
  });

  it('同 seed 的随机房间选择可重放', () => {
    const state = active(1);
    const first = run(state, 'do_dungeonchoose', ['gamble']);
    const second = run(state, 'do_dungeonchoose', ['gamble']);
    expect(hashState(first.state)).toBe(hashState(second.state));
    expect(first.events).toEqual(second.events);
  });

  it('战斗重伤保留副本进度， guaranteed flee 不卡死', () => {
    const state = run(active(3), 'do_dungeonchoose', ['boss']).state;
    const ctx = { s: state, c: MOCK_CONTENT, rng: makeRng(1), emit: () => undefined, now: () => 0 };
    settleLose(ctx, combatOf(state));
    expect(['play', 'dying']).toContain(state.meta.phase);
    expect(
      state.domains.combat && (state.domains.combat as Record<string, unknown>).combat,
    ).toBeNull();
    expect(requireDungeon(state).room).toBe(3);

    const fleeing = run(active(2), 'do_dungeonchoose', ['fight']).state;
    expect(requireDungeon(fleeing).loot).toEqual([]);
    fleeing.domains.combat = {
      ...(fleeing.domains.combat as Record<string, unknown>),
      preBuff: { escape: true },
    };
    const escaped = apply(
      fleeing,
      cmdCombatAction,
      { sub: 'flee' },
      { content: MOCK_CONTENT, now: () => 0 },
    );
    expect(escaped.state.meta.phase).toBe('play');
    expect(requireDungeon(escaped.state).room).toBe(2);
    expect(requireDungeon(escaped.state).loot).toEqual([]);
    const retreated = run(escaped.state, 'do_dungeonretreat');
    expect(
      (toLegacyView(retreated.state).bagMat as Record<string, number>).testHerb,
    ).toBeUndefined();
  });
});
