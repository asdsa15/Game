import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdAdvanceXun,
  cmdWorldAction,
  migrateState,
  orthodoxyView,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'orthodoxy' },
  );
}

const opts = { content: CONTENT, now: () => 0, contentDraw: true };
const runWorld = (state: GameState, name: string, args: unknown[] = []) =>
  apply(state, cmdWorldAction, { name, args }, opts);

describe('邪祀一/二幕与 yinsi 祀部缉拿线（Feat-2）', () => {
  it('显圣以愿制愿触发邪祀第一幕《血香初燃》，业力达标可触发第二幕《以业代劫》', () => {
    const start = fresh({
      cultivation: 'shen',
      karma: 20,
      xianghuo: 100,
      followers: 100,
      vowPending: { id: 'harvest' },
      flags: {},
    });
    const r1 = runWorld(start, 'do_vowpick', ['redirect']);
    expect(r1.events.some((e) => e.type === 'prompt' && e.promptId === 'xiesi-act')).toBe(true);
    expect(orthodoxyView(toLegacyView(r1.state)).actStage).toBe(1);

    const boosted = {
      ...r1.state,
      domains: {
        ...r1.state.domains,
        shinto: { ...(r1.state.domains.shinto as Record<string, unknown>), karma: 130 },
      },
    };
    const r2 = runWorld(boosted, 'do_xiesi', ['act2']);
    expect(r2.events.some((e) => e.type === 'prompt' && e.promptId === 'xiesi-act')).toBe(true);
    const view = orthodoxyView(toLegacyView(r2.state));
    expect(view.actStage).toBe(2);
    expect(view.status).toBe('heretic');
  });

  it('高业力淫祀月结触发祀部缉拿，支持清庙转正与伏法受审 yinsi 结局', () => {
    const base = fresh({
      cultivation: 'shen',
      karma: 260,
      xianghuo: 500,
      stones: 1000,
      flags: { xiesiAct1: 1, yinsiStage: 1 },
    });
    const arrested = apply(base, cmdAdvanceXun, { n: 3 }, opts);
    expect(arrested.events.some((e) => e.type === 'prompt' && e.promptId === 'yinsi-arrest')).toBe(
      true,
    );
    expect(orthodoxyView(toLegacyView(arrested.state)).arrestPending).toBe(true);

    // 路径一：清庙转正
    const repented = runWorld(arrested.state, 'do_yinsi', ['repent']);
    expect(orthodoxyView(toLegacyView(repented.state)).arrestPending).toBe(false);
    expect(orthodoxyView(toLegacyView(repented.state)).yinsiStage).toBe(0);

    // 路径二：伏法受审 → yinsi 结局
    const doomed = runWorld(arrested.state, 'do_yinsi', ['surrender']);
    expect(doomed.state.meta.phase).toBe('over');
    expect(toLegacyView(doomed.state).endingId).toBe('yinsi');
  });

  it('邪祀坐实且业力香火满额可走 do_xiesi crown 达成 xieju 结局', () => {
    const ready = fresh({
      cultivation: 'shen',
      karma: 520,
      xianghuo: 2500,
      flags: { xiesiAct1: 1, xiesiAct2: 1, xieju: 1, yinsiStage: 2 },
    });
    const res = runWorld(ready, 'do_xiesi', ['crown']);
    expect(res.state.meta.phase).toBe('over');
    expect(toLegacyView(res.state).endingId).toBe('xieju');
  });
});
