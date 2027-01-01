import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/xian-early.json' with { type: 'json' };
import {
  apply,
  breakStatusOf,
  cmdCultivate,
  cmdMeditate,
  cultivateTimingOf,
  migrateState,
  periodOf,
  urgentMatterOf,
  type Command,
  type GameState,
} from '../src/index.ts';

const base = fixture.state as Record<string, unknown>;

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...structuredClone(base), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '1' },
  );
}

function run<A>(state: GameState, command: Command<A>, args?: A): GameState {
  return apply(state, command, args, { content: CONTENT, now: () => 0 }).state;
}

function option(view: ReturnType<typeof cultivateTimingOf>, id: string) {
  const found = view.options.find((item) => item.id === id);
  if (!found) throw new Error(`缺少时长选项 ${id}`);
  return found;
}

describe('B8 修行时长与真实期限', () => {
  it('打坐到月末与长闭关的到达预览按当前旬/对齐上旬计算，并与真实命令一致', () => {
    const state = fresh({
      xRealm: 2,
      xStage: 0,
      xiuwei: 0,
      xiuAcc: 0,
      age: 30,
      lifeMax: 400,
      year: 388,
      month: 1,
      xun: 2,
      timed: null,
    });

    const view = cultivateTimingOf(state, CONTENT, { years: 1 });
    expect(option(view, 'xun').arrival).toBe('→ 第388年 2月上旬');
    expect(option(view, 'month').arrival).toBe('→ 第388年 2月上旬');
    expect(option(view, 'meditate').arrival).toContain('第389年 1月上旬（1 年；');

    const meditated = run(state, cmdMeditate, { years: 1 });
    expect(periodOf(meditated)).toEqual({ year: 389, month: 1, xun: 0 });

    const xun1 = fresh({
      xRealm: 2,
      xStage: 0,
      xiuwei: 0,
      xiuAcc: 0,
      age: 30,
      lifeMax: 400,
      year: 388,
      month: 1,
      xun: 1,
      timed: null,
    });
    expect(option(cultivateTimingOf(xun1, CONTENT), 'month').arrival).toBe('→ 第388年 2月上旬');
    expect(periodOf(run(xun1, cmdCultivate))).toEqual({ year: 388, month: 2, xun: 0 });
  });

  it('尚余两回合：月/旬可走，坐至境满与长闭关逐项禁用并写明期限', () => {
    const state = fresh({
      year: 388,
      month: 1,
      turn: 10,
      xun: 0,
      timed: { id: 'test_deadline', name: '灵田将熟', exp: 12 },
    });
    const view = cultivateTimingOf(state, CONTENT, { years: 1 });
    expect(urgentMatterOf(state)).toBeNull();
    expect(view.urgent).toBeNull();
    expect(option(view, 'xun').enabled).toBe(true);
    expect(option(view, 'month').enabled).toBe(true);
    expect(option(view, 'full').enabled).toBe(false);
    expect(option(view, 'full').disabledReason).toContain('灵田将熟');
    expect(option(view, 'meditate').enabled).toBe(false);
    expect(option(view, 'meditate').disabledReason).toContain('灵田将熟');
    expect(view.blockLong).toBe(true);
  });

  it('期限尚远：按闭关最大月数逐项核对，长闭关不足全程时禁用', () => {
    const state = fresh({
      year: 388,
      month: 1,
      turn: 10,
      xun: 0,
      timed: { id: 'test_deadline', name: '远行归期', exp: 34 },
    });
    const twoYears = cultivateTimingOf(state, CONTENT, { years: 2 });
    expect(option(twoYears, 'month').enabled).toBe(true);
    expect(option(twoYears, 'meditate').enabled).toBe(true);
    expect(option(twoYears, 'meditate').disabledReason).toBeUndefined();
    expect(option(twoYears, 'full').enabled).toBe(false);

    const threeYears = cultivateTimingOf(state, CONTENT, { years: 3 });
    expect(option(threeYears, 'meditate').enabled).toBe(false);
    expect(option(threeYears, 'meditate').disabledReason).toContain('远行归期');
    expect(urgentMatterOf(state)).toBeNull();
  });

  it('最后回合：xun=2 时连静候也会越过期限；xun=1 时仅不跨月的静候可选', () => {
    const timed = { id: 'test_deadline', name: '本回合末的缘', exp: 10 };
    const lastXun2 = fresh({ year: 388, month: 1, turn: 10, xun: 2, timed });
    const view2 = cultivateTimingOf(lastXun2, CONTENT, { years: 1 });
    for (const id of ['xun', 'month', 'full', 'meditate']) {
      expect(option(view2, id).enabled).toBe(false);
      expect(option(view2, id).disabledReason).toContain('本回合末的缘');
    }
    expect(view2.urgent?.id).toBe('timed:test_deadline');

    const lastXun1 = fresh({ year: 388, month: 1, turn: 10, xun: 1, timed });
    const view1 = cultivateTimingOf(lastXun1, CONTENT, { years: 1 });
    expect(option(view1, 'xun').enabled).toBe(true);
    expect(option(view1, 'xun').disabledReason).toBeUndefined();
    expect(option(view1, 'month').enabled).toBe(false);
    expect(option(view1, 'full').enabled).toBe(false);
    expect(option(view1, 'meditate').enabled).toBe(false);
  });

  it('秘境窗口按 exp>turn 即关闭的口径核对，比 timed 早一回合截止', () => {
    const state = fresh({ year: 388, month: 1, turn: 10, xun: 1, timed: null });
    state.domains.encounter = {
      ...(state.domains.encounter as object),
      dungeonWindow: { d1: 11 },
    };
    const view = cultivateTimingOf(state, CONTENT, { years: 1 });
    expect(option(view, 'xun').enabled).toBe(true);
    expect(option(view, 'month').enabled).toBe(false);
    expect(option(view, 'month').disabledReason).toContain('秘境开启中');
    expect(option(view, 'full').enabled).toBe(false);
    expect(option(view, 'meditate').enabled).toBe(false);
    expect(urgentMatterOf(state)?.id).toBe('dungeon:d1');
  });

  it('无期限时四停点按真实资格开放；资源已满时不再诱导坐至境满或长闭关空耗', () => {
    const open = fresh({ xRealm: 2, xStage: 0, xiuwei: 0, age: 30, lifeMax: 400, timed: null });
    const view = cultivateTimingOf(open, CONTENT, { years: 1 });
    for (const id of ['xun', 'month', 'full', 'meditate']) {
      expect(option(view, id).enabled).toBe(true);
    }
    expect(view.blockLong).toBe(false);

    const full = fresh({ xRealm: 0, xStage: 0, xiuwei: 999999, xun: 0, timed: null });
    const fullView = cultivateTimingOf(full, CONTENT, { years: 1 });
    expect(option(fullView, 'xun').enabled).toBe(true);
    expect(option(fullView, 'month').enabled).toBe(true);
    expect(option(fullView, 'full').enabled).toBe(false);
    expect(option(fullView, 'full').disabledReason).toContain('本境已修为满');
    expect(option(fullView, 'meditate').enabled).toBe(false);
    expect(option(fullView, 'meditate').disabledReason).toContain('本境已修为满');
    expect(fullView.blockLong).toBe(true);
  });

  it('已接供药订单按真实截止月挡住连续修行，交货后恢复', () => {
    const supplySlot = (status = 'open') => ({
      version: 1,
      nextOrder: 2,
      slots: [
        {
          id: 'qingyue_herb_gap:1',
          kind: 'supply_gap',
          region: 'qingyue',
          place: 'yaowang_gate',
          title: '青岳缺药',
          desc: '测试',
          need: 6,
          have: 4,
          deadlineYear: 1,
          deadlineMonth: 5,
          status,
          buyer: 'yaochenzi',
          order: 1,
          createdTurn: 2,
          playerOrder: { status: 'accepted', acceptedTurn: 2, contributed: 0 },
        },
      ],
    });
    // 三月接单、五月截止：还能过到四月，不能坐至境满或长闭关。
    const inMonth3 = fresh({
      year: 1,
      month: 3,
      xun: 0,
      turn: 6,
      timed: null,
      worldFocus: supplySlot(),
    });
    const view3 = cultivateTimingOf(inMonth3, CONTENT, { years: 1 });
    expect(view3.urgent?.id).toBe('supply:qingyue_herb_gap:1');
    expect(option(view3, 'xun').enabled).toBe(true);
    expect(option(view3, 'month').enabled).toBe(true);
    expect(option(view3, 'full').enabled).toBe(false);
    expect(option(view3, 'full').disabledReason).toContain('青岳缺药');
    expect(option(view3, 'meditate').enabled).toBe(false);
    expect(option(view3, 'meditate').disabledReason).toContain('青岳缺药');
    expect(view3.blockLong).toBe(true);

    // 四月：跨月即进入截止月，连打坐到月末都不再开放，只留本月内静候。
    const inMonth4 = fresh({
      year: 1,
      month: 4,
      xun: 0,
      turn: 9,
      timed: null,
      worldFocus: supplySlot(),
    });
    const view4 = cultivateTimingOf(inMonth4, CONTENT, { years: 1 });
    expect(option(view4, 'xun').enabled).toBe(true);
    for (const id of ['month', 'full', 'meditate']) {
      expect(option(view4, id).enabled).toBe(false);
      expect(option(view4, id).disabledReason).toContain('青岳缺药');
    }
    expect(urgentMatterOf(inMonth4)?.id).toBe('supply:qingyue_herb_gap:1');

    // 缺口已满、订单收束后不再挡住长坐。
    const closed = fresh({
      year: 1,
      month: 4,
      xun: 0,
      turn: 9,
      timed: null,
      worldFocus: supplySlot('filled'),
    });
    const closedView = cultivateTimingOf(closed, CONTENT, { years: 1 });
    for (const id of ['xun', 'month', 'full', 'meditate']) {
      expect(option(closedView, id).enabled).toBe(true);
    }
    expect(urgentMatterOf(closed)).toBeNull();
  });

  it('破境状态把天劫余威与越界阶段计入真实阻碍，不再报可破境', () => {
    const ready = fresh({ xRealm: 0, xStage: 0, xiuwei: 999999, xun: 0, timed: null });
    const open = breakStatusOf(ready, CONTENT);
    expect(open.ready).toBe(true);

    const locked = structuredClone(ready);
    (locked.domains.cultivate as Record<string, unknown>).tribLock = 4;
    const lockView = breakStatusOf(locked, CONTENT);
    expect(lockView.ready).toBe(false);
    expect(lockView.missing).toContain('天劫余威未散');
    expect(
      lockView.lines.find((item) => item.line === 'xian')?.gate.map((row) => row.id),
    ).toContain('triblock');

    const invalidStage = fresh({ xRealm: 0, xStage: 99, xiuwei: 999999, xun: 0, timed: null });
    const stageView = breakStatusOf(invalidStage, CONTENT);
    expect(stageView.ready).toBe(false);
    expect(stageView.missing).toContain('仙道阶段已越界');
  });
});
