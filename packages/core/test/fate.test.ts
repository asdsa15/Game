import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdWorldAction,
  cmdBreakXian,
  cmdConfirmTribulation,
  cmdCompleteAfterBreak,
  cmdContinueAfterBreak,
  cmdCreate,
  cmdStart,
  createGame,
  fateAdd,
  fateCandidates,
  fateInfo,
  fateMul,
  migrateState,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    {
      contentVersion: CONTENT_VERSION,
      savedAt: 0,
      from: 'legacy/bare',
      seed: '42',
    },
  );
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}

describe('P3b 命格域', () => {
  it('首次大境破境把择痕排入后续手续', () => {
    let state = createGame({ seed: 'golden', contentVersion: CONTENT_VERSION, now: 0 });
    state = apply(state, cmdCreate, undefined, { content: CONTENT, now: () => 0 }).state;
    state = apply(state, cmdStart, undefined, { content: CONTENT, now: () => 0 }).state;
    const cultivate = state.domains.cultivate as Record<string, unknown>;
    const realm = (CONTENT.XIAN_REALMS as Record<string, unknown>[])[1];
    if (!realm) throw new Error('测试内容缺少练气境界');
    cultivate.xRealm = 1;
    cultivate.xStage = (realm.stages as unknown[]).length - 1;
    cultivate.xiuwei = realm.need;
    state.meta.rngState = 0;
    state.meta.rngDraws = 0;
    const foundation = apply(state, cmdBreakXian, undefined, { content: CONTENT, now: () => 0 });
    expect(foundation.events).toContainEqual(
      expect.objectContaining({ type: 'prompt', promptId: 'break-phase:foundation' }),
    );
    const rolled = apply(foundation.state, cmdBreakXian, undefined, {
      content: CONTENT,
      now: () => 0,
    });
    expect(rolled.events).toContainEqual(
      expect.objectContaining({ type: 'prompt', promptId: 'tribulation' }),
    );
    const result = apply(rolled.state, cmdConfirmTribulation, undefined, {
      content: CONTENT,
      now: () => 0,
    });
    expect(toLegacyView(result.state).afterBreak).toContain('fate');
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'prompt', promptId: 'break-result' }),
    );
    let current = result.state;
    let reachedFate = false;
    for (let step = 0; step < 10; step += 1) {
      const next = apply(current, cmdContinueAfterBreak, undefined, {
        content: CONTENT,
        now: () => 0,
      });
      const prompt = next.events.find((event) => event.type === 'prompt');
      if (prompt?.type === 'prompt' && prompt.promptId === 'after-break:fate') {
        reachedFate = true;
        break;
      }
      if (prompt?.type !== 'prompt' || !prompt.promptId.startsWith('after-break:')) break;
      const payload = prompt.payload as { step?: string };
      current = apply(
        next.state,
        cmdCompleteAfterBreak,
        { step: payload.step },
        {
          content: CONTENT,
          now: () => 0,
        },
      ).state;
    }
    expect(reachedFate).toBe(true);
  });
  it('候选按行为计分稳定排序，不消费随机数', () => {
    const view = {
      tally: { pillUsed: 8, warWin: 5, kill: 10 },
      bookRead: { a: 4 },
      xRealm: 2,
    };
    const before = fateCandidates(view);
    expect(before).toHaveLength(3);
    expect(fateCandidates(view)).toEqual(before);
    expect(before).toContain('danhuo');
  });

  it('血债道果把血债偿心放进候选，逍遥道果给四道', () => {
    expect(fateCandidates({ daoFruit: { kind: 'blood' }, tally: { pillUsed: 20 } })).toContain(
      'xuezhai',
    );
    expect(fateCandidates({ daoFruit: { kind: 'free' } })).toHaveLength(4);
  });

  it('只能从当前候选择命格，并推进破境后续队列', () => {
    const state = fresh({ fate: null, afterBreak: ['fate', 'daoyin'], tally: { kill: 10 } });
    const id = fateCandidates(toLegacyView(state))[0];
    const result = run(state, 'do_fatepick', [id]);
    expect(toLegacyView(result.state).fate).toEqual({ id, tier: 1 });
    expect(toLegacyView(result.state).afterBreak).toEqual(['daoyin']);
    expect(() => run(state, 'do_fatepick', ['not-a-fate'])).toThrow();
  });

  it('进阶替换一阶且要求行为达成', () => {
    const blocked = run(fresh({ fate: { id: 'danhuo', tier: 1 }, tally: {} }), 'do_fateadv');
    expect(toLegacyView(blocked.state).fate).toEqual({ id: 'danhuo', tier: 1 });
    const advanced = run(
      fresh({ fate: { id: 'danhuo', tier: 1 }, tally: { pillUsed: 8 }, xRealm: 2 }),
      'do_fateadv',
    );
    expect(toLegacyView(advanced.state).fate).toEqual({ id: 'danhuo', tier: 2 });
    expect(fateInfo(toLegacyView(advanced.state))?.name).toBe('丹炉共鸣');
  });

  it('重悟一生一次，散七成修为、推进一旬并打开候选', () => {
    const state = fresh({ fate: { id: 'yijian', tier: 1 }, fateReroll: 0, xRealm: 1, xiuwei: 90 });
    const result = run(state, 'do_faterr');
    const view = toLegacyView(result.state);
    expect(view.fate).toBeNull();
    expect(view.fateReroll).toBe(1);
    expect(view.xiuwei).toBe(45);
    expect(result.state.meta.xun).toBe(1);
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'prompt', promptId: 'fate-choice' }),
    );
    const again = run(result.state, 'do_faterr');
    expect(toLegacyView(again.state).fateReroll).toBe(1);
    expect(again.state.meta.xun).toBe(1);
  });

  it('命格读数覆盖丹药、剑术、符箓、卸力与道书', () => {
    expect(fateMul({ fate: { id: 'danhuo', tier: 2 } }, 'pill')).toBe(1.4);
    expect(fateMul({ fate: { id: 'yijian', tier: 1 } }, 'sword')).toBe(1.25);
    expect(fateMul({ fate: { id: 'yijian', tier: 1 } }, 'tal')).toBe(0.7);
    expect(fateAdd({ fate: { id: 'fuxin', tier: 2 } }, 'book')).toBe(2);
    expect(fateAdd({ fate: { id: 'shouzhuo', tier: 2 } }, 'deflect')).toBe(0.12);
  });
});
