import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  clanMonthlyPreview,
  cmdWorldAction,
  getTrialMilestones,
  migrateState,
  shenxingMortalOf,
  tianjiangDutyPerksFromView,
  toLegacyView,
  trialStarFor,
  type GameState,
} from '../src/index.ts';
import { settleTianjiangMonth } from '../src/rules/tianjiang.ts';

const options = { content: CONTENT, now: () => 0 };
const view = (state: GameState): Record<string, unknown> =>
  toLegacyView(state) as Record<string, unknown>;

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), cultivation: 'shen', ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'feat3' },
  );
}

function run(state: GameState, name: string, args: unknown[]) {
  return apply(state, cmdWorldAction, { name, args }, options);
}

const dutyIds = (state: GameState): string[] => {
  const flags = view(state).flags as Record<string, unknown> | undefined;
  return Array.isArray(flags?.tianjiangDuty) ? flags!.tianjiangDuty.map(String) : [];
};

describe('Feat-3 · 四司差事', () => {
  it('位阶 1/3/5 各开一席；同一司只容一员；满席拒绝', () => {
    const rank1 = fresh({ miaoUp: { order: { rank: 1 } }, xianghuo: 5000, merit: 500 });
    const first = run(rank1, 'do_tianjiang', ['duty', 'xuan_tan']).state;
    expect(dutyIds(first)).toEqual(['xuan_tan']);
    // rank 1 只有一席
    expect(() => run(first, 'do_tianjiang', ['duty', 'zhen_yue'])).toThrow(/席位已满/);

    const rank3 = fresh({ miaoUp: { order: { rank: 3 } }, xianghuo: 5000, merit: 500 });
    const a = run(rank3, 'do_tianjiang', ['duty', 'xuan_tan']).state;
    expect(() => run(a, 'do_tianjiang', ['duty', 'qing_feng'])).toThrow(/已有僚属当值/);
    const b = run(a, 'do_tianjiang', ['duty', 'zhen_yue']).state;
    expect(dutyIds(b)).toEqual(['xuan_tan', 'zhen_yue']);
    expect(() => run(b, 'do_tianjiang', ['duty', 'si_ming'])).toThrow(/席位已满/);

    const released = run(b, 'do_tianjiang', ['unduty', 'xuan_tan']).state;
    expect(dutyIds(released)).toEqual(['zhen_yue']);
  });

  it('月供逐席扣香火，供不上者解职；被动按司合计', () => {
    const rich = fresh({
      xianghuo: 800,
      flags: { tianjiangDuty: ['xuan_tan', 'zhen_yue'] },
    });
    settleTianjiangMonth({
      s: rich,
      c: CONTENT,
      rng: { next: () => 0.5 },
      emit: () => undefined,
    } as never);
    expect(dutyIds(rich)).toEqual(['xuan_tan', 'zhen_yue']);
    expect(Number(view(rich).xianghuo)).toBe(800 - 54);

    const poor = fresh({
      xianghuo: 30,
      flags: { tianjiangDuty: ['xuan_tan', 'zhen_yue'] },
    });
    settleTianjiangMonth({
      s: poor,
      c: CONTENT,
      rng: { next: () => 0.5 },
      emit: () => undefined,
    } as never);
    expect(dutyIds(poor)).toEqual(['xuan_tan']);
    expect(Number(view(poor).xianghuo)).toBe(6);

    const perks = tianjiangDutyPerksFromView(
      { flags: { tianjiangDuty: ['xuan_tan', 'zhen_yue', 'hei_mian'] } },
      CONTENT,
    );
    expect(perks.encounterCut).toBeCloseTo(0.1);
    expect(perks.clanLuck).toBe(2);
    expect(perks.vowGrace).toBe(1);
  });
});

describe('Feat-3 · 神性人间修正', () => {
  it('档位越高，人间经营系数越低；仙道不受影响', () => {
    const major = shenxingMortalOf(
      { cultivation: 'shen', followers: 900, piety: 1.6, shenxingPoints: 80 },
      CONTENT,
    );
    expect(major.tier).toBe(3);
    expect(major.mul).toBeCloseTo(0.9);
    expect(major.clan).toBeCloseTo(0.9);

    const xian = shenxingMortalOf(
      { cultivation: 'xian', followers: 900, piety: 1.6, shenxingPoints: 80 },
      CONTENT,
    );
    expect(xian.tier).toBe(0);
    expect(xian.mul).toBe(1);
  });

  it('家族月产预览与月结共用同一修正口径', () => {
    const state = fresh({
      cultivation: 'shen',
      followers: 900,
      piety: 1.6,
      shenxingPoints: 80,
      clan: {
        name: '试剑族',
        lv: 1,
        pop: 200,
        luck: 10,
        founded: 1,
        ind: { farm: 0, work: 40, trade: 0, study: 0 },
        elder: 'shou',
        rules: [],
        projects: {},
      },
    });
    const base = clanMonthlyPreview(view(state), CONTENT);
    const eroded = clanMonthlyPreview(view(state), CONTENT, { stonePct: -0.1, luck: 0 });
    expect(base).not.toBeNull();
    expect(eroded).not.toBeNull();
    expect(eroded!.totalStones).toBeLessThan(base!.totalStones);
    expect(eroded!.mortalStonePct).toBeCloseTo(-0.1);
  });
});

describe('Feat-3 · 历练评星与累计领取', () => {
  it('余血决定星级：≥70% 三星、≥40% 两星、其余一星', () => {
    expect(trialStarFor(0.75, 3)).toBe(3);
    expect(trialStarFor(0.4, 3)).toBe(2);
    expect(trialStarFor(0.39, 3)).toBe(1);
  });

  it('累计星数达门槛后一键领取，重复领取拒绝', () => {
    const stars: Record<string, unknown> = {};
    for (const id of [
      'trial_qy_yejing',
      'trial_qy_luoyan',
      'trial_qy_yaowang',
      'trial_ny_fentian',
      'trial_ny_yanmai',
    ]) {
      stars[`trial:star:${id}`] = 1;
    }
    const state = fresh({ flags: stars, stones: 100 });
    const milestones = getTrialMilestones(state, CONTENT);
    expect(milestones.find((row) => row.id === 'stars_5')?.claimable).toBe(true);
    expect(milestones.find((row) => row.id === 'stars_15')?.claimable).toBe(false);

    const claimed = run(state, 'do_trialclaim', ['stars_5']).state;
    expect(Number(view(claimed).stones)).toBe(400);
    const flags = view(claimed).flags as Record<string, unknown>;
    expect(flags['trial:milestone:stars_5']).toBe(true);
    expect(() => run(claimed, 'do_trialclaim', ['stars_5'])).toThrow(/已领取/);
  });
});
