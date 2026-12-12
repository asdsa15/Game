import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdWorldAction,
  migrateState,
  requireCultivate,
  STATE_VERSION,
  toLegacyView,
  WORLD_ACTIONS,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  const legacy = { ...(fixture.state as Record<string, unknown>), ...overrides };
  return migrateState(legacy, {
    contentVersion: CONTENT_VERSION,
    savedAt: 0,
    from: 'legacy/bare',
    seed: '42',
  });
}
function run(
  state: GameState,
  name: string,
  args: unknown[] = [],
  content: Record<string, unknown> = CONTENT,
) {
  return apply(state, cmdWorldAction, { name, args }, { content, now: () => 0 });
}

describe('P2c 世界域命令', () => {
  it('世界动作注册表覆盖主要非 UI ACT', () => {
    expect(WORLD_ACTIONS.length).toBeGreaterThanOrEqual(70);
    expect(new Set(WORLD_ACTIONS).size).toBe(WORLD_ACTIONS.length);
  });

  it('未知世界动作明确报错，不静默成功', () => {
    expect(() => run(fresh(), 'not-a-real-action')).toThrow(/未知世界动作/);
  });

  it('买入扣款、入包并写月账', () => {
    const before = fresh({ stones: 1000, bag: {} });
    const result = run(before, 'do_buy', ['pillHp']);
    const view = toLegacyView(result.state);
    expect(view.stones).toBe(950);
    expect((view.bag as Record<string, number>).pillHp).toBe(3);
    expect((view.ledger as { expense: { label: string; amount: number }[] }).expense[0]).toEqual({
      label: '购 回春丹',
      amount: 50,
    });
  });

  it('材料出售按件回收且不写纪事', () => {
    const result = run(fresh({ stones: 0, bagMat: { lanyouCao: 2 } }), 'do_sellmat', ['lanyouCao']);
    const view = toLegacyView(result.state);
    expect(view.stones).toBe(6);
    expect((view.bagMat as Record<string, number>).lanyouCao).toBe(1);
    expect(result.events.filter((event) => event.type === 'log')).toHaveLength(0);
  });

  it('SHOP 的按件 buyback 优先于旧回收价，unit 透传账目与日志', () => {
    const content = {
      ...CONTENT,
      SHOP: (CONTENT.SHOP as Record<string, unknown>[]).map((row) =>
        row.id === 'lanyouCao'
          ? { ...row, buyback: 7, unit: '片' }
          : row.id === 'pillHp'
            ? { ...row, buyback: 11, unit: '丸' }
            : row.id === 'fuHuo'
              ? { ...row, buyback: 13, unit: '张' }
              : row,
      ),
    };
    const mat = run(
      fresh({ stones: 0, bagMat: { lanyouCao: 1 } }),
      'do_sellmat',
      ['lanyouCao'],
      content,
    );
    expect(toLegacyView(mat.state).stones).toBe(7);
    expect(toLegacyView(mat.state).ledger).toMatchObject({
      income: [{ label: '卖 蓝幽草（片）', amount: 7 }],
    });
    const pill = run(fresh({ stones: 0, bag: { pillHp: 1 } }), 'do_selldan', ['pillHp'], content);
    expect(toLegacyView(pill.state).stones).toBe(11);
    expect(pill.events).toContainEqual(
      expect.objectContaining({ type: 'log', text: expect.stringContaining('回春丹（丸）') }),
    );
    const tal = run(
      fresh({ stones: 0, talismans: { fuHuo: 1 } }),
      'do_selltal',
      ['fuHuo'],
      content,
    );
    expect(toLegacyView(tal.state).stones).toBe(13);
  });

  it('买入一单位按 bundle 入包并日志展示 unit，不改变旧价格', () => {
    const content = {
      ...CONTENT,
      SHOP: (CONTENT.SHOP as Record<string, unknown>[]).map((row) =>
        row.id === 'pillHp' ? { ...row, bundle: 3, unit: '丸' } : row,
      ),
    };
    const result = run(fresh({ stones: 1000, bag: {} }), 'do_buy', ['pillHp'], content);
    expect(toLegacyView(result.state).stones).toBe(950);
    expect((toLegacyView(result.state).bag as Record<string, number>).pillHp).toBe(3);
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'log', text: '购得「回春丹」 ×3（丸）。' }),
    );
  });

  it('符箓出售写摊位额度与最高售价', () => {
    const result = run(fresh({ stones: 0, talismans: { fuHuo: 2 } }), 'do_selltal', ['fuHuo']);
    const view = toLegacyView(result.state);
    expect(view.stones).toBe(18);
    expect((view.sellMonth as Record<string, number>).market).toBe(1);
    expect((view.tally as Record<string, number>).sellMax).toBe(18);
  });

  it('道书购买与阅读分别入架、推进旬并增加悟道', () => {
    let state = fresh({ stones: 2000, books: [] });
    state = run(state, 'do_buybook', ['xuanjing']).state;
    expect(toLegacyView(state).books).toEqual(['xuanjing']);
    const result = run(state, 'do_readbook', ['xuanjing']);
    expect(result.state.meta.xun).toBe(1);
    expect(toLegacyView(result.state).insightXp).toBe(1);
  });

  it('改修功法立即重算上限并提示境界上限', () => {
    const result = run(
      fresh({
        ownedGongfa: ['juqi', 'yufeng'],
        xRealm: 2,
        hp: 300,
        hpMax: 320,
        mp: 200,
        mpMax: 220,
      }),
      'do_setgf',
      ['yufeng'],
    );
    const view = toLegacyView(result.state);
    expect(requireCultivate(result.state).daogong).toBe('yufeng');
    expect(view.hpMax).not.toBe(320);
    expect(
      result.events.some((event) => event.type === 'log' && event.text.includes('练气圆满')),
    ).toBe(true);
  });

  it('数据驱动奇遇按固定种子结算功德与声望', () => {
    const result = run(fresh({ stones: 1000, merit: 0, fame: 0 }), 'do_enc', ['fenChai', 'split']);
    const view = toLegacyView(result.state);
    expect(view.merit).toBe(8);
    expect(view.fame).toBe(3);
    expect(result.state.meta.xun).toBe(1);
  });

  it('化香火钱受信众钱箱上限约束', () => {
    const result = run(
      fresh({ cultivation: 'shen', xianghuo: 800, followers: 500, stones: 0 }),
      'do_exch',
      ['max'],
    );
    const view = toLegacyView(result.state);
    expect(view.xianghuo).toBe(470);
    expect(view.stones).toBe(3);
    expect(view.xiangExchangeMonth).toBe(3);
  });

  it('获得双属神通写入类别与精确日志', () => {
    const result = run(fresh({ shenTong: [] }), 'do_st', [encodeURIComponent('顺平征（命术）')]);
    expect(requireCultivate(result.state).shenTong).toEqual(['顺平征（命术）']);
    expect(toLegacyView(result.state).stKind).toEqual({ '顺平征（命术）': '命术' });
    expect(
      result.events.some((event) => event.type === 'log' && event.text.includes('命术双属')),
    ).toBe(true);
  });

  it('真君结局写结局字段并进入 over', () => {
    const result = run(fresh({ cultivation: 'shen', pillar: 7, merit: 300 }), 'do_zhenjun');
    expect(result.state.meta.phase).toBe('over');
    expect(toLegacyView(result.state).endingId).toBe('shizun');
  });

  it('正道阵营旗标触发正道结局', () => {
    const result = run(
      fresh({ cultivation: 'shen', pillar: 7, merit: 300, flags: { zhengjue: 1 } }),
      'do_zhenjun',
    );
    expect(toLegacyView(result.state).endingId).toBe('zhengjue');
  });

  it('正道阵营商铺价降低 5%', () => {
    const result = run(fresh({ stones: 1000, bag: {}, merit: 100, karma: 0 }), 'do_buy', [
      'pillHp',
    ]);
    expect(toLegacyView(result.state).stones).toBe(952);
  });

  it('魔道阵营旗标触发魔道结局', () => {
    const result = run(
      fresh({ cultivation: 'shen', pillar: 7, merit: 0, karma: 300, flags: { mojue: 1 } }),
      'do_zhenjun',
    );
    expect(result.state.meta.phase).toBe('over');
    expect(toLegacyView(result.state).endingId).toBe('mojue');
  });

  it('宗门兑换按指定物品库存校验与扣除，其他物品不能补位', () => {
    const dan = run(
      fresh({ sect: { rank: 0, contrib: 0 }, bag: { pillHp: 3, pillMp: 5 } }),
      'do_sectdeal',
      ['dan'],
    );
    expect(toLegacyView(dan.state).bag).toMatchObject({ pillHp: 0, pillMp: 5 });
    expect(toLegacyView(dan.state).sect).toMatchObject({ contrib: 108 });

    const blocked = run(
      fresh({ sect: { rank: 0, contrib: 0 }, bag: { pillMp: 5 } }),
      'do_sectdeal',
      ['dan'],
    );
    expect(toLegacyView(blocked.state).bag).toEqual({ pillMp: 5 });
    expect(toLegacyView(blocked.state).sect).toMatchObject({ contrib: 0 });
    expect(blocked.events).toContainEqual(
      expect.objectContaining({ type: 'notice', text: '没有可交的东西' }),
    );

    const fu = run(
      fresh({ sect: { rank: 0, contrib: 0 }, talismans: { fuHuo: 5, fuLei: 4 } }),
      'do_sectdeal',
      ['fu'],
    );
    expect(toLegacyView(fu.state).talismans).toMatchObject({ fuHuo: 0, fuLei: 4 });
    expect(toLegacyView(fu.state).sect).toMatchObject({ contrib: 144 });
  });

  it('当前迁移链把经济、战斗、宗门字段放入对应域', () => {
    const state = fresh({
      stones: 123,
      combat: {
        foe: { name: '试敌', rank: 0, power: 1, hp: 1, hpMax: 1, trait: '', style: '' },
      },
      sect: { rank: 1 },
    });
    expect(state.meta.stateVersion).toBe(STATE_VERSION);
    expect(state.domains.economy).toMatchObject({ stones: 123 });
    expect(state.domains.combat).toMatchObject({ combat: { foe: { hp: 1 } } });
    expect(state.domains.sect).toMatchObject({ sect: { rank: 1 } });
  });
});
