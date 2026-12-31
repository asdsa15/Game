import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { migrateState, type GameState } from '../src/index.ts';
import { deriveGoal, deriveGuidance } from '../src/rules/goal.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), xiuwei: 0, ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

describe('G9 目标推导器', () => {
  it('trib 优先提示备劫', () => {
    expect(deriveGoal(fresh({ trib: { id: 't' } }), CONTENT)).toEqual({
      text: '备劫',
      cta: { kind: 'modal', ref: 'break' },
    });
  });

  it('prep 提示可破境', () => {
    expect(deriveGoal(fresh({ prep: { place: 'cave' } }), CONTENT)).toEqual({
      text: '可破境',
      cta: { kind: 'modal', ref: 'break' },
    });
  });

  it('修为满提示备破境', () => {
    const need = Number((CONTENT.XIAN_REALMS as Record<string, unknown>[])[1]?.need);
    expect(deriveGoal(fresh({ xiuwei: need }), CONTENT)).toEqual({
      text: '备破境',
      cta: { kind: 'modal', ref: 'break' },
    });
  });

  it('秘境窗口引导秘境页', () => {
    const state = fresh();
    state.domains.encounter = {
      ...(state.domains.encounter as object),
      dungeonWindow: { test: state.meta.turn + 1 },
    };
    expect(deriveGoal(state, CONTENT)).toEqual({
      text: '秘境',
      cta: { kind: 'tab', ref: 'trial·dungeon' },
    });
  });

  it('时限事件在窗引导时限页', () => {
    const state = fresh();
    state.domains.event = { timed: { id: 'birthday', exp: state.meta.turn } };
    expect(deriveGoal(state, CONTENT)).toEqual({
      text: '时限',
      cta: { kind: 'tab', ref: 'trial·timed' },
    });
  });

  it('兜底显示闭关进度并引导行动页', () => {
    const goal = deriveGoal(fresh(), CONTENT);
    expect(goal.text).toMatch(/^闭关 0\/\d+$/);
    expect(goal.cta).toEqual({ kind: 'tab', ref: 'trial·actions' });
  });

  it('纯派生不写状态且缺内容表可安全兜底', () => {
    const state = fresh();
    const before = structuredClone(state);
    expect(deriveGoal(state)).toEqual({
      text: '闭关 0/—',
      cta: { kind: 'tab', ref: 'trial·actions' },
    });
    expect(state).toEqual(before);
  });

  it('deriveGuidance 优先读取在途故事幕，且纯神道显示香火而非仙道闭关', () => {
    const withChain = fresh({
      stones: 180,
      flags: { eventChain: { id: 'qingyue_yaolu', step: 2, startedAt: 0 } },
    });
    const g = deriveGuidance(withChain, CONTENT);
    expect(g.source).toBe('chain');
    expect(g.text).toContain('青岳药路');
    expect(g.text).toContain('已垫 20 石');

    const shen = fresh({ cultivation: 'shen', xianghuo: 12 });
    const sg = deriveGoal(shen, CONTENT);
    expect(sg.text).toMatch(/^香火 12\//);
  });
});
