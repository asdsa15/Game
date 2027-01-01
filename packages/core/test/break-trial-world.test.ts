import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/xian-mid.json' with { type: 'json' };
import {
  apply,
  breakTrialRecordOf,
  breakTrialRisks,
  breakTrialWorldView,
  cmdStartBreakTrial,
  cmdStepBreakTrial,
  migrateState,
  supplyFavorsView,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

const SLOT = 'qingyue_herb_gap:1';
const opts = { content: CONTENT, now: () => 0, contentDraw: true };

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    {
      ...(fixture.state as Record<string, unknown>),
      xRealm: 1,
      xStage: 8,
      xiuwei: 150,
      root: 'true_',
      rootEls: ['water'],
      gongfa: ['juqi'],
      daogong: 'juqi',
      body: 'plain',
      trib: null,
      breakRitual: null,
      prep: null,
      hp: 100,
      hpMax: 100,
      karma: 0,
      npcs: { yaochenzi: { id: 'yaochenzi', met: true, fav: 10 } },
      ...overrides,
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'c4-trial' },
  );
}

function activeFavor() {
  return {
    slotId: SLOT,
    buyer: 'yaochenzi',
    waivedReward: 70,
    createdTurn: 2,
    expiresTurn: 9999,
    status: 'active',
  };
}

function start(state: GameState): GameState {
  return apply(state, cmdStartBreakTrial, undefined, opts).state;
}

function step(state: GameState, action: 'push' | 'steady' | 'retreat'): GameState {
  return apply(state, cmdStepBreakTrial, { action }, opts).state;
}

/** 为对照演算固定风险序列 ['peril','peril','steady']，不依赖种子扫描。 */
function fixedRisks(state: GameState): GameState {
  const view = toLegacyView(state);
  const record = breakTrialRecordOf(view);
  if (!record) throw new Error('试炼尚未开始');
  const flags = { ...(view.flags as Record<string, unknown>) };
  flags.breakTrial = { ...record, state: { ...record.state, risks: ['peril', 'peril', 'steady'] } };
  return {
    ...state,
    domains: {
      ...state.domains,
      meta: { ...(state.domains.meta as Record<string, unknown>), flags },
    },
  };
}

describe('C4 · 新试炼切入真实破境', () => {
  it('风险序列按种子/本境/尝试固化，准备与照应先落账', () => {
    expect(breakTrialRisks('c4-trial', 1, 1)).toEqual(breakTrialRisks('c4-trial', 1, 1));
    const ready = fresh({
      flags: { supplyFavors: [activeFavor()] },
      prep: { place: 'cave', pill: null, guard: null, favor: SLOT },
    });
    const opened = start(ready);
    const view = toLegacyView(opened);
    const record = breakTrialRecordOf(view);
    expect(record).toMatchObject({ realm: 1, attempt: 1, favorSlot: 'yaochenzi' });
    expect(record?.state.risks).toEqual(breakTrialRisks('c4-trial', 1, 1));
    expect(record?.state.prepCount).toBe(2);
    expect(record?.state.mitigationLeft).toBe(1);
    expect(supplyFavorsView(view)[0]).toMatchObject({ status: 'used', usedKind: 'before' });
    expect(breakTrialWorldView(view).active).toBe(true);
    // 再次开启被拒
    const again = start(opened);
    expect(breakTrialRecordOf(toLegacyView(again))?.attempt).toBe(1);
  });

  it('连续凶险两次求进判败；用一次抵消后仍可过关', () => {
    const base = fresh();
    const failRun = step(step(fixedRisks(start(base)), 'push'), 'push');
    const failView = toLegacyView(failRun);
    expect(failView.breakPop).toMatchObject({ fail: true });
    expect(breakTrialRecordOf(failView)).toBeNull();

    // 照应抵消一次失稳：push + push（第一次被抵消）→ 第二次虽失稳 1 但未越线，直接过关晋升
    const favorRun = fresh({
      flags: { supplyFavors: [activeFavor()] },
      prep: { place: 'cave', pill: null, guard: null, favor: SLOT },
    });
    let s = fixedRisks(start(favorRun));
    s = step(s, 'push');
    expect(breakTrialRecordOf(toLegacyView(s))?.state.instability).toBe(0);
    expect(breakTrialRecordOf(toLegacyView(s))?.state.mitigationLeft).toBe(0);
    s = step(s, 'push');
    const win = toLegacyView(s);
    expect(breakTrialRecordOf(win)).toBeNull();
    expect(Number(win.xRealm)).toBe(2);
    expect(Number(win.xStage)).toBe(0);
  });

  it('收功保留九成修为并推进一旬', () => {
    const opened = start(fresh());
    const xunBefore = opened.meta.xun;
    const out = step(opened, 'retreat');
    const view = toLegacyView(out);
    expect(breakTrialRecordOf(view)).toBeNull();
    expect(Number(view.xiuwei)).toBe(135);
    expect(out.meta.xun).toBe(xunBefore + 1);
  });

  it('非大境不能开启试炼，稳行无准备时拒绝且不推进步骤', () => {
    const small = start(fresh({ xStage: 4 }));
    expect(breakTrialRecordOf(toLegacyView(small))).toBeNull();
    const opened = start(fresh({ prep: { place: 'wild', pill: null, guard: null } }));
    const before = breakTrialRecordOf(toLegacyView(opened))?.state.step;
    const noPrep = apply(opened, cmdStepBreakTrial, { action: 'steady' }, opts).state;
    expect(breakTrialRecordOf(toLegacyView(noPrep))?.state.step).toBe(before);
  });
});
