import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  buyPriceOf,
  cmdWorldAction,
  migrateState,
  salePriceRow,
  sellUnitPriceOf,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

type Row = Record<string, unknown>;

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
  options: { content?: Record<string, unknown>; isolateWorld?: boolean } = {},
) {
  return apply(
    state,
    cmdWorldAction,
    { name, args },
    {
      content: options.content ?? CONTENT,
      now: () => 0,
      ...(options.isolateWorld === undefined ? {} : { isolateWorld: options.isolateWorld }),
    },
  );
}

function tableRows(key: string): Row[] {
  return CONTENT[key] as Row[];
}

function rowOf(key: string, id: string): Row | undefined {
  return tableRows(key).find((row) => row.id === id);
}

function bundleOf(row: Row): number {
  return Math.max(1, Math.trunc(Number(row.bundle ?? 1)));
}

function shopRow(id: string): Row | undefined {
  return rowOf('SHOP', id);
}

function sellQuote(id: string, sourceKey: string): Row | undefined {
  return salePriceRow(rowOf(sourceKey, id), shopRow(id));
}

describe('经济止血：买卖闭环不变量', () => {
  it('所有可购买商品按件 buyback 不高于单位售价', () => {
    for (const key of ['SHOP', 'MATERIAL_EXT', 'PILL_EXT']) {
      for (const row of tableRows(key)) {
        if (typeof row.price !== 'number') continue;
        const unitPrice = Number(row.price) / bundleOf(row);
        expect(Number(row.buyback)).toBeLessThanOrEqual(unitPrice);
      }
    }
  });

  it('买整包后逐件卖清，回收总额不超过买价', () => {
    for (const row of tableRows('SHOP')) {
      if (typeof row.price !== 'number') continue;
      const quote = salePriceRow(row, row);
      expect(quote).toBeDefined();
      const recovered = sellUnitPriceOf(quote) * bundleOf(row);
      expect(recovered).toBeLessThanOrEqual(Number(row.price));
    }
  });

  it('五条出售命令对同一件商品给出同一按件价', () => {
    const cases: Array<[string, string, Record<string, unknown>, number]> = [
      ['do_sellitem', 'pillHp', { bag: { pillHp: 1 } }, 7],
      ['do_sellch', 'pillHp', { bag: { pillHp: 1 } }, 7],
      ['do_selldan', 'pillHp', { bag: { pillHp: 1 } }, 7],
      ['do_selltal', 'fuHuo', { talismans: { fuHuo: 1 } }, 18],
      ['do_sellmat', 'lanyouCao', { bagMat: { lanyouCao: 1 } }, 6],
    ];
    for (const [command, id, bags, expected] of cases) {
      const result = run(fresh({ stones: 0, ...bags }), command, [id]);
      const view = toLegacyView(result.state);
      const quote = command === 'do_selltal' ? sellQuote(id, 'TALISMANS') : sellQuote(id, 'SHOP');
      expect(quote).toBeDefined();
      const rawPrice = sellUnitPriceOf(quote);
      const talCap = (CONTENT.COMBAT_BALANCE as { talismanBuyback?: Record<string, number> })
        ?.talismanBuyback?.[id];
      const liveExpected =
        command === 'do_selltal' && typeof talCap === 'number'
          ? Math.min(rawPrice, talCap)
          : rawPrice;
      expect(liveExpected).toBe(expected);
      expect(view.stones).toBe(expected);
    }
  });

  it('香客代卖与坊市同价，买三丸回春丹后不得净赚', () => {
    let state = fresh({ cultivation: 'shen', stones: 50, bag: {}, sect: { rank: 0 } });
    state = run(state, 'do_buy', ['pillHp']).state;
    expect(toLegacyView(state).stones).toBe(0);
    for (let i = 0; i < 3; i++) state = run(state, 'do_miaosell', ['pillHp', 'pill']).state;
    expect(toLegacyView(state).stones).toBe(21);
  });

  it('香客代卖对非神道不可用，也不绕过摊位月限', () => {
    const blocked = run(
      fresh({ cultivation: 'xian', stones: 0, bag: { pillHp: 1 } }),
      'do_miaosell',
      ['pillHp', 'pill'],
    );
    expect(toLegacyView(blocked.state).stones).toBe(0);
    expect(blocked.events).toContainEqual(
      expect.objectContaining({ type: 'notice', text: '此术唯神道可用' }),
    );

    const full = run(
      fresh({ cultivation: 'shen', stones: 0, bag: { pillHp: 1 }, sellMonth: { market: 5 } }),
      'do_miaosell',
      ['pillHp', 'pill'],
    );
    expect(toLegacyView(full.state).stones).toBe(0);
    expect((toLegacyView(full.state).bag as Record<string, number>).pillHp).toBe(1);
  });

  it('买三丸回春丹卖三丸只得 21，买十株蓝幽草卖十株只得 60', () => {
    let pills = fresh({ stones: 50, bag: {}, sellMonth: { market: 0 } });
    pills = run(pills, 'do_buy', ['pillHp']).state;
    expect(toLegacyView(pills).stones).toBe(0);
    for (let i = 0; i < 3; i++) pills = run(pills, 'do_selldan', ['pillHp']).state;
    expect(toLegacyView(pills).stones).toBe(21);

    let mats = fresh({ stones: 133, bagMat: {}, sellMonth: { market: 0 }, sect: { rank: 10 } });
    mats = run(mats, 'do_buy', ['lanyouCao']).state;
    const bought = toLegacyView(mats);
    expect(bought.stones).toBe(0);
    expect((bought.bagMat as Record<string, number>).lanyouCao).toBe(10);
    expect((bought.bag as Record<string, number>).lanyouCao).toBeUndefined();
    for (let i = 0; i < 10; i++) mats = run(mats, 'do_sellmat', ['lanyouCao']).state;
    expect(toLegacyView(mats).stones).toBe(60);
  });

  it('isolateWorld 两种模式都不会把套利放出来', () => {
    const isolated = fresh({ stones: 50, bag: {}, sellMonth: { market: 0 } });
    const bought = run(isolated, 'do_buy', ['pillHp'], { isolateWorld: true }).state;
    expect((toLegacyView(bought).bag as Record<string, number>).pillHp).toBe(1);
    const sold = run(bought, 'do_selldan', ['pillHp'], { isolateWorld: true }).state;
    expect(toLegacyView(sold).stones).toBe(30);
  });

  it('坊市摊位月限为 5 + 宗门位阶，超限不扣货', () => {
    const blocked = run(
      fresh({ stones: 0, bag: { pillHp: 1 }, sellMonth: { market: 5 }, sect: { rank: 0 } }),
      'do_selldan',
      ['pillHp'],
    );
    expect(toLegacyView(blocked.state).stones).toBe(0);
    expect((toLegacyView(blocked.state).bag as Record<string, number>).pillHp).toBe(1);
    expect(blocked.events).toContainEqual(
      expect.objectContaining({ type: 'notice', text: '坊市摊位本月已满' }),
    );

    const allowed = run(
      fresh({ stones: 0, bag: { pillHp: 1 }, sellMonth: { market: 6 }, sect: { rank: 2 } }),
      'do_selldan',
      ['pillHp'],
    );
    expect(toLegacyView(allowed.state).stones).toBe(7);
  });

  it('买入价与 core 展示口径一致，材料有季节与善恶系数', () => {
    const row = rowOf('SHOP', 'lanyouCao')!;
    const base = buyPriceOf(row, { isolateWorld: false, month: 1 });
    const winter = buyPriceOf(row, { isolateWorld: false, month: 12 });
    expect(winter).not.toBe(base);
    expect(buyPriceOf(row, { isolateWorld: true, month: 12 })).toBe(
      buyPriceOf(row, { isolateWorld: true, month: 1 }),
    );
  });
});
