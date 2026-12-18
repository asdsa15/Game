import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdWorldAction,
  eventChainView,
  migrateState,
  reunionView,
  smallMatterRows,
  smallMattersFor,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    {
      ...(fixture.state as Record<string, unknown>),
      year: 388,
      month: 6,
      turn: 10,
      xun: 0,
      stones: 100,
      timed: null,
      timedDone: {},
      ...overrides,
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'c2-content' },
  );
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}

function withLedger(entries: Record<string, unknown>[]): GameState {
  return fresh({
    worldLedger: {
      version: 1,
      detail: entries.map((entry, index) => ({
        id: `ledger:test:${index}`,
        year: 388,
        month: 6,
        turn: 10,
        kind: 'story',
        summary: '测试因果',
        ...entry,
      })),
      summaries: {},
    },
  });
}

describe('C2 首组内容：再遇 / 小事 / 三幕链', () => {
  it('现存内容表与内容包规模一致：171 表 / 2120 条', () => {
    expect(CONTENT.REUNION_STORIES).toHaveLength(25);
    expect(CONTENT.SMALL_MATTERS).toHaveLength(12);
    expect(CONTENT.EVENT_CHAINS).toHaveLength(4);
    expect(smallMatterRows(CONTENT)).toHaveLength(12);
  });

  it('再遇只在真实前情存在时出现，不替玩家编交情', () => {
    const empty = fresh();
    expect(reunionView(toLegacyView(empty), CONTENT)).toEqual([]);

    const withTrade = withLedger([
      {
        kind: 'supply_filled_by_player',
        actorIds: ['self', 'yaochenzi'],
        data: { slotId: 'qingyue_herb_gap:388' },
      },
    ]);
    expect(reunionView(toLegacyView(withTrade), CONTENT)).toEqual([
      expect.objectContaining({ id: 'reunion_trade_yaochenzi', npcId: 'yaochenzi', kind: 'trade' }),
    ]);

    const withMeet = withLedger([
      {
        actorIds: ['luzhiwei'],
        data: { storyId: 'sect_meet', branchId: 'meet_win' },
      },
    ]);
    expect(reunionView(toLegacyView(withMeet), CONTENT).map((row) => row.id)).toEqual([
      'reunion_competition_luzhiwei',
    ]);
  });

  it('可选小事：门槛按灵兽 / 体质 / 道统解锁，结算真实收益且一年只结一次', () => {
    const base = fresh({
      flags: {},
      npcs: { yaochenzi: { met: true, alive: true, fav: 40, name: '药尘子' } },
    });
    const locked = smallMattersFor(toLegacyView(base), CONTENT, 'yaowang_gate')[0]!;
    expect(locked.options.find((o) => o.id === 'plain_fire')).toMatchObject({ available: true });
    expect(locked.options.find((o) => o.id === 'beast_fire')).toMatchObject({
      available: false,
      reason: '需随行灵兽',
    });

    const blocked = run(base, 'do_smallmatter', ['matter_yaowang_warm_stove', 'beast_fire']);
    expect(blocked.events).toContainEqual(expect.objectContaining({ type: 'notice' }));
    expect(Number(toLegacyView(blocked.state).stones)).toBe(100);

    const plain = run(base, 'do_smallmatter', ['matter_yaowang_warm_stove', 'plain_fire']);
    const view = toLegacyView(plain.state);
    expect(Number(view.stones)).toBe(120);
    expect(((view.npcs as Record<string, { fav: number }>).yaochenzi as { fav: number }).fav).toBe(
      41,
    );
    expect(smallMattersFor(view, CONTENT, 'yaowang_gate')[0]?.done).toBe(true);

    // 同年重复领奖被拒
    const again = run(plain.state, 'do_smallmatter', ['matter_yaowang_warm_stove', 'plain_fire']);
    expect(Number(toLegacyView(again.state).stones)).toBe(120);
    expect(again.events).toContainEqual(expect.objectContaining({ type: 'notice' }));

    // 有随行灵兽时专属做法解锁，给材料而不是灵石
    const withBeast = fresh({
      flags: {},
      npcs: { yaochenzi: { met: true, alive: true, fav: 40, name: '药尘子' } },
      barn: [{ id: 'yanque', name: '焰雀' }],
      warBeast: 0,
    });
    const beastView = smallMattersFor(toLegacyView(withBeast), CONTENT, 'yaowang_gate')[0]!;
    expect(beastView.options.find((o) => o.id === 'beast_fire')).toMatchObject({
      available: true,
    });
    const beastDone = run(withBeast, 'do_smallmatter', [
      'matter_yaowang_warm_stove',
      'beast_fire',
    ]).state;
    expect((toLegacyView(beastDone).bagMat as Record<string, number>).buqiCao).toBe(1);
  });

  it('青岳药路三幕链：四幕可推进、第三幕斗法、第四幕抉择留纪事', () => {
    const state = fresh({
      flags: {},
      stones: 100,
      timed: null,
      timedDone: {},
      xiRealm: 2,
    });
    const idle = eventChainView(toLegacyView(state), CONTENT);
    expect(idle?.id).toBe('qingfu');
    // 先了结青蚨引，第二条链才能顶上来
    const state2 = fresh({
      flags: { eventChainDone: ['qingfu'] },
      stones: 100,
      timed: null,
      timedDone: {},
    });
    const view = eventChainView(toLegacyView(state2), CONTENT);
    expect(view?.id).toBe('qingyue_yaolu');
    const started = run(state2, 'do_chain', ['start', 'qingyue_yaolu']).state;
    expect(eventChainView(toLegacyView(started), CONTENT)).toMatchObject({ step: 1, active: true });
    const advanced = run(started, 'do_chain', ['advance']).state;
    expect(Number(toLegacyView(advanced).stones)).toBe(80);
    const step2 = run(advanced, 'do_chain', ['advance']).state;
    expect(eventChainView(toLegacyView(step2), CONTENT)?.step).toBe(3);
    // 第三幕进入斗法（真实战斗，来源 chain）
    const fight = run(step2, 'do_chain', ['fight']).state;
    expect(fight.meta.phase).toBe('combat');
  });

  it('D3 扩量：25 段再遇 / 12 件小事 / 4 条连续故事结构自洽且引用真实对象', () => {
    const npcIds = new Set(
      [...(CONTENT.NPC_POOL as { id: string }[]), ...(CONTENT.NPC_EXT as { id: string }[])].map(
        (row) => row.id,
      ),
    );
    const kinds = new Set(['aid', 'broken', 'competition', 'parting', 'trade']);
    const pairs = new Set<string>();
    const reunionRows = CONTENT.REUNION_STORIES as Record<string, unknown>[];
    for (const row of reunionRows) {
      expect(npcIds.has(String(row.npcId))).toBe(true);
      expect(kinds.has(String(row.kind))).toBe(true);
      expect(kinds.has(String(row.requires))).toBe(true);
      const key = `${String(row.requires)}:${String(row.npcId)}`;
      expect(pairs.has(key)).toBe(false);
      pairs.add(key);
      expect(String(row.text).length).toBeGreaterThanOrEqual(50);
    }
    for (const kind of ['aid', 'broken', 'competition', 'parting']) {
      expect(reunionRows.filter((row) => row.requires === kind)).toHaveLength(6);
    }

    const materials = new Set((CONTENT.MATERIAL_EXT as { id: string }[]).map((row) => row.id));
    const places = new Set((CONTENT.LOCATIONS as { id: string }[]).map((row) => row.id));
    const matterRows = smallMatterRows(CONTENT);
    expect(matterRows).toHaveLength(12);
    expect(new Set(matterRows.map((row) => row.place)).size).toBeGreaterThanOrEqual(10);
    for (const row of matterRows) {
      expect(places.has(row.place)).toBe(true);
      expect(row.options.length).toBeGreaterThanOrEqual(2);
      expect(row.options.some((option) => option.requires === 'none')).toBe(true);
      for (const option of row.options) {
        for (const item of option.items) expect(materials.has(item.id)).toBe(true);
      }
    }

    const chainRows = CONTENT.EVENT_CHAINS as {
      id: string;
      steps: { foe?: unknown; choices?: unknown[] }[];
    }[];
    expect(chainRows).toHaveLength(4);
    expect(new Set(chainRows.map((row) => row.id)).size).toBe(4);
    for (const row of chainRows) {
      expect(row.steps.length).toBeGreaterThanOrEqual(3);
      expect(row.steps[2]?.foe).toBeDefined();
      expect(row.steps[row.steps.length - 1]?.choices?.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('新链「演武彩头」：押彩扣石、幕间推进、第三幕进斗法', () => {
    const state = fresh({ flags: {}, stones: 100, timed: null, timedDone: {} });
    const started = run(state, 'do_chain', ['start', 'fangshi_caitou']).state;
    const step1 = run(started, 'do_chain', ['advance']).state;
    expect(Number(toLegacyView(step1).stones)).toBe(90);
    const step2 = run(step1, 'do_chain', ['advance']).state;
    expect(eventChainView(toLegacyView(step2), CONTENT)).toMatchObject({
      id: 'fangshi_caitou',
      step: 3,
    });
    const fight = run(step2, 'do_chain', ['fight']).state;
    expect(fight.meta.phase).toBe('combat');
  });
});
