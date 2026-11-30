import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdAdvanceXun,
  cmdCreate,
  cmdLog,
  cmdMeditate,
  cmdSetFlag,
  cmdWorldAction,
  createGame,
  hashState,
  migrateState,
  monthXiuwei,
  requireCultivate,
  ruinInfo,
  toLegacyView,
  type GameState,
} from '../src/index.ts';
import { gameView } from '../src/state/view.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}

describe('非战斗修复回归', () => {
  it('旅行按仙道真实累计位阶与神道柱位分别放行四洲、中州和遗迹', () => {
    const places = ['qingyue', 'nanyue', 'xisha', 'beiyuan', 'zhongzhou'];
    for (const cultivation of ['xian', 'both'] as const) {
      for (const place of places) {
        const result = run(
          fresh({ cultivation, xRealm: 1, xStage: 0, pillar: 0, pos: 0 }),
          'do_travel',
          [place],
        );
        expect(toLegacyView(result.state).place, `${cultivation} → ${place}`).toBe(place);
      }
    }

    const north = run(
      fresh({ xRealm: 1, xStage: 0, ruinsKnown: { jianzhong: true } }),
      'do_travel',
      ['beiyuan'],
    );
    const ruin = run(north.state, 'do_ruingo', ['jianzhong']);
    expect(ruinInfo(toLegacyView(ruin.state)).current?.site?.id).toBe('jianzhong');

    const shenBlocked = run(
      fresh({ cultivation: 'shen', xRealm: 5, pillar: 0, pos: 0 }),
      'do_travel',
      ['xisha'],
    );
    expect(toLegacyView(shenBlocked.state).place).not.toBe('xisha');
    const shenAllowed = run(
      fresh({ cultivation: 'shen', xRealm: 0, pillar: 2, pos: 0 }),
      'do_travel',
      ['xisha'],
    );
    expect(toLegacyView(shenAllowed.state).place).toBe('xisha');
  });

  it('零页不能再次烧页、覆盖道果或增加血债', () => {
    const state = fresh({
      pages: 0,
      stones: 777,
      bloodDebt: 0.7,
      daoFruit: { kind: 'craft', label: '旧道果', applied: true },
      tally: { craft: 20 },
    });
    const before = hashState(state);
    const result = run(state, 'do_legacy', ['treasure']);
    expect(hashState(result.state)).toBe(before);
    expect(toLegacyView(result.state).daoFruit).toEqual({
      kind: 'craft',
      label: '旧道果',
      applied: true,
    });
    expect(toLegacyView(result.state).stones).toBe(777);
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'notice', text: '没有页可烧' }),
    );
  });

  it('烧页与空手投生的血债按旧刻度增加且不超过百分之百', () => {
    const burned = run(fresh({ pages: 1, bloodDebt: 0.95 }), 'do_legacy', ['treasure']);
    expect(toLegacyView(burned.state).pages).toBe(0);
    expect(toLegacyView(burned.state).stones).toBe(400);
    expect(toLegacyView(burned.state).bloodDebt).toBe(1);

    const rebor = run(fresh({ pages: 0, bloodDebt: 1 }), 'do_rebor');
    expect(toLegacyView(rebor.state).bloodDebt).toBe(1);
    expect(rebor.state.meta.phase).toBe('create');
  });

  it('标记写入 meta.flags，不再产生野域', () => {
    const initial = createGame({ seed: 'flag', contentVersion: CONTENT_VERSION });
    initial.domains.meta = { flags: { kept: 1 } };
    const { state, events } = apply(initial, cmdSetFlag, { key: 'visited', value: 2 });
    expect(state.domains.meta).toEqual({ flags: { kept: 1, visited: 2 } });
    expect(state.domains.flags).toBeUndefined();
    expect(events).toEqual([{ type: 'flag', key: 'visited', value: 2 }]);
  });

  it('创角保留其他域与跨世页数、血债，四锚只属于修炼域', () => {
    const initial = createGame({ seed: 'create', contentVersion: CONTENT_VERSION, now: 0 });
    initial.domains.life = { pages: 0, keepsake: '前世书信' };
    initial.domains.economy = { bloodDebt: 1, keepsake: '旧账' };
    initial.domains.encounter = {
      ...(initial.domains.encounter as Record<string, unknown>),
      keepsake: '残图',
    };
    const { state } = apply(
      initial,
      cmdCreate,
      { name: '新生' },
      { content: CONTENT, now: () => 0 },
    );

    expect(state.domains.life).toMatchObject({ pages: 0, keepsake: '前世书信' });
    expect(state.domains.economy).toMatchObject({ bloodDebt: 1, keepsake: '旧账' });
    expect(state.domains.encounter).toMatchObject({ keepsake: '残图' });
    expect(requireCultivate(state).anchors).toEqual({ wu: 1, ren: 1, shi: 1, yi: 1 });
    expect(state.domains.legacy).toBeUndefined();
    expect(gameView(state).anchors).toEqual({ wu: 1, ren: 1, shi: 1, yi: 1 });

    const newborn = apply(
      createGame({ seed: 'new', contentVersion: CONTENT_VERSION }),
      cmdCreate,
      undefined,
      {
        content: CONTENT,
        now: () => 0,
      },
    ).state;
    expect(toLegacyView(newborn).pages).toBe(3);
    expect(toLegacyView(newborn).bloodDebt).toBe(0);
  });

  it('空手投生后创角仍保留零页与有界血债', () => {
    const rebor = run(fresh({ pages: 0, bloodDebt: 1 }), 'do_rebor').state;
    const { state } = apply(rebor, cmdCreate, { name: '再世' }, { content: CONTENT, now: () => 0 });
    expect(toLegacyView(state).pages).toBe(0);
    expect(toLegacyView(state).bloodDebt).toBe(1);
    expect(requireCultivate(state).anchors).toEqual({ wu: 1, ren: 1, shi: 1, yi: 1 });
  });

  it('闭关跨月寿元耗尽后清理冥想，强撑续命不再获得双倍修为', () => {
    const initial = fresh({
      age: 119,
      lifeMax: 120,
      month: 12,
      xun: 2,
      xRealm: 0,
      xStage: 0,
      xiuwei: 0,
    });
    const dying = apply(initial, cmdMeditate, { years: 1 }, { content: CONTENT, now: () => 0 });
    expect(dying.state.meta.phase).toBe('dying');
    expect(requireCultivate(dying.state).meditate).toBe(false);

    const standInput = structuredClone(dying.state);
    standInput.meta.rngState = 0;
    const revived = run(standInput, 'do_die', ['stand']);
    expect(revived.state.meta.phase).toBe('play');
    expect(requireCultivate(revived.state).meditate).toBe(false);

    let expected = 0;
    apply(
      revived.state,
      (ctx) => {
        expected = monthXiuwei(ctx, requireCultivate(ctx.s));
      },
      undefined,
      { content: CONTENT, now: () => 0 },
    );
    const advanced = apply(
      revived.state,
      cmdAdvanceXun,
      { n: 3 },
      {
        content: CONTENT,
        now: () => 0,
      },
    );
    expect(requireCultivate(advanced.state).lastGain).toBeCloseTo(
      Math.round(expected * 10) / 10,
      8,
    );

    const died = run(dying.state, 'do_die', ['rest']);
    expect(died.state.meta.phase).toBe('over');
    expect(requireCultivate(died.state).meditate).toBe(false);
  });

  it('纪事达到四千条时保留最新记录并移除最旧记录', () => {
    const initial = createGame({ seed: 'chronicle', contentVersion: CONTENT_VERSION });
    initial.domains.meta = {
      chronicle: Array.from({ length: 4000 }, (_, index) => ({ txt: `旧${3999 - index}` })),
      log: [],
      logSeq: 4000,
    };
    const { state } = apply(initial, cmdLog, { text: '最新' });
    const meta = state.domains.meta as { chronicle: { txt: string }[] };
    expect(meta.chronicle).toHaveLength(4000);
    expect(meta.chronicle.at(-1)?.txt).toBe('最新');
    expect(meta.chronicle[0]?.txt).toBe('旧3998');
    expect(meta.chronicle.some((row) => row.txt === '旧3999')).toBe(false);
    expect(meta.chronicle.some((row) => row.txt === '旧0')).toBe(true);
  });

  it('同一命令的多条纪事保持事件顺序并追加到旧记录之后', () => {
    const initial = createGame({ seed: 'chronicle-order', contentVersion: CONTENT_VERSION });
    initial.domains.meta = { chronicle: [{ txt: '旧记录' }], log: [], logSeq: 1 };
    const { state } = apply(
      initial,
      (ctx) => {
        ctx.emit({ type: 'log', cat: 'misc', text: '第一条' });
        ctx.emit({ type: 'log', cat: 'misc', text: '第二条' });
      },
      undefined,
      { content: CONTENT },
    );
    const meta = state.domains.meta as { chronicle: { txt: string }[] };
    expect(meta.chronicle.map((row) => row.txt)).toEqual(['旧记录', '第一条', '第二条']);
  });

  it('奇遇选项或灵石校验失败时保留待处理奇遇且不消耗随机数', () => {
    for (const [overrides, args] of [
      [{ stones: 0 }, ['fenChai', 'buy']],
      [{ stones: 299 }, ['beast', 'heal']],
      [{ stones: 19 }, ['oldman', 'share']],
      [{ stones: 1000 }, ['fenChai', 'missing']],
    ] as const) {
      const state = fresh({ ...overrides, pendingEnc: { id: String(args[0]) } });
      const before = hashState(state);
      const result = run(state, 'do_enc', [...args]);
      expect(hashState(result.state)).toBe(before);
      expect(toLegacyView(result.state).pendingEnc).toEqual({ id: String(args[0]) });
    }
    const done = run(fresh({ stones: 1000, pendingEnc: { id: 'fenChai' } }), 'do_enc', [
      'fenChai',
      'split',
    ]);
    expect(toLegacyView(done.state).pendingEnc).toBeNull();
  });

  it('拍卖竞价成功后关闭本场，非法索引明确拒绝', () => {
    const bid = run(fresh({ year: 390, aucLot: 'lot_jade', stones: 10000 }), 'do_aucbid', [900]);
    expect(toLegacyView(bid.state).aucLot).toBeNull();
    expect(toLegacyView(bid.state).aucYear).toBe(390);
    expect(() => run(bid.state, 'do_aucbid', [900])).toThrow('本场已经散场');

    for (const index of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 1]) {
      const state = fresh({ year: 390, aucSell: [{ kind: 'dan', id: 'pillHp', n: 1 }] });
      expect(() => run(state, 'do_aucdel', [index])).toThrow('寄存项不存在');
    }
  });

  it('非法存档版本明确拒绝，不重跑迁移或清空 meta', () => {
    const valid = createGame({ seed: 'version', contentVersion: CONTENT_VERSION });
    valid.domains.meta = { flags: { kept: 1 } };
    for (const stateVersion of [
      undefined,
      '3',
      Number.NaN,
      Number.POSITIVE_INFINITY,
      1.5,
      0,
      -1,
      null,
      true,
    ]) {
      const malformed = { ...valid, meta: { ...valid.meta, stateVersion } };
      const before = structuredClone(malformed);
      expect(() =>
        migrateState(malformed, {
          contentVersion: CONTENT_VERSION,
          savedAt: 0,
          from: 'v2',
        }),
      ).toThrow('stateVersion 必须是正整数');
      expect(malformed).toEqual(before);
    }
  });

  it('月度师徒遍历使用副本，连续叛离不会跳过弟子', () => {
    const disciples = ['甲', '乙', '丙'].map((name) => ({
      id: name,
      npcId: name,
      name,
      bond: -40,
      days: 0,
      alive: true,
    }));
    const state = fresh({
      month: 1,
      xun: 2,
      school: { name: '严庐', rule: 'yan', rep: 0 },
      arrears: 1,
      disciples,
      disciplesOut: [],
    });
    state.meta.rngState = 0;
    const { state: next } = apply(
      state,
      cmdAdvanceXun,
      { n: 1 },
      {
        content: CONTENT,
        now: () => 0,
      },
    );
    expect(toLegacyView(next).disciples).toEqual([]);
    expect(
      (toLegacyView(next).disciplesOut as { npcId: string }[]).map((row) => row.npcId).sort(),
    ).toEqual(['丙', '乙', '甲']);
  });

  it('legacy 域缺失或不是对象时视图键枚举仍安全', () => {
    const state = createGame({ seed: 'view', contentVersion: CONTENT_VERSION });
    expect(Object.keys(gameView(state))).toContain('dungeonKnown');
    for (const legacy of [undefined, null, [], 42]) {
      state.domains.legacy = legacy;
      expect(Object.keys(gameView(state))).toContain('dungeonKnown');
      expect({ ...gameView(state) }).not.toHaveProperty('legacy');
    }
  });
});
