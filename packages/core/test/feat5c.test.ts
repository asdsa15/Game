import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdWorldAction,
  migrateState,
  pastShadowOf,
  shadowDraftOf,
  toLegacyView,
  type GameState,
} from '../src/index.ts';
import { resolveShadowVictory } from '../src/rules/shadow.ts';

const options = { content: CONTENT, now: () => 0 };

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'feat5c' },
  );
}

const view = (state: GameState): Record<string, unknown> =>
  toLegacyView(state) as Record<string, unknown>;

function run(state: GameState, name: string, args: unknown[]) {
  return apply(state, cmdWorldAction, { name, args }, options);
}

describe('Feat-5C · 前世留影', () => {
  it('收录 WDS2 摘要后可发起切磋，战斗来源标记为 shadow', () => {
    const recorded = run(fresh({ stones: 100 }), 'do_shadow', ['record', '旧我', '练气', 30]).state;
    const shadow = pastShadowOf(view(recorded));
    expect(shadow).not.toBeNull();
    expect(shadow!.name).toBe('旧我');
    expect(shadow!.power).toBe(30);

    const fighting = run(recorded, 'do_shadow', ['spar']).state;
    const combat = (fighting.domains.combat as Record<string, unknown>).combat as Record<
      string,
      unknown
    >;
    expect((combat.origin as Record<string, unknown>).kind).toBe('shadow');
    expect(String((combat.foe as Record<string, unknown>).name)).toContain('前世留影');
  });

  it('切磋胜利只留道痕：悟性 +10、声望 +5，并记下已胜', () => {
    const state = fresh({
      insightXp: 0,
      fame: 0,
      flags: { pastShadow: { name: '旧我', realmName: '练气', power: 20, at: 1 } },
    });
    const ctx = {
      s: state,
      c: CONTENT,
      rng: { next: () => 0.5 },
      emit: () => undefined,
    } as never;
    expect(resolveShadowVictory(ctx, { origin: { kind: 'shadow' } })).toBe(true);
    expect(Number(view(state).insightXp)).toBe(10);
    expect(Number(view(state).fame)).toBe(5);
    expect((view(state).flags as Record<string, unknown>).shadowWon).toBe(true);
  });

  it('留影摘要由内核从内容表提炼：仙道取境界、神道取位阶、双修取战力高者', () => {
    const xian = shadowDraftOf(
      { name: '旧我', cultivation: 'xian', xRealm: 2, pillar: 0 },
      CONTENT,
    );
    expect(xian.realmName).toBe('筑基');
    expect(xian.power).toBe(90);

    const shen = shadowDraftOf(
      { name: '旧我', cultivation: 'shen', xRealm: 0, pillar: 2 },
      CONTENT,
    );
    expect(shen.realmName).toBe('三柱');
    expect(shen.power).toBe(80);

    const both = shadowDraftOf(
      { name: '旧我', cultivation: 'both', xRealm: 1, pillar: 4 },
      CONTENT,
    );
    expect(both.realmName).toBe('五柱');
    expect(both.power).toBe(500);
  });
});

describe('Feat-5C · 二周目道痕', () => {
  it('一世只能领一次：写入结局与姓名，重复领取拒绝', () => {
    const state = fresh({ insightXp: 0, fame: 0 });
    const claimed = run(state, 'do_inherit', ['claim', '兵解', '旧我']).state;
    const flags = view(claimed).flags as Record<string, unknown>;
    const mark = flags.inheritanceMark as Record<string, unknown>;
    expect(mark.ending).toBe('兵解');
    expect(mark.name).toBe('旧我');
    expect(Number(view(claimed).insightXp)).toBe(10);
    expect(Number(view(claimed).fame)).toBe(5);
    expect(() => run(claimed, 'do_inherit', ['claim', '兵解', '旧我'])).toThrow(/已经承过/);
  });
});
