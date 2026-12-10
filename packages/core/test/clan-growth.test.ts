import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  WORLD_ACTIONS,
  apply,
  clanMonthlyPreview,
  cmdWorldAction,
  migrateState,
  settleClanMonth,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

const options = { content: CONTENT, now: () => 0 };

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, options);
}

describe('Feat-1 家族闭环与月结/族议', () => {
  it('do_clanproject 与 do_clancouncil 已登记于 WORLD_ACTIONS，剩余 3 项项目起止文案正常触发', () => {
    expect(WORLD_ACTIONS).toContain('do_clanproject');
    expect(WORLD_ACTIONS).toContain('do_clancouncil');

    const state = fresh({
      stones: 10_000,
      clan: {
        name: '李',
        lv: 1,
        pop: 120,
        luck: 100,
        ident: 'di',
        rules: ['noKill'],
        founded: 1,
        ind: { farm: 0, work: 0, trade: 0, study: 0 },
        elder: 'shou',
        projects: {},
      },
    });
    const started = run(state, 'do_clanproject', ['marriage']);
    expect(
      started.events.some((event) => event.type === 'log' && event.text.includes('遣媒妁')),
    ).toBe(true);
    const clan = toLegacyView(started.state).clan as Record<string, unknown>;
    expect((clan.projects as Record<string, { left: number }>).marriage?.left).toBe(6);
  });

  it('clanMonthlyPreview 与 settleClanMonth 口径一致，族老与族规生效', () => {
    const baseState = fresh({
      stones: 1000,
      merit: 100,
      karma: 10,
      clan: {
        name: '李',
        lv: 1,
        pop: 100,
        luck: 50,
        ident: 'di',
        rules: ['noKill', 'noTrade'],
        founded: 1,
        ind: { farm: 40, work: 20, trade: 0, study: 20 },
        elder: 'shou',
        projects: { danfang: { left: 0, done: true } },
      },
    });
    const legacy = toLegacyView(baseState);
    const preview = clanMonthlyPreview({ ...legacy, turn: baseState.meta.turn }, CONTENT);
    expect(preview).not.toBeNull();
    expect(preview!.industries.farm?.herbCount).toBe(1);
    expect(preview!.industries.work?.stones).toBe(20);
    expect(preview!.industries.study?.insightXp).toBe(1);
    expect(preview!.facilityStones).toBe(8);
    expect(preview!.ruleEffects.every((r) => r.compliant)).toBe(true);
    expect(preview!.netLuck).toBeGreaterThan(0);

    const beforeStones = Number(legacy.stones);
    const beforeInsight = Number(legacy.insightXp ?? 0);
    settleClanMonth({
      s: baseState,
      c: CONTENT,
      rng: { next: () => 0.5 },
      emit: () => undefined,
    } as never);
    const after = toLegacyView(baseState);
    expect(Number(after.stones)).toBe(beforeStones + preview!.industryStones);
    expect(Number(after.insightXp)).toBe(beforeInsight + preview!.industryInsightXp);
    expect(Number((after.bagMat as Record<string, number>).lanyouCao)).toBeGreaterThanOrEqual(11);
  });

  it('立族每满 60 月触发五年族议，可执行 do_clancouncil 三选裁决', () => {
    const state = fresh({
      stones: 1000,
      clan: {
        name: '李',
        lv: 1,
        pop: 100,
        luck: 50,
        ident: 'di',
        rules: ['guard'],
        founded: 1,
        ind: { farm: 0, work: 0, trade: 0, study: 0 },
        elder: 'shou',
        projects: {},
      },
    });
    state.meta.turn = 61;
    const logs: string[] = [];
    settleClanMonth({
      s: state,
      c: CONTENT,
      rng: { next: () => 0.5 },
      emit: (e: { type: string; text?: string }) => {
        if (e.type === 'log' && e.text) logs.push(e.text);
      },
    } as never);
    expect(logs.some((line) => line.includes('五年族议启幕'))).toBe(true);
    expect((toLegacyView(state).clan as Record<string, unknown>).councilPending).toBe(true);

    const decided = run(state, 'do_clancouncil', ['jin']);
    const afterClan = toLegacyView(decided.state).clan as Record<string, unknown>;
    expect(afterClan.councilPending).toBe(false);
    expect(afterClan.elder).toBe('jin');
    expect(Number(afterClan.pop)).toBe(130);
  });
});
