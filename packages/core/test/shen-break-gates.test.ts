import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/xian-mid.json' with { type: 'json' };
import {
  apply,
  cmdBreakXian,
  cmdWorldAction,
  migrateState,
  requireCultivate,
  shenBreakGateRows,
  shenRealmRow,
  shenxingPointsOf,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'shen-gates' },
  );
}

const opts = { content: CONTENT, now: () => 0, contentDraw: true };
const runWorld = (state: GameState, name: string, args: unknown[] = []) =>
  apply(state, cmdWorldAction, { name, args }, opts);

describe('神道三关（立愿/显圣/受敕）与双修混选（Feat-2）', () => {
  it('SHEN_REALMS 八柱折抵映射与五柱庙制/六柱神廷位阶检核准确', () => {
    const p4 = fresh({ cultivation: 'shen', pillar: 4, piety: 1.6, miao: '郡祀' });
    let rows = shenBreakGateRows({ s: p4, c: CONTENT } as never);
    expect(rows.find((row) => row.id === 'miao_tier')?.ok).toBe(false);

    const p4Ok = fresh({ cultivation: 'shen', pillar: 4, piety: 1.6, miao: '州祀' });
    rows = shenBreakGateRows({ s: p4Ok, c: CONTENT } as never);
    expect(rows.find((row) => row.id === 'miao_tier')?.ok).toBe(true);
    expect(shenRealmRow({ s: p4Ok, c: CONTENT } as never, 4)?.equivalent).toBe('金丹果位');

    const p5 = fresh({
      cultivation: 'shen',
      pillar: 5,
      piety: 1.6,
      miaoUp: { order: { rank: 3 } },
    });
    rows = shenBreakGateRows({ s: p5, c: CONTENT } as never);
    expect(rows.find((row) => row.id === 'shen_order')?.ok).toBe(false);
  });

  it('纯神道走立愿 → 显圣 → 受敕三关并可择受敕道果', () => {
    const start = fresh({
      cultivation: 'shen',
      pillar: 0,
      pos: 0,
      xianghuo: 500,
      followers: 200,
      piety: 1.5,
      shenxingPoints: 0,
      breakRitual: null,
    });
    const phase1 = runWorld(start, 'do_breakphase', ['shen-start', 'self']);
    expect(
      phase1.events.some((e) => e.type === 'prompt' && e.promptId === 'break-phase:foundation'),
    ).toBe(true);
    expect((toLegacyView(phase1.state).breakRitual as Record<string, unknown>).path).toBe('shen');

    const phase2 = runWorld(phase1.state, 'do_breakphase', ['shen']);
    expect(phase2.events.some((e) => e.type === 'prompt' && e.promptId === 'tribulation')).toBe(
      true,
    );
    expect(shenxingPointsOf(toLegacyView(phase2.state))).toBe(5);

    // 强制找到可成功的 RNG 状态使破柱必成
    const ready = phase2.state;
    ready.meta.rngState = 1;
    const phase3 = runWorld(ready, 'do_breakphase', ['confirm', 'shen']);
    const pop = phase3.events.find((e) => e.type === 'prompt' && e.promptId === 'break-result');
    expect(pop).toBeDefined();
    expect(requireCultivate(phase3.state).pillar).toBe(1);
    expect(shenxingPointsOf(toLegacyView(phase3.state))).toBe(10);

    const settled = runWorld(phase3.state, 'do_breakdestiny', ['steady', 'shen']);
    expect(shenxingPointsOf(toLegacyView(settled.state))).toBe(15);
    const destinies = (toLegacyView(settled.state).breakRitual as Record<string, unknown>)
      .destinies as Record<string, unknown>[];
    expect(destinies[0]).toMatchObject({ id: 'steady', path: 'shen' });
  });

  it('双修 both 可逐关混选仙道与神道，选神道关时神性 +5', () => {
    const both = fresh({
      cultivation: 'both',
      xRealm: 1,
      xStage: 8,
      xiuwei: 150,
      pillar: 1,
      piety: 1.6,
      root: 'true_',
      rootEls: ['water'],
      gongfa: ['juqi'],
      daogong: 'juqi',
      shenxingPoints: 20,
      trib: null,
      breakRitual: null,
    });
    const p1 = apply(both, cmdBreakXian, undefined, opts);
    const prompt1 = p1.events.find(
      (e) => e.type === 'prompt' && e.promptId === 'break-phase:foundation',
    );
    expect(prompt1).toBeDefined();

    // 第一关选神道立愿
    const p2 = runWorld(p1.state, 'do_breakphase', ['shen']);
    expect(shenxingPointsOf(toLegacyView(p2.state))).toBe(25);
    // 25 点神性跃入 1 档
    expect(toLegacyView(p2.state).shenxing).toBe(1);

    // 第二关选神道显圣
    const p3 = runWorld(p2.state, 'do_breakphase', ['confirm', 'shen']);
    expect(shenxingPointsOf(toLegacyView(p3.state))).toBe(30);
  });
});
